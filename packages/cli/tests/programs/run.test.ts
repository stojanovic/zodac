import { chmodSync, readFileSync, writeFileSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { beforeAll, expect, onTestFinished, test, vi } from 'vitest'
import { foundNodes } from '../../src/nodes.ts'
import { generateProgram, SHAPES } from '../../src/programs/generate.ts'
import { printProgram } from '../../src/programs/program.ts'
import { acceptedLeanWords, type Outcome, type Runnable, runPrograms, type RunOptions } from '../../src/programs/run.ts'
import { temporaryDir } from '../lean-project.ts'

const timeout = 600_000

const root = resolve(import.meta.dirname, '../../../..')

const options: RunOptions = {
  lean: join(root, 'lean'),
  workers: 8,
  timeLimitMs: 300_000,
  runs: 20,
  seed: 1,
  nodes: foundNodes().map(({ name }) => name),
}

const reference = readFileSync(join(import.meta.dirname, 'shapes.theorem.ts.txt'), 'utf8')

const referenceShapes = Object.fromEntries([...reference.matchAll(/^\/\/ (\S+)\nexport function (\w+)/gm)].map(([, shape = '', name = '']) => [name, shape]))

const GENERATED = Array.from({ length: 12 }, (_, index): Runnable => {
  const program = generateProgram(1, index)
  return { id: `Random${index}`, source: printProgram(program), shapes: Object.fromEntries(program.functions.map((fn) => [fn.name, fn.shape])) }
})

const LINE = 'type Line = { readonly price: bigint; readonly paid: boolean }'

const HAND_WRITTEN: readonly Runnable[] = [
  {
    id: 'Dependent',
    source: `${LINE}
export function sumOf<T>(items: readonly T[], amount: (item: T) => bigint): bigint {
  let total = 0n
  for (const item of items) total = total + amount(item)
  return total
}
export function unpaid(lines: readonly Line[]): bigint {
  return sumOf(
    lines.filter((line) => !line.paid),
    (line) => line.price,
  )
}
export function due(lines: readonly Line[]): bigint {
  return unpaid(lines) + 1n
}
export function dueTwice(lines: readonly Line[]): bigint {
  return due(lines) * 2n
}
export function unlisted(a: bigint): bigint {
  return a
}
`,
    shapes: { sumOf: 'generic', unpaid: 'filtered', due: 'caller', dueTwice: 'caller' },
  },
  {
    id: 'Lifted',
    source: `import { elementAt, length } from '@zodac/stdlib'
${LINE}
type Group = { readonly lines: readonly Line[] }
export function sumOf<T>(items: readonly T[], amount: (item: T) => bigint): bigint {
  let total = 0n
  for (const item of items) total = total + amount(item)
  return total
}
export function known(groups: readonly Group[], positions: readonly bigint[]): bigint {
  return sumOf(groups, (group) =>
    length(
      positions.map((position) => {
        const line = elementAt(group.lines, position)
        if (line === null) return 0n
        return line.price
      }),
    ),
  )
}
export function missing(groups: readonly Group[], positions: readonly bigint[]): bigint {
  return length(positions) - known(groups, positions)
}
`,
    shapes: { known: 'generic-call', missing: 'caller' },
  },
  { id: 'Mistyped', source: 'export function wrong(a: bigint): boolean {\n  return a\n}\n', shapes: { wrong: 'arithmetic' } },
]

let outcomes: readonly Outcome[] = []

beforeAll(async () => {
  outcomes = await runPrograms([{ id: 'Reference', source: reference, shapes: referenceShapes }, ...GENERATED, ...HAND_WRITTEN], options)
}, timeout)

const outcome = (id: string) => outcomes.find((each) => each.id === id)

function functionsOf(id: string) {
  const found = outcome(id)
  if (found?.kind !== 'judged') throw new Error(`${id} is not judged: ${JSON.stringify(found)}`)
  return found.functions
}

test('the outcomes come in the order of the programs', () => {
  expect(outcomes.map((each) => each.id)).toEqual(['Reference', ...GENERATED.map((each) => each.id), 'Dependent', 'Lifted', 'Mistyped'])
})

test('every shape of the reference file is proven, except the five known ones', () => {
  const functions = functionsOf('Reference')
  expect(functions.map((each) => each.shape).toSorted()).toEqual([...SHAPES].toSorted())
  const unproven = functions.filter((each) => each.status === 'unproven').map((each) => each.shape)
  expect(unproven.toSorted()).toEqual(['branching-map-inside', 'brand-passed', 'every-some', 'filtered-to-generic', 'two-empty-maps'])
  expect(functions.filter((each) => each.status === 'blocked')).toEqual([])
})

test.each(GENERATED)('the generated program $id is judged', ({ id, source, shapes }) => {
  expect(outcome(id), source).toMatchObject({ kind: 'judged' })
  expect(functionsOf(id).map((each) => [each.name, each.shape])).toEqual(Object.entries(shapes))
})

test('a caller of an unproven function is blocked, and only the listed functions are there', () => {
  expect(functionsOf('Dependent')).toEqual([
    { name: 'sumOf', shape: 'generic', status: 'proven' },
    { name: 'unpaid', shape: 'filtered', status: 'unproven', reason: expect.stringMatching(/^unpaid: /) as string },
    { name: 'due', shape: 'caller', status: 'blocked', reason: 'depends on unproven unpaid' },
    { name: 'dueTwice', shape: 'caller', status: 'blocked', reason: expect.stringMatching(/^depends on unproven /) as string },
  ])
})

test('a function is unproven when the proof of its lifted arrow function is rejected', () => {
  expect(functionsOf('Lifted')).toEqual([
    { name: 'known', shape: 'generic-call', status: 'unproven', reason: expect.stringMatching(/^known__lambda\d+: .*Equiv\.lean:\d+\)$/s) as string },
    { name: 'missing', shape: 'caller', status: 'blocked', reason: 'depends on unproven known' },
  ])
})

