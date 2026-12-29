import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { compileFiles, formatDiagnostic } from '@zodacjs/frontend'
import { afterAll, expect, test } from 'vitest'
import { type FunctionDecl, type Program, printProgram, type Type, typeText } from '../../src/programs/program.ts'
import { randomFrom } from '../../src/programs/random.ts'
import { LIST_SHAPES } from '../../src/programs/shapes-lists.ts'
import { createWorld, type Scope, type ShapeWriter, type World } from '../../src/programs/world.ts'

const NAMES = [
  ...['loop-sum', 'loop-with-condition', 'loop-two-accumulators', 'collect-call', 'loop-from-empty', 'keep-call', 'loop-from-null', 'reduce'],
  ...['filter', 'map', 'every-some', 'first-by', 'array-of-unions', 'uncons-recursion', 'head-and-tail-passed', 'countdown', 'ordered-map'],
  ...['ordered-map-built', 'generic-function', 'generic-call', 'call-chain', 'filtered-to-generic', 'branching-map-inside', 'two-empty-maps'],
  ...['two-branching-maps', 'recursion-with-function', 'reduce-widened', 'null-check-in-callback', 'loop-keeps-best'],
  ...['items-added', 'added-items-measured', 'map-to-other'],
]
const SEEDS = Array.from({ length: 60 }, (_, seed) => seed)

