import type { AstExpr, AstFunction, AstModule, AstParam, AstType, AstTypeDecl } from '@zodac/frontend'
import fc from 'fast-check'

type Draw = { readonly below: (count: number) => number; readonly literal: () => bigint }

type Program = { readonly draw: Draw; readonly types: readonly AstTypeDecl[]; readonly functions: readonly AstFunction[] }

type Site = { readonly program: Program; readonly scope: readonly AstParam[]; readonly fresh: (prefix: string) => string }

const INT: AstType = { kind: 'int' }
const MAX_DEPTH = 4
const BIN_OPS = ['add', 'sub', 'mul'] as const
const CMP_OPS = ['lt', 'le', 'gt', 'ge', 'eq', 'ne'] as const
const KINDS = ['int', 'var', 'bin', 'cmp', 'if', 'let', 'record', 'field', 'call', 'fold'] as const

const literals = () => fc.oneof(fc.bigInt({ min: -1000n, max: 1000n }), fc.bigInt({ min: -(2n ** 70n), max: 2n ** 70n }))

export function sampleProgramModule(options: { readonly programs: number; readonly seed: number }): AstModule {
  if (!Number.isInteger(options.programs) || options.programs < 0) {
    throw new RangeError(`programs must be a non-negative integer, got ${options.programs}`)
  }
  const draws =
    options.programs === 0
      ? []
      : fc.sample(
          fc.gen().map((g): Draw => ({ below: (count) => g(fc.integer, { min: 0, max: count - 1 }), literal: () => g(literals) })),
          { numRuns: options.programs, seed: options.seed },
        )
  const programs = draws.map((draw, index) => program(draw, index))
  return {
    version: 2,
    source: 'generated',
    types: programs.flatMap((entry) => entry.types),
    functions: programs.flatMap((entry) => entry.functions),
  }
}

export function coverage(module: AstModule): Readonly<Record<string, number>> {
  const keys = [...KINDS, ...BIN_OPS.map((op) => `bin:${op}`), ...CMP_OPS.map((op) => `cmp:${op}`), 'field:nested', 'fold:computed', 'fold:field']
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
    case 'var':
      return []
    case 'bin':
    case 'cmp':
      return [expr.left, expr.right]
    case 'if':
      return [expr.cond, expr.then, expr.else]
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
    default:
      throw new Error(`unknown expression kind ${JSON.stringify((expr as { kind: unknown }).kind)}`)
  }
}

function program(draw: Draw, index: number): { readonly types: readonly AstTypeDecl[]; readonly functions: readonly AstFunction[] } {
  const types: AstTypeDecl[] = []
  const typeCount = 1 + draw.below(3)
  for (let j = 0; j < typeCount; j += 1) {
    // A field may hold an earlier record type or an array, so records nest without a type ever reaching itself.
    const earlier = types.map((decl): AstType => ({ kind: 'record', name: decl.name }))
    const fieldType = (): AstType => {
      const element = earlier.length > 0 && draw.below(2) === 0 ? pick(draw, earlier) : INT
      return draw.below(3) === 0 ? { kind: 'array', element } : element
    }
    types.push({ name: `p${index}T${j}`, fields: Array.from({ length: 1 + draw.below(3) }, (_, k) => ({ name: `f${k}`, type: fieldType() })) })
  }
  const functions: AstFunction[] = []
  // At least two functions, so every program has a function with something earlier to call.
  const count = 2 + draw.below(3)
  for (let j = 0; j < count; j += 1) functions.push(generateFunction({ draw, types, functions: [...functions] }, `p${index}f${j}`))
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
  const site: Site = { program, scope: params, fresh }
  // An array result is drawn only when a parameter has that type, and a record result only when the body can build
  // it: a record with an array field may have no array to fill it with.
  const arrays = params.filter((param) => param.type.kind === 'array')
  const buildable = values.filter((type) => feasible(site, type, MAX_DEPTH))
  const result = arrays.length > 0 && draw.below(4) === 0 ? pick(draw, arrays).type : pick(draw, buildable)
  return { name, params, result, body: expression(site, result, MAX_DEPTH) }
}

function valueTypes(types: readonly AstTypeDecl[]): readonly AstType[] {
  return [INT, ...types.map((decl): AstType => ({ kind: 'record', name: decl.name }))]
}

function pick<T>(draw: Draw, items: readonly T[]): T {
  const item = items[draw.below(items.length)]
  if (item === undefined) throw new Error('nothing to pick from')
  return item
}

function sameType(a: AstType, b: AstType): boolean {
  if (a.kind === 'record' && b.kind === 'record') return a.name === b.name
  if (a.kind === 'array' && b.kind === 'array') return sameType(a.element, b.element)
  return a.kind === 'int' && b.kind === 'int'
}

// Whether `expression` can build a value of `type` within `budget` levels. Each case matches a choice `choices`
// offers under the same condition, so a feasible type never leaves `choices` empty.
function feasible(site: Site, type: AstType, budget: number): boolean {
  if (budget < 1) return false
  if (site.scope.some((param) => sameType(param.type, type))) return true
  if (type.kind === 'int') return true
  if (budget < 2) return false
  if (type.kind === 'record') return declOf(site.program.types, type.name).fields.every((entry) => feasible(site, entry.type, budget - 1))
  return callable(site, type, budget - 1).length > 0 || readable(site, type, budget - 1).length > 0
}

