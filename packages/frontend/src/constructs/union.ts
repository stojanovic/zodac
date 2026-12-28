import type { AstType, AstTypeDecl } from '../ast.ts'
import { ts } from '../checker.ts'
import { type Receiver, receiverOf, reject, type Site } from '../context.ts'
import { instantiate, join, letIn, sameType, type Typed } from '../typed.ts'
import type { Test } from './conditional.ts'
import { stripParens, tagLiteral } from './literal.ts'

type UnionDecl = Extract<AstTypeDecl, { readonly kind: 'union' }>

type UnionType = Extract<AstType, { readonly kind: 'union' }>

type Subject = { readonly on: string; readonly decl: UnionDecl }

type CaseBody = { readonly site: Site; readonly statements: readonly ts.Statement[]; readonly owner: ts.Node }

type Arm = { readonly tag: string | boolean; readonly body: Typed }

function tagsOf(decl: UnionDecl): readonly (string | boolean | undefined)[] {
  return decl.variants.map((variant) => {
    const type = variant.fields.find((field) => field.name === decl.tag)?.type
    return type?.kind === 'literal' ? type.value : undefined
  })
}

function narrow(site: Site, subject: Subject, variant: string | boolean): Site {
  return { ...site, narrowings: new Map(site.narrowings).set(subject.on, { variant }) }
}

// x.tag on a variable of a union type no test has narrowed yet. A union whose declaration failed is `null`: already reported.
function subjectOf(site: Site, node: ts.Expression): Subject | null | undefined {
  const access = stripParens(node)
  if (!ts.isPropertyAccessExpression(access)) return undefined
  const receiver = receiverOf(site, access)
  if (receiver === undefined || (receiver.type.kind !== 'union' && receiver.type.kind !== 'record')) return undefined
  const decl = site.ctx.types.get(receiver.type.name)
  // A type whose declaration failed is taken for a record, whatever it was written as.
  if (decl === undefined) return null
  if (receiver.type.kind !== 'union' || receiver.narrowing !== undefined) return undefined
  if (decl.kind !== 'union' || access.name.text !== decl.tag) return undefined
  return { on: receiver.name, decl }
}

function match(subject: Subject, arms: readonly Arm[], otherwise: Typed | null): Typed | undefined {
  const [first, ...others] = [...arms.map((arm) => arm.body), ...(otherwise === null ? [] : [otherwise])]
  if (first === undefined) return undefined
  const type = others.reduce<AstType>((joined, body) => join(joined, body.type), first.type)
  return { kind: 'match', type, on: subject.on, union: subject.decl.name, arms, default: otherwise }
}

type TagComparison = { readonly access: ts.Expression; readonly literal: ts.Expression; readonly tag: string | boolean; readonly equal: boolean }

// `… === 'v'` or `… !== 'v'`, either way round.
function tagComparison(cond: ts.Expression): TagComparison | undefined {
  const test = stripParens(cond)
  if (!ts.isBinaryExpression(test)) return undefined
  const equal = test.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
  if (!equal && test.operatorToken.kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken) return undefined
  const rightTag = tagLiteral(test.right)
  if (rightTag !== undefined) return { access: test.left, literal: test.right, tag: rightTag, equal }
  const leftTag = tagLiteral(test.left)
  return leftTag === undefined ? undefined : { access: test.right, literal: test.left, tag: leftTag, equal }
}

/** The union variable whose variant is known when the condition is `outcome`. It may still be a `T | null` an earlier operand checks. */
export function variantKnownWhen(site: Site, cond: ts.Expression, outcome: boolean): string | undefined {
  const compared = tagComparison(cond)
  const access = compared === undefined ? undefined : stripParens(compared.access)
  if (compared?.equal !== outcome || access === undefined || !ts.isPropertyAccessExpression(access) || !ts.isIdentifier(access.expression)) return undefined
  const type = site.scope.get(access.expression.text)
  const union = type?.kind === 'nullable' ? type.inner : type
  const decl = union?.kind === 'union' ? site.ctx.types.get(union.name) : undefined
  return decl?.kind === 'union' && decl.tag === access.name.text ? access.expression.text : undefined
}

// A match with one arm, the other branch as its default. On a variable no test has narrowed yet, the arm narrows it.
export function tagTest(site: Site, cond: ts.Expression): Test | undefined {
  const compared = tagComparison(cond)
  if (compared === undefined) return undefined
  const { access, literal, tag, equal } = compared
  const subject = subjectOf(site, access)
  if (subject === undefined) return readTagTest(site, compared)
  const failed: Test = { then: site, else: site, build: undefined }
  if (subject === null || !isTested(site, subject.decl, { tag, literal })) return failed
  const arm = narrow(site, subject, tag)
  const build = (body: Typed, otherwise: Typed) => match(subject, [{ tag, body }], otherwise)
  if (equal) return { then: arm, else: site, build }
  return { then: site, else: arm, build: (then, otherwise) => build(otherwise, then) }
}

