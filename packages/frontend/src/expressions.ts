import type { AstExpr, AstType, BinOp, CmpOp } from './ast.ts'
import { ts } from './checker.ts'
import type { DiagnosticCode } from './diagnostics.ts'
import { compileBlock } from './functions.ts'
import { type Context, declareName, reject, type Scope } from './types.ts'

export type Typed = { readonly expr: AstExpr; readonly type: AstType }

const INT: AstType = { kind: 'int' }

const ARITHMETIC: ReadonlyMap<ts.SyntaxKind, BinOp> = new Map([
  [ts.SyntaxKind.PlusToken, 'add'],
  [ts.SyntaxKind.MinusToken, 'sub'],
  [ts.SyntaxKind.AsteriskToken, 'mul'],
])

const COMPARISON: ReadonlyMap<ts.SyntaxKind, CmpOp> = new Map([
  [ts.SyntaxKind.LessThanToken, 'lt'],
  [ts.SyntaxKind.LessThanEqualsToken, 'le'],
  [ts.SyntaxKind.GreaterThanToken, 'gt'],
  [ts.SyntaxKind.GreaterThanEqualsToken, 'ge'],
  [ts.SyntaxKind.EqualsEqualsEqualsToken, 'eq'],
  [ts.SyntaxKind.ExclamationEqualsEqualsToken, 'ne'],
])

export function compileExpr(ctx: Context, scope: Scope, node: ts.Expression): Typed | undefined {
  if (ts.isParenthesizedExpression(node)) return compileExpr(ctx, scope, node.expression)
  if (ts.isBigIntLiteral(node)) return { expr: { kind: 'int', value: BigInt(node.text.slice(0, -1)).toString() }, type: INT }
  if (ts.isIdentifier(node)) return compileIdentifier(ctx, scope, node)
  if (ts.isBinaryExpression(node)) return compileBinary(ctx, scope, node)
  if (ts.isPrefixUnaryExpression(node)) return compileNegation(ctx, scope, node)
  if (ts.isConditionalExpression(node)) return compileConditional(ctx, scope, node)
  if (ts.isObjectLiteralExpression(node)) return compileRecord(ctx, scope, node)
  if (ts.isPropertyAccessExpression(node)) return compileFieldRead(ctx, scope, node)
  if (ts.isCallExpression(node)) return compileCall(ctx, scope, node)
  return reject(ctx, expressionCode(node), node)
}

export function compileCondition(ctx: Context, scope: Scope, node: ts.Expression): AstExpr | undefined {
  if (ts.isParenthesizedExpression(node)) return compileCondition(ctx, scope, node.expression)
  if (!ts.isBinaryExpression(node)) return reject(ctx, 'S106', node)
  const op = COMPARISON.get(node.operatorToken.kind)
  const loose = node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsToken || node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsToken
  if (op === undefined && !loose) return reject(ctx, 'S106', node)
  const bigint = op !== undefined && ctx.checked.isBigInt(node.left) && ctx.checked.isBigInt(node.right)
  if (!bigint) reject(ctx, loose || op === 'eq' || op === 'ne' ? 'S107' : 'S106', node)
  const left = compileExpr(ctx, scope, node.left)
  const right = compileExpr(ctx, scope, node.right)
  if (op === undefined || !bigint || left === undefined || right === undefined) return undefined
  return { kind: 'cmp', op, left: left.expr, right: right.expr }
}

function compileIdentifier(ctx: Context, scope: Scope, node: ts.Identifier): Typed | undefined {
  if (!scope.has(node.text)) return reject(ctx, node.text === 'undefined' ? 'S105' : 'S108', node)
  const type = scope.get(node.text)
  return type === undefined ? undefined : { expr: { kind: 'var', name: node.text }, type }
}

function compileBinary(ctx: Context, scope: Scope, node: ts.BinaryExpression): Typed | undefined {
  const op = ARITHMETIC.get(node.operatorToken.kind)
  if (op === undefined) reject(ctx, binaryCode(node.operatorToken.kind), node)
  const left = compileExpr(ctx, scope, node.left)
  const right = compileExpr(ctx, scope, node.right)
  if (op === undefined || left === undefined || right === undefined) return undefined
  if (left.type.kind !== 'int' || right.type.kind !== 'int') return reject(ctx, 'S112', node)
  return { expr: { kind: 'bin', op, left: left.expr, right: right.expr }, type: INT }
}

