import type { AstField, AstType, AstTypeDecl } from './ast.ts'
import { ts } from './checker.ts'
import { type Context, declareName, EMPTY_SCOPE, isName, onlyExported, reject } from './context.ts'
import type { DiagnosticCode } from './diagnostics.ts'

const TYPE_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.NumberKeyword, 'S101'],
  [ts.SyntaxKind.StringKeyword, 'S115'],
  [ts.SyntaxKind.TemplateLiteralType, 'S115'],
  [ts.SyntaxKind.AnyKeyword, 'S105'],
  [ts.SyntaxKind.UnknownKeyword, 'S105'],
  [ts.SyntaxKind.UndefinedKeyword, 'S105'],
  [ts.SyntaxKind.ArrayType, 'S111'],
  [ts.SyntaxKind.TypeLiteral, 'S119'],
])

const LITERAL_TYPE_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.NullKeyword, 'S105'],
  [ts.SyntaxKind.NumericLiteral, 'S101'],
  [ts.SyntaxKind.StringLiteral, 'S115'],
  [ts.SyntaxKind.NoSubstitutionTemplateLiteral, 'S115'],
])

export function compileTypeDecl(ctx: Context, node: ts.TypeAliasDeclaration): AstTypeDecl | undefined {
  const name = node.name.text
  const named = declareName(ctx, EMPTY_SCOPE, node.name)
  ctx.globals.add(name)
  const body = declBody(ctx, node)
  const decl = named ? body : undefined
  ctx.types.set(name, decl)
  return decl
}

function declBody(ctx: Context, node: ts.TypeAliasDeclaration): AstTypeDecl | undefined {
  if (node.typeParameters !== undefined || !onlyExported(node)) return reject(ctx, 'S112', node)
  const name = node.name.text
  // One object type with a string-literal field is a union of one variant: the literal is a tag value, not a string.
  if (ts.isTypeLiteralNode(node.type) && hasStringLiteral(node.type)) return unionDecl(ctx, name, node.type)
  if (ts.isTypeLiteralNode(node.type)) {
    const fields = fieldsOf(ctx, node.type)
    return fields === undefined ? undefined : { kind: 'record', name, fields }
  }
  if (ts.isUnionTypeNode(node.type)) return unionDecl(ctx, name, node.type)
  if (ts.isTypeReferenceNode(node.type)) return brandDecl(ctx, name, node.type)
  return reject(ctx, 'S112', node)
}

function hasStringLiteral(node: ts.TypeLiteralNode): boolean {
  return node.members.some((member) => ts.isPropertySignature(member) && member.type !== undefined && stringLiteral(member.type) !== undefined)
}

function unionDecl(ctx: Context, name: string, node: ts.UnionTypeNode | ts.TypeLiteralNode): AstTypeDecl | undefined {
  const members: readonly ts.TypeNode[] = ts.isUnionTypeNode(node) ? node.types : [node]
  const variants = members.filter(ts.isTypeLiteralNode)
  const tag = variants.length === members.length ? findTag(variants) : undefined
  if (tag === undefined) return reject(ctx, 'S124', node)
  const fields = variants.map((variant) => fieldsOf(ctx, variant, tag))
  const defined = fields.filter((variant) => variant !== undefined)
  if (defined.length !== fields.length) return undefined
  return { kind: 'union', name, tag, variants: defined.map((variantFields) => ({ fields: variantFields })) }
}

// When several fields qualify, the first in the first variant's declared order is the tag; any other literal field is then S115.
function findTag(variants: readonly ts.TypeLiteralNode[]): string | undefined {
  const names = (variants[0]?.members ?? []).map((member) => (member.name !== undefined && ts.isIdentifier(member.name) ? member.name.text : ''))
  return names.find((name) => {
    const values = variants.map((variant) => tagValue(variant, name))
    return values.every((value) => value !== undefined) && new Set(values).size === values.length
  })
}

function tagValue(variant: ts.TypeLiteralNode, name: string): string | boolean | undefined {
  const member = variant.members.filter(ts.isPropertySignature).find((property) => ts.isIdentifier(property.name) && property.name.text === name)
  return member?.type === undefined ? undefined : literalTag(member.type)
}

function stringLiteral(node: ts.TypeNode): string | undefined {
  return ts.isLiteralTypeNode(node) && ts.isStringLiteral(node.literal) ? node.literal.text : undefined
}

function literalTag(node: ts.TypeNode): string | boolean | undefined {
  if (!ts.isLiteralTypeNode(node)) return undefined
  if (node.literal.kind === ts.SyntaxKind.TrueKeyword) return true
  if (node.literal.kind === ts.SyntaxKind.FalseKeyword) return false
  return stringLiteral(node)
}

function brandDecl(ctx: Context, name: string, node: ts.TypeReferenceNode): AstTypeDecl | undefined {
  const kind = ts.isIdentifier(node.typeName) ? node.typeName.text : ''
  const [base, label, ...extra] = node.typeArguments ?? []
  if ((kind !== 'Brand' && kind !== 'Checked') || !ctx.stdlib.has(kind) || base === undefined || label === undefined || extra.length > 0) {
    return reject(ctx, 'S112', node)
  }
  // The label must be the alias name: TypeScript treats two brands with one label as the same type, Lean does not.
  if (stringLiteral(label) !== name) return reject(ctx, 'S112', label)
  const baseType = compileType(ctx, base)
  if (baseType === undefined) return undefined
  if (baseType.kind !== 'int') return reject(ctx, 'S112', base)
  if (kind === 'Checked') ctx.checkedBrands.add(name)
  return { kind: 'brand', name, base: baseType, check: null }
}

