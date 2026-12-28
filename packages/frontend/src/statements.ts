import { ts } from './checker.ts'
import { compileTest } from './constructs/conditional.ts'
import { compileLoop, type Lets, loopAssigned } from './constructs/loop.ts'
import { type Binding, enclose, openValue } from './constructs/pattern.ts'
import { compileSwitch } from './constructs/union.ts'
import { bind, declareLocal, reject, type Site } from './context.ts'
import type { Detail, DiagnosticCode } from './diagnostics.ts'
import { compileExpr } from './expressions.ts'
import type { Typed } from './typed.ts'
import { compileType } from './types.ts'

// The statements still to compile, the site they see, the node a missing return is reported at, and the lets a loop may update.
// A tail without lets is a callback body or a switch arm, where no loop may update an outer let.
type Tail = { readonly site: Site; readonly statements: readonly ts.Statement[]; readonly owner: ts.Node; readonly lets?: Lets }

const NO_LETS: Lets = new Map()

type Handler = (statement: ts.Statement, after: Tail) => Typed | undefined

function handler<S extends ts.Statement>(is: (node: ts.Node) => node is S, compile: (statement: S, after: Tail) => Typed | undefined): Handler {
  return (statement, after) => (is(statement) ? compile(statement, after) : reject(after.site.ctx, 'S112', statement))
}

const STATEMENTS: ReadonlyMap<ts.SyntaxKind, Handler> = new Map([
  [ts.SyntaxKind.ReturnStatement, handler(ts.isReturnStatement, compileReturn)],
  [ts.SyntaxKind.VariableStatement, handler(ts.isVariableStatement, compileConst)],
  [ts.SyntaxKind.IfStatement, handler(ts.isIfStatement, compileIf)],
  [ts.SyntaxKind.SwitchStatement, handler(ts.isSwitchStatement, compileSwitchStatement)],
  [ts.SyntaxKind.ForOfStatement, handler(ts.isForOfStatement, compileForOf)],
])

const STATEMENT_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.ForStatement, 'S103'],
  [ts.SyntaxKind.ForInStatement, 'S103'],
  [ts.SyntaxKind.WhileStatement, 'S103'],
  [ts.SyntaxKind.DoStatement, 'S103'],
  [ts.SyntaxKind.ThrowStatement, 'S104'],
  [ts.SyntaxKind.TryStatement, 'S104'],
])

export function compileBlock(site: Site, block: ts.Block): Typed | undefined {
  return compileTail({ site, statements: block.statements, owner: block })
}

function compileTail(tail: Tail): Typed | undefined {
  const { ctx, scope, narrowings } = tail.site
  const [first, ...others] = tail.statements
  if (first === undefined) return reject(ctx, 'S120', tail.owner)
  const after = { ...tail, statements: others }
  const handle = STATEMENTS.get(first.kind)
  if (handle !== undefined) return handle(first, after)
  const reported = ts.isExpressionStatement(first) && compileExpr({ ctx, scope, narrowings }, first.expression) === undefined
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

// One `const name: T = value`, a `const { a, b } = value`, or a `let` that `allowsLet` accepts, with the names bound in `site` for
// the statements after it. `accepted` is false after a reported keyword or name, so the caller still compiles the rest for its own
// diagnostics.
export type Declared = { readonly isLet: boolean; readonly accepted: boolean; readonly bindings: readonly Binding[]; readonly site: Site }

const NO_VALUE: Detail = {
  reason: 'A variable gets its value where it is declared.',
  rewrite: 'Write const due = isLong ? a : b, or a function with an if that returns the value.',
}

// Undefined, after its S112, when the statement is not one name or pattern with an initializer.
export function compileDeclared(site: Site, statement: ts.VariableStatement, allowsLet: (name: string) => boolean): Declared | undefined {
  const { ctx, scope, narrowings } = site
  const scoped = statement.declarationList.flags & ts.NodeFlags.BlockScoped
  const [declaration, ...extra] = statement.declarationList.declarations
  const target = declaration?.name
  const isLet = scoped === ts.NodeFlags.Let && target !== undefined && ts.isIdentifier(target) && allowsLet(target.text)
  const allowed = scoped === ts.NodeFlags.Const || isLet
  if (declaration !== undefined && declaration.initializer === undefined) return reject(ctx, { code: 'S112', detail: NO_VALUE }, statement)
  if (!allowed) reject(ctx, scoped === ts.NodeFlags.Let || scoped === ts.NodeFlags.None ? 'S102' : 'S112', statement)
  if (declaration === undefined || declaration.initializer === undefined || extra.length > 0) return reject(ctx, 'S112', statement)
  const annotated = () => (declaration.type === undefined ? undefined : compileType(ctx, declaration.type))
  if (!ts.isIdentifier(declaration.name)) {
    const value = compileExpr({ ctx, scope, narrowings, expected: annotated() }, declaration.initializer)
    const opened = openValue(site, declaration.name, { value, written: declaration.initializer })
    return { isLet, ...opened, accepted: allowed && opened.accepted }
  }
  const name = declaration.name.text
  const named = declareLocal(site, declaration.name)
  const expected = annotated()
  const value = compileExpr({ ctx, scope, narrowings, expected }, declaration.initializer)
  const type = declaration.type === undefined ? value?.type : expected
  return { isLet, accepted: allowed && named, bindings: [{ name, type, value }], site: bind(site, name, type) }
}

function compileConst(statement: ts.VariableStatement, after: Tail): Typed | undefined {
  // A let is a loop accumulator, so a later for…of must update it.
  const declared = compileDeclared(after.site, statement, (name) => loopAssigned(after.statements).has(name))
  if (declared === undefined) return undefined
  const { bindings, isLet } = declared
  const lets = after.lets ?? NO_LETS
  const body = compileTail({
    ...after,
    site: declared.site,
    lets: isLet ? new Map([...lets, ...bindings.map(({ name, type }) => [name, type] as const)]) : lets,
  })
  return declared.accepted ? enclose(bindings, body) : undefined
}

function compileForOf(statement: ts.ForOfStatement, after: Tail): Typed | undefined {
  return compileLoop({ site: after.site, statement, lets: after.lets ?? NO_LETS }, (site) => compileTail({ ...after, site }))
}

function compileIf(statement: ts.IfStatement, after: Tail): Typed | undefined {
  const elseStatement = statement.elseStatement
  const compiled = compileTest(after.site, statement.expression, {
    then: (site) => compileTail(branch(statement.thenStatement, { ...after, site })),
    else: (site) => compileTail(elseStatement === undefined ? { ...after, site } : branch(elseStatement, { ...after, site })),
    sides: { then: [statement.thenStatement], else: elseStatement === undefined ? after.statements : [elseStatement] },
  })
  const [extra] = elseStatement === undefined ? [] : after.statements
  if (extra !== undefined) reject(after.site.ctx, 'S120', extra)
  return extra === undefined ? compiled : undefined
}

function branch(statement: ts.Statement, { site, lets }: Tail): Tail {
  return { site, statements: ts.isBlock(statement) ? statement.statements : [statement], owner: statement, lets }
}

// Every case returns, so a statement after the switch could never run.
function compileSwitchStatement(statement: ts.SwitchStatement, after: Tail): Typed | undefined {
  const [extra] = after.statements
  if (extra !== undefined) reject(after.site.ctx, 'S125', extra)
  const match = compileSwitch(after.site, statement, compileTail)
  return extra === undefined ? match : undefined
}
