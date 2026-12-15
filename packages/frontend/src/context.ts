import type { AstType, AstTypeDecl } from './ast.ts'
import { type Checked, ts } from './checker.ts'
import { type Diagnostic, type DiagnosticCode, diagnostic, RESERVED_NAMES } from './diagnostics.ts'
import type { Type, Typed } from './typed.ts'

// The result is undefined when any part of the signature failed. Each parameter type that compiled is kept anyway,
// so a literal argument still gets the type TypeScript gives it instead of a second report.
type Signature = { readonly params: readonly (AstType | undefined)[]; readonly result: AstType | undefined }

export type Site = { readonly ctx: Context; readonly scope: Scope; readonly expected?: Type }

type Compilers = {
  readonly expr: (site: Site, node: ts.Expression) => Typed | undefined
  readonly block: (site: Site, block: ts.Block) => Typed | undefined
}

// A type name mapped to undefined was declared but failed to compile; its uses stay silent because the failure is already reported.
export type Context = {
  readonly checked: Checked
  readonly file: string
  readonly diagnostics: Diagnostic[]
  readonly globals: Set<string>
  readonly types: Map<string, AstTypeDecl | undefined>
  readonly functions: Map<string, Signature>
  readonly compile: Compilers
}

type Scope = ReadonlyMap<string, AstType | undefined>

export const EMPTY_SCOPE: Scope = new Map()

const NAME = /^[A-Za-z][A-Za-z0-9]*$/

export function reject(ctx: Context, code: DiagnosticCode, node: ts.Node): undefined {
  const sourceFile = ctx.checked.sourceFile
  const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
  ctx.diagnostics.push(diagnostic(code, { file: ctx.file, line: line + 1, column: character + 1 }, node.getText(sourceFile)))
  return undefined
}

export function declareName(ctx: Context, scope: Scope, name: ts.Identifier): boolean {
  const text = name.text
  if (NAME.test(text) && !RESERVED_NAMES.has(text) && !ctx.globals.has(text) && !scope.has(text)) return true
  reject(ctx, 'S116', name)
  return false
}

export function onlyExported(node: ts.HasModifiers): boolean {
  return (node.modifiers ?? []).every((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
}
