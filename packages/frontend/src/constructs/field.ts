import type { AstType } from '../ast.ts'
import type { ts } from '../checker.ts'
import { type Context, reject, type Site } from '../context.ts'
import { instantiate, letIn, type Typed } from '../typed.ts'
import { compileVariantField } from './union.ts'

type RecordType = Extract<AstType, { readonly kind: 'record' }>

export function compileField({ ctx, scope, narrowings }: Site, node: ts.PropertyAccessExpression): Typed | undefined {
  if (node.questionDotToken !== undefined) return reject(ctx, 'S105', node)
  const record = ctx.compile.expr({ ctx, scope, narrowings }, node.expression)
  if (record === undefined) return undefined
  const { type: receiver } = record
  if (receiver.kind === 'uncons') {
    const name = node.name.text
    const type = name === 'head' ? receiver.element : name === 'tail' ? { kind: 'array' as const, element: receiver.element } : undefined
    return type === undefined ? reject(ctx, 'S112', node) : { kind: 'field', type, record, name }
  }
  if (receiver.kind === 'union') {
    const name = 'union__read'
    const field = compileVariantField({ ctx, scope, narrowings }, node, { name, type: receiver, narrowing: undefined })
    return field === undefined ? undefined : letIn(receiver, { name, value: record, body: field })
  }
  if (record.type.kind !== 'record') return reject(ctx, 'S112', node)
  const decl = ctx.types.get(record.type.name)
  if (decl === undefined) return undefined
  if (decl.kind !== 'record') return reject(ctx, 'S112', node)
  const type = fieldType(ctx, record.type, node.name.text)
  if (type === undefined) return reject(ctx, 'S112', node)
  return { kind: 'field', type, record, name: node.name.text }
}

// The declared type of a record's field, with a generic record's type parameters replaced by the type's arguments.
export function fieldType(ctx: Context, type: RecordType, name: string): AstType | undefined {
  const decl = ctx.types.get(type.name)
  if (decl?.kind !== 'record') return undefined
  const field = decl.fields.find((candidate) => candidate.name === name)
  return field === undefined ? undefined : instantiate(field.type, decl.typeParams, type.args)
}
