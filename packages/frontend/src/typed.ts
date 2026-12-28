import type { AstExpr, AstFunction, AstType, AstTypeDecl, BinOp, CmpOp } from './ast.ts'

export type Type = AstType

/** The declared types by name, with undefined for one whose declaration failed. */
export type Types = ReadonlyMap<string, AstTypeDecl | undefined>

export const INT = { kind: 'int' } as const

export const BOOL = { kind: 'bool' } as const

export const TEXT = { kind: 'text' } as const

export type Typed =
  | { readonly kind: 'int'; readonly type: typeof INT; readonly value: string }
  | { readonly kind: 'bool'; readonly type: typeof BOOL; readonly value: boolean }
  | { readonly kind: 'str'; readonly type: AstType; readonly value: string }
  | { readonly kind: 'null'; readonly type: AstType }
  | { readonly kind: 'var'; readonly type: AstType; readonly name: string }
  | { readonly kind: 'bin'; readonly type: typeof INT; readonly op: BinOp; readonly left: Typed; readonly right: Typed }
  | { readonly kind: 'cmp'; readonly type: typeof BOOL; readonly op: CmpOp; readonly left: Typed; readonly right: Typed }
  | { readonly kind: 'and' | 'or'; readonly type: typeof BOOL; readonly left: Typed; readonly right: Typed }
  | { readonly kind: 'not'; readonly type: typeof BOOL; readonly operand: Typed }
  | { readonly kind: 'if'; readonly type: Type; readonly cond: Typed; readonly then: Typed; readonly else: Typed }
  | {
      readonly kind: 'record'
      readonly type: Extract<AstType, { readonly kind: 'record' | 'union' }>
      readonly fields: readonly { readonly name: string; readonly value: Typed }[]
    }
  | { readonly kind: 'field'; readonly type: AstType; readonly record: Typed; readonly name: string }
  | { readonly kind: 'call'; readonly type: AstType; readonly fn: string; readonly args: readonly Typed[] }
  | {
      readonly kind: 'fold'
      readonly type: AstType
      readonly array: Typed
      readonly init: Typed
      readonly acc: string
      readonly item: string
      readonly body: Typed
    }
  | {
      readonly kind: 'match'
      readonly type: AstType
      readonly on: string
      readonly union: string
      readonly arms: readonly { readonly tag: string | boolean; readonly body: Typed }[]
      readonly default: Typed | null
    }
  | { readonly kind: 'ifNull'; readonly type: AstType; readonly value: Typed; readonly then: Typed; readonly else: Typed }
  | { readonly kind: 'coalesce'; readonly type: AstType; readonly value: Typed; readonly fallback: Typed }
  | { readonly kind: 'cast'; readonly type: AstType; readonly brand: string; readonly value: Typed }
  | { readonly kind: 'ok'; readonly type: AstType; readonly value: Typed }
  | { readonly kind: 'err'; readonly type: AstType; readonly error: Typed }
  | { readonly kind: 'divide'; readonly type: AstType; readonly op: 'div' | 'mod'; readonly left: Typed; readonly right: Typed }
  | { readonly kind: 'matchResult'; readonly type: AstType; readonly on: string; readonly ok: Typed; readonly err: Typed }
  | { readonly kind: 'map'; readonly type: AstType; readonly array: Typed; readonly item: string; readonly body: Typed }
  | { readonly kind: 'filter'; readonly type: AstType; readonly array: Typed; readonly item: string; readonly body: Typed }
  | { readonly kind: 'concat'; readonly type: AstType; readonly left: Typed; readonly right: Typed }
  | { readonly kind: 'length'; readonly type: typeof INT; readonly array: Typed }
  | { readonly kind: 'elementAt'; readonly type: AstType; readonly array: Typed; readonly index: Typed }
  | { readonly kind: 'slice'; readonly type: AstType; readonly array: Typed; readonly start: Typed; readonly end: Typed }
  | { readonly kind: 'range'; readonly type: AstType; readonly start: Typed; readonly end: Typed }
  | { readonly kind: 'sortBy'; readonly type: AstType; readonly array: Typed; readonly item: string; readonly key: Typed }
  // `type` is the bool result; the AST's `type` key holds `operands`, the type both sides share.
  | { readonly kind: 'equals'; readonly type: typeof BOOL; readonly operands: AstType; readonly left: Typed; readonly right: Typed }
  | { readonly kind: 'emptyMap'; readonly type: Extract<AstType, { kind: 'orderedMap' }> }
  | { readonly kind: 'get'; readonly type: AstType; readonly map: Typed; readonly key: Typed }
  | { readonly kind: 'set'; readonly type: AstType; readonly map: Typed; readonly key: Typed; readonly value: Typed }
  | { readonly kind: 'remove'; readonly type: AstType; readonly map: Typed; readonly key: Typed }
  | { readonly kind: 'size'; readonly type: typeof INT; readonly map: Typed }
  | { readonly kind: 'entries'; readonly type: AstType; readonly map: Typed }
  | { readonly kind: 'closure'; readonly type: AstType; readonly fn: string; readonly captures: readonly string[] }
  | { readonly kind: 'apply'; readonly type: AstType; readonly fn: Typed; readonly args: readonly Typed[] }
  // A let the frontend adds around an expression: `type` is the expression's, so callers still see it; `bound` is the value's.
  | { readonly kind: 'bind'; readonly type: AstType; readonly name: string; readonly bound: AstType; readonly value: Typed; readonly body: Typed }
  | { readonly kind: 'array'; readonly type: AstType; readonly items: readonly Typed[] }
  | {
      readonly kind: 'update'
      readonly type: Extract<AstType, { readonly kind: 'record' }>
      readonly record: { readonly kind: 'var'; readonly type: AstType; readonly name: string }
      readonly fields: readonly { readonly name: string; readonly value: Typed }[]
    }
  | { readonly kind: 'uncons'; readonly type: AstType; readonly array: Typed }
  | { readonly kind: 'every' | 'some'; readonly type: typeof BOOL; readonly array: Typed; readonly item: string; readonly body: Typed }

