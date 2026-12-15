import type { AstType } from '../ast.ts'
import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import { BOOL, INT, isInt, isNonZero, type Typed } from '../typed.ts'

const NON_ZERO = { kind: 'library', name: 'NonZero' } as const

const DIVISION_RESULT: AstType = { kind: 'result', value: INT, error: { kind: 'library', name: 'DivisionByZero' } }

export function compileDivision({ ctx, scope }: Site, node: ts.BinaryExpression): Typed | undefined {
  const op = node.operatorToken.kind === ts.SyntaxKind.SlashToken ? 'div' : 'mod'
  const left = ctx.compile.expr({ ctx, scope }, node.left)
  const right = ctx.compile.expr({ ctx, scope }, node.right)
  if (right !== undefined && !isNonZero(right.type)) return reject(ctx, 'S110', node)
  if (left === undefined || right === undefined) return undefined
  if (!isInt(left.type)) return reject(ctx, 'S112', node)
  return { kind: 'bin', type: INT, op, left, right }
}

export function compileDivide({ ctx, scope }: Site, node: ts.CallExpression): Typed | undefined {
  const op = ts.isIdentifier(node.expression) && node.expression.text === 'divide' ? 'div' : 'mod'
  const [leftNode, rightNode, ...extra] = node.arguments
  if (leftNode === undefined || rightNode === undefined || extra.length > 0) return reject(ctx, 'S112', node)
  const left = ctx.compile.expr({ ctx, scope, expected: INT }, leftNode)
  const right = ctx.compile.expr({ ctx, scope, expected: INT }, rightNode)
  if (left === undefined || right === undefined) return undefined
  if (!isInt(left.type) || !isInt(right.type)) return reject(ctx, 'S112', node)
  return { kind: 'divide', type: DIVISION_RESULT, op, left, right }
}

export function compileNonZero({ ctx, scope }: Site, node: ts.CallExpression): Typed | undefined {
  const [argument, ...extra] = node.arguments
  if (argument === undefined || extra.length > 0) return reject(ctx, 'S112', node)
  const value = ctx.compile.expr({ ctx, scope, expected: INT }, argument)
  if (value === undefined) return undefined
  if (!isInt(value.type)) return reject(ctx, 'S112', node)
  const type = { kind: 'nullable', inner: NON_ZERO } as const
  return {
    kind: 'if',
    type,
    cond: { kind: 'cmp', type: BOOL, op: 'ne', left: value, right: { kind: 'int', type: INT, value: '0' } },
    then: { kind: 'cast', type: NON_ZERO, brand: 'NonZero', value },
    else: { kind: 'null', type },
  }
}