// Record types with a field of `type` that can be built within `budget`.
function readable(site: Site, type: AstType, budget: number): readonly AstTypeDecl[] {
  return site.program.types.filter(
    (decl) => decl.fields.some((entry) => sameType(entry.type, type)) && feasible(site, { kind: 'record', name: decl.name }, budget),
  )
}

// Earlier functions returning `type` whose arguments can all be built within `budget`.
function callable(site: Site, type: AstType, budget: number): readonly AstFunction[] {
  return site.program.functions.filter((callee) => sameType(callee.result, type) && callee.params.every((param) => feasible(site, param.type, budget)))
}

function bind(site: Site, name: string, type: AstType): Site {
  return { ...site, scope: [...site.scope, { name, type }] }
}

function declOf(types: readonly AstTypeDecl[], name: string): AstTypeDecl {
  const decl = types.find((candidate) => candidate.name === name)
  if (decl === undefined) throw new Error(`unknown record type ${name}`)
  return decl
}

// Every subexpression is at most `budget` levels deep, counting this node as one level.
function expression(site: Site, type: AstType, budget: number): AstExpr {
  return pick(site.program.draw, choices(site, type, budget))()
}

// Calls and field reads need a matching earlier function or record field, so they are weighted up to be drawn
// about as often as the constructs that are always available.
const CALL_WEIGHT = 3
const FIELD_WEIGHT = 2

function choices(site: Site, type: AstType, budget: number): readonly (() => AstExpr)[] {
  const { draw, types, functions } = site.program
  const found: (() => AstExpr)[] = []
  const vars = site.scope.filter((param) => sameType(param.type, type))
  if (vars.length > 0) found.push(() => ({ kind: 'var', name: pick(draw, vars).name }))
  if (type.kind === 'int') found.push(() => ({ kind: 'int', value: String(draw.literal()) }))
  if (budget < 2) return found
  const inner = budget - 1
  if (type.kind === 'int') {
    found.push(() => ({ kind: 'bin', op: pick(draw, BIN_OPS), left: expression(site, INT, inner), right: expression(site, INT, inner) }))
  }
  const sources = readable(site, type, inner)
  if (sources.length > 0) {
    const read = (): AstExpr => {
      const decl = pick(draw, sources)
      const name = pick(
        draw,
        decl.fields.filter((entry) => sameType(entry.type, type)),
      ).name
      return { kind: 'field', record: expression(site, { kind: 'record', name: decl.name }, inner), name }
    }
    for (let k = 0; k < FIELD_WEIGHT; k += 1) found.push(read)
  }
  if (type.kind === 'record') {
    const decl = declOf(types, type.name)
    if (decl.fields.every((entry) => feasible(site, entry.type, inner))) {
      found.push(() => ({
        kind: 'record',
        type: decl.name,
        fields: decl.fields.map((entry) => ({ name: entry.name, value: expression(site, entry.type, inner) })),
      }))
    }
  }
  const lets = valueTypes(types).filter((valueType) => feasible(site, valueType, inner) && feasible(bind(site, '', valueType), type, inner))
  if (lets.length > 0) {
    found.push(() => {
      const valueType = pick(draw, lets)
      const name = site.fresh('v')
      const value = expression(site, valueType, inner)
      return { kind: 'let', name, type: valueType, value, body: expression(bind(site, name, valueType), type, inner) }
    })
  }
  const callees = callable(site, type, inner)
  if (callees.length > 0) {
    const call = (): AstExpr => {
      const callee = pick(draw, callees)
      return { kind: 'call', fn: callee.name, args: callee.params.map((param) => expression(site, param.type, inner)) }
    }
    for (let k = 0; k < CALL_WEIGHT; k += 1) found.push(call)
  }
  // A fold runs over any array expression it can build: a parameter, a call, a field read, a `let` or an `if`.
  const fieldTypes = types.flatMap((decl) => decl.fields.map((entry) => entry.type))
  const arrayTypes = [...site.scope.map((param) => param.type), ...functions.map((callee) => callee.result), ...fieldTypes].filter(
    (candidate, index, all) => candidate.kind === 'array' && all.findIndex((other) => sameType(other, candidate)) === index && feasible(site, candidate, inner),
  )
  if (type.kind !== 'array' && arrayTypes.length > 0 && feasible(site, type, inner)) {
    found.push(() => {
      const arrayType = pick(draw, arrayTypes)
      if (arrayType.kind !== 'array') throw new Error('not an array type')
      const array = expression(site, arrayType, inner)
      const acc = site.fresh('acc')
      const item = site.fresh('item')
      const init = expression(site, type, inner)
      const body = expression(bind(bind(site, acc, type), item, arrayType.element), type, inner)
      return { kind: 'fold', array, init, acc, item, body }
    })
  }
  if (budget >= 3 && feasible(site, type, inner)) {
    found.push(() => ({
      kind: 'if',
      cond: { kind: 'cmp', op: pick(draw, CMP_OPS), left: expression(site, INT, budget - 2), right: expression(site, INT, budget - 2) },
      then: expression(site, type, inner),
      else: expression(site, type, inner),
    }))
  }
  return found
}
