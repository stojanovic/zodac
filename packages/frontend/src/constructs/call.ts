import type { AstRecursion, AstType } from '../ast.ts'
import { ts } from '../checker.ts'
import { type Context, narrowingOf, type Owner, reject, type Signature, type Site } from '../context.ts'
import type { Detail } from '../diagnostics.ts'
import { isText, sameType, substitute, type Typed, typeVars, unify } from '../typed.ts'
import { compileType } from '../types.ts'
import {
  compileConcat,
  compileElementAt,
  compileEquals,
  compileEvery,
  compileFilter,
  compileIncludes,
  compileLength,
  compileMap,
  compileMax,
  compileMin,
  compileRange,
  compileSlice,
  compileSome,
  compileSortBy,
  compileUncons,
} from './collections.ts'
import { compileDivide, compileNonZero } from './division.ts'
import { type CallArguments, type Callback, compileFold } from './fold.ts'
import { compileEmptyMap, compileEntries, compileGet, compileRemove, compileSet, compileSize } from './ordered-map.ts'
import { fieldType } from './field.ts'
import { stripParens } from './literal.ts'
import { mathCall } from './math.ts'
import { compileErr, compileOk } from './result.ts'
import { variantFieldType } from './union.ts'

type Compile = (site: Site, node: ts.CallExpression, args: CallArguments) => Typed | undefined

type Param = { readonly kind: 'value' } | { readonly kind: 'callback'; readonly params: number }

// A library function is called by its imported name, a method on an array receiver. The arity is the number of params.
export type CallEntry = { readonly kind: 'library' | 'method'; readonly params: readonly Param[]; readonly compile: Compile }

type Listed = { readonly entry: CallEntry; readonly receiver: ts.Expression | undefined }

const VALUE: Param = { kind: 'value' }

const ITEM: Param = { kind: 'callback', params: 1 }

const FOLD: Param = { kind: 'callback', params: 2 }

export const CALLS: ReadonlyMap<string, CallEntry> = new Map<string, CallEntry>([
  ['ok', { kind: 'library', params: [VALUE], compile: compileOk }],
  ['err', { kind: 'library', params: [VALUE], compile: compileErr }],
  ['divide', { kind: 'library', params: [VALUE, VALUE], compile: compileDivide }],
  ['remainder', { kind: 'library', params: [VALUE, VALUE], compile: compileDivide }],
  ['nonZero', { kind: 'library', params: [VALUE], compile: compileNonZero }],
  ['length', { kind: 'library', params: [VALUE], compile: compileLength }],
  ['elementAt', { kind: 'library', params: [VALUE, VALUE], compile: compileElementAt }],
  ['slice', { kind: 'library', params: [VALUE, VALUE, VALUE], compile: compileSlice }],
  ['range', { kind: 'library', params: [VALUE, VALUE], compile: compileRange }],
  ['sortBy', { kind: 'library', params: [VALUE, ITEM], compile: compileSortBy }],
  ['equals', { kind: 'library', params: [VALUE, VALUE], compile: compileEquals }],
  ['emptyMap', { kind: 'library', params: [], compile: compileEmptyMap }],
  ['get', { kind: 'library', params: [VALUE, VALUE], compile: compileGet }],
  ['set', { kind: 'library', params: [VALUE, VALUE, VALUE], compile: compileSet }],
  ['remove', { kind: 'library', params: [VALUE, VALUE], compile: compileRemove }],
  ['size', { kind: 'library', params: [VALUE], compile: compileSize }],
  ['entries', { kind: 'library', params: [VALUE], compile: compileEntries }],
  ['uncons', { kind: 'library', params: [VALUE], compile: compileUncons }],
  ['min', { kind: 'library', params: [VALUE, VALUE], compile: compileMin }],
  ['max', { kind: 'library', params: [VALUE, VALUE], compile: compileMax }],
  ['reduce', { kind: 'method', params: [FOLD, VALUE], compile: compileFold }],
  ['map', { kind: 'method', params: [ITEM], compile: compileMap }],
  ['filter', { kind: 'method', params: [ITEM], compile: compileFilter }],
  ['concat', { kind: 'method', params: [VALUE], compile: compileConcat }],
  ['every', { kind: 'method', params: [ITEM], compile: compileEvery }],
  ['some', { kind: 'method', params: [ITEM], compile: compileSome }],
  ['includes', { kind: 'method', params: [VALUE], compile: compileIncludes }],
])

