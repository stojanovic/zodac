import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, test } from 'vitest'

const HOOK = fileURLToPath(new URL('../hooks/property-guard.mjs', import.meta.url))
const GOLDEN = fileURLToPath(new URL('../../../lean/Golden/CreditWallet/', import.meta.url))

const PROPERTIES = `import Shop.Cart

namespace Shop

open Shop.Cart

/-- Twice the total. -/
def doubled (n : Int) : Int := n + n

theorem helper (n : Int) : doubled n = 2 * n := by
  unfold doubled
  omega

/-- A total is never negative. -/
theorem total_nonneg (n : Int) (h : 0 ≤ n) :
    0 ≤ doubled n := by
  unfold doubled
  omega

theorem with_let (n : Int) : let m := n + 1; n < m := by
  omega

end Shop
`

const CONFIG = {
  sourceRoot: '.',
  lean: 'lean',
  modules: [],
  properties: [{ module: 'Shop.Properties', covers: [] }],
  approvals: { signers: 'approvers', branch: 'main' },
}

const property = (theorem: string) => ({ theorem, sentence: 'A sentence.', assumptions: [], process: 'full' })
const APPROVAL = { date: '2026-12-22', lean: '4.36.0', entries: [`approve Shop.total_nonneg ${'0'.repeat(64)}`], signature: 'signed' }
const REGISTRY = {
  version: 1,
  module: 'Shop.Properties',
  checks: [],
  properties: [property('total_nonneg'), property('with_let')],
  acceptedSurvivors: [],
  approvals: [APPROVAL],
}

const made: string[] = []
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function directory(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'property-guard-'))
  made.push(root)
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), content)
  }
  return root
}

const project = (files: Record<string, string> = {}) =>
  directory({
    'zodac.config.json': JSON.stringify(CONFIG),
    'lean/Shop/Properties.lean': PROPERTIES,
    'lean/Shop/Properties.registry.json': JSON.stringify(REGISTRY),
    'lean/Shop/Cart.lean': '-- Generated from Shop/Cart.ast.json by `lake exe translate`. Do not edit.\nimport Semantics\n',
    approvers: 'person ssh-ed25519 AAAA\n',
    'zodac.lock': '{}\n',
    'src/cart.ts': 'export const a = 1\n',
    ...files,
  })

/** The reason for a denial, or undefined when the edit is allowed. */
function run(input: string): string | undefined {
  const result = spawnSync(process.execPath, [HOOK], { input, encoding: 'utf8' })
  expect(result.stderr).toBe('')
  expect(result.status).toBe(0)
  if (result.stdout === '') return undefined
  const { hookSpecificOutput: output } = JSON.parse(result.stdout) as { hookSpecificOutput: Record<string, string> }
  expect(output).toMatchObject({ hookEventName: 'PreToolUse', permissionDecision: 'deny' })
  return output.permissionDecisionReason
}

const call = (tool: string, input: object) => run(JSON.stringify({ tool_name: tool, tool_input: input }))
const write = (file: string, content: string) => call('Write', { file_path: file, content })
const edit = (root: string, from: string, to: string) => call('Edit', { file_path: join(root, 'lean/Shop/Properties.lean'), old_string: from, new_string: to })

test.each([
  ['a proof', '0 ≤ doubled n := by\n  unfold doubled', '0 ≤ doubled n := by\n  simp only [doubled]'],
  ['a comment', 'A total is never negative.', 'Totals stay at zero or above. theorem def end'],
  ['the statement of a helper that is not listed', 'doubled n = 2 * n', 'doubled n = n * 2'],
  ['line breaks inside a statement', '(h : 0 ≤ n) :\n    0', '(h : 0 ≤ n) : 0'],
  ['a new theorem', 'end Shop\n', 'theorem more (n : Int) : n = n := rfl\n\nend Shop\n'],
  ['a new definition', 'end Shop\n', 'def tripled (n : Int) : Int := 3 * n\n\nend Shop\n'],
])('allows a change to %s', (_, from, to) => {
  expect(edit(project(), from, to)).toBeUndefined()
})

