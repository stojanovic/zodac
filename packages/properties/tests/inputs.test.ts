import { createHash } from 'node:crypto'
import { queryObjects, setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { encode, type Value } from '@zodacjs/codec'
import type { AstExpr, AstFunction, AstType, AstTypeDecl, CmpOp } from '@zodacjs/frontend'
import fc from 'fast-check'
import { expect, test } from 'vitest'
import { drawRequests, type InputOptions, inputsFor, type Known, requestsFor } from '../src/inputs.ts'
import type { BinderType, Spec, Term } from '../src/runner.ts'

const RUNS = 300

const int: AstType = { kind: 'int' }
const nat: BinderType = { kind: 'nat' }
const v = (name: string): AstExpr => ({ kind: 'var', name })
const lit = (value: number): AstExpr => ({ kind: 'int', value: String(value) })
const field = (record: AstExpr, name: string): AstExpr => ({ kind: 'field', record, name })
const cmp = (op: CmpOp, left: AstExpr, right: AstExpr): AstExpr => ({ kind: 'cmp', op, left, right })
const and = (left: AstExpr, right: AstExpr): AstExpr => ({ kind: 'and', left, right })

const item: AstTypeDecl = {
  kind: 'record',
  name: 'M.Item',
  fields: [
    { name: 'day', type: int },
    { name: 'last', type: { kind: 'nullable', inner: int } },
  ],
}
const itemType: AstType = { kind: 'record', name: 'M.Item' }
type Item = { readonly day: bigint; readonly last: bigint | null }

const spec = (binders: Readonly<Record<string, BinderType>>, hypotheses: readonly Term[], types: readonly AstTypeDecl[] = [item]): Spec => ({
  binders: Object.entries(binders).map(([name, type]) => ({ name, type })),
  hypotheses,
  types,
})

const draw = <T extends readonly unknown[]>(from: Spec, options: InputOptions = {}): T[] =>
  fc.sample(inputsFor(from, options), { numRuns: RUNS, seed: 1 }) as unknown as T[]

const fn = (name: string, params: Readonly<Record<string, AstType>>, body: AstExpr): AstFunction => ({
  name,
  params: Object.entries(params).map(([param, type]) => ({ name: param, type })),
  result: { kind: 'bool' },
  body,
})

test('bounds that share variables are all met, their boundary values among the inputs', () => {
  const bounds = spec({ a: int, b: int, c: int }, [
    cmp('le', lit(0), v('a')),
    cmp('lt', v('a'), v('b')),
    cmp('le', v('b'), v('c')),
    cmp('le', v('c'), lit(1000)),
  ])
  const inputs = draw<[bigint, bigint, bigint]>(bounds)
  expect(inputs).toHaveLength(RUNS)
  for (const [a, b, c] of inputs) expect(0n <= a && a < b && b <= c && c <= 1000n, `${a} ${b} ${c}`).toBe(true)
  expect(inputs.some(([a]) => a === 0n)).toBe(true)
  expect(inputs.some(([, b, c]) => b === c)).toBe(true)
})

test('a sum on one side of a bound is moved through one of its terms', () => {
  const inputs = draw<[bigint, bigint]>(spec({ a: int, b: int }, [cmp('eq', { kind: 'bin', op: 'sub', left: v('a'), right: v('b') }, lit(7))]))
  for (const [a, b] of inputs) expect(a - b).toBe(7n)
})

test('fields that must equal a binder or each other are made equal, and a null never ends up in an int', () => {
  const last = field(v('i'), 'last')
  const inputs = draw<[Item, bigint]>(spec({ i: itemType, d: int }, [cmp('eq', last, v('d')), cmp('lt', v('d'), field(v('i'), 'day'))]))
  for (const [i, d] of inputs) {
    expect(typeof d).toBe('bigint')
    expect(i.last).toBe(d)
    expect(d < i.day).toBe(true)
  }
  for (const [i] of draw<[Item]>(spec({ i: itemType }, [cmp('eq', last, field(v('i'), 'day'))]))) expect(i.last).toBe(i.day)
  for (const [i] of draw<[Item]>(spec({ i: itemType }, [cmp('eq', last, { kind: 'null' })]))) expect(i.last).toBeNull()
})

test('a list that must be a reordering of another is one, in another order for some inputs', () => {
  const items: AstType = { kind: 'array', element: itemType }
  const inputs = draw<[Item[], Item[]]>(spec({ xs: items, ys: items }, [{ kind: 'perm', left: v('xs'), right: v('ys') }]))
  const keys = (list: readonly Item[]) => list.map((each) => `${each.day} ${each.last}`)
  for (const [xs, ys] of inputs) expect(keys(ys).sort()).toEqual(keys(xs).sort())
  expect(inputs.some(([xs, ys]) => keys(xs).join() !== keys(ys).join())).toBe(true)
})

test('every item of a list is repaired', () => {
  const xs: AstType = { kind: 'array', element: itemType }
  const each: AstExpr = { kind: 'every', array: v('xs'), item: 'x', body: cmp('eq', field(v('x'), 'day'), lit(12345)) }
  const inputs = draw<[Item[]]>(spec({ xs }, [each]))
  for (const [list] of inputs) for (const x of list) expect(x.day).toBe(12345n)
  expect(inputs.some(([list]) => list.length > 1)).toBe(true)
})

const isLate: Known = {
  run: (day: bigint) => day > 5000n,
  ast: fn('isLate', { day: int }, cmp('gt', v('day'), lit(5000))),
}
const isValid: Known = {
  run: (i: Item) => i.last === null && i.day > 5000n && i.day < 5010n,
  ast: fn(
    'isValid',
    { i: itemType },
    and(
      { kind: 'ifNull', value: field(v('i'), 'last'), then: { kind: 'bool', value: true }, else: { kind: 'bool', value: false } },
      and({ kind: 'call', fn: 'isLate', args: [field(v('i'), 'day')] }, cmp('lt', field(v('i'), 'day'), lit(5010))),
    ),
  ),
}

test('a called predicate is met by repairing the input through its AST, and what it calls is found in its own module first', () => {
  const never: Known = { run: () => false, ast: fn('isLate', { day: int }, { kind: 'bool', value: false }) }
  const functions = new Map([
    ['Other.isLate', never],
    ['M.isLate', isLate],
    ['M.isValid', isValid],
  ])
  const valid = spec({ i: itemType }, [{ kind: 'call', fn: 'M.isValid', args: [v('i')] }])
  for (const [i] of draw<[Item]>(valid, { functions })) expect((isValid.run as (i: Item) => boolean)(i), `${i.day} ${i.last}`).toBe(true)
})

test('a hypothesis on a function that is not known still gets every input, for Lean to judge', () => {
  const unknown = spec({ n: int }, [{ kind: 'call', fn: 'M.other', args: [v('n')] }])
  expect(draw(unknown)).toHaveLength(RUNS)
  expect(draw(spec({ n: int }, [{ kind: 'other', text: 'Prime n' }]))).toHaveLength(RUNS)
})

// Each input that is too deep fills the whole stack first, which can take a busy CI runner more than vitest's 5-second default.
test('an input too deep for the recursion of a hypothesis is replaced by one that is not', { timeout: 60_000 }, () => {
  const down = (n: bigint): boolean => (n <= 0n ? true : down(n - 1n))
  const known: Known = { run: down, ast: fn('down', { n: int }, { kind: 'bool', value: true }) }
  const counted = spec({ n: int }, [{ kind: 'call', fn: 'M.down', args: [v('n')] }])
  for (const [n] of draw<[bigint]>(counted, { functions: new Map([['M.down', known]]) })) expect(n).toBeLessThan(10n ** 6n)
})

test('a module input replaces the values of its type, as a binder and as the element of a list', () => {
  const fixed: Item = { day: 77n, last: 78n }
  const both = spec({ i: itemType, xs: { kind: 'array', element: itemType } }, [])
  const inputs = draw<[Item, Item[]]>(both, { inputs: { 'M.Item': fc.constant(fixed) } })
  for (const [i, xs] of inputs) {
    expect(i).toEqual(fixed)
    for (const x of xs) expect(x).toEqual(fixed)
  }
  expect(inputs.some(([, xs]) => xs.length > 0)).toBe(true)
})

test('a natural is mostly small and sometimes large, so a claim that fails only past a bound meets it', () => {
  const inputs = draw<[bigint]>(spec({ k: nat }, []))
  expect(inputs.filter(([k]) => k <= 8n).length).toBeGreaterThan(RUNS / 2)
  expect(inputs.some(([k]) => k > 100n)).toBe(true)
  expect(inputs.every(([k]) => k >= 0n)).toBe(true)
})

test('a type without values leaves its theorem undrawn, and an arbitrary that throws is an error', () => {
  const loop: AstTypeDecl = {
    kind: 'union',
    name: 'M.Loop',
    tag: 'kind',
    variants: [
      {
        fields: [
          { name: 'kind', type: { kind: 'literal', value: 'more' } },
          { name: 'next', type: { kind: 'union', name: 'M.Loop' } },
        ],
      },
    ],
  }
  const specs = new Map([
    ['endless', spec({ l: { kind: 'union', name: 'M.Loop' } }, [], [loop])],
    ['fine', spec({ i: itemType }, [])],
  ])
  const options = { runs: 5, seed: 1 }
  const { requests, undrawn } = drawRequests(specs, options)
  expect([...requests.keys()]).toEqual(['fine'])
  expect(undrawn.get('endless')).toContain('union M.Loop has no finite value')
  const broken = fc.constant(0n).map((): Value => {
    throw new Error('a fault in the inputs file')
  })
  expect(() => drawRequests(specs, { ...options, inputs: { 'M.Item': broken } })).toThrow('a fault in the inputs file')
})

test('a near miss moves one int, so it breaks a hypothesis for some inputs, and is off by default', () => {
  const xs: AstType = { kind: 'array', element: int }
  const reordered = spec({ xs, ys: xs }, [{ kind: 'perm', left: v('xs'), right: v('ys') }])
  const surplus = ([a, b]: [bigint[], bigint[]]) => {
    const rest = [...b]
    return a.filter((x) => (rest.includes(x) ? (rest.splice(rest.indexOf(x), 1), false) : true)).length
  }
  expect(draw<[bigint[], bigint[]]>(reordered).every((input) => surplus(input) === 0)).toBe(true)
  const moved = draw<[bigint[], bigint[]]>(reordered, { nearMiss: 1 }).map(surplus)
  expect(moved.every((count) => count <= 1)).toBe(true)
  expect(moved.filter((count) => count === 1).length).toBeGreaterThan(RUNS / 4)
})

test('a near miss moves an item of one list only, when a repair put the same item in two', () => {
  const xs: AstType = { kind: 'array', element: itemType }
  const inputs = draw<[Item[], Item[]]>(spec({ xs, ys: xs }, [{ kind: 'perm', left: v('xs'), right: v('ys') }]), { nearMiss: 1 })
  const keys = (list: readonly Item[]) => list.map((each) => `${each.day} ${each.last}`).sort()
  expect(inputs.filter(([a, b]) => keys(a).join() !== keys(b).join()).length).toBeGreaterThan(RUNS / 4)
})

test('no repair or near miss leaves a value its type refuses: a negative natural, a brand below its bound, a null int', () => {
  const small: AstTypeDecl = { kind: 'brand', name: 'M.Small', base: int, check: { param: 'n', predicate: cmp('lt', v('n'), lit(10)) } }
  const bounds = [cmp('lt', v('k'), lit(3)), cmp('lt', lit(5), v('s')), cmp('ne', field(v('i'), 'last'), { kind: 'null' })]
  const from = spec({ k: nat, s: { kind: 'brand', name: 'M.Small' }, i: itemType }, bounds, [item, small])
  for (const nearMiss of [0, 1]) {
    const inputs = draw<[bigint, bigint, Item]>(from, { nearMiss })
    for (const [k, s, i] of inputs) {
      expect(k >= 0n && s < 10n, `${k} ${s}`).toBe(true)
      expect(typeof i.day).toBe('bigint')
    }
    if (nearMiss === 0) expect(inputs.filter(([k, s, i]) => k < 3n && s > 5n && i.last !== null).length).toBeGreaterThan(0.9 * RUNS)
  }
})

const VALUES = ['open', 'in-progress', 'closed']
const text: AstType = { kind: 'text' }
const idType: AstType = { kind: 'brand', name: 'M.Id' }
const stateType: AstType = { kind: 'choice', name: 'M.State' }
const holdType: AstType = { kind: 'record', name: 'M.Hold' }
const str = (value: string): AstExpr => ({ kind: 'str', value })
const texted: readonly AstTypeDecl[] = [
  { kind: 'brand', name: 'M.Id', base: text, check: null },
  { kind: 'choice', name: 'M.State', values: VALUES },
  {
    kind: 'record',
    name: 'M.Hold',
    fields: [
      { name: 'id', type: idType },
      { name: 'state', type: stateType },
      { name: 'before', type: { kind: 'nullable', inner: stateType } },
    ],
  },
]
type Hold = { readonly id: string; readonly state: string; readonly before: string | null }

const holdsOnlyItsValues = (hold: Hold): boolean => VALUES.includes(hold.state) && (hold.before === null || VALUES.includes(hold.before))
const share = <T>(inputs: readonly T[], isMet: (input: T) => boolean): number => inputs.filter(isMet).length / inputs.length

test('two ids that must be equal are, as binders and as fields', () => {
  const plain = draw<[string, string]>(spec({ a: text, b: text }, [cmp('eq', v('a'), v('b'))], []))
  expect(share(plain, ([a, b]) => a === b)).toBeGreaterThanOrEqual(0.9)
  const inField = draw<[Hold, string]>(spec({ h: holdType, id: idType }, [cmp('eq', field(v('h'), 'id'), v('id'))], texted))
  expect(share(inField, ([h, id]) => h.id === id)).toBeGreaterThanOrEqual(0.9)
})

test('two ids or two fixed values that start equal and must differ are made to', () => {
  const inputs = { 'M.Id': fc.constant('id0'), 'M.State': fc.constant('open') }
  const ids = draw<[string, string]>(spec({ a: idType, b: idType }, [cmp('ne', v('a'), v('b'))], texted), { inputs })
  expect(share(ids, ([a, b]) => a !== b)).toBeGreaterThanOrEqual(0.9)
  const states = draw<[string, string]>(spec({ a: stateType, b: stateType }, [cmp('ne', v('a'), v('b'))], texted), { inputs })
  expect(share(states, ([a, b]) => a !== b)).toBeGreaterThanOrEqual(0.9)
  expect(states.flat().every((state) => VALUES.includes(state))).toBe(true)
})

test('a field is made equal to a fixed value, or moved to each of the other values', () => {
  const start = fc.constant({ id: 'id0', state: 'closed', before: null })
  const state = field(v('h'), 'state')
  const equal = draw<[Hold]>(spec({ h: holdType }, [cmp('eq', state, str('in-progress'))], texted), { inputs: { 'M.Hold': start } })
  expect(share(equal, ([h]) => h.state === 'in-progress')).toBe(1)
  const other = draw<[Hold]>(spec({ h: holdType }, [cmp('ne', state, str('closed'))], texted), { inputs: { 'M.Hold': start } })
  expect(new Set(other.map(([h]) => h.state))).toEqual(new Set(['open', 'in-progress']))
})

test('a value two fixed text types share is replaced by one its own type has', () => {
  const door: AstTypeDecl = { kind: 'choice', name: 'M.Door', values: ['open', 'shut'] }
  const from = spec(
    { d: { kind: 'choice', name: 'M.Door' }, s: stateType },
    [cmp('ne', v('d'), str('open')), cmp('ne', v('s'), str('open'))],
    [door, ...texted],
  )
  const inputs = draw<[string, string]>(from, { inputs: { 'M.Door': fc.constant('open'), 'M.State': fc.constant('open') } })
  expect(share(inputs, ([d, s]) => d === 'shut' && VALUES.includes(s) && s !== 'open')).toBeGreaterThanOrEqual(0.9)
  for (const [d, s] of inputs) expect(['open', 'shut'].includes(d) && VALUES.includes(s), `${d} ${s}`).toBe(true)
})

test('every id of a list is repaired', () => {
  const each: AstExpr = { kind: 'every', array: v('ids'), item: 'x', body: cmp('ne', v('x'), v('id')) }
  const from = spec({ ids: { kind: 'array', element: idType }, id: idType }, [each], texted)
  const inputs = draw<[string[], string]>(from, { inputs: { 'M.Id': fc.constant('id0') } })
  expect(share(inputs, ([ids, id]) => !ids.includes(id))).toBeGreaterThanOrEqual(0.9)
  expect(inputs.some(([ids]) => ids.length > 1)).toBe(true)
})

test('a called function that matches on a fixed text is met through the arm of the value, also where the match is a condition', () => {
  const state: AstType = { kind: 'choice', name: 'State' }
  const isOpen: AstExpr = {
    kind: 'match',
    on: 's',
    union: 'State',
    arms: [{ tag: 'open', body: { kind: 'bool', value: true } }],
    default: { kind: 'bool', value: false },
  }
  const [far, near] = [cmp('gt', v('n'), lit(500_000)), cmp('lt', v('n'), lit(-500_000))]
  const run = (s: string, n: bigint) => (s === 'open' ? n > 500_000n : n < -500_000n)
  const bodies: readonly AstExpr[] = [
    { kind: 'match', on: 's', union: 'State', arms: [{ tag: 'open', body: far }], default: near },
    { kind: 'if', cond: isOpen, then: far, else: near },
  ]
  for (const body of bodies) {
    const functions = new Map([['M.isFar', { run, ast: fn('isFar', { s: state, n: int }, body) }]])
    const from = spec({ s: stateType, n: int }, [{ kind: 'call', fn: 'M.isFar', args: [v('s'), v('n')] }], texted)
    const inputs = draw<[string, bigint]>(from, { functions, smallOnly: true })
    for (const [s, n] of inputs) expect(run(s, n), `${s} ${n}`).toBe(true)
    expect(new Set(inputs.map(([s]) => s))).toEqual(new Set(VALUES))
  }
})

test('a called function that matches on a union still reads its tag field, next to a fixed text type with the same values', () => {
  const variant = (tag: string) => ({
    fields: [
      { name: 'state', type: { kind: 'literal', value: tag } },
      { name: 'n', type: int },
    ] as const,
  })
  const door: AstTypeDecl = { kind: 'union', name: 'M.Door', tag: 'state', variants: [variant('open'), variant('closed')] }
  const n = field(v('d'), 'n')
  const body: AstExpr = {
    kind: 'match',
    on: 'd',
    union: 'Door',
    arms: [
      { tag: 'open', body: cmp('gt', n, lit(500_000)) },
      { tag: 'closed', body: cmp('lt', n, lit(-500_000)) },
    ],
    default: null,
  }
  type Door = { readonly state: string; readonly n: bigint }
  const run = (d: Door) => (d.state === 'open' ? d.n > 500_000n : d.n < -500_000n)
  const functions = new Map([['M.isFar', { run, ast: fn('isFar', { d: { kind: 'union', name: 'Door' } }, body) }]])
  const from = spec({ d: { kind: 'union', name: 'M.Door' } }, [{ kind: 'call', fn: 'M.isFar', args: [v('d')] }], [door, ...texted])
  const inputs = draw<[Door]>(from, { functions, smallOnly: true })
  for (const [d] of inputs) expect(run(d), `${d.state} ${d.n}`).toBe(true)
  expect(new Set(inputs.map(([d]) => d.state))).toEqual(new Set(['open', 'closed']))
})

test('no input holds a text its fixed text type does not have, or a text Lean cannot hold', () => {
  const [state, before] = [field(v('h'), 'state'), field(v('h'), 'before')]
  const hypotheses: readonly (readonly Term[])[] = [
    [],
    [cmp('ne', state, v('s'))],
    [cmp('eq', before, v('s'))],
    [cmp('ne', before, v('s')), cmp('ne', state, before)],
    [{ kind: 'every', array: v('hs'), item: 'x', body: cmp('ne', field(v('x'), 'state'), v('s')) }],
  ]
  for (const each of hypotheses) {
    for (const nearMiss of [0, 1]) {
      const from = spec({ h: holdType, s: stateType, hs: { kind: 'array', element: holdType } }, each, texted)
      for (const [h, s, hs] of draw<[Hold, string, Hold[]]>(from, { nearMiss })) expect(VALUES.includes(s) && [h, ...hs].every(holdsOnlyItsValues)).toBe(true)
    }
  }
  // Half of the tries are readable, so none of the draws runs out of them.
  const strange = { 'M.Id': fc.constantFrom('\ud800', 'a\udc00', '🙂', '🙂', '🙂', '🙂'), 'M.State': fc.constantFrom('gone', 'closed', 'closed', 'closed') }
  const kept = draw<[string, string]>(spec({ id: idType, s: stateType }, [cmp('ne', v('id'), str('none'))], texted), { inputs: strange })
  expect(new Set(kept.map((input) => input.join()))).toEqual(new Set(['🙂,closed']))
})

test('hypotheses no input can meet still end, with inputs of the right types', () => {
  const never = spec({ n: int }, [cmp('lt', v('n'), lit(0)), cmp('gt', v('n'), lit(0))])
  for (const [n] of draw<[Value]>(never)) expect(typeof n).toBe('bigint')
  let calls = 0
  const no: Known = { run: () => ++calls < 0, ast: fn('no', { n: int }, { kind: 'bool', value: false }) }
  const called = spec({ n: int }, [{ kind: 'call', fn: 'M.no', args: [v('n')] }])
  expect(draw(called, { functions: new Map([['M.no', no]]) })).toHaveLength(RUNS)
  expect(calls, 'the tries stop early, long before 24 for each input').toBeLessThan(RUNS * 24 * 0.75)
})

test('a statement without binders gets empty argument lists', () => {
  expect(draw(spec({}, []))).toEqual(Array.from({ length: RUNS }, () => []))
})

test('the same seed gives the same inputs, another seed gives others, and each theorem gets its runs', () => {
  const specs = new Map([
    ['one', spec({ a: int, b: int }, [cmp('lt', v('a'), v('b'))])],
    ['two', spec({ i: itemType }, [])],
  ])
  const requests = (seed: number) => requestsFor(specs, { runs: 50, seed, nearMiss: 0.3 })
  expect([...requests(4).values()].map((inputs) => inputs.length)).toEqual([50, 50])
  expect(requests(4)).toEqual(requests(4))
  expect(requests(4)).not.toEqual(requests(5))
})

const bounded = spec({ i: itemType, d: int }, [cmp('eq', field(v('i'), 'last'), v('d')), cmp('lt', v('d'), field(v('i'), 'day'))])
const itemList: AstType = { kind: 'array', element: itemType }
const reordering = spec({ xs: itemList, ys: itemList }, [
  { kind: 'perm', left: v('xs'), right: v('ys') },
  { kind: 'every', array: v('xs'), item: 'x', body: cmp('ne', field(v('x'), 'day'), lit(0)) },
])
const unmeetable = spec({ n: int }, [cmp('lt', v('n'), lit(0)), cmp('gt', v('n'), lit(0))])

test.each([
  { name: 'met', from: bounded, nearMiss: 0, sha256: 'b4e3547d73ff61e37df07056da0ef12305a52efd3600fa1894b171ad3d9a3bf0' },
  { name: 'met, then moved', from: bounded, nearMiss: 0.5, sha256: 'f9519643b594a2c3b8bcedf20d8f57770c15de92063dc1a8460752e4cf9ae24f' },
  { name: 'on a reordered list, met, then moved', from: reordering, nearMiss: 0.5, sha256: 'eda0d9c778cd0374c62b47a439e1452b1eea7d1cf73f64037c32fe54c2c03333' },
  { name: 'never met', from: unmeetable, nearMiss: 0, sha256: 'a673b14a6cf488c190c90d1b936ec41f2a78c2d12abfe7f9ba96664bb10f9e10' },
])('a seed keeps the inputs it has always given: hypotheses $name', ({ from, nearMiss, sha256 }) => {
  const inputs = requestsFor(new Map([['one', from]]), { runs: 200, seed: 7, nearMiss }).get('one') ?? []
  expect(inputs).toHaveLength(200)
  expect(createHash('sha256').update(encode(inputs)).digest('hex')).toBe(sha256)
})

test('a requested input is a plain array, whether or not its hypotheses were met', () => {
  const specs = new Map([
    ['met', bounded],
    ['never met', unmeetable],
    ['no hypotheses', spec({ n: int }, [])],
  ])
  for (const nearMiss of [0, 1]) {
    for (const [name, inputs] of requestsFor(specs, { runs: 50, seed: 1, nearMiss })) {
      expect(inputs).toHaveLength(50)
      for (const input of inputs) expect(Object.hasOwn(input, fc.cloneMethod), name).toBe(false)
    }
  }
})

function collectGarbage(): void {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  gc()
}

test('a try that failed is released while the next ones are drawn, also after a repair', { timeout: 60_000 }, () => {
  class Made {
    readonly day: bigint
    readonly last: bigint | null = null
    constructor(day: bigint) {
      this.day = day
    }
  }
  const COUNTED_AT = 1000
  let made = 0
  let alive: number | undefined
  const items = fc.bigInt({ min: 0n, max: 1000n }).map((day): Item => {
    made += 1
    if (made === COUNTED_AT) alive = queryObjects(Made, { format: 'count' })
    return new Made(day)
  })
  const no: Known = { run: () => false, ast: fn('no', { n: int }, { kind: 'bool', value: false }) }
  const ints: AstType = { kind: 'array', element: int }
  const from = spec({ a: int, b: int, i: itemType, xs: ints, ys: ints }, [
    cmp('lt', v('a'), v('b')),
    { kind: 'perm', left: v('xs'), right: v('ys') },
    { kind: 'call', fn: 'M.no', args: [v('a')] },
  ])
  draw(from, { functions: new Map([['M.no', no]]), inputs: { 'M.Item': items } })
  expect(alive).toBeGreaterThan(0)
  expect(alive).toBeLessThan(COUNTED_AT / 4)
})

test.each([
  { name: 'met on every third try', every: 3, nearMiss: 0 },
  { name: 'met on every third try, then moved', every: 3, nearMiss: 1 },
  { name: 'never met', every: Infinity, nearMiss: 0 },
])('a drawn input releases the tries made for it: hypotheses $name', async ({ every, nearMiss }) => {
  const tried: WeakRef<Item>[] = []
  const items = fc.bigInt({ min: 0n, max: 1000n }).map((day): Item => {
    const made: Item = { day, last: null }
    tried.push(new WeakRef(made))
    return made
  })
  let calls = 0
  const sometimes: Known = { run: () => ++calls % every === 0, ast: fn('sometimes', { i: itemType }, { kind: 'bool', value: false }) }
  const from = spec({ i: itemType }, [{ kind: 'call', fn: 'M.sometimes', args: [v('i')] }])
  const held = draw<[Item]>(from, { functions: new Map([['M.sometimes', sometimes]]), inputs: { 'M.Item': items }, nearMiss })
  expect(tried.length).toBeGreaterThan(held.length)
  // A WeakRef keeps its target until the job that made or read it ends.
  await new Promise((resolve) => setImmediate(resolve))
  collectGarbage()
  const drawn = new Set(held.map(([i]) => i))
  const alive = tried.map((ref) => ref.deref()).filter((i) => i !== undefined)
  // The tries of the last draw can outlive it. Inputs that kept theirs would keep at least one each.
  expect(alive.filter((i) => !drawn.has(i)).length).toBeLessThan(RUNS / 10)
})
