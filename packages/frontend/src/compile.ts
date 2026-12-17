import path from 'node:path'
import type { AstFunction, AstModule, AstTypeDecl } from './ast.ts'
import { openFile, ts } from './checker.ts'
import { brandConstructor } from './constructs/brand.ts'
import { loopRecords } from './constructs/loop.ts'
import { type Context, reject } from './context.ts'
import { type Diagnostic, type DiagnosticCode, diagnostic, STDLIB_NAMES } from './diagnostics.ts'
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
    stdlib: new Set(),
    checkedBrands: new Set(),
    compile: { expr: compileExpr, block: compileBlock },
  }
  const types: (AstTypeDecl | undefined)[] = []
  const functions: (AstFunction | undefined)[] = []
  const checkedBrands = new Map<string, ts.TypeAliasDeclaration>()
  const constructors = new Map<string, (TypedFunction | undefined)[]>()
  for (const statement of checked.sourceFile.statements) {
    if (ts.isTypeAliasDeclaration(statement)) {
      types.push(compileTypeDecl(ctx, statement))
      if (ctx.checkedBrands.has(statement.name.text)) checkedBrands.set(statement.name.text, statement)
    } else if (ts.isFunctionDeclaration(statement)) {
      const fn = compileFunction(ctx, statement)
      const brand = brandConstructor(ctx, statement)?.brand
      if (brand !== undefined) constructors.set(brand, [...(constructors.get(brand) ?? []), fn])
      functions.push(serialise(fn))
    } else if (ts.isImportDeclaration(statement)) compileImport(ctx, statement)
    else reject(ctx, topLevelCode(statement), statement)
  }
  for (const [name, node] of checkedBrands) {
    if (constructors.get(name)?.length !== 1) reject(ctx, 'S123', node)
  }
  // A checked brand whose check cannot be filled is dropped rather than written with check null, which would read as unchecked.
  const definedTypes = types
    .map((decl) => (decl?.kind === 'brand' && ctx.checkedBrands.has(decl.name) ? withCheck(decl, constructors.get(decl.name)) : decl))
    .filter((decl) => decl !== undefined)
  const definedFunctions = functions.filter((fn) => fn !== undefined)
  // A part can only be missing after a diagnostic; the length checks keep a missed report from becoming a pass.
  if (ctx.diagnostics.length > 0 || definedTypes.length !== types.length || definedFunctions.length !== functions.length) {
    return { ok: false, diagnostics: ctx.diagnostics.toSorted((a, b) => a.line - b.line || a.column - b.column) }
  }
  const loops = loopRecords(
    ctx,
    definedFunctions.map((fn) => fn.name),
  )
  return { ok: true, module: { version: 4, source, types: [...definedTypes, ...loops], functions: definedFunctions } }
}

export function compileImport(ctx: Context, node: ts.ImportDeclaration): void {
  const clause = node.importClause
  const bindings = clause?.namedBindings
  const fromStdlib = ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === '@zodac/stdlib'
  if (!fromStdlib || clause?.name !== undefined || bindings === undefined || !ts.isNamedImports(bindings)) {
    reject(ctx, 'S113', node)
    return
  }
  for (const specifier of bindings.elements) {
    const name = specifier.name.text
    // A renamed import would let a stdlib name stand for another stdlib export.
    if (specifier.propertyName !== undefined || !STDLIB_NAMES.has(name)) {
      reject(ctx, 'S113', specifier)
      continue
    }
    ctx.stdlib.add(name)
    // As a global, no parameter or const can shadow the name and pass for the stdlib function.
    ctx.globals.add(name)
  }
}

function withCheck(decl: Extract<AstTypeDecl, { kind: 'brand' }>, constructors: readonly (TypedFunction | undefined)[] = []): AstTypeDecl | undefined {
  const [fn, ...extra] = constructors
  const [param] = fn?.params ?? []
  if (fn === undefined || extra.length > 0 || param === undefined || fn.body.kind !== 'if') return undefined
  return { ...decl, check: { param: param.name, predicate: toAst(fn.body.cond) } }
}

function serialise(fn: TypedFunction | undefined): AstFunction | undefined {
  return fn === undefined ? undefined : { name: fn.name, params: fn.params, result: fn.result, body: toAst(fn.body) }
}

function topLevelCode(statement: ts.Statement): DiagnosticCode {
  if (ts.isImportEqualsDeclaration(statement)) return 'S113'
  if (ts.isExportDeclaration(statement) && statement.moduleSpecifier !== undefined) return 'S113'
  return 'S112'
}