function binaryCode(kind: ts.SyntaxKind): DiagnosticCode {
  if (COMPARISON.has(kind)) return 'S117'
  if (kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment) return 'S109'
  switch (kind) {
    case ts.SyntaxKind.EqualsEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsToken:
      return 'S107'
    case ts.SyntaxKind.SlashToken:
    case ts.SyntaxKind.PercentToken:
      return 'S110'
    case ts.SyntaxKind.AmpersandAmpersandToken:
    case ts.SyntaxKind.BarBarToken:
      return 'S117'
    default:
      return 'S112'
  }
}

function compileNegation(ctx: Context, scope: Scope, node: ts.PrefixUnaryExpression): Typed | undefined {
  if (node.operator !== ts.SyntaxKind.MinusToken) return reject(ctx, prefixCode(node.operator), node)
  const operand = compileExpr(ctx, scope, node.operand)
  if (operand === undefined) return undefined
  if (operand.type.kind !== 'int') return reject(ctx, 'S112', node)
  return { expr: { kind: 'bin', op: 'sub', left: { kind: 'int', value: '0' }, right: operand.expr }, type: INT }
}

function prefixCode(operator: ts.PrefixUnaryOperator): DiagnosticCode {
  switch (operator) {
    case ts.SyntaxKind.ExclamationToken:
      return 'S117'
    case ts.SyntaxKind.PlusPlusToken:
    case ts.SyntaxKind.MinusMinusToken:
      return 'S109'
    default:
      return 'S112'
  }
}

function expressionCode(node: ts.Expression): DiagnosticCode {
  switch (node.kind) {
    case ts.SyntaxKind.NumericLiteral:
      return 'S101'
    case ts.SyntaxKind.StringLiteral:
    case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
    case ts.SyntaxKind.TemplateExpression:
      return 'S115'
    case ts.SyntaxKind.TrueKeyword:
    case ts.SyntaxKind.FalseKeyword:
      return 'S117'
    case ts.SyntaxKind.NullKeyword:
      return 'S105'
    case ts.SyntaxKind.PostfixUnaryExpression:
      return 'S109'
    default:
      return 'S112'
  }
}

function compileConditional(ctx: Context, scope: Scope, node: ts.ConditionalExpression): Typed | undefined {
  const cond = compileCondition(ctx, scope, node.condition)
  const then = compileExpr(ctx, scope, node.whenTrue)
  const otherwise = compileExpr(ctx, scope, node.whenFalse)
  if (cond === undefined || then === undefined || otherwise === undefined) return undefined
  return { expr: { kind: 'if', cond, then: then.expr, else: otherwise.expr }, type: then.type }
}

type Entry = { readonly name: string; readonly value: Typed | undefined }

function compileRecord(ctx: Context, scope: Scope, node: ts.ObjectLiteralExpression): Typed | undefined {
  const entries = node.properties.map((property) => compileProperty(ctx, scope, property))
  const alias = ctx.checked.recordAlias(node)
  if (alias === undefined || !ctx.types.has(alias)) return reject(ctx, 'S114', node)
  const decl = ctx.types.get(alias)
  if (decl === undefined) return undefined
  const values = new Map(entries.flatMap((entry) => (entry === undefined ? [] : [[entry.name, entry.value] as const])))
  const exact = values.size === entries.length && values.size === decl.fields.length && decl.fields.every((field) => values.has(field.name))
  if (!exact) return reject(ctx, 'S114', node)
  const fields: { readonly name: string; readonly value: AstExpr }[] = []
  for (const field of decl.fields) {
    const value = values.get(field.name)
    if (value === undefined) return undefined
    fields.push({ name: field.name, value: value.expr })
  }
  return { expr: { kind: 'record', type: decl.name, fields }, type: { kind: 'record', name: decl.name } }
}

