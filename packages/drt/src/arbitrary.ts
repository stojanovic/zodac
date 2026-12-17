import type { Value } from '@zodac/codec'
import type { AstExpr, AstField, AstFunction, AstModule, AstType, AstTypeDecl } from '@zodac/frontend'
import fc from 'fast-check'
import type { Call } from './protocol.ts'

type Types = ReadonlyMap<string, AstTypeDecl>

type BrandDecl = Extract<AstTypeDecl, { kind: 'brand' }>

type Binding = { readonly name: string; readonly value: Value }

// A checked brand keeps the first of this many candidates its predicate accepts, so a predicate no candidate
// satisfies fails generation instead of looping forever.
const BRAND_CANDIDATES = 64
const INTEGER = /^-?(0|[1-9][0-9]*)$/

export const integers = (): fc.Arbitrary<bigint> => fc.oneof(fc.bigInt({ min: -1000n, max: 1000n }), fc.bigInt({ min: -(2n ** 70n), max: 2n ** 70n }))

// Keys in [-2, 9] are mixed in because generated programs write their indices and keys there, so `get`, `set` and
// `remove` often find the key.
const mapKeys = (): fc.Arbitrary<bigint> => fc.oneof(fc.bigInt({ min: -2n, max: 9n }), integers())

function entryFor(value: AstType, types: Types, key: fc.Arbitrary<bigint>): fc.Arbitrary<{ readonly key: bigint; readonly value: Value }> {
  return fc.record({ key, value: arbitraryFor(value, types) })
}

export function arbitraryFor(type: AstType, types: Types): fc.Arbitrary<Value> {
  switch (type.kind) {
    case 'int':
      return integers()
    case 'bool':
      return fc.boolean()
    case 'literal':
      return fc.constant(type.value)
    case 'array':
      return fc.array(arbitraryFor(type.element, types), { maxLength: 8 })
    case 'record':
      return fieldsFor(declOf(type, types, 'record').fields, types)
    case 'union': {
      const [first, ...rest] = declOf(type, types, 'union').variants.map((variant) => fieldsFor(variant.fields, types))
      if (first === undefined) throw new Error(`union ${type.name} has no variants`)
      return fc.oneof(first, ...rest)
    }
    case 'brand':
      return brandFor(declOf(type, types, 'brand'), types)
    case 'nullable':
      return fc.oneof({ arbitrary: fc.constant(null), weight: 1 }, { arbitrary: arbitraryFor(type.inner, types), weight: 3 })
    case 'result':
      return fc.oneof(
        fc.record({ ok: fc.constant(true), value: arbitraryFor(type.value, types) }),
        fc.record({ ok: fc.constant(false), error: arbitraryFor(type.error, types) }),
      )
    case 'library':
      if (type.name === 'NonZero')
        return fc.oneof(
          fc.constantFrom(1n, -1n),
          integers().filter((value) => value !== 0n),
        )
      if (type.name === 'DivisionByZero') return fc.constant({ kind: 'divisionByZero' })
      throw new Error(`unknown library type ${JSON.stringify((type as { name: unknown }).name)}`)
    case 'orderedMap':
      return fc
        .uniqueArray(entryFor(type.value, types, mapKeys()), { maxLength: 8, selector: (entry) => entry.key })
        .map((entries) => [...entries].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)))
    case 'entry':
      return entryFor(type.value, types, integers())
    default:
      throw new Error(`unknown type kind ${JSON.stringify((type as { kind: unknown }).kind)}`)
  }
}

function declOf<K extends AstTypeDecl['kind']>(type: { readonly name: string }, types: Types, kind: K): Extract<AstTypeDecl, { kind: K }> {
  const decl = types.get(type.name)
  if (decl === undefined) throw new Error(`unknown ${kind} type ${type.name}`)
  if (decl.kind !== kind) throw new Error(`${type.name} is a ${decl.kind}, not a ${kind}`)
  return decl as Extract<AstTypeDecl, { kind: K }>
}

function fieldsFor(fields: readonly AstField[], types: Types): fc.Arbitrary<Value> {
  return fc.record(Object.fromEntries(fields.map((field) => [field.name, arbitraryFor(field.type, types)])))
}

// Values in [-3, 3] and each predicate literal with its neighbours are mixed in, so that a boundary such as 1n for
// `n > 0` or 100n for `n >= 100` is drawn, not only wide values.
function brandFor(decl: BrandDecl, types: Types): fc.Arbitrary<Value> {
  const base = arbitraryFor(decl.base, types)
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
    throw new Error(`no value of brand ${decl.name} satisfies its check among ${BRAND_CANDIDATES} candidates`)
  })
}

// A malformed literal is skipped here and reported by `evaluate`.
function literalsIn(expr: AstExpr): bigint[] {
  switch (expr.kind) {
    case 'int':
      return INTEGER.test(expr.value) ? [BigInt(expr.value)] : []
    case 'bin':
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
      throw new Error(`a brand check uses ${JSON.stringify(expr.kind)}, which the generator cannot evaluate`)
  }
}

export function argumentsFor(fn: AstFunction, types: Types): fc.Arbitrary<Value[]> {
  return fc.tuple(...fn.params.map((param) => arbitraryFor(param.type, types)))
}

export function sampleCalls(module: AstModule, options: { readonly runs: number; readonly seed: number }): readonly Call[] {
  const types = new Map(module.types.map((decl) => [decl.name, decl]))
  return module.functions.flatMap((fn) =>
    fc.sample(argumentsFor(fn, types), { numRuns: options.runs, seed: options.seed }).map((args) => ({ function: fn.name, args })),
  )
}
