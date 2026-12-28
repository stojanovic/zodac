import type { AstType, AstTypeDecl } from '../ast.ts'
import { ts } from '../checker.ts'
import { type Context, learn, type Narrowing, narrowingOf, type Receiver, receiverOf, reject, type Site, type Tag } from '../context.ts'
import type { Detail } from '../diagnostics.ts'
import { instantiate, isId, join, letIn, presentType, sameType, textsMeet, type Typed, type Types } from '../typed.ts'
import type { Test } from './conditional.ts'
import { incomparable } from './incomparable.ts'
import { strictEquality, stripParens, tagLiteral } from './literal.ts'
import type { Sides } from './null-checks.ts'
import { compareNullable, decided } from './nullable.ts'
import { needsVariantsLeft } from './variants-left.ts'

type UnionDecl = Extract<AstTypeDecl, { readonly kind: 'union' }>

type ChoiceDecl = Extract<AstTypeDecl, { readonly kind: 'choice' }>

type UnionType = Extract<AstType, { readonly kind: 'union' }>

// What a match tests: the tag of a union variable, or a variable that holds fixed text.
type Subject = { readonly on: string; readonly decl: UnionDecl | ChoiceDecl }

type CaseBody = { readonly site: Site; readonly statements: readonly ts.Statement[]; readonly owner: ts.Node }

type Arm = { readonly tag: Tag; readonly body: Typed }

function tagsOf(decl: UnionDecl | ChoiceDecl): readonly (Tag | undefined)[] {
  if (decl.kind === 'choice') return decl.values
  return decl.variants.map((variant) => {
    const type = variant.fields.find((field) => field.name === decl.tag)?.type
    return type?.kind === 'literal' ? type.value : undefined
  })
}

/** The site of `nodes`, which run when the subject has this tag or fixed value. */
function narrow(site: Site, subject: Subject, { tag, nodes }: { readonly tag: Tag; readonly nodes: readonly ts.Node[] }): Site {
  if (subject.decl.kind === 'union') return learn(site, subject.on, { variant: tag })
  // A fixed value has no fields that knowing it would give access to, so only a switch needs it.
  return needsVariantsLeft(site, subject.on, nodes) ? learn(site, subject.on, { left: [tag] }) : site
}

/** The tags or fixed values a variable can still have, after what the tests around it found. */
function tagsLeft(decl: UnionDecl | ChoiceDecl, narrowing: Narrowing | undefined): readonly (Tag | undefined)[] {
  if (narrowing === undefined || 'ok' in narrowing) return tagsOf(decl)
  return 'variant' in narrowing ? [narrowing.variant] : narrowing.left
}

const leftOf = (site: Site, { on, decl }: Subject): readonly (Tag | undefined)[] => tagsLeft(decl, narrowingOf(site, on))

/**
 * Whether the subject has this tag, where the tests around the site leave no doubt. TypeScript does not say so where a branch is
 * compiled once per path to it.
 */
function isKnownTag(site: Site, subject: Subject, tag: Tag): boolean | undefined {
  const left = leftOf(site, subject)
  if (!left.includes(tag)) return false
  return left.length === 1 ? true : undefined
}

/** The site of `nodes`, which run when the subject has none of `tags`. */
function ruleOut(site: Site, subject: Subject, { tags, nodes }: { readonly tags: readonly Tag[]; readonly nodes: readonly ts.Node[] }): Site {
  if (!needsVariantsLeft(site, subject.on, nodes)) return site
  const left = leftOf(site, subject).flatMap((tag) => (tag === undefined || tags.includes(tag) ? [] : [tag]))
  return learn(site, subject.on, { left })
}