function compileProperty(ctx: Context, scope: Scope, property: ts.ObjectLiteralElementLike): Entry | undefined {
  if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.name)) {
    return { name: property.name.text, value: compileExpr(ctx, scope, property.initializer) }
  }
  if (ts.isShorthandPropertyAssignment(property) && property.objectAssignmentInitializer === undefined) {
    return { name: property.name.text, value: compileIdentifier(ctx, scope, property.name) }
  }
  return undefined
}

function compileFieldRead(ctx: Context, scope: Scope, node: ts.PropertyAccessExpression): Typed | undefined {
  if (node.questionDotToken !== undefined) return reject(ctx, 'S105', node)
  const record = compileExpr(ctx, scope, node.expression)
  if (record === undefined) return undefined
  if (record.type.kind !== 'record') return reject(ctx, 'S112', node)
  const decl = ctx.types.get(record.type.name)
  if (decl === undefined) return undefined
  const field = decl.fields.find((candidate) => candidate.name === node.name.text)
  if (field === undefined) return reject(ctx, 'S112', node)
  return { expr: { kind: 'field', record: record.expr, name: field.name }, type: field.type }
}

function compileCall(ctx: Context, scope: Scope, node: ts.CallExpression): Typed | undefined {
  const callee = node.expression
  if (node.questionDotToken !== undefined || (ts.isPropertyAccessExpression(callee) && callee.questionDotToken !== undefined)) {
    return reject(ctx, 'S105', node)
  }
  if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'reduce') return compileFold(ctx, scope, node)
  if (!ts.isIdentifier(callee) || !ctx.functions.has(callee.text)) return reject(ctx, 'S108', node)
  const signature = ctx.functions.get(callee.text)
  const args = node.arguments.map((arg) => compileExpr(ctx, scope, arg))
  const compiled = args.filter((arg) => arg !== undefined)
  if (signature === undefined || compiled.length !== args.length) return undefined
  return { expr: { kind: 'call', fn: callee.text, args: compiled.map((arg) => arg.expr) }, type: signature.result }
}

type FoldCallback = { readonly acc: ts.Identifier; readonly item: ts.Identifier; readonly body: ts.ConciseBody }

function compileFold(ctx: Context, scope: Scope, node: ts.CallExpression): Typed | undefined {
  const [callbackNode, init, ...extra] = node.arguments
  const callback = callbackNode === undefined ? undefined : foldCallback(callbackNode)
  if (callback === undefined || init === undefined || extra.length > 0 || !ts.isPropertyAccessExpression(node.expression)) {
    return reject(ctx, 'S108', node)
  }
  const array = compileExpr(ctx, scope, node.expression.expression)
  if (array !== undefined && array.type.kind !== 'array') return reject(ctx, 'S108', node)
  const initial = compileExpr(ctx, scope, init)
  const accNamed = declareName(ctx, scope, callback.acc)
  const withAcc = new Map(scope).set(callback.acc.text, initial?.type)
  const itemNamed = declareName(ctx, withAcc, callback.item)
  const element = array?.type.kind === 'array' ? array.type.element : undefined
  const inner = new Map(withAcc).set(callback.item.text, element)
  const body = ts.isBlock(callback.body) ? compileBlock(ctx, inner, callback.body) : compileExpr(ctx, inner, callback.body)?.expr
  if (array === undefined || initial === undefined || !accNamed || !itemNamed || body === undefined) return undefined
  return {
    expr: { kind: 'fold', array: array.expr, init: initial.expr, acc: callback.acc.text, item: callback.item.text, body },
    type: initial.type,
  }
}

function foldCallback(node: ts.Expression): FoldCallback | undefined {
  if (!ts.isArrowFunction(node) || node.modifiers !== undefined || node.typeParameters !== undefined) return undefined
  const [acc, item, ...extra] = node.parameters.map(plainName)
  if (acc === undefined || item === undefined || extra.length > 0) return undefined
  return { acc, item, body: node.body }
}

function plainName(param: ts.ParameterDeclaration): ts.Identifier | undefined {
  const plain = param.dotDotDotToken === undefined && param.questionToken === undefined && param.initializer === undefined
  return plain && ts.isIdentifier(param.name) ? param.name : undefined
}
