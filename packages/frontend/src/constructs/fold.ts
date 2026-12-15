import { ts } from '../checker.ts'
import { declareName, reject, type Site } from '../context.ts'
import { type Typed, valueType } from '../typed.ts'
import { compileType } from '../types.ts'

type FoldCallback = { readonly acc: ts.Identifier; readonly item: ts.Identifier; readonly body: ts.ConciseBody }

export function compileFold({ ctx, scope }: Site, node: ts.CallExpression): Typed | undefined {
  const [callbackNode, init, ...extra] = node.arguments
  const callback = callbackNode === undefined ? undefined : foldCallback(callbackNode)
  if (callback === undefined || init === undefined || extra.length > 0 || !ts.isPropertyAccessExpression(node.expression)) {
    return reject(ctx, 'S108', node)
  }
  const array = ctx.compile.expr({ ctx, scope }, node.expression.expression)
  if (array !== undefined && array.type.kind !== 'array') return reject(ctx, 'S108', node)
  // As in TypeScript, the accumulator type is the written type argument, or else the type of the init on its own.
  const [typeArgument] = node.typeArguments ?? []
  const declared = typeArgument === undefined ? undefined : compileType(ctx, typeArgument)
  const initial = ctx.compile.expr({ ctx, scope, expected: declared }, init)
  const accType = typeArgument === undefined && initial !== undefined ? valueType(initial.type) : declared
  const accNamed = declareName(ctx, scope, callback.acc)
  const withAcc = new Map(scope).set(callback.acc.text, accType)
  const itemNamed = declareName(ctx, withAcc, callback.item)
  const element = array?.type.kind === 'array' ? array.type.element : undefined
  const bodySite = { ctx, scope: new Map(withAcc).set(callback.item.text, element), expected: accType }
  const body = ts.isBlock(callback.body) ? ctx.compile.block(bodySite, callback.body) : ctx.compile.expr(bodySite, callback.body)
  if (array === undefined || initial === undefined || accType === undefined || !accNamed || !itemNamed || body === undefined) return undefined
  return { kind: 'fold', type: accType, array, init: initial, acc: callback.acc.text, item: callback.item.text, body }
}

function foldCallback(node: ts.Expression): FoldCallback | undefined {
  if (!ts.isArrowFunction(node) || node.modifiers !== undefined || node.typeParameters !== undefined) return undefined
  const [acc, item, ...extra] = node.parameters.map(plainName)
  if (acc === undefined || item === undefined || extra.length > 0) return undefined
  return { acc, item, body: node.body }
}

function plainName(param: ts.ParameterDeclaration): ts.Identifier | undefined {
  const plain = param.dotDotDotToken === undefined && param.questionToken === undefined && param.initializer === undefined
  return plain && ts.isIdentifier(param.name) ? param.name : undefined
}
