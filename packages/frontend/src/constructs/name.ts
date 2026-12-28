import type { AstParam, AstType } from '../ast.ts'
import { ts } from '../checker.ts'
import { type Context, declareLocal, type Owner, presentOnly, reject, type Site } from '../context.ts'
import type { Detail } from '../diagnostics.ts'
import { sameType, type Typed, typeVars } from '../typed.ts'
import { compileType } from '../types.ts'
import { enclose, openParams, patternNames } from './pattern.ts'

type FunctionType = Extract<AstType, { readonly kind: 'function' }>

type Lambda = ts.ArrowFunction | ts.FunctionExpression

// A function declared above or imported, read as a value, is a closure over the function itself.
export function compileName({ ctx, scope }: Site, node: ts.Identifier): Typed | undefined {
  if (scope.has(node.text)) {
    const type = scope.get(node.text)
    return type === undefined ? undefined : { kind: 'var', type, name: node.text }
  }
  if (ctx.constants.has(node.text)) return ctx.constants.get(node.text)
  const signature = ctx.functions.get(node.text)
  if (signature === undefined) return reject(ctx, node.text === 'undefined' ? 'S105' : { code: 'S108', detail: laterConstant(ctx, node.text) }, node)
  if ((signature.typeParams ?? []).length > 0) return reject(ctx, 'S133', node)
  const params = signature.params.filter((param) => param !== undefined)
  if (signature.result === undefined || params.length !== signature.params.length) return undefined
  return { kind: 'closure', type: { kind: 'function', params, result: signature.result }, fn: node.text, captures: [] }
}

function laterConstant({ checked }: Context, name: string): Detail | undefined {
  const isDeclared = checked.sourceFile.statements.some(
    (statement) =>
      ts.isVariableStatement(statement) && statement.declarationList.declarations.some((each) => ts.isIdentifier(each.name) && each.name.text === name),
  )
  return isDeclared ? { reason: 'A constant is declared above the functions that read it.', rewrite: `Move ${name} to the top of the file.` } : undefined
}

// A lambda that is not an inline combinator callback is lifted to a function of its captures and its own parameters.
// A node compiled twice, as the rest of a loop body is once per branch, is lifted once, unless a name it captures
// is a `T | null` in one copy and a `T` in the other.
export function compileLambda(site: Site, node: Lambda): Typed | undefined {
  const { closures } = site.ctx.lifting
  const lifted = closures.get(node) ?? []
  const known = lifted.find(({ captured }) => [...captured].every(([name, type]) => sameCapture(type, site.scope.get(name))))
  if (known !== undefined) return known.closure
  const closure = liftLambda(site, node)
  const captures = closure?.kind === 'closure' ? closure.captures : []
  closures.set(node, [...lifted, { closure, captured: new Map(captures.map((name) => [name, site.scope.get(name)])) }])
  return closure
}

function sameCapture(a: AstType | undefined, b: AstType | undefined): boolean {
  return a === undefined || b === undefined ? a === b : sameType(a, b)
}

function liftLambda(site: Site, node: Lambda): Typed | undefined {
  const { ctx } = site
  const owner = ctx.lifting.owners.at(-1)
  const named = ts.isFunctionExpression(node) && (node.name !== undefined || node.asteriskToken !== undefined)
  if (owner === undefined || named || node.modifiers !== undefined) return reject(ctx, 'S112', node)
  if (node.typeParameters !== undefined) return reject(ctx, 'S133', node)
  const expected = site.expected?.kind === 'nullable' ? site.expected.inner : site.expected
  const contextual = expected?.kind === 'function' ? expected : undefined
  if (contextual !== undefined && contextual.params.length !== node.parameters.length) return reject(ctx, 'S112', node)
  const captures = capturesOf(site, node)
  const patterns = patternNames(node, ctx.globals)
  const own = node.parameters.map((param, i) => lambdaParam(site, param, { contextual: contextual?.params[i], pattern: patterns[i] }))
  const annotated = resultAnnotation(site, node)
  const declared = annotated ?? contextual?.result
  const name = `${owner.name}__lambda${++owner.lambdas}`
  const scope = new Map(site.scope)
  for (const param of own) if (param !== undefined) scope.set(param.name, param.type)
  ctx.lifting.owners.push({ name, typeParams: owner.typeParams, lambdas: 0, callbacks: 0 })
  const opened = openParams({ ctx, scope, narrowings: presentOnly(site) }, node, own)
  const bodySite = { ...opened.site, expected: declared }
  const inside = ts.isBlock(node.body) ? ctx.compile.block(bodySite, node.body) : ctx.compile.expr(bodySite, node.body)
  const body = opened.accepted ? enclose(opened.bindings, inside) : undefined
  ctx.lifting.owners.pop()
  const result = declared ?? (ts.isBlock(node.body) ? reject(ctx, 'S118', node) : body?.type)
  const captured = captures.map((capture) => ({ name: capture, type: site.scope.get(capture) }))
  const params = [...captured, ...own].filter((param): param is AstParam => param?.type !== undefined)
  if (captures.includes('') || body === undefined || result === undefined || params.length !== captured.length + own.length) return undefined
  const type: FunctionType = { kind: 'function', params: params.slice(captured.length).map((param) => param.type), result }
  if (contextual !== undefined && !sameType(type, contextual)) return reject(ctx, 'S112', node)
  ctx.lifting.lifted.push({ name, ...usedTypeParams(owner, params, result), params, result, lifted: { parent: owner.name, captures }, body })
  return { kind: 'closure', type, fn: name, captures }
}

