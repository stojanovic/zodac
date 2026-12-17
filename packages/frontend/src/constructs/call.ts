import { ts } from '../checker.ts'
import { reject, type Site } from '../context.ts'
import type { Typed } from '../typed.ts'
import {
  compileConcat,
  compileElementAt,
  compileEquals,
  compileFilter,
  compileLength,
  compileMap,
  compileRange,
  compileSlice,
  compileSortBy,
} from './collections.ts'
import { compileDivide, compileNonZero } from './division.ts'
import { compileFold } from './fold.ts'
import { compileEmptyMap, compileEntries, compileGet, compileRemove, compileSet, compileSize } from './ordered-map.ts'
import { compileErr, compileOk } from './result.ts'

type Compile = (site: Site, node: ts.CallExpression) => Typed | undefined

type Library = { readonly arity: number; readonly compile: Compile }

const LIBRARY: ReadonlyMap<string, Library> = new Map([
  ['ok', { arity: 1, compile: compileOk }],
  ['err', { arity: 1, compile: compileErr }],
  ['divide', { arity: 2, compile: compileDivide }],
  ['remainder', { arity: 2, compile: compileDivide }],
  ['nonZero', { arity: 1, compile: compileNonZero }],
  ['length', { arity: 1, compile: compileLength }],
  ['elementAt', { arity: 2, compile: compileElementAt }],
  ['slice', { arity: 3, compile: compileSlice }],
  ['range', { arity: 2, compile: compileRange }],
  ['sortBy', { arity: 2, compile: compileSortBy }],
  ['equals', { arity: 2, compile: compileEquals }],
  ['emptyMap', { arity: 0, compile: compileEmptyMap }],
  ['get', { arity: 2, compile: compileGet }],
  ['set', { arity: 3, compile: compileSet }],
  ['remove', { arity: 2, compile: compileRemove }],
  ['size', { arity: 1, compile: compileSize }],
  ['entries', { arity: 1, compile: compileEntries }],
])

// Each handler checks that the receiver is an array, so the same name on another value is S108.
const METHODS: ReadonlyMap<string, Compile> = new Map([
  ['reduce', compileFold],
  ['map', compileMap],
  ['filter', compileFilter],
  ['concat', compileConcat],
])

export function compileCall(site: Site, node: ts.CallExpression): Typed | undefined {
  const { ctx, scope, narrowings } = site
  const callee = node.expression
  if (node.questionDotToken !== undefined || (ts.isPropertyAccessExpression(callee) && callee.questionDotToken !== undefined)) {
    return reject(ctx, 'S105', node)
  }
  const method = ts.isPropertyAccessExpression(callee) ? METHODS.get(callee.name.text) : undefined
  if (method !== undefined) return method(site, node)
  const library = ts.isIdentifier(callee) && ctx.stdlib.has(callee.text) ? LIBRARY.get(callee.text) : undefined
  // A spread tuple passes TypeScript's count with another number of written arguments, and the handlers read them by position.
  if (library !== undefined) return node.arguments.length === library.arity ? library.compile(site, node) : reject(ctx, 'S112', node)
  const signature = ts.isIdentifier(callee) ? ctx.functions.get(callee.text) : undefined
  if (!ts.isIdentifier(callee) || signature === undefined) return reject(ctx, 'S108', node)
  const args = node.arguments.map((arg, i) => ctx.compile.expr({ ctx, scope, narrowings, expected: signature.params[i] }, arg))
  const compiled = args.filter((arg) => arg !== undefined)
  if (signature.result === undefined || compiled.length !== args.length) return undefined
  return { kind: 'call', type: signature.result, fn: callee.text, args: compiled }
}