// x.tag on a variable of a union type whose variant is not known yet. A union whose declaration failed is `null`: already reported.
function subjectOf(site: Site, node: ts.Expression): Subject | null | undefined {
  const access = stripParens(node)
  if (!ts.isPropertyAccessExpression(access)) return undefined
  const receiver = receiverOf(site, access)
  if (receiver === undefined || (receiver.type.kind !== 'union' && receiver.type.kind !== 'record')) return undefined
  const decl = site.ctx.types.get(receiver.type.name)
  // A type whose declaration failed is taken for a record, whatever it was written as.
  if (decl === undefined) return null
  if (receiver.type.kind !== 'union' || (receiver.narrowing !== undefined && !('left' in receiver.narrowing))) return undefined
  if (decl.kind !== 'union' || access.name.text !== decl.tag) return undefined
  return { on: receiver.name, decl }
}

// A variable that holds fixed text. One whose type's declaration failed is `null`: already reported.
function choiceOf(site: Site, node: ts.Expression): Subject | null | undefined {
  const variable = stripParens(node)
  const type = ts.isIdentifier(variable) ? site.scope.get(variable.text) : undefined
  if (!ts.isIdentifier(variable) || type === undefined || !('name' in type) || !site.ctx.types.has(type.name)) return undefined
  const decl = site.ctx.types.get(type.name)
  if (decl === undefined) return null
  return decl.kind === 'choice' ? { on: variable.text, decl } : undefined
}

function match(types: Types, subject: Subject, { arms, otherwise }: { readonly arms: readonly Arm[]; readonly otherwise: Typed | null }): Typed | undefined {
  const [first, ...others] = [...arms.map((arm) => arm.body), ...(otherwise === null ? [] : [otherwise])]
  if (first === undefined) return undefined
  const type = others.reduce<AstType>((joined, body) => join(types, joined, body.type), first.type)
  return { kind: 'match', type, on: subject.on, union: subject.decl.name, arms, default: otherwise }
}

type TagComparison = { readonly access: ts.Expression; readonly literal: ts.Expression; readonly tag: Tag; readonly equal: boolean }

// `… === 'v'` or `… !== 'v'`, either way round.
function tagComparison(cond: ts.Expression): TagComparison | undefined {
  const test = strictEquality(cond)
  if (test === undefined) return undefined
  const { left, right, equal } = test
  const rightTag = tagLiteral(right)
  if (rightTag !== undefined) return { access: left, literal: right, tag: rightTag, equal }
  const leftTag = tagLiteral(left)
  return leftTag === undefined ? undefined : { access: right, literal: left, tag: leftTag, equal }
}

/** The union variable whose variant is known when the condition is `outcome`. It may still be a `T | null` an earlier operand checks. */
export function variantKnownWhen(site: Site, cond: ts.Expression, outcome: boolean): string | undefined {
  const compared = tagComparison(cond)
  const access = compared === undefined ? undefined : stripParens(compared.access)
  if (compared?.equal !== outcome || access === undefined || !ts.isPropertyAccessExpression(access) || !ts.isIdentifier(access.expression)) return undefined
  const type = site.scope.get(access.expression.text)
  const union = type && presentType(type)
  const decl = union?.kind === 'union' ? site.ctx.types.get(union.name) : undefined
  return decl?.kind === 'union' && decl.tag === access.name.text ? access.expression.text : undefined
}

/** The variable of fixed text that a condition compares with one of its values. It may still be a `T | null`. */
export function textCompared(site: Site, cond: ts.Expression): string | undefined {
  const compared = tagComparison(cond)
  const variable = compared === undefined ? undefined : stripParens(compared.access)
  const type = variable !== undefined && ts.isIdentifier(variable) ? site.scope.get(variable.text) : undefined
  const text = type && presentType(type)
  return text?.kind === 'choice' && variable !== undefined && ts.isIdentifier(variable) ? variable.text : undefined
}

/**
 * A match with one arm, the other branch as its default. The arm knows the variant of a variable, and the other branch which
 * variants are left. The match covers the whole union, also where an earlier test ruled some out.
 */
