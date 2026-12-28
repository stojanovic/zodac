import { ts } from '../checker.ts'
import type { Site } from '../context.ts'
import { isNullLiteral, strictEquality, stripParens } from './literal.ts'
import { isRead } from './name.ts'
import { textCompared, variantKnownWhen } from './union.ts'
import { needsVariantsLeft } from './variants-left.ts'

/** The code each side of a condition leads to. */
export type Sides = { readonly then: readonly ts.Node[]; readonly else: readonly ts.Node[] }

export type NullComparison = { readonly name: ts.Identifier; readonly isNull: boolean }

// x === null or x !== null, either way round, on a plain name.
export function nullComparison(cond: ts.Expression): NullComparison | undefined {
  const test = strictEquality(cond)
  if (test === undefined) return undefined
  const { left, right, equal: isNull } = test
  const name = isNullLiteral(right) ? left : isNullLiteral(left) ? right : undefined
  return name !== undefined && ts.isIdentifier(name) ? { name, isNull } : undefined
}

/** `maybe === other`, where only `maybe` can be null, so that it holds a value when the condition is `outcome`. */
export type ValueComparison = { readonly maybe: ts.Expression; readonly other: ts.Expression; readonly outcome: boolean }

export function valueComparison(site: Site, cond: ts.Expression): ValueComparison | undefined {
  const test = strictEquality(cond)
  if (test === undefined) return undefined
  const { left, right, equal: outcome } = test
  if (isNullLiteral(left) || isNullLiteral(right)) return undefined
  // A name has the type the site gives it, which the checks taken apart so far have changed.
  const canBeNull = (node: ts.Expression): boolean => {
    const type = ts.isIdentifier(node) ? site.scope.get(node.text) : undefined
    return type === undefined ? site.ctx.checked.canBeNull(node) : type.kind === 'nullable'
  }
  if (canBeNull(left) === canBeNull(right)) return undefined
  return canBeNull(left) ? { maybe: left, other: right, outcome } : { maybe: right, other: left, outcome }
}

/** Whether an operand of a condition compares a value with one that can be null. */
export function comparesValue(site: Site, cond: ts.Expression): boolean {
  const joined = joinedCondition(cond)
  if (joined === undefined) return valueComparison(site, cond) !== undefined
  return joined.kind === 'not' ? comparesValue(site, joined.operand) : comparesValue(site, joined.left) || comparesValue(site, joined.right)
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
  const equal = valueComparison(site, cond)
  if (equal !== undefined) return new Set(equal.outcome === outcome && ts.isIdentifier(equal.maybe) ? [equal.maybe.text] : [])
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

/** The variables whose variant or fixed value the condition tests anywhere, so that each path through it leaves fewer. */
function testedIn(site: Site, cond: ts.Expression): readonly string[] {
  const joined = joinedCondition(cond)
  if (joined?.kind === 'not') return testedIn(site, joined.operand)
  if (joined !== undefined) return [...testedIn(site, joined.left), ...testedIn(site, joined.right)]
  const names = [variantKnownWhen(site, cond, true), variantKnownWhen(site, cond, false), textCompared(site, cond)]
  return names.filter((name) => name !== undefined)
}

/** Whether a later operand or a side of a condition joined by `&&`, `||` or `!` needs what the condition says about a name. */
export function narrowsInside(site: Site, cond: ts.Expression, sides: Sides): boolean {
  const joined = joinedCondition(cond)
  if (joined === undefined) return false
  const needs = (nodes: readonly ts.Node[], given: ts.Expression, outcome: boolean): boolean =>
    readsAny(nodes, narrowedWhen(site, given, outcome)) || [...new Set(testedIn(site, given))].some((name) => needsVariantsLeft(site, name, nodes))
  if (needs(sides.then, cond, true) || needs(sides.else, cond, false)) return true
  const none: Sides = { then: [], else: [] }
  if (joined.kind === 'not') return narrowsInside(site, joined.operand, none)
  const reached: Sides = joined.kind === 'and' ? { then: [joined.right], else: [] } : { then: [], else: [joined.right] }
  if (needs([joined.right], joined.left, joined.kind === 'and')) return true
  return narrowsInside(site, joined.left, reached) || narrowsInside(site, joined.right, none)
}

/** How often each side is written once the condition is taken apart into one test per operand. */
export function copiesOf(site: Site, cond: ts.Expression): { readonly then: number; readonly else: number } {
  const joined = joinedCondition(cond)
  if (joined === undefined) {
    // A null and another value both lead to the side where the two differ.
    const compared = valueComparison(site, cond)
    return { then: compared?.outcome === false ? 2 : 1, else: compared?.outcome === true ? 2 : 1 }
  }
  if (joined.kind === 'not') {
    const inner = copiesOf(site, joined.operand)
    return { then: inner.else, else: inner.then }
  }
  const [left, right] = [copiesOf(site, joined.left), copiesOf(site, joined.right)]
  if (joined.kind === 'and') return { then: left.then * right.then, else: left.else + left.then * right.else }
  return { then: left.then + left.else * right.then, else: left.else * right.else }
}
