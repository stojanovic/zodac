import type { AstType } from '../ast.ts'
import { ts } from '../checker.ts'
import { type Receiver, receiverOf, reject, type Site } from '../context.ts'
import { join, type Typed } from '../typed.ts'
import type { Test } from './conditional.ts'
import { stripParens } from './literal.ts'

type ResultType = Extract<AstType, { readonly kind: 'result' }>

export function compileOk(site: Site, node: ts.CallExpression): Typed | undefined {
  return compileOutcome(site, node, true)
}

export function compileErr(site: Site, node: ts.CallExpression): Typed | undefined {
  return compileOutcome(site, node, false)
}

// ok and err take their result type from the context, as TypeScript gives them only one half of it.
function compileOutcome(site: Site, node: ts.CallExpression, ok: boolean): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const target = site.expected?.kind === 'nullable' ? site.expected.inner : site.expected
  if (target?.kind !== 'result') return reject(ctx, 'S112', node)
  const expected = ok ? target.value : target.error
  const [value] = node.arguments.map((argument) => ctx.compile.expr({ ctx, scope, narrowings, expected }, argument))
  if (value === undefined) return undefined
  return ok ? { kind: 'ok', type: target, value } : { kind: 'err', type: target, error: value }
}

// r.ok or !r.ok, where r is a variable of result type no test has narrowed yet.
export function okTest(site: Site, cond: ts.Expression): Test | undefined {
  const test = stripParens(cond)
  const negated = ts.isPrefixUnaryExpression(test) && test.operator === ts.SyntaxKind.ExclamationToken
  const access = negated ? stripParens(test.operand) : test
  if (!ts.isPropertyAccessExpression(access) || access.name.text !== 'ok') return undefined
  const receiver = receiverOf(site, access)
  if (receiver === undefined || receiver.type.kind !== 'result' || receiver.narrowing !== undefined) return undefined
  const on = receiver.name
  const narrow = (ok: boolean): Site => ({ ...site, narrowings: new Map(site.narrowings).set(on, { ok }) })
  const build = (whenOk: Typed, whenErr: Typed): Typed => ({
    kind: 'matchResult',
    type: join(site.ctx.types, whenOk.type, whenErr.type),
    on,
    ok: whenOk,
    err: whenErr,
  })
  if (negated) return { then: narrow(false), else: narrow(true), build: (then, otherwise) => build(otherwise, then) }
  return { then: narrow(true), else: narrow(false), build }
}

// Only a test narrows a result: `value` is read after r.ok, `error` after !r.ok, and `ok` only as the test itself.
export function compileResultField({ ctx }: Site, node: ts.PropertyAccessExpression, receiver: Receiver<ResultType>): Typed | undefined {
  const ok = receiver.narrowing !== undefined && 'ok' in receiver.narrowing ? receiver.narrowing.ok : undefined
  const name = node.name.text
  const type = ok === true && name === 'value' ? receiver.type.value : ok === false && name === 'error' ? receiver.type.error : undefined
  if (type === undefined) return reject(ctx, 'S112', node)
  return { kind: 'field', type, record: { kind: 'var', type: receiver.type, name: receiver.name }, name }
}
