import type { AstField, AstType, AstTypeDecl } from './ast.ts'
import { ts } from './checker.ts'
import { type Context, declareName, EMPTY_SCOPE, onlyExported, reject } from './context.ts'
import { type Detail, type DiagnosticCode, FUNCTION_PLACE, isLeanValue, LEAN_TOKENS, RECURSOR_NAMES } from './diagnostics.ts'
import { mentions } from './typed.ts'

const TYPE_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.NumberKeyword, 'S101'],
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

const TUPLE: Detail = {
  reason: 'A tuple, a list with a fixed place for each item, is not in the subset.',
  rewrite: 'Declare a record with a name for each part, such as type Period = { readonly first: Day; readonly last: Day }.',
}

const GENERIC: Detail = {
  reason: 'A type of a theorem file has no type parameters. A function can have them.',
  rewrite: 'Write the type out for each type it is used with, such as type PriceRange = { readonly from: Price; readonly to: Price }.',
}

function declBody(ctx: Context, node: ts.TypeAliasDeclaration): AstTypeDecl | undefined {
  if (!onlyExported(node)) return reject(ctx, 'S112', node)
  if (compileTypeParams(ctx, node.typeParameters) === undefined) return undefined
  const [typeParam] = node.typeParameters ?? []
  if (typeParam !== undefined) return reject(ctx, { code: 'S112', detail: GENERIC }, typeParam)
  const name = node.name.text
  // One object type with a string-literal field is a union of one variant: the literal is a tag value, not a string.
  if (ts.isTypeLiteralNode(node.type) && hasStringLiteral(node.type)) return unionDecl(ctx, name, node.type)
  if (ts.isTypeLiteralNode(node.type)) {
    const fields = fieldsOf(ctx, node.type)
    return fields === undefined ? undefined : { kind: 'record', name, fields }
  }
  if (ts.isUnionTypeNode(node.type)) return textsOf(node.type.types) === undefined ? unionDecl(ctx, name, node.type) : choiceDecl(ctx, name, node.type)
  if (ts.isTypeReferenceNode(node.type)) return brandDecl(ctx, name, node.type)
  return reject(ctx, 'S112', node)
}

/** The distinct values of a union that holds only text literals. */
function textsOf(members: readonly ts.TypeNode[]): readonly string[] | undefined {
  const texts = members.map(stringLiteral)
  const defined = texts.filter((text) => text !== undefined)
  return defined.length === texts.length && defined.length > 0 ? [...new Set(defined)] : undefined
}

function choiceDecl(ctx: Context, name: string, node: ts.UnionTypeNode): AstTypeDecl | undefined {
  const unwritable = node.types.filter((member) => !isLeanValue(stringLiteral(member) ?? ''))
  for (const member of unwritable) reject(ctx, 'S139', member)
  // 'a' | 'a' is one value, which TypeScript accepts.
  const values = textsOf(node.types) ?? []
  if (values.length < 2) return reject(ctx, 'S115', node)
  return unwritable.length > 0 ? undefined : { kind: 'choice', name, values }
}

// A type parameter becomes an unbounded Lean `{T : Type}`, which has no counterpart for a constraint, a default or a variance.
export function compileTypeParams(ctx: Context, params: readonly ts.TypeParameterDeclaration[] = []): readonly string[] | undefined {
  const names = params.map((param) => {
    if (param.constraint !== undefined || param.default !== undefined || param.modifiers !== undefined) return reject(ctx, 'S133', param)
    return declareName(ctx, EMPTY_SCOPE, param.name) ? param.name.text : undefined
  })
  const defined = names.filter((name) => name !== undefined)
  return defined.length === names.length ? defined : undefined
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
  const recursive = defined.some((variant) => variant.some((field) => mentions(field.type, name)))
  const clash = recursive ? variants.find((variant) => RECURSOR_NAMES.has(String(tagValue(variant, tag)))) : undefined
  if (clash !== undefined) return reject(ctx, 'S139', clash)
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
  if (baseType.kind !== 'int' && (baseType.kind !== 'text' || kind === 'Checked')) return reject(ctx, 'S112', base)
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
  // Nobody can rename a stored field for Lean, so the translator quotes one that is a token.
  const named = LEAN_TOKENS.has(member.name.text) || declareName(ctx, EMPTY_SCOPE, member.name)
  const optional = member.questionToken !== undefined
  if (optional) reject(ctx, 'S105', member)
  const readonly = (member.modifiers ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ReadonlyKeyword)
  if (!readonly) reject(ctx, 'S111', member)
  const compile = member.name.text === tag ? tagType : partType
  const type = member.type === undefined ? reject(ctx, 'S118', member) : compile(ctx, member.type)
  if (!named || optional || !readonly || type === undefined) return undefined
  return { name: member.name.text, type }
}

