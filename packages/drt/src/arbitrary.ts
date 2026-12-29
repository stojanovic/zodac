import type { Value } from '@zodacjs/codec'
import { type AstExpr, type AstField, type AstFunction, type AstModule, type AstType, type AstTypeDecl, mentions } from '@zodacjs/frontend'
import fc from 'fast-check'
import { BOX, BOX_DECL, instantiate, shapesOf, type Pool } from './pool.ts'
import type { Call } from './protocol.ts'

type Types = ReadonlyMap<string, AstTypeDecl>

type BrandDecl = Extract<AstTypeDecl, { kind: 'brand' }>

type Binding = { readonly name: string; readonly value: Value }

// What a value is drawn against: the declared types, the pool function values are drawn from, how deep each
// recursive union already is on the way to this value, and the unions past their limit that every variant names.
type Scope = {
  readonly types: Types
  readonly pool: Pool | undefined
  readonly depth?: ReadonlyMap<string, number>
  readonly exhausted?: ReadonlySet<string>
  readonly ints?: Drawing['ints']
}

export type Drawing = {
  readonly pool?: Pool | undefined
  /** What an int is drawn from, when not `integers()`. */
  readonly ints?: (() => fc.Arbitrary<bigint>) | undefined
}

// A recursive union nests at most this deep; below it only variants that do not name the union again are drawn, so
// generation ends and recursion over the value stays far below every stack limit. When every variant names the union,
// its variants are still drawn, but an array or ordered map that reaches it is empty and a nullable is null.
const MAX_NESTING = 3
// A countdown recurses once per unit of its parameter, so it is drawn small: deep enough to recurse, far below
// Node's stack and drt-eval's call depth.
const countdownArguments = (): fc.Arbitrary<bigint> => fc.bigInt({ min: -3n, max: 40n })

// Each type parameter of a generic function is instantiated at each of these in turn.
const INSTANCES: readonly AstType[] = [{ kind: 'int' }, BOX]
const MAX_APPLICATIONS = 4

// A checked brand keeps the first of this many candidates its predicate accepts, so a predicate no candidate
// satisfies fails generation instead of looping forever.
const BRAND_CANDIDATES = 64
const INTEGER = /^-?(0|[1-9][0-9]*)$/

/** A type this generator has no values for. Any other error is a fault, in the generator or in what a caller passed. */
export class UndrawableError extends Error {}

export const integers = (): fc.Arbitrary<bigint> => fc.oneof(fc.bigInt({ min: -1000n, max: 1000n }), fc.bigInt({ min: -(2n ** 70n), max: 2n ** 70n }))

export const TEXT_IDS: readonly string[] = ['id0', 'id1', 'id2', 'id3']

// Two draws are equal at least a fifth of the time only when over nine in ten are one of the four shared ids.
// `fc.string` draws printable ASCII, so it never holds a lone surrogate, which the codec refuses.
export const texts = (): fc.Arbitrary<string> =>
  fc.oneof(
    { arbitrary: fc.constantFrom(...TEXT_IDS), weight: 30 },
    { arbitrary: fc.constantFrom('', 'in-progress', 'é', '🙂'), weight: 1 },
    { arbitrary: fc.string({ maxLength: 6 }), weight: 1 },
  )

// Keys in [-2, 9] are mixed in because generated programs write their indices and keys there, so `get`, `set` and
// `remove` often find the key.
const mapKeys = (): fc.Arbitrary<bigint> => fc.oneof(fc.bigInt({ min: -2n, max: 9n }), integers())

function entryFor(value: AstType, scope: Scope, key: fc.Arbitrary<bigint>): fc.Arbitrary<{ readonly key: bigint; readonly value: Value }> {
  return fc.record({ key, value: drawFor(value, scope) })
}

/** Values of `type`; a function-typed value is one of the pool's candidates, sent as its name. */
export function arbitraryFor(type: AstType, types: Types, from: Pool | Drawing = {}): fc.Arbitrary<Value> {
  const { pool, ints }: Drawing = 'candidates' in from ? { pool: from } : from
  return drawFor(type, { types, pool, ints })
}

