import type { ts } from '../checker.ts'
import type { Site } from '../context.ts'
import { BOOL, type Typed } from '../typed.ts'

export function compileConditional(site: Site, node: ts.ConditionalExpression): Typed | undefined {
  const { ctx, scope } = site
  const cond = ctx.compile.expr({ ctx, scope, expected: BOOL }, node.condition)
  const then = ctx.compile.expr(site, node.whenTrue)
  const otherwise = ctx.compile.expr(site, node.whenFalse)
  if (cond === undefined || then === undefined || otherwise === undefined) return undefined
  return { kind: 'if', type: then.type, cond, then, else: otherwise }
}