test.each([
  ['a weaker statement', '(h : 0 ≤ n) :', '(h : 5 ≤ n) :', 'Shop.total_nonneg'],
  ['a statement after a let', 'n < m := by', 'n ≤ m := by', 'Shop.with_let'],
  ['a removed theorem', 'theorem total_nonneg', 'theorem renamed', 'Shop.total_nonneg'],
  ['a commented-out theorem', '/-- A total is never negative. -/', '/- ', 'could not'],
  ['a changed helper definition', 'Int := n + n', 'Int := n * n', 'Shop.total_nonneg'],
  ['a new notation above it', 'open Shop.Cart', 'open Shop.Cart\nlocal notation "doubled" => id', 'Shop.total_nonneg'],
  ['a second namespace around it', 'theorem helper', 'namespace Other\ntheorem helper', 'Shop.total_nonneg'],
  ['a text that is not in the file', 'no such text', 'x', 'could not'],
])('denies %s', (...[, from, to, named]) => {
  const reason = edit(project(), from, to)
  expect(reason).toContain(named)
  if (named !== 'could not') expect(reason).toContain('`zodac property approve`')
})

const TRICKY = `namespace Shop

theorem quoted (s : String) (h' : s = "-- a := \\" /-") (c : Char) (hc : c = '"') : s ≠ "" := by
  open Classical in
  simp [h']

  def indented : Int := 1

set_option maxHeartbeats 1000 in
theorem slow (l : List Int) : /- outer /- inner := -/ -/ { a := l.length }.a = l.length := by
  have h := 1
  rfl

theorem byCases : ∀ n : Nat, 0 ≤ n
  | 0 => by omega
  | n + 1 => by omega

end Shop
`

test('tells statements from proofs around strings, nested comments, options and indentation', () => {
  const names = ['quoted', 'slow', 'byCases']
  const root = project({
    'lean/Shop/Properties.lean': TRICKY,
    'lean/Shop/Properties.registry.json': JSON.stringify({ ...REGISTRY, properties: names.map(property) }),
  })
  expect(edit(root, "  simp [h']", "  simp_all [h']")).toBeUndefined()
  expect(edit(root, '  open Classical in\n', '')).toBeUndefined()
  expect(edit(root, 'have h := 1', 'have h := 2')).toBeUndefined()
  expect(edit(root, 'inner := -/', 'other -/')).toBeUndefined()
  expect(edit(root, '"-- a := ', '"-- b := ')).toContain('Shop.quoted')
  expect(edit(root, 's ≠ ""', 's = s')).toContain('Shop.quoted')
  expect(edit(root, 'Int := 1', 'Int := 2')).toContain('Shop.indented')
  expect(edit(root, '.a = l.length', '.a ≤ l.length')).toContain('Shop.slow')
  expect(edit(root, 'Nat, 0 ≤ n', 'Nat, n = n')).toContain('Shop.byCases')
})

test('names the definition and the property that uses it', () => {
  const reason = edit(project(), 'Int := n + n', 'Int := n * n')
  expect(reason).toContain('Shop.doubled')
  expect(reason).not.toContain('Shop.with_let')
})

test('computes the text after Write and after every edit of MultiEdit', () => {
  const file = join(project(), 'lean/Shop/Properties.lean')
  expect(write(file, PROPERTIES.replace('  omega', '  simp'))).toBeUndefined()
  expect(write(file, PROPERTIES.replace('0 ≤ doubled n', '0 ≤ 1'))).toContain('Shop.total_nonneg')
  const first = { old_string: '-- none', new_string: '' }
  const proof = { old_string: 'unfold doubled', new_string: 'simp only [doubled]', replace_all: true }
  const statement = { old_string: '0 ≤ doubled n', new_string: '0 ≤ 1' }
  expect(call('MultiEdit', { file_path: file, edits: [proof] })).toBeUndefined()
  expect(call('MultiEdit', { file_path: file, edits: [proof, statement] })).toContain('Shop.total_nonneg')
  expect(call('MultiEdit', { file_path: file, edits: [first] })).toContain('could not')
})

test('an ambiguous edit is denied, because which place changes is unknown', () => {
  expect(edit(project(), 'unfold doubled', 'simp only [doubled]')).toContain('could not')
})

test('allows any change to a property file while nothing in it is approved', () => {
  const root = project({ 'lean/Shop/Properties.registry.json': JSON.stringify({ ...REGISTRY, approvals: [] }) })
  expect(edit(root, '(h : 0 ≤ n) :', '(h : 5 ≤ n) :')).toBeUndefined()
})