export type TypedFunction = Omit<AstFunction, 'body'> & { readonly body: Typed }

export function isNonZero(type: Type): boolean {
  return type.kind === 'library' && type.name === 'NonZero'
}

// A brand whose declaration failed is taken for an int, so its uses add no reports.
function baseKind(types: Types, type: Type): Type['kind'] {
  if (type.kind !== 'brand') return type.kind
  const decl = types.get(type.name)
  return decl?.kind === 'brand' ? decl.base.kind : 'int'
}

// A brand over int and NonZero take part in arithmetic and ordering as ints.
export function isInt(types: Types, type: Type): boolean {
  return baseKind(types, type) === 'int' || isNonZero(type)
}

/** The `T` of a `T | null`, and any other type as it is. */
export const presentType = (type: Type): Type => (type.kind === 'nullable' ? type.inner : type)

/** Whether the type is a text id: `string` or a brand over it. */
export function isId(types: Types, type: Type): boolean {
  return baseKind(types, type) === 'text'
}

/** Whether the type is text of either kind: an id or fixed text. */
export function isText(types: Types, type: Type): boolean {
  return type.kind === 'choice' || isId(types, type)
}

/**
 * Whether the text inside `given` may stand where `wanted` is expected. TypeScript takes fixed text for a string, and one
 * fixed text type for another with the same values; in Lean each of them is a type of its own.
 */
export function textFits(types: Types, given: Type, wanted: Type): boolean {
  if (wanted.kind === 'nullable' && given.kind !== 'nullable') return textFits(types, given, wanted.inner)
  if (isText(types, given) || isText(types, wanted)) return sameType(given, wanted) || (isId(types, given) && isId(types, wanted))
  const wantedParts = parts(wanted)
  const givenParts = parts(given)
  if (given.kind !== wanted.kind || givenParts.length !== wantedParts.length) return true
  return givenParts.every((part, i) => {
    const other = wantedParts[i]
    return other === undefined || textFits(types, part, other)
  })
}

export function sameType(a: Type, b: Type): boolean {
  switch (a.kind) {
    case 'int':
    case 'bool':
    case 'text':
      return b.kind === a.kind
    case 'record':
    case 'union':
      return b.kind === a.kind && b.name === a.name && sameTypes(a.args ?? [], b.args ?? [])
    case 'brand':
    case 'choice':
    case 'library':
    case 'typeVar':
      return b.kind === a.kind && b.name === a.name
    case 'literal':
      return b.kind === 'literal' && b.value === a.value
    case 'array':
      return b.kind === 'array' && sameType(a.element, b.element)
    case 'uncons':
      return b.kind === 'uncons' && sameType(a.element, b.element)
    case 'function':
      return b.kind === 'function' && sameType(a.result, b.result) && sameTypes(a.params, b.params)
    case 'nullable':
      return b.kind === 'nullable' && sameType(a.inner, b.inner)
    case 'result':
      return b.kind === 'result' && sameType(a.value, b.value) && sameType(a.error, b.error)
    case 'orderedMap':
    case 'entry':
      return b.kind === a.kind && sameType(a.value, b.value)
  }
}

/** Whether two branches can give one value: Lean has no type that holds two fixed text types, or fixed text and an id. */
export function textsMeet(types: Types, a: Type, b: Type): boolean {
  return textFits(types, a, b) || textFits(types, b, a)
}

