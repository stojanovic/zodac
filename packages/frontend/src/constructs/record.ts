import type { AstTypeDecl } from '../ast.ts'
import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import type { Typed } from '../typed.ts'
import { compileName } from './name.ts'

type Entry = { readonly name: string; readonly value: Typed | undefined }

export function compileRecord(site: Site, node: ts.ObjectLiteralExpression): Typed | undefined {
  const { ctx } = site
  const name = site.expected?.kind === 'record' ? site.expected.name : undefined
  const decl = name === undefined ? undefined : ctx.types.get(name)
  const entries = node.properties.map((property) => compileProperty(site, property, decl))
  if (name === undefined || !ctx.types.has(name)) return reject(ctx, 'S114', node)
  if (decl === undefined) return undefined
  const values = new Map(entries.flatMap((entry) => (entry === undefined ? [] : [[entry.name, entry.value] as const])))
  const exact = values.size === entries.length && values.size === decl.fields.length && decl.fields.every((field) => values.has(field.name))
  if (!exact) return reject(ctx, 'S114', node)
  const fields: { readonly name: string; readonly value: Typed }[] = []
  for (const field of decl.fields) {
    const value = values.get(field.name)
    if (value === undefined) return undefined
    fields.push({ name: field.name, value })
  }
  return { kind: 'record', type: { kind: 'record', name: decl.name }, fields }
}

function compileProperty(site: Site, property: ts.ObjectLiteralElementLike, decl: AstTypeDecl | undefined): Entry | undefined {
  const { ctx, scope } = site
  if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.name)) {
    const key = property.name.text
    const expected = decl?.fields.find((field) => field.name === key)?.type
    return { name: key, value: ctx.compile.expr({ ctx, scope, expected }, property.initializer) }
  }
  if (ts.isShorthandPropertyAssignment(property) && property.objectAssignmentInitializer === undefined) {
    return { name: property.name.text, value: compileName(site, property.name) }
  }
  return undefined
}
