import type { AstExpr, AstField, AstFunction, AstModule, AstParam, AstType, AstTypeDecl } from '@zodac/frontend'
import fc from 'fast-check'
import { integers } from './arbitrary.ts'

type Draw = { readonly below: (count: number) => number; readonly literal: () => bigint }

type Program = {
  readonly draw: Draw
  readonly types: readonly AstTypeDecl[]
  readonly functions: readonly AstFunction[]
  readonly feasible: Map<string, boolean>
}

// A field read on a narrowed variable: a `match` arm's variant fields, or a `matchResult` branch's value or error.
type Read = { readonly expr: AstExpr; readonly type: AstType }

type Site = {
  readonly program: Program
  readonly scope: readonly AstParam[]
  readonly reads: readonly Read[]
  // Variables a `match` or `matchResult` already narrowed here, so none is matched again inside its own arm.
  readonly matched: readonly string[]
  // Under a value that is bound to a name or iterated over: no `concat`, no `set` and no fold that builds an array or
  // a map, so every array and map a name holds has at most 8 elements, as an argument does, and a fold that squares
  // its accumulator still runs at most 8 times.
  readonly small: boolean
  readonly fresh: (prefix: string) => string
}

type UnionDecl = Extract<AstTypeDecl, { kind: 'union' }>
type ArrayType = Extract<AstType, { kind: 'array' }>

const INT: AstType = { kind: 'int' }
const BOOL: AstType = { kind: 'bool' }
const NON_ZERO: AstType = { kind: 'library', name: 'NonZero' }
const DIVISION_BY_ZERO: AstType = { kind: 'library', name: 'DivisionByZero' }
const OUTCOME: AstType = { kind: 'result', value: INT, error: DIVISION_BY_ZERO }
const nullable = (inner: AstType): AstType => ({ kind: 'nullable', inner })
const arrayOf = (element: AstType): ArrayType => ({ kind: 'array', element })
const orderedMap = (value: AstType): AstType => ({ kind: 'orderedMap', value })
// The types a program also uses as `T | null`, so `coalesce` can make each of them.
const COALESCIBLE = [INT, BOOL, NON_ZERO]
const TAG = 'tag'
const MAX_DEPTH = 4
const BIN_OPS = ['add', 'sub', 'mul'] as const
const DIV_OPS = ['div', 'mod'] as const
const CMP_OPS = ['lt', 'le', 'gt', 'ge', 'eq', 'ne'] as const
const EQ_OPS = ['eq', 'ne'] as const
const KINDS = [
  'int',
  'bool',
  'str',
  'null',
  'var',
  'bin',
  'cmp',
  'and',
  'or',
  'not',
  'if',
  'let',
  'record',
  'field',
  'call',
  'fold',
  'match',
  'ifNull',
  'coalesce',
  'cast',
  'ok',
  'err',
  'divide',
  'matchResult',
  'map',
  'filter',
  'concat',
  'length',
  'elementAt',
  'slice',
  'range',
  'sortBy',
  'equals',
  'emptyMap',
  'get',
  'set',
  'remove',
  'size',
  'entries',
] as const

export function sampleProgramModule(options: { readonly programs: number; readonly seed: number }): AstModule {
  if (!Number.isInteger(options.programs) || options.programs < 0) {
    throw new RangeError(`programs must be a non-negative integer, got ${options.programs}`)
  }
  const draws =
    options.programs === 0
      ? []
      : fc.sample(
          fc.gen().map((g): Draw => ({ below: (count) => g(fc.integer, { min: 0, max: count - 1 }), literal: () => g(integers) })),
          { numRuns: options.programs, seed: options.seed },
        )
  const programs = draws.map((draw, index) => program(draw, index))
  return {
    version: 4,
    source: 'generated',
    types: programs.flatMap((entry) => entry.types),
    functions: programs.flatMap((entry) => entry.functions),
  }
}

