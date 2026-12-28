import { ts } from '../checker.ts'
import type { Site } from '../context.ts'
import { isNullLiteral, stripParens } from './literal.ts'
import { isRead } from './name.ts'
import { variantKnownWhen } from './union.ts'

/** The code each side of a condition leads to. */
export type Sides = { readonly then: readonly ts.Node[]; readonly else: readonly ts.Node[] }

export type NullComparison = { readonly name: ts.Identifier; readonly isNull: boolean }

// x === null or x !== null, either way round, on a plain name.
export function nullComparison(cond: ts.Expression): NullComparison | undefined {
  const test = stripParens(cond)
  if (!ts.isBinaryExpression(test)) return undefined
  const isNull = test.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
  if (!isNull && test.operatorToken.kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken) return undefined
  const left = stripParens(test.left)
  const right = stripParens(test.right)
  const name = isNullLiteral(right) ? left : isNullLiteral(left) ? right : undefined
  return name !== undefined && ts.isIdentifier(name) ? { name, isNull } : undefined
}

type Joined =
  | { readonly kind: 'and' | 'or'; readonly left: ts.Expression; readonly right: ts.Expression }
  | { readonly kind: 'not'; readonly operand: ts.Expression }

export function joinedCondition(cond: ts.Expression): Joined | undefined {
  const test = stripParens(cond)
  if (ts.isPrefixUnaryExpression(test) && test.operator === ts.SyntaxKind.ExclamationToken) return { kind: 'not', operand: test.operand }
  if (!ts.isBinaryExpression(test)) return undefined
  const { left, right } = test
  if (test.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return { kind: 'and', left, right }
  return test.operatorToken.kind === ts.SyntaxKind.BarBarToken ? { kind: 'or', left, right } : undefined
}

/** The names that hold a value or a known variant when the condition is `outcome`, as TypeScript narrows them. */
function narrowedWhen(site: Site, cond: ts.Expression, outcome: boolean): ReadonlySet<string> {
  const joined = joinedCondition(cond)
  if (joined?.kind === 'not') return narrowedWhen(site, joined.operand, !outcome)
  if (joined !== undefined) {
    if (outcome !== (joined.kind === 'and')) return new Set()
    return new Set([...narrowedWhen(site, joined.left, outcome), ...narrowedWhen(site, joined.right, outcome)])
  }
  const tagged = variantKnownWhen(site, cond, outcome)
  if (tagged !== undefined) return new Set([tagged])
  const compared = nullComparison(cond)
  if (compared === undefined || compared.isNull === outcome || site.scope.get(compared.name.text)?.kind !== 'nullable') return new Set()
  return new Set([compared.name.text])
}

// The target of `x = …`. `x += …` also reads x.
function isAssigned(node: ts.Identifier): boolean {
  const { parent } = node
  return ts.isBinaryExpression(parent) && parent.left === node && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
}

export function readsAny(nodes: readonly ts.Node[], names: ReadonlySet<string>): boolean {
  const reads = (node: ts.Node): boolean =>
    (ts.isIdentifier(node) && names.has(node.text) && isRead(node) && !isAssigned(node)) || ts.forEachChild(node, reads) === true
  return names.size > 0 && nodes.some(reads)
}

/** Whether a later operand or a side of a condition joined by `&&`, `||` or `!` reads a name the condition narrows. */
export function narrowsInside(site: Site, cond: ts.Expression, sides: Sides): boolean {
  const joined = joinedCondition(cond)
  if (joined === undefined) return false
  if (readsAny(sides.then, narrowedWhen(site, cond, true)) || readsAny(sides.else, narrowedWhen(site, cond, false))) return true
  const none: Sides = { then: [], else: [] }
  if (joined.kind === 'not') return narrowsInside(site, joined.operand, none)
  const reached: Sides = joined.kind === 'and' ? { then: [joined.right], else: [] } : { then: [], else: [joined.right] }
  if (readsAny([joined.right], narrowedWhen(site, joined.left, joined.kind === 'and'))) return true
  return narrowsInside(site, joined.left, reached) || narrowsInside(site, joined.right, none)
}

/** How often each side is written once the condition is taken apart into one test per operand. */
export function copiesOf(cond: ts.Expression): { readonly then: number; readonly else: number } {
  const joined = joinedCondition(cond)
  if (joined === undefined) return { then: 1, else: 1 }
  if (joined.kind === 'not') {
    const inner = copiesOf(joined.operand)
    return { then: inner.else, else: inner.then }
  }
  const [left, right] = [copiesOf(joined.left), copiesOf(joined.right)]
  if (joined.kind === 'and') return { then: left.then * right.then, else: left.else + left.then * right.else }
  return { then: left.then + left.else * right.then, else: left.else * right.else }
}