export function tagTest(site: Site, cond: ts.Expression, sides: Sides): Test | undefined {
  const compared = tagComparison(cond)
  if (compared === undefined) return undefined
  const { access, literal, tag, equal } = compared
  const subject = subjectOf(site, access)
  if (subject === undefined) return readTagTest(site, compared) ?? textTest(site, compared, sides)
  const failed: Test = { then: site, else: site, build: undefined }
  if (subject === null || !isTested(site, subject.decl, { tag, literal })) return failed
  const known = isKnownTag(site, subject, tag)
  if (known !== undefined) return decided(site, known === equal)
  const arm = narrow(site, subject, { tag, nodes: equal ? sides.then : sides.else })
  const build = (body: Typed, otherwise: Typed) => match(site.ctx.types, subject, { arms: [{ tag, body }], otherwise })
  const others = ruleOut(site, subject, { tags: [tag], nodes: equal ? sides.else : sides.then })
  if (equal) return { then: arm, else: others, build }
  return { then: others, else: arm, build: (then, otherwise) => build(otherwise, then) }
}

/** A match on a value that is bound as `name` first, unless it is a variable. */
function readMatch(
  types: Types,
  value: Typed,
  { name, decl, tag, equal }: Pick<TagComparison, 'tag' | 'equal'> & Pick<Subject, 'decl'> & { readonly name: string },
) {
  const on = value.kind === 'var' ? value.name : name
  return (then: Typed, otherwise: Typed): Typed | undefined => {
    const matched = match(types, { on, decl }, { arms: [{ tag, body: equal ? then : otherwise }], otherwise: equal ? otherwise : then })
    return matched === undefined || value.kind === 'var' ? matched : letIn(value.type, { name, value, body: matched })
  }
}

const isAnswer = (node: Typed, value: boolean): boolean => node.kind === 'bool' && node.value === value

/** A value compared with a string that is no union's tag: a match on fixed text, bound first unless it is a variable. */
function textTest(site: Site, { access, literal, tag, equal }: TagComparison, sides: Sides): Test | undefined {
  if (typeof tag !== 'string') return undefined
  const { ctx, scope, narrowings } = site
  const failed: Test = { then: site, else: site, build: undefined }
  const value = ctx.compile.expr({ ctx, scope, narrowings }, access)
  if (value === undefined) return failed
  const type = presentType(value.type)
  const decl = type.kind === 'choice' ? ctx.types.get(type.name) : undefined
  if (decl?.kind !== 'choice') {
    if (isId(ctx.types, type)) reject(ctx, 'S140', literal.parent)
    else reject(ctx, { code: 'S107', detail: incomparable(ctx.types, type) }, literal.parent)
    return failed
  }
  if (!isTested(site, decl, { tag, literal })) return failed
  if (value.type.kind === 'nullable') {
    const cond = compareNullable(ctx.types, { op: equal ? 'eq' : 'ne', left: value, right: { kind: 'str', type, value: tag } })
    if (cond === undefined) return failed
    return {
      then: site,
      else: site,
      build: (then, otherwise) =>
        isAnswer(then, true) && isAnswer(otherwise, false)
          ? cond
          : { kind: 'if', type: join(ctx.types, then.type, otherwise.type), cond, then, else: otherwise },
    }
  }
  const on = value.kind === 'var' ? value.name : 'choice__read'
  const known = value.kind === 'var' ? isKnownTag(site, { on, decl }, tag) : undefined
  if (known !== undefined) return decided(site, known === equal)
  const build = readMatch(ctx.types, value, { name: on, decl, tag, equal })
  const own = narrow(site, { on, decl }, { tag, nodes: equal ? sides.then : sides.else })
  const others = ruleOut(site, { on, decl }, { tags: [tag], nodes: equal ? sides.else : sides.then })
  return equal ? { then: own, else: others, build } : { then: others, else: own, build }
}

function isTested(site: Site, decl: UnionDecl | ChoiceDecl, { tag, literal }: Pick<TagComparison, 'tag' | 'literal'>): boolean {
  if (!tagsOf(decl).includes(tag)) reject(site.ctx, 'S126', literal)
  // With one variant the default would cover none, and Lean rejects a redundant alternative.
  else if (tagsOf(decl).length < 2) reject(site.ctx, 'S112', literal.parent)
  else return true
  return false
}