test('a type error rejects its own program', () => {
  expect(outcome('Mistyped')).toEqual({ id: 'Mistyped', kind: 'rejected', detail: expect.stringMatching(/Mistyped\.theorem\.ts.*S100/) as string })
})

/** Shell scripts that come before the real programs on the PATH until the test ends. */
function fakes(scripts: Readonly<Record<string, string>>): void {
  const bin = temporaryDir('zodac-fakes-')
  const path = process.env.PATH ?? ''
  for (const [name, body] of Object.entries(scripts)) {
    writeFileSync(join(bin, name), `#!/bin/sh\nPATH='${path}'\n${body}\n`)
    chmodSync(join(bin, name), 0o755)
  }
  vi.stubEnv('PATH', [bin, path].join(delimiter))
  onTestFinished(() => void vi.unstubAllEnvs())
}

const larger = (id: string): Runnable => ({
  id,
  source: 'export function larger(a: bigint, b: bigint): bigint {\n  if (a > b) return a\n  return b\n}\n',
  shapes: { larger: 'early-return' },
})

const constant = (id: string): Runnable => ({
  id,
  source: 'export function answer(a: bigint): bigint {\n  return a === 0n ? 424242n : 424242n\n}\n',
  shapes: { answer: 'arithmetic' },
})

const WRONG_NODE = 'node "$@" | sed s/424242/424243/g'

test('a disagreement counts also when the proofs take too long, and each failure stays with its program', { timeout }, async () => {
  fakes({
    node22: WRONG_NODE,
    lake: 'case "$*" in *translate*Unrendered*) echo no such expression >&2; exit 1;; esac\nexec lake "$@"',
    lean: 'case "$*" in *Unbuilt*) echo no such type >&2; exit 1;; *Equiv.lean*) exec sleep 300;; esac',
  })
  const programs = [larger('Slow'), constant('Different'), larger('Unrendered'), larger('Unbuilt')]
  const results = await runPrograms(programs, { ...options, timeLimitMs: 2000, nodes: ['node', 'node22'] })
  expect(results).toEqual([
    { id: 'Slow', kind: 'timeout', detail: 'the proofs did not finish in 2000 ms', shapes: ['early-return'], isCompared: true },
    { id: 'Different', kind: 'disagrees', detail: expect.stringMatching(/^answer with the arguments \[.+\]: .*"lean":.*424242.*"node22":.*424243/) as string },
    { id: 'Unrendered', kind: 'unbuilt', detail: expect.stringContaining('no such expression') as string },
    { id: 'Unbuilt', kind: 'unbuilt', detail: expect.stringContaining('no such type') as string },
  ])
})

test('a disagreement counts also when every proof is accepted', { timeout }, async () => {
  fakes({ node22: WRONG_NODE })
  const [wrong] = await runPrograms([constant('Different')], { ...options, nodes: ['node22'] })
  expect(wrong).toMatchObject({ kind: 'disagrees' })
  const [right] = await runPrograms([constant('Same')], { ...options, nodes: ['node'] })
  expect(right).toMatchObject({ kind: 'judged', functions: [{ name: 'answer', status: 'proven' }] })
})

test('definitions that take too long are not compared', { timeout }, async () => {
  fakes({ node22: WRONG_NODE })
  const [result] = await runPrograms([constant('Different')], { ...options, timeLimitMs: 1, nodes: ['node22'] })
  expect(result).toEqual({ id: 'Different', kind: 'timeout', detail: 'the definitions did not finish in 1 ms', shapes: ['arithmetic'], isCompared: false })
})

test('a comparison that cannot run throws and names the program', { timeout }, async () => {
  fakes({ node22: 'exit 1' })
  await expect(runPrograms([larger('Alone')], { ...options, nodes: ['node22'] })).rejects.toThrow('Alone could not be compared')
})

test.each([{ runs: 0 }, { runs: 1.5 }, { nodes: [] }, { workers: 0 }])('%o is refused, as it would compare nothing', { timeout }, async (changed) => {
  await expect(runPrograms([larger('Alone')], { ...options, ...changed })).rejects.toThrow(/whole number above 0|at least one/)
})

test.each([
  { label: 'an id that is no module name', programs: [larger('../Up')], message: 'is no module name' },
  { label: 'an id used twice', programs: [larger('Same'), larger('Same')], message: 'two programs have the id Same' },
  {
    label: 'a shape for a function that is not there',
    programs: [{ ...larger('Alone'), shapes: { smaller: 'early-return' } }],
    message: 'no function smaller',
  },
])('$label is refused', { timeout }, async ({ programs, message }) => {
  await expect(runPrograms(programs, options)).rejects.toThrow(message)
})

test('the frontend accepts no word Lean keeps for itself', { timeout }, () => {
  expect(acceptedLeanWords()).toEqual([])
})
