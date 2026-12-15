import type { CmpOp } from '../ast.ts'
import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { BOOL, type Typed } from '../typed.ts'

const STRICT: ReadonlyMap<ts.SyntaxKind, CmpOp> = new Map([
  [ts.SyntaxKind.LessThanToken, 'lt'],
  [ts.SyntaxKind.LessThanEqualsToken, 'le'],
  [ts.SyntaxKind.GreaterThanToken, 'gt'],
  [ts.SyntaxKind.GreaterThanEqualsToken, 'ge'],
  [ts.SyntaxKind.EqualsEqualsEqualsToken, 'eq'],
  [ts.SyntaxKind.ExclamationEqualsEqualsToken, 'ne'],
])

export const COMPARISON_TOKENS: readonly ts.SyntaxKind[] = [...STRICT.keys(), ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]

export function compileComparison(site: Site, node: ts.BinaryExpression): Typed | undefined {
  const { ctx, scope } = site
  const op = STRICT.get(node.operatorToken.kind)
  const condition = site.expected?.kind === 'bool'
  const bigint = condition && op !== undefined && ctx.checked.isBigInt(node.left) && ctx.checked.isBigInt(node.right)
  // Outside a condition a comparison is a boolean value: rejected at the node, before its operands report their own errors.
  if (!condition) reject(ctx, op === undefined ? 'S107' : 'S117', node)
  else if (!bigint) reject(ctx, op === undefined || op === 'eq' || op === 'ne' ? 'S107' : 'S106', node)
  const left = ctx.compile.expr({ ctx, scope }, node.left)
  const right = ctx.compile.expr({ ctx, scope }, node.right)
  if (op === undefined || !bigint || left === undefined || right === undefined) return undefined
  return { kind: 'cmp', type: BOOL, op, left, right }
}