function drawFor(type: AstType, scope: Scope): fc.Arbitrary<Value> {
  const { types } = scope
  switch (type.kind) {
    case 'int':
      return (scope.ints ?? integers)()
    case 'bool':
      return fc.boolean()
    case 'text':
      return texts()
    case 'choice':
      return fc.constantFrom(...declOf(type, types, 'choice').values)
    case 'literal':
      return fc.constant(type.value)
    case 'array':
      if (reachesExhausted(type.element, scope)) return fc.constant([])
      return fc.array(drawFor(type.element, scope), { maxLength: 8 })
    case 'record': {
      const [fields = []] = shapesOf(type, types)
      return fieldsFor(fields, scope)
    }
    case 'union': {
      if (scope.exhausted?.has(type.name)) throw new UndrawableError(`union ${type.name} has no finite value: a variant names it outside an array or nullable`)
      const nesting = scope.depth?.get(type.name) ?? 0
      const shapes = shapesOf(type, types)
      const deeper: Scope = { ...scope, depth: new Map(scope.depth ?? []).set(type.name, nesting + 1) }
      const plain = shapes.filter((fields) => !fields.some((field) => mentions(field.type, type.name)))
      const [allowed, inner] =
        nesting < MAX_NESTING
          ? [shapes, deeper]
          : plain.length > 0
            ? [plain, deeper]
            : [shapes, { ...deeper, exhausted: new Set([...(scope.exhausted ?? []), type.name]) }]
      const [first, ...rest] = allowed.map((fields) => fieldsFor(fields, inner))
      if (first === undefined) throw new Error(`union ${type.name} has no variants`)
      return fc.oneof(first, ...rest)
    }
    case 'brand':
      return brandFor(declOf(type, types, 'brand'), scope)
    case 'nullable':
      if (reachesExhausted(type.inner, scope)) return fc.constant(null)
      return fc.oneof({ arbitrary: fc.constant(null), weight: 1 }, { arbitrary: drawFor(type.inner, scope), weight: 3 })
    case 'result':
      return fc.oneof(
        fc.record({ ok: fc.constant(true), value: drawFor(type.value, scope) }),
        fc.record({ ok: fc.constant(false), error: drawFor(type.error, scope) }),
      )
    case 'function': {
      if (scope.pool === undefined) throw new Error('a function-typed value needs a pool of functions to draw from')
      return fc.constantFrom(...scope.pool.candidates(type, types))
    }
    case 'typeVar':
      throw new Error(`type variable ${type.name} was not instantiated before drawing a value`)
    case 'library':
      if (type.name === 'NonZero')
        return fc.oneof(
          fc.constantFrom(1n, -1n),
          integers().filter((value) => value !== 0n),
        )
      if (type.name === 'DivisionByZero') return fc.constant({ kind: 'divisionByZero' })
      throw new Error(`unknown library type ${JSON.stringify((type as { name: unknown }).name)}`)
    case 'orderedMap':
      if (reachesExhausted(type.value, scope)) return fc.constant([])
      return fc
        .uniqueArray(entryFor(type.value, scope, mapKeys()), { maxLength: 8, selector: (entry) => entry.key })
        .map((entries) => [...entries].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)))
    case 'entry':
      return entryFor(type.value, scope, integers())
    default:
      throw new UndrawableError(`unknown type kind ${JSON.stringify((type as { kind: unknown }).kind)}`)
  }
}

function reachesExhausted(type: AstType, scope: Scope): boolean {
  return [...(scope.exhausted ?? [])].some((name) => mentions(type, name))
}

function declOf<K extends AstTypeDecl['kind']>(type: { readonly name: string }, types: Types, kind: K): Extract<AstTypeDecl, { kind: K }> {
  const decl = types.get(type.name)
  if (decl === undefined) throw new Error(`unknown ${kind} type ${type.name}`)
  if (decl.kind !== kind) throw new Error(`${type.name} is a ${decl.kind}, not a ${kind}`)
  return decl as Extract<AstTypeDecl, { kind: K }>
}

function fieldsFor(fields: readonly AstField[], scope: Scope): fc.Arbitrary<Value> {
  return fc.record(Object.fromEntries(fields.map((field) => [field.name, drawFor(field.type, scope)])))
}