// Lean cannot infer a type parameter that no parameter or result mentions, so only the parent's ones in use are kept.
function usedTypeParams(owner: Owner, params: readonly AstParam[], result: AstType): { readonly typeParams?: readonly string[] } {
  const used = new Set([...params.map((param) => param.type), result].flatMap(typeVars))
  const typeParams = owner.typeParams.filter((name) => used.has(name))
  return typeParams.length > 0 ? { typeParams } : {}
}

function resultAnnotation({ ctx }: Site, node: Lambda): AstType | undefined {
  if (node.type === undefined) return undefined
  return ts.isTypePredicateNode(node.type) ? reject(ctx, 'S112', node.type) : compileType(ctx, node.type)
}

type LambdaParam = { readonly contextual: AstType | undefined; readonly pattern: string | undefined }

function lambdaParam(site: Site, param: ts.ParameterDeclaration, { contextual, pattern }: LambdaParam): AstParam | undefined {
  const { ctx } = site
  const spread = param.dotDotDotToken !== undefined || param.initializer !== undefined
  if (spread || param.name.getText() === 'this') return reject(ctx, 'S112', param)
  if (param.questionToken !== undefined) return reject(ctx, 'S105', param)
  const named = !ts.isIdentifier(param.name) || declareLocal(site, param.name)
  const type = param.type === undefined ? (contextual ?? reject(ctx, 'S118', param)) : compileType(ctx, param.type)
  return named && type !== undefined ? { name: pattern ?? param.name.getText(), type } : undefined
}

// The enclosing scope's names the lambda reads, in first-use order. No local may shadow an enclosing name (S116), so every
// such identifier is a read of the enclosing binding. A `let` is S132, and its name is kept as '' so the lambda fails.
function capturesOf(site: Site, node: Lambda): readonly string[] {
  const names: string[] = []
  const seen = new Set<string>()
  const visit = (child: ts.Node): void => {
    if (ts.isTypeNode(child)) return
    if (ts.isIdentifier(child) && site.scope.has(child.text) && isRead(child) && !seen.has(child.text)) {
      seen.add(child.text)
      const isLet = declaredByLet(child.parent, child.text)
      if (isLet) reject(site.ctx, 'S132', child)
      names.push(isLet ? '' : child.text)
    }
    ts.forEachChild(child, visit)
  }
  ts.forEachChild(node, visit)
  return names
}

export function isRead(node: ts.Identifier): boolean {
  const parent = node.parent
  if (ts.isBindingElement(parent) && parent.propertyName === node) return false
  return !((ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent)) && parent.name === node)
}

function declaredByLet(node: ts.Node | undefined, name: string): boolean {
  if (node === undefined) return false
  const statements = ts.isBlock(node) || ts.isSourceFile(node) || ts.isCaseClause(node) || ts.isDefaultClause(node) ? node.statements : []
  return statements.some((statement) => isLetOf(statement, name)) || declaredByLet(node.parent, name)
}

function isLetOf(statement: ts.Statement, name: string): boolean {
  if (!ts.isVariableStatement(statement) || (statement.declarationList.flags & ts.NodeFlags.BlockScoped) !== ts.NodeFlags.Let) return false
  return statement.declarationList.declarations.some((declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === name)
}
