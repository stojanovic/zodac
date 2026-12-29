import {
  exprChildren,
  sameType,
  type AstExpr,
  type AstField,
  type AstFunction,
  type AstModule,
  type AstParam,
  type AstType,
  type AstTypeDecl,
} from '@zodacjs/frontend'
import fc from 'fast-check'
import { integers, TEXT_IDS } from './arbitrary.ts'
import { type FunctionType, poolServes } from './pool.ts'

type Draw = { readonly below: (count: number) => number; readonly literal: () => bigint }

type Program = {
  readonly draw: Draw
  readonly types: readonly AstTypeDecl[]
  readonly functions: readonly AstFunction[]
  // `feasible`'s answers, by memo key and then by size budget.
  readonly feasible: Map<string, boolean[]>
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

// One child of a node: the fewest nodes it can be built in, and how to build it in at most a given number.
type Part = { readonly least: number; readonly make: (budget: number) => AstExpr }

type UnionDecl = Extract<AstTypeDecl, { kind: 'union' }>
type ArrayType = Extract<AstType, { kind: 'array' }>
type ChoiceType = Extract<AstType, { kind: 'choice' }>
// What one arm of a `match` stands for, and the fields its body may read.
type Case = { readonly tag: string | boolean; readonly fields: readonly AstField[] }
type Fold = { readonly type: AstType; readonly source: ArrayType; readonly acc: string; readonly item: string }

const INT: AstType = { kind: 'int' }
const BOOL: AstType = { kind: 'bool' }
const TEXT: AstType = { kind: 'text' }
const NON_ZERO: AstType = { kind: 'library', name: 'NonZero' }
const DIVISION_BY_ZERO: AstType = { kind: 'library', name: 'DivisionByZero' }
const OUTCOME: AstType = { kind: 'result', value: INT, error: DIVISION_BY_ZERO }
const nullable = (inner: AstType): AstType => ({ kind: 'nullable', inner })
const arrayOf = (element: AstType): ArrayType => ({ kind: 'array', element })
const orderedMap = (value: AstType): AstType => ({ kind: 'orderedMap', value })
// The types a program also uses as `T | null`, so `coalesce` can make each of them.
const COALESCIBLE = [INT, BOOL, NON_ZERO]
const TAG = 'tag'
// The most expression nodes a function body holds.
export const BODY_SIZE = 24
const BIN_OPS = ['add', 'sub', 'mul', 'min', 'max'] as const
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
  'closure',
  'apply',
  'array',
  'update',
  'uncons',
  'every',
  'some',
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
    version: 6,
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
    'cmp:text',
    'cmp:choice',
    'match:choice',
    'field:nested',
    'fold:computed',
    'fold:field',
    'concat:literal',
  ]
  const counts = new Map<string, number>(keys.map((key) => [key, 0]))
  const count = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1)
  const choices = new Set(choiceTypes(module.types).map((type) => type.name))
  const visit = (expr: AstExpr, params: readonly AstParam[]): void => {
    count(expr.kind)
    if (expr.kind === 'bin' || expr.kind === 'cmp') count(`${expr.kind}:${expr.op}`)
    if (expr.kind === 'cmp') {
      // A literal without a type can still be a fixed value, so an operand known to be one decides.
      const operands = [textKind(expr.left, params), textKind(expr.right, params)]
      if (operands.includes('choice')) count('cmp:choice')
      else if (operands.includes('text')) count('cmp:text')
    }
    if (expr.kind === 'match' && choices.has(expr.union)) count('match:choice')
    if (expr.kind === 'field' && expr.record.kind === 'field') count('field:nested')
    if (expr.kind === 'fold' && expr.array.kind !== 'var') count('fold:computed')
    if (expr.kind === 'fold' && expr.array.kind === 'field') count('fold:field')
    if (expr.kind === 'concat' && (expr.left.kind === 'array' || expr.right.kind === 'array')) count('concat:literal')
    for (const child of exprChildren(expr)) visit(child, params)
  }
  for (const fn of module.functions) visit(fn.body, fn.params)
  return Object.fromEntries(counts)
}

function textKind(expr: AstExpr, params: readonly AstParam[]): 'text' | 'choice' | undefined {
  if (expr.kind === 'str') return expr.type === undefined ? 'text' : 'choice'
  const kind = expr.kind === 'var' ? params.find((param) => param.name === expr.name)?.type.kind : undefined
  return kind === 'text' || kind === 'choice' ? kind : undefined
}

function size(expr: AstExpr): number {
  return 1 + exprChildren(expr).reduce((sum, child) => sum + size(child), 0)
}

