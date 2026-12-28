import type { AstType, AstTypeDecl, BinOp } from '../ast.ts'
import { ts } from '../checker.ts'
import { bind, type Context, declareLocal, reject, type Site } from '../context.ts'
import type { DiagnosticCode } from '../diagnostics.ts'
import { compileDeclared } from '../statements.ts'
import { isInt, isText, letIn, type Typed } from '../typed.ts'
import { compileTest } from './conditional.ts'
import { readsAny } from './null-checks.ts'

// The `let` variables a statement list has declared, in declaration order, with their declared types.
export type Lets = ReadonlyMap<string, AstType | undefined>

export type LoopStatement = { readonly site: Site; readonly statement: ts.ForOfStatement; readonly lets: Lets }

type Accumulator = { readonly name: string; readonly type: AstType; readonly field: string }

type RecordType = { readonly kind: 'record'; readonly name: string }

// With several accumulators the fold's state is `state`, of the generated `record`, and `joins` names the record each if
// with statements after it joins its branches into; with one, the state is that accumulator.
type Loop = { readonly accumulators: readonly Accumulator[]; readonly record: undefined } | RecordLoop

type RecordLoop = {
  readonly accumulators: readonly Accumulator[]
  readonly record: RecordType
  readonly state: string
  readonly joins: ReadonlyMap<ts.IfStatement, string>
}

// `current` holds each accumulator's expression at this point of the body.
type Body = { readonly site: Site; readonly statements: readonly ts.Statement[]; readonly current: Reads }

type Reads = ReadonlyMap<string, Typed>

const ASSIGNMENTS: ReadonlyMap<ts.SyntaxKind, BinOp | undefined> = new Map([
  [ts.SyntaxKind.EqualsToken, undefined],
  [ts.SyntaxKind.PlusEqualsToken, 'add'],
  [ts.SyntaxKind.MinusEqualsToken, 'sub'],
  [ts.SyntaxKind.AsteriskEqualsToken, 'mul'],
])

const BODY_CODES: ReadonlyMap<ts.SyntaxKind, DiagnosticCode> = new Map([
  [ts.SyntaxKind.ReturnStatement, 'S103'],
  [ts.SyntaxKind.BreakStatement, 'S103'],
  [ts.SyntaxKind.ContinueStatement, 'S103'],
  [ts.SyntaxKind.ForStatement, 'S103'],
  [ts.SyntaxKind.ForInStatement, 'S103'],
  [ts.SyntaxKind.ForOfStatement, 'S103'],
  [ts.SyntaxKind.WhileStatement, 'S103'],
  [ts.SyntaxKind.DoStatement, 'S103'],
  [ts.SyntaxKind.ThrowStatement, 'S104'],
  [ts.SyntaxKind.TryStatement, 'S104'],
])

const LOOP_RECORD = /^([A-Za-z0-9_]+)__loop(\d+)$/

export function compileLoop({ site, statement, lets }: LoopStatement, rest: (site: Site) => Typed | undefined): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const outer = { ctx, scope, narrowings }
  // The rest is still compiled after a rejected loop, so its own diagnostics are reported too.
  const skip = (code: DiagnosticCode | undefined, node: ts.Node): undefined => {
    if (code !== undefined) reject(ctx, code, node)
    rest(site)
    return undefined
  }
  if (insideLoop(statement)) return skip('S103', statement)
  const item = loopItem(statement)
  if (item === undefined) return skip('S112', statement.initializer)
  const array = ctx.compile.expr(outer, statement.expression)
  if (array !== undefined && array.type.kind !== 'array') return skip('S112', statement.expression)
  const assigned = assignedNames(statement.statement)
  const declared = [...lets].filter(([name]) => assigned.has(name))
  const accumulators = declared.flatMap(([name, type]) => (type === undefined ? [] : [{ name, type }]))
  // A let whose type failed is already reported, and its loop is skipped rather than reported again.
  if (accumulators.length < declared.length) return skip(undefined, statement)
  const position = loopPosition(statement)
  if (position === undefined) return skip('S112', statement)
  const loop = loopOf(ctx, { accumulators, ...position, body: statement.statement })
  const withAccumulators = accumulators.reduce((inner, acc) => bind(inner, acc.name, acc.type), outer)
  const itemNamed = declareLocal(withAccumulators, item)
  const element = array?.type.kind === 'array' ? array.type.element : undefined
  const bodySite = bind(withAccumulators, item.text, element)
  const before = ctx.diagnostics.length
  const body = compileBody(loop, { site: bodySite, statements: statementsOf(statement.statement), current: startReads(loop) })
  // A loop that assigns nothing has no value to fold.
  if (loop.accumulators.length === 0 && ctx.diagnostics.length === before) reject(ctx, 'S112', statement)
  // The rest keeps the function's expected result, which the loop body does not see.
  const after = rest(accumulators.reduce((inner, acc) => bind(inner, acc.name, acc.type), site))
  if (array === undefined || !itemNamed || body === undefined || after === undefined || loop.accumulators.length === 0) return undefined
  return foldInto(loop, { array, item: item.text, body, after })
}