function fieldsOf(ctx: Context, node: ts.TypeLiteralNode, tag?: string): readonly AstField[] | undefined {
  const fields = node.members.map((member) => compileField(ctx, member, tag))
  const defined = fields.filter((field) => field !== undefined)
  return defined.length === fields.length ? defined : undefined
}

function compileField(ctx: Context, member: ts.TypeElement, tag?: string): AstField | undefined {
  if (!ts.isPropertySignature(member) || !ts.isIdentifier(member.name)) return reject(ctx, 'S112', member)
  const named = declareName(ctx, EMPTY_SCOPE, member.name)
  const optional = member.questionToken !== undefined
  if (optional) reject(ctx, 'S105', member)
  const readonly = (member.modifiers ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ReadonlyKeyword)
  if (!readonly) reject(ctx, 'S111', member)
  const compile = member.name.text === tag ? tagType : compileType
  const type = member.type === undefined ? reject(ctx, 'S118', member) : compile(ctx, member.type)
  if (!named || optional || !readonly || type === undefined) return undefined
  return { name: member.name.text, type }
}

function tagType(ctx: Context, node: ts.TypeNode): AstType | undefined {
  const value = literalTag(node)
  if (value === undefined) return reject(ctx, 'S124', node)
  if (typeof value === 'string' && !isName(value)) return reject(ctx, 'S116', node)
  return { kind: 'literal', value }
}

export function compileType(ctx: Context, node: ts.TypeNode): AstType | undefined {
  if (ts.isParenthesizedTypeNode(node)) return compileType(ctx, node.type)
  if (node.kind === ts.SyntaxKind.BigIntKeyword) return { kind: 'int' }
  if (node.kind === ts.SyntaxKind.BooleanKeyword) return { kind: 'bool' }
  if (ts.isTypeOperatorNode(node) && node.operator === ts.SyntaxKind.ReadonlyKeyword && ts.isArrayTypeNode(node.type)) {
    return arrayOf(compileType(ctx, node.type.elementType))
  }
  if (ts.isUnionTypeNode(node)) return nullableOf(ctx, node)
  if (ts.isTypeReferenceNode(node)) return compileReference(ctx, node)
  const code = ts.isLiteralTypeNode(node) ? LITERAL_TYPE_CODES.get(node.literal.kind) : TYPE_CODES.get(node.kind)
  return reject(ctx, code ?? 'S112', node)
}

function nullableOf(ctx: Context, node: ts.UnionTypeNode): AstType | undefined {
  const others = node.types.filter((member) => !(ts.isLiteralTypeNode(member) && member.literal.kind === ts.SyntaxKind.NullKeyword))
  const [inner, ...extra] = others
  if (inner === undefined || extra.length > 0 || node.types.length !== 2) return reject(ctx, 'S105', node)
  const type = compileType(ctx, inner)
  if (type?.kind === 'nullable') return reject(ctx, 'S105', node)
  return type === undefined ? undefined : { kind: 'nullable', inner: type }
}

function compileReference(ctx: Context, node: ts.TypeReferenceNode): AstType | undefined {
  const name = ts.isIdentifier(node.typeName) ? node.typeName.text : ''
  const [element, ...extra] = node.typeArguments ?? []
  if (name === 'ReadonlyArray' && element !== undefined && extra.length === 0) return arrayOf(compileType(ctx, element))
  if (name === 'Array') return reject(ctx, 'S111', node)
  if (ctx.stdlib.has(name)) return libraryType(ctx, name, node)
  if (element === undefined && ctx.types.has(name)) return { kind: ctx.types.get(name)?.kind ?? 'record', name }
  return reject(ctx, 'S119', node)
}

function libraryType(ctx: Context, name: string, node: ts.TypeReferenceNode): AstType | undefined {
  const [value, error, ...extra] = node.typeArguments ?? []
  if (name === 'Result' && value !== undefined && error !== undefined && extra.length === 0) {
    const valueType = compileType(ctx, value)
    const errorType = compileType(ctx, error)
    return valueType === undefined || errorType === undefined ? undefined : { kind: 'result', value: valueType, error: errorType }
  }
  if ((name === 'NonZero' || name === 'DivisionByZero') && value === undefined) return { kind: 'library', name }
  if ((name === 'OrderedMap' || name === 'Entry') && value !== undefined && error === undefined) {
    const valueType = compileType(ctx, value)
    // get returns V | null, so a nullable V would make a missing key and a stored null the same value.
    if (valueType?.kind === 'nullable') return reject(ctx, 'S112', node)
    return valueType === undefined ? undefined : { kind: name === 'OrderedMap' ? 'orderedMap' : 'entry', value: valueType }
  }
  return reject(ctx, 'S119', node)
}

function arrayOf(element: AstType | undefined): AstType | undefined {
  return element === undefined ? undefined : { kind: 'array', element }
}
