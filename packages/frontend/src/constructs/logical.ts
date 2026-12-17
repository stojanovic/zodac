import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { BOOL, type Typed } from '../typed.ts'

// The operands are compiled without an expected type so that a non-boolean operand is one S106 at the operator, not one per operand.
export function compileLogical({ ctx, scope, narrowings }: Site, node: ts.BinaryExpression): Typed | undefined {
  const kind = node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ? 'and' : 'or'
  const left = ctx.compile.expr({ ctx, scope, narrowings }, node.left)
  const right = ctx.compile.expr({ ctx, scope, narrowings }, node.right)
  if (left === undefined || right === undefined) return undefined
  if (left.type.kind !== 'bool' || right.type.kind !== 'bool') return reject(ctx, 'S106', node)
  return { kind, type: BOOL, left, right }
}

export function compileNot({ ctx, scope, narrowings }: Site, node: ts.PrefixUnaryExpression): Typed | undefined {
  const operand = ctx.compile.expr({ ctx, scope, narrowings }, node.operand)
  if (operand === undefined) return undefined
  if (operand.type.kind !== 'bool') return reject(ctx, 'S106', node)
  return { kind: 'not', type: BOOL, operand }
}
