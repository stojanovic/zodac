export type AstType =
  | { readonly kind: 'int' }
  | { readonly kind: 'bool' }
  | { readonly kind: 'text' }
  | { readonly kind: 'choice'; readonly name: string }
  | { readonly kind: 'record'; readonly name: string; readonly args?: readonly AstType[] }
  | { readonly kind: 'union'; readonly name: string; readonly args?: readonly AstType[] }
  | { readonly kind: 'brand'; readonly name: string }
  | { readonly kind: 'array'; readonly element: AstType }
  | { readonly kind: 'nullable'; readonly inner: AstType }
  | { readonly kind: 'result'; readonly value: AstType; readonly error: AstType }
  | { readonly kind: 'library'; readonly name: 'NonZero' | 'DivisionByZero' }
  | { readonly kind: 'literal'; readonly value: string | boolean }
  | { readonly kind: 'orderedMap'; readonly value: AstType }
  | { readonly kind: 'entry'; readonly value: AstType }
  | { readonly kind: 'typeVar'; readonly name: string }
  | { readonly kind: 'function'; readonly params: readonly AstType[]; readonly result: AstType }
  | { readonly kind: 'uncons'; readonly element: AstType }

export type AstField = { readonly name: string; readonly type: AstType }

export type AstTypeDecl =
  | { readonly kind: 'record'; readonly name: string; readonly typeParams?: readonly string[]; readonly fields: readonly AstField[] }
  | {
      readonly kind: 'union'
      readonly name: string
      readonly typeParams?: readonly string[]
      readonly tag: string
      readonly variants: readonly { readonly fields: readonly AstField[] }[]
    }
  | {
      readonly kind: 'brand'
      readonly name: string
      readonly base: AstType
      readonly check: null | { readonly param: string; readonly predicate: AstExpr }
    }
  | { readonly kind: 'choice'; readonly name: string; readonly values: readonly string[] }

export type AstParam = { readonly name: string; readonly type: AstType }

export type AstRecursion = { readonly kind: 'union' | 'uncons' | 'countdown'; readonly param: string }

export type AstLifted = { readonly parent: string; readonly captures: readonly string[] }

// A key new in version 5 is omitted when empty or null, so a version 4 AST differs only in its version line.
export type AstFunction = {
  readonly name: string
  readonly typeParams?: readonly string[]
  readonly params: readonly AstParam[]
  readonly result: AstType
  readonly recursion?: AstRecursion
  readonly lifted?: AstLifted
  readonly body: AstExpr
}

export type AstSignature = {
  readonly name: string
  readonly typeParams?: readonly string[]
  readonly params: readonly AstParam[]
  readonly result: AstType
}

export type AstImport = {
  readonly source: string
  readonly module: string
  readonly types: readonly AstTypeDecl[]
  readonly functions: readonly AstSignature[]
  /** The last import does not import this module, so its functions are added to the module's table. */
  readonly joined?: true
}

export type AstModule = {
  readonly version: 6
  readonly source: string
  readonly imports?: readonly AstImport[]
  readonly types: readonly AstTypeDecl[]
  readonly functions: readonly AstFunction[]
}

export type BinOp = 'add' | 'sub' | 'mul' | 'div' | 'mod' | 'min' | 'max'

export type CmpOp = 'lt' | 'le' | 'gt' | 'ge' | 'eq' | 'ne'

export type AstExpr =
  | { readonly kind: 'int'; readonly value: string }
  | { readonly kind: 'bool'; readonly value: boolean }
  // `type` names the choice a fixed value belongs to. A tag has none.
  | { readonly kind: 'str'; readonly value: string; readonly type?: string }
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
  | { readonly kind: 'closure'; readonly fn: string; readonly captures: readonly string[] }
  | { readonly kind: 'apply'; readonly fn: AstExpr; readonly args: readonly AstExpr[] }
  | { readonly kind: 'array'; readonly items: readonly AstExpr[] }
  | {
      readonly kind: 'update'
      readonly record: { readonly kind: 'var'; readonly name: string }
      readonly type: string
      readonly fields: readonly { readonly name: string; readonly value: AstExpr }[]
    }
  | { readonly kind: 'uncons'; readonly array: AstExpr }
  | { readonly kind: 'every'; readonly array: AstExpr; readonly item: string; readonly body: AstExpr }
  | { readonly kind: 'some'; readonly array: AstExpr; readonly item: string; readonly body: AstExpr }

/**
 * An expression's direct sub-expressions, in key order. Types inside an expression (a `let`'s type, `equals`,
 * `emptyMap`) are not children, though some share a kind name with an expression. An unknown kind throws, since
 * an AST can come from a file.
 */
export function exprChildren(e: AstExpr): readonly AstExpr[] {
  switch (e.kind) {
    case 'int':
    case 'bool':
    case 'str':
    case 'null':
    case 'var':
    case 'closure':
    case 'emptyMap':
      return []
    case 'bin':
    case 'cmp':
    case 'and':
    case 'or':
    case 'concat':
    case 'divide':
    case 'equals':
      return [e.left, e.right]
    case 'not':
      return [e.operand]
    case 'if':
      return [e.cond, e.then, e.else]
    case 'ifNull':
      return [e.value, e.then, e.else]
    case 'let':
      return [e.value, e.body]
    case 'record':
      return e.fields.map((f) => f.value)
    case 'update':
      return [e.record, ...e.fields.map((f) => f.value)]
    case 'field':
      return [e.record]
    case 'call':
      return e.args
    case 'apply':
      return [e.fn, ...e.args]
    case 'fold':
      return [e.array, e.init, e.body]
    case 'match':
      return [...e.arms.map((arm) => arm.body), ...(e.default === null ? [] : [e.default])]
    case 'coalesce':
      return [e.value, e.fallback]
    case 'cast':
    case 'ok':
      return [e.value]
    case 'err':
      return [e.error]
    case 'matchResult':
      return [e.ok, e.err]
    case 'map':
    case 'filter':
    case 'every':
    case 'some':
      return [e.array, e.body]
    case 'length':
    case 'uncons':
      return [e.array]
    case 'elementAt':
      return [e.array, e.index]
    case 'slice':
      return [e.array, e.start, e.end]
    case 'range':
      return [e.start, e.end]
    case 'sortBy':
      return [e.array, e.key]
    case 'get':
    case 'remove':
      return [e.map, e.key]
    case 'set':
      return [e.map, e.key, e.value]
    case 'size':
    case 'entries':
      return [e.map]
    case 'array':
      return e.items
    default:
      throw new Error(`unknown expression kind ${JSON.stringify((e as { kind: unknown }).kind)}`)
  }
}
