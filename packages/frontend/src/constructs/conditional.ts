import type { ts } from '../checker.ts'
import type { Site } from '../context.ts'
import { BOOL, join, type Typed } from '../typed.ts'
import { nullTest } from './nullable.ts'
import { okTest } from './result.ts'
import { tagTest } from './union.ts'

export type Branches = { readonly then: (site: Site) => Typed | undefined; readonly else: (site: Site) => Typed | undefined }

// The sites a test's branches see, which may narrow a variable, and how the two compiled branches combine.
// `build` is undefined when the test itself was rejected; the branches are still compiled for their own diagnostics.
export type Test = {
  readonly then: Site
  readonly else: Site
  readonly build: ((then: Typed, otherwise: Typed) => Typed | undefined) | undefined
}

export function compileConditional(site: Site, node: ts.ConditionalExpression): Typed | undefined {
  return compileTest(site, node.condition, {
    then: (branch) => site.ctx.compile.expr(branch, node.whenTrue),
    else: (branch) => site.ctx.compile.expr(branch, node.whenFalse),
  })
}

export function compileTest(site: Site, cond: ts.Expression, branches: Branches): Typed | undefined {
  const test = nullTest(site, cond) ?? tagTest(site, cond) ?? okTest(site, cond) ?? plainTest(site, cond)
  const then = branches.then(test.then)
  const otherwise = branches.else(test.else)
  if (then === undefined || otherwise === undefined || test.build === undefined) return undefined
  return test.build(then, otherwise)
}

function plainTest(site: Site, cond: ts.Expression): Test {
  const { ctx, scope, narrowings } = site
  const compiled = ctx.compile.expr({ ctx, scope, narrowings, expected: BOOL }, cond)
  if (compiled === undefined) return { then: site, else: site, build: undefined }
  return { then: site, else: site, build: (then, otherwise) => ({ kind: 'if', type: join(then.type, otherwise.type), cond: compiled, then, else: otherwise }) }
}
