import { ts } from './checker.ts'
import { ARITHMETIC, compileArithmetic, compileNegation } from './constructs/arithmetic.ts'
import { compileCast } from './constructs/brand.ts'
import { compileCall } from './constructs/call.ts'
import { compileArrayLiteral, compileElementAccess, compileRawLength } from './constructs/collections.ts'
import { COMPARISON_TOKENS, compileComparison } from './constructs/comparison.ts'
import { compileConditional } from './constructs/conditional.ts'
import { compileDivision } from './constructs/division.ts'
import { compileField } from './constructs/field.ts'
import { compileBoolean, compileLiteral, compileNull, compileText, isBooleanLiteral, isNullLiteral } from './constructs/literal.ts'
import { compileLogical, compileNot } from './constructs/logical.ts'
import { compileLambda, compileName } from './constructs/name.ts'
import { compileCoalesce } from './constructs/nullable.ts'
import { compileEntryField } from './constructs/ordered-map.ts'
import { compileRecord } from './constructs/record.ts'
import { compileResultField } from './constructs/result.ts'
import { compileVariantField } from './constructs/union.ts'
import { type Frame, receiverOf, reject, type Site } from './context.ts'
import { type Detail, type DiagnosticCode, FUNCTION_PLACE } from './diagnostics.ts'
import { holdsFunction, textFits, type Typed } from './typed.ts'

type Handler = (site: Site, node: ts.Expression) => Typed | undefined

function handler<N extends ts.Expression>(is: (node: ts.Node) => node is N, compile: (site: Site, node: N) => Typed | undefined): Handler {
  return (site, node) => (is(node) ? compile(site, node) : reject(site.ctx, 'S112', node))
}

const BINARY: ReadonlyMap<ts.SyntaxKind, (site: Site, node: ts.BinaryExpression) => Typed | undefined> = new Map([
  ...[...ARITHMETIC.keys()].map((kind) => [kind, compileArithmetic] as const),
  ...COMPARISON_TOKENS.map((kind) => [kind, compileComparison] as const),
  [ts.SyntaxKind.SlashToken, compileDivision],
  [ts.SyntaxKind.PercentToken, compileDivision],
  [ts.SyntaxKind.AmpersandAmpersandToken, compileLogical],
  [ts.SyntaxKind.BarBarToken, compileLogical],
  [ts.SyntaxKind.QuestionQuestionToken, compileCoalesce],
])

const EXPRESSIONS: ReadonlyMap<ts.SyntaxKind, Handler> = new Map([
  [ts.SyntaxKind.BigIntLiteral, handler(ts.isBigIntLiteral, compileLiteral)],
  [ts.SyntaxKind.TrueKeyword, handler(isBooleanLiteral, compileBoolean)],
  [ts.SyntaxKind.FalseKeyword, handler(isBooleanLiteral, compileBoolean)],
  [ts.SyntaxKind.NullKeyword, handler(isNullLiteral, compileNull)],
  [ts.SyntaxKind.StringLiteral, handler(ts.isStringLiteral, compileText)],
  [ts.SyntaxKind.Identifier, handler(ts.isIdentifier, compileName)],
  [ts.SyntaxKind.BinaryExpression, handler(ts.isBinaryExpression, compileBinary)],
  [ts.SyntaxKind.PrefixUnaryExpression, handler(ts.isPrefixUnaryExpression, compilePrefix)],
  [ts.SyntaxKind.ConditionalExpression, handler(ts.isConditionalExpression, compileConditional)],
  [ts.SyntaxKind.ObjectLiteralExpression, handler(ts.isObjectLiteralExpression, compileRecord)],
  [ts.SyntaxKind.ArrayLiteralExpression, handler(ts.isArrayLiteralExpression, compileArrayLiteral)],
  [ts.SyntaxKind.PropertyAccessExpression, handler(ts.isPropertyAccessExpression, compileMember)],
  [ts.SyntaxKind.CallExpression, handler(ts.isCallExpression, compileCall)],
  [ts.SyntaxKind.AsExpression, handler(ts.isAsExpression, compileCast)],
  [ts.SyntaxKind.ElementAccessExpression, handler(ts.isElementAccessExpression, compileElementAccess)],
  [ts.SyntaxKind.ArrowFunction, handler(ts.isArrowFunction, compileLambda)],
  [ts.SyntaxKind.FunctionExpression, handler(ts.isFunctionExpression, compileLambda)],
])

const EXPRESSION_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.NumericLiteral, 'S101'],
  [ts.SyntaxKind.NoSubstitutionTemplateLiteral, 'S115'],
  [ts.SyntaxKind.TemplateExpression, 'S115'],
  [ts.SyntaxKind.PostfixUnaryExpression, 'S109'],
])

const ASSIGNMENTS = Array.from({ length: ts.SyntaxKind.LastAssignment - ts.SyntaxKind.FirstAssignment + 1 }, (_, i) => ts.SyntaxKind.FirstAssignment + i)