export function coverage(module: AstModule): Readonly<Record<string, number>> {
  const keys = [
    ...KINDS,
    ...[...BIN_OPS, ...DIV_OPS].map((op) => `bin:${op}`),
    ...CMP_OPS.map((op) => `cmp:${op}`),
    'field:nested',
    'fold:computed',
    'fold:field',
  ]
  const counts = new Map<string, number>(keys.map((key) => [key, 0]))
  const count = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1)
  const visit = (expr: AstExpr): void => {
    count(expr.kind)
    if (expr.kind === 'bin' || expr.kind === 'cmp') count(`${expr.kind}:${expr.op}`)
    if (expr.kind === 'field' && expr.record.kind === 'field') count('field:nested')
    if (expr.kind === 'fold' && expr.array.kind !== 'var') count('fold:computed')
    if (expr.kind === 'fold' && expr.array.kind === 'field') count('fold:field')
    children(expr).forEach(visit)
  }
  for (const fn of module.functions) visit(fn.body)
  return Object.fromEntries(counts)
}

function children(expr: AstExpr): readonly AstExpr[] {
  switch (expr.kind) {
    case 'int':
    case 'bool':
    case 'str':
    case 'null':
    case 'var':
    case 'emptyMap':
      return []
    case 'bin':
    case 'cmp':
    case 'and':
    case 'or':
    case 'divide':
    case 'concat':
    case 'equals':
      return [expr.left, expr.right]
    case 'map':
    case 'filter':
      return [expr.array, expr.body]
    case 'length':
      return [expr.array]
    case 'elementAt':
      return [expr.array, expr.index]
    case 'slice':
      return [expr.array, expr.start, expr.end]
    case 'range':
      return [expr.start, expr.end]
    case 'sortBy':
      return [expr.array, expr.key]
    case 'get':
    case 'remove':
      return [expr.map, expr.key]
    case 'set':
      return [expr.map, expr.key, expr.value]
    case 'size':
    case 'entries':
      return [expr.map]
    case 'not':
      return [expr.operand]
    case 'if':
      return [expr.cond, expr.then, expr.else]
    case 'ifNull':
      return [expr.value, expr.then, expr.else]
    case 'let':
      return [expr.value, expr.body]
    case 'record':
      return expr.fields.map((entry) => entry.value)
    case 'field':
      return [expr.record]
    case 'call':
      return expr.args
    case 'fold':
      return [expr.array, expr.init, expr.body]
    case 'match':
      return [...expr.arms.map((arm) => arm.body), ...(expr.default === null ? [] : [expr.default])]
    case 'coalesce':
      return [expr.value, expr.fallback]
    case 'cast':
    case 'ok':
      return [expr.value]
    case 'err':
      return [expr.error]
    case 'matchResult':
      return [expr.ok, expr.err]
    default:
      throw new Error(`unknown expression kind ${JSON.stringify((expr as { kind: unknown }).kind)}`)
  }
}

function program(draw: Draw, index: number): { readonly types: readonly AstTypeDecl[]; readonly functions: readonly AstFunction[] } {
  const types: AstTypeDecl[] = []
  const records: AstType[] = []
  const typeCount = 1 + draw.below(3)
  for (let j = 0; j < typeCount; j += 1) {
    // A field may hold an earlier record type, so records nest without a type ever reaching itself.
    const fieldType = (): AstType => {
      const element = records.length > 0 && draw.below(2) === 0 ? pick(draw, records) : pick(draw, [INT, BOOL])
      const shape = draw.below(4)
      if (shape === 0) return { kind: 'array', element }
      return shape === 1 && element.kind !== 'record' ? nullable(element) : element
    }
    const name = `p${index}T${j}`
    types.push({ kind: 'record', name, fields: Array.from({ length: 1 + draw.below(3) }, (_, k) => ({ name: `f${k}`, type: fieldType() })) })
    records.push({ kind: 'record', name })
  }
  types.push({
    kind: 'union',
    name: `p${index}T${typeCount}`,
    tag: TAG,
    variants: Array.from({ length: 2 + draw.below(2) }, (_, k) => ({
      fields: [
        { name: TAG, type: { kind: 'literal', value: `v${k}` } },
        ...Array.from({ length: draw.below(3) }, (_, m): AstField => ({ name: `f${m}`, type: pick(draw, [INT, BOOL, ...records]) })),
      ],
    })),
  })
  const functions: AstFunction[] = []
  // At least two functions, so every program has a function with something earlier to call.
  const count = 2 + draw.below(3)
  for (let j = 0; j < count; j += 1) functions.push(generateFunction({ draw, types, functions: [...functions], feasible: new Map() }, `p${index}f${j}`))
  return { types, functions }
}

