import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { BOOL, INT, type Typed, valueType } from '../typed.ts'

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
  return { kind: 'null', type: valueType(site.expected) }
}

export function stripParens(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ? stripParens(node.expression) : node
}

export function tagLiteral(node: ts.Expression): string | boolean | undefined {
  const value = stripParens(node)
  if (ts.isStringLiteral(value)) return value.text
  return isBooleanLiteral(value) ? value.kind === ts.SyntaxKind.TrueKeyword : undefined
}