type SelfCall = { readonly node: ts.CallExpression; readonly candidates: readonly AstRecursion[] }

type Parameter = { readonly name: string; readonly type: AstType | undefined }

// Each self call of a function being compiled, with every parameter it decreases structurally.
const selfCalls = new WeakMap<Owner, SelfCall[]>()

// A name that is no local is a function declared above or imported, and the call is `call`. Any other callee is a function
// value, called with `apply`. A function's own name is registered before its body, so a self call reaches here too; from a
// lifted lambda it would be mutual recursion between the lambda and its parent.
export function compileCall(site: Site, node: ts.CallExpression): Typed | undefined {
  const { ctx } = site
  const callee = node.expression
  if (node.questionDotToken !== undefined || (ts.isPropertyAccessExpression(callee) && callee.questionDotToken !== undefined)) {
    return reject(ctx, 'S105', node)
  }
  // ESTree drops parentheses, so the lint rule sees only a callee starting after its call; both reject it at the call.
  if (ts.isParenthesizedExpression(callee)) return reject(ctx, 'S108', node)
  const receiver = ts.isPropertyAccessExpression(callee) ? callee.expression : undefined
  const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) && ctx.stdlib.has(callee.text) ? callee.text : undefined
  const entry = name === undefined ? undefined : CALLS.get(name)
  if (entry !== undefined && entry.kind === (receiver === undefined ? 'library' : 'method')) return compileListed(site, node, { entry, receiver })
  if (!ts.isIdentifier(callee) || site.scope.has(callee.text)) return compileApply(site, node)
  const signature = ctx.functions.get(callee.text)
  if (signature === undefined) return reject(ctx, 'S108', node)
  const owners = ctx.lifting.owners
  const own = owners.at(-1)
  if (own?.name === callee.text) return recordSelfCall(site, { node, own, signature }) ? compileSelfCall(site, node, signature) : reject(ctx, 'S131', node)
  if (owners.some((owner) => owner.name === callee.text)) return reject(ctx, 'S131', node)
  return compileNamedCall(site, node, signature)
}

// A generic function calls itself at its own type parameters. TypeScript infers them afresh at each call, so `f(n - 1n, [x])`
// in `f<T>` would recurse at T[], over a type that changes from call to call.
function compileSelfCall(site: Site, node: ts.CallExpression, signature: Signature): Typed | undefined {
  if ((signature.typeParams ?? []).length === 0) return compileNamedCall(site, node, signature)
  const typed = compileNamedCall(site, node, { ...signature, typeParams: [] })
  if (typed?.kind !== 'call') return typed
  const fixed = typed.args.every((arg, i) => {
    const param = signature.params[i]
    return param !== undefined && unify(param, arg.type, new Map())
  })
  return fixed ? typed : reject(site.ctx, 'S131', node)
}

function recordSelfCall(site: Site, call: { readonly node: ts.CallExpression; readonly own: Owner; readonly signature: Signature }): boolean {
  const { node, own, signature } = call
  const declaration = ts.findAncestor(node, ts.isFunctionDeclaration)
  const passed = (declaration?.parameters ?? []).filter((param) => param.name.getText() !== 'this')
  const candidates = passed.flatMap((param, i) => {
    const arg = node.arguments[i]
    // A parameter that is taken apart has no name to be smaller than.
    if (arg === undefined || !ts.isIdentifier(param.name)) return []
    const known: Parameter = { name: param.name.text, type: signature.params[i] }
    const kind = decrease(site, arg, known)
    return kind === undefined ? [] : [{ kind, param: known.name }]
  })
  if (candidates.length === 0) return false
  const calls = selfCalls.get(own) ?? []
  selfCalls.set(own, [...calls, { node, candidates }])
  return true
}

// How the argument passed for `param` is smaller than it, so Lean sees the recursion end; undefined when it is not.
function decrease(site: Site, arg: ts.Expression, param: Parameter): AstRecursion['kind'] | undefined {
  const value = stripParens(arg)
  if (param.type === undefined) return undefined
  if (ts.isPropertyAccessExpression(value) && value.questionDotToken === undefined && ts.isIdentifier(value.expression)) {
    if (value.expression.text === param.name && isVariantField(site, value.name.text, { name: param.name, type: param.type })) return 'union'
    if (value.name.text === 'tail' && unconsSource(site, value.expression) === param.name) return 'uncons'
  }
  return param.type.kind === 'int' && isDecrement(site.ctx, value, param.name) && isGuarded(site.ctx, arg, param.name) ? 'countdown' : undefined
}