function generateFunction(program: Program, name: string): AstFunction {
  const { draw, types } = program
  const values = valueTypes(types)
  const paramTypes = [...values, ...values.map((element): AstType => ({ kind: 'array', element }))]
  const params = Array.from({ length: 1 + draw.below(3) }, (_, k): AstParam => ({ name: `a${k}`, type: pick(draw, paramTypes) }))
  let next = 0
  const fresh = (prefix: string) => {
    next += 1
    return `${prefix}${next - 1}`
  }
  const site: Site = { program, scope: params, reads: [], matched: [], small: false, fresh }
  // An array result is drawn only when a parameter has that type, and a record result only when the body can build
  // it: a record with an array field may have no array to fill it with.
  const arrays = params.filter((param) => param.type.kind === 'array')
  const buildable = values.filter((type) => feasible(site, type, MAX_DEPTH))
  const result = arrays.length > 0 && draw.below(4) === 0 ? pick(draw, arrays).type : pick(draw, buildable)
  // A caller may bind or iterate over what this function returns.
  return { name, params, result, body: expression(smallFor(site, result), result, MAX_DEPTH) }
}

function valueTypes(types: readonly AstTypeDecl[]): readonly AstType[] {
  const named = types.flatMap((decl): AstType[] => {
    if (decl.kind === 'record') return [{ kind: 'record', name: decl.name }]
    if (decl.kind === 'union') return [{ kind: 'union', name: decl.name }]
    return []
  })
  return [INT, BOOL, ...named, NON_ZERO, DIVISION_BY_ZERO, OUTCOME, ...COALESCIBLE.map(nullable), ...mapValues(types).map(orderedMap)]
}

// The value types of a program's ordered maps: `int`, and its first record.
function mapValues(types: readonly AstTypeDecl[]): readonly AstType[] {
  const first = types.find((decl) => decl.kind === 'record')
  return first === undefined ? [INT] : [INT, { kind: 'record', name: first.name }]
}

function holdsCollection(types: readonly AstTypeDecl[], type: AstType): boolean {
  switch (type.kind) {
    case 'array':
    case 'orderedMap':
    case 'entry':
      return true
    case 'nullable':
      return holdsCollection(types, type.inner)
    case 'result':
      return holdsCollection(types, type.value) || holdsCollection(types, type.error)
    case 'record':
    case 'union': {
      const decl = declOf(types, type.name)
      const fields = decl.kind === 'record' ? decl.fields : decl.kind === 'union' ? decl.variants.flatMap((variant) => variant.fields) : []
      return fields.some((entry) => holdsCollection(types, entry.type))
    }
    default:
      return false
  }
}

function keepSmall(site: Site): Site {
  return { ...site, small: true }
}

// The site for a value bound to a name: small when the value can hold an array or a map.
function smallFor(site: Site, type: AstType): Site {
  return holdsCollection(site.program.types, type) ? keepSmall(site) : site
}

function pick<T>(draw: Draw, items: readonly T[]): T {
  const item = items[draw.below(items.length)]
  if (item === undefined) throw new Error('nothing to pick from')
  return item
}

function shuffled<T>(draw: Draw, items: readonly T[]): readonly T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = draw.below(i + 1)
    ;[result[i], result[j]] = [result[j] as T, result[i] as T]
  }
  return result
}

function sameType(a: AstType, b: AstType): boolean {
  switch (a.kind) {
    case 'record':
    case 'union':
    case 'brand':
    case 'library':
      return b.kind === a.kind && b.name === a.name
    case 'array':
      return b.kind === 'array' && sameType(a.element, b.element)
    case 'nullable':
      return b.kind === 'nullable' && sameType(a.inner, b.inner)
    case 'result':
      return b.kind === 'result' && sameType(a.value, b.value) && sameType(a.error, b.error)
    case 'literal':
      return b.kind === 'literal' && b.value === a.value
    case 'orderedMap':
    case 'entry':
      return (b.kind === 'orderedMap' || b.kind === 'entry') && b.kind === a.kind && sameType(a.value, b.value)
    default:
      return b.kind === a.kind
  }
}

