import { ts } from '../checker.ts'
import { bind, type Context, declareLocal, reject, type Site } from '../context.ts'
import { BOOL, INT, instantiate, isInt, isText, letIn, mentions, parts, sameType, type Type, type Typed } from '../typed.ts'
import { applyCallback, type CallArguments, type Callback } from './fold.ts'

type CallbackBody = { readonly callback: Callback | undefined; readonly element: Type | undefined; readonly expected: Type | undefined }

type ItemBody = { readonly item: string; readonly body: Typed }

type ItemMethod = { readonly array: Typed; readonly item: string; readonly body: Typed }

export function argument(site: Site, node: ts.Expression | undefined, expected?: Type): Typed | undefined {
  return node === undefined ? undefined : site.ctx.compile.expr({ ...site, expected }, node)
}

export function compileMap(site: Site, _node: ts.CallExpression, args: CallArguments): Typed | undefined {
  const expected = site.expected?.kind === 'array' ? site.expected.element : undefined
  const method = compileItemMethod(site, args, expected)
  return method === undefined ? undefined : { kind: 'map', type: { kind: 'array', element: method.body.type }, ...method }
}

// `xs.includes(v)` as `xs.some((x) => x === v)`, with v bound before the list is read. JavaScript finds a record by reference and has
// no null in these lists to find, so the items are the values === compares.
export function compileIncludes(site: Site, node: ts.CallExpression, { receiver: array }: CallArguments): Typed | undefined {
  const { types } = site.ctx
  const element = array === undefined ? undefined : elementOf(array)
  const value = argument(site, node.arguments[0], element)
  if (array === undefined || element === undefined || value === undefined) return undefined
  const ints = isInt(types, element) && isInt(types, value.type)
  const comparable = ints || element.kind === 'bool' || isText(types, element)
  if (!comparable) return reject(site.ctx, 'S107', node)
  if (!ints && !sameType(element, value.type)) return reject(site.ctx, 'S140', node)
  const item = 'includes__item'
  const name = 'includes__value'
  const held = value.kind === 'var' || value.kind === 'int' || value.kind === 'bool' || value.kind === 'str'
  const right: Typed = held ? value : { kind: 'var', type: value.type, name }
  const body: Typed = { kind: 'cmp', type: BOOL, op: 'eq', left: { kind: 'var', type: element, name: item }, right }
  const found: Typed = { kind: 'some', type: BOOL, array, item, body }
  return held ? found : letIn(value.type, { name, value, body: found })
}

export function compileFilter(site: Site, node: ts.CallExpression, args: CallArguments): Typed | undefined {
  const method = compileItemMethod(site, args, BOOL)
  if (method === undefined) return undefined
  return method.body.type.kind === 'bool' ? { kind: 'filter', type: method.array.type, ...method } : reject(site.ctx, 'S106', node)
}

export function compileEvery(site: Site, node: ts.CallExpression, args: CallArguments): Typed | undefined {
  return compileQuantifier(site, node, { kind: 'every', args })
}

export function compileSome(site: Site, node: ts.CallExpression, args: CallArguments): Typed | undefined {
  return compileQuantifier(site, node, { kind: 'some', args })
}

function compileQuantifier(
  site: Site,
  node: ts.CallExpression,
  { kind, args }: { readonly kind: 'every' | 'some'; readonly args: CallArguments },
): Typed | undefined {
  const method = compileItemMethod(site, args, BOOL)
  if (method === undefined) return undefined
  return method.body.type.kind === 'bool' ? { kind, type: BOOL, ...method } : reject(site.ctx, 'S106', node)
}

// The expected type, when it is a nullable uncons, gives the array its element type, so `uncons([])` still has one.
export function compileUncons(site: Site, node: ts.CallExpression): Typed | undefined {
  const inner = site.expected?.kind === 'nullable' ? site.expected.inner : undefined
  const array = argument(site, node.arguments[0], inner?.kind === 'uncons' ? { kind: 'array', element: inner.element } : undefined)
  if (array === undefined) return undefined
  if (array.type.kind !== 'array') return reject(site.ctx, 'S112', node)
  return { kind: 'uncons', type: { kind: 'nullable', inner: { kind: 'uncons', element: array.type.element } }, array }
}

export function compileMin(site: Site, node: ts.CallExpression): Typed | undefined {
  return compileExtremum(site, node, 'min')
}

export function compileMax(site: Site, node: ts.CallExpression): Typed | undefined {
  return compileExtremum(site, node, 'max')
}

