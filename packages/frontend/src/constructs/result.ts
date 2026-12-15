import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { join, narrowed, okOf, type Typed } from '../typed.ts'
import type { Test } from './conditional.ts'
import { stripParens } from './literal.ts'

export function compileOk(site: Site, node: ts.CallExpression): Typed | undefined {
  return compileOutcome(site, node, true)
}

export function compileErr(site: Site, node: ts.CallExpression): Typed | undefined {
  return compileOutcome(site, node, false)
}

// ok and err take their result type from the context, as TypeScript gives them only one half of it.
function compileOutcome(site: Site, node: ts.CallExpression, ok: boolean): Typed | undefined {
  const { ctx, scope } = site
  const target = site.expected?.kind === 'nullable' ? site.expected.inner : site.expected
  const [argument, ...extra] = node.arguments
  if (target?.kind !== 'result' || argument === undefined || extra.length > 0) return reject(ctx, 'S112', node)
  const value = ctx.compile.expr({ ctx, scope, expected: ok ? target.value : target.error }, argument)
  if (value === undefined) return undefined
  return ok ? { kind: 'ok', type: target, value } : { kind: 'err', type: target, error: value }
}

// r.ok or !r.ok, where r is a variable of result type no test has narrowed yet.
export function okTest(site: Site, cond: ts.Expression): Test | undefined {
  const test = stripParens(cond)
  const negated = ts.isPrefixUnaryExpression(test) && test.operator === ts.SyntaxKind.ExclamationToken
  const access = negated ? stripParens(test.operand) : test
  if (!ts.isPropertyAccessExpression(access) || access.questionDotToken !== undefined || !ts.isIdentifier(access.expression)) return undefined
  const on = access.expression.text
  const type = site.scope.get(on)
  if (access.name.text !== 'ok' || type?.kind !== 'result' || okOf(type) !== undefined) return undefined
  const narrow = (ok: boolean): Site => ({
    ...site,
    scope: new Map(site.scope).set(on, narrowed({ kind: 'result', value: type.value, error: type.error, ok })),
  })
  const build = (whenOk: Typed, whenErr: Typed): Typed => ({ kind: 'matchResult', type: join(whenOk.type, whenErr.type), on, ok: whenOk, err: whenErr })
  if (negated) return { then: narrow(false), else: narrow(true), build: (then, otherwise) => build(otherwise, then) }
  return { then: narrow(true), else: narrow(false), build }
}

// Only a test narrows a result: `value` is read after r.ok, `error` after !r.ok, and `ok` only as the test itself.
export function compileResultField(site: Site, node: ts.PropertyAccessExpression): Typed | undefined {
  const { ctx, scope } = site
  const record = ctx.compile.expr({ ctx, scope }, node.expression)
  if (record === undefined || record.type.kind !== 'result') return undefined
  const ok = okOf(record.type)
  const name = node.name.text
  const type = ok === true && name === 'value' ? record.type.value : ok === false && name === 'error' ? record.type.error : undefined
  if (type === undefined) return reject(ctx, 'S112', node)
  return { kind: 'field', type, record, name }
}
