import { ts } from './checker.ts'
import { ARITHMETIC, compileArithmetic, compileNegation } from './constructs/arithmetic.ts'
import { compileCast } from './constructs/brand.ts'
import { compileCall } from './constructs/call.ts'
import { compileElementAccess, compileRawLength } from './constructs/collections.ts'
import { COMPARISON_TOKENS, compileComparison } from './constructs/comparison.ts'
import { compileConditional } from './constructs/conditional.ts'
import { compileDivision } from './constructs/division.ts'
import { compileField } from './constructs/field.ts'
import { compileBoolean, compileLiteral, compileNull, isBooleanLiteral, isNullLiteral } from './constructs/literal.ts'
import { compileLogical, compileNot } from './constructs/logical.ts'
import { compileName } from './constructs/name.ts'
import { compileCoalesce } from './constructs/nullable.ts'
import { compileEntryField } from './constructs/ordered-map.ts'
import { compileRecord } from './constructs/record.ts'
import { compileResultField } from './constructs/result.ts'
import { compileVariantField } from './constructs/union.ts'
import { receiverOf, reject, type Site } from './context.ts'
import type { DiagnosticCode } from './diagnostics.ts'
import type { Typed } from './typed.ts'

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
  [ts.SyntaxKind.Identifier, handler(ts.isIdentifier, compileName)],
  [ts.SyntaxKind.BinaryExpression, handler(ts.isBinaryExpression, compileBinary)],
  [ts.SyntaxKind.PrefixUnaryExpression, handler(ts.isPrefixUnaryExpression, compilePrefix)],
  [ts.SyntaxKind.ConditionalExpression, handler(ts.isConditionalExpression, compileConditional)],
  [ts.SyntaxKind.ObjectLiteralExpression, handler(ts.isObjectLiteralExpression, compileRecord)],
  [ts.SyntaxKind.PropertyAccessExpression, handler(ts.isPropertyAccessExpression, compileMember)],
  [ts.SyntaxKind.CallExpression, handler(ts.isCallExpression, compileCall)],
  [ts.SyntaxKind.AsExpression, handler(ts.isAsExpression, compileCast)],
  [ts.SyntaxKind.ElementAccessExpression, handler(ts.isElementAccessExpression, compileElementAccess)],
])

const EXPRESSION_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.NumericLiteral, 'S101'],
  [ts.SyntaxKind.StringLiteral, 'S115'],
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

export function compileExpr(site: Site, node: ts.Expression): Typed | undefined {
  if (ts.isParenthesizedExpression(node)) return compileExpr(site, node.expression)
  const handle = EXPRESSIONS.get(node.kind)
  if (handle === undefined) return reject(site.ctx, EXPRESSION_CODES.get(node.kind) ?? 'S112', node)
  const typed = handle(site, node)
  // TypeScript takes any value as a condition; the subset takes only booleans, because truthiness differs in Lean.
  if (typed !== undefined && site.expected?.kind === 'bool' && typed.type.kind !== 'bool') return reject(site.ctx, 'S106', node)
  // TypeScript takes any array of entries as an OrderedMap; only the map functions keep its keys sorted and unique.
  if (typed !== undefined && site.expected?.kind === 'orderedMap' && typed.type.kind === 'array') return reject(site.ctx, 'S112', node)
  return typed
}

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
