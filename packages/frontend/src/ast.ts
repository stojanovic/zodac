export type AstType =
  | { readonly kind: 'int' }
  | { readonly kind: 'bool' }
  | { readonly kind: 'record'; readonly name: string }
  | { readonly kind: 'union'; readonly name: string }
  | { readonly kind: 'brand'; readonly name: string }
  | { readonly kind: 'array'; readonly element: AstType }
  | { readonly kind: 'nullable'; readonly inner: AstType }
  | { readonly kind: 'result'; readonly value: AstType; readonly error: AstType }
  | { readonly kind: 'library'; readonly name: 'NonZero' | 'DivisionByZero' }
  | { readonly kind: 'literal'; readonly value: string | boolean }
  | { readonly kind: 'orderedMap'; readonly value: AstType }
  | { readonly kind: 'entry'; readonly value: AstType }

export type AstField = { readonly name: string; readonly type: AstType }

export type AstTypeDecl =
  | { readonly kind: 'record'; readonly name: string; readonly fields: readonly AstField[] }
  | {
      readonly kind: 'union'
      readonly name: string
      readonly tag: string
      readonly variants: readonly { readonly fields: readonly AstField[] }[]
    }
  | {
      readonly kind: 'brand'
      readonly name: string
      readonly base: AstType
      readonly check: null | { readonly param: string; readonly predicate: AstExpr }
    }

export type AstParam = { readonly name: string; readonly type: AstType }

export type AstFunction = {
  readonly name: string
  readonly params: readonly AstParam[]
  readonly result: AstType
  readonly body: AstExpr
}

export type AstModule = {
  readonly version: 4
  readonly source: string
  readonly types: readonly AstTypeDecl[]
  readonly functions: readonly AstFunction[]
}

export type BinOp = 'add' | 'sub' | 'mul' | 'div' | 'mod'

export type CmpOp = 'lt' | 'le' | 'gt' | 'ge' | 'eq' | 'ne'

export type AstExpr =
  | { readonly kind: 'int'; readonly value: string }
  | { readonly kind: 'bool'; readonly value: boolean }
  | { readonly kind: 'str'; readonly value: string }
  | { readonly kind: 'null' }
  | { readonly kind: 'var'; readonly name: string }
  | { readonly kind: 'bin'; readonly op: BinOp; readonly left: AstExpr; readonly right: AstExpr }
  | { readonly kind: 'cmp'; readonly op: CmpOp; readonly left: AstExpr; readonly right: AstExpr }
  | { readonly kind: 'and'; readonly left: AstExpr; readonly right: AstExpr }
  | { readonly kind: 'or'; readonly left: AstExpr; readonly right: AstExpr }
  | { readonly kind: 'not'; readonly operand: AstExpr }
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
  | {
      readonly kind: 'match'
      readonly on: string
      readonly union: string
      readonly arms: readonly { readonly tag: string | boolean; readonly body: AstExpr }[]
      readonly default: AstExpr | null
    }
  | { readonly kind: 'ifNull'; readonly value: AstExpr; readonly then: AstExpr; readonly else: AstExpr }
  | { readonly kind: 'coalesce'; readonly value: AstExpr; readonly fallback: AstExpr }
  | { readonly kind: 'cast'; readonly brand: string; readonly value: AstExpr }
  | { readonly kind: 'ok'; readonly value: AstExpr }
  | { readonly kind: 'err'; readonly error: AstExpr }
  | { readonly kind: 'divide'; readonly op: 'div' | 'mod'; readonly left: AstExpr; readonly right: AstExpr }
  | { readonly kind: 'matchResult'; readonly on: string; readonly ok: AstExpr; readonly err: AstExpr }
  | { readonly kind: 'map'; readonly array: AstExpr; readonly item: string; readonly body: AstExpr }
  | { readonly kind: 'filter'; readonly array: AstExpr; readonly item: string; readonly body: AstExpr }
  | { readonly kind: 'concat'; readonly left: AstExpr; readonly right: AstExpr }
  | { readonly kind: 'length'; readonly array: AstExpr }
  | { readonly kind: 'elementAt'; readonly array: AstExpr; readonly index: AstExpr }
  | { readonly kind: 'slice'; readonly array: AstExpr; readonly start: AstExpr; readonly end: AstExpr }
  | { readonly kind: 'range'; readonly start: AstExpr; readonly end: AstExpr }
  | { readonly kind: 'sortBy'; readonly array: AstExpr; readonly item: string; readonly key: AstExpr }
  | { readonly kind: 'equals'; readonly type: AstType; readonly left: AstExpr; readonly right: AstExpr }
  | { readonly kind: 'emptyMap'; readonly value: AstType }
  | { readonly kind: 'get'; readonly map: AstExpr; readonly key: AstExpr }
  | { readonly kind: 'set'; readonly map: AstExpr; readonly key: AstExpr; readonly value: AstExpr }
  | { readonly kind: 'remove'; readonly map: AstExpr; readonly key: AstExpr }
  | { readonly kind: 'size'; readonly map: AstExpr }
  | { readonly kind: 'entries'; readonly map: AstExpr }