// The record a loop with several accumulators writes, in function order and then loop order; the rest of `ctx.types` holds no `__` name.
export function loopRecords(ctx: Context, functions: readonly string[]): readonly AstTypeDecl[] {
  const records = [...ctx.types.values()].flatMap((decl) => {
    const match = decl === undefined ? null : LOOP_RECORD.exec(decl.name)
    return decl === undefined || match === null ? [] : [{ decl, fn: functions.indexOf(match[1] ?? ''), n: Number(match[2]) }]
  })
  return records.toSorted((a, b) => a.fn - b.fn || a.n - b.n).map((record) => record.decl)
}

// The names some `for…of` among these statements assigns, outside any callback: the lets those loops may update.
export function loopAssigned(statements: readonly ts.Statement[]): ReadonlySet<string> {
  const names = new Set<string>()
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return
    if (ts.isForOfStatement(node)) for (const name of assignedNames(node.statement)) names.add(name)
    ts.forEachChild(node, visit)
  }
  for (const statement of statements) visit(statement)
  return names
}

type LoopShape = {
  readonly accumulators: readonly Omit<Accumulator, 'field'>[]
  readonly fn: string
  readonly n: number
  readonly body: ts.Statement
}

function loopOf(ctx: Context, { accumulators, fn, n, body }: LoopShape): Loop {
  const fields = accumulators.map((acc) => ({ ...acc, field: `${acc.name}__loop${n}` }))
  if (fields.length < 2) return { accumulators: fields, record: undefined }
  const name = `${fn}__loop${n}`
  ctx.types.set(name, { kind: 'record', name, fields: fields.map((acc) => ({ name: acc.field, type: acc.type })) })
  const joins = new Map(joinedIfs(body).map((statement, i) => [statement, `loop${n}__join${i + 1}`]))
  return { accumulators: fields, record: { kind: 'record', name }, state: `loop${n}__state`, joins }
}

function foldInto(loop: Loop, parts: { readonly array: Typed; readonly item: string; readonly body: Typed; readonly after: Typed }): Typed | undefined {
  const { array, item, body, after } = parts
  const [single] = loop.accumulators
  if (loop.record === undefined) {
    if (single === undefined) return undefined
    const fold: Typed = { kind: 'fold', type: single.type, array, init: variable(single), acc: single.name, item, body }
    return letIn(single.type, { name: single.name, value: fold, body: after })
  }
  const { accumulators, record: type, state } = loop
  const init: Typed = { kind: 'record', type, fields: accumulators.map((acc) => ({ name: acc.field, value: variable(acc) })) }
  const fold: Typed = { kind: 'fold', type, array, init, acc: state, item, body }
  return letIn(type, { name: state, value: fold, body: unpack(loop, state, after) })
}

function startReads(loop: Loop): Reads {
  return loop.record === undefined ? new Map(loop.accumulators.map((acc) => [acc.name, variable(acc)])) : fieldReads(loop, loop.state)
}

function fieldReads(loop: RecordLoop, from: string): Reads {
  const record: Typed = { kind: 'var', type: loop.record, name: from }
  return new Map(loop.accumulators.map((acc) => [acc.name, { kind: 'field', type: acc.type, record, name: acc.field }]))
}

// Binds each accumulator, in order, to its field of the loop record held in `from`.
function unpack(loop: RecordLoop, from: string, body: Typed): Typed {
  const reads = fieldReads(loop, from)
  return loop.accumulators.reduceRight<Typed>(
    (inner, acc) => letIn(acc.type, { name: acc.name, value: reads.get(acc.name) ?? variable(acc), body: inner }),
    body,
  )
}

function variable(acc: Omit<Accumulator, 'field'>): Typed {
  return { kind: 'var', type: acc.type, name: acc.name }
}

function finalValue(loop: Loop, current: Reads): Typed | undefined {
  const { record, accumulators } = loop
  if (record === undefined) return accumulators[0] === undefined ? undefined : current.get(accumulators[0].name)
  const fields = accumulators.map((acc) => ({ name: acc.field, value: current.get(acc.name) ?? variable(acc) }))
  return { kind: 'record', type: record, fields }
}