function compileExtremum(site: Site, node: ts.CallExpression, op: 'min' | 'max'): Typed | undefined {
  const [leftNode, rightNode] = node.arguments
  const left = argument(site, leftNode, INT)
  const right = argument(site, rightNode, INT)
  if (left === undefined || right === undefined) return undefined
  const ints = isInt(site.ctx.types, left.type) && isInt(site.ctx.types, right.type)
  return ints ? { kind: 'bin', type: INT, op, left, right } : reject(site.ctx, 'S112', node)
}

// Each run of plain items is one `array`, and the runs and spread arrays are joined left to right by `concat`. The element type is
// the expected one, or else the first item's; Lean has no subtyping, so every spread must have
// exactly that type. An item may also be the T of an expected T | null, which the renderer writes as some.
export function compileArrayLiteral(site: Site, node: ts.ArrayLiteralExpression): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const expected = site.expected?.kind === 'nullable' ? site.expected.inner : site.expected
  let array: Type | undefined = expected?.kind === 'array' ? expected : undefined
  const parts = node.elements.map((element) => {
    if (ts.isOmittedExpression(element)) return reject(ctx, 'S112', element)
    const spread = ts.isSpreadElement(element)
    const item = array?.kind === 'array' ? array.element : undefined
    const value = ctx.compile.expr({ ctx, scope, narrowings, expected: spread ? array : item }, spread ? element.expression : element)
    if (value !== undefined) array ??= spread ? value.type : { kind: 'array', element: value.type }
    return value === undefined ? undefined : { spread, value }
  })
  const compiled = parts.filter((part) => part !== undefined)
  if (compiled.length !== parts.length) return undefined
  const type = array
  if (type?.kind !== 'array') return reject(ctx, 'S112', node)
  const { element } = type
  const isItem = (item: Type) => sameType(item, element) || (element.kind === 'nullable' && sameType(item, element.inner))
  const fits = compiled.every(({ spread, value }) => (spread ? sameType(value.type, type) : isItem(value.type)))
  if (!fits) return reject(ctx, 'S112', node)
  const segments: Typed[] = []
  let run: Typed[] = []
  for (const { spread, value } of compiled) {
    if (!spread) {
      run.push(value)
      continue
    }
    if (run.length > 0) segments.push({ kind: 'array', type, items: run })
    run = []
    segments.push(value)
  }
  if (run.length > 0 || segments.length === 0) segments.push({ kind: 'array', type, items: run })
  const [first, ...rest] = segments
  return first === undefined ? undefined : rest.reduce<Typed>((left, right) => ({ kind: 'concat', type, left, right }), first)
}

// JavaScript appends an argument that is not an array as one element, so only one array of the same type is a concat.
export function compileConcat(site: Site, node: ts.CallExpression, { receiver: left }: CallArguments): Typed | undefined {
  const right = argument(site, node.arguments[0], left?.type)
  if (left === undefined || right === undefined) return undefined
  return sameType(left.type, right.type) ? { kind: 'concat', type: left.type, left, right } : reject(site.ctx, 'S112', node)
}

// No subset record has a field named length, a reserved name, so a .length that type-checks reads an array's JavaScript length.
export function compileRawLength(site: Site, node: ts.PropertyAccessExpression): Typed | undefined {
  const receiver = argument(site, node.expression)
  if (receiver === undefined) return undefined
  return reject(site.ctx, isText(site.ctx.types, receiver.type) ? 'S115' : 'S127', node)
}

// S127's rewrite names the array wrappers, so it applies only to an array; any other `x[i]` is outside the subset.
export function compileElementAccess(site: Site, node: ts.ElementAccessExpression): Typed | undefined {
  const receiver = argument(site, node.expression)
  if (receiver === undefined) return undefined
  if (isText(site.ctx.types, receiver.type)) return reject(site.ctx, 'S115', node)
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
  if (element === undefined || element.kind === 'nullable' || !isInt(site.ctx.types, index.type)) return reject(site.ctx, 'S112', node)
  return { kind: 'elementAt', type: { kind: 'nullable', inner: element }, array, index }
}

export function compileSlice(site: Site, node: ts.CallExpression): Typed | undefined {
  const [arrayNode, startNode, endNode] = node.arguments
  const array = argument(site, arrayNode)
  const start = argument(site, startNode, INT)
  const end = argument(site, endNode, INT)
  if (array === undefined || start === undefined || end === undefined) return undefined
  if (array.type.kind !== 'array' || !isInt(site.ctx.types, start.type) || !isInt(site.ctx.types, end.type)) return reject(site.ctx, 'S112', node)
  return { kind: 'slice', type: array.type, array, start, end }
}