function tagType(ctx: Context, node: ts.TypeNode): AstType | undefined {
  const value = literalTag(node)
  if (value === undefined) return reject(ctx, 'S124', node)
  if (typeof value === 'string' && !isLeanValue(value)) return reject(ctx, 'S139', node)
  return { kind: 'literal', value }
}

/** The type of a part of another type, which cannot be a function. */
function partType(ctx: Context, node: ts.TypeNode): AstType | undefined {
  const type = compileType(ctx, node)
  return type?.kind === 'function' ? reject(ctx, { code: 'S112', detail: FUNCTION_PLACE }, node) : type
}

export function compileType(ctx: Context, node: ts.TypeNode): AstType | undefined {
  if (ts.isParenthesizedTypeNode(node)) return compileType(ctx, node.type)
  if (node.kind === ts.SyntaxKind.BigIntKeyword) return { kind: 'int' }
  if (node.kind === ts.SyntaxKind.BooleanKeyword) return { kind: 'bool' }
  if (node.kind === ts.SyntaxKind.StringKeyword) return { kind: 'text' }
  if (ts.isTypeOperatorNode(node) && node.operator === ts.SyntaxKind.ReadonlyKeyword && ts.isArrayTypeNode(node.type)) {
    return arrayOf(partType(ctx, node.type.elementType))
  }
  if (ts.isTupleTypeNode(ts.isTypeOperatorNode(node) ? node.type : node)) return reject(ctx, { code: 'S112', detail: TUPLE }, node)
  if (ts.isUnionTypeNode(node)) {
    const texts = textsOf(node.types.filter((member) => !isNullType(member)))
    return texts === undefined || texts.length < 2 ? nullableOf(ctx, node) : writtenChoice(ctx, node, texts)
  }
  if (ts.isTypeReferenceNode(node)) return compileReference(ctx, node)
  if (ts.isFunctionTypeNode(node)) return functionType(ctx, node)
  const code = ts.isLiteralTypeNode(node) ? LITERAL_TYPE_CODES.get(node.literal.kind) : TYPE_CODES.get(node.kind)
  return reject(ctx, code ?? 'S112', node)
}

function isNullType(node: ts.TypeNode): boolean {
  return ts.isLiteralTypeNode(node) && node.literal.kind === ts.SyntaxKind.NullKeyword
}

// Fixed text written out where a type is used, `'a' | 'b'` or `'a' | 'b' | null`, is the declared type with the same values: in Lean
// it needs a name.
function writtenChoice(ctx: Context, node: ts.UnionTypeNode, values: readonly string[]): AstType | undefined {
  const decl = [...ctx.types.values()].find((other) => other?.kind === 'choice' && sameValues(other.values, values))
  if (decl === undefined) return reject(ctx, 'S119', node)
  const type: AstType = { kind: 'choice', name: decl.name }
  return node.types.some(isNullType) ? { kind: 'nullable', inner: type } : type
}

function sameValues(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value) => b.includes(value))
}

function nullableOf(ctx: Context, node: ts.UnionTypeNode): AstType | undefined {
  const others = node.types.filter((member) => !isNullType(member))
  const [inner, ...extra] = others
  if (inner === undefined || extra.length > 0 || node.types.length !== 2) return reject(ctx, 'S105', node)
  const type = partType(ctx, inner)
  if (type?.kind === 'nullable') return reject(ctx, 'S105', node)
  return type === undefined ? undefined : { kind: 'nullable', inner: type }
}

function functionType(ctx: Context, node: ts.FunctionTypeNode): AstType | undefined {
  if (node.typeParameters !== undefined) return reject(ctx, 'S133', node)
  // Lean has no function without a parameter: it would be the value itself.
  if (node.parameters.length === 0) return reject(ctx, 'S137', node)
  const params = node.parameters.map((param) => {
    if (param.dotDotDotToken !== undefined || param.initializer !== undefined || !ts.isIdentifier(param.name) || param.name.text === 'this') {
      return reject(ctx, 'S112', param)
    }
    if (param.questionToken !== undefined) return reject(ctx, 'S105', param)
    return param.type === undefined ? reject(ctx, 'S118', param) : partType(ctx, param.type)
  })
  // A type predicate narrows in TypeScript what stays one type in Lean.
  const result = ts.isTypePredicateNode(node.type) ? reject(ctx, 'S112', node.type) : partType(ctx, node.type)
  const defined = params.filter((param) => param !== undefined)
  return defined.length !== params.length || result === undefined ? undefined : { kind: 'function', params: defined, result }
}

