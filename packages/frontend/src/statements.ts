import { ts } from './checker.ts'
import { compileTest } from './constructs/conditional.ts'
import { compileSwitch } from './constructs/union.ts'
import { declareName, reject, type Site } from './context.ts'
import type { DiagnosticCode } from './diagnostics.ts'
import { compileExpr } from './expressions.ts'
import { type Typed, valueType } from './typed.ts'
import { compileType } from './types.ts'

// The statements still to compile, the site they see, and the node a missing return is reported at.
type Tail = { readonly site: Site; readonly statements: readonly ts.Statement[]; readonly owner: ts.Node }

type Handler = (statement: ts.Statement, after: Tail) => Typed | undefined

function handler<S extends ts.Statement>(is: (node: ts.Node) => node is S, compile: (statement: S, after: Tail) => Typed | undefined): Handler {
  return (statement, after) => (is(statement) ? compile(statement, after) : reject(after.site.ctx, 'S112', statement))
}

const STATEMENTS: ReadonlyMap<ts.SyntaxKind, Handler> = new Map([
  [ts.SyntaxKind.ReturnStatement, handler(ts.isReturnStatement, compileReturn)],
  [ts.SyntaxKind.VariableStatement, handler(ts.isVariableStatement, compileConst)],
  [ts.SyntaxKind.IfStatement, handler(ts.isIfStatement, compileIf)],
  [ts.SyntaxKind.SwitchStatement, handler(ts.isSwitchStatement, compileSwitchStatement)],
])

const STATEMENT_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.ForStatement, 'S103'],
  [ts.SyntaxKind.ForInStatement, 'S103'],
  [ts.SyntaxKind.ForOfStatement, 'S103'],
  [ts.SyntaxKind.WhileStatement, 'S103'],
  [ts.SyntaxKind.DoStatement, 'S103'],
  [ts.SyntaxKind.ThrowStatement, 'S104'],
  [ts.SyntaxKind.TryStatement, 'S104'],
])

export function compileBlock(site: Site, block: ts.Block): Typed | undefined {
  return compileTail({ site, statements: block.statements, owner: block })
}

function compileTail(tail: Tail): Typed | undefined {
  const { ctx, scope } = tail.site
  const [first, ...others] = tail.statements
  if (first === undefined) return reject(ctx, 'S120', tail.owner)
  const after = { ...tail, statements: others }
  const handle = STATEMENTS.get(first.kind)
  if (handle !== undefined) return handle(first, after)
  const reported = ts.isExpressionStatement(first) && compileExpr({ ctx, scope }, first.expression) === undefined
  if (!reported) reject(ctx, STATEMENT_CODES.get(first.kind) ?? 'S112', first)
  if (others.length > 0) compileTail(after)
  return undefined
}

function compileReturn(statement: ts.ReturnStatement, after: Tail): Typed | undefined {
  const [extra] = after.statements
  if (extra !== undefined) reject(after.site.ctx, 'S120', extra)
  if (statement.expression === undefined) return reject(after.site.ctx, 'S120', statement)
  const value = compileExpr(after.site, statement.expression)
  return extra === undefined ? value : undefined
}

function compileConst(statement: ts.VariableStatement, after: Tail): Typed | undefined {
  const { ctx, scope } = after.site
  const scoped = statement.declarationList.flags & ts.NodeFlags.BlockScoped
  const isConst = scoped === ts.NodeFlags.Const
  if (!isConst) reject(ctx, scoped === ts.NodeFlags.Let || scoped === ts.NodeFlags.None ? 'S102' : 'S112', statement)
  const [declaration, ...extra] = statement.declarationList.declarations
  if (declaration === undefined || extra.length > 0 || !ts.isIdentifier(declaration.name) || declaration.initializer === undefined) {
    return reject(ctx, 'S112', statement)
  }
  const name = declaration.name.text
  const named = declareName(ctx, scope, declaration.name)
  const annotated = declaration.type === undefined ? undefined : compileType(ctx, declaration.type)
  const value = compileExpr({ ctx, scope, expected: annotated }, declaration.initializer)
  const inferred = value === undefined ? undefined : valueType(value.type)
  const type = declaration.type === undefined ? inferred : annotated
  const body = compileTail({ ...after, site: { ...after.site, scope: new Map(scope).set(name, type) } })
  if (!isConst || !named || type === undefined || value === undefined || body === undefined) return undefined
  return { kind: 'let', type, name, value, body }
}

function compileIf(statement: ts.IfStatement, after: Tail): Typed | undefined {
  const elseStatement = statement.elseStatement
  const compiled = compileTest(after.site, statement.expression, {
    then: (site) => compileTail(branch(statement.thenStatement, site)),
    else: (site) => compileTail(elseStatement === undefined ? { ...after, site } : branch(elseStatement, site)),
  })
  const [extra] = elseStatement === undefined ? [] : after.statements
  if (extra !== undefined) reject(after.site.ctx, 'S120', extra)
  return extra === undefined ? compiled : undefined
}

function branch(statement: ts.Statement, site: Site): Tail {
  return { site, statements: ts.isBlock(statement) ? statement.statements : [statement], owner: statement }
}

// Every case returns, so a statement after the switch could never run.
function compileSwitchStatement(statement: ts.SwitchStatement, after: Tail): Typed | undefined {
  const [extra] = after.statements
  if (extra !== undefined) reject(after.site.ctx, 'S125', extra)
  const match = compileSwitch(after.site, statement, compileTail)
  return extra === undefined ? match : undefined
}
