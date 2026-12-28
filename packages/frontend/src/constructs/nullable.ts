import { ts } from '../checker.ts'
import { bindPresent, reject, type Site } from '../context.ts'
import { join, type Typed } from '../typed.ts'
import type { Test } from './conditional.ts'
import { stripParens } from './literal.ts'
import { nullComparison } from './null-checks.ts'

// x === null or x !== null, either way round, where x is a variable of nullable type.
export function nullTest(site: Site, cond: ts.Expression): Test | undefined {
  const compared = nullComparison(cond)
  if (compared === undefined) return undefined
  const { name, isNull } = compared
  const type = site.scope.get(name.text)
  if (type === undefined) return undefined
  if (type.kind !== 'nullable') {
    if (!isKnownPresent(site, name.text)) return undefined
    return { then: site, else: site, build: (then, otherwise) => (isNull ? otherwise : then) }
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
  if (isNull) return { then: site, else: present, build: ifNull }
  return { then: present, else: site, build: (then, otherwise) => ifNull(otherwise, then) }
}

// A branch that several checks lead to is compiled once for each, and on some of those paths a name it tests is known not to be null.
export function isKnownPresent(site: Site, name: string): boolean {
  const narrowing = site.narrowings.get(name)
  return narrowing !== undefined && 'present' in narrowing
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
  const fallback = ctx.compile.expr({ ctx, scope, narrowings, expected: site.expected ?? inner }, node.right)
  if (value === undefined || inner === undefined || fallback === undefined) return undefined
  return { kind: 'coalesce', type: join(ctx.types, inner, fallback.type), value, fallback }
}