// `param.field` after a test on param, where each variant it can still hold has the field with param's own union type.
function isVariantField(site: Site, field: string, { name, type }: { readonly name: string; readonly type: AstType }): boolean {
  const narrowing = narrowingOf(site, name)
  if (type.kind !== 'union' || narrowing === undefined) return false
  const declared = variantFieldType(site.ctx, { name, type, narrowing }, field)
  return declared !== undefined && sameType(declared, type)
}

// The array a narrowed `const name = uncons(array)` took apart, when that array is a plain name.
function unconsSource(site: Site, name: ts.Identifier): string | undefined {
  if (site.scope.get(name.text)?.kind !== 'uncons' || !site.ctx.stdlib.has('uncons')) return undefined
  const initializer = constBefore(name, name.text)?.initializer
  const call = initializer === undefined ? undefined : stripParens(initializer)
  if (call === undefined || !ts.isCallExpression(call) || !ts.isIdentifier(call.expression) || call.expression.text !== 'uncons') return undefined
  const [array, ...extra] = call.arguments
  const source = array === undefined ? undefined : stripParens(array)
  return extra.length === 0 && source !== undefined && ts.isIdentifier(source) ? source.text : undefined
}

// No local shadows another, so the first const of that name in a statement list enclosing the node, before it, is the one in scope.
function constBefore(node: ts.Node, name: string): ts.VariableDeclaration | undefined {
  for (let child = node, parent = node.parent; parent !== undefined && !ts.isFunctionDeclaration(parent); child = parent, parent = parent.parent) {
    for (const statement of statementsBefore(parent, child)) {
      const constant = ts.isVariableStatement(statement) && (statement.declarationList.flags & ts.NodeFlags.Const) !== 0
      const declaration = constant
        ? statement.declarationList.declarations.find((candidate) => ts.isIdentifier(candidate.name) && candidate.name.text === name)
        : undefined
      if (declaration !== undefined) return declaration
    }
  }
  return undefined
}

function statementsBefore(parent: ts.Node, child: ts.Node): readonly ts.Statement[] {
  const statements = ts.isBlock(parent) || ts.isCaseClause(parent) || ts.isDefaultClause(parent) ? parent.statements : []
  const index = statements.findIndex((statement) => statement === child)
  return index < 0 ? [] : statements.slice(0, index)
}

function isDecrement(ctx: Context, value: ts.Expression, param: string): boolean {
  if (!ts.isBinaryExpression(value) || value.operatorToken.kind !== ts.SyntaxKind.MinusToken) return false
  const left = stripParens(value.left)
  return ts.isIdentifier(left) && left.text === param && literalValue(ctx, value.right) === 1n
}

// In the else branch of `if (param <= c)` or `param <= c ? … : …`, or after an `if (param <= c)` whose then branch returns, with c ≥ 0:
// there param ≥ 1, so param - 1n is a smaller natural number.
function isGuarded(ctx: Context, node: ts.Node, param: string): boolean {
  for (let child = node, parent = node.parent; parent !== undefined && !ts.isFunctionDeclaration(parent); child = parent, parent = parent.parent) {
    if (ts.isIfStatement(parent) && parent.elseStatement === child && isGuard(ctx, parent.expression, param)) return true
    if (ts.isConditionalExpression(parent) && parent.whenFalse === child && isGuard(ctx, parent.condition, param)) return true
    const guards = statementsBefore(parent, child).filter(
      (statement) =>
        ts.isIfStatement(statement) &&
        statement.elseStatement === undefined &&
        isGuard(ctx, statement.expression, param) &&
        alwaysReturns(statement.thenStatement),
    )
    if (guards.length > 0) return true
  }
  return false
}

function isGuard(ctx: Context, condition: ts.Expression, param: string): boolean {
  const test = stripParens(condition)
  if (!ts.isBinaryExpression(test) || test.operatorToken.kind !== ts.SyntaxKind.LessThanEqualsToken) return false
  const left = stripParens(test.left)
  const bound = literalValue(ctx, test.right)
  return ts.isIdentifier(left) && left.text === param && bound !== undefined && bound >= 0n
}

function alwaysReturns(statement: ts.Statement): boolean {
  if (ts.isReturnStatement(statement)) return true
  if (ts.isBlock(statement)) {
    const last = statement.statements.at(-1)
    return last !== undefined && alwaysReturns(last)
  }
  return (
    ts.isIfStatement(statement) && statement.elseStatement !== undefined && alwaysReturns(statement.thenStatement) && alwaysReturns(statement.elseStatement)
  )
}

