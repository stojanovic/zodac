import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { AstExpr, AstFunction, AstModule } from '@zodacjs/frontend'
import { expect, test } from 'vitest'
import { ConfigError, checkImportOrder, constructs, loadConfig, modulesMap, parseConfig } from '../src/config.ts'

const root = resolve(import.meta.dirname, '../../..')

const entry = (file: string, module: string, mustProve = true) => ({ file, module, mustProve })
const valid = { sourceRoot: 'src', lean: 'lean', modules: [entry('src/a.theorem.ts', 'A'), entry('src/sub/b.lean.ts', 'Sub.B', false)] }

test('parseConfig resolves every path against the config directory', () => {
  expect(parseConfig(valid, '/p')).toEqual({
    dir: '/p',
    sourceRoot: '/p/src',
    lean: '/p/lean',
    modules: [
      { file: '/p/src/a.theorem.ts', module: 'A', mustProve: true },
      { file: '/p/src/sub/b.lean.ts', module: 'Sub.B', mustProve: false },
    ],
    properties: [],
  })
})

const approvals = { signers: 'keys/approvers', branch: 'main' }
const covered = (properties: unknown) => ({ ...valid, properties, approvals })

test('parseConfig reads property files and approvals, with their paths resolved', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-config-'))
  writeFileSync(join(dir, 'inputs.ts'), 'export const inputs = {}\n')
  const properties = [
    { module: 'A.Properties', covers: ['A', 'Sub.B'], inputs: 'inputs.ts' },
    { module: 'Sub.Properties', covers: ['Sub.B'] },
  ]
  const config = parseConfig(covered(properties), dir)
  expect(config.properties).toEqual([{ ...properties[0], inputs: join(dir, 'inputs.ts') }, properties[1]])
  expect(config.approvals).toEqual({ signers: join(dir, 'keys/approvers'), branch: 'main' })
})

test('approvals may be left out only while no property file is listed', () => {
  expect(parseConfig({ ...valid, properties: [] }, '/p').approvals).toBeUndefined()
  expect(() => parseConfig({ ...valid, properties: [{ module: 'A.Properties', covers: ['A'] }] }, '/p')).toThrow("missing key 'approvals'")
})

test('modulesMap keys each file by its path relative to sourceRoot', () => {
  expect(modulesMap(parseConfig(valid, '/p'))).toEqual({ 'a.theorem.ts': 'A', 'sub/b.lean.ts': 'Sub.B' })
})

test('parseConfig accepts each of the three suffixes', () => {
  const modules = [entry('a.theorem.ts', 'A'), entry('b.zodac.ts', 'B'), entry('c.lean.ts', 'C')]
  expect(parseConfig({ ...valid, sourceRoot: '.', modules }, '/p').modules.map((m) => m.file)).toEqual(['/p/a.theorem.ts', '/p/b.zodac.ts', '/p/c.lean.ts'])
})

