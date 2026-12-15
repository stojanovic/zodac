import type { BinOp } from '../ast.ts'
import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { INT, type Typed } from '../typed.ts'

export const ARITHMETIC: ReadonlyMap<ts.SyntaxKind, BinOp> = new Map([
  [ts.SyntaxKind.PlusToken, 'add'],
  [ts.SyntaxKind.MinusToken, 'sub'],
  [ts.SyntaxKind.AsteriskToken, 'mul'],
])

export function compileArithmetic({ ctx, scope }: Site, node: ts.BinaryExpression): Typed | undefined {
  const op = ARITHMETIC.get(node.operatorToken.kind)
  if (op === undefined) return reject(ctx, 'S112', node)
  const left = ctx.compile.expr({ ctx, scope }, node.left)
  const right = ctx.compile.expr({ ctx, scope }, node.right)
  if (left === undefined || right === undefined) return undefined
  if (left.type.kind !== 'int' || right.type.kind !== 'int') return reject(ctx, 'S112', node)
  return { kind: 'bin', type: INT, op, left, right }
}

export function compileNegation({ ctx, scope }: Site, node: ts.PrefixUnaryExpression): Typed | undefined {
  if (node.operator !== ts.SyntaxKind.MinusToken) return reject(ctx, 'S112', node)
  const operand = ctx.compile.expr({ ctx, scope }, node.operand)
  if (operand === undefined) return undefined
  if (operand.type.kind !== 'int') return reject(ctx, 'S112', node)
  return { kind: 'bin', type: INT, op: 'sub', left: { kind: 'int', type: INT, value: '0' }, right: operand }
}