const int: Type = { kind: 'int' }
const bool: Type = { kind: 'bool' }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-shapes-lists-'))
fs.mkdirSync(path.join(dir, 'node_modules/@zodacjs'), { recursive: true })
fs.symlinkSync(path.resolve(import.meta.dirname, '../../../stdlib'), path.join(dir, 'node_modules/@zodacjs/stdlib'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

/** Each rejected program with its diagnostics. */
function rejected(prefix: string, programs: readonly Program[]): readonly string[] {
  const sources = programs.map((program, k) => ({ name: `${prefix.replaceAll('-', '')}${k}.theorem.ts`, text: printProgram(program) }))
  for (const { name, text } of sources) fs.writeFileSync(path.join(dir, name), text)
  const files = sources.map(({ name }) => path.join(dir, name))
  const { diagnostics } = compileFiles(files, { sourceRoot: dir })
  return sources.flatMap(({ name, text }) => {
    const found = diagnostics.filter((d) => path.basename(d.file) === name).map((d) => formatDiagnostic(d))
    return found.length === 0 ? [] : [`${text}\n${found.join('\n')}`]
  })
}

function expectAccepted(prefix: string, programs: readonly Program[]): void {
  const failures = rejected(prefix, programs)
  expect(failures.length, failures.slice(0, 3).join('\n\n')).toBe(0)
}

type StandIn = { readonly params: Scope; readonly result: Type; readonly body: string }

function declareStandIn(world: World, shape: string, { params, result, body }: StandIn): FunctionDecl {
  const name = world.name('function')
  const listed = params.map((param) => `${param.name}: ${typeText(param.type)}`).join(', ')
  return world.declare({ name, shape, params, result, text: `export function ${name}(${listed}): ${typeText(result)} {\n  return ${body}\n}` })
}

const local = (world: World, type: Type) => ({ name: world.name('local'), type })

function plainStandIn(world: World, shape: string): FunctionDecl {
  const amount = local(world, int)
  const firstType = shape === 'arithmetic' ? world.record(int).type : shape === 'early-return' ? int : world.union('payload')
  return declareStandIn(world, shape, { params: [local(world, firstType), amount], result: int, body: `${amount.name} + 1n` })
}

/** Takes and returns what a value shape is free to choose, and a list shape may be tempted not to expect. */
function awkwardStandIn(world: World, shape: string): FunctionDecl {
  const brand = world.name('type')
  world.declareType({ name: brand, text: `export type ${brand} = Brand<bigint, '${brand}'>`, uses: [] })
  const branded: Type = { kind: 'text', text: brand }
  const { type: record } = world.record(int, world.union('payload'))
  const id: Type = { kind: 'id' }
  const types = [
    int,
    bool,
    branded,
    id,
    world.choice(),
    record,
    world.union('plain'),
    { kind: 'nullable', of: int },
    { kind: 'array', of: int },
    { kind: 'nullable', of: record },
  ] as const
  const params = world.random
    .shuffled(types)
    .slice(0, world.random.int(0, types.length))
    .map((type) => local(world, type))
  const result = world.random.pick(types.filter((type) => type !== branded && type !== id))
  return declareStandIn(world, shape, { params, result, body: world.value(result, []) })
}

type MakeStandIn = (world: World, shape: string) => FunctionDecl

function written(writer: ShapeWriter, seed: number, standIn: MakeStandIn = plainStandIn): { readonly fn: FunctionDecl; readonly program: Program } {
  const answer = (shape: string): ShapeWriter => LIST_SHAPES.find((known) => known.shape === shape) ?? { shape, write: (world) => standIn(world, shape) }
  const world = createWorld(randomFrom('list shapes', writer.shape, seed), answer)
  const fn = writer.write(world)
  return { fn, program: world.program() }
}

const reference = fs.readFileSync(path.resolve(import.meta.dirname, 'shapes.theorem.ts.txt'), 'utf8')
const examples = [...reference.matchAll(/^\/\/ ([a-z-]+)\nexport function (\w+)([\s\S]*?)^}/gm)].map(([text, shape = '', name = '']) => ({ shape, name, text }))
const exampleOf = (shape: string) => examples.find((example) => example.shape === shape)

test('there is one writer for each shape of the contract, each with an example', () => {
  expect(LIST_SHAPES.map((writer) => writer.shape).toSorted()).toEqual(NAMES.toSorted())
  expect(NAMES.filter((shape) => exampleOf(shape) === undefined)).toEqual([])
})

test.each(LIST_SHAPES)('$shape: the frontend accepts 60 different programs', { timeout: 120_000 }, (writer) => {
  const all = SEEDS.map((seed) => written(writer, seed))
  expectAccepted(
    writer.shape,
    all.map(({ program }) => program),
  )
  for (const { fn, program } of all) {
    expect(fn.shape).toBe(writer.shape)
    expect(program.functions.at(-1)).toBe(fn)
  }
  expect(new Set(all.map(({ fn }) => fn.text)).size).toBeGreaterThanOrEqual(10)
})

const MARKS = [
  ...['for (const ', 'let ', 'if (', ' === null', ' ?? ', '<T>', '.reduce(', '.filter(', '.map(', '.every(', '.some(', '[...', '= []', '= null'],
  ...['uncons(', '.head', '.tail', 'elementAt(', 'sortBy(', 'length(', 'emptyMap(', 'get(', 'set(', ' - 1n'],
]

test.each(LIST_SHAPES)('$shape: keeps the constructs of its example and calls the same shapes', (writer) => {
  const example = exampleOf(writer.shape)
  const calls = new Set(example?.text.match(/\w+(?=\()/g))
  const marks = MARKS.filter((mark) => example?.text.includes(mark))
  const called = examples.filter((other) => other !== example && calls.has(other.name)).map((other) => other.shape)
  for (const seed of SEEDS) {
    const { fn, program } = written(writer, seed)
    expect(
      marks.filter((mark) => !fn.text.includes(mark)),
      fn.text,
    ).toEqual([])
    const shapes = program.functions.filter((other) => fn.uses.includes(other.name)).map((other) => other.shape)
    expect(shapes.toSorted(), fn.text).toEqual(called.toSorted())
  }
})

test.each(['loop-sum', 'array-of-unions', 'call-chain'])('%s: accepts whatever a value shape takes and returns', { timeout: 120_000 }, (shape) => {
  const writers = LIST_SHAPES.filter((writer) => writer.shape === shape)
  expectAccepted(
    `awkward-${shape}`,
    writers.flatMap((writer) => SEEDS.map((seed) => written(writer, seed, awkwardStandIn).program)),
  )
})

test('a countdown never multiplies its accumulator', () => {
  for (const writer of LIST_SHAPES.filter(({ shape }) => shape === 'countdown')) {
    for (const seed of SEEDS) {
      const { fn } = written(writer, seed)
      const [, accumulator = ''] = fn.text.match(/\) return (\w+)\n/) ?? []
      expect(fn.params.map((param) => param.name)).toContain(accumulator)
      expect(fn.text).not.toMatch(new RegExp(`\\b${accumulator}\\b\\)* \\*|\\* \\(*${accumulator}\\b`))
    }
  }
})

test('the same seed writes the same function', () => {
  for (const writer of LIST_SHAPES) expect(written(writer, 3)).toEqual(written(writer, 3))
})
