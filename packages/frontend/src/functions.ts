import type { AstParam, AstType } from './ast.ts'
import { ts } from './checker.ts'
import { brandConstructor, compileConstructor } from './constructs/brand.ts'
import { recursionOf } from './constructs/call.ts'
import { enclose, openParams, patternNames } from './constructs/pattern.ts'
import { type Context, declareName, EMPTY_NARROWINGS, EMPTY_SCOPE, onlyExported, type Owner, reject } from './context.ts'
import { compileBlock } from './statements.ts'
import type { TypedFunction } from './typed.ts'
import { compileType, compileTypeParams } from './types.ts'

// The lambdas lifted while compiling the function are left in ctx.lifting.lifted, for the caller to list before it. The signature
// is registered before the body, so a self call compiles; a call to a function declared later stays S108.
export function compileFunction(ctx: Context, node: ts.FunctionDeclaration): TypedFunction | undefined {
  if (node.name === undefined || node.body === undefined) return reject(ctx, 'S112', node)
  const name = node.name.text
  const named = declareName(ctx, EMPTY_SCOPE, node.name)
  ctx.globals.add(name)
  const shaped = node.asteriskToken === undefined && onlyExported(node)
  if (!shaped) reject(ctx, 'S112', node)
  const typeParams = compileTypeParams(ctx, node.typeParameters)
  const scope = new Map<string, AstType | undefined>()
  const patterns = patternNames(node, ctx.globals)
  const params = node.parameters.map((param, i) => compileParam(ctx, scope, { param, name: patterns[i] ?? param.name.getText() }))
  const result = node.type === undefined ? reject(ctx, 'S118', node.name) : compileType(ctx, node.type)
  const defined = params.filter((param) => param !== undefined)
  const signed = defined.length === params.length && result !== undefined
  const site = { ctx, scope, narrowings: EMPTY_NARROWINGS, expected: result }
  const shape = brandConstructor(ctx, node)
  // A `this` parameter takes no argument, so it has no place in the types the arguments are checked against.
  const passed = node.parameters.map((param, i) => ({ param, name: patterns[i] ?? param.name.getText() })).filter(({ param }) => !isThis(param))
  // Read from the scope, which keeps the type of a parameter whose name was rejected: a call is not wrong for that.
  const passedTypes = passed.map(({ name: passedName }) => scope.get(passedName))
  ctx.functions.set(name, { typeParams: typeParams ?? [], params: passedTypes, result: signed ? result : undefined })
  const owner: Owner = { name, typeParams: typeParams ?? [], lambdas: 0, callbacks: 0 }
  const liftedBefore = ctx.lifting.lifted.length
  ctx.lifting.owners.push(owner)
  const opened = openParams(site, node, params)
  const inside = shape === undefined ? compileBlock({ ...opened.site, expected: result }, node.body) : compileConstructor(site, shape)
  const body = opened.accepted ? enclose(opened.bindings, inside) : undefined
  ctx.lifting.owners.pop()
  const { ok, recursion } = recursionOf(ctx, owner)
  const asValue = [body, ...ctx.lifting.lifted.slice(liftedBefore).map((fn) => fn.body)].some((typed) => closesOver(typed, name))
  if (asValue) reject(ctx, 'S131', valueUse(node.body, name) ?? node.name)
  if (!named || !shaped || typeParams === undefined || !signed || body === undefined || !ok || asValue) return undefined
  return { name, ...(typeParams.length > 0 ? { typeParams } : {}), params: defined, result, ...(recursion === undefined ? {} : { recursion }), body }
}

// A function value of the function itself, which Lean cannot show to end.
function closesOver(node: unknown, name: string): boolean {
  if (typeof node !== 'object' || node === null) return false
  if ('kind' in node && node.kind === 'closure' && 'fn' in node && node.fn === name) return true
  return Object.values(node).some((child) => closesOver(child, name))
}

function valueUse(body: ts.Node, name: string): ts.Node | undefined {
  const visit = (node: ts.Node): ts.Node | undefined => {
    const parent = node.parent
    const called = ts.isCallExpression(parent) && parent.expression === node
    const key = (ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent)) && parent.name === node
    if (ts.isIdentifier(node) && node.text === name && !called && !key) return node
    return ts.forEachChild(node, visit)
  }
  return visit(body)
}

function isThis(param: ts.ParameterDeclaration | undefined): boolean {
  return param !== undefined && ts.isIdentifier(param.name) && param.name.text === 'this'
}

/** `name` is the parameter's own, or the one a pattern gets. */
type Param = { readonly param: ts.ParameterDeclaration; readonly name: string }

function compileParam(ctx: Context, scope: Map<string, AstType | undefined>, { param, name }: Param): AstParam | undefined {
  const spread = param.dotDotDotToken !== undefined || param.initializer !== undefined
  // A `this` parameter is erased by TypeScript, so keeping it would add an argument Node never passes.
  if (spread || isThis(param)) return reject(ctx, 'S112', param)
  const named = !ts.isIdentifier(param.name) || declareName(ctx, scope, param.name)
  const optional = param.questionToken !== undefined
  if (optional) reject(ctx, 'S105', param)
  const type = param.type === undefined ? reject(ctx, 'S118', param) : compileType(ctx, param.type)
  scope.set(name, type)
  return !named || optional || type === undefined ? undefined : { name, type }
}
