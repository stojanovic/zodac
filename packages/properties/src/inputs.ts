import { encode, type Value } from '@zodacjs/codec'
import { arbitraryFor, shapesOf, texts, UndrawableError } from '@zodacjs/drt'
import type { AstExpr, AstField, AstFunction, AstType, AstTypeDecl } from '@zodacjs/frontend'
import fc from 'fast-check'
import type { BinderType, Requests, Spec, Term } from './runner.ts'

/** A Lean function's TypeScript original, called to evaluate a hypothesis, and its AST, read to repair an input. */
export type Known = { readonly run: (...args: never[]) => Value; readonly ast: AstFunction }

/** Values for a Lean type, by its full name, where fields must agree with each other. */
export type ModuleInputs = Readonly<Record<string, fc.Arbitrary<Value>>>

export type InputOptions = {
  /** The functions a hypothesis may call, by full Lean name. */
  readonly functions?: ReadonlyMap<string, Known>
  readonly inputs?: ModuleInputs
  /** The share, 0 to 1, of inputs with one int moved after the hypotheses were met. Only these reach a mutant of a validity check. */
  readonly nearMiss?: number
  /** Leaves out ints far from 0, for a function that counts up to one and may have lost the bound that kept it small. */
  readonly smallOnly?: boolean
}

export type SampleOptions = InputOptions & { readonly runs: number; readonly seed: number }

// Mostly small, as a `Nat` often counts steps of a recursion, but not only: a claim that fails past a bound must meet it.
const naturals = (): fc.Arbitrary<bigint> =>
  fc.oneof(
    { arbitrary: fc.bigInt({ min: 0n, max: 8n }), weight: 7 },
    { arbitrary: fc.bigInt({ min: 0n, max: 40n }), weight: 2 },
    { arbitrary: fc.bigInt({ min: 0n, max: 1000n }), weight: 1 },
  )
const ATTEMPTS = 24
const ROUNDS = 40
// Inputs in a row that may use up their attempts before any input has met the hypotheses. Without it, hypotheses nothing meets would cost every attempt for every input.
const PATIENCE = 50
// Tries for an input that Lean can evaluate, when none was found that meets the hypotheses.
const SPARES = 8
const MAX_DEPTH = 24
const SHARES = 1000

const intsUpTo = (large: bigint) => (): fc.Arbitrary<bigint> =>
  fc.oneof(
    { arbitrary: fc.bigInt({ min: -3n, max: 3n }), weight: 3 },
    { arbitrary: fc.bigInt({ min: 0n, max: 40n }), weight: 4 },
    { arbitrary: fc.bigInt({ min: -1000n, max: 1000n }), weight: 3 },
    { arbitrary: fc.bigInt({ min: -large, max: large }), weight: 1 },
  )
const mostlySmall = intsUpTo(2n ** 70n)
const allSmall = intsUpTo(1000n)

// Often 0, so bounds that share a variable are met together, and boundaries are drawn often.
const slack = (): fc.Arbitrary<bigint> =>
  fc.oneof(
    { arbitrary: fc.constant(0n), weight: 3 },
    { arbitrary: fc.bigInt({ min: 0n, max: 20n }), weight: 4 },
    { arbitrary: fc.bigInt({ min: 0n, max: 1000n }), weight: 2 },
  )

// `fc.gen()` keeps every function and argument it is given until the last input is drawn. So these are made once and take a count,
// where a function made for one draw would keep the values of its try in memory.
const indexBelow = (count: number): fc.Arbitrary<number> => fc.constantFrom(...Array(count).keys())
const orderOf = (count: number): fc.Arbitrary<number[]> => fc.shuffledSubarray([...Array(count).keys()], { minLength: count })

class Unknown extends Error {}
class Unrepairable extends Error {}

// Where a term's value lives, so a repair can write it back. A computed value has no `set`.
type Place = { readonly get: () => Value; readonly set?: (value: Value) => void; readonly isBinder?: boolean }

type Scope = {
  readonly env: ReadonlyMap<string, Place>
  readonly g: <T, Args extends unknown[]>(arbitrary: (...args: Args) => fc.Arbitrary<T>, ...args: Args) => T
  readonly ints: () => fc.Arbitrary<bigint>
  readonly functions: ReadonlyMap<string, Known>
  readonly types: ReadonlyMap<string, AstTypeDecl>
  /** Each union's tag field, by the short name a function's body uses. */
  readonly tags: ReadonlyMap<string, string>
  readonly bodies: Map<string, AstExpr>
  readonly depth: number
}

