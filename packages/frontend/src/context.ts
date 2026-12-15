import type { AstType, AstTypeDecl } from './ast.ts'
import { type Checked, ts } from './checker.ts'
import { type Diagnostic, type DiagnosticCode, diagnostic, RESERVED_NAMES } from './diagnostics.ts'
import { okOf, type Type, type Typed, variantOf } from './typed.ts'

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
  readonly stdlib: Set<string>
  readonly checkedBrands: Set<string>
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

export function isName(text: string): boolean {
  return NAME.test(text) && !RESERVED_NAMES.has(text)
}

export function declareName(ctx: Context, scope: Scope, name: ts.Identifier): boolean {
  const text = name.text
  if (isName(text) && !ctx.globals.has(text) && !scope.has(text) && !boundFields(ctx, scope).has(text)) return true
  reject(ctx, 'S116', name)
  return false
}

// The Lean pattern for a narrowed variable binds its fields by their own names, so a local of the same name would capture them.
function boundFields(ctx: Context, scope: Scope): ReadonlySet<string> {
  const names = new Set<string>()
  for (const type of scope.values()) {
    const ok = type?.kind === 'result' ? okOf(type) : undefined
    if (ok !== undefined) names.add(ok ? 'value' : 'error')
    const variant = type?.kind === 'union' ? variantOf(type) : undefined
    const decl = type?.kind === 'union' ? ctx.types.get(type.name) : undefined
    if (variant === undefined || decl?.kind !== 'union') continue
    const tagged = decl.variants.find((candidate) =>
      candidate.fields.some((field) => field.name === decl.tag && field.type.kind === 'literal' && field.type.value === variant),
    )
    for (const field of tagged?.fields ?? []) if (field.name !== decl.tag) names.add(field.name)
  }
  return names
}

export function onlyExported(node: ts.HasModifiers): boolean {
  return (node.modifiers ?? []).every((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
}
