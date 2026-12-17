import { ts } from '../checker.ts'
import { bind, declareLocal, reject, type Site } from '../context.ts'
import type { Typed } from '../typed.ts'
import { compileType } from '../types.ts'

type FoldCallback = { readonly acc: ts.Identifier; readonly item: ts.Identifier; readonly body: ts.ConciseBody }

export type ItemCallback = { readonly item: ts.Identifier; readonly body: ts.ConciseBody }

export function compileFold({ ctx, scope, narrowings }: Site, node: ts.CallExpression): Typed | undefined {
  const [callbackNode, init, ...extra] = node.arguments
  const callback = callbackNode === undefined ? undefined : foldCallback(callbackNode)
  if (callback === undefined || init === undefined || extra.length > 0 || !ts.isPropertyAccessExpression(node.expression)) {
    return reject(ctx, 'S108', node)
  }
  const outer = { ctx, scope, narrowings }
  const array = ctx.compile.expr(outer, node.expression.expression)
  if (array !== undefined && array.type.kind !== 'array') return reject(ctx, 'S108', node)
  // As in TypeScript, the accumulator type is the written type argument, or else the type of the init on its own.
  const [typeArgument] = node.typeArguments ?? []
  const declared = typeArgument === undefined ? undefined : compileType(ctx, typeArgument)
  const initial = ctx.compile.expr({ ...outer, expected: declared }, init)
  const accType = typeArgument === undefined && initial !== undefined ? initial.type : declared
  const accNamed = declareLocal(outer, callback.acc)
  const withAcc = bind(outer, callback.acc.text, accType)
  const itemNamed = declareLocal(withAcc, callback.item)
  const element = array?.type.kind === 'array' ? array.type.element : undefined
  const bodySite = { ...bind(withAcc, callback.item.text, element), expected: accType }
  const body = ts.isBlock(callback.body) ? ctx.compile.block(bodySite, callback.body) : ctx.compile.expr(bodySite, callback.body)
  if (array === undefined || initial === undefined || accType === undefined || !accNamed || !itemNamed || body === undefined) return undefined
  return { kind: 'fold', type: accType, array, init: initial, acc: callback.acc.text, item: callback.item.text, body }
}

function foldCallback(node: ts.Expression): FoldCallback | undefined {
  const arrow = inlineArrow(node, 2)
  const [acc, item] = arrow?.params ?? []
  return arrow === undefined || acc === undefined || item === undefined ? undefined : { acc, item, body: arrow.body }
}

export function itemCallback(node: ts.Expression | undefined): ItemCallback | undefined {
  const arrow = node === undefined ? undefined : inlineArrow(node, 1)
  const [item] = arrow?.params ?? []
  return arrow === undefined || item === undefined ? undefined : { item, body: arrow.body }
}

// A type predicate would give the result a narrower TypeScript type than the element type the AST keeps.
function inlineArrow(node: ts.Expression, count: number): { readonly params: readonly ts.Identifier[]; readonly body: ts.ConciseBody } | undefined {
  if (!ts.isArrowFunction(node) || node.modifiers !== undefined || node.typeParameters !== undefined) return undefined
  if (node.type !== undefined && ts.isTypePredicateNode(node.type)) return undefined
  const params = node.parameters.map(plainName).filter((param) => param !== undefined)
  return params.length === count && node.parameters.length === count ? { params, body: node.body } : undefined
}

function plainName(param: ts.ParameterDeclaration): ts.Identifier | undefined {
  const plain = param.dotDotDotToken === undefined && param.questionToken === undefined && param.initializer === undefined
  return plain && ts.isIdentifier(param.name) ? param.name : undefined
}
