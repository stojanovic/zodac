import type { AstExpr, AstFunction, AstType, BinOp, CmpOp } from './ast.ts'

export type Type = AstType | { readonly kind: 'bool' }

export const INT = { kind: 'int' } as const

export const BOOL = { kind: 'bool' } as const

export type Typed =
  | { readonly kind: 'int'; readonly type: typeof INT; readonly value: string }
  | { readonly kind: 'var'; readonly type: AstType; readonly name: string }
  | { readonly kind: 'bin'; readonly type: typeof INT; readonly op: BinOp; readonly left: Typed; readonly right: Typed }
  | { readonly kind: 'cmp'; readonly type: typeof BOOL; readonly op: CmpOp; readonly left: Typed; readonly right: Typed }
  | { readonly kind: 'if'; readonly type: Type; readonly cond: Typed; readonly then: Typed; readonly else: Typed }
  | { readonly kind: 'let'; readonly type: AstType; readonly name: string; readonly value: Typed; readonly body: Typed }
  | {
      readonly kind: 'record'
      readonly type: { readonly kind: 'record'; readonly name: string }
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

export type TypedFunction = Omit<AstFunction, 'body'> & { readonly body: Typed }

export function valueType(type: Type): AstType | undefined {
  return type.kind === 'bool' ? undefined : type
}

export function toAst(node: Typed): AstExpr {
  switch (node.kind) {
    case 'int':
      return { kind: 'int', value: node.value }
    case 'var':
      return { kind: 'var', name: node.name }
    case 'bin':
      return { kind: 'bin', op: node.op, left: toAst(node.left), right: toAst(node.right) }
    case 'cmp':
      return { kind: 'cmp', op: node.op, left: toAst(node.left), right: toAst(node.right) }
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
  }
}