// The tag of a value read through fields, `rule.scope.kind`, which is bound first since a match is on a variable; or of a
// variable whose variant is known, where the comparison is decided. Neither narrows anything.
function readTagTest(site: Site, { access, literal, tag, equal }: TagComparison): Test | undefined {
  const read = stripParens(access)
  if (!ts.isPropertyAccessExpression(read) || read.questionDotToken !== undefined) return undefined
  const type = fieldType(site, read.expression)
  const decl = type?.kind === 'union' ? site.ctx.types.get(type.name) : undefined
  if (decl?.kind !== 'union' || decl.tag !== read.name.text) return undefined
  const unnarrowed = (build: Test['build']): Test => ({ then: site, else: site, build })
  const narrowing = receiverOf(site, read)?.narrowing
  if (narrowing !== undefined && 'variant' in narrowing) return decided(site, (narrowing.variant === tag) === equal)
  const { ctx, scope, narrowings } = site
  const value = isTested(site, decl, { tag, literal }) ? ctx.compile.expr({ ctx, scope, narrowings }, read.expression) : undefined
  return unnarrowed(value && readMatch(ctx.types, value, { name: 'union__read', decl, tag, equal }))
}

/** The type of a variable or of a chain of fields on one, without compiling it, so nothing is reported. */
function fieldType(site: Site, node: ts.Expression): AstType | undefined {
  const value = stripParens(node)
  if (ts.isIdentifier(value)) return site.scope.get(value.text)
  if (!ts.isPropertyAccessExpression(value) || value.questionDotToken !== undefined) return undefined
  const type = fieldType(site, value.expression)
  if (type?.kind !== 'record' && type?.kind !== 'union') return undefined
  const decl = site.ctx.types.get(type.name)
  if (decl?.kind !== 'record' && decl?.kind !== 'union') return undefined
  const fields = decl.kind === 'record' ? decl.fields : decl.variants.flatMap((variant) => variant.fields)
  const field = fields.find((declared) => declared.name === value.name.text)
  return field && instantiate(field.type, decl.typeParams, type.args)
}

// A field read on a union variable: in an arm the narrowed variant's field; elsewhere only a field every variant left has with one type.
export function compileVariantField({ ctx }: Site, node: ts.PropertyAccessExpression, receiver: Receiver<UnionType>): Typed | undefined {
  if (ctx.types.get(receiver.type.name)?.kind !== 'union') return undefined
  const name = node.name.text
  const type = variantFieldType(ctx, receiver, name)
  if (type === undefined) return reject(ctx, { code: 'S112', detail: unreadField(ctx, { on: node.expression, name, at: node }, receiver) }, node)
  return { kind: 'field', type, record: { kind: 'var', type: receiver.type, name: receiver.name }, name }
}

/** A field read at `at`. `on` is what it is read from, and missing for a parameter that is taken apart, which has no name. */
type UnionRead = { readonly on: ts.Expression | undefined; readonly name: string; readonly at: ts.Node }