// Whether `expression` can build a value of `type` within `budget` levels. Each case matches a choice `choices`
// offers under the same condition, so a feasible type never leaves `choices` empty. It may say no where `choices`
// still finds a way (a `let`, `if`, `match` or `ifNull`), which only means fewer types are drawn.
function feasible(site: Site, type: AstType, budget: number): boolean {
  // The answer depends only on the types in scope and in reads, so names are left out of the key.
  const key = JSON.stringify([site.scope.map((param) => param.type), site.reads.map((read) => read.type), type, budget])
  const memo = site.program.feasible
  const known = memo.get(key)
  if (known !== undefined) return known
  const answer = computeFeasible(site, type, budget)
  memo.set(key, answer)
  return answer
}

function computeFeasible(site: Site, type: AstType, budget: number): boolean {
  if (budget < 1) return false
  if (site.scope.some((param) => sameType(param.type, type))) return true
  if (type.kind === 'int' || type.kind === 'bool' || type.kind === 'nullable' || type.kind === 'orderedMap') return true
  if (budget < 2) return false
  const inner = budget - 1
  // A `range` of literals, a map's `entries`, or a `map` over a range.
  if (type.kind === 'array' && (type.element.kind === 'int' || type.element.kind === 'entry')) return true
  if (type.kind === 'array' && budget >= 3 && feasible(site, type.element, inner)) return true
  if (site.reads.some((read) => sameType(read.type, type))) return true
  if (variants(site, type, inner).length > 0) return true
  if (type.kind === 'result' && (feasible(site, type.value, inner) || feasible(site, type.error, inner))) return true
  if (coalescible(site, type, inner)) return true
  return callable(site, type, inner).length > 0 || readable(site, type, inner).length > 0
}

// The field lists of a record type, or the variants of a union type, whose fields can all be built within `budget`.
function variants(site: Site, type: AstType, budget: number): readonly (readonly AstField[])[] {
  if (type.kind !== 'record' && type.kind !== 'union') return []
  const decl = declOf(site.program.types, type.name)
  const all =
    decl.kind === 'record' && type.kind === 'record'
      ? [decl.fields]
      : decl.kind === 'union' && type.kind === 'union'
        ? decl.variants.map((variant) => variant.fields)
        : []
  return all.filter((fields) => fields.every((entry) => entry.type.kind === 'literal' || feasible(site, entry.type, budget)))
}

function coalescible(site: Site, type: AstType, budget: number): boolean {
  return COALESCIBLE.some((candidate) => sameType(candidate, type)) && feasible(site, type, budget)
}

// Record types with a field of `type` that can be built within `budget`.
function readable(site: Site, type: AstType, budget: number): readonly AstTypeDecl[] {
  return site.program.types.filter(
    (decl) => decl.kind === 'record' && decl.fields.some((entry) => sameType(entry.type, type)) && feasible(site, { kind: 'record', name: decl.name }, budget),
  )
}

// Earlier functions returning `type` whose arguments can all be built within `budget`.
function callable(site: Site, type: AstType, budget: number): readonly AstFunction[] {
  return site.program.functions.filter((callee) => sameType(callee.result, type) && callee.params.every((param) => feasible(site, param.type, budget)))
}

function bind(site: Site, name: string, type: AstType): Site {
  return { ...site, scope: [...site.scope, { name, type }] }
}

// A callback's item; an entry's `key` and `value` become field reads on it.
function bindItem(site: Site, name: string, type: AstType): Site {
  const bound = bind(site, name, type)
  if (type.kind !== 'entry') return bound
  const item: AstExpr = { kind: 'var', name }
  const reads: Read[] = [
    { expr: { kind: 'field', record: item, name: 'key' }, type: INT },
    { expr: { kind: 'field', record: item, name: 'value' }, type: type.value },
  ]
  return { ...bound, reads: [...bound.reads, ...reads] }
}

