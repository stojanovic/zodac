import type { CmpOp } from '../ast.ts'
import { ts } from '../checker.ts'
import { isKnownPresent, reject, type Site } from '../context.ts'
import { BOOL, isInt, isText, presentType, sameType, type Typed } from '../typed.ts'
import { comparedWithNull, incomparable } from './incomparable.ts'
import { isNullLiteral, stripParens } from './literal.ts'
import { compareNullable } from './nullable.ts'
import { tagTest } from './union.ts'

const STRICT: ReadonlyMap<ts.SyntaxKind, CmpOp> = new Map([
  [ts.SyntaxKind.LessThanToken, 'lt'],
  [ts.SyntaxKind.LessThanEqualsToken, 'le'],
  [ts.SyntaxKind.GreaterThanToken, 'gt'],
  [ts.SyntaxKind.GreaterThanEqualsToken, 'ge'],
  [ts.SyntaxKind.EqualsEqualsEqualsToken, 'eq'],
  [ts.SyntaxKind.ExclamationEqualsEqualsToken, 'ne'],
])

export const COMPARISON_TOKENS: readonly ts.SyntaxKind[] = [...STRICT.keys(), ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]

export function compileComparison({ ctx, scope, narrowings }: Site, node: ts.BinaryExpression): Typed | undefined {
  const op = STRICT.get(node.operatorToken.kind)
  // Rejected at the node before its operands, so that the node's report comes first at their shared position.
  if (op === undefined) reject(ctx, 'S107', node)
  const tag = op === undefined ? undefined : tagTest({ ctx, scope, narrowings }, node, { then: [], else: [] })
  if (tag !== undefined) return tag.build?.({ kind: 'bool', type: BOOL, value: true }, { kind: 'bool', type: BOOL, value: false })
  const leftNull = isNullLiteral(stripParens(node.left))
  const rightNull = isNullLiteral(stripParens(node.right))
  const left = leftNull ? undefined : ctx.compile.expr({ ctx, scope, narrowings }, node.left)
  const right = rightNull ? undefined : ctx.compile.expr({ ctx, scope, narrowings }, node.right)
  if (op === undefined) return undefined
  const equality = op === 'eq' || op === 'ne'
  if (leftNull || rightNull) {
    const value = left ?? right
    if (leftNull && rightNull) return reject(ctx, { code: 'S107', detail: comparedWithNull(ctx.types, undefined) }, node)
    if (value === undefined) return undefined
    if (equality && value.kind === 'var' && isKnownPresent({ ctx, scope, narrowings }, value.name)) return { kind: 'bool', type: BOOL, value: op === 'ne' }
    if (!equality || value.type.kind !== 'nullable') return reject(ctx, { code: 'S107', detail: comparedWithNull(ctx.types, value.type) }, node)
    const absent: Typed = { kind: 'null', type: value.type }
    return { kind: 'cmp', type: BOOL, op, left: left ?? absent, right: right ?? absent }
  }
  if (left === undefined || right === undefined) return undefined
  if (equality && (left.type.kind === 'nullable' || right.type.kind === 'nullable')) {
    const texts = [left.type, right.type].every((type) => isText(ctx.types, presentType(type)))
    return (
      compareNullable(ctx.types, { op, left, right }) ??
      (texts ? reject(ctx, 'S140', node) : reject(ctx, { code: 'S107', detail: incomparable(ctx.types, left.type) }, node))
    )
  }
  if (isText(ctx.types, left.type) || isText(ctx.types, right.type)) {
    if (!equality) return reject(ctx, 'S115', node)
    return sameType(left.type, right.type) ? { kind: 'cmp', type: BOOL, op, left, right } : reject(ctx, 'S140', node)
  }
  const ints = isInt(ctx.types, left.type) && isInt(ctx.types, right.type)
  const bools = left.type.kind === 'bool' && right.type.kind === 'bool'
  if (!ints && !(equality && bools))
    return equality ? reject(ctx, { code: 'S107', detail: incomparable(ctx.types, left.type) }, node) : reject(ctx, 'S106', node)
  return { kind: 'cmp', type: BOOL, op, left, right }
}