function literalValue(ctx: Context, node: ts.Expression): bigint | undefined {
  const value = stripParens(node)
  const constant = ts.isIdentifier(value) ? ctx.constants.get(value.text) : undefined
  if (constant?.kind === 'int') return BigInt(constant.value)
  return ts.isBigIntLiteral(value) ? BigInt(value.text.slice(0, -1).replaceAll('_', '')) : undefined
}

// The one parameter every self call decreases in one way, the first in parameter order if several are; S131 at the first call
// that shares none with the calls before it. `recursion` is undefined for a function that never calls itself.
export function recursionOf(ctx: Context, own: Owner): { readonly ok: boolean; readonly recursion?: AstRecursion } {
  let common: readonly AstRecursion[] | undefined
  for (const call of selfCalls.get(own) ?? []) {
    const shared = (common ?? call.candidates).filter((kept) => call.candidates.some((other) => other.kind === kept.kind && other.param === kept.param))
    if (shared.length === 0) {
      reject(ctx, 'S131', call.node)
      return { ok: false }
    }
    common = shared
  }
  const [recursion] = common ?? []
  return recursion === undefined ? { ok: true } : { ok: true, recursion }
}

// A generic function's type arguments are the written ones, or else found by matching each parameter type with its argument's
// type, left to right, and the result type with the expected one. An argument is compiled against its parameter type once that
// type's variables are known, so a literal or an arrow gets its type from it.
function compileNamedCall(site: Site, node: ts.CallExpression, signature: Signature): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const typeParams = signature.typeParams ?? []
  const bindings = new Map<string, AstType | undefined>(typeParams.map((param) => [param, undefined]))
  const written = (node.typeArguments ?? []).map((arg) => compileType(ctx, arg))
  for (const [i, type] of written.entries()) bindings.set(typeParams[i] ?? '', type)
  let consistent = written.length === 0 || written.length === typeParams.length
  const args = node.arguments.map((arg, i) => {
    const param = signature.params[i]
    const typed = ctx.compile.expr({ ctx, scope, narrowings, expected: param === undefined ? undefined : closed(param, bindings) }, arg)
    if (typeParams.length > 0 && typed !== undefined && param !== undefined && !unify(param, typed.type, bindings)) consistent = false
    return typed
  })
  const compiled = args.filter((arg) => arg !== undefined)
  if (signature.result === undefined || compiled.length !== args.length || written.includes(undefined)) return undefined
  const unbound = (): boolean => [...bindings.values()].includes(undefined)
  if (unbound() && site.expected !== undefined) unify(signature.result, site.expected, bindings)
  if (!consistent || unbound()) return reject(ctx, 'S112', node)
  const fn = ts.isIdentifier(node.expression) ? node.expression.text : ''
  return { kind: 'call', type: closed(signature.result, bindings) ?? signature.result, fn, args: compiled }
}

// The type with its type variables replaced, or undefined while one of them is still unknown.
function closed(type: AstType, bindings: ReadonlyMap<string, AstType | undefined>): AstType | undefined {
  const known = new Map<string, AstType>()
  for (const [name, bound] of bindings) if (bound !== undefined) known.set(name, bound)
  return typeVars(type).some((name) => bindings.has(name) && !known.has(name)) ? undefined : substitute(type, known)
}

// The argument count is checked here, as a spread argument passes TypeScript's count with another number of written arguments.
function compileApply(site: Site, node: ts.CallExpression): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const callee = node.expression
  const math = scope.has('Math') ? undefined : mathCall(node)
  if (math !== undefined) return reject(ctx, { code: 'S108', detail: math }, node)
  const fn = ts.isPropertyAccessExpression(callee) ? compileMemberCallee(site, callee) : ctx.compile.expr({ ctx, scope, narrowings }, callee)
  if (fn === undefined) return undefined
  if (fn.type.kind !== 'function') {
    const method = fn.type.kind === 'array' && ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : undefined
    return reject(ctx, isText(ctx.types, fn.type) ? 'S115' : { code: 'S108', detail: otherMethod(method, node.arguments) }, node)
  }
  const { params, result } = fn.type
  if (node.arguments.length !== params.length) return reject(ctx, 'S112', node)
  const args = node.arguments.map((arg, i) => ctx.compile.expr({ ctx, scope, narrowings, expected: params[i] }, arg))
  const compiled = args.filter((arg) => arg !== undefined)
  return compiled.length === args.length ? { kind: 'apply', type: result, fn, args: compiled } : undefined
}