test.each([
  { label: 'a top-level array', json: [], message: 'the config must be a JSON object' },
  { label: 'null', json: null, message: 'the config must be a JSON object' },
  { label: 'an unknown top-level key', json: { ...valid, leanProject: 'x' }, message: "unknown key 'leanProject'" },
  { label: 'a missing sourceRoot', json: { lean: 'lean', modules: valid.modules }, message: "missing key 'sourceRoot'" },
  { label: 'an empty lean', json: { ...valid, lean: '' }, message: "'lean' must be a non-empty string" },
  { label: 'empty modules', json: { ...valid, modules: [] }, message: "'modules' must be a non-empty array" },
  { label: 'modules as an object', json: { ...valid, modules: {} }, message: "'modules' must be a non-empty array" },
  { label: 'a module that is not an object', json: { ...valid, modules: ['a.theorem.ts'] }, message: 'modules[0] must be a JSON object' },
  {
    label: 'an unknown module key',
    json: { ...valid, modules: [{ ...entry('src/a.theorem.ts', 'A'), proven: true }] },
    message: "unknown key 'modules[0].proven'",
  },
  {
    label: 'a module without mustProve',
    json: { ...valid, modules: [{ file: 'src/a.theorem.ts', module: 'A' }] },
    message: "missing key 'modules[0].mustProve'",
  },
  {
    label: 'mustProve as a string',
    json: { ...valid, modules: [{ ...entry('src/a.theorem.ts', 'A'), mustProve: 'true' }] },
    message: "'modules[0].mustProve' must be true or false",
  },
  { label: 'a plain .ts file', json: { ...valid, modules: [entry('src/a.ts', 'A')] }, message: "'modules[0].file' is 'src/a.ts'" },
  { label: 'a .theorem.js file', json: { ...valid, modules: [entry('src/a.theorem.js', 'A')] }, message: "'modules[0].file'" },
  { label: 'a file outside sourceRoot', json: { ...valid, modules: [entry('a.theorem.ts', 'A')] }, message: 'outside sourceRoot' },
  { label: 'a lower-case module', json: { ...valid, modules: [entry('src/a.theorem.ts', 'a')] }, message: "'modules[0].module' is 'a'" },
  {
    label: 'a repeated file',
    json: { ...valid, modules: [entry('src/a.theorem.ts', 'A'), entry('src/./a.theorem.ts', 'B')] },
    message: "'modules[1].file' repeats",
  },
  {
    label: 'a repeated module',
    json: { ...valid, modules: [entry('src/a.theorem.ts', 'A'), entry('src/b.theorem.ts', 'A')] },
    message: "'modules[1].module' repeats",
  },
  { label: 'properties as an object', json: covered({}), message: "'properties' must be an array" },
  { label: 'a null properties', json: covered(null), message: "'properties' must be an array" },
  { label: 'a property file without covers', json: covered([{ module: 'A.Properties' }]), message: "missing key 'properties[0].covers'" },
  {
    label: 'an unknown property file key',
    json: covered([{ module: 'A.Properties', covers: ['A'], input: 'x.ts' }]),
    message: "unknown key 'properties[0].input'",
  },
  { label: 'empty covers', json: covered([{ module: 'A.Properties', covers: [] }]), message: "'properties[0].covers' must be a non-empty array" },
  {
    label: 'a covered module that is not configured',
    json: covered([{ module: 'A.Properties', covers: ['A', 'C'] }]),
    message: "'properties[0].covers[1]' is 'C', which 'modules' does not list",
  },
  { label: 'a repeated covered module', json: covered([{ module: 'A.Properties', covers: ['A', 'A'] }]), message: "'properties[0].covers[1]'" },
  { label: 'covers in another order', json: covered([{ module: 'A.Properties', covers: ['Sub.B', 'A'] }]), message: "in the order of 'modules'" },
  { label: 'a property module without a namespace', json: covered([{ module: 'Properties', covers: ['A'] }]), message: "'properties[0].module'" },
  { label: 'a property module named as proofs are', json: covered([{ module: 'A.Equiv', covers: ['A'] }]), message: "'properties[0].module' is 'A.Equiv'" },
  { label: 'a module named as proofs are', json: { ...valid, modules: [entry('src/a.theorem.ts', 'A.Equiv')] }, message: "'modules[0].module' is 'A.Equiv'" },
  { label: 'a property module that is generated', json: covered([{ module: 'Sub.B', covers: ['A'] }]), message: "'properties[0].module' is 'Sub.B'" },
  {
    label: 'a repeated property module',
    json: covered([
      { module: 'A.Properties', covers: ['A'] },
      { module: 'A.Properties', covers: ['Sub.B'] },
    ]),
    message: "'properties[1].module' repeats",
  },
  {
    label: 'a missing inputs file',
    json: covered([{ module: 'A.Properties', covers: ['A'], inputs: 'none.ts' }]),
    message: "'properties[0].inputs' is 'none.ts', and there is no such file",
  },
  { label: 'approvals without a branch', json: { ...valid, approvals: { signers: 'approvers' } }, message: "missing key 'approvals.branch'" },
  { label: 'empty signers', json: { ...valid, approvals: { ...approvals, signers: '' } }, message: "'approvals.signers' must be a non-empty string" },
  { label: 'an unknown approvals key', json: { ...valid, approvals: { ...approvals, key: 'k' } }, message: "unknown key 'approvals.key'" },
])('parseConfig rejects $label', ({ json, message }) => {
  expect(() => parseConfig(json, '/p')).toThrow(ConfigError)
  expect(() => parseConfig(json, '/p')).toThrow(message)
})

