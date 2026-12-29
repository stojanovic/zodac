import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { toolProject } from '@zodacjs/properties/lean-project'
import { beforeAll, expect, test, vi } from 'vitest'
import { lakeBuild } from '../src/lake.ts'
import { compileCopy, type Failed, recheck } from '../src/placeholder.ts'
import { copyOf, type Name, stubPathWithoutNode22, temporaryDir, twoModules } from './lean-project.ts'

const timeout = 600_000

let original: string

beforeAll(async () => {
  original = twoModules('zodac-placeholder-')
  await build(join(original, 'lean'), 'Fix.Base', 'Fix.Above')
}, timeout)

async function build(lean: string, ...targets: readonly string[]): Promise<void> {
  const { ok, log } = await lakeBuild(lean, targets)
  expect(ok, log).toBe(true)
}

/** Every path below `dir` with what a write to it would change. Links are not followed. No inode numbers: a shared folder gives an untouched file a new one. */
function snapshot(dir: string): readonly string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .toSorted()
    .map((file) => {
      const stat = lstatSync(join(dir, file))
      const content = stat.isFile()
        ? createHash('sha256')
            .update(readFileSync(join(dir, file)))
            .digest('hex')
        : ''
      return `${file} ${stat.size} ${stat.mtimeMs} ${content}`
    })
}

function copy() {
  const { lean, equiv, breakProof, target } = copyOf(original)
  const edit = (name: Name, from: string, to: string) => {
    const text = readFileSync(equiv(name), 'utf8')
    expect(text).toContain(from)
    writeFileSync(
      equiv(name),
      text.replace(from, () => to),
    )
  }
  const append = (name: Name, text: string) => writeFileSync(equiv(name), readFileSync(equiv(name), 'utf8') + text)
  const targets = { Base: target('Base'), Above: target('Above') }
  const asts = new Map([targets.Base, targets.Above].map((t) => [t.module, t.ast]))

  /** The verdicts as `status: reasons`. Fails when recheck changes the Lean project or leaves its directory behind. */
  const judge = async (...failed: readonly Name[]) => {
    // A directory of its own, as other test files run the same code at the same time.
    const temporary = temporaryDir('zodac-tmp-')
    const names = failed.length === 0 ? (['Base', 'Above'] as const) : failed
    const logs: Failed[] = []
    for (const name of names) logs.push({ target: targets[name], log: (await lakeBuild(lean, [`Fix.${name}.Equiv`])).log })
    const before = snapshot(lean)
    vi.stubEnv('TMPDIR', temporary)
    try {
      const found = await recheck(lean, logs, asts)
      expect(readdirSync(temporary)).toEqual([])
      expect(snapshot(lean)).toEqual(before)
      return Object.fromEntries(
        [...found].map(([module, verdicts]) => [module, Object.fromEntries(verdicts.map((v) => [v.name, [v.status, ...v.reasons].join(': ')]))]),
      )
    } finally {
      vi.unstubAllEnvs()
    }
  }
  return { lean, targets, edit, breakProof, append, judge }
}

const rejected = (name: Name, line: number, message = 'broken on purpose') => `unproven: Lean rejected the proof: ${message} (Fix/${name}/Equiv.lean:${line})`

const lowBroken = (line: number) => ({
  'Fix.Base': { low: rejected('Base', line), middle: 'unproven: depends on unproven low', high: 'unproven: depends on unproven low', sound: 'proven' },
  'Fix.Above': { across: 'unproven: depends on unproven Fix.Base.low', fine: 'proven' },
})

test('a failed proof is blamed on its own function, and only what depends on it is unproven', { timeout }, async () => {
  const { breakProof, judge } = copy()
  const line = breakProof('Base', 'low__limit')
  expect(await judge()).toEqual(lowBroken(line))
})

test('an equivalence module of an earlier build is not used in place of the one that failed', { timeout }, async () => {
  const { lean, breakProof, judge } = copy()
  await build(lean, 'Fix.Base.Equiv', 'Fix.Above.Equiv')
  const line = breakProof('Base', 'low__limit')
  expect((await lakeBuild(lean, ['Fix.Above.Equiv'])).ok).toBe(false)
  expect(existsSync(join(lean, '.lake/build/lib/lean/Fix/Above/Equiv.olean'))).toBe(true)
  expect(await judge()).toEqual(lowBroken(line))
})

test('failed proofs in two modules are both named', { timeout }, async () => {
  const { breakProof, judge } = copy()
  const low = breakProof('Base', 'low__limit')
  const fine = breakProof('Above', 'fine__limit')
  const expected = lowBroken(low)
  expect(await judge()).toEqual({ ...expected, 'Fix.Above': { ...expected['Fix.Above'], fine: rejected('Above', fine) } })
})

