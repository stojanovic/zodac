import type { AstExpr, AstFunction, AstType, BinOp, CmpOp } from './ast.ts'

export type Type = AstType

export const INT = { kind: 'int' } as const

export const BOOL = { kind: 'bool' } as const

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
  | { readonly kind: 'let'; readonly type: AstType; readonly name: string; readonly value: Typed; readonly body: Typed }
  | {
      readonly kind: 'record'
      readonly type: { readonly kind: 'record' | 'union'; readonly name: string }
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

export type TypedFunction = Omit<AstFunction, 'body'> & { readonly body: Typed }

export function isNonZero(type: Type): boolean {
  return type.kind === 'library' && type.name === 'NonZero'
}

// Brands and NonZero have an int base, so they take part in arithmetic and ordering as ints.
export function isInt(type: Type): boolean {
  return type.kind === 'int' || type.kind === 'brand' || isNonZero(type)
}

export function sameType(a: Type, b: Type): boolean {
  switch (a.kind) {
    case 'int':
    case 'bool':
      return b.kind === a.kind
    case 'record':
    case 'union':
    case 'brand':
    case 'library':
      return b.kind === a.kind && b.name === a.name
    case 'literal':
      return b.kind === 'literal' && b.value === a.value
    case 'array':
      return b.kind === 'array' && sameType(a.element, b.element)
    case 'nullable':
      return b.kind === 'nullable' && sameType(a.inner, b.inner)
    case 'result':
      return b.kind === 'result' && sameType(a.value, b.value) && sameType(a.error, b.error)
    case 'orderedMap':
    case 'entry':
      return b.kind === a.kind && sameType(a.value, b.value)
  }
}

// The type of a value taken from one of two branches, as TypeScript widens it: a nullable branch makes it nullable, two different ints make it int.
export function join(a: Type, b: Type): Type {
  if (a.kind === 'nullable' || b.kind === 'nullable') {
    return { kind: 'nullable', inner: join(a.kind === 'nullable' ? a.inner : a, b.kind === 'nullable' ? b.inner : b) }
  }
  return isInt(a) && isInt(b) && !sameType(a, b) ? INT : a
}

export function toAst(node: Typed): AstExpr {
  switch (node.kind) {
    case 'int':
      return { kind: 'int', value: node.value }
    case 'bool':
      return { kind: 'bool', value: node.value }
    case 'str':
      return { kind: 'str', value: node.value }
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
    case 'let':
      return { kind: 'let', name: node.name, type: node.type, value: toAst(node.value), body: toAst(node.body) }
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
  }
}