function program(draw: Draw, index: number): { readonly types: readonly AstTypeDecl[]; readonly functions: readonly AstFunction[] } {
  const choice: ChoiceType = { kind: 'choice', name: `p${index}C` }
  const types: AstTypeDecl[] = [{ ...choice, values: ['v0', 'in-progress', 'open'] }]
  const scalars = [INT, BOOL, TEXT, choice]
  const records: AstType[] = []
  const typeCount = 1 + draw.below(3)
  for (let j = 0; j < typeCount; j += 1) {
    // A field may hold an earlier record type, so records nest without a type ever reaching itself.
    const fieldType = (): AstType => {
      const element = records.length > 0 && draw.below(2) === 0 ? pick(draw, records) : pick(draw, scalars)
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
        ...Array.from({ length: draw.below(3) }, (_, m): AstField => ({ name: `f${m}`, type: pick(draw, [...scalars, ...records]) })),
      ],
    })),
  })
  const functions: AstFunction[] = []
  const feasible = new Map<string, boolean[]>()
  // At least two functions, so every program has a function with something earlier to call.
  const count = 2 + draw.below(3)
  for (let j = 0; j < count; j += 1) functions.push(generateFunction({ draw, types, functions: [...functions], feasible }, `p${index}f${j}`))
  return { types, functions }
}

function generateFunction(program: Program, name: string): AstFunction {
  const { draw, types, functions } = program
  const values = valueTypes(types)
  // Hardly anything builds a `NonZero` or a `DivisionByZero`, so `/`, `%` and `err` depend on parameters that hold one.
  const scarce = Array.from({ length: SCARCE_WEIGHT }, () => [NON_ZERO, DIVISION_BY_ZERO]).flat()
  const paramTypes = [...values, ...scarce, ...values.map((element): AstType => ({ kind: 'array', element }))]
  const params = Array.from({ length: 1 + draw.below(3) }, (_, k): AstParam => ({ name: `a${k}`, type: pick(draw, paramTypes) }))
  // The last parameter may instead take a function: the signature of an earlier function a caller can pass by name,
  // and one the DRT pool has a value of, so a call of this function can be sampled.
  const declared = new Map(types.map((decl) => [decl.name, decl]))
  const signatures = functions
    .filter(firstOrder)
    .map(signatureOf)
    .filter((type) => poolServes(type, declared))
  if (signatures.length > 0 && draw.below(2) === 0) params[params.length - 1] = { name: `a${params.length - 1}`, type: pick(draw, signatures) }
  let next = 0
  const fresh = (prefix: string) => {
    next += 1
    return `${prefix}${next - 1}`
  }
  const site: Site = { program, scope: params, reads: [], matched: [], small: false, fresh }
  // An array result is drawn only when a parameter has that type, and a record result only when the body can build
  // it: a record with an array field may have no array to fill it with.
  const arrays = params.filter((param) => param.type.kind === 'array')
  const buildable = values.filter((type) => feasible(site, type, BODY_SIZE))
  // A function that takes a function often returns what it returns, so its body has a place to apply it.
  const taken = params.at(-1)?.type
  const applied = taken?.kind === 'function' ? buildable.filter((type) => sameType(type, taken.result)) : []
  const result =
    applied.length > 0 && draw.below(2) === 0 ? pick(draw, applied) : arrays.length > 0 && draw.below(4) === 0 ? pick(draw, arrays).type : pick(draw, buildable)
  // A caller may bind or iterate over what this function returns.
  return { name, params, result, body: expression(smallFor(site, result), result, BODY_SIZE) }
}

function signatureOf(fn: AstFunction): FunctionType {
  return { kind: 'function', params: fn.params.map((param) => param.type), result: fn.result }
}

function firstOrder(fn: AstFunction): boolean {
  return !fn.params.some((param) => param.type.kind === 'function')
}

// Only an earlier function that takes no function is passed by name, so a function value never reaches the function
// it was passed to or a later one, and every run ends.
function closable(functions: readonly AstFunction[], type: AstType): readonly AstFunction[] {
  return functions.filter((callee) => firstOrder(callee) && sameType(signatureOf(callee), type))
}

function valueTypes(types: readonly AstTypeDecl[]): readonly AstType[] {
  const named = types.flatMap((decl): AstType[] => {
    if (decl.kind === 'record') return [{ kind: 'record', name: decl.name }]
    if (decl.kind === 'union') return [{ kind: 'union', name: decl.name }]
    return []
  })
  return [
    INT,
    BOOL,
    TEXT,
    ...choiceTypes(types),
    ...named,
    NON_ZERO,
    DIVISION_BY_ZERO,
    OUTCOME,
    ...COALESCIBLE.map(nullable),
    ...mapValues(types).map(orderedMap),
  ]
}

