import { ts } from '../checker.ts'
import { bindPresent, isKnownAbsent, isKnownPresent, learnAbsent, reject, type Site } from '../context.ts'
import { BOOL, isInt, isText, join, letIn, presentType, sameType, type Type, type Typed, type Types } from '../typed.ts'
import type { Test } from './conditional.ts'
import { isNullLiteral, stripParens } from './literal.ts'
import { nullComparison, type Sides } from './null-checks.ts'
import { needsVariantsLeft } from './variants-left.ts'

/** A test whose outcome the tests around it leave no doubt about. Only the branch it takes is compiled: the other may not fit here. */
export function decided(site: Site, outcome: boolean): Test {
  return { then: site, else: site, build: (then, otherwise) => (outcome ? then : otherwise), outcome }
}

// x === null or x !== null, either way round, where x is a variable of nullable type.
export function nullTest(site: Site, cond: ts.Expression, sides: Sides): Test | undefined {
  const compared = nullComparison(cond)
  if (compared === undefined) return undefined
  const { name, isNull } = compared
  const type = site.scope.get(name.text)
  if (type === undefined) return undefined
  if (isKnownAbsent(site, name.text)) return decided(site, isNull)
  if (type.kind !== 'nullable') {
    return isKnownPresent(site, name.text) ? decided(site, !isNull) : undefined
  }
  const value: Typed = { kind: 'var', type, name: name.text }
  const present = bindPresent(site, name.text, type.inner)
  const ifNull = (whenNull: Typed, whenPresent: Typed): Typed => ({
    kind: 'ifNull',
    type: join(site.ctx.types, whenNull.type, whenPresent.type),
    value,
    then: whenNull,
    else: whenPresent,
  })
  // Code that also reads what is left of the `T` has tested for null again before it does, and here that test is decided.
  const absent = needsVariantsLeft(site, name.text, isNull ? sides.then : sides.else) ? learnAbsent(site, name.text) : site
  if (isNull) return { then: absent, else: present, build: ifNull }
  return { then: present, else: absent, build: (then, otherwise) => ifNull(otherwise, then) }
}

const answer = (value: boolean): Typed => ({ kind: 'bool', type: BOOL, value })

/** Whether evaluating it again costs nothing and gives the same. */
export const isHeld = (value: Typed): boolean => ['var', 'int', 'bool', 'str', 'null'].includes(value.kind)

/** `then` where a variable equals a value that is never null. Fixed text takes a match, as Lean cannot decide an equation on one. */
export function whenEqual(
  types: Types,
  { on, value }: { readonly on: Extract<Typed, { kind: 'var' }>; readonly value: Typed },
  { then, otherwise }: { readonly then: Typed; readonly otherwise: Typed },
): Typed {
  const type = join(types, then.type, otherwise.type)
  if (value.kind === 'str' && on.type.kind === 'choice') {
    return { kind: 'match', type, on: on.name, union: on.type.name, arms: [{ tag: value.value, body: then }], default: otherwise }
  }
  const cond: Typed = { kind: 'cmp', type: BOOL, op: 'eq', left: on, right: value }
  return { kind: 'if', type, cond, then, else: otherwise }
}

/** Whether === compares the two types once neither is null. */
export function areComparable(types: Types, left: Type, right: Type): boolean {
  const [a, b] = [presentType(left), presentType(right)]
  return (isInt(types, a) && isInt(types, b)) || (a.kind === 'bool' && b.kind === 'bool') || (isText(types, a) && sameType(a, b))
}

/**
 * `left === right` or `left !== right` where a side may be null, as the null checks one would write by hand. A side that is no
 * variable or literal is bound first, the left one before the right one. Undefined when the types cannot be compared.
 */
export function compareNullable(types: Types, compared: { readonly op: 'eq' | 'ne'; readonly left: Typed; readonly right: Typed }): Typed | undefined {
  const { op, left, right } = compared
  if (!areComparable(types, left.type, right.type)) return undefined
  if (left.kind === 'null' || right.kind === 'null') return { kind: 'cmp', type: BOOL, op, left, right }
  const isLiteral = (value: Typed) => isHeld(value) && value.kind !== 'var'
  const [first, second] = isLiteral(left) ? [right, left] : [left, right]
  const read = (value: Typed, name: string): Typed => (isHeld(value) ? value : { kind: 'var', type: value.type, name })
  const [x, y] = [read(first, 'left__read'), read(second, 'right__read')]
  if (x.kind !== 'var') return undefined
  const [same, different] = [answer(op === 'eq'), answer(op !== 'eq')]
  const present = <T extends Typed>(value: T): T => ({ ...value, type: presentType(value.type) })
  const compare: Typed =
    y.kind === 'str'
      ? whenEqual(types, { on: present(x), value: y }, { then: same, otherwise: different })
      : { kind: 'cmp', type: BOOL, op, left: present(x), right: present(y) }
  const unlessNull = (value: Typed, whenNull: Typed, otherwise: Typed): Typed =>
    value.type.kind === 'nullable' ? { kind: 'ifNull', type: BOOL, value, then: whenNull, else: otherwise } : otherwise
  const body = unlessNull(x, unlessNull(y, same, different), unlessNull(y, different, compare))
  const bound = (value: Typed, to: Typed, inner: Typed): Typed =>
    to.kind === 'var' && value !== to ? letIn(value.type, { name: to.name, value, body: inner }) : inner
  return bound(first, x, bound(second, y, body))
}

// The erasure copies the left operand, so only a variable or a field read keeps a chain of ?? from doubling per link.
function isVariableRead(node: ts.Expression): boolean {
  const left = stripParens(node)
  return ts.isIdentifier(left) || (ts.isPropertyAccessExpression(left) && ts.isIdentifier(stripParens(left.expression)))
}

export function compileCoalesce(site: Site, node: ts.BinaryExpression): Typed | undefined {
  const { ctx, scope, narrowings } = site
  if (!isVariableRead(node.left)) return reject(ctx, 'S112', node.left)
  const value = ctx.compile.expr({ ctx, scope, narrowings }, node.left)
  const inner = value?.type.kind === 'nullable' ? value.type.inner : undefined
  if (value?.kind === 'var' && inner === undefined && isKnownPresent(site, value.name)) {
    return ctx.compile.expr({ ctx, scope, narrowings, expected: site.expected ?? value.type }, node.right) === undefined ? undefined : value
  }
  if (value !== undefined && inner === undefined) reject(ctx, 'S105', node)
  // `v ?? null` changes nothing.
  if (isNullLiteral(stripParens(node.right))) return inner === undefined ? undefined : value
  const fallback = ctx.compile.expr({ ctx, scope, narrowings, expected: site.expected ?? inner }, node.right)
  if (value === undefined || inner === undefined || fallback === undefined) return undefined
  return { kind: 'coalesce', type: join(ctx.types, inner, fallback.type), value, fallback }
}