function compileReference(ctx: Context, node: ts.TypeReferenceNode): AstType | undefined {
  const name = ts.isIdentifier(node.typeName) ? node.typeName.text : ''
  const [element, ...extra] = node.typeArguments ?? []
  if (name !== '' && declaresTypeParameter(node.parent, name)) return element === undefined ? { kind: 'typeVar', name } : reject(ctx, 'S112', node)
  const alias = ts.findAncestor(node, ts.isTypeAliasDeclaration)
  if (alias !== undefined && alias.name.text === name) return selfReference(ctx, node, alias)
  if (name === 'ReadonlyArray' && element !== undefined && extra.length === 0) return arrayOf(partType(ctx, element))
  if (name === 'Array') return reject(ctx, 'S111', node)
  if (ctx.stdlib.has(name)) return libraryType(ctx, name, node)
  // A type that was rejected is a record here, so that only its declaration is reported.
  if (ctx.types.has(name)) return { kind: ctx.types.get(name)?.kind ?? 'record', name }
  return reject(ctx, 'S119', node)
}

// A type named inside its own declaration, which is not in ctx.types yet. A union becomes a Lean inductive type, which may hold
// itself directly in a constructor field. Through a List or an Option it would be a nested inductive, which has no derived
// DecidableEq and no structural encoder: S131.
function selfReference(ctx: Context, node: ts.TypeReferenceNode, alias: ts.TypeAliasDeclaration): AstType | undefined {
  const union = ts.isUnionTypeNode(alias.type) || (ts.isTypeLiteralNode(alias.type) && hasStringLiteral(alias.type))
  if (!union || !directVariantField(node, alias)) return reject(ctx, 'S131', node)
  return { kind: 'union', name: alias.name.text }
}

// The reference is itself a variant's field type: no array, nullable, function, Result, map or generic type sits between.
function directVariantField(node: ts.Node, alias: ts.TypeAliasDeclaration): boolean {
  const member = node.parent
  const variant = member.parent
  if (!ts.isPropertySignature(member) || member.type !== node || variant === undefined || !ts.isTypeLiteralNode(variant)) return false
  return variant.parent === alias || (ts.isUnionTypeNode(variant.parent) && variant.parent.parent === alias)
}

// Only a function declaration may declare type parameters; the subset rejects them anywhere else.
function declaresTypeParameter(node: ts.Node | undefined, name: string): boolean {
  if (node === undefined) return false
  const params = ts.isFunctionDeclaration(node) ? (node.typeParameters ?? []) : []
  return params.some((param) => param.name.text === name) || declaresTypeParameter(node.parent, name)
}

function libraryType(ctx: Context, name: string, node: ts.TypeReferenceNode): AstType | undefined {
  const [value, error, ...extra] = node.typeArguments ?? []
  if (name === 'Result' && value !== undefined && error !== undefined && extra.length === 0) {
    const valueType = partType(ctx, value)
    const errorType = partType(ctx, error)
    return valueType === undefined || errorType === undefined ? undefined : { kind: 'result', value: valueType, error: errorType }
  }
  if ((name === 'NonZero' || name === 'DivisionByZero') && value === undefined) return { kind: 'library', name }
  if (name === 'Uncons' && value !== undefined && error === undefined) {
    const element = partType(ctx, value)
    return element === undefined ? undefined : { kind: 'uncons', element }
  }
  if ((name === 'OrderedMap' || name === 'Entry') && value !== undefined && error === undefined) {
    const valueType = partType(ctx, value)
    // get returns V | null, so a nullable V would make a missing key and a stored null the same value.
    if (valueType?.kind === 'nullable') return reject(ctx, 'S112', node)
    return valueType === undefined ? undefined : { kind: name === 'OrderedMap' ? 'orderedMap' : 'entry', value: valueType }
  }
  return reject(ctx, 'S119', node)
}

function arrayOf(element: AstType | undefined): AstType | undefined {
  return element === undefined ? undefined : { kind: 'array', element }
}