function compileBody(loop: Loop, body: Body): Typed | undefined {
  const [first, ...others] = body.statements
  if (first === undefined) return finalValue(loop, body.current)
  const after = { ...body, statements: others }
  if (ts.isExpressionStatement(first) && isAssignment(first.expression)) return compileAssignment(loop, first.expression, after)
  if (ts.isVariableStatement(first)) return compileLocal(loop, first, after)
  if (ts.isIfStatement(first)) return compileBranch(loop, first, after)
  const { ctx, scope, narrowings } = body.site
  const reported = ts.isExpressionStatement(first) && ctx.compile.expr({ ctx, scope, narrowings }, first.expression) === undefined
  if (!reported) reject(ctx, BODY_CODES.get(first.kind) ?? 'S112', first)
  return skipBody(loop, after)
}

function skipBody(loop: Loop, after: Body): undefined {
  if (!atEnd(after)) compileBody(loop, after)
  return undefined
}

function atEnd(body: Body): boolean {
  return body.statements.length === 0
}

function compileAssignment(loop: Loop, node: ts.AssignmentExpression<ts.AssignmentOperatorToken>, after: Body): Typed | undefined {
  const { ctx, scope, narrowings } = after.site
  const target = node.left
  const acc = ts.isIdentifier(target) ? loop.accumulators.find((candidate) => candidate.name === target.text) : undefined
  const kind = node.operatorToken.kind
  if (acc === undefined || !ASSIGNMENTS.has(kind)) {
    reject(ctx, acc === undefined ? 'S109' : 'S112', node)
    return skipBody(loop, after)
  }
  const op = ASSIGNMENTS.get(kind)
  const value = rewrite(after.current, ctx.compile.expr({ ctx, scope, narrowings, expected: acc.type }, node.right))
  const left = after.current.get(acc.name)
  const ints = isInt(ctx.types, acc.type) && value !== undefined && isInt(ctx.types, value.type)
  const combined = op === undefined || value === undefined || left === undefined ? value : ints ? arithmetic({ op, left, right: value }) : undefined
  if (value !== undefined && combined === undefined) reject(ctx, isText(ctx.types, acc.type) ? 'S115' : 'S112', node)
  if (combined === undefined) return skipBody(loop, after)
  if (atEnd(after)) return finalValue(loop, new Map(after.current).set(acc.name, combined))
  const reread = { ...after, site: bind(after.site, acc.name, acc.type), current: new Map(after.current).set(acc.name, variable(acc)) }
  const body = compileBody(loop, reread)
  return body === undefined ? undefined : letIn(acc.type, { name: acc.name, value: combined, body })
}

function arithmetic({ op, left, right }: { readonly op: BinOp; readonly left: Typed; readonly right: Typed }): Typed {
  return { kind: 'bin', type: { kind: 'int' }, op, left, right }
}

// Inside a loop body only const declares; a let there is S102.
function compileLocal(loop: Loop, statement: ts.VariableStatement, after: Body): Typed | undefined {
  const declared = compileDeclared(after.site, statement, () => false)
  if (declared === undefined) return skipBody(loop, after)
  const { name, type } = declared
  const value = rewrite(after.current, declared.value)
  const body = compileBody(loop, { ...after, site: declared.site })
  if (!declared.accepted || type === undefined || value === undefined || body === undefined) return undefined
  return letIn(type, { name, value, body })
}

// Each branch compiles only its own statements and ends in the accumulators' values after it. With nothing after the if, the if
// is the final value; otherwise compileJoin writes the statements after it once.
// A branch that reads an accumulator it narrows, held in the loop record, would read the record's un-narrowed field, so that test is rejected;
// a ?: in an expression narrows a fresh binding instead (see rebind).
function compileBranch(loop: Loop, statement: ts.IfStatement, after: Body): Typed | undefined {
  const elseStatement = statement.elseStatement
  const held = [...heldReads(after.current).keys()]
  let narrowsHeld = false
  const enter = (site: Site, own: readonly ts.Statement[]): Typed | undefined => {
    const narrowed = held.filter((name) => site.scope.get(name) !== after.site.scope.get(name) || site.narrowings.get(name) !== after.site.narrowings.get(name))
    narrowsHeld ||= readsAny(own, new Set(narrowed))
    return compileBody(loop, { site, statements: own, current: after.current })
  }
  const compiled = compileTest(after.site, statement.expression, {
    then: (site) => enter(site, statementsOf(statement.thenStatement)),
    else: (site) => enter(site, elseStatement === undefined ? [] : statementsOf(elseStatement)),
    sides: { then: [statement.thenStatement], else: elseStatement === undefined ? [] : [elseStatement] },
  })
  if (narrowsHeld) reject(after.site.ctx, 'S112', statement.expression)
  const value = narrowsHeld ? undefined : rewrite(after.current, compiled)
  if (atEnd(after)) return value
  return value === undefined ? skipBody(loop, after) : compileJoin(loop, { statement, value }, after)
}

