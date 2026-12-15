import type { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import type { Typed } from '../typed.ts'

export function compileName({ ctx, scope }: Site, node: ts.Identifier): Typed | undefined {
  if (!scope.has(node.text)) return reject(ctx, node.text === 'undefined' ? 'S105' : 'S108', node)
  const type = scope.get(node.text)
  return type === undefined ? undefined : { kind: 'var', type, name: node.text }
}