test('loadConfig names the file in a parse error and resolves paths against its directory', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-config-'))
  const file = join(dir, 'zodac.config.json')
  writeFileSync(file, '{ "sourceRoot": ')
  await expect(loadConfig(file)).rejects.toThrow(file)
  writeFileSync(file, JSON.stringify(valid))
  await expect(loadConfig(file)).resolves.toMatchObject({ sourceRoot: join(dir, 'src'), lean: join(dir, 'lean') })
  writeFileSync(file, JSON.stringify({ ...valid, extra: 1 }))
  await expect(loadConfig(file)).rejects.toThrow(`${file}: unknown key 'extra'`)
})

test('the repository config lists the CI targets, and each file exists', async () => {
  const config = await loadConfig(join(root, 'zodac.config.json'))
  expect(config.lean).toBe(join(root, 'lean'))
  expect(config.modules.map((m) => [m.module, m.mustProve])).toEqual([
    ['Zodac.Calendar', true],
    ['Golden.Purchase', true],
    ['Golden.Decision', true],
    ['Golden.Ledger', true],
    ['Acceptance.Refactored', false],
    ['Acceptance.PayRules', true],
    ['Acceptance.PayPeriods', true],
    ['Golden.CreditWallet.Money', true],
    ['Golden.CreditWallet.Rules', true],
    ['Golden.CreditWallet.Wallet', true],
    ['Golden.CreditWallet.Cycles', true],
  ])
  for (const m of config.modules) expect(existsSync(m.file), m.file).toBe(true)
  const wallet = ['Money', 'Rules', 'Wallet', 'Cycles'].map((name) => `Golden.CreditWallet.${name}`)
  expect(config.properties).toEqual([
    { module: 'Golden.Purchase.Properties', covers: ['Golden.Purchase'] },
    { module: 'Golden.Decision.Properties', covers: ['Golden.Decision'] },
    { module: 'Golden.Ledger.Properties', covers: ['Golden.Ledger'] },
    { module: 'Golden.CreditWallet.Properties', covers: wallet },
  ])
  expect(config.approvals).toEqual({ signers: join(root, 'approvers'), branch: 'main' })
})

const int = { kind: 'int' } as const
const v = (name: string): AstExpr => ({ kind: 'var', name })
const fn = (name: string, body: AstExpr, extra: Partial<AstFunction> = {}): AstFunction => ({ name, params: [], result: int, body, ...extra })
const ast = (functions: readonly AstFunction[], imports: AstModule['imports'] = []): AstModule => ({
  version: 6,
  source: 'a.theorem.ts',
  imports,
  types: [],
  functions,
})
const imported = { source: 'b.theorem.ts', module: 'B', types: [], functions: [{ name: 'fromB', params: [], result: int }] }

test('checkImportOrder accepts imports listed earlier and rejects later or unlisted ones', () => {
  const config = parseConfig({ ...valid, sourceRoot: '.', modules: [entry('b.theorem.ts', 'B'), entry('a.theorem.ts', 'A')] }, '/p')
  expect(() => checkImportOrder(config, 'A', ast([], [imported]))).not.toThrow()
  expect(() => checkImportOrder(config, 'B', ast([], [{ ...imported, module: 'A' }]))).toThrow('B imports A, which the config lists after it: list A first')
  expect(() => checkImportOrder(config, 'A', ast([], [{ ...imported, module: 'C' }]))).toThrow('does not list')
  expect(() => checkImportOrder(config, 'A', ast([], [{ ...imported, module: 'A' }]))).toThrow(ConfigError)
  expect(() => checkImportOrder(config, 'Z', ast([]))).toThrow('not listed')
})