// The statements after an if read each accumulator from a let of the joined branches, in the site from before the if, so names
// a branch declares and narrowings it makes end with it, as in TypeScript.
function compileJoin(loop: Loop, joined: { readonly statement: ts.IfStatement; readonly value: Typed }, after: Body): Typed | undefined {
  const site = loop.accumulators.reduce((inner, acc) => bind(inner, acc.name, acc.type), after.site)
  const current: Reads = new Map(loop.accumulators.map((acc) => [acc.name, variable(acc)]))
  const rest = compileBody(loop, { site, statements: after.statements, current })
  const [single] = loop.accumulators
  if (rest === undefined || single === undefined) return undefined
  if (loop.record === undefined) return letIn(single.type, { name: single.name, value: joined.value, body: rest })
  const name = loop.joins.get(joined.statement)
  if (name === undefined) return reject(after.site.ctx, 'S112', joined.statement)
  return letIn(loop.record, { name, value: joined.value, body: unpack(loop, name, rest) })
}

function heldReads(current: Reads): Reads {
  return new Map([...current].filter(([name, read]) => read.kind !== 'var' || read.name !== name))
}

function rewrite(current: Reads, node: Typed | undefined): Typed | undefined {
  return node === undefined ? undefined : substitute(node, heldReads(current))
}

function without(reads: Reads, name: string): Reads {
  if (!reads.has(name)) return reads
  const inner = new Map(reads)
  inner.delete(name)
  return inner
}

// A test on an accumulator held in the loop record needs a variable to narrow, so the accumulator is bound to its current value first.
function rebind(node: Typed, name: string, reads: Reads): Typed {
  const value = reads.get(name)
  const body = substitute(node, without(reads, name))
  return value === undefined ? body : letIn(value.type, { name, value, body })
}

// Replaces each read of an accumulator by its current expression; a let, fold or callback that binds the name again hides it from its body.
function substitute(node: Typed, reads: Reads): Typed {
  if (reads.size === 0) return node
  const go = (child: Typed): Typed => substitute(child, reads)
  const under = (names: readonly string[], child: Typed): Typed => substitute(child, names.reduce(without, reads))
  switch (node.kind) {
    case 'int':
    case 'bool':
    case 'str':
    case 'null':
    case 'emptyMap':
      return node
    case 'var':
      return reads.get(node.name) ?? node
    case 'bin':
    case 'cmp':
    case 'and':
    case 'or':
    case 'concat':
    case 'divide':
    case 'equals':
      return { ...node, left: go(node.left), right: go(node.right) }
    case 'not':
      return { ...node, operand: go(node.operand) }
    case 'if':
      return { ...node, cond: go(node.cond), then: go(node.then), else: go(node.else) }
    case 'record':
      return { ...node, fields: node.fields.map((field) => ({ name: field.name, value: go(field.value) })) }
    case 'field':
      return { ...node, record: go(node.record) }
    case 'call':
      return { ...node, args: node.args.map(go) }
    case 'fold':
      return { ...node, array: go(node.array), init: go(node.init), body: under([node.acc, node.item], node.body) }
    case 'match':
      if (reads.has(node.on)) return rebind(node, node.on, reads)
      return { ...node, arms: node.arms.map((arm) => ({ tag: arm.tag, body: go(arm.body) })), default: node.default === null ? null : go(node.default) }
    case 'matchResult':
      if (reads.has(node.on)) return rebind(node, node.on, reads)
      return { ...node, ok: go(node.ok), err: go(node.err) }
    case 'ifNull':
      if (node.value.kind === 'var' && reads.has(node.value.name)) return rebind(node, node.value.name, reads)
      return { ...node, value: go(node.value), then: go(node.then), else: go(node.else) }
    case 'coalesce':
      return { ...node, value: go(node.value), fallback: go(node.fallback) }
    case 'cast':
    case 'ok':
      return { ...node, value: go(node.value) }
    case 'err':
      return { ...node, error: go(node.error) }
    case 'map':
    case 'filter':
      return { ...node, array: go(node.array), body: under([node.item], node.body) }
    case 'length':
      return { ...node, array: go(node.array) }
    case 'elementAt':
      return { ...node, array: go(node.array), index: go(node.index) }
    case 'slice':
      return { ...node, array: go(node.array), start: go(node.start), end: go(node.end) }
    case 'range':
      return { ...node, start: go(node.start), end: go(node.end) }
    case 'sortBy':
      return { ...node, array: go(node.array), key: under([node.item], node.key) }
    case 'get':
    case 'remove':
      return { ...node, map: go(node.map), key: go(node.key) }
    case 'set':
      return { ...node, map: go(node.map), key: go(node.key), value: go(node.value) }
    case 'size':
    case 'entries':
      return { ...node, map: go(node.map) }
    case 'closure': {
      // Captures are names, not expressions, so a captured accumulator is bound to its current value around the closure.
      const held = node.captures.find((name) => reads.has(name))
      return held === undefined ? node : rebind(node, held, reads)
    }
    case 'apply':
      return { ...node, fn: go(node.fn), args: node.args.map(go) }
    case 'bind':
      return { ...node, value: go(node.value), body: under([node.name], node.body) }
    case 'array':
      return { ...node, items: node.items.map(go) }
    case 'update':
      // The updated record must stay a variable, so a held accumulator is bound to its current value around the update.
      if (reads.has(node.record.name)) return rebind(node, node.record.name, reads)
      return { ...node, fields: node.fields.map((field) => ({ name: field.name, value: go(field.value) })) }
    case 'uncons':
      return { ...node, array: go(node.array) }
    case 'every':
    case 'some':
      return { ...node, array: go(node.array), body: under([node.item], node.body) }
  }
}