const constant = (value: Value): Place => ({ get: () => value })

const bind = (scope: Scope, name: string, place: Place): Scope => ({ ...scope, env: new Map(scope.env).set(name, place) })

const shortName = (name: string): string => name.slice(name.lastIndexOf('.') + 1)

function fieldOf(value: Value, name: string): Value {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Unknown(`no field ${name}`)
  return (value as Record<string, Value>)[name] as Value
}

function int(value: Value): bigint {
  if (typeof value !== 'bigint') throw new Unknown('not an int')
  return value
}

const compare: Record<string, (a: bigint, b: bigint) => boolean> = {
  lt: (a, b) => a < b,
  le: (a, b) => a <= b,
  gt: (a, b) => a > b,
  ge: (a, b) => a >= b,
}

const arithmetic: Record<string, (a: bigint, b: bigint) => bigint> = {
  add: (a, b) => a + b,
  sub: (a, b) => a - b,
  mul: (a, b) => a * b,
  // Lean's `tdiv` and `tmod`, which are total.
  div: (a, b) => (b === 0n ? 0n : a / b),
  mod: (a, b) => (b === 0n ? a : a % b),
  min: (a, b) => (a < b ? a : b),
  max: (a, b) => (a > b ? a : b),
}

function same(a: Value, b: Value): boolean {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return a === b
  const [x, y] = [a as Record<string, Value>, b as Record<string, Value>]
  const keys = Object.keys(x)
  return keys.length === Object.keys(y).length && keys.every((key) => key in y && same(x[key] as Value, y[key] as Value))
}

/** The value of a term. A term this does not know throws `Unknown`: Lean alone then decides the hypothesis. */
function evaluate(term: Term, scope: Scope): Value {
  return placeOf(term, scope).get()
}

function truth(term: Term, scope: Scope): boolean {
  return evaluate(term, scope) === true
}

/** The arm a match takes. A fixed text is compared itself, a union by its tag field. */
function armOf({ on, union, arms, default: otherwise }: Extract<Term, { kind: 'match' }>, scope: Scope): AstExpr | null {
  const value = evaluate({ kind: 'var', name: on }, scope)
  const tag = typeof value === 'string' ? value : fieldOf(value, scope.tags.get(shortName(union)) ?? 'kind')
  return arms.find((arm) => arm.tag === tag)?.body ?? otherwise
}

function placeOf(term: Term, scope: Scope): Place {
  const value = (t: Term) => evaluate(t, scope)
  switch (term.kind) {
    case 'var': {
      const place = scope.env.get(term.name)
      if (place === undefined) throw new Unknown(term.name)
      return place
    }
    case 'field': {
      const record = placeOf(term.record, scope)
      const get = () => fieldOf(record.get(), term.name)
      const { set } = record
      return set === undefined ? { get } : { get, set: (next) => set({ ...(record.get() as object), [term.name]: next }) }
    }
    case 'int':
      return constant(BigInt(term.value))
    case 'bool':
    case 'str':
      return constant(term.value)
    case 'null':
      return constant(null)
    case 'and':
      return constant(truth(term.left, scope) && truth(term.right, scope))
    case 'or':
      return constant(truth(term.left, scope) || truth(term.right, scope))
    case 'not':
      return constant(!truth(term.operand, scope))
    case 'bin': {
      const apply = arithmetic[term.op]
      if (apply === undefined) throw new Unknown(term.op)
      return constant(apply(int(value(term.left)), int(value(term.right))))
    }
    case 'cmp': {
      const [left, right] = [value(term.left), value(term.right)]
      if (term.op === 'eq' || term.op === 'ne') return constant(same(left, right) === (term.op === 'eq'))
      const holds = compare[term.op]
      if (holds === undefined) throw new Unknown(term.op)
      return constant(holds(int(left), int(right)))
    }
    case 'length':
      return constant(BigInt((value(term.array) as readonly Value[]).length))
    case 'perm': {
      const sorted = (t: Term) => (value(t) as readonly Value[]).map(encode).sort().join()
      return constant(sorted(term.left) === sorted(term.right))
    }
    case 'every':
      return constant((value(term.array) as readonly Value[]).every((item) => truth(term.body, bind(scope, term.item, constant(item)))))
    case 'ok':
      return constant({ ok: true, value: value(term.value) })
    case 'err':
      return constant({ ok: false, error: value(term.error) })
    case 'call': {
      const fn = scope.functions.get(term.fn)
      if (fn === undefined) throw new Unknown(term.fn)
      return constant(fn.run(...(term.args.map(value) as never[])))
    }
    case 'match': {
      const arm = armOf(term, scope)
      if (arm === null) throw new Unknown('no arm')
      return constant(value(arm))
    }
    default:
      throw new Unknown(term.kind)
  }
}