// `r.f(...)`: the field f of the record r. For any other receiver, or a name r has no field for, the result is r itself, which
// is no function, so the call is S108 as a method outside the call table.
function compileMemberCallee(site: Site, callee: ts.PropertyAccessExpression): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const record = ctx.compile.expr({ ctx, scope, narrowings }, callee.expression)
  const type = record?.type.kind === 'record' ? fieldType(ctx, record.type, callee.name.text) : undefined
  return record === undefined || type === undefined ? record : { kind: 'field', type, record, name: callee.name.text }
}

// A library call's count is checked first, a method's callbacks before its receiver, and concat's count after its receiver.
function compileListed(site: Site, node: ts.CallExpression, { entry, receiver }: Listed): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const counted = node.arguments.length === entry.params.length
  // A spread tuple passes TypeScript's count with another number of written arguments, and the handlers read them by position.
  if (receiver === undefined && !counted) return reject(ctx, 'S112', node)
  const callbacks = callbacksOf(entry.params, node.arguments)
  const takesCallback = entry.params.some((param) => param.kind === 'callback')
  const method = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : undefined
  if (callbacks === undefined || (takesCallback && !counted)) return reject(ctx, { code: 'S108', detail: otherMethod(method, node.arguments) }, node)
  const array = receiver === undefined ? undefined : ctx.compile.expr({ ctx, scope, narrowings }, receiver)
  // The same method name on a value that is not an array is not one of these methods.
  if (array !== undefined && array.type.kind !== 'array') return reject(ctx, isText(ctx.types, array.type) ? 'S115' : 'S108', node)
  if (!counted) return reject(ctx, 'S112', node)
  return entry.compile(site, node, { receiver: array, callbacks })
}

// Undefined when an argument in a callback position is an arrow that is not an inline arrow with that many plain parameters.
// Any other expression there is a function value, which the handler binds and applies.
function callbacksOf(params: readonly Param[], args: readonly ts.Expression[]): readonly Callback[] | undefined {
  const callbacks: Callback[] = []
  for (const [i, param] of params.entries()) {
    if (param.kind !== 'callback') continue
    const arg = args[i]
    const callback = arg === undefined ? undefined : ts.isArrowFunction(arg) ? inlineArrow(arg, param.params) : { value: arg }
    if (callback === undefined) return undefined
    callbacks.push(callback)
  }
  return callbacks
}

// A type predicate would give the result a narrower TypeScript type than the element type the AST keeps.
function inlineArrow(node: ts.Expression, count: number): Callback | undefined {
  if (!ts.isArrowFunction(node) || node.modifiers !== undefined || node.typeParameters !== undefined) return undefined
  if (node.type !== undefined && ts.isTypePredicateNode(node.type)) return undefined
  const params = node.parameters.map(plainTarget).filter((param) => param !== undefined)
  return params.length === count && node.parameters.length === count ? { params, body: node.body } : undefined
}

function plainTarget(param: ts.ParameterDeclaration): ts.BindingName | undefined {
  const plain = param.dotDotDotToken === undefined && param.questionToken === undefined && param.initializer === undefined
  return plain ? param.name : undefined
}

/** What to write for the methods people reach for that are not in the call table, and for `reduce` with an index. */
function otherMethod(name: string | undefined, args: readonly ts.Expression[]): Detail | undefined {
  const [callback] = args
  if (name === 'sort' || name === 'toSorted') {
    return {
      reason: 'A comparison function can put items in an order that depends on the engine.',
      rewrite:
        'Sort by a whole number with sortBy(xs, (x) => x.day) from @zodac/stdlib, which keeps the order of equal items. For the other direction, negate it.',
    }
  }
  if (name === 'forEach') {
    return {
      reason: 'forEach gives nothing back, and a theorem file only calculates results.',
      rewrite: 'Use a for...of loop that updates a let, or map or reduce.',
    }
  }
  const takesIndex = callback !== undefined && ts.isArrowFunction(callback) && callback.parameters.length > (name === 'reduce' ? 2 : 1)
  if (!takesIndex || name === undefined || !['map', 'filter', 'reduce', 'some', 'every'].includes(name)) return undefined
  return {
    reason: 'A callback gets the item, and not its place in the list.',
    rewrite: 'Count in a for...of loop with a let of its own, or go through range(0n, length(xs)) and read each item with elementAt.',
  }
}