/** Why a field of a union cannot be read: the check that is missing, or that its type is not the same in every variant. */
export function unreadField(ctx: Context, read: UnionRead, { type, narrowing }: Receiver<UnionType>): Detail | undefined {
  const decl = ctx.types.get(type.name)
  const { name, at } = read
  if (decl?.kind !== 'union') return undefined
  if (read.on === undefined) {
    return {
      reason: `\`${name}\` is not a field that every variant of \`${decl.name}\` has with the same type.`,
      rewrite: `Give the parameter one name, and test its \`${decl.tag}\` before you read \`${name}\`.`,
    }
  }
  const on = read.on.getText(ctx.checked.sourceFile)
  if (name === decl.tag) {
    const [first] = tagsOf(decl)
    return {
      reason: `\`${name}\` is the tag of \`${decl.name}\`, and only a comparison or a switch reads it.`,
      rewrite: `Compare it where the answer is needed: ${on}.${name} === ${typeof first === 'string' ? `'${first}'` : String(first)}.`,
    }
  }
  const tags = tagsOf(decl).filter((_, i) => decl.variants[i]?.fields.some((field) => field.name === name) === true)
  if (tags.length === 0) return undefined
  const isVariable = ts.isIdentifier(read.on)
  if (tagsLeft(decl, narrowing).every((tag) => tags.includes(tag))) {
    return {
      reason: `\`${name}\` has another type in another variant of \`${decl.name}\`.`,
      rewrite: isVariable
        ? `Read it in a switch on \`${on}.${decl.tag}\`, where each case knows the variant.`
        : `Put \`${on}\` in a const and read it in a switch on the \`${decl.tag}\` of that const, where each case knows the variant.`,
    }
  }
  const isInValue = ts.findAncestor(at, (parent) => ts.isArrowFunction(parent) || ts.isFunctionExpression(parent)) !== undefined
  const inVariable = isInValue
    ? `A function value keeps nothing a test outside it found: test \`${on}.${decl.tag}\` inside it, or put \`${on}.${name}\` in a const after the test and read that.`
    : `Test \`${on}.${decl.tag}\` itself where the field is read: a test kept in a const does not count.`
  const known = tags.map((tag) => (typeof tag === 'string' ? `${/^[aeiou]/i.test(tag) ? 'an' : 'a'} ${tag}` : `${decl.tag} ${tag}`)).join(' or ')
  return {
    reason: `\`${on}\` is not known to be ${known} here, and \`${name}\` is a field of ${tags.length === 1 ? 'that variant' : 'those variants'} only.`,
    rewrite: isVariable ? inVariable : `Put \`${on}\` in a const and test the \`${decl.tag}\` of that const: a test narrows only a variable.`,
  }
}

/** The type a field has in every variant a union variable can hold here, seen through the variable's type arguments. */
export function variantFieldType(ctx: Context, receiver: Receiver<UnionType>, name: string): AstType | undefined {
  const decl = ctx.types.get(receiver.type.name)
  if (decl?.kind !== 'union' || name === decl.tag) return undefined
  const tags = tagsOf(decl)
  const left = tagsLeft(decl, receiver.narrowing)
  const variants = decl.variants.filter((_, i) => left.includes(tags[i]))
  const types = variants.map((candidate) => {
    const field = candidate.fields.find((declared) => declared.name === name)
    return field === undefined ? undefined : instantiate(field.type, decl.typeParams, receiver.type.args)
  })
  const [first] = types
  return first !== undefined && types.every((type) => type !== undefined && sameType(type, first)) ? first : undefined
}

function caseStatements(clause: ts.CaseOrDefaultClause): readonly ts.Statement[] {
  const [only, ...others] = clause.statements
  return only !== undefined && others.length === 0 && ts.isBlock(only) ? only.statements : clause.statements
}

/** The variant or fixed value the tests around the site leave, where `node` reads the tag of a variable or is one that holds fixed text. */
function knownTag(site: Site, node: ts.Expression): Tag | undefined {
  const access = stripParens(node)
  const receiver = ts.isPropertyAccessExpression(access) ? receiverOf(site, access) : undefined
  const decl = receiver?.type.kind === 'union' ? site.ctx.types.get(receiver.type.name) : undefined
  const isTag = ts.isPropertyAccessExpression(access) && decl?.kind === 'union' && decl.tag === access.name.text
  if (isTag && receiver?.narrowing !== undefined && 'variant' in receiver.narrowing) return receiver.narrowing.variant
  const subject = subjectOf(site, node) ?? choiceOf(site, node)
  // A union of one variant that no test has narrowed is matched like any other.
  const left = subject && narrowingOf(site, subject.on) !== undefined ? leftOf(site, subject) : []
  return left.length === 1 ? left[0] : undefined
}