// The type of a value taken from one of two branches, as TypeScript widens it: a nullable branch makes it nullable, two different ints make it
// int, and two different ids make it a string.
export function join(types: Types, a: Type, b: Type): Type {
  if (a.kind === 'nullable' || b.kind === 'nullable') {
    return { kind: 'nullable', inner: join(types, a.kind === 'nullable' ? a.inner : a, b.kind === 'nullable' ? b.inner : b) }
  }
  if (sameType(a, b)) return a
  if (isInt(types, a) && isInt(types, b)) return INT
  return isId(types, a) && isId(types, b) ? TEXT : a
}

function sameTypes(a: readonly Type[], b: readonly Type[]): boolean {
  return (
    a.length === b.length &&
    a.every((type, i) => {
      const other = b[i]
      return other !== undefined && sameType(type, other)
    })
  )
}

// The types a type is built from, in a fixed order, so two types of one shape can be walked side by side.
export function parts(type: Type): readonly Type[] {
  switch (type.kind) {
    case 'record':
    case 'union':
      return type.args ?? []
    case 'array':
    case 'uncons':
      return [type.element]
    case 'nullable':
      return [type.inner]
    case 'result':
      return [type.value, type.error]
    case 'orderedMap':
    case 'entry':
      return [type.value]
    case 'function':
      return [...type.params, type.result]
    default:
      return []
  }
}

/** A function inside another type. A function value has no form in the data that Lean and Node exchange, so it proves only on its own. */
export const holdsFunction = (type: Type): boolean => parts(type).some((part) => part.kind === 'function' || holdsFunction(part))

// Whether a type names the union, directly or inside any part: the test for a union that contains itself.
export function mentions(type: Type, union: string): boolean {
  return (type.kind === 'union' && type.name === union) || parts(type).some((part) => mentions(part, union))
}

export function typeVars(type: Type): readonly string[] {
  return type.kind === 'typeVar' ? [type.name] : parts(type).flatMap(typeVars)
}

// Replaces each bound type variable once: a bound type is never substituted again, so a caller's T bound to a callee's T stays the caller's.
export function substitute(type: Type, bindings: ReadonlyMap<string, Type>): Type {
  switch (type.kind) {
    case 'typeVar':
      return bindings.get(type.name) ?? type
    case 'record':
    case 'union':
      return type.args === undefined ? type : { ...type, args: type.args.map((arg) => substitute(arg, bindings)) }
    case 'array':
    case 'uncons':
      return { ...type, element: substitute(type.element, bindings) }
    case 'nullable':
      return { ...type, inner: substitute(type.inner, bindings) }
    case 'result':
      return { ...type, value: substitute(type.value, bindings), error: substitute(type.error, bindings) }
    case 'orderedMap':
    case 'entry':
      return { ...type, value: substitute(type.value, bindings) }
    case 'function':
      return { ...type, params: type.params.map((param) => substitute(param, bindings)), result: substitute(type.result, bindings) }
    default:
      return type
  }
}

// A declared field's type as seen through a generic type's arguments.
export function instantiate(type: Type, params: readonly string[] = [], args: readonly Type[] = []): Type {
  const bindings = new Map<string, Type>()
  for (const [i, param] of params.entries()) {
    const arg = args[i]
    if (arg !== undefined) bindings.set(param, arg)
  }
  return substitute(type, bindings)
}

// Binds the type variables `bindings` holds as keys so that `param` becomes `arg`. False when a variable would get two different
// types or the shapes differ: Lean has no subtyping to reconcile them, so the call is rejected rather than guessed.
export function unify(param: Type, arg: Type, bindings: Map<string, Type | undefined>): boolean {
  if (param.kind === 'typeVar' && bindings.has(param.name)) {
    const bound = bindings.get(param.name)
    if (bound === undefined) bindings.set(param.name, arg)
    return bound === undefined || sameType(bound, arg)
  }
  // TypeScript passes a T where T | null is expected.
  if (param.kind === 'nullable' && arg.kind !== 'nullable') return unify(param.inner, arg, bindings)
  const paramParts = parts(param)
  const argParts = parts(arg)
  if (paramParts.length === 0) return sameType(param, arg)
  const sameHead = param.kind === arg.kind && (!('name' in param) || ('name' in arg && param.name === arg.name))
  return (
    sameHead &&
    paramParts.length === argParts.length &&
    paramParts.every((part, i) => {
      const other = argParts[i]
      return other !== undefined && unify(part, other, bindings)
    })
  )
}

/** `value` bound to `name` in `body`. The type of the whole is the body's, not that of the name. */
export function letIn(bound: AstType, { name, value, body }: { readonly name: string; readonly value: Typed; readonly body: Typed }): Typed {
  return { kind: 'bind', type: body.type, name, bound, value, body }
}

