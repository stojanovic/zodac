import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { BOOL, INT, isId, type Typed } from '../typed.ts'

export function compileLiteral(_site: Site, node: ts.BigIntLiteral): Typed {
  return { kind: 'int', type: INT, value: BigInt(node.text.slice(0, -1)).toString() }
}

export function isBooleanLiteral(node: ts.Node): node is ts.BooleanLiteral {
  return node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword
}

export function compileBoolean(_site: Site, node: ts.BooleanLiteral): Typed {
  return { kind: 'bool', type: BOOL, value: node.kind === ts.SyntaxKind.TrueKeyword }
}

export function isNullLiteral(node: ts.Node): node is ts.NullLiteral {
  return node.kind === ts.SyntaxKind.NullKeyword
}

// null has no type of its own in the AST, so it needs a nullable type from its context.
export function compileNull(site: Site, node: ts.NullLiteral): Typed | undefined {
  if (site.expected?.kind !== 'nullable') return reject(site.ctx, 'S105', node)
  return { kind: 'null', type: site.expected }
}

// A string literal is a value of the fixed text type its context expects; nothing else gives it a type.
export function compileText({ ctx, expected }: Site, node: ts.StringLiteral): Typed | undefined {
  const type = expected?.kind === 'nullable' ? expected.inner : expected
  if (type?.kind === 'choice') return { kind: 'str', type, value: node.text }
  // The declaration of the expected type failed and is reported.
  if (type?.kind === 'record' && ctx.types.has(type.name) && ctx.types.get(type.name) === undefined) return undefined
  return reject(ctx, type !== undefined && isId(ctx.types, type) ? 'S140' : 'S115', node)
}

export function stripParens(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ? stripParens(node.expression) : node
}

/** The two sides of a `===` or `!==`, without parentheses. */
export function strictEquality(cond: ts.Expression): { readonly left: ts.Expression; readonly right: ts.Expression; readonly equal: boolean } | undefined {
  const test = stripParens(cond)
  if (!ts.isBinaryExpression(test)) return undefined
  const equal = test.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
  if (!equal && test.operatorToken.kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken) return undefined
  return { left: stripParens(test.left), right: stripParens(test.right), equal }
}

export function tagLiteral(node: ts.Expression): string | boolean | undefined {
  const value = stripParens(node)
  if (ts.isStringLiteral(value)) return value.text
  return isBooleanLiteral(value) ? value.kind === ts.SyntaxKind.TrueKeyword : undefined
}