// Values in [-3, 3] and each predicate literal with its neighbours are mixed in, so that a boundary such as 1n for
// `n > 0` or 100n for `n >= 100` is drawn, not only wide values.
function brandFor(decl: BrandDecl, scope: Scope): fc.Arbitrary<Value> {
  const base = drawFor(decl.base, scope)
  const { check } = decl
  if (check === null) return base
  const near = literalsIn(check.predicate).flatMap((literal) => [literal - 1n, literal, literal + 1n])
  const boundaries = near.length === 0 ? [] : [fc.constantFrom(...near)]
  const candidates = fc.oneof(fc.bigInt({ min: -3n, max: 3n }), base, ...boundaries)
  return fc.gen().map((g) => {
    for (let k = 0; k < BRAND_CANDIDATES; k += 1) {
      const value = g(() => candidates)
      if (truth(evaluate(check.predicate, { name: check.param, value }))) return value
    }
    throw new UndrawableError(`no value of brand ${decl.name} satisfies its check among ${BRAND_CANDIDATES} candidates`)
  })
}

// A malformed literal is skipped here and reported by `evaluate`.
function literalsIn(expr: AstExpr): bigint[] {
  switch (expr.kind) {
    case 'int':
      return INTEGER.test(expr.value) ? [BigInt(expr.value)] : []
    case 'bin': {
      // `-5n` reaches the AST as `0 - 5`, and its boundary is -5.
      const value = constantIn(expr)
      return [...(value === undefined ? [] : [value]), ...literalsIn(expr.left), ...literalsIn(expr.right)]
    }
    case 'cmp':
    case 'and':
    case 'or':
      return [...literalsIn(expr.left), ...literalsIn(expr.right)]
    case 'not':
      return literalsIn(expr.operand)
    default:
      return []
  }
}

function constantIn(expr: AstExpr): bigint | undefined {
  if (expr.kind === 'int' && INTEGER.test(expr.value)) return BigInt(expr.value)
  if (expr.kind !== 'bin') return undefined
  const [left, right] = [constantIn(expr.left), constantIn(expr.right)]
  const isByZero = (expr.op === 'div' || expr.op === 'mod') && right === 0n
  return left === undefined || right === undefined || isByZero ? undefined : arithmetic(expr.op, left, right)
}

function truth(value: Value): boolean {
  if (typeof value !== 'boolean') throw new Error(`a brand check evaluated to ${typeof value}, not a boolean`)
  return value
}

function integer(value: Value): bigint {
  if (typeof value !== 'bigint') throw new Error(`a brand check used ${typeof value} as an integer`)
  return value
}

function arithmetic(op: string, left: bigint, right: bigint): bigint {
  if ((op === 'div' || op === 'mod') && right === 0n) throw new Error('division by zero in a brand check')
  if (op === 'add') return left + right
  if (op === 'sub') return left - right
  if (op === 'mul') return left * right
  if (op === 'div') return left / right
  if (op === 'mod') return left % right
  throw new Error(`unknown operator ${JSON.stringify(op)} in a brand check`)
}

function compare(op: string, left: Value, right: Value): boolean {
  if (op === 'eq' || op === 'ne') {
    const scalar = (value: Value) => typeof value === 'bigint' || typeof value === 'boolean'
    if (!scalar(left) || typeof left !== typeof right) throw new Error(`a brand check compared ${typeof left} with ${typeof right}`)
    return (left === right) === (op === 'eq')
  }
  const [a, b] = [integer(left), integer(right)]
  if (op === 'lt') return a < b
  if (op === 'le') return a <= b
  if (op === 'gt') return a > b
  if (op === 'ge') return a >= b
  throw new Error(`unknown comparison ${JSON.stringify(op)} in a brand check`)
}

// The constructs a brand predicate uses, with `eval`'s meaning: `/` and `%` truncate toward zero, `and` and `or`
// short-circuit, and anything else fails rather than letting a value through.
function evaluate(expr: AstExpr, binding: Binding): Value {
  switch (expr.kind) {
    case 'int':
      if (!INTEGER.test(expr.value) || expr.value === '-0') throw new Error(`not a canonical int literal: ${JSON.stringify(expr.value)}`)
      return BigInt(expr.value)
    case 'var':
      if (expr.name !== binding.name) throw new Error(`a brand check reads ${expr.name}, not its parameter ${binding.name}`)
      return binding.value
    case 'bin':
      return arithmetic(expr.op, integer(evaluate(expr.left, binding)), integer(evaluate(expr.right, binding)))
    case 'cmp':
      return compare(expr.op, evaluate(expr.left, binding), evaluate(expr.right, binding))
    case 'and':
      return truth(evaluate(expr.left, binding)) && truth(evaluate(expr.right, binding))
    case 'or':
      return truth(evaluate(expr.left, binding)) || truth(evaluate(expr.right, binding))
    case 'not':
      return !truth(evaluate(expr.operand, binding))
    default:
      throw new UndrawableError(`a brand check uses ${JSON.stringify(expr.kind)}, which the generator cannot evaluate`)
  }
}