test('a function that reaches two failed proofs names both, and one with its own failed proof gets its own message', { timeout }, async () => {
  const { breakProof, judge } = copy()
  const low = breakProof('Base', 'low__limit')
  const middle = breakProof('Base', 'middle__limit')
  expect(await judge()).toEqual({
    'Fix.Base': { low: rejected('Base', low), middle: rejected('Base', middle), high: 'unproven: depends on unproven low, middle', sound: 'proven' },
    'Fix.Above': { across: 'unproven: depends on unproven Fix.Base.low, Fix.Base.middle', fine: 'proven' },
  })
})

test('a failed proof nothing else uses leaves the callers proven', { timeout }, async () => {
  const { breakProof, judge } = copy()
  const line = breakProof('Base', 'low__correct', '  (5 : Nat → Nat)')
  const found = await judge('Base')
  expect(found['Fix.Base']).toMatchObject({ middle: 'proven', high: 'proven', sound: 'proven' })
  expect(found['Fix.Base']?.low).toMatch(new RegExp(`^unproven: Lean rejected the proof: .+ \\(Fix/Base/Equiv\\.lean:${line}\\)$`))
})

test('a failed proof that belongs to no function is not blamed on one', { timeout }, async () => {
  const { lean, breakProof, judge } = copy()
  await build(lean, 'Fix.Base.Equiv')
  breakProof('Above', 'high__imported', '  missing_proof')
  expect(await judge('Above')).toEqual({ 'Fix.Above': { across: 'unproven: depends on a proof Lean rejected', fine: 'proven' } })
})

test('a function whose theorem the checker does not accept stays unproven', { timeout }, async () => {
  const { breakProof, edit, judge } = copy()
  breakProof('Base', 'low__limit')
  edit('Base', 'theorem sound__correct ', 'theorem sound__other ')
  const found = await judge('Base')
  expect(found['Fix.Base']?.sound).toMatch(/^(?!proven)\w+/)
  expect(found['Fix.Base']?.middle).toBe('unproven: depends on unproven low')
})

test.each([
  { label: 'an error outside any theorem', change: ({ append }: ReturnType<typeof copy>) => append('Above', 'def x : Int := "x"\n') },
  {
    label: "a failed proof on the statement's own line",
    change: ({ edit }: ReturnType<typeof copy>) => edit('Above', ' := Table.extends_append _ _', ' := missing_proof'),
  },
  {
    label: 'an error in a statement, which no replaced proof removes',
    change: ({ edit }: ReturnType<typeof copy>) => edit('Above', 'limit table "fine"', 'limit table (5 : Nat)'),
  },
])('$label leaves the module out and the others judged', { timeout }, async ({ change }) => {
  const project = copy()
  const line = project.breakProof('Base', 'low__limit')
  change(project)
  expect(await project.judge()).toEqual({ 'Fix.Base': lowBroken(line)['Fix.Base'] })
})

test('a module in which Lean stopped at its error limit is left out', { timeout }, async () => {
  const { lean, breakProof, judge } = copy()
  breakProof('Base', 'low__limit')
  breakProof('Base', 'middle__limit')
  const lakefile = join(lean, 'lakefile.toml')
  writeFileSync(lakefile, readFileSync(lakefile, 'utf8') + 'moreLeanArgs = ["-DmaxErrors=1"]\n')
  expect(await judge('Base')).toEqual({})
})

test('a module that imports one left out is left out too', { timeout }, async () => {
  const { append, judge } = copy()
  append('Base', 'def x : Int := "x"\n')
  expect(await judge()).toEqual({})
})

test('a copy whose compilation passes the time limit is given up', { timeout }, async () => {
  const { lean, targets } = copy()
  const built = temporaryDir('zodac-built-')
  const env = { ...process.env, LEAN_PATH: [join(lean, '.lake/build/lib/lean'), toolProject(lean).leanPath].join(delimiter) }
  const failed = { target: targets.Base, log: '' }
  expect(await compileCopy(built, failed, { cwd: lean, env })).toEqual([])
  expect(await compileCopy(built, failed, { cwd: lean, env, timeout: 1 })).toBeUndefined()
})

test('without a lean program no module is judged', { timeout }, async () => {
  const { breakProof, judge } = copy()
  breakProof('Base', 'low__limit')
  stubPathWithoutNode22()
  expect(await judge()).toEqual({})
})
