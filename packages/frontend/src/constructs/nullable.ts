import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { join, type Typed, valueType } from '../typed.ts'
import type { Test } from './conditional.ts'
import { isNullLiteral, stripParens } from './literal.ts'

// x === null or x !== null, either way round, where x is a variable of nullable type.
export function nullTest(site: Site, cond: ts.Expression): Test | undefined {
  const test = stripParens(cond)
  if (!ts.isBinaryExpression(test)) return undefined
  const isNull = test.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
  if (!isNull && test.operatorToken.kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken) return undefined
  const left = stripParens(test.left)
  const right = stripParens(test.right)
  const name = isNullLiteral(right) ? left : isNullLiteral(left) ? right : undefined
  if (name === undefined || !ts.isIdentifier(name)) return undefined
  const type = site.scope.get(name.text)
  if (type?.kind !== 'nullable') return undefined
  const value: Typed = { kind: 'var', type, name: name.text }
  const present = { ...site, scope: new Map(site.scope).set(name.text, type.inner) }
  const ifNull = (whenNull: Typed, whenPresent: Typed): Typed => ({
    kind: 'ifNull',
    type: join(whenNull.type, whenPresent.type),
    value,
    then: whenNull,
    else: whenPresent,
  })
  if (isNull) return { then: site, else: present, build: ifNull }
  return { then: present, else: site, build: (then, otherwise) => ifNull(otherwise, then) }
}

// The erasure copies the left operand, so only a variable or a field read keeps a chain of ?? from doubling per link.
function isVariableRead(node: ts.Expression): boolean {
  const left = stripParens(node)
  return ts.isIdentifier(left) || (ts.isPropertyAccessExpression(left) && ts.isIdentifier(stripParens(left.expression)))
}

export function compileCoalesce(site: Site, node: ts.BinaryExpression): Typed | undefined {
  const { ctx, scope } = site
  if (!isVariableRead(node.left)) return reject(ctx, 'S112', node.left)
  const value = ctx.compile.expr({ ctx, scope }, node.left)
  const inner = value?.type.kind === 'nullable' ? valueType(value.type.inner) : undefined
  if (value !== undefined && inner === undefined) reject(ctx, 'S105', node)
  const fallback = ctx.compile.expr({ ctx, scope, expected: site.expected ?? inner }, node.right)
  if (value === undefined || inner === undefined || fallback === undefined) return undefined
  return { kind: 'coalesce', type: join(inner, fallback.type), value, fallback }
}
