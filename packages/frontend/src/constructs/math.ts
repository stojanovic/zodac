import { ts } from '../checker.ts'
import type { Detail } from '../diagnostics.ts'

const REASON = 'Math works with number, and a theorem file has only whole numbers, as bigint.'

function rewriteOf(name: string): string {
  if (name === 'min' || name === 'max') return `Write ${name}(a, b) from @zodacjs/stdlib. For three values, write ${name}(a, ${name}(b, c)).`
  if (name === 'abs') return 'Write n < 0n ? -n : n.'
  if (['trunc', 'floor', 'ceil', 'round'].includes(name)) {
    return 'Write a / b, which already drops the rest, toward zero. To round up numbers that are not negative, write (a + b - 1n) / b.'
  }
  return 'Write it with + - * / %, or calculate it outside the theorem file and pass the result.'
}

/** What to write for a call such as `Math.min(a, b)`, or undefined for any other. */
export function mathCall(node: ts.Node | undefined): Detail | undefined {
  if (node === undefined || !ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return undefined
  const { expression, name } = node.expression
  return ts.isIdentifier(expression) && expression.text === 'Math' ? { reason: REASON, rewrite: rewriteOf(name.text) } : undefined
}

/** The same for a TypeScript error at `position`, when it is that an argument of the call is a bigint. */
export function mathArgument(sourceFile: ts.SourceFile, position: number, message: string): Detail | undefined {
  if (!message.includes("to parameter of type 'number'")) return undefined
  const callAt = (node: ts.Node): Detail | undefined => {
    const isArgument = ts.isCallExpression(node) && node.arguments.some((arg) => arg.getStart(sourceFile) === position)
    return (isArgument ? mathCall(node) : undefined) ?? ts.forEachChild(node, callAt)
  }
  return callAt(sourceFile)
}
