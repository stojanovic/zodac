import type { AstField, AstType, AstTypeDecl } from '../ast.ts'
import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { BOOL, type Typed } from '../typed.ts'
import { stripParens, tagLiteral } from './literal.ts'
import { compileName } from './name.ts'

type Entry = { readonly name: string; readonly value: Typed | undefined }

// The fields a literal must write: a record's, or the variant its tag names. `fields` is undefined when no variant matches.
type Shape = { readonly fields: readonly AstField[] | undefined; readonly tag: string | undefined }

export function compileRecord(site: Site, node: ts.ObjectLiteralExpression): Typed | undefined {
  const { ctx } = site
  const expected = site.expected?.kind === 'nullable' ? site.expected.inner : site.expected
  const name = expected?.kind === 'record' || expected?.kind === 'union' ? expected.name : undefined
  const decl = name === undefined ? undefined : ctx.types.get(name)
  const shape = decl === undefined ? undefined : shapeOf(decl, node)
  const entries = node.properties.map((property) => compileProperty(site, property, shape))
  if (name === undefined || !ctx.types.has(name)) return reject(ctx, 'S114', node)
  if (decl === undefined || shape === undefined) return undefined
  const declared = shape.fields
  const values = new Map(entries.flatMap((entry) => (entry === undefined ? [] : [[entry.name, entry.value] as const])))
  const exact = declared !== undefined && values.size === entries.length && values.size === declared.length && declared.every((field) => values.has(field.name))
  if (declared === undefined || !exact || decl.kind === 'brand') return reject(ctx, 'S114', node)
  const fields: { readonly name: string; readonly value: Typed }[] = []
  for (const field of declared) {
    const value = values.get(field.name)
    if (value === undefined) return undefined
    fields.push({ name: field.name, value })
  }
  return { kind: 'record', type: { kind: decl.kind, name: decl.name }, fields }
}

function shapeOf(decl: AstTypeDecl, node: ts.ObjectLiteralExpression): Shape {
  if (decl.kind === 'record') return { fields: decl.fields, tag: undefined }
  if (decl.kind === 'brand') return { fields: undefined, tag: undefined }
  const value = writtenTag(node, decl.tag)
  const variant =
    value === undefined
      ? undefined
      : decl.variants.find((candidate) =>
          candidate.fields.some((field) => field.name === decl.tag && field.type.kind === 'literal' && field.type.value === value),
        )
  return { fields: variant?.fields, tag: decl.tag }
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
    return { name: property.name.text, value: compileName(site, property.name) }
  }
  return undefined
}

function tagValue(declared: AstType, value: string | boolean | undefined): Typed | undefined {
  if (typeof value === 'string') return { kind: 'str', type: declared, value }
  return typeof value === 'boolean' ? { kind: 'bool', type: BOOL, value } : undefined
}
