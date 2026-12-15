import path from 'node:path'
import type { AstFunction, AstModule, AstTypeDecl } from './ast.ts'
import { openFile, ts } from './checker.ts'
import { type Context, reject } from './context.ts'
import { type Diagnostic, type DiagnosticCode, diagnostic } from './diagnostics.ts'
import { compileExpr } from './expressions.ts'
import { compileFunction } from './functions.ts'
import { compileBlock } from './statements.ts'
import { toAst, type TypedFunction } from './typed.ts'
import { compileTypeDecl } from './types.ts'

export type CompileResult = { readonly ok: true; readonly module: AstModule } | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] }

export function compileFile(file: string, options: { readonly sourceRoot: string }): CompileResult {
  const source = path.relative(options.sourceRoot, file).split(path.sep).join('/')
  const checked = openFile(file)
  // A suppression comment would hide the very errors S100 exists to report, and the type queries
  // below assume the file passes tsc --strict.
  const suppressions = [...checked.sourceFile.text.matchAll(/@ts-(ignore|expect-error|nocheck)\b/g)]
  if (suppressions.length > 0) {
    return {
      ok: false,
      diagnostics: suppressions.map((m) => {
        const { line, character } = checked.sourceFile.getLineAndCharacterOfPosition(m.index)
        return diagnostic('S100', { file: source, line: line + 1, column: character + 1 }, `a ${m[0]} comment`)
      }),
    }
  }
  const tsc = checked.diagnostics()
  if (tsc.length > 0) {
    return { ok: false, diagnostics: tsc.map((d) => diagnostic('S100', { file: source, line: d.line, column: d.column }, d.message)) }
  }
  const ctx: Context = {
    checked,
    file: source,
    diagnostics: [],
    globals: new Set(),
    types: new Map(),
    functions: new Map(),
    compile: { expr: compileExpr, block: compileBlock },
  }
  const types: (AstTypeDecl | undefined)[] = []
  const functions: (AstFunction | undefined)[] = []
  for (const statement of checked.sourceFile.statements) {
    if (ts.isTypeAliasDeclaration(statement)) types.push(compileTypeDecl(ctx, statement))
    else if (ts.isFunctionDeclaration(statement)) functions.push(serialise(compileFunction(ctx, statement)))
    else reject(ctx, topLevelCode(statement), statement)
  }
  const definedTypes = types.filter((decl) => decl !== undefined)
  const definedFunctions = functions.filter((fn) => fn !== undefined)
  // A part can only be missing after a diagnostic; the length checks keep a missed report from becoming a pass.
  if (ctx.diagnostics.length > 0 || definedTypes.length !== types.length || definedFunctions.length !== functions.length) {
    return { ok: false, diagnostics: ctx.diagnostics.toSorted((a, b) => a.line - b.line || a.column - b.column) }
  }
  return { ok: true, module: { version: 2, source, types: definedTypes, functions: definedFunctions } }
}

function serialise(fn: TypedFunction | undefined): AstFunction | undefined {
  return fn === undefined ? undefined : { name: fn.name, params: fn.params, result: fn.result, body: toAst(fn.body) }
}

function topLevelCode(statement: ts.Statement): DiagnosticCode {
  if (ts.isImportDeclaration(statement) || ts.isImportEqualsDeclaration(statement)) return 'S113'
  if (ts.isExportDeclaration(statement) && statement.moduleSpecifier !== undefined) return 'S113'
  return 'S112'
}