// An input too deep for the original's recursion counts as not meeting the term, so another one is drawn.
function truthOrUnknown(term: Term, scope: Scope): boolean | undefined {
  try {
    return truth(term, scope)
  } catch (error) {
    if (error instanceof RangeError) return false
    if (error instanceof Unknown) return undefined
    throw error
  }
}

/** Whether a hypothesis is too much to evaluate, by the ones Lean gets to: it stops at the first that is false. */
function overflows(hypotheses: readonly Term[], scope: Scope): boolean {
  for (const term of hypotheses) {
    try {
      if (!truth(term, scope)) return false
    } catch (error) {
      if (error instanceof RangeError) return true
      if (!(error instanceof Unknown)) throw error
    }
  }
  return false
}

const NEGATED: Record<string, string> = { lt: 'ge', le: 'gt', gt: 'le', ge: 'lt', eq: 'ne', ne: 'eq' }

function pick<T>(scope: Scope, items: readonly T[]): T {
  if (items.length === 0) throw new Unrepairable('nothing to change')
  return items[scope.g(indexBelow, items.length)] as T
}

const bindersFirst = <T extends { readonly isBinder: boolean }>(ways: readonly T[]): readonly T[] => {
  const binders = ways.filter((way) => way.isBinder)
  return binders.length > 0 ? binders : ways
}

function assign(pattern: Term, value: Value, scope: Scope): void {
  if (pattern.kind === 'ok' || pattern.kind === 'err') {
    if (fieldOf(value, 'ok') !== (pattern.kind === 'ok')) throw new Unrepairable('the other result')
    return pattern.kind === 'ok' ? assign(pattern.value, fieldOf(value, 'value'), scope) : assign(pattern.error, fieldOf(value, 'error'), scope)
  }
  const { set } = placeOf(pattern, scope)
  if (set === undefined) throw new Unrepairable(pattern.kind)
  set(value)
}

function settable(term: Term, scope: Scope): Required<Place>[] {
  if (term.kind === 'bin' && (term.op === 'add' || term.op === 'sub')) {
    // `a + b` moves by moving one side; the other stays.
    const get = () => evaluate(term, scope)
    const shift = (side: Place, sign: bigint): Required<Place>[] => {
      const { set } = side
      return set === undefined ? [] : [{ get, isBinder: false, set: (next) => set(int(side.get()) + sign * (int(next) - int(get()))) }]
    }
    return [...shift(placeOf(term.left, scope), 1n), ...shift(placeOf(term.right, scope), term.op === 'add' ? 1n : -1n)]
  }
  if (term.kind !== 'var' && term.kind !== 'field') return []
  const { get, set, isBinder = false } = placeOf(term, scope)
  return set === undefined ? [] : [{ get, set, isBinder }]
}

function repairEquality(left: Term, right: Term, scope: Scope): void {
  const into = (to: Term, from: Term) =>
    to.kind === 'ok' || to.kind === 'err'
      ? [{ isBinder: false, apply: () => assign(to, evaluate(from, scope), scope) }]
      : settable(to, scope).map(({ set, isBinder }) => ({ isBinder, apply: () => set(evaluate(from, scope)) }))
  pick(scope, bindersFirst([...into(left, right), ...into(right, left)])).apply()
}