function isAssignment(node: ts.Expression): node is ts.AssignmentExpression<ts.AssignmentOperatorToken> {
  return ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
}

// The plain names a loop body assigns at statement level; an assignment anywhere else is rejected where it is compiled.
function assignedNames(statement: ts.Statement): ReadonlySet<string> {
  const names = new Set<string>()
  const visit = (node: ts.Statement): void => {
    if (ts.isBlock(node)) node.statements.forEach(visit)
    else if (ts.isIfStatement(node)) {
      visit(node.thenStatement)
      if (node.elseStatement !== undefined) visit(node.elseStatement)
    } else if (ts.isExpressionStatement(node) && isAssignment(node.expression) && ts.isIdentifier(node.expression.left)) {
      names.add(node.expression.left.text)
    }
  }
  visit(statement)
  return names
}

function statementsOf(statement: ts.Statement): readonly ts.Statement[] {
  return ts.isBlock(statement) ? statement.statements : [statement]
}

// The ifs of a loop body that statements follow in their own statement list, in source order: the ones compileJoin joins.
function joinedIfs(body: ts.Statement): readonly ts.IfStatement[] {
  const found: ts.IfStatement[] = []
  const visit = (statements: readonly ts.Statement[]): void => {
    statements.forEach((statement, i) => {
      if (!ts.isIfStatement(statement)) return
      if (i < statements.length - 1) found.push(statement)
      visit(statementsOf(statement.thenStatement))
      if (statement.elseStatement !== undefined) visit(statementsOf(statement.elseStatement))
    })
  }
  visit(statementsOf(body))
  return found
}

function loopItem(statement: ts.ForOfStatement): ts.Identifier | undefined {
  const list = statement.initializer
  if (statement.awaitModifier !== undefined || !ts.isVariableDeclarationList(list)) return undefined
  const [declaration, ...extra] = list.declarations
  const isConst = (list.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Const
  return isConst && declaration !== undefined && extra.length === 0 && ts.isIdentifier(declaration.name) ? declaration.name : undefined
}

// A loop inside a callback inside another loop reaches this handler on its own, so the check walks every ancestor.
function insideLoop(statement: ts.ForOfStatement): boolean {
  for (let node = statement.parent; node !== undefined; node = node.parent) {
    if (ts.isIterationStatement(node, false)) return true
  }
  return false
}

// N counts every for…of of the top-level function, callbacks included, so a generated name is unique in the module.
function loopPosition(statement: ts.ForOfStatement): { readonly fn: string; readonly n: number } | undefined {
  let fn: ts.Node | undefined = statement.parent
  while (fn !== undefined && !ts.isFunctionDeclaration(fn)) fn = fn.parent
  if (fn === undefined || !ts.isFunctionDeclaration(fn) || fn.name === undefined) return undefined
  const loops: ts.Node[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isForOfStatement(node)) loops.push(node)
    ts.forEachChild(node, visit)
  }
  visit(fn)
  return { fn: fn.name.text, n: loops.indexOf(statement) + 1 }
}