export function compileRange(site: Site, node: ts.CallExpression): Typed | undefined {
  const [startNode, endNode] = node.arguments
  const start = argument(site, startNode, INT)
  const end = argument(site, endNode, INT)
  if (start === undefined || end === undefined) return undefined
  if (!isInt(site.ctx.types, start.type) || !isInt(site.ctx.types, end.type)) return reject(site.ctx, 'S112', node)
  return { kind: 'range', type: { kind: 'array', element: INT }, start, end }
}

export function compileSortBy(site: Site, node: ts.CallExpression, { callbacks }: CallArguments): Typed | undefined {
  const array = argument(site, node.arguments[0])
  if (array !== undefined && array.type.kind !== 'array') return reject(site.ctx, 'S112', node)
  const key = compileCallback(site, { callback: callbacks[0], element: array === undefined ? undefined : elementOf(array), expected: INT })
  if (array === undefined || key === undefined) return undefined
  if (!isInt(site.ctx.types, key.body.type)) return reject(site.ctx, 'S112', node)
  return { kind: 'sortBy', type: array.type, array, item: key.item, key: key.body }
}

// The right operand takes the left one's type as expected, so equals(x, null) types the null as x's nullable. Lean decides
// equality of neither a function nor a value of an unbounded type parameter.
export function compileEquals(site: Site, node: ts.CallExpression): Typed | undefined {
  const [leftNode, rightNode] = node.arguments
  const left = argument(site, leftNode)
  const right = argument(site, rightNode, left?.type)
  if (left === undefined || right === undefined) return undefined
  const comparable = decidable(site.ctx, left.type, new Set())
  return comparable && sameType(left.type, right.type) ? { kind: 'equals', type: BOOL, operands: left.type, left, right } : reject(site.ctx, 'S112', node)
}

// `seen` holds the declared types already entered, so each is walked once. A recursive union, anywhere inside, makes the type
// undecidable here: equals on one is outside the subset.
function decidable(ctx: Context, type: Type, seen: Set<string>): boolean {
  if (type.kind === 'function' || type.kind === 'typeVar') return false
  const decl = (type.kind === 'record' || type.kind === 'union') && !seen.has(type.name) ? ctx.types.get(type.name) : undefined
  if (decl !== undefined) seen.add(decl.name)
  if (decl?.kind === 'union' && decl.variants.some((variant) => variant.fields.some((field) => mentions(field.type, decl.name)))) return false
  const fields = decl?.kind === 'record' ? decl.fields : decl?.kind === 'union' ? decl.variants.flatMap((variant) => variant.fields) : []
  const args = type.kind === 'record' || type.kind === 'union' ? type.args : undefined
  const typeParams = decl?.kind === 'record' || decl?.kind === 'union' ? decl.typeParams : undefined
  const inner = [...parts(type), ...fields.map((field) => instantiate(field.type, typeParams, args))]
  return inner.every((part) => decidable(ctx, part, seen))
}

function compileItemMethod(site: Site, { receiver: array, callbacks }: CallArguments, expected: Type | undefined): ItemMethod | undefined {
  const applied = compileCallback(site, { callback: callbacks[0], element: array === undefined ? undefined : elementOf(array), expected })
  return array === undefined || applied === undefined ? undefined : { array, item: applied.item, body: applied.body }
}

// The call table has checked the callback's shape, so a missing one is only possible if the table and handler disagree.
function compileCallback(site: Site, { callback, element, expected }: CallbackBody): ItemBody | undefined {
  if (callback !== undefined && 'value' in callback) {
    const applied = element === undefined ? undefined : applyCallback(site, callback.value, { params: [{ role: 'item', type: element }], result: expected })
    const [item] = applied?.names ?? []
    return applied === undefined || item === undefined ? undefined : { item, body: applied.body }
  }
  const [item] = callback?.params ?? []
  if (callback === undefined || item === undefined) return undefined
  const { ctx, scope, narrowings } = site
  const outer = { ctx, scope, narrowings }
  const named = declareLocal(outer, item)
  const bodySite = { ...bind(outer, item.text, element), expected }
  const body = ts.isBlock(callback.body) ? ctx.compile.block(bodySite, callback.body) : ctx.compile.expr(bodySite, callback.body)
  return named && body !== undefined ? { item: item.text, body } : undefined
}

function elementOf(array: Typed): Type | undefined {
  return array.type.kind === 'array' ? array.type.element : undefined
}
