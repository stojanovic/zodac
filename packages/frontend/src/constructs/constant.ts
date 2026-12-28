import { ts } from '../checker.ts'
import { type Context, declareName, EMPTY_NARROWINGS, EMPTY_SCOPE, isName, onlyExported, reject } from '../context.ts'
import type { Detail } from '../diagnostics.ts'
import { sameType, type Typed } from '../typed.ts'
import { compileType } from '../types.ts'
import { isBooleanLiteral, stripParens } from './literal.ts'

const REASON = 'At the top level, a const holds a whole number, a boolean or a fixed text, written as a literal.'

const EXAMPLE: Detail = {
  reason: REASON,
  rewrite: 'Write a function without parameters and call it where the constant is used, such as function maxAmount(): bigint { return 100n }.',
}

function isLiteral(node: ts.Expression): boolean {
  const value = stripParens(node)
  if (ts.isPrefixUnaryExpression(value) && value.operator === ts.SyntaxKind.MinusToken) return ts.isBigIntLiteral(stripParens(value.operand))
  return ts.isBigIntLiteral(value) || ts.isStringLiteral(value) || isBooleanLiteral(value)
}

/** A constant that is not accepted, written as the function that can stand for it. */
function asFunction({ checked }: Context, statement: ts.VariableStatement, declaration: ts.VariableDeclaration): Detail {
  const { name, type, initializer } = declaration
  if (initializer === undefined || type === undefined || !ts.isIdentifier(name) || !isName(name.text)) return EXAMPLE
  const text = (node: ts.Node) => node.getText(checked.sourceFile)
  const modifiers = (statement.modifiers ?? []).map((modifier) => `${text(modifier)} `).join('')
  const written = `${modifiers}function ${name.text}(): ${text(type)} { return ${text(initializer)} }`
  return { reason: REASON, rewrite: `Write a function without parameters: ${written}` }
}

/** `const MOST = 12n` at the top level. The value stands in for the name wherever it is read, so the AST has no constants. */
export function compileConstant(ctx: Context, statement: ts.VariableStatement): readonly [name: string, value: Typed] | undefined {
  const [declaration, ...extra] = statement.declarationList.declarations
  if (declaration === undefined) return reject(ctx, 'S112', statement)
  const fail = (detail: Detail): undefined => reject(ctx, { code: 'S112', detail }, statement)
  if (extra.length > 0) return fail({ reason: REASON, rewrite: 'Give each constant a const of its own.' })
  const isConst = (statement.declarationList.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Const
  const { name, initializer } = declaration
  if (!isConst || !onlyExported(statement) || !ts.isIdentifier(name) || initializer === undefined || !isLiteral(initializer)) {
    return fail(asFunction(ctx, statement, declaration))
  }
  const named = declareName(ctx, EMPTY_SCOPE, name)
  ctx.globals.add(name.text)
  if (declaration.type === undefined && ts.isStringLiteral(stripParens(initializer))) {
    return fail({ reason: REASON, rewrite: `Give the text its type, one that lists its values: const ${name.text}: State = ${initializer.getText()}.` })
  }
  const expected = declaration.type === undefined ? undefined : compileType(ctx, declaration.type)
  if (declaration.type !== undefined && expected === undefined) return undefined
  const value = ctx.compile.expr({ ctx, scope: EMPTY_SCOPE, narrowings: EMPTY_NARROWINGS, expected }, initializer)
  if (!named || value === undefined) return undefined
  // A `T | null` would be read as the value it is, where the code around it has to test for null.
  if (expected !== undefined && !sameType(expected, value.type))
    return fail({ reason: REASON, rewrite: `Give it the type of its value, not \`${declaration.type?.getText()}\`.` })
  return [name.text, value]
}