function repairComparison(term: Extract<Term, { kind: 'cmp' }>, op: string, scope: Scope): void {
  if (op === 'eq') return repairEquality(term.left, term.right, scope)
  const [left, right] = [settable(term.left, scope), settable(term.right, scope)]
  if (op === 'ne') {
    const place = pick(scope, [...left, ...right])
    const current = place.get()
    if (typeof current === 'boolean') return place.set(!current)
    if (typeof current === 'string') {
      // Types that share a value are told apart by `readable`, which refuses a value of the wrong one.
      const choices = [...scope.types.values()].flatMap((decl) => (decl.kind === 'choice' && decl.values.includes(current) ? [decl.values] : []))
      if (choices.length === 0) return place.set(scope.g(texts))
      return place.set(
        pick(
          scope,
          pick(scope, choices).filter((value) => value !== current),
        ),
      )
    }
    if (typeof current !== 'bigint') throw new Unrepairable('ne')
    return place.set(scope.g(scope.ints))
  }
  // Binders first: changing one leaves a record a module generator built as it was.
  const { set, isLeft } = pick(
    scope,
    bindersFirst([...left.map((place) => ({ ...place, isLeft: true })), ...right.map((place) => ({ ...place, isLeft: false }))]),
  )
  const bound = int(evaluate(isLeft ? term.right : term.left, scope))
  const by = scope.g(slack) + (op === 'lt' || op === 'gt' ? 1n : 0n)
  const isBelow = (op === 'lt' || op === 'le') === isLeft
  set(isBelow ? bound - by : bound + by)
}

/** Changes the input so that `term` is `want`, one unmet part at a time. */
function repair(term: Term, want: boolean, scope: Scope): void {
  if (truthOrUnknown(term, scope) === want) return
  if (scope.depth > MAX_DEPTH) throw new Unrepairable('too deep')
  const deeper: Scope = { ...scope, depth: scope.depth + 1 }
  const next = (t: Term) => repair(t, want, deeper)
  switch (term.kind) {
    case 'and':
    case 'or':
      if ((term.kind === 'and') === want) {
        next(term.left)
        next(term.right)
      } else next(pick(scope, [term.left, term.right]))
      return
    case 'not':
      return repair(term.operand, !want, deeper)
    case 'cmp':
      return repairComparison(term, want ? term.op : (NEGATED[term.op] as string), scope)
    case 'var':
    case 'field':
      return assign(term, want, scope)
    case 'perm': {
      if (!want) throw new Unrepairable('perm')
      const items = evaluate(term.left, scope) as readonly Value[]
      return assign(
        term.right,
        scope.g(orderOf, items.length).map((index) => items[index] as Value),
        scope,
      )
    }
    case 'every': {
      if (!want) throw new Unrepairable('every')
      const array = placeOf(term.array, scope)
      const items = () => array.get() as readonly Value[]
      const { set } = array
      for (let index = 0; index < items().length; index += 1) {
        const get = () => items()[index] as Value
        const item: Place = set === undefined ? { get } : { get, set: (value) => set(items().with(index, value)) }
        repair(term.body, true, bind(deeper, term.item, item))
      }
      return
    }
    case 'if':
      return next(truth(term.cond, scope) ? term.then : term.else)
    case 'ifNull':
      return next(evaluate(term.value, scope) === null ? term.then : term.else)
    case 'match': {
      const arm = armOf(term, scope)
      if (arm === null) throw new Unrepairable('no arm')
      return next(arm)
    }
    case 'call': {
      const fn = scope.functions.get(term.fn)
      if (fn === undefined) throw new Unrepairable(term.fn)
      const params = fn.ast.params.map((param, k): [string, Place] => [param.name, placeOf(term.args[k] as AstExpr, scope)])
      return repair(bodyOf(term.fn, fn.ast, scope), want, { ...deeper, env: new Map(params) })
    }
    default:
      throw new Unrepairable(term.kind)
  }
}

/** A function's body with each call named as Lean names it: by the module that declares it. */
function bodyOf(name: string, ast: AstFunction, scope: Scope): AstExpr {
  const known = scope.bodies.get(name)
  if (known !== undefined) return known
  const own = name.slice(0, name.length - shortName(name).length)
  const rename = (called: string) =>
    scope.functions.has(own + called) ? own + called : ([...scope.functions.keys()].find((each) => shortName(each) === called) ?? called)
  const result = JSON.parse(JSON.stringify(ast.body), (_, value: unknown) =>
    typeof value === 'object' && value !== null && (value as { kind?: unknown }).kind === 'call'
      ? { ...value, fn: rename((value as { fn: string }).fn) }
      : value,
  ) as AstExpr
  scope.bodies.set(name, result)
  return result
}