function isTested(site: Site, decl: UnionDecl, { tag, literal }: Pick<TagComparison, 'tag' | 'literal'>): boolean {
  if (!tagsOf(decl).includes(tag)) reject(site.ctx, 'S126', literal)
  // With one variant the default would cover none, and Lean rejects a redundant alternative.
  else if (decl.variants.length < 2) reject(site.ctx, 'S112', literal.parent)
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
  if (narrowing !== undefined && 'variant' in narrowing) {
    return unnarrowed((then, otherwise) => ((narrowing.variant === tag) === equal ? then : otherwise))
  }
  const { ctx, scope, narrowings } = site
  const value = isTested(site, decl, { tag, literal }) ? ctx.compile.expr({ ctx, scope, narrowings }, read.expression) : undefined
  if (value === undefined) return unnarrowed(undefined)
  return unnarrowed((then, otherwise) => {
    const on = value.kind === 'var' ? value.name : 'union__read'
    const matched = match({ on, decl }, [{ tag, body: equal ? then : otherwise }], equal ? otherwise : then)
    return matched === undefined || value.kind === 'var' ? matched : letIn(value.type, { name: on, value, body: matched })
  })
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

// A field read on a union variable: in an arm the narrowed variant's field; elsewhere only a field every variant has with one type.
// A generic union's field types are seen through the variable's type arguments.
export function compileVariantField({ ctx }: Site, node: ts.PropertyAccessExpression, receiver: Receiver<UnionType>): Typed | undefined {
  const decl = ctx.types.get(receiver.type.name)
  if (decl?.kind !== 'union') return undefined
  const record: Typed = { kind: 'var', type: receiver.type, name: receiver.name }
  const name = node.name.text
  const variant = receiver.narrowing !== undefined && 'variant' in receiver.narrowing ? receiver.narrowing.variant : undefined
  const tags = tagsOf(decl)
  const variants = decl.variants.filter((_, i) => variant === undefined || tags[i] === variant)
  const types = variants.map((candidate) => {
    const field = candidate.fields.find((declared) => declared.name === name)
    return field === undefined ? undefined : instantiate(field.type, decl.typeParams, receiver.type.args)
  })
  const [first] = types
  if (name === decl.tag || first === undefined || !types.every((type) => type !== undefined && sameType(type, first))) {
    return reject(ctx, 'S112', node)
  }
  return { kind: 'field', type: first, record, name }
}

function caseStatements(clause: ts.CaseOrDefaultClause): readonly ts.Statement[] {
  const [only, ...others] = clause.statements
  return only !== undefined && others.length === 0 && ts.isBlock(only) ? only.statements : clause.statements
}

export function compileSwitch(site: Site, node: ts.SwitchStatement, compileCase: (body: CaseBody) => Typed | undefined): Typed | undefined {
  const { ctx } = site
  const subject = subjectOf(site, node.expression)
  if (subject === null) return undefined
  if (subject === undefined) return reject(ctx, 'S112', node.expression)
  const tags = tagsOf(subject.decl)
  const seen = new Set<string | boolean>()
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
    const body = named && returns ? compileCase({ site: tag === undefined ? site : narrow(site, subject, tag), statements, owner: clause }) : undefined
    if (body === undefined) failed = true
    else if (tag === undefined) defaults.push(body)
    else arms.push({ tag, body })
  }
  const missing = tags.filter((tag) => tag === undefined || !seen.has(tag))
  const defaultClause = node.caseBlock.clauses.find(ts.isDefaultClause)
  const uncovered = defaultClause === undefined && missing.length > 0
  if (uncovered) reject(ctx, 'S121', node)
  // A default that covers no variant would be a redundant alternative in Lean.
  const redundant = defaultClause !== undefined && missing.length === 0
  if (redundant) reject(ctx, 'S112', defaultClause)
  const [otherwise] = defaults
  return failed || uncovered || redundant ? undefined : match(subject, arms, otherwise ?? null)
}

function caseTag(clause: ts.CaseClause, tags: readonly (string | boolean | undefined)[]): string | boolean | undefined {
  const tag = tagLiteral(clause.expression)
  return tag !== undefined && tags.includes(tag) ? tag : undefined
}
