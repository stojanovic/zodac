import type { AstExpr, AstFunction, AstParam, AstType } from './ast.ts'
import { ts } from './checker.ts'
import type { DiagnosticCode } from './diagnostics.ts'
import { compileCondition, compileExpr } from './expressions.ts'
import { compileType, type Context, declareName, EMPTY_SCOPE, onlyExported, reject, type Scope } from './types.ts'

// The statements still to compile, the scope they see, and the node a missing return is reported at.
type Tail = { readonly scope: Scope; readonly statements: readonly ts.Statement[]; readonly owner: ts.Node }

export function compileFunction(ctx: Context, node: ts.FunctionDeclaration): AstFunction | undefined {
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
  const body = compileBlock(ctx, scope, node.body)
  ctx.functions.set(name, signed ? { params: defined.map((param) => param.type), result } : undefined)
  if (!named || !shaped || !signed || body === undefined) return undefined
  return { name, params: defined, result, body }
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

export function compileBlock(ctx: Context, scope: Scope, block: ts.Block): AstExpr | undefined {
  return compileTail(ctx, { scope, statements: block.statements, owner: block })
}

function compileTail(ctx: Context, tail: Tail): AstExpr | undefined {
  const [first, ...others] = tail.statements
  if (first === undefined) return reject(ctx, 'S120', tail.owner)
  const after = { ...tail, statements: others }
  if (ts.isReturnStatement(first)) return compileReturn(ctx, first, after)
  if (ts.isVariableStatement(first)) return compileConst(ctx, first, after)
  if (ts.isIfStatement(first)) return compileIf(ctx, first, after)
  const reported = ts.isExpressionStatement(first) && compileExpr(ctx, tail.scope, first.expression) === undefined
  if (!reported) reject(ctx, statementCode(first), first)
  if (others.length > 0) compileTail(ctx, after)
  return undefined
}

function statementCode(statement: ts.Statement): DiagnosticCode {
  switch (statement.kind) {
    case ts.SyntaxKind.ForStatement:
    case ts.SyntaxKind.ForInStatement:
    case ts.SyntaxKind.ForOfStatement:
    case ts.SyntaxKind.WhileStatement:
    case ts.SyntaxKind.DoStatement:
      return 'S103'
    case ts.SyntaxKind.ThrowStatement:
    case ts.SyntaxKind.TryStatement:
      return 'S104'
    default:
      return 'S112'
  }
}

function compileReturn(ctx: Context, statement: ts.ReturnStatement, after: Tail): AstExpr | undefined {
  const [extra] = after.statements
  if (extra !== undefined) reject(ctx, 'S120', extra)
  if (statement.expression === undefined) return reject(ctx, 'S120', statement)
  const value = compileExpr(ctx, after.scope, statement.expression)
  return extra === undefined ? value?.expr : undefined
}

function compileConst(ctx: Context, statement: ts.VariableStatement, after: Tail): AstExpr | undefined {
  const scoped = statement.declarationList.flags & ts.NodeFlags.BlockScoped
  const isConst = scoped === ts.NodeFlags.Const
  if (!isConst) reject(ctx, scoped === ts.NodeFlags.Let || scoped === ts.NodeFlags.None ? 'S102' : 'S112', statement)
  const [declaration, ...extra] = statement.declarationList.declarations
  if (declaration === undefined || extra.length > 0 || !ts.isIdentifier(declaration.name) || declaration.initializer === undefined) {
    return reject(ctx, 'S112', statement)
  }
  const name = declaration.name.text
  const named = declareName(ctx, after.scope, declaration.name)
  const annotated = declaration.type === undefined ? undefined : compileType(ctx, declaration.type)
  const value = compileExpr(ctx, after.scope, declaration.initializer)
  const type = declaration.type === undefined ? value?.type : annotated
  const body = compileTail(ctx, { ...after, scope: new Map(after.scope).set(name, type) })
  if (!isConst || !named || type === undefined || value === undefined || body === undefined) return undefined
  return { kind: 'let', name, type, value: value.expr, body }
}

function compileIf(ctx: Context, statement: ts.IfStatement, after: Tail): AstExpr | undefined {
  const cond = compileCondition(ctx, after.scope, statement.expression)
  const then = compileTail(ctx, branch(statement.thenStatement, after.scope))
  const elseStatement = statement.elseStatement
  const otherwise = compileTail(ctx, elseStatement === undefined ? after : branch(elseStatement, after.scope))
  const [extra] = elseStatement === undefined ? [] : after.statements
  if (extra !== undefined) reject(ctx, 'S120', extra)
  if (cond === undefined || then === undefined || otherwise === undefined || extra !== undefined) return undefined
  return { kind: 'if', cond, then, else: otherwise }
}

function branch(statement: ts.Statement, scope: Scope): Tail {
  return { scope, statements: ts.isBlock(statement) ? statement.statements : [statement], owner: statement }
}