// The array types a fold, `map`, `filter`, `sortBy`, `length` or `equals` runs over: parameters, call results, record
// fields, a range, and each map type's entries.
function arraySources(site: Site, budget: number): readonly ArrayType[] {
  const { types, functions } = site.program
  const fieldTypes = types.flatMap((decl) => (decl.kind === 'record' ? decl.fields.map((entry) => entry.type) : []))
  const entries = mapValues(types).map((value) => arrayOf({ kind: 'entry', value }))
  const candidates = [...site.scope.map((param) => param.type), ...functions.map((callee) => callee.result), ...fieldTypes, arrayOf(INT), ...entries]
  return candidates.filter(
    (candidate, index, all): candidate is ArrayType =>
      candidate.kind === 'array' && all.findIndex((other) => sameType(other, candidate)) === index && feasible(site, candidate, budget),
  )
}

function small(draw: Draw, low: number, high: number): AstExpr {
  return { kind: 'int', value: String(low + draw.below(high - low + 1)) }
}

// Half the indices and keys are small literals, so they land inside an array or on a map's key, not only far outside.
function index(site: Site, budget: number): AstExpr {
  const { draw } = site.program
  return draw.below(2) === 0 ? small(draw, -2, 9) : expression(site, INT, budget)
}

function arrayChoices(site: Site, type: ArrayType, budget: number): readonly (() => AstExpr)[] {
  const { draw } = site.program
  const { element } = type
  const found: (() => AstExpr)[] = []
  // Literal bounds keep a range at most 8 long.
  if (element.kind === 'int') found.push(() => ({ kind: 'range', start: small(draw, -3, 3), end: small(draw, -3, 5) }))
  if (element.kind === 'entry') found.push(() => ({ kind: 'entries', map: expression(site, orderedMap(element.value), budget) }))
  const from = arraySources(site, budget).filter((source) => feasible(bindItem(site, '', source.element), element, budget))
  if (from.length > 0) {
    found.push(() => {
      const source = pick(draw, from)
      const item = site.fresh('item')
      return { kind: 'map', array: expression(keepSmall(site), source, budget), item, body: expression(bindItem(site, item, source.element), element, budget) }
    })
  }
  if (!feasible(site, type, budget)) return found
  found.push(() => {
    const item = site.fresh('item')
    return { kind: 'filter', array: expression(keepSmall(site), type, budget), item, body: expression(bindItem(site, item, element), BOOL, budget) }
  })
  found.push(() => ({ kind: 'slice', array: expression(site, type, budget), start: index(site, budget), end: index(site, budget) }))
  found.push(() => {
    const item = site.fresh('item')
    return { kind: 'sortBy', array: expression(keepSmall(site), type, budget), item, key: expression(bindItem(site, item, element), INT, budget) }
  })
  if (site.small) return found
  const concat = (): AstExpr => ({ kind: 'concat', left: expression(site, type, budget), right: expression(site, type, budget) })
  return [...found, ...Array.from({ length: GROW_WEIGHT }, () => concat)]
}

// The body of a fold that builds an array or a map, at `budget` of at least 2. Its accumulator is out of scope except
// as the first operand of one step. A map starts empty and only gains or loses one key an item, so it never outgrows
// the array the fold runs over; an array may gain a small array an item, so that fold is drawn only outside a bound
// value.
function grow(site: Site, acc: AstParam, budget: number): AstExpr {
  const { draw } = site.program
  const { type } = acc
  const own: AstExpr = { kind: 'var', name: acc.name }
  if (type.kind === 'orderedMap') {
    const steps: (() => AstExpr)[] = [() => ({ kind: 'remove', map: own, key: index(site, budget - 1) })]
    if (feasible(site, type.value, budget - 1)) {
      const set = (): AstExpr => ({ kind: 'set', map: own, key: index(site, budget - 1), value: expression(site, type.value, budget - 1) })
      steps.push(set, set)
    }
    return pick(draw, steps)()
  }
  const steps: (() => AstExpr)[] = [() => expression(site, type, budget)]
  if (feasible(site, type, budget - 1)) {
    const concat = (): AstExpr => ({ kind: 'concat', left: own, right: expression(site, type, budget - 1) })
    steps.push(concat, concat)
  }
  return pick(draw, steps)()
}

// The `else` branch of `ifNull` on `param`, where it holds its non-null type.
function nonNull(site: Site, param: AstParam): Site {
  if (param.type.kind !== 'nullable') throw new Error(`${param.name} is not nullable`)
  const type = param.type.inner
  return { ...site, scope: site.scope.map((entry) => (entry === param ? { name: param.name, type } : entry)) }
}

