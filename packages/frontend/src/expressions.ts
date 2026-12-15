import { ts } from './checker.ts'
import { ARITHMETIC, compileArithmetic, compileNegation } from './constructs/arithmetic.ts'
import { compileCall } from './constructs/call.ts'
import { COMPARISON_TOKENS, compileComparison } from './constructs/comparison.ts'
import { compileConditional } from './constructs/conditional.ts'
import { compileField } from './constructs/field.ts'
import { compileLiteral } from './constructs/literal.ts'
import { compileName } from './constructs/name.ts'
import { compileRecord } from './constructs/record.ts'
import { reject, type Site } from './context.ts'
import type { DiagnosticCode } from './diagnostics.ts'
import type { Typed } from './typed.ts'

type Handler = (site: Site, node: ts.Expression) => Typed | undefined

function handler<N extends ts.Expression>(is: (node: ts.Node) => node is N, compile: (site: Site, node: N) => Typed | undefined): Handler {
  return (site, node) => (is(node) ? compile(site, node) : reject(site.ctx, 'S112', node))
}

const BINARY: ReadonlyMap<ts.SyntaxKind, (site: Site, node: ts.BinaryExpression) => Typed | undefined> = new Map([
  ...[...ARITHMETIC.keys()].map((kind) => [kind, compileArithmetic] as const),
  ...COMPARISON_TOKENS.map((kind) => [kind, compileComparison] as const),
])

const EXPRESSIONS: ReadonlyMap<ts.SyntaxKind, Handler> = new Map([
  [ts.SyntaxKind.BigIntLiteral, handler(ts.isBigIntLiteral, compileLiteral)],
  [ts.SyntaxKind.Identifier, handler(ts.isIdentifier, compileName)],
  [ts.SyntaxKind.BinaryExpression, handler(ts.isBinaryExpression, compileBinary)],
  [ts.SyntaxKind.PrefixUnaryExpression, handler(ts.isPrefixUnaryExpression, compilePrefix)],
  [ts.SyntaxKind.ConditionalExpression, handler(ts.isConditionalExpression, compileConditional)],
  [ts.SyntaxKind.ObjectLiteralExpression, handler(ts.isObjectLiteralExpression, compileRecord)],
  [ts.SyntaxKind.PropertyAccessExpression, handler(ts.isPropertyAccessExpression, compileField)],
  [ts.SyntaxKind.CallExpression, handler(ts.isCallExpression, compileCall)],
])

const EXPRESSION_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.NumericLiteral, 'S101'],
  [ts.SyntaxKind.StringLiteral, 'S115'],
  [ts.SyntaxKind.NoSubstitutionTemplateLiteral, 'S115'],
  [ts.SyntaxKind.TemplateExpression, 'S115'],
  [ts.SyntaxKind.TrueKeyword, 'S117'],
  [ts.SyntaxKind.FalseKeyword, 'S117'],
  [ts.SyntaxKind.NullKeyword, 'S105'],
  [ts.SyntaxKind.PostfixUnaryExpression, 'S109'],
])

const ASSIGNMENTS = Array.from({ length: ts.SyntaxKind.LastAssignment - ts.SyntaxKind.FirstAssignment + 1 }, (_, i) => ts.SyntaxKind.FirstAssignment + i)

const BINARY_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  ...ASSIGNMENTS.map((kind) => [kind, 'S109'] as const),
  [ts.SyntaxKind.SlashToken, 'S110'],
  [ts.SyntaxKind.PercentToken, 'S110'],
  [ts.SyntaxKind.AmpersandAmpersandToken, 'S117'],
  [ts.SyntaxKind.BarBarToken, 'S117'],
])

const PREFIX_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.ExclamationToken, 'S117'],
  [ts.SyntaxKind.PlusPlusToken, 'S109'],
  [ts.SyntaxKind.MinusMinusToken, 'S109'],
])

export function compileExpr(site: Site, node: ts.Expression): Typed | undefined {
  if (ts.isParenthesizedExpression(node)) return compileExpr(site, node.expression)
  const condition = site.expected?.kind === 'bool'
  if (condition && !isComparison(node)) return reject(site.ctx, 'S106', node)
  const handle = EXPRESSIONS.get(node.kind)
  if (handle === undefined) return reject(site.ctx, EXPRESSION_CODES.get(node.kind) ?? 'S112', node)
  const typed = handle(site, node)
  if (typed !== undefined && (typed.type.kind === 'bool') !== condition) return reject(site.ctx, condition ? 'S106' : 'S117', node)
  return typed
}

function isComparison(node: ts.Expression): boolean {
  return ts.isBinaryExpression(node) && COMPARISON_TOKENS.includes(node.operatorToken.kind)
}

function compileBinary(site: Site, node: ts.BinaryExpression): Typed | undefined {
  const kind = node.operatorToken.kind
  const compile = BINARY.get(kind)
  if (compile !== undefined) return compile(site, node)
  reject(site.ctx, BINARY_CODES.get(kind) ?? 'S112', node)
  const operands = { ctx: site.ctx, scope: site.scope }
  compileExpr(operands, node.left)
  compileExpr(operands, node.right)
  return undefined
}

function compilePrefix(site: Site, node: ts.PrefixUnaryExpression): Typed | undefined {
  if (node.operator === ts.SyntaxKind.MinusToken) return compileNegation(site, node)
  return reject(site.ctx, PREFIX_CODES.get(node.operator) ?? 'S112', node)
}
