import type { AstType } from '../ast.ts'
import type { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { INT, isInt, join, sameType, type Typed } from '../typed.ts'
import { argument } from './collections.ts'

type MapType = Extract<AstType, { kind: 'orderedMap' }>

type Keyed = { readonly map: Typed; readonly type: MapType; readonly key: Typed }

// The value type exists only in the type the context expects, as TypeScript infers it.
export function compileEmptyMap({ ctx, expected }: Site, node: ts.CallExpression): Typed | undefined {
  return expected?.kind === 'orderedMap' ? { kind: 'emptyMap', type: expected } : reject(ctx, 'S112', node)
}

export function compileGet(site: Site, node: ts.CallExpression): Typed | undefined {
  const keyed = compileKeyed(site, node)
  return keyed === undefined ? undefined : { kind: 'get', type: { kind: 'nullable', inner: keyed.type.value }, map: keyed.map, key: keyed.key }
}

export function compileRemove(site: Site, node: ts.CallExpression): Typed | undefined {
  const keyed = compileKeyed(site, node)
  return keyed === undefined ? undefined : { kind: 'remove', type: keyed.type, map: keyed.map, key: keyed.key }
}

// TypeScript widens V to fit the value, so a value the map's own value type does not hold (a null, a plain bigint
// into a brand) would change the map's type: the AST keeps the map's type and rejects it.
export function compileSet(site: Site, node: ts.CallExpression): Typed | undefined {
  const expected = site.expected?.kind === 'orderedMap' ? site.expected : undefined
  const keyed = compileKeyed(site, node, expected)
  const value = argument(site, node.arguments[2], keyed?.type.value)
  if (keyed === undefined || value === undefined) return undefined
  if (!sameType(join(site.ctx.types, keyed.type.value, value.type), keyed.type.value)) return reject(site.ctx, 'S112', node)
  return { kind: 'set', type: keyed.type, map: keyed.map, key: keyed.key, value }
}

export function compileSize(site: Site, node: ts.CallExpression): Typed | undefined {
  const map = argument(site, node.arguments[0])
  if (map === undefined) return undefined
  return map.type.kind === 'orderedMap' ? { kind: 'size', type: INT, map } : reject(site.ctx, 'S112', node)
}

export function compileEntries(site: Site, node: ts.CallExpression): Typed | undefined {
  const map = argument(site, node.arguments[0])
  if (map === undefined) return undefined
  if (map.type.kind !== 'orderedMap') return reject(site.ctx, 'S112', node)
  return { kind: 'entries', type: { kind: 'array', element: { kind: 'entry', value: map.type.value } }, map }
}

export function compileEntryField(site: Site, node: ts.PropertyAccessExpression): Typed | undefined {
  const record = argument(site, node.expression)
  if (record === undefined) return undefined
  if (record.type.kind !== 'entry') return reject(site.ctx, 'S112', node)
  const name = node.name.text
  if (name === 'key') return { kind: 'field', type: INT, record, name }
  return name === 'value' ? { kind: 'field', type: record.type.value, record, name } : reject(site.ctx, 'S112', node)
}

function compileKeyed(site: Site, node: ts.CallExpression, expected?: MapType): Keyed | undefined {
  const [mapNode, keyNode] = node.arguments
  const map = argument(site, mapNode, expected)
  const key = argument(site, keyNode, INT)
  if (map === undefined || key === undefined) return undefined
  if (map.type.kind !== 'orderedMap' || !isInt(site.ctx.types, key.type)) return reject(site.ctx, 'S112', node)
  return { map, type: map.type, key }
}