function narrowed(site: Site, on: string, fields: readonly AstField[]): Site {
  const reads = fields.map((entry): Read => ({ expr: { kind: 'field', record: { kind: 'var', name: on }, name: entry.name }, type: entry.type }))
  return { ...site, reads: [...site.reads, ...reads], matched: [...site.matched, on] }
}

function declOf(types: readonly AstTypeDecl[], name: string): AstTypeDecl {
  const decl = types.find((candidate) => candidate.name === name)
  if (decl === undefined) throw new Error(`unknown type ${name}`)
  return decl
}

function unionOf(types: readonly AstTypeDecl[], type: AstType): UnionDecl {
  const decl = type.kind === 'union' ? declOf(types, type.name) : undefined
  if (decl?.kind !== 'union') throw new Error(`${JSON.stringify(type)} is not a union type`)
  return decl
}

function tagOf(decl: UnionDecl, fields: readonly AstField[]): string | boolean {
  const field = fields.find((entry) => entry.name === decl.tag)
  if (field?.type.kind !== 'literal') throw new Error(`a variant of ${decl.name} has no literal tag field`)
  return field.type.value
}

function tagLiteral(value: string | boolean): AstExpr {
  return typeof value === 'string' ? { kind: 'str', value } : { kind: 'bool', value }
}

// Every subexpression is at most `budget` levels deep, counting this node as one level.
function expression(site: Site, type: AstType, budget: number): AstExpr {
  // A value that holds no array or map carries none out, so what it is built from need not stay small.
  const at = site.small && !holdsCollection(site.program.types, type) ? { ...site, small: false } : site
  return pick(site.program.draw, choices(at, type, budget))()
}

// Calls, field reads and the narrowing forms need a matching earlier function, record field or variable, so they
// are weighted up to be drawn about as often as the constructs that are always available.
const CALL_WEIGHT = 3
const FIELD_WEIGHT = 2
const NARROW_WEIGHT = 2
// `concat`, `set` and a fold that builds an array or a map are drawn only outside a bound value.
const GROW_WEIGHT = 3

