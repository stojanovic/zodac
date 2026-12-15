import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import type { Typed } from '../typed.ts'
import { compileDivide, compileNonZero } from './division.ts'
import { compileFold } from './fold.ts'
import { compileErr, compileOk } from './result.ts'

const LIBRARY: ReadonlyMap<string, (site: Site, node: ts.CallExpression) => Typed | undefined> = new Map([
  ['ok', compileOk],
  ['err', compileErr],
  ['divide', compileDivide],
  ['remainder', compileDivide],
  ['nonZero', compileNonZero],
])

export function compileCall(site: Site, node: ts.CallExpression): Typed | undefined {
  const { ctx, scope } = site
  const callee = node.expression
  if (node.questionDotToken !== undefined || (ts.isPropertyAccessExpression(callee) && callee.questionDotToken !== undefined)) {
    return reject(ctx, 'S105', node)
  }
  if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'reduce') return compileFold(site, node)
  const library = ts.isIdentifier(callee) && ctx.stdlib.has(callee.text) ? LIBRARY.get(callee.text) : undefined
  if (library !== undefined) return library(site, node)
  const signature = ts.isIdentifier(callee) ? ctx.functions.get(callee.text) : undefined
  if (!ts.isIdentifier(callee) || signature === undefined) return reject(ctx, 'S108', node)
  const args = node.arguments.map((arg, i) => ctx.compile.expr({ ctx, scope, expected: signature.params[i] }, arg))
  const compiled = args.filter((arg) => arg !== undefined)
  if (signature.result === undefined || compiled.length !== args.length) return undefined
  return { kind: 'call', type: signature.result, fn: callee.text, args: compiled }
}
