import type { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { BOOL, join, textsMeet, type Typed } from '../typed.ts'
import { copiesOf, joinedCondition, narrowsInside, type Sides } from './null-checks.ts'
import { nullTest } from './nullable.ts'
import { okTest } from './result.ts'
import { tagTest } from './union.ts'

type Branch = (site: Site) => Typed | undefined

// `sides` is the source of the two branches, read to see whether they need what the condition says about a name.
export type Branches = { readonly then: Branch; readonly else: Branch; readonly sides: Sides }

// Nested checks repeat what several of them lead to, and a sequence of such conditions multiplies it.
const MAX_COPIES = 32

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
    sides: { then: [node.whenTrue], else: [node.whenFalse] },
  })
}

export function compileTest(site: Site, cond: ts.Expression, branches: Branches): Typed | undefined {
  if (narrowsInside(site, cond, branches.sides)) return compileNarrowing(site, cond, branches)
  const test = nullTest(site, cond) ?? tagTest(site, cond) ?? okTest(site, cond) ?? plainTest(site, cond)
  const then = branches.then(test.then)
  const otherwise = branches.else(test.else)
  return buildTest(site, cond, { test, then, otherwise })
}

type Built = { readonly test: Test; readonly then: Typed | undefined; readonly otherwise: Typed | undefined }

function buildTest(site: Site, cond: ts.Expression, { test, then, otherwise }: Built): Typed | undefined {
  if (then === undefined || otherwise === undefined || test.build === undefined) return undefined
  if (!textsMeet(site.ctx.types, then.type, otherwise.type)) return reject(site.ctx, 'S140', cond.parent)
  return test.build(then, otherwise)
}

// `a === null || b === null ? T : E` as one test per operand, `a === null ? T : b === null ? T : E`, so each operand and branch
// sees what the tests before it found.
function compileNarrowing(site: Site, cond: ts.Expression, branches: Branches): Typed | undefined {
  const copies = copiesOf(cond)
  const before = site.copies ?? 1
  if (before * Math.max(copies.then, copies.else) > MAX_COPIES) return reject(site.ctx, 'S138', cond)
  return testOperands(site, cond, {
    then: (branch) => branches.then({ ...branch, copies: before * copies.then }),
    else: (branch) => branches.else({ ...branch, copies: before * copies.else }),
  })
}

function testOperands(site: Site, cond: ts.Expression, branches: Omit<Branches, 'sides'>): Typed | undefined {
  const joined = joinedCondition(cond)
  if (joined?.kind === 'not') return testOperands(site, joined.operand, { then: branches.else, else: branches.then })
  if (joined?.kind === 'and') return testOperands(site, joined.left, { ...branches, then: (after) => testOperands(after, joined.right, branches) })
  if (joined?.kind === 'or') return testOperands(site, joined.left, { ...branches, else: (after) => testOperands(after, joined.right, branches) })
  const test = nullTest(site, cond) ?? tagTest(site, cond) ?? plainTest(site, cond)
  const then = branches.then(test.then)
  const otherwise = branches.else(test.else)
  return buildTest(site, cond, { test, then, otherwise })
}

function plainTest(site: Site, cond: ts.Expression): Test {
  const { ctx, scope, narrowings } = site
  const compiled = ctx.compile.expr({ ctx, scope, narrowings, expected: BOOL }, cond)
  if (compiled === undefined) return { then: site, else: site, build: undefined }
  return {
    then: site,
    else: site,
    build: (then, otherwise) => ({ kind: 'if', type: join(ctx.types, then.type, otherwise.type), cond: compiled, then, else: otherwise }),
  }
}