const BINARY_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map(ASSIGNMENTS.map((kind) => [kind, 'S109'] as const))

const PREFIX_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.PlusPlusToken, 'S109'],
  [ts.SyntaxKind.MinusMinusToken, 'S109'],
])

// A nested expression at the same scope and narrowings joins the enclosing frame; any other opens its own, and the bindings
// hoisted into it become lets around it. A binder or a narrowing always makes a new scope or narrowings map, so a binding never
// leaves the scope its value was compiled in.
export function compileExpr(site: Site, node: ts.Expression): Typed | undefined {
  const { frames } = site.ctx.lifting
  const top = frames.at(-1)
  if (top !== undefined && top.scope === site.scope && top.narrowings === site.narrowings) return compileNode(site, node)
  const frame: Frame = { scope: site.scope, narrowings: site.narrowings, bindings: [] }
  frames.push(frame)
  const typed = compileNode(site, node)
  frames.pop()
  if (typed === undefined) return undefined
  return frame.bindings.reduceRight<Typed>((body, { name, value }) => ({ kind: 'bind', type: body.type, name, bound: value.type, value, body }), typed)
}

function compileNode(site: Site, node: ts.Expression): Typed | undefined {
  if (ts.isParenthesizedExpression(node)) return compileExpr(site, node.expression)
  const handle = EXPRESSIONS.get(node.kind)
  if (handle === undefined) return reject(site.ctx, EXPRESSION_CODES.get(node.kind) ?? 'S112', node)
  const typed = handle(site, node)
  if (typed !== undefined && holdsFunction(typed.type)) return reject(site.ctx, { code: 'S112', detail: FUNCTION_PLACE }, node)
  // TypeScript takes any value as a condition; the subset takes only booleans, because truthiness differs in Lean.
  if (typed !== undefined && site.expected?.kind === 'bool' && typed.type.kind !== 'bool') return reject(site.ctx, 'S106', node)
  // TypeScript takes any array of entries as an OrderedMap; only the map functions keep its keys sorted and unique.
  if (typed !== undefined && site.expected?.kind === 'orderedMap' && typed.type.kind === 'array') return reject(site.ctx, 'S112', node)
  if (typed !== undefined && isNarrowedField(site, node, typed))
    return reject(site.ctx, { code: 'S105', detail: narrowedField(node.getText(site.ctx.checked.sourceFile)) }, node)
  if (typed !== undefined && site.expected !== undefined && !textFits(site.ctx.types, typed.type, site.expected)) return reject(site.ctx, 'S140', node)
  return typed
}

/** A test narrows a variable here, and TypeScript also a field: where a `T` is needed, the field is still a `T | null` in Lean. */
function isNarrowedField({ ctx, expected }: Site, node: ts.Expression, typed: Typed): boolean {
  const isWider = typed.type.kind === 'nullable' && expected !== undefined && expected.kind !== 'nullable'
  return isWider && ts.isPropertyAccessExpression(node) && !ctx.checked.canBeNull(node)
}

const narrowedField = (read: string): Detail => ({
  reason: `A test tells only a variable from null, so \`${read}\` can still be null here.`,
  rewrite: `Put \`${read}\` in a const, test that and read it: const value = ${read}.`,
})

function compileBinary(site: Site, node: ts.BinaryExpression): Typed | undefined {
  const kind = node.operatorToken.kind
  const compile = BINARY.get(kind)
  if (compile !== undefined) return compile(site, node)
  reject(site.ctx, BINARY_CODES.get(kind) ?? 'S112', node)
  const operands = { ctx: site.ctx, scope: site.scope, narrowings: site.narrowings }
  compileExpr(operands, node.left)
  compileExpr(operands, node.right)
  return undefined
}

function compilePrefix(site: Site, node: ts.PrefixUnaryExpression): Typed | undefined {
  if (node.operator === ts.SyntaxKind.MinusToken) return compileNegation(site, node)
  if (node.operator === ts.SyntaxKind.ExclamationToken) return compileNot(site, node)
  return reject(site.ctx, PREFIX_CODES.get(node.operator) ?? 'S112', node)
}

// A union or result variable's fields depend on what a test narrowed it to; every other read is a plain record field.
function compileMember(site: Site, node: ts.PropertyAccessExpression): Typed | undefined {
  if (node.name.text === 'length' && node.questionDotToken === undefined) return compileRawLength(site, node)
  const receiver = receiverOf(site, node)
  const type = receiver?.type
  if (receiver !== undefined && type?.kind === 'union') return compileVariantField(site, node, { ...receiver, type })
  if (receiver !== undefined && type?.kind === 'result') return compileResultField(site, node, { ...receiver, type })
  if (type?.kind === 'entry') return compileEntryField(site, node)
  return compileField(site, node)
}
