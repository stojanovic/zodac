import { ts } from '../checker.ts'
import { bindPresent, isKnownAbsent, learnAbsent, reject, type Site } from '../context.ts'
import { BOOL, isText, join, letIn, presentType, textsMeet, type Typed } from '../typed.ts'
import { incomparable } from './incomparable.ts'
import { comparesValue, copiesOf, joinedCondition, narrowsInside, type Sides, type ValueComparison, valueComparison } from './null-checks.ts'
import { areComparable, nullTest, whenEqual } from './nullable.ts'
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
  /** Set when the tests around it have decided this one. */
  readonly outcome?: boolean
}

export function compileConditional(site: Site, node: ts.ConditionalExpression): Typed | undefined {
  return compileTest(site, node.condition, {
    then: (branch) => site.ctx.compile.expr(branch, node.whenTrue),
    else: (branch) => site.ctx.compile.expr(branch, node.whenFalse),
    sides: { then: [node.whenTrue], else: [node.whenFalse] },
  })
}

export function compileTest(site: Site, cond: ts.Expression, branches: Branches): Typed | undefined {
  if (narrowsInside(site, cond, branches.sides) || comparesValue(site, cond)) return compileNarrowing(site, cond, branches)
  const test = nullTest(site, cond, branches.sides) ?? tagTest(site, cond, branches.sides) ?? okTest(site, cond) ?? plainTest(site, cond)
  return buildTest(site, cond, { test, branches })
}

function buildTest(site: Site, cond: ts.Expression, { test, branches }: { readonly test: Test; readonly branches: Branches }): Typed | undefined {
  if (test.outcome !== undefined) return test.outcome ? branches.then(test.then) : branches.else(test.else)
  const then = branches.then(test.then)
  const otherwise = branches.else(test.else)
  if (then === undefined || otherwise === undefined || test.build === undefined) return undefined
  if (!textsMeet(site.ctx.types, then.type, otherwise.type)) return reject(site.ctx, 'S140', cond.parent)
  return test.build(then, otherwise)
}

// `a === null || b === null ? T : E` as one test per operand, `a === null ? T : b === null ? T : E`, so each operand and branch
// sees what the tests before it found.
function compileNarrowing(site: Site, cond: ts.Expression, branches: Branches): Typed | undefined {
  const copies = copiesOf(site, cond)
  const before = site.copies ?? 1
  if (before * Math.max(copies.then, copies.else) > MAX_COPIES) return reject(site.ctx, 'S138', cond)
  return testOperands(site, cond, {
    then: (branch) => branches.then({ ...branch, copies: before * copies.then }),
    else: (branch) => branches.else({ ...branch, copies: before * copies.else }),
    sides: branches.sides,
  })
}

function testOperands(site: Site, cond: ts.Expression, branches: Branches): Typed | undefined {
  const joined = joinedCondition(cond)
  const { sides } = branches
  if (joined?.kind === 'not') {
    return testOperands(site, joined.operand, { then: branches.else, else: branches.then, sides: { then: sides.else, else: sides.then } })
  }
  if (joined !== undefined) {
    const { left, right } = joined
    const next = (after: Site) => testOperands(after, right, branches)
    // The right operand can still lead to either side.
    const reached = [right, ...sides.then, ...sides.else]
    return joined.kind === 'and'
      ? testOperands(site, left, { ...branches, then: next, sides: { ...sides, then: reached } })
      : testOperands(site, left, { ...branches, else: next, sides: { ...sides, else: reached } })
  }
  const compared = valueComparison(site, cond)
  if (compared !== undefined) return testValue(site, cond, { compared, branches })
  const test = nullTest(site, cond, sides) ?? tagTest(site, cond, sides) ?? plainTest(site, cond)
  return buildTest(site, cond, { test, branches })
}

/** `maybe === other ? T : E` as `maybe === null ? E : maybe === other ? T : E`. TypeScript knows a variable is not null in T. */
function testValue(
  site: Site,
  cond: ts.Expression,
  { compared, branches }: { readonly compared: ValueComparison; readonly branches: Branches },
): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const { maybe, other, outcome } = compared
  const type = ts.isIdentifier(maybe) ? scope.get(maybe.text) : undefined
  if (ts.isIdentifier(maybe) && type?.kind === 'nullable') {
    const whenDifferent = outcome ? branches.else : branches.then
    if (isKnownAbsent(site, maybe.text)) return whenDifferent(site)
    const value: Typed = { kind: 'var', type, name: maybe.text }
    const test: Test = {
      then: learnAbsent(site, maybe.text),
      else: bindPresent(site, maybe.text, type.inner),
      build: (absent, present) => ({ kind: 'ifNull', type: join(ctx.types, absent.type, present.type), value, then: absent, else: present }),
    }
    return buildTest(site, cond, { test, branches: { ...branches, then: whenDifferent, else: (present) => testOperands(present, cond, branches) } })
  }
  const [then, otherwise] = [branches.then(site), branches.else(site)]
  const read = ctx.compile.expr({ ctx, scope, narrowings }, maybe)
  if (read === undefined) return undefined
  const inner = presentType(read.type)
  // A literal needs the type it is a value of. A field may be a `T | null` here, although a test has found that it holds a value.
  const expected = inner.kind === 'choice' && !ts.isPropertyAccessExpression(other) ? { expected: inner } : {}
  const value = ctx.compile.expr({ ctx, scope, narrowings, ...expected }, other)
  if (value === undefined || then === undefined || otherwise === undefined) return undefined
  if (!areComparable(ctx.types, inner, value.type))
    return isText(ctx.types, inner) ? reject(ctx, 'S140', cond) : reject(ctx, { code: 'S107', detail: incomparable(ctx.types, inner) }, cond)
  if (!textsMeet(ctx.types, then.type, otherwise.type)) return reject(ctx, 'S140', cond.parent)
  const [equal, different] = outcome ? [then, otherwise] : [otherwise, then]
  const name = 'nullable__read'
  const matched = whenEqual(ctx.types, { on: { kind: 'var', type: inner, name }, value }, { then: equal, otherwise: different })
  const body: Typed = { kind: 'ifNull', type: matched.type, value: { kind: 'var', type: read.type, name }, then: different, else: matched }
  return letIn(read.type, { name, value: read, body })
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
