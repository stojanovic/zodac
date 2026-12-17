import type { AstParam, AstType } from './ast.ts'
import { ts } from './checker.ts'
import { brandConstructor, compileConstructor } from './constructs/brand.ts'
import { type Context, declareName, EMPTY_NARROWINGS, EMPTY_SCOPE, onlyExported, reject } from './context.ts'
import { compileBlock } from './statements.ts'
import type { TypedFunction } from './typed.ts'
import { compileType } from './types.ts'

export function compileFunction(ctx: Context, node: ts.FunctionDeclaration): TypedFunction | undefined {
  if (node.name === undefined || node.body === undefined) return reject(ctx, 'S112', node)
  const name = node.name.text
  const named = declareName(ctx, EMPTY_SCOPE, node.name)
  ctx.globals.add(name)
  const shaped = node.asteriskToken === undefined && node.typeParameters === undefined && onlyExported(node)
  if (!shaped) reject(ctx, 'S112', node)
  const scope = new Map<string, AstType | undefined>()
  const params = node.parameters.map((param) => compileParam(ctx, scope, param))
  const result = node.type === undefined ? reject(ctx, 'S118', node.name) : compileType(ctx, node.type)
  const defined = params.filter((param) => param !== undefined)
  const signed = defined.length === params.length && result !== undefined
  const site = { ctx, scope, narrowings: EMPTY_NARROWINGS, expected: result }
  const shape = brandConstructor(ctx, node)
  const body = shape === undefined ? compileBlock(site, node.body) : compileConstructor(site, shape)
  // A `this` parameter takes no argument, so it has no place in the types the arguments are checked against.
  const passed = params.filter((_, i) => !isThis(node.parameters[i]))
  ctx.functions.set(name, { params: passed.map((param) => param?.type), result: signed ? result : undefined })
  if (!named || !shaped || !signed || body === undefined) return undefined
  return { name, params: defined, result, body }
}

function isThis(param: ts.ParameterDeclaration | undefined): boolean {
  return param !== undefined && ts.isIdentifier(param.name) && param.name.text === 'this'
}

function compileParam(ctx: Context, scope: Map<string, AstType | undefined>, param: ts.ParameterDeclaration): AstParam | undefined {
  const spread = param.dotDotDotToken !== undefined || param.initializer !== undefined
  // A `this` parameter is erased by TypeScript, so keeping it would add an argument Node never passes.
  if (spread || !ts.isIdentifier(param.name) || param.name.text === 'this') return reject(ctx, 'S112', param)
  const named = declareName(ctx, scope, param.name)
  const optional = param.questionToken !== undefined
  if (optional) reject(ctx, 'S105', param)
  const type = param.type === undefined ? reject(ctx, 'S118', param) : compileType(ctx, param.type)
  scope.set(param.name.text, type)
  if (!named || optional || type === undefined) return undefined
  return { name: param.name.text, type }
}