// One value Lean cannot read leaves the whole property untested, so a repair that broke a type is thrown away.
function readable(value: Value, type: BinderType, scope: Scope): boolean {
  const fits = (fields: readonly AstField[]) =>
    typeof value === 'object' &&
    value !== null &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => field.name in value && readable(fieldOf(value, field.name), field.type, scope))
  const literal = (name: string, content: string | boolean): AstField => ({ name, type: { kind: 'literal', value: content } })
  switch (type.kind) {
    case 'nat':
      return typeof value === 'bigint' && value >= 0n
    case 'int':
      return typeof value === 'bigint'
    case 'bool':
      return typeof value === 'boolean'
    case 'text':
      return typeof value === 'string' && !/\p{Cs}/u.test(value)
    case 'choice': {
      const decl = scope.types.get(type.name)
      return decl?.kind === 'choice' && typeof value === 'string' && decl.values.includes(value)
    }
    case 'literal':
      return value === type.value
    case 'nullable':
      return value === null || readable(value, type.inner, scope)
    case 'array':
      return Array.isArray(value) && value.every((item: Value) => readable(item, type.element, scope))
    case 'record':
    case 'union':
      return shapesOf(type, scope.types).some(fits)
    case 'brand': {
      const decl = scope.types.get(type.name)
      if (decl?.kind !== 'brand' || !readable(value, decl.base, scope)) return false
      return decl.check === null || truthOrUnknown(decl.check.predicate, bind(scope, decl.check.param, constant(value))) !== false
    }
    case 'result':
      return fits([literal('ok', true), { name: 'value', type: type.value }]) || fits([literal('ok', false), { name: 'error', type: type.error }])
    case 'library':
      return type.name === 'NonZero' ? typeof value === 'bigint' && value !== 0n : fits([literal('kind', 'divisionByZero')])
    case 'entry':
      return fits([
        { name: 'key', type: { kind: 'int' } },
        { name: 'value', type: type.value },
      ])
    case 'orderedMap': {
      if (!Array.isArray(value) || !value.every((item: Value) => readable(item, { kind: 'entry', value: type.value }, scope))) return false
      const keys = (value as readonly { readonly key: bigint }[]).map((entry) => entry.key)
      return keys.every((key, k) => k === 0 || key > (keys[k - 1] as bigint))
    }
    default:
      return false
  }
}

type Drawn = { readonly types: ReadonlyMap<string, AstTypeDecl>; readonly inputs: ModuleInputs; readonly ints: Scope['ints'] }

function drawBinder(type: BinderType, { types, inputs, ints }: Drawn): fc.Arbitrary<Value> {
  if (type.kind === 'nat') return naturals()
  const custom = (t: AstType) => ('name' in t ? inputs[t.name] : undefined)
  const items = type.kind === 'array' ? custom(type.element) : undefined
  if (items !== undefined) return fc.array(items, { maxLength: 6 })
  return custom(type) ?? arbitraryFor(type, types, { ints })
}

type Path = readonly string[]

function intPaths(value: Value): readonly Path[] {
  if (typeof value === 'bigint') return [[]]
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value as Record<string, Value>).flatMap(([key, item]) => intPaths(item).map((path) => [key, ...path]))
}

const at = (value: Value, path: Path): Value => path.reduce((inner, key) => (inner as Record<string, Value>)[key] as Value, value)

// Copies along the path, so an item two lists share moves in one of them only.
function withAt(value: Value, path: Path, next: bigint): Value {
  const [key, ...rest] = path
  if (key === undefined) return next
  const inner = withAt((value as Record<string, Value>)[key] as Value, rest, next)
  return Array.isArray(value) ? (value as readonly Value[]).with(Number(key), inner) : { ...(value as Record<string, Value>), [key]: inner }
}

function moveOne(values: readonly Value[], scope: Scope): Value[] {
  const paths = intPaths(values)
  if (paths.length === 0) return [...values]
  const path = pick(scope, paths)
  const own = at(values, path)
  const target = pick(scope, [own, own, ...paths.map((each) => at(values, each)), 0n]) as bigint
  return withAt(values, path, target + pick(scope, [-1n, 0n, 1n])) as Value[]
}

function met(hypotheses: readonly Term[], scope: Scope): boolean {
  for (let round = 0; round < ROUNDS; round += 1) {
    const unmet = hypotheses.filter((term) => truthOrUnknown(term, scope) === false)
    if (unmet.length === 0) return true
    try {
      for (const term of unmet) repair(term, true, scope)
    } catch (error) {
      if (error instanceof Unrepairable || error instanceof Unknown || error instanceof RangeError) return false
      throw error
    }
  }
  return false
}