export function compileSwitch(site: Site, node: ts.SwitchStatement, compileCase: (body: CaseBody) => Typed | undefined): Typed | undefined {
  const { ctx } = site
  const known = knownTag(site, node.expression)
  if (known !== undefined) {
    const { clauses } = node.caseBlock
    const taken = clauses.find((clause) => ts.isCaseClause(clause) && tagLiteral(clause.expression) === known) ?? clauses.find(ts.isDefaultClause)
    if (taken === undefined) return reject(ctx, 'S121', node)
    const statements = caseStatements(taken)
    const last = statements.at(-1)
    return last !== undefined && ts.isReturnStatement(last) ? compileCase({ site, statements, owner: taken }) : reject(ctx, 'S125', taken)
  }
  const tagged = subjectOf(site, node.expression)
  const subject = tagged === undefined ? choiceOf(site, node.expression) : tagged
  if (subject === null) return undefined
  if (subject === undefined) return reject(ctx, holdsId(site, node.expression) ? 'S140' : 'S112', node.expression)
  const tags = tagsOf(subject.decl)
  const listed = node.caseBlock.clauses.flatMap((clause) => (ts.isCaseClause(clause) ? [caseTag(clause, tags)] : [])).filter((tag) => tag !== undefined)
  const seen = new Set<Tag>()
  const arms: Arm[] = []
  const defaults: Typed[] = []
  let failed = false
  for (const clause of node.caseBlock.clauses) {
    const statements = caseStatements(clause)
    const last = statements.at(-1)
    const tag = ts.isCaseClause(clause) ? caseTag(clause, tags) : undefined
    const named = ts.isDefaultClause(clause) || (tag !== undefined && !seen.has(tag))
    if (tag !== undefined) seen.add(tag)
    const returns = last !== undefined && ts.isReturnStatement(last)
    if (!named) reject(ctx, 'S126', clause)
    else if (!returns) reject(ctx, 'S125', clause)
    const own = tag === undefined ? ruleOut(site, subject, { tags: listed, nodes: statements }) : narrow(site, subject, { tag, nodes: statements })
    const body = named && returns ? compileCase({ site: own, statements, owner: clause }) : undefined
    if (body === undefined) failed = true
    else if (tag === undefined) defaults.push(body)
    else arms.push({ tag, body })
  }
  const missing = tags.filter((tag) => tag === undefined || !seen.has(tag))
  const defaultClause = node.caseBlock.clauses.find(ts.isDefaultClause)
  const left = leftOf(site, subject)
  const uncovered = defaultClause === undefined && missing.some((tag) => left.includes(tag))
  if (uncovered) reject(ctx, 'S121', node)
  // A default that covers no variant would be a redundant alternative in Lean.
  const redundant = defaultClause !== undefined && missing.length === 0
  if (redundant) reject(ctx, 'S112', defaultClause)
  const [otherwise] = defaults
  const types = [...arms.map((arm) => arm.body.type), ...defaults.map((body) => body.type)]
  if (types.some((type, i) => types.slice(0, i).some((earlier) => !textsMeet(ctx.types, earlier, type)))) return reject(ctx, 'S140', node)
  if (failed || uncovered || redundant) return undefined
  if (defaultClause !== undefined || missing.length === 0) return match(ctx.types, subject, { arms, otherwise: otherwise ?? null })
  // The tests around it rule the missing variants out, so any body can stand for them: a match in the AST covers the whole union.
  const last = arms.at(-1)?.body
  return arms.length === 1 ? last : match(ctx.types, subject, { arms: arms.slice(0, -1), otherwise: last ?? null })
}

function holdsId(site: Site, node: ts.Expression): boolean {
  const type = fieldType(site, node)
  return type !== undefined && isId(site.ctx.types, type)
}

function caseTag(clause: ts.CaseClause, tags: readonly (Tag | undefined)[]): Tag | undefined {
  const tag = tagLiteral(clause.expression)
  return tag !== undefined && tags.includes(tag) ? tag : undefined
}
