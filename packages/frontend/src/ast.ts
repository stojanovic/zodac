export type AstType = { readonly kind: 'int' } | { readonly kind: 'record'; readonly name: string } | { readonly kind: 'array'; readonly element: AstType }

export type AstField = { readonly name: string; readonly type: AstType }

export type AstTypeDecl = { readonly name: string; readonly fields: readonly AstField[] }

export type AstParam = { readonly name: string; readonly type: AstType }

export type AstFunction = {
  readonly name: string
  readonly params: readonly AstParam[]
  readonly result: AstType
  readonly body: AstExpr
}

export type AstModule = {
  readonly version: 2
  readonly source: string
  readonly types: readonly AstTypeDecl[]
  readonly functions: readonly AstFunction[]
}

export type BinOp = 'add' | 'sub' | 'mul'

export type CmpOp = 'lt' | 'le' | 'gt' | 'ge' | 'eq' | 'ne'

export type AstExpr =
  | { readonly kind: 'int'; readonly value: string }
  | { readonly kind: 'var'; readonly name: string }
  | { readonly kind: 'bin'; readonly op: BinOp; readonly left: AstExpr; readonly right: AstExpr }
  | { readonly kind: 'cmp'; readonly op: CmpOp; readonly left: AstExpr; readonly right: AstExpr }
  | { readonly kind: 'if'; readonly cond: AstExpr; readonly then: AstExpr; readonly else: AstExpr }
  | { readonly kind: 'let'; readonly name: string; readonly type: AstType; readonly value: AstExpr; readonly body: AstExpr }
  | {
      readonly kind: 'record'
      readonly type: string
      readonly fields: readonly { readonly name: string; readonly value: AstExpr }[]
    }
  | { readonly kind: 'field'; readonly record: AstExpr; readonly name: string }
  | { readonly kind: 'call'; readonly fn: string; readonly args: readonly AstExpr[] }
  | {
      readonly kind: 'fold'
      readonly array: AstExpr
      readonly init: AstExpr
      readonly acc: string
      readonly item: string
      readonly body: AstExpr
    }