test.each(['lean/Shop/Properties.registry.json', 'lean/Other.registry.json', 'approvers', 'zodac.lock', 'lean/Shop/Cart.lean'])(
  'denies every edit to %s',
  (name) => {
    expect(write(join(project(), name), 'x')).toContain(name)
  },
)

test('a link to a protected file is protected too', () => {
  const root = project()
  symlinkSync(join(root, 'approvers'), join(root, 'src/link'))
  expect(write(join(root, 'src/link'), 'x')).toContain('approvers')
})

test('a second config further down does not hide the project a protected file belongs to', () => {
  const root = project({ 'lean/zodac.config.json': JSON.stringify({ lean: 'elsewhere' }) })
  for (const name of ['Shop/Properties.registry.json', 'Shop/Cart.lean']) expect(write(join(root, 'lean', name), 'x')).toContain(name)
  expect(edit(root, '0 ≤ doubled n', '0 ≤ n')).toContain('Shop.total_nonneg')
})

test('allows other files of a project, and every file outside one', () => {
  expect(write(join(project(), 'src/cart.ts'), 'x')).toBeUndefined()
  expect(write(join(project(), 'src/new/deep.ts'), 'x')).toBeUndefined()
  const outside = directory({ 'zodac.lock': 'x', 'A.registry.json': '{' })
  expect(write(join(outside, 'zodac.lock'), 'y')).toBeUndefined()
  expect(write(join(outside, 'A.registry.json'), 'y')).toBeUndefined()
})

test('denies when it cannot read what it needs', () => {
  expect(write(join(project({ 'zodac.config.json': '{' }), 'src/cart.ts'), 'x')).toContain('zodac.config.json')
  expect(write(join(project({ 'zodac.config.json': '{"lean":"lean","properties":{}}' }), 'src/cart.ts'), 'x')).toContain('properties')
  expect(edit(project({ 'lean/Shop/Properties.registry.json': '[]' }), 'omega', 'simp')).toContain('Properties.registry.json')
  const root = project()
  rmSync(join(root, 'lean/Shop/Properties.registry.json'))
  expect(write(join(root, 'lean/Shop/Properties.lean'), PROPERTIES)).toContain('Properties.registry.json')
})

test('denies malformed input and leaves other tools alone', () => {
  expect(run('{')).toContain('could not')
  expect(run('null')).toContain('could not')
  expect(call('Edit', {})).toContain('file_path')
  expect(call('Edit', { file_path: join(project(), 'lean/Shop/Properties.lean') })).toContain('could not')
  expect(call('Read', { file_path: '/x' })).toBeUndefined()
})

test('reads a real property file and a real generated file', () => {
  const source = readFileSync(join(GOLDEN, 'Properties.lean'), 'utf8')
  const listed = ['canSpend_positive', 'order_independent', 'closeCycles_iterates', 'overdraft_is_bounded']
  const root = project({
    'zodac.config.json': JSON.stringify({ ...CONFIG, properties: [{ module: 'Golden.CreditWallet.Properties', covers: [] }] }),
    'lean/Golden/CreditWallet/Properties.lean': source,
    'lean/Golden/CreditWallet/Properties.registry.json': JSON.stringify({ ...REGISTRY, properties: listed.map(property) }),
    'lean/Golden/CreditWallet/Rules.lean': readFileSync(join(GOLDEN, 'Rules.lean'), 'utf8'),
  })
  const file = join(root, 'lean/Golden/CreditWallet/Properties.lean')
  const change = (from: string, to: string) => {
    expect(source.split(from)).toHaveLength(2)
    return call('Edit', { file_path: file, old_string: from, new_string: to })
  }
  expect(change('  exact h.1\n', '  exact And.left h\n')).toBeUndefined()
  expect(change('(h : canSpend i a = true) : 0 < a', '(h : canSpend i a = true) : 0 ≤ a')).toContain('Golden.CreditWallet.canSpend_positive')
  expect(change('{ i with spends := l }', '{ i with spends := [] }')).toContain('Golden.CreditWallet.order_independent')
  expect(change('openNextTimes k (openNext j)', 'openNextTimes k j')).toContain('Golden.CreditWallet.closeCycles_iterates')
  expect(write(join(root, 'lean/Golden/CreditWallet/Rules.lean'), 'x')).toContain('Rules.lean')
})
