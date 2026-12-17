import type { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import type { Typed } from '../typed.ts'

export function compileField({ ctx, scope, narrowings }: Site, node: ts.PropertyAccessExpression): Typed | undefined {
  if (node.questionDotToken !== undefined) return reject(ctx, 'S105', node)
  const record = ctx.compile.expr({ ctx, scope, narrowings }, node.expression)
  if (record === undefined) return undefined
  if (record.type.kind !== 'record') return reject(ctx, 'S112', node)
  const decl = ctx.types.get(record.type.name)
  if (decl === undefined) return undefined
  if (decl.kind !== 'record') return reject(ctx, 'S112', node)
  const field = decl.fields.find((candidate) => candidate.name === node.name.text)
  if (field === undefined) return reject(ctx, 'S112', node)
  return { kind: 'field', type: field.type, record, name: field.name }
}