export function argumentsFor(fn: AstFunction, types: Types, pool?: Pool): fc.Arbitrary<Value[]> {
  const countdown = fn.recursion?.kind === 'countdown' ? fn.recursion.param : undefined
  return fc.tuple(...fn.params.map((param) => (param.name === countdown ? countdownArguments() : arbitraryFor(param.type, types, pool))))
}

// A function whose result is a function value is called with argument lists both sides apply that value to. Those
// applications are not applied again, so a curried result would go uncompared; that shape is refused instead.
function callsFor(fn: AstFunction, scope: Scope): fc.Arbitrary<Call> {
  const args = argumentsFor(fn, scope.types, scope.pool)
  const { result } = fn
  if (result.kind !== 'function') {
    // Node can send a function value only by its pool name, so one nested in a result has no common encoding.
    if (holdsFunction(result, scope.types, new Set())) throw new Error(`${fn.name} returns a function value inside its result, which DRT does not compare`)
    return args.map((values) => ({ function: fn.name, args: values }))
  }
  if (result.result.kind === 'function') throw new Error(`${fn.name} returns a function that returns a function, which DRT does not apply`)
  const list = fc.tuple(...result.params.map((param) => drawFor(param, scope)))
  const lists = fc.array(list, { minLength: 1, maxLength: MAX_APPLICATIONS })
  return fc.tuple(args, lists).map(([values, then]) => ({ function: fn.name, args: values, then }))
}

function holdsFunction(type: AstType, types: Types, seen: ReadonlySet<string>): boolean {
  switch (type.kind) {
    case 'function':
      return true
    case 'array':
      return holdsFunction(type.element, types, seen)
    case 'nullable':
      return holdsFunction(type.inner, types, seen)
    case 'result':
      return holdsFunction(type.value, types, seen) || holdsFunction(type.error, types, seen)
    case 'orderedMap':
    case 'entry':
      return holdsFunction(type.value, types, seen)
    case 'uncons':
      return holdsFunction(type.element, types, seen)
    case 'record':
    case 'union': {
      if (seen.has(type.name)) return false
      const inner = new Set([...seen, type.name])
      return shapesOf(type, types).some((fields) => fields.some((field) => holdsFunction(field.type, types, inner)))
    }
    default:
      return false
  }
}

// Every type parameter at the same type at once, once per entry of INSTANCES.
function instancesOf(fn: AstFunction): readonly AstFunction[] {
  const typeParams = fn.typeParams ?? []
  if (typeParams.length === 0) return [fn]
  return INSTANCES.map((at) => {
    const bindings = new Map(typeParams.map((name) => [name, at]))
    const params = fn.params.map((param) => ({ name: param.name, type: instantiate(param.type, bindings) }))
    return { ...fn, params, result: instantiate(fn.result, bindings) }
  })
}

// The module's own declarations first, then its imports' in order, as the AST reader resolves a name.
function typesOf(module: AstModule): Types {
  const types = new Map<string, AstTypeDecl>()
  const imported = (module.imports ?? []).flatMap((entry) => entry.types)
  for (const decl of [...module.types, ...imported, BOX_DECL]) if (!types.has(decl.name)) types.set(decl.name, decl)
  return types
}

/** Calls of the module's own functions, `runs` per function and per instantiation of a generic one. */
export function sampleCalls(module: AstModule, options: { readonly runs: number; readonly seed: number; readonly pool?: Pool }): readonly Call[] {
  const scope: Scope = { types: typesOf(module), pool: options.pool }
  return module.functions
    .filter((fn) => fn.lifted === undefined)
    .flatMap((fn) => instancesOf(fn).flatMap((at) => fc.sample(callsFor(at, scope), { numRuns: options.runs, seed: options.seed })))
}