test('constructs finds each construct in a hand-written module', () => {
  const xs = v('xs')
  const functions = [
    fn('onUnion', v('t'), { recursion: { kind: 'union', param: 't' } }),
    fn('onList', v('xs'), { recursion: { kind: 'uncons', param: 'xs' } }),
    fn('countDown', v('n'), { recursion: { kind: 'countdown', param: 'n' } }),
    fn('outer__lambda1', v('x'), { lifted: { parent: 'outer', captures: [] } }),
    fn('outer', { kind: 'closure', fn: 'outer__lambda1', captures: [] }),
    fn('applies', { kind: 'apply', fn: v('f'), args: [] }),
    fn('identity', v('x'), { typeParams: ['T'] }),
    fn('callsImport', { kind: 'call', fn: 'fromB', args: [] }),
    fn('updates', { kind: 'update', record: { kind: 'var', name: 'r' }, type: 'R', fields: [] }),
    fn('literal', { kind: 'array', items: [] }),
    fn('splits', { kind: 'uncons', array: xs }),
    fn('all', { kind: 'every', array: xs, item: 'x', body: { kind: 'bool', value: true } }),
    fn('anyOf', { kind: 'some', array: xs, item: 'x', body: { kind: 'bool', value: true } }),
    fn('low', { kind: 'bin', op: 'min', left: v('a'), right: v('b') }),
    fn('high', { kind: 'bin', op: 'max', left: v('a'), right: v('b') }),
  ]
  const module = ast(functions, [imported])
  expect(Object.fromEntries(functions.map((f) => [f.name, constructs(module, f)]))).toEqual({
    onUnion: ['recursion:union'],
    onList: ['recursion:uncons'],
    countDown: ['recursion:countdown'],
    outer__lambda1: ['lambda'],
    outer: ['closure', 'lambda'],
    applies: ['apply'],
    identity: ['generic'],
    callsImport: ['import'],
    updates: ['update'],
    literal: ['array'],
    splits: ['uncons'],
    all: ['every'],
    anyOf: ['some'],
    low: ['minmax'],
    high: ['minmax'],
  })
})

test('constructs looks inside nested expressions and lists them in a fixed order', () => {
  const body: AstExpr = {
    kind: 'let',
    name: 'x',
    type: int,
    value: { kind: 'bin', op: 'max', left: v('a'), right: v('b') },
    body: {
      kind: 'match',
      on: 't',
      union: 'U',
      arms: [{ tag: 'a', body: { kind: 'some', array: { kind: 'array', items: [] }, item: 'i', body: v('i') } }],
      default: { kind: 'apply', fn: v('f'), args: [{ kind: 'uncons', array: v('xs') }] },
    },
  }
  expect(constructs(ast([]), fn('f', body))).toEqual(['apply', 'array', 'uncons', 'some', 'minmax'])
})

test('constructs does not count a type as an expression, a plain call, or a local name that shadows an import', () => {
  const body: AstExpr = {
    kind: 'let',
    name: 'xs',
    type: { kind: 'array', element: { kind: 'uncons', element: int } },
    value: { kind: 'emptyMap', value: { kind: 'array', element: int } },
    body: {
      kind: 'equals',
      type: { kind: 'array', element: int },
      left: { kind: 'call', fn: 'fromB', args: [] },
      right: { kind: 'bin', op: 'add', left: { kind: 'call', fn: 'helper', args: [] }, right: v('x') },
    },
  }
  const functions = [fn('fromB', v('x')), fn('helper', v('x')), fn('f', body)]
  expect(constructs(ast(functions, [imported]), fn('f', body))).toEqual([])
})

test('constructs walks a deeply nested body without overflowing the stack', () => {
  let body: AstExpr = { kind: 'bin', op: 'min', left: v('a'), right: v('b') }
  for (let i = 0; i < 100_000; i++) body = { kind: 'not', operand: body }
  expect(constructs(ast([]), fn('deep', body))).toEqual(['minmax'])
})
