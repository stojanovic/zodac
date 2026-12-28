import type { BinOp } from '../ast.ts'
import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { INT, isInt, isText, type Typed } from '../typed.ts'

export const ARITHMETIC: ReadonlyMap<ts.SyntaxKind, BinOp> = new Map([
  [ts.SyntaxKind.PlusToken, 'add'],
  [ts.SyntaxKind.MinusToken, 'sub'],
  [ts.SyntaxKind.AsteriskToken, 'mul'],
])

export function compileArithmetic({ ctx, scope, narrowings }: Site, node: ts.BinaryExpression): Typed | undefined {
  const op = ARITHMETIC.get(node.operatorToken.kind)
  if (op === undefined) return reject(ctx, 'S112', node)
  const left = ctx.compile.expr({ ctx, scope, narrowings }, node.left)
  const right = ctx.compile.expr({ ctx, scope, narrowings }, node.right)
  if (left === undefined || right === undefined) return undefined
  if (isText(ctx.types, left.type) || isText(ctx.types, right.type)) return reject(ctx, 'S115', node)
  if (!isInt(ctx.types, left.type) || !isInt(ctx.types, right.type)) return reject(ctx, 'S112', node)
  return { kind: 'bin', type: INT, op, left, right }
}

export function compileNegation({ ctx, scope, narrowings }: Site, node: ts.PrefixUnaryExpression): Typed | undefined {
  if (node.operator !== ts.SyntaxKind.MinusToken) return reject(ctx, 'S112', node)
  const operand = ctx.compile.expr({ ctx, scope, narrowings }, node.operand)
  if (operand === undefined) return undefined
  if (!isInt(ctx.types, operand.type)) return reject(ctx, 'S112', node)
  // One literal, so a brand's check can compare with a negative bound.
  if (operand.kind === 'int') return { ...operand, value: (-BigInt(operand.value)).toString() }
  return { kind: 'bin', type: INT, op: 'sub', left: { kind: 'int', type: INT, value: '0' }, right: operand }
}
