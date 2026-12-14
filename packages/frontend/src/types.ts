import type { AstField, AstType, AstTypeDecl } from './ast.ts'
import { ts, type Checked } from './checker.ts'
import { type Diagnostic, type DiagnosticCode, diagnostic, RESERVED_NAMES } from './diagnostics.ts'

export type Signature = { readonly params: readonly AstType[]; readonly result: AstType }

// A name mapped to undefined was declared but failed to compile; its uses stay silent because the failure is already reported.
export type Context = {
  readonly checked: Checked
  readonly file: string
  readonly diagnostics: Diagnostic[]
  readonly globals: Set<string>
  readonly types: Map<string, AstTypeDecl | undefined>
  readonly functions: Map<string, Signature | undefined>
}

export type Scope = ReadonlyMap<string, AstType | undefined>

export const EMPTY_SCOPE: Scope = new Map()

const NAME = /^[A-Za-z][A-Za-z0-9]*$/

export function reject(ctx: Context, code: DiagnosticCode, node: ts.Node): undefined {
  const sourceFile = ctx.checked.sourceFile
  const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
  ctx.diagnostics.push(diagnostic(code, { file: ctx.file, line: line + 1, column: character + 1 }, node.getText(sourceFile)))
  return undefined
}

export function declareName(ctx: Context, scope: Scope, name: ts.Identifier): boolean {
  const text = name.text
  if (NAME.test(text) && !RESERVED_NAMES.has(text) && !ctx.globals.has(text) && !scope.has(text)) return true
  reject(ctx, 'S116', name)
  return false
}

export function onlyExported(node: ts.HasModifiers): boolean {
  return (node.modifiers ?? []).every((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
}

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
  return reject(ctx, typeCode(node), node)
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

function typeCode(node: ts.TypeNode): DiagnosticCode {
  switch (node.kind) {
    case ts.SyntaxKind.NumberKeyword:
      return 'S101'
    case ts.SyntaxKind.StringKeyword:
    case ts.SyntaxKind.TemplateLiteralType:
      return 'S115'
    case ts.SyntaxKind.BooleanKeyword:
      return 'S117'
    case ts.SyntaxKind.AnyKeyword:
    case ts.SyntaxKind.UnknownKeyword:
    case ts.SyntaxKind.UndefinedKeyword:
    case ts.SyntaxKind.UnionType:
      return 'S105'
    case ts.SyntaxKind.ArrayType:
      return 'S111'
    case ts.SyntaxKind.TypeLiteral:
      return 'S119'
    default:
      return ts.isLiteralTypeNode(node) ? literalTypeCode(node.literal) : 'S112'
  }
}

function literalTypeCode(literal: ts.LiteralTypeNode['literal']): DiagnosticCode {
  switch (literal.kind) {
    case ts.SyntaxKind.NullKeyword:
      return 'S105'
    case ts.SyntaxKind.NumericLiteral:
      return 'S101'
    case ts.SyntaxKind.StringLiteral:
    case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
      return 'S115'
    case ts.SyntaxKind.TrueKeyword:
    case ts.SyntaxKind.FalseKeyword:
      return 'S117'
    default:
      return 'S112'
  }
}
