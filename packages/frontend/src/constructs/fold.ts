import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { letIn, sameType, type Type, type Typed } from '../typed.ts'
import { compileType } from '../types.ts'
import { bindTarget, enclose } from './pattern.ts'

// An inline arrow whose parameters are plain names or patterns, as many as the call table asks for, or any other expression passed
// as the callback: a function value.
export type Callback = { readonly params: readonly ts.BindingName[]; readonly body: ts.ConciseBody } | { readonly value: ts.Expression }

// The arguments compileCall has checked against the call table. `receiver` is a method's array, undefined for a library
// function or for a receiver that failed with its own report.
export type CallArguments = { readonly receiver: Typed | undefined; readonly callbacks: readonly Callback[] }

// The parameters the combinator passes, each with the name its generated binder gets, and the result it needs, when known.
type Passed = { readonly params: readonly { readonly role: 'acc' | 'item'; readonly type: Type }[]; readonly result: Type | undefined }

export type Applied = { readonly names: readonly string[]; readonly body: Typed }

export function compileFold(site: Site, node: ts.CallExpression, { receiver: array, callbacks }: CallArguments): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const [callback] = callbacks
  const init = node.arguments[1]
  if (callback === undefined || init === undefined) return undefined
  const outer = { ctx, scope, narrowings }
  // As in TypeScript, the accumulator type is the written type argument, or else the type of the init on its own.
  const [typeArgument] = node.typeArguments ?? []
  const declared = typeArgument === undefined ? undefined : compileType(ctx, typeArgument)
  const start = ctx.compile.expr({ ...outer, expected: declared }, init)
  const accType = typeArgument === undefined && start !== undefined ? start.type : declared
  const initial = start === undefined || accType === undefined ? undefined : widened(start, accType)
  const element = array?.type.kind === 'array' ? array.type.element : undefined
  if ('value' in callback) {
    const params: Passed['params'] | undefined =
      accType === undefined || element === undefined
        ? undefined
        : [
            { role: 'acc', type: accType },
            { role: 'item', type: element },
          ]
    const applied = params === undefined ? undefined : applyCallback(site, callback.value, { params, result: accType })
    const [acc, item] = applied?.names ?? []
    if (array === undefined || initial === undefined || accType === undefined || applied === undefined || acc === undefined || item === undefined)
      return undefined
    return { kind: 'fold', type: accType, array, init: initial, acc, item, body: applied.body }
  }
  const [acc, item] = callback.params
  if (acc === undefined || item === undefined) return undefined
  const accTarget = bindTarget(outer, acc, { type: accType, generated: 'acc__fields' })
  const itemTarget = bindTarget(accTarget.site, item, { type: element, generated: 'item__fields' })
  const bodySite = { ...itemTarget.site, expected: accType }
  const inside = ts.isBlock(callback.body) ? ctx.compile.block(bodySite, callback.body) : ctx.compile.expr(bodySite, callback.body)
  const body = enclose([...accTarget.bindings, ...itemTarget.bindings], inside)
  if (array === undefined || initial === undefined || accType === undefined || !accTarget.accepted || !itemTarget.accepted || body === undefined)
    return undefined
  return { kind: 'fold', type: accType, array, init: initial, acc: accTarget.name, item: itemTarget.name, body }
}

// The fold's type is read off its init, so an init of a narrower type is bound at the accumulator's: `reduce<T | null>(f, t)`.
function widened(init: Typed, type: Type): Typed {
  return sameType(init.type, type) ? init : letIn(type, { name: 'init__fold', value: init, body: { kind: 'var', type, name: 'init__fold' } })
}

// JavaScript evaluates a callback expression once, before iterating, so it is bound once to callback__<N> around the expression
// the call sits in, and the body applies it to generated binders. N counts the function's callbacks; a node compiled twice keeps its N.
export function applyCallback(site: Site, value: ts.Expression, passed: Passed): Applied | undefined {
  const { ctx, scope, narrowings } = site
  const known: Type | undefined =
    passed.result === undefined ? undefined : { kind: 'function', params: passed.params.map((param) => param.type), result: passed.result }
  const fn = ctx.compile.expr({ ctx, scope, narrowings, expected: known }, value)
  if (fn === undefined) return undefined
  if (fn.type.kind !== 'function' || fn.type.params.length !== passed.params.length) return reject(ctx, 'S108', value)
  const { params, result } = fn.type
  const owner = ctx.lifting.owners.at(-1)
  const frame = ctx.lifting.frames.at(-1)
  // The binding must land in the frame of the call itself, or its value could read a name the let does not see.
  const placed = frame !== undefined && frame.scope === scope && frame.narrowings === narrowings
  // Lean has no subtyping, so a function over a wider parameter type than the combinator passes would not apply.
  if (owner === undefined || frame === undefined || !placed || !params.every((param, i) => sameTypeAt(param, passed, i))) return reject(ctx, 'S112', value)
  const n = ctx.lifting.callbacks.get(value) ?? ++owner.callbacks
  ctx.lifting.callbacks.set(value, n)
  const callback = `callback__${n}`
  frame.bindings.push({ name: callback, value: fn })
  const names = passed.params.map((param) => `${param.role}__${n}`)
  const args = passed.params.map((param, i): Typed => ({ kind: 'var', type: param.type, name: names[i] ?? '' }))
  return { names, body: { kind: 'apply', type: result, fn: { kind: 'var', type: fn.type, name: callback }, args } }
}

function sameTypeAt(param: Type, passed: Passed, i: number): boolean {
  const given = passed.params[i]
  return given !== undefined && sameType(param, given.type)
}