export function toAst(node: Typed): AstExpr {
  switch (node.kind) {
    case 'int':
      return { kind: 'int', value: node.value }
    case 'bool':
      return { kind: 'bool', value: node.value }
    case 'str':
      return node.type.kind === 'choice' ? { kind: 'str', value: node.value, type: node.type.name } : { kind: 'str', value: node.value }
    case 'null':
      return { kind: 'null' }
    case 'var':
      return { kind: 'var', name: node.name }
    case 'bin':
      return { kind: 'bin', op: node.op, left: toAst(node.left), right: toAst(node.right) }
    case 'cmp':
      return { kind: 'cmp', op: node.op, left: toAst(node.left), right: toAst(node.right) }
    case 'and':
      return { kind: 'and', left: toAst(node.left), right: toAst(node.right) }
    case 'or':
      return { kind: 'or', left: toAst(node.left), right: toAst(node.right) }
    case 'not':
      return { kind: 'not', operand: toAst(node.operand) }
    case 'if':
      return { kind: 'if', cond: toAst(node.cond), then: toAst(node.then), else: toAst(node.else) }
    case 'record':
      return { kind: 'record', type: node.type.name, fields: node.fields.map((field) => ({ name: field.name, value: toAst(field.value) })) }
    case 'field':
      return { kind: 'field', record: toAst(node.record), name: node.name }
    case 'call':
      return { kind: 'call', fn: node.fn, args: node.args.map(toAst) }
    case 'fold':
      return { kind: 'fold', array: toAst(node.array), init: toAst(node.init), acc: node.acc, item: node.item, body: toAst(node.body) }
    case 'match':
      return {
        kind: 'match',
        on: node.on,
        union: node.union,
        arms: node.arms.map((arm) => ({ tag: arm.tag, body: toAst(arm.body) })),
        default: node.default === null ? null : toAst(node.default),
      }
    case 'ifNull':
      return { kind: 'ifNull', value: toAst(node.value), then: toAst(node.then), else: toAst(node.else) }
    case 'coalesce':
      return { kind: 'coalesce', value: toAst(node.value), fallback: toAst(node.fallback) }
    case 'cast':
      return { kind: 'cast', brand: node.brand, value: toAst(node.value) }
    case 'ok':
      return { kind: 'ok', value: toAst(node.value) }
    case 'err':
      return { kind: 'err', error: toAst(node.error) }
    case 'divide':
      return { kind: 'divide', op: node.op, left: toAst(node.left), right: toAst(node.right) }
    case 'matchResult':
      return { kind: 'matchResult', on: node.on, ok: toAst(node.ok), err: toAst(node.err) }
    case 'map':
      return { kind: 'map', array: toAst(node.array), item: node.item, body: toAst(node.body) }
    case 'filter':
      return { kind: 'filter', array: toAst(node.array), item: node.item, body: toAst(node.body) }
    case 'concat':
      return { kind: 'concat', left: toAst(node.left), right: toAst(node.right) }
    case 'length':
      return { kind: 'length', array: toAst(node.array) }
    case 'elementAt':
      return { kind: 'elementAt', array: toAst(node.array), index: toAst(node.index) }
    case 'slice':
      return { kind: 'slice', array: toAst(node.array), start: toAst(node.start), end: toAst(node.end) }
    case 'range':
      return { kind: 'range', start: toAst(node.start), end: toAst(node.end) }
    case 'sortBy':
      return { kind: 'sortBy', array: toAst(node.array), item: node.item, key: toAst(node.key) }
    case 'equals':
      return { kind: 'equals', type: node.operands, left: toAst(node.left), right: toAst(node.right) }
    case 'emptyMap':
      return { kind: 'emptyMap', value: node.type.value }
    case 'get':
      return { kind: 'get', map: toAst(node.map), key: toAst(node.key) }
    case 'set':
      return { kind: 'set', map: toAst(node.map), key: toAst(node.key), value: toAst(node.value) }
    case 'remove':
      return { kind: 'remove', map: toAst(node.map), key: toAst(node.key) }
    case 'size':
      return { kind: 'size', map: toAst(node.map) }
    case 'entries':
      return { kind: 'entries', map: toAst(node.map) }
    case 'closure':
      return { kind: 'closure', fn: node.fn, captures: node.captures }
    case 'apply':
      return { kind: 'apply', fn: toAst(node.fn), args: node.args.map(toAst) }
    case 'bind':
      return { kind: 'let', name: node.name, type: node.bound, value: toAst(node.value), body: toAst(node.body) }
    case 'array':
      return { kind: 'array', items: node.items.map(toAst) }
    case 'update':
      return {
        kind: 'update',
        record: { kind: 'var', name: node.record.name },
        type: node.type.name,
        fields: node.fields.map((field) => ({ name: field.name, value: toAst(field.value) })),
      }
    case 'uncons':
      return { kind: 'uncons', array: toAst(node.array) }
    case 'every':
    case 'some':
      return { kind: node.kind, array: toAst(node.array), item: node.item, body: toAst(node.body) }
  }
}