function choices(site: Site, type: AstType, budget: number): readonly (() => AstExpr)[] {
  const { draw, types } = site.program
  const found: (() => AstExpr)[] = []
  const add = (weight: number, make: () => AstExpr) => {
    for (let k = 0; k < weight; k += 1) found.push(make)
  }
  const vars = site.scope.filter((param) => sameType(param.type, type))
  if (vars.length > 0) found.push(() => ({ kind: 'var', name: pick(draw, vars).name }))
  if (type.kind === 'int') found.push(() => ({ kind: 'int', value: String(draw.literal()) }))
  if (type.kind === 'bool') found.push(() => ({ kind: 'bool', value: draw.below(2) === 0 }))
  if (type.kind === 'nullable') found.push(() => ({ kind: 'null' }))
  if (type.kind === 'orderedMap') found.push(() => ({ kind: 'emptyMap', value: type.value }))
  if (budget < 2) return found
  const inner = budget - 1
  const reads = site.reads.filter((read) => sameType(read.type, type))
  if (reads.length > 0) add(FIELD_WEIGHT, () => pick(draw, reads).expr)
  if (type.kind === 'int') {
    found.push(() => ({ kind: 'bin', op: pick(draw, BIN_OPS), left: expression(site, INT, inner), right: expression(site, INT, inner) }))
    if (feasible(site, NON_ZERO, inner)) {
      found.push(() => ({ kind: 'bin', op: pick(draw, DIV_OPS), left: expression(site, INT, inner), right: expression(site, NON_ZERO, inner) }))
    }
  }
  if (type.kind === 'bool') {
    found.push(() => ({ kind: 'cmp', op: pick(draw, CMP_OPS), left: expression(site, INT, inner), right: expression(site, INT, inner) }))
    found.push(() => ({ kind: 'cmp', op: pick(draw, EQ_OPS), left: expression(site, BOOL, inner), right: expression(site, BOOL, inner) }))
    found.push(() => ({ kind: draw.below(2) === 0 ? 'and' : 'or', left: expression(site, BOOL, inner), right: expression(site, BOOL, inner) }))
    found.push(() => ({ kind: 'not', operand: expression(site, BOOL, inner) }))
  }
  const sources = readable(site, type, inner)
  if (sources.length > 0) {
    add(FIELD_WEIGHT, () => {
      const decl = pick(draw, sources)
      if (decl.kind !== 'record') throw new Error(`${decl.name} is not a record`)
      const name = pick(
        draw,
        decl.fields.filter((entry) => sameType(entry.type, type)),
      ).name
      return { kind: 'field', record: expression(site, { kind: 'record', name: decl.name }, inner), name }
    })
  }
  const shapes = variants(site, type, inner)
  if ((type.kind === 'record' || type.kind === 'union') && shapes.length > 0) {
    const tagged = type.kind === 'union' ? unionOf(types, type) : undefined
    found.push(() => ({
      kind: 'record',
      type: type.name,
      fields: pick(draw, shapes).map((entry) => ({
        name: entry.name,
        value:
          tagged !== undefined && entry.name === tagged.tag && entry.type.kind === 'literal'
            ? tagLiteral(entry.type.value)
            : expression(site, entry.type, inner),
      })),
    }))
  }
  if (type.kind === 'nullable') {
    // A value of the inner type is a `T | null` as it is, and `nonZero(n)` makes a `NonZero | null`.
    if (feasible(site, type.inner, inner)) found.push(() => expression(site, type.inner, inner))
    if (sameType(type.inner, NON_ZERO) && budget >= 3) {
      found.push(() => {
        const value = expression(site, INT, budget - 2)
        return {
          kind: 'if',
          cond: { kind: 'cmp', op: 'ne', left: value, right: { kind: 'int', value: '0' } },
          then: { kind: 'cast', brand: 'NonZero', value },
          else: { kind: 'null' },
        }
      })
    }
  }
  if (type.kind === 'result') {
    if (feasible(site, type.value, inner)) found.push(() => ({ kind: 'ok', value: expression(site, type.value, inner) }))
    if (feasible(site, type.error, inner)) found.push(() => ({ kind: 'err', error: expression(site, type.error, inner) }))
    if (sameType(type, OUTCOME))
      found.push(() => ({ kind: 'divide', op: pick(draw, DIV_OPS), left: expression(site, INT, inner), right: expression(site, INT, inner) }))
  }
  if (coalescible(site, type, inner)) {
    found.push(() => ({ kind: 'coalesce', value: expression(site, nullable(type), inner), fallback: expression(site, type, inner) }))
  }
  const maps = mapValues(types)
  if (type.kind === 'int') {
    const arrays = arraySources(site, inner)
    if (arrays.length > 0) found.push(() => ({ kind: 'length', array: expression(site, pick(draw, arrays), inner) }))
    found.push(() => ({ kind: 'size', map: expression(site, orderedMap(pick(draw, maps)), inner) }))
  }
  if (type.kind === 'bool') {
    const records = types.flatMap((decl): AstType[] => (decl.kind === 'record' ? [{ kind: 'record', name: decl.name }] : []))
    const comparable = [INT, BOOL, ...records.filter((record) => feasible(site, record, inner)), ...arraySources(site, inner)]
    found.push(() => {
      const compared = pick(draw, comparable)
      return { kind: 'equals', type: compared, left: expression(site, compared, inner), right: expression(site, compared, inner) }
    })
  }
  if (type.kind === 'nullable') {
    const items = arrayOf(type.inner)
    if (feasible(site, items, inner)) found.push(() => ({ kind: 'elementAt', array: expression(site, items, inner), index: index(site, inner) }))
    if (maps.some((value) => sameType(value, type.inner))) {
      found.push(() => ({ kind: 'get', map: expression(site, orderedMap(type.inner), inner), key: index(site, inner) }))
    }
  }
  if (type.kind === 'array') found.push(...arrayChoices(site, type, inner))
  if (type.kind === 'orderedMap') {
    if (!site.small && feasible(site, type.value, inner)) {
      add(GROW_WEIGHT, () => ({ kind: 'set', map: expression(site, type, inner), key: index(site, inner), value: expression(site, type.value, inner) }))
    }
    found.push(() => ({ kind: 'remove', map: expression(site, type, inner), key: index(site, inner) }))
  }
  const lets = valueTypes(types).filter((valueType) => feasible(site, valueType, inner) && feasible(bind(site, '', valueType), type, inner))
  if (lets.length > 0) {
    found.push(() => {
      const valueType = pick(draw, lets)
      const name = site.fresh('v')
      const value = expression(smallFor(site, valueType), valueType, inner)
      return { kind: 'let', name, type: valueType, value, body: expression(bind(site, name, valueType), type, inner) }
    })
  }
  const callees = callable(site, type, inner)
  if (callees.length > 0) {
    add(CALL_WEIGHT, () => {
      const callee = pick(draw, callees)
      return { kind: 'call', fn: callee.name, args: callee.params.map((param) => expression(smallFor(site, param.type), param.type, inner)) }
    })
  }
  // A fold runs over any array expression it can build: a parameter, a call, a field read, a range, a map's entries,
  // a `let` or an `if`.
  const arrayTypes = arraySources(site, inner)
  const growing = type.kind === 'array' || type.kind === 'orderedMap'
  const room = type.kind === 'array' ? !site.small && inner >= 2 : type.kind !== 'orderedMap' || inner >= 2
  if (arrayTypes.length > 0 && feasible(site, type, inner) && room) {
    add(growing ? GROW_WEIGHT : 1, () => {
      const arrayType = pick(draw, arrayTypes)
      const array = expression(keepSmall(site), arrayType, inner)
      const acc = site.fresh('acc')
      const item = site.fresh('item')
      const inside = smallFor(site, type)
      const init: AstExpr = type.kind === 'orderedMap' ? { kind: 'emptyMap', value: type.value } : expression(inside, type, inner)
      const body = growing
        ? grow(bindItem(inside, item, arrayType.element), { name: acc, type }, inner)
        : expression(bindItem(bind(inside, acc, type), item, arrayType.element), type, inner)
      return { kind: 'fold', array, init, acc, item, body }
    })
  }
  if (!feasible(site, type, inner)) return found
  found.push(() => ({ kind: 'if', cond: expression(site, BOOL, inner), then: expression(site, type, inner), else: expression(site, type, inner) }))
  // A branch of a narrowing form only gains reads, or trades a `T | null` variable for a `T` one; `feasible` holds
  // for a nullable type unconditionally, so a type feasible here stays feasible in every branch.
  const nullables = site.scope.filter((param) => param.type.kind === 'nullable')
  if (nullables.length > 0) {
    add(NARROW_WEIGHT, () => {
      const param = pick(draw, nullables)
      return {
        kind: 'ifNull',
        value: { kind: 'var', name: param.name },
        then: expression(site, type, inner),
        else: expression(nonNull(site, param), type, inner),
      }
    })
  }
  const unions = site.scope.filter((param) => param.type.kind === 'union' && !site.matched.includes(param.name))
  if (unions.length > 0) {
    add(NARROW_WEIGHT, () => {
      const param = pick(draw, unions)
      const decl = unionOf(types, param.type)
      const order = shuffled(draw, decl.variants)
      const withDefault = order.length > 1 && draw.below(2) === 0
      const arms = order.slice(0, withDefault ? 1 + draw.below(order.length - 1) : order.length).map((variant) => ({
        tag: tagOf(decl, variant.fields),
        body: expression(
          narrowed(
            site,
            param.name,
            variant.fields.filter((entry) => entry.name !== decl.tag),
          ),
          type,
          inner,
        ),
      }))
      return { kind: 'match', on: param.name, union: decl.name, arms, default: withDefault ? expression(narrowed(site, param.name, []), type, inner) : null }
    })
  }
  const results = site.scope.filter((param) => param.type.kind === 'result' && !site.matched.includes(param.name))
  if (results.length > 0) {
    add(NARROW_WEIGHT, () => {
      const param = pick(draw, results)
      if (param.type.kind !== 'result') throw new Error(`${param.name} is not a result`)
      const ok = expression(narrowed(site, param.name, [{ name: 'value', type: param.type.value }]), type, inner)
      const err = expression(narrowed(site, param.name, [{ name: 'error', type: param.type.error }]), type, inner)
      return { kind: 'matchResult', on: param.name, ok, err }
    })
  }
  return found
}
