import type { AstField, AstType, AstTypeDecl } from '../ast.ts'
import { ts } from '../checker.ts'
import { type Context, reject, type Site } from '../context.ts'
import { BOOL, instantiate, sameType, textFits, type Typed } from '../typed.ts'
import { stripParens, tagLiteral } from './literal.ts'
import { compileName } from './name.ts'

type Entry = { readonly name: string; readonly value: Typed | undefined }

// The fields a literal must write: a record's, or the variant its tag names. `fields` is undefined when no variant matches.
type Shape = { readonly fields: readonly AstField[] | undefined; readonly tag: string | undefined }

type RecordType = Extract<AstType, { readonly kind: 'record' }>

type Update = { readonly target: RecordType; readonly fields: readonly AstField[]; readonly spread: ts.SpreadAssignment }

// The number of each spread source bound as update__N, per function being compiled; a node compiled twice keeps its number.
const updates = new WeakMap<object, Map<ts.Node, number>>()

export function compileRecord(site: Site, node: ts.ObjectLiteralExpression): Typed | undefined {
  const { ctx } = site
  const expected = site.expected?.kind === 'nullable' ? site.expected.inner : site.expected
  const target = expected?.kind === 'record' || expected?.kind === 'union' ? expected : undefined
  const name = target?.name
  const decl = name === undefined ? undefined : ctx.types.get(name)
  // Its declaration failed and is reported. Without it no value here has a known type, and each would be reported for that.
  if (name !== undefined && ctx.types.has(name) && decl === undefined) return undefined
  const shape = decl === undefined ? undefined : shapeOf(decl, node, target?.args)
  const [first, ...others] = node.properties
  const leading = first !== undefined && ts.isSpreadAssignment(first) && !others.some(ts.isSpreadAssignment) ? first : undefined
  if (leading !== undefined && target?.kind === 'record' && decl?.kind === 'record' && shape?.fields !== undefined) {
    return compileUpdate(site, node, { target, fields: shape.fields, spread: leading })
  }
  const entries = node.properties.map((property) => compileProperty(site, property, shape))
  if (name === undefined || !ctx.types.has(name)) return reject(ctx, 'S114', node)
  if (decl === undefined || shape === undefined) return undefined
  const declared = shape.fields
  const values = new Map(entries.flatMap((entry) => (entry === undefined ? [] : [[entry.name, entry.value] as const])))
  const exact = declared !== undefined && values.size === entries.length && values.size === declared.length && declared.every((field) => values.has(field.name))
  if (declared === undefined || !exact || decl.kind === 'brand' || decl.kind === 'choice') return reject(ctx, 'S114', node)
  const fields: { readonly name: string; readonly value: Typed }[] = []
  for (const field of declared) {
    const value = values.get(field.name)
    if (value === undefined) return undefined
    fields.push({ name: field.name, value })
  }
  const args = target?.args
  return { kind: 'record', type: args === undefined ? { kind: decl.kind, name: decl.name } : { kind: decl.kind, name: decl.name, args }, fields }
}

// `{ ...source, f: v }`: the source must have the literal's own record type, since TypeScript also takes a value of another type
// with the same fields, which Lean does not. A source that is not a variable is bound first, so `update` reads a name.
function compileUpdate(site: Site, node: ts.ObjectLiteralExpression, { target, fields, spread }: Update): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const source = ctx.compile.expr({ ctx, scope, narrowings, expected: target }, spread.expression)
  const entries = node.properties.slice(1).map((property) => compileProperty(site, property, { fields, tag: undefined }))
  const values = new Map(entries.flatMap((entry) => (entry === undefined ? [] : [[entry.name, entry.value] as const])))
  const declared = [...values.keys()].every((key) => fields.some((field) => field.name === key))
  if (source === undefined) return undefined
  if (values.size !== entries.length || !declared || !sameType(source.type, target)) return reject(ctx, 'S114', node)
  const overrides: { readonly name: string; readonly value: Typed }[] = []
  for (const field of fields) {
    const value = values.get(field.name)
    if (values.has(field.name) && value === undefined) return undefined
    if (value !== undefined) overrides.push({ name: field.name, value })
  }
  if (source.kind === 'var') return { kind: 'update', type: target, record: source, fields: overrides }
  const name = `update__${updateNumber(ctx, spread)}`
  const record = { kind: 'var', type: source.type, name } as const
  return { kind: 'bind', type: target, name, bound: source.type, value: source, body: { kind: 'update', type: target, record, fields: overrides } }
}

function updateNumber(ctx: Context, node: ts.Node): number {
  const owner: object = ctx.lifting.owners.at(-1) ?? ctx
  const numbered = updates.get(owner) ?? new Map<ts.Node, number>()
  updates.set(owner, numbered)
  const index = numbered.get(node) ?? numbered.size + 1
  numbered.set(node, index)
  return index
}

// A generic type's fields are seen through the expected type's arguments, so each value is compiled against its real type.
function shapeOf(decl: AstTypeDecl, node: ts.ObjectLiteralExpression, args: readonly AstType[] | undefined): Shape {
  if (decl.kind === 'brand' || decl.kind === 'choice') return { fields: undefined, tag: undefined }
  const instantiated = (fields: readonly AstField[]): readonly AstField[] =>
    fields.map((field) => ({ name: field.name, type: instantiate(field.type, decl.typeParams, args) }))
  if (decl.kind === 'record') return { fields: instantiated(decl.fields), tag: undefined }
  const value = writtenTag(node, decl.tag)
  const variant =
    value === undefined
      ? undefined
      : decl.variants.find((candidate) =>
          candidate.fields.some((field) => field.name === decl.tag && field.type.kind === 'literal' && field.type.value === value),
        )
  return { fields: variant === undefined ? undefined : instantiated(variant.fields), tag: decl.tag }
}

function writtenTag(node: ts.ObjectLiteralExpression, tag: string): string | boolean | undefined {
  const property = node.properties.find((candidate) => ts.isPropertyAssignment(candidate) && ts.isIdentifier(candidate.name) && candidate.name.text === tag)
  return property !== undefined && ts.isPropertyAssignment(property) ? tagLiteral(property.initializer) : undefined
}

function compileProperty(site: Site, property: ts.ObjectLiteralElementLike, shape: Shape | undefined): Entry | undefined {
  const { ctx, scope, narrowings } = site
  if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.name)) {
    const key = property.name.text
    const declared = shape?.fields?.find((field) => field.name === key)?.type
    // The tag is the one place a string is a value; it was already matched to the variant. Without a shape,
    // the literal is already S114 or its type failed, so a string in it adds no S115.
    if (key === shape?.tag || (shape === undefined && ts.isStringLiteral(stripParens(property.initializer)))) {
      return { name: key, value: declared === undefined ? undefined : tagValue(declared, tagLiteral(property.initializer)) }
    }
    return { name: key, value: ctx.compile.expr({ ctx, scope, narrowings, expected: declared }, property.initializer) }
  }
  if (ts.isShorthandPropertyAssignment(property) && property.objectAssignmentInitializer === undefined) {
    const declared = shape?.fields?.find((field) => field.name === property.name.text)?.type
    const value = compileName(site, property.name)
    const fits = value === undefined || declared === undefined || textFits(ctx.types, value.type, declared)
    return { name: property.name.text, value: fits ? value : reject(ctx, 'S140', property.name) }
  }
  return undefined
}

function tagValue(declared: AstType, value: string | boolean | undefined): Typed | undefined {
  if (typeof value === 'string') return { kind: 'str', type: declared, value }
  return typeof value === 'boolean' ? { kind: 'bool', type: BOOL, value } : undefined
}