function choiceTypes(types: readonly AstTypeDecl[]): readonly ChoiceType[] {
  return types.flatMap((decl): ChoiceType[] => (decl.kind === 'choice' ? [{ kind: 'choice', name: decl.name }] : []))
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
    case 'uncons':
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

// Whether `expression` can build a value of `type` in at most `budget` nodes. Each case matches a choice `choices`
// offers under the same condition, so a feasible type never leaves `choices` empty. It may say no where `choices`
// still finds a way (a `let`, `if`, `match` or `ifNull`), which only means fewer types are drawn.
function feasible(site: Site, type: AstType, budget: number): boolean {
  return least(site, type, budget) <= budget
}

// Memo key text by object: sites copied from one another share their scope and reads arrays and their types.
const keys = new WeakMap<object, string>()

function keyOf<T extends object>(value: T, text: (value: T) => string): string {
  const known = keys.get(value)
  if (known !== undefined) return known
  const key = text(value)
  keys.set(value, key)
  return key
}

const typeKey = (type: AstType): string => keyOf(type, JSON.stringify)
const typesKey = (entries: readonly { readonly type: AstType }[]): string => keyOf(entries, (all) => `[${all.map((entry) => typeKey(entry.type)).join(',')}]`)

// The fewest nodes `feasible` allows for `type`, or Infinity when `cap` nodes are not enough.
function least(site: Site, type: AstType, cap: number): number {
  // The answer depends only on the earlier functions and the types in scope and in reads, so names are left out.
  const key = `${site.program.functions.length}${typesKey(site.scope)}${typesKey(site.reads)}${typeKey(type)}`
  const byBudget = site.program.feasible.get(key) ?? []
  site.program.feasible.set(key, byBudget)
  for (let budget = 1; budget <= cap; budget += 1) {
    const known = byBudget[budget] ?? computeFeasible(site, type, budget)
    byBudget[budget] = known
    if (known) return budget
  }
  return Number.POSITIVE_INFINITY
}

function computeFeasible(site: Site, type: AstType, budget: number): boolean {
  if (site.scope.some((param) => sameType(param.type, type))) return true
  if (type.kind === 'function') return closable(site.program.functions, type).length > 0
  if (type.kind === 'int' || type.kind === 'bool' || type.kind === 'text' || type.kind === 'choice') return true
  if (type.kind === 'nullable' || type.kind === 'orderedMap') return true
  if (budget < 2) return false
  const inner = budget - 1
  // A map's `entries` in 2 nodes, a `range` of literals in 3, or a `map` over that range in 4 and its body.
  if (type.kind === 'array' && type.element.kind === 'entry') return true
  if (type.kind === 'array' && type.element.kind === 'int' && budget >= 3) return true
  if (type.kind === 'array' && feasible(site, type.element, budget - 4)) return true
  if (site.reads.some((read) => sameType(read.type, type))) return true
  if (variants(site, type, inner).length > 0) return true
  if (type.kind === 'result' && (feasible(site, type.value, inner) || feasible(site, type.error, inner))) return true
  if (coalescible(site, type, inner)) return true
  return callable(site, type, inner).length > 0 || readable(site, type, inner).length > 0
}

function part(site: Site, type: AstType, cap: number): Part {
  return { least: least(site, type, cap), make: (budget) => expression(site, type, budget) }
}

function fixed(expr: AstExpr): Part {
  return { least: size(expr), make: () => expr }
}

function indexPart(site: Site): Part {
  return { least: 1, make: (budget) => index(site, budget) }
}

function fieldPart(site: Site, entry: AstField, cap: number): Part {
  return entry.type.kind === 'literal' ? fixed(tagLiteral(entry.type.value)) : part(site, entry.type, cap)
}

function fits(parts: readonly Part[], budget: number): boolean {
  return parts.reduce((sum, next) => sum + next.least, 0) <= budget
}

// Builds `parts` in order in at most `budget` nodes together: each but the last takes a random share of what is left
// after holding back the least every later part needs, and the last takes the rest.
function share<const T extends readonly Part[]>(draw: Draw, budget: number, parts: T): { readonly [K in keyof T]: AstExpr } {
  let left = budget
  const built = parts.map((entry, at) => {
    const room = left - parts.slice(at + 1).reduce((sum, next) => sum + next.least, 0)
    const expr = entry.make(at === parts.length - 1 ? room : entry.least + draw.below(room - entry.least + 1))
    left -= size(expr)
    return expr
  })
  return built as unknown as { readonly [K in keyof T]: AstExpr }
}

// The field lists of a record type, or the variants of a union type, whose fields fit in `budget` nodes together.
function variants(site: Site, type: AstType, budget: number): readonly (readonly AstField[])[] {
  if (type.kind !== 'record' && type.kind !== 'union') return []
  const decl = declOf(site.program.types, type.name)
  const all =
    decl.kind === 'record' && type.kind === 'record'
      ? [decl.fields]
      : decl.kind === 'union' && type.kind === 'union'
        ? decl.variants.map((variant) => variant.fields)
        : []
  return all.filter((fields) =>
    fits(
      fields.map((entry) => fieldPart(site, entry, budget)),
      budget,
    ),
  )
}

// The value `coalesce` falls back from takes at least one node, a `null`.
function coalescible(site: Site, type: AstType, budget: number): boolean {
  return COALESCIBLE.some((candidate) => sameType(candidate, type)) && feasible(site, type, budget - 1)
}

// Record types with a field of `type` that can be built within `budget`.
function readable(site: Site, type: AstType, budget: number): readonly AstTypeDecl[] {
  return site.program.types.filter(
    (decl) => decl.kind === 'record' && decl.fields.some((entry) => sameType(entry.type, type)) && feasible(site, { kind: 'record', name: decl.name }, budget),
  )
}

// Earlier functions returning `type` whose arguments fit in `budget` nodes together.
function callable(site: Site, type: AstType, budget: number): readonly AstFunction[] {
  return site.program.functions.filter(
    (callee) =>
      sameType(callee.result, type) &&
      fits(
        callee.params.map((param) => part(site, param.type, budget)),
        budget,
      ),
  )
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

// The choices for an array node whose children fit in `budget` nodes.
function arrayChoices(site: Site, type: ArrayType, budget: number): readonly (() => AstExpr)[] {
  const { draw } = site.program
  const { element } = type
  const found: (() => AstExpr)[] = []
  // Literal bounds keep a range at most 8 long.
  if (element.kind === 'int' && budget >= 2) found.push(() => ({ kind: 'range', start: small(draw, -3, 3), end: small(draw, -3, 5) }))
  if (element.kind === 'entry') found.push(() => ({ kind: 'entries', map: expression(site, orderedMap(element.value), budget) }))
  // A literal holds at most two items, so it is drawn under a bound value too.
  const items = (count: number) => Array.from({ length: count }, () => part(site, element, budget))
  const counts = [0, 1, 2].filter((count) => fits(items(count), budget))
  found.push(() => ({ kind: 'array', items: [...share(draw, budget, items(pick(draw, counts)))] }))
  const through = (source: ArrayType, item: string) =>
    [part(keepSmall(site), source, budget), part(bindItem(site, item, source.element), element, budget)] as const
  const from = arraySources(site, budget).filter((source) => fits(through(source, ''), budget))
  if (from.length > 0) {
    found.push(() => {
      const source = pick(draw, from)
      const item = site.fresh('item')
      const [array, body] = share(draw, budget, through(source, item))
      return { kind: 'map', array, item, body }
    })
  }
  const over = (item: string, result: AstType) => [part(keepSmall(site), type, budget), part(bindItem(site, item, element), result, budget)] as const
  if (fits(over('', BOOL), budget)) {
    found.push(() => {
      const item = site.fresh('item')
      const [array, body] = share(draw, budget, over(item, BOOL))
      return { kind: 'filter', array, item, body }
    })
  }
  const sliced = [part(site, type, budget), indexPart(site), indexPart(site)] as const
  if (fits(sliced, budget)) {
    found.push(() => {
      const [array, start, end] = share(draw, budget, sliced)
      return { kind: 'slice', array, start, end }
    })
  }
  if (fits(over('', INT), budget)) {
    found.push(() => {
      const item = site.fresh('item')
      const [array, key] = share(draw, budget, over(item, INT))
      return { kind: 'sortBy', array, item, key }
    })
  }
  const joined = [part(site, type, budget), part(site, type, budget)] as const
  if (site.small || !fits(joined, budget)) return found
  const concat = (): AstExpr => {
    const [left, right] = share(draw, budget, joined)
    return { kind: 'concat', left, right }
  }
  return [...found, ...Array.from({ length: GROW_WEIGHT }, () => concat)]
}

// The body of a fold that builds an array or a map, in at most `budget` nodes. Its accumulator is out of scope except
// as the first operand of one step. A map starts empty and only gains or loses one key an item, so it never outgrows
// the array the fold runs over; an array may gain a small array an item, so that fold is drawn only outside a bound
// value.
function grow(site: Site, acc: AstParam, budget: number): AstExpr {
  const { draw } = site.program
  const { type } = acc
  const own = fixed({ kind: 'var', name: acc.name })
  const inner = budget - 1
  const steps: (() => AstExpr)[] = []
  if (type.kind === 'orderedMap') {
    const removed = [own, indexPart(site)] as const
    if (fits(removed, inner)) {
      steps.push(() => {
        const [map, key] = share(draw, inner, removed)
        return { kind: 'remove', map, key }
      })
    }
    const stored = [own, indexPart(site), part(site, type.value, inner)] as const
    if (fits(stored, inner)) {
      const set = (): AstExpr => {
        const [map, key, value] = share(draw, inner, stored)
        return { kind: 'set', map, key, value }
      }
      steps.push(set, set)
    }
    return pick(draw, steps)()
  }
  if (feasible(site, type, budget)) steps.push(() => expression(site, type, budget))
  const joined = [own, part(site, type, inner)] as const
  if (fits(joined, inner)) {
    const concat = (): AstExpr => {
      const [left, right] = share(draw, inner, joined)
      return { kind: 'concat', left, right }
    }
    steps.push(concat, concat)
  }
  return pick(draw, steps)()
}

// A fold's array, init and body. The smallest step of a fold that builds a map is a `remove` of a literal key: 3 nodes.
function foldParts(site: Site, fold: Fold, cap: number): readonly [Part, Part, Part] {
  const { type, source, acc, item } = fold
  const inside = smallFor(site, type)
  const array = part(keepSmall(site), source, cap)
  const steps = bindItem(inside, item, source.element)
  const grown = (smallest: number): Part => ({ least: smallest, make: (budget) => grow(steps, { name: acc, type }, budget) })
  if (type.kind === 'orderedMap') return [array, fixed({ kind: 'emptyMap', value: type.value }), grown(3)]
  if (type.kind === 'array') return [array, part(inside, type, cap), grown(least(steps, type, cap))]
  return [array, part(inside, type, cap), part(bindItem(bind(inside, acc, type), item, source.element), type, cap)]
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

function valuesOf(types: readonly AstTypeDecl[], type: ChoiceType): readonly string[] {
  const decl = declOf(types, type.name)
  if (decl.kind !== 'choice') throw new Error(`${type.name} is not a choice type`)
  return decl.values
}

function casesOf(types: readonly AstTypeDecl[], type: AstType): readonly Case[] {
  if (type.kind === 'choice') return valuesOf(types, type).map((tag) => ({ tag, fields: [] }))
  const decl = unionOf(types, type)
  return decl.variants.map(({ fields }) => ({ tag: tagOf(decl, fields), fields: fields.filter((entry) => entry.name !== decl.tag) }))
}

function tagLiteral(value: string | boolean): AstExpr {
  return typeof value === 'string' ? { kind: 'str', value } : { kind: 'bool', value }
}

// A value of `type` in at most `budget` nodes, counting this one.
function expression(site: Site, type: AstType, budget: number): AstExpr {
  // A value that holds no array or map carries none out, so what it is built from need not stay small.
  const at = site.small && !holdsCollection(site.program.types, type) ? { ...site, small: false } : site
  const expr = pick(site.program.draw, choices(at, type, budget))()
  if (size(expr) > budget) throw new Error(`a ${expr.kind} of ${size(expr)} nodes where ${budget} fit`)
  return expr
}

// Calls, field reads and the narrowing forms need a matching earlier function, record field or variable, so they
// are weighted up to be drawn about as often as the constructs that are always available.
const CALL_WEIGHT = 3
// A function-typed parameter is the only place a function value is applied, so its body applies it often.
const APPLY_WEIGHT = 6
const FIELD_WEIGHT = 2
const NARROW_WEIGHT = 2
const SCARCE_WEIGHT = 2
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
  // A function value is only ever a parameter or an earlier function named as a value.
  if (type.kind === 'function') {
    const named = closable(site.program.functions, type)
    if (named.length > 0) found.push(() => ({ kind: 'closure', fn: pick(draw, named).name, captures: [] }))
    return found
  }
  if (type.kind === 'int') found.push(() => ({ kind: 'int', value: String(draw.literal()) }))
  if (type.kind === 'bool') found.push(() => ({ kind: 'bool', value: draw.below(2) === 0 }))
  if (type.kind === 'text') found.push(() => ({ kind: 'str', value: pick(draw, TEXT_IDS) }))
  if (type.kind === 'choice') found.push(() => ({ kind: 'str', value: pick(draw, valuesOf(types, type)), type: type.name }))
  if (type.kind === 'nullable') found.push(() => ({ kind: 'null' }))
  if (type.kind === 'orderedMap') found.push(() => ({ kind: 'emptyMap', value: type.value }))
  if (budget < 2) return found
  const inner = budget - 1
  const of = (at: Site, child: AstType): Part => part(at, child, inner)
  // A node whose children are `parts`, offered only when they fit in what this node leaves.
  const offer = <const T extends readonly Part[]>(weight: number, parts: T, make: (built: { readonly [K in keyof T]: AstExpr }) => AstExpr) => {
    if (fits(parts, inner)) add(weight, () => make(share(draw, inner, parts)))
  }
  const reads = site.reads.filter((read) => sameType(read.type, type))
  if (reads.length > 0) add(FIELD_WEIGHT, () => pick(draw, reads).expr)
  if (type.kind === 'int') {
    offer(1, [of(site, INT), of(site, INT)], ([left, right]) => ({ kind: 'bin', op: pick(draw, BIN_OPS), left, right }))
    offer(1, [of(site, INT), of(site, NON_ZERO)], ([left, right]) => ({ kind: 'bin', op: pick(draw, DIV_OPS), left, right }))
  }
  if (type.kind === 'bool') {
    offer(1, [of(site, INT), of(site, INT)], ([left, right]) => ({ kind: 'cmp', op: pick(draw, CMP_OPS), left, right }))
    for (const compared of [BOOL, TEXT, ...choiceTypes(types)]) {
      offer(1, [of(site, compared), of(site, compared)], ([left, right]) => ({ kind: 'cmp', op: pick(draw, EQ_OPS), left, right }))
    }
    offer(1, [of(site, BOOL), of(site, BOOL)], ([left, right]) => ({ kind: draw.below(2) === 0 ? 'and' : 'or', left, right }))
    offer(1, [of(site, BOOL)], ([operand]) => ({ kind: 'not', operand }))
    const tested = (source: ArrayType, item: string) => [part(keepSmall(site), source, inner), part(bindItem(site, item, source.element), BOOL, inner)] as const
    const quantified = arraySources(site, inner).filter((source) => fits(tested(source, ''), inner))
    if (quantified.length > 0) {
      found.push(() => {
        const item = site.fresh('item')
        const [array, body] = share(draw, inner, tested(pick(draw, quantified), item))
        return { kind: draw.below(2) === 0 ? 'every' : 'some', array, item, body }
      })
    }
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
    found.push(() => {
      const shape = pick(draw, shapes)
      const values = share(
        draw,
        inner,
        shape.map((entry) => fieldPart(site, entry, inner)),
      )
      return { kind: 'record', type: type.name, fields: shape.map((entry, k) => ({ name: entry.name, value: values[k] as AstExpr })) }
    })
  }
  // `{ ...r, f: v }` on a record variable `r`, overriding one or more fields in their declared order; `r` is one node.
  const holders = type.kind === 'record' ? site.scope.filter((param) => sameType(param.type, type)) : []
  const updated = type.kind === 'record' ? declOf(types, type.name) : undefined
  const fields = updated?.kind === 'record' ? updated.fields : []
  const overridable = fields.filter((entry) => fits([part(site, entry.type, inner - 1)], inner - 1))
  if (type.kind === 'record' && holders.length > 0 && overridable.length > 0) {
    found.push(() => {
      const holder = pick(draw, holders)
      const first = pick(draw, overridable)
      const kept: AstField[] = [first]
      for (const entry of fields) {
        if (
          entry !== first &&
          draw.below(2) === 0 &&
          fits(
            [...kept, entry].map((field) => part(site, field.type, inner - 1)),
            inner - 1,
          )
        )
          kept.push(entry)
      }
      const chosen = fields.filter((entry) => kept.includes(entry))
      const values = share(
        draw,
        inner - 1,
        chosen.map((entry) => part(site, entry.type, inner - 1)),
      )
      return {
        kind: 'update',
        record: { kind: 'var', name: holder.name },
        type: type.name,
        fields: chosen.map((entry, k) => ({ name: entry.name, value: values[k] as AstExpr })),
      }
    })
  }
  if (type.kind === 'nullable') {
    // A value of the inner type is a `T | null` as it is, and `nonZero(n)` makes a `NonZero | null`: five nodes
    // around two copies of `n`.
    if (feasible(site, type.inner, inner)) found.push(() => expression(site, type.inner, inner))
    if (sameType(type.inner, NON_ZERO) && budget >= 7) {
      found.push(() => {
        const value = expression(site, INT, Math.floor((budget - 5) / 2))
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
    offer(1, [of(site, type.value)], ([value]) => ({ kind: 'ok', value }))
    offer(1, [of(site, type.error)], ([error]) => ({ kind: 'err', error }))
    if (sameType(type, OUTCOME)) offer(1, [of(site, INT), of(site, INT)], ([left, right]) => ({ kind: 'divide', op: pick(draw, DIV_OPS), left, right }))
  }
  if (coalescible(site, type, inner)) offer(1, [of(site, nullable(type)), of(site, type)], ([value, fallback]) => ({ kind: 'coalesce', value, fallback }))
  const maps = mapValues(types)
  if (type.kind === 'int') {
    const arrays = arraySources(site, inner)
    if (arrays.length > 0) found.push(() => ({ kind: 'length', array: expression(site, pick(draw, arrays), inner) }))
    found.push(() => ({ kind: 'size', map: expression(site, orderedMap(pick(draw, maps)), inner) }))
  }
  if (type.kind === 'bool') {
    const records = types.flatMap((decl): AstType[] => (decl.kind === 'record' ? [{ kind: 'record', name: decl.name }] : []))
    const pair = (compared: AstType) => [of(site, compared), of(site, compared)] as const
    const comparable = [INT, BOOL, ...records, ...arraySources(site, inner)].filter((compared) => fits(pair(compared), inner))
    if (comparable.length > 0) {
      found.push(() => {
        const compared = pick(draw, comparable)
        const [left, right] = share(draw, inner, pair(compared))
        return { kind: 'equals', type: compared, left, right }
      })
    }
  }
  if (type.kind === 'nullable') {
    offer(1, [of(site, arrayOf(type.inner)), indexPart(site)], ([array, at]) => ({ kind: 'elementAt', array, index: at }))
    if (maps.some((value) => sameType(value, type.inner))) {
      offer(1, [of(site, orderedMap(type.inner)), indexPart(site)], ([map, key]) => ({ kind: 'get', map, key }))
    }
  }
  if (type.kind === 'array') found.push(...arrayChoices(site, type, inner))
  if (type.kind === 'orderedMap') {
    if (!site.small) offer(GROW_WEIGHT, [of(site, type), indexPart(site), of(site, type.value)], ([map, key, value]) => ({ kind: 'set', map, key, value }))
    offer(1, [of(site, type), indexPart(site)], ([map, key]) => ({ kind: 'remove', map, key }))
  }
  const bound = (valueType: AstType, name: string) => [of(smallFor(site, valueType), valueType), of(bind(site, name, valueType), type)] as const
  // Whether a choice is open is asked of every node, while its full list of candidates is only needed once it is drawn.
  const letFits = (valueType: AstType) => fits(bound(valueType, ''), inner)
  if (valueTypes(types).some(letFits)) {
    found.push(() => {
      const valueType = pick(draw, valueTypes(types).filter(letFits))
      const name = site.fresh('v')
      const [value, body] = share(draw, inner, bound(valueType, name))
      return { kind: 'let', name, type: valueType, value, body }
    })
  }
  const callees = callable(site, type, inner)
  if (callees.length > 0) {
    add(CALL_WEIGHT, () => {
      const callee = pick(draw, callees)
      const args = share(
        draw,
        inner,
        callee.params.map((param) => of(smallFor(site, param.type), param.type)),
      )
      return { kind: 'call', fn: callee.name, args: [...args] }
    })
  }
  // Applying a function-typed parameter; the parameter is one node.
  const argsOf = (params: readonly AstType[]) => params.map((param) => of(smallFor(site, param), param))
  const appliable = site.scope.flatMap((param) =>
    param.type.kind === 'function' && sameType(param.type.result, type) && fits(argsOf(param.type.params), inner - 1)
      ? [{ name: param.name, params: param.type.params }]
      : [],
  )
  if (appliable.length > 0) {
    add(APPLY_WEIGHT, () => {
      const applied = pick(draw, appliable)
      const args = share(draw, inner - 1, argsOf(applied.params))
      return { kind: 'apply', fn: { kind: 'var', name: applied.name }, args: [...args] }
    })
  }
  // A fold runs over any array expression it can build: a parameter, a call, a field read, a range, a map's entries,
  // a `let` or an `if`.
  if (type.kind !== 'array' || !site.small) {
    const sources = arraySources(site, inner)
    const foldFits = (source: ArrayType) => fits(foldParts(site, { type, source, acc: '', item: '' }, inner), inner)
    if (sources.some(foldFits)) {
      add(type.kind === 'array' || type.kind === 'orderedMap' ? GROW_WEIGHT : 1, () => {
        const source = pick(draw, sources.filter(foldFits))
        const acc = site.fresh('acc')
        const item = site.fresh('item')
        const [array, init, body] = share(draw, inner, foldParts(site, { type, source, acc, item }, inner))
        return { kind: 'fold', array, init, acc, item, body }
      })
    }
  }
  offer(1, [of(site, BOOL), of(site, type), of(site, type)], ([cond, then, otherwise]) => ({ kind: 'if', cond, then, else: otherwise }))
  // A branch of a narrowing form only gains reads, or trades a `T | null` variable for a `T` one; `feasible` holds
  // for a nullable type unconditionally, so no branch needs more nodes than `type` needs here.
  const nullables = site.scope.filter((param) => param.type.kind === 'nullable')
  const branches = (param: AstParam) => [of(site, type), of(nonNull(site, param), type)] as const
  // The variable an `ifNull` tests is one node of its own.
  const testable = nullables.filter((param) => fits(branches(param), inner - 1))
  if (testable.length > 0) {
    add(NARROW_WEIGHT, () => {
      const param = pick(draw, testable)
      const [then, otherwise] = share(draw, inner - 1, branches(param))
      return { kind: 'ifNull', value: { kind: 'var', name: param.name }, then, else: otherwise }
    })
  }
  // `let next = uncons(xs)` and a null test on `next`, whose else branch reads `next.head` and `next.tail`. The let,
  // the uncons, the test and its variable are four nodes. The split array is bound, so it is small.
  const split = (source: ArrayType, name: string) => {
    const next: AstExpr = { kind: 'var', name }
    const reads: Read[] = [
      { expr: { kind: 'field', record: next, name: 'head' }, type: source.element },
      { expr: { kind: 'field', record: next, name: 'tail' }, type: source },
    ]
    return [part(keepSmall(site), source, inner), of(site, type), of({ ...site, reads: [...site.reads, ...reads] }, type)] as const
  }
  const splittable = arraySources(site, inner).filter((source) => fits(split(source, ''), inner - 3))
  if (splittable.length > 0) {
    found.push(() => {
      const source = pick(draw, splittable)
      const name = site.fresh('next')
      const [array, then, otherwise] = share(draw, inner - 3, split(source, name))
      return {
        kind: 'let',
        name,
        type: nullable({ kind: 'uncons', element: source.element }),
        value: { kind: 'uncons', array },
        body: { kind: 'ifNull', value: { kind: 'var', name }, then, else: otherwise },
      }
    })
  }
  const matchable = site.scope.flatMap((param) =>
    (param.type.kind === 'union' || param.type.kind === 'choice') && !site.matched.includes(param.name) ? [{ name: param.name, type: param.type }] : [],
  )
  const arm = least(site, type, inner)
  if (matchable.length > 0 && 2 * arm <= inner) {
    add(NARROW_WEIGHT, () => {
      const param = pick(draw, matchable)
      const order = shuffled(draw, casesOf(types, param.type))
      // Too many cases to give each an arm forces a default.
      const most = Math.floor(inner / arm)
      const withDefault = order.length > most || (order.length > 1 && draw.below(2) === 0)
      const arms = order.slice(0, withDefault ? 1 + draw.below(Math.min(order.length, most) - 1) : order.length)
      const otherwise = withDefault ? [of(narrowed(site, param.name, []), type)] : []
      const bodies = share(draw, inner, [...arms.map((entry) => of(narrowed(site, param.name, entry.fields), type)), ...otherwise])
      return {
        kind: 'match',
        on: param.name,
        union: param.type.name,
        arms: arms.map((entry, k) => ({ tag: entry.tag, body: bodies[k] as AstExpr })),
        default: withDefault ? (bodies[arms.length] as AstExpr) : null,
      }
    })
  }
  const outcomes = (param: AstParam) => {
    if (param.type.kind !== 'result') throw new Error(`${param.name} is not a result`)
    const ok = narrowed(site, param.name, [{ name: 'value', type: param.type.value }])
    return [of(ok, type), of(narrowed(site, param.name, [{ name: 'error', type: param.type.error }]), type)] as const
  }
  const results = site.scope.filter((param) => param.type.kind === 'result' && !site.matched.includes(param.name) && fits(outcomes(param), inner))
  if (results.length > 0) {
    add(NARROW_WEIGHT, () => {
      const param = pick(draw, results)
      const [ok, err] = share(draw, inner, outcomes(param))
      return { kind: 'matchResult', on: param.name, ok, err }
    })
  }
  return found
}