// fast-check gives a value mapped from `fc.gen()` a clone method that holds every value the generator drew, unless it has its own.
// Outside `inputsFor`, so that the closure cannot hold the generator either.
function withoutHistory(values: readonly Value[]): Value[] {
  const own = [...values]
  return Object.defineProperty(own, fc.cloneMethod, { value: () => [...own] })
}

/** Argument lists for one theorem. Lean decides which of them meet the hypotheses; this only tries to. */
export function inputsFor(spec: Spec, { functions = new Map(), inputs = {}, nearMiss = 0, smallOnly = false }: InputOptions = {}): fc.Arbitrary<Value[]> {
  const ints = smallOnly ? allSmall : mostlySmall
  const types = new Map(spec.types.map((decl) => [decl.name, decl]))
  const tags = new Map(spec.types.flatMap((decl) => (decl.kind === 'union' ? [[shortName(decl.name), decl.tag] as const] : [])))
  const base = fc.tuple(...spec.binders.map((binder) => drawBinder(binder.type, { types, inputs, ints })))
  if (spec.hypotheses.length === 0) return base
  const moved = Math.round(nearMiss * SHARES)
  const isNearMiss = fc.oneof({ arbitrary: fc.constant(true), weight: moved }, { arbitrary: fc.constant(false), weight: SHARES - moved })
  const bodies = new Map<string, AstExpr>()
  const drawBase = () => base
  const drawNearMiss = () => isNearMiss
  let patience = PATIENCE
  return fc.gen().map((g) => {
    const scopeOf = (values: Value[]): Scope => {
      const env = new Map(
        spec.binders.map(({ name }, k): [string, Place] => [name, { isBinder: true, get: () => values[k] as Value, set: (value) => void (values[k] = value) }]),
      )
      return { env, g, ints, functions, types, tags, bodies, depth: 0 }
    }
    for (let attempt = 0; attempt < ATTEMPTS && patience > 0; attempt += 1) {
      const values: Value[] = [...g(drawBase)]
      const scope = scopeOf(values)
      const isReadable = (all: readonly Value[]) => spec.binders.every(({ type }, k) => readable(all[k] as Value, type, scope))
      if (!met(spec.hypotheses, scope) || !isReadable(values)) continue
      patience = Infinity
      if (!g(drawNearMiss)) return withoutHistory(values)
      const near = moveOne(values, scope)
      return withoutHistory(isReadable(near) && !overflows(spec.hypotheses, scopeOf(near)) ? near : values)
    }
    patience -= 1
    let values = g(drawBase)
    for (let spare = SPARES; spare > 0 && overflows(spec.hypotheses, scopeOf([...values])); spare -= 1) values = g(drawBase)
    return withoutHistory(values)
  })
}

export function requestsFor(specs: ReadonlyMap<string, Spec>, options: SampleOptions): Requests {
  const sample = (spec: Spec) => fc.sample(inputsFor(spec, options), { numRuns: options.runs, seed: options.seed })
  return new Map([...specs].map(([theorem, spec]) => [theorem, sample(spec).map((input) => [...input])]))
}

/** `undrawn` says, by theorem, why no input could be drawn. Those theorems have no request, and the others still do. */
export function drawRequests(
  specs: ReadonlyMap<string, Spec>,
  options: SampleOptions,
): { readonly requests: Requests; readonly undrawn: ReadonlyMap<string, string> } {
  const requests = new Map<string, readonly (readonly Value[])[]>()
  const undrawn = new Map<string, string>()
  for (const [theorem, spec] of specs) {
    try {
      for (const [name, inputs] of requestsFor(new Map([[theorem, spec]]), options)) requests.set(name, inputs)
    } catch (error) {
      if (!(error instanceof UndrawableError)) throw error
      undrawn.set(theorem, `no input could be drawn: ${(error as Error).message}`)
    }
  }
  return { requests, undrawn }
}

/** The names in `inputs` that no statement takes a value or a list of, so their arbitraries would never be used. */
export function unusedInputs(specs: Iterable<Spec>, inputs: ModuleInputs): readonly string[] {
  const taken = new Set<string>()
  for (const { binders } of specs) {
    for (const { type } of binders) {
      const drawn = type.kind === 'array' ? type.element : type
      if ('name' in drawn) taken.add(drawn.name)
    }
  }
  return Object.keys(inputs).filter((name) => !taken.has(name))
}
