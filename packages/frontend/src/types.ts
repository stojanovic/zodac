import type { AstField, AstType, AstTypeDecl } from './ast.ts'
import { ts } from './checker.ts'
import { type Context, declareName, EMPTY_SCOPE, onlyExported, reject } from './context.ts'
import type { DiagnosticCode } from './diagnostics.ts'

const TYPE_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.NumberKeyword, 'S101'],
  [ts.SyntaxKind.StringKeyword, 'S115'],
  [ts.SyntaxKind.TemplateLiteralType, 'S115'],
  [ts.SyntaxKind.BooleanKeyword, 'S117'],
  [ts.SyntaxKind.AnyKeyword, 'S105'],
  [ts.SyntaxKind.UnknownKeyword, 'S105'],
  [ts.SyntaxKind.UndefinedKeyword, 'S105'],
  [ts.SyntaxKind.UnionType, 'S105'],
  [ts.SyntaxKind.ArrayType, 'S111'],
  [ts.SyntaxKind.TypeLiteral, 'S119'],
])

const LITERAL_TYPE_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.NullKeyword, 'S105'],
  [ts.SyntaxKind.NumericLiteral, 'S101'],
  [ts.SyntaxKind.StringLiteral, 'S115'],
  [ts.SyntaxKind.NoSubstitutionTemplateLiteral, 'S115'],
  [ts.SyntaxKind.TrueKeyword, 'S117'],
  [ts.SyntaxKind.FalseKeyword, 'S117'],
])

export function compileTypeDecl(ctx: Context, node: ts.TypeAliasDeclaration): AstTypeDecl | undefined {
  const name = node.name.text
  const named = declareName(ctx, EMPTY_SCOPE, node.name)
  ctx.globals.add(name)
  const fields = recordFields(ctx, node)
  const decl = named && fields !== undefined ? { name, fields } : undefined
  ctx.types.set(name, decl)
  return decl
}

function recordFields(ctx: Context, node: ts.TypeAliasDeclaration): readonly AstField[] | undefined {
  if (!ts.isTypeLiteralNode(node.type) || node.typeParameters !== undefined || !onlyExported(node)) return reject(ctx, 'S112', node)
  const fields = node.type.members.map((member) => compileField(ctx, member))
  const defined = fields.filter((field) => field !== undefined)
  return defined.length === fields.length ? defined : undefined
}

function compileField(ctx: Context, member: ts.TypeElement): AstField | undefined {
  if (!ts.isPropertySignature(member) || !ts.isIdentifier(member.name)) return reject(ctx, 'S112', member)
  const named = declareName(ctx, EMPTY_SCOPE, member.name)
  const optional = member.questionToken !== undefined
  if (optional) reject(ctx, 'S105', member)
  const readonly = (member.modifiers ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ReadonlyKeyword)
  if (!readonly) reject(ctx, 'S111', member)
  const type = member.type === undefined ? reject(ctx, 'S118', member) : compileType(ctx, member.type)
  if (!named || optional || !readonly || type === undefined) return undefined
  return { name: member.name.text, type }
}

export function compileType(ctx: Context, node: ts.TypeNode): AstType | undefined {
  if (ts.isParenthesizedTypeNode(node)) return compileType(ctx, node.type)
  if (node.kind === ts.SyntaxKind.BigIntKeyword) return { kind: 'int' }
  if (ts.isTypeOperatorNode(node) && node.operator === ts.SyntaxKind.ReadonlyKeyword && ts.isArrayTypeNode(node.type)) {
    return arrayOf(compileType(ctx, node.type.elementType))
  }
  if (ts.isTypeReferenceNode(node)) return compileReference(ctx, node)
  const code = ts.isLiteralTypeNode(node) ? LITERAL_TYPE_CODES.get(node.literal.kind) : TYPE_CODES.get(node.kind)
  return reject(ctx, code ?? 'S112', node)
}

function compileReference(ctx: Context, node: ts.TypeReferenceNode): AstType | undefined {
  const name = ts.isIdentifier(node.typeName) ? node.typeName.text : ''
  const [element, ...extra] = node.typeArguments ?? []
  if (name === 'ReadonlyArray' && element !== undefined && extra.length === 0) return arrayOf(compileType(ctx, element))
  if (name === 'Array') return reject(ctx, 'S111', node)
  if (element === undefined && ctx.types.has(name)) return { kind: 'record', name }
  return reject(ctx, 'S119', node)
}

function arrayOf(element: AstType | undefined): AstType | undefined {
  return element === undefined ? undefined : { kind: 'array', element }
}
