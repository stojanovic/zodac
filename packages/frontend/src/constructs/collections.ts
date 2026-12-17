import { ts } from '../checker.ts'
import { bind, declareLocal, reject, type Site } from '../context.ts'
import { BOOL, INT, isInt, sameType, type Type, type Typed } from '../typed.ts'
import { type ItemCallback, itemCallback } from './fold.ts'

type CallbackBody = { readonly callback: ItemCallback; readonly element: Type | undefined; readonly expected: Type | undefined }

// Undefined when the method was rejected; `array` is undefined when the receiver failed with its own report.
type MethodReceiver = { readonly array: Typed | undefined }

type ItemMethod = { readonly array: Typed; readonly item: string; readonly body: Typed }

export function argument(site: Site, node: ts.Expression | undefined, expected?: Type): Typed | undefined {
  return node === undefined ? undefined : site.ctx.compile.expr({ ...site, expected }, node)
}

export function compileMap(site: Site, node: ts.CallExpression): Typed | undefined {
  const expected = site.expected?.kind === 'array' ? site.expected.element : undefined
  const method = compileItemMethod(site, node, expected)
  return method === undefined ? undefined : { kind: 'map', type: { kind: 'array', element: method.body.type }, ...method }
}

export function compileFilter(site: Site, node: ts.CallExpression): Typed | undefined {
  const method = compileItemMethod(site, node, BOOL)
  if (method === undefined) return undefined
  return method.body.type.kind === 'bool' ? { kind: 'filter', type: method.array.type, ...method } : reject(site.ctx, 'S106', node)
}

// JavaScript appends an argument that is not an array as one element, so only one array of the same type is a concat.
export function compileConcat(site: Site, node: ts.CallExpression): Typed | undefined {
  const receiver = methodReceiver(site, node)
  if (receiver === undefined) return undefined
  const [rightNode, ...extra] = node.arguments
  if (rightNode === undefined || extra.length > 0) return reject(site.ctx, 'S112', node)
  const left = receiver.array
  const right = argument(site, rightNode, left?.type)
  if (left === undefined || right === undefined) return undefined
  return sameType(left.type, right.type) ? { kind: 'concat', type: left.type, left, right } : reject(site.ctx, 'S112', node)
}

// No subset record has a field named length, a reserved name, so a .length that type-checks reads an array's JavaScript length.
export function compileRawLength(site: Site, node: ts.PropertyAccessExpression): Typed | undefined {
  return argument(site, node.expression) === undefined ? undefined : reject(site.ctx, 'S127', node)
}

// S127's rewrite names the array wrappers, so it applies only to an array; any other `x[i]` is outside the subset.
export function compileElementAccess(site: Site, node: ts.ElementAccessExpression): Typed | undefined {
  const receiver = argument(site, node.expression)
  if (receiver === undefined) return undefined
  return reject(site.ctx, receiver.type.kind === 'array' ? 'S127' : 'S112', node)
}

export function compileLength(site: Site, node: ts.CallExpression): Typed | undefined {
  const array = argument(site, node.arguments[0])
  if (array === undefined) return undefined
  return array.type.kind === 'array' ? { kind: 'length', type: INT, array } : reject(site.ctx, 'S112', node)
}

// A nullable element would make an index out of range and a stored null the same value.
export function compileElementAt(site: Site, node: ts.CallExpression): Typed | undefined {
  const [arrayNode, indexNode] = node.arguments
  const array = argument(site, arrayNode)
  const index = argument(site, indexNode, INT)
  if (array === undefined || index === undefined) return undefined
  const element = elementOf(array)
  if (element === undefined || element.kind === 'nullable' || !isInt(index.type)) return reject(site.ctx, 'S112', node)
  return { kind: 'elementAt', type: { kind: 'nullable', inner: element }, array, index }
}

export function compileSlice(site: Site, node: ts.CallExpression): Typed | undefined {
  const [arrayNode, startNode, endNode] = node.arguments
  const array = argument(site, arrayNode)
  const start = argument(site, startNode, INT)
  const end = argument(site, endNode, INT)
  if (array === undefined || start === undefined || end === undefined) return undefined
  if (array.type.kind !== 'array' || !isInt(start.type) || !isInt(end.type)) return reject(site.ctx, 'S112', node)
  return { kind: 'slice', type: array.type, array, start, end }
}

export function compileRange(site: Site, node: ts.CallExpression): Typed | undefined {
  const [startNode, endNode] = node.arguments
  const start = argument(site, startNode, INT)
  const end = argument(site, endNode, INT)
  if (start === undefined || end === undefined) return undefined
  if (!isInt(start.type) || !isInt(end.type)) return reject(site.ctx, 'S112', node)
  return { kind: 'range', type: { kind: 'array', element: INT }, start, end }
}

export function compileSortBy(site: Site, node: ts.CallExpression): Typed | undefined {
  const [arrayNode, keyNode] = node.arguments
  const callback = itemCallback(keyNode)
  if (callback === undefined) return reject(site.ctx, 'S108', node)
  const array = argument(site, arrayNode)
  if (array !== undefined && array.type.kind !== 'array') return reject(site.ctx, 'S112', node)
  const key = compileCallback(site, { callback, element: array === undefined ? undefined : elementOf(array), expected: INT })
  if (array === undefined || key === undefined) return undefined
  return isInt(key.type) ? { kind: 'sortBy', type: array.type, array, item: callback.item.text, key } : reject(site.ctx, 'S112', node)
}

// The right operand takes the left one's type as expected, so equals(x, null) types the null as x's nullable.
export function compileEquals(site: Site, node: ts.CallExpression): Typed | undefined {
  const [leftNode, rightNode] = node.arguments
  const left = argument(site, leftNode)
  const right = argument(site, rightNode, left?.type)
  if (left === undefined || right === undefined) return undefined
  return sameType(left.type, right.type) ? { kind: 'equals', type: BOOL, operands: left.type, left, right } : reject(site.ctx, 'S112', node)
}

function compileItemMethod(site: Site, node: ts.CallExpression, expected: Type | undefined): ItemMethod | undefined {
  const [callbackNode, ...extra] = node.arguments
  const callback = itemCallback(callbackNode)
  if (callback === undefined || extra.length > 0) return reject(site.ctx, 'S108', node)
  const receiver = methodReceiver(site, node)
  if (receiver === undefined) return undefined
  const { array } = receiver
  const body = compileCallback(site, { callback, element: array === undefined ? undefined : elementOf(array), expected })
  return array === undefined || body === undefined ? undefined : { array, item: callback.item.text, body }
}

function methodReceiver(site: Site, node: ts.CallExpression): MethodReceiver | undefined {
  if (!ts.isPropertyAccessExpression(node.expression)) return reject(site.ctx, 'S108', node)
  const array = argument(site, node.expression.expression)
  return array !== undefined && array.type.kind !== 'array' ? reject(site.ctx, 'S108', node) : { array }
}

function compileCallback(site: Site, { callback, element, expected }: CallbackBody): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const outer = { ctx, scope, narrowings }
  const named = declareLocal(outer, callback.item)
  const bodySite = { ...bind(outer, callback.item.text, element), expected }
  const body = ts.isBlock(callback.body) ? ctx.compile.block(bodySite, callback.body) : ctx.compile.expr(bodySite, callback.body)
  return named ? body : undefined
}

function elementOf(array: Typed): Type | undefined {
  return array.type.kind === 'array' ? array.type.element : undefined
}
