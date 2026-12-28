import { ts } from '../checker.ts'
import { type Context, reject, type Site } from '../context.ts'
import { BOOL, INT, type Typed } from '../typed.ts'
import { isNullLiteral, stripParens } from './literal.ts'

export type BrandConstructor = { readonly brand: string; readonly param: ts.Identifier; readonly predicate: ts.Expression }

function referenceName(node: ts.TypeNode): string | undefined {
  return ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && node.typeArguments === undefined ? node.typeName.text : undefined
}

function nullableName(node: ts.TypeNode): string | undefined {
  if (!ts.isUnionTypeNode(node)) return undefined
  const [first, second, ...extra] = node.types
  if (first === undefined || second === undefined || extra.length > 0) return undefined
  const isNull = (member: ts.TypeNode) => ts.isLiteralTypeNode(member) && isNullLiteral(member.literal)
  if (isNull(second)) return referenceName(first)
  return isNull(first) ? referenceName(second) : undefined
}

// function c(param: bigint): B | null { return predicate ? (param as B) : null }, for a Checked brand B. Purely syntactic, so it reports nothing.
export function brandConstructor(ctx: Context, node: ts.FunctionDeclaration): BrandConstructor | undefined {
  const brand = node.type === undefined ? undefined : nullableName(node.type)
  const [param, ...extraParams] = node.parameters
  const [statement, ...extraStatements] = node.body?.statements ?? []
  if (brand === undefined || !ctx.checkedBrands.has(brand) || param === undefined || extraParams.length > 0 || extraStatements.length > 0) return undefined
  if (!ts.isIdentifier(param.name) || param.type?.kind !== ts.SyntaxKind.BigIntKeyword) return undefined
  if (statement === undefined || !ts.isReturnStatement(statement) || statement.expression === undefined) return undefined
  const body = stripParens(statement.expression)
  if (!ts.isConditionalExpression(body) || !isNullLiteral(stripParens(body.whenFalse))) return undefined
  const cast = stripParens(body.whenTrue)
  if (!ts.isAsExpression(cast) || referenceName(cast.type) !== brand) return undefined
  const value = stripParens(cast.expression)
  if (!ts.isIdentifier(value) || value.text !== param.name.text) return undefined
  return { brand, param: param.name, predicate: body.condition }
}

// The brand's Lean type, predicate included, renders before every function, so a call there would name one not yet defined.
function firstCall(node: ts.Node): ts.CallExpression | undefined {
  return ts.isCallExpression(node) ? node : ts.forEachChild(node, firstCall)
}

/** Whether the statement checker can state the condition: comparisons of the parameter and literals, joined by &&, || and !. */
function isStatable(cond: Typed, param: string): boolean {
  if (cond.kind === 'and' || cond.kind === 'or') return isStatable(cond.left, param) && isStatable(cond.right, param)
  if (cond.kind === 'not') return isStatable(cond.operand, param)
  const isOperand = (side: Typed) => side.kind === 'int' || (side.kind === 'var' && side.name === param)
  return cond.kind === 'cmp' && isOperand(cond.left) && isOperand(cond.right)
}

export function compileConstructor({ ctx, scope, narrowings }: Site, shape: BrandConstructor): Typed | undefined {
  const call = firstCall(shape.predicate)
  if (call !== undefined) return reject(ctx, 'S122', call)
  const cond = ctx.compile.expr({ ctx, scope, narrowings, expected: BOOL }, shape.predicate)
  const value = ctx.compile.expr({ ctx, scope, narrowings, expected: INT }, shape.param)
  if (cond === undefined || value === undefined) return undefined
  if (!isStatable(cond, shape.param.text)) return reject(ctx, 'S136', shape.predicate)
  const brand = { kind: 'brand', name: shape.brand } as const
  const type = { kind: 'nullable', inner: brand } as const
  return { kind: 'if', type, cond, then: { kind: 'cast', type: brand, brand: shape.brand, value }, else: { kind: 'null', type } }
}

// A cast to a checked brand skips its predicate. compileConstructor writes the one allowed cast itself, so here it is always S122.
export function compileCast({ ctx, scope, narrowings }: Site, node: ts.AsExpression): Typed | undefined {
  const name = referenceName(node.type)
  if (name !== undefined && (ctx.checkedBrands.has(name) || (name === 'NonZero' && ctx.stdlib.has(name)))) return reject(ctx, 'S122', node)
  const decl = name === undefined ? undefined : ctx.types.get(name)
  if (name === undefined || !ctx.types.has(name) || (decl !== undefined && decl.kind !== 'brand')) return reject(ctx, 'S112', node)
  if (decl?.kind === 'brand' && decl.base.kind === 'text') return reject(ctx, 'S140', node)
  const value = ctx.compile.expr({ ctx, scope, narrowings, expected: INT }, node.expression)
  if (decl === undefined || value === undefined) return undefined
  if (value.type.kind !== 'int') return reject(ctx, 'S112', node)
  return { kind: 'cast', type: { kind: 'brand', name }, brand: name, value }
}
