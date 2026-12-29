import fs from 'node:fs'
import path from 'node:path'
import type { AstFunction, AstImport, AstModule, AstSignature, AstTypeDecl } from './ast.ts'
import { CALENDAR, CALENDAR_NAMES } from './calendar.ts'
import { type Checked, openFile, ts } from './checker.ts'
import { brandConstructor } from './constructs/brand.ts'
import { compileConstant } from './constructs/constant.ts'
import { loopRecords } from './constructs/loop.ts'
import { mathArgument } from './constructs/math.ts'
import { type Context, declareImport, emptyLifting, reject } from './context.ts'
import { type Diagnostic, type DiagnosticCode, diagnostic, STDLIB_NAMES } from './diagnostics.ts'
import { compileExpr } from './expressions.ts'
import { compileFunction } from './functions.ts'
import { compileBlock } from './statements.ts'
import { toAst, type Typed, type TypedFunction } from './typed.ts'
import { compileTypeDecl } from './types.ts'

export type CompileResult = { readonly ok: true; readonly module: AstModule } | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] }

const SUFFIXES: readonly string[] = ['.theorem.ts', '.zodac.ts', '.lean.ts']

// Each file is compiled once per compileFile call. `open` holds the files whose imports are being compiled, so reaching one
// of them again closes a cycle. `diagnostics` collects every file's reports, an import's before its importer's.
type Session = {
  readonly sourceRoot: string
  readonly modules: ReadonlyMap<string, string>
  readonly done: Map<string, AstModule | undefined>
  readonly open: Set<string>
  /** Each compiled file's own constants, which the AST does not hold. */
  readonly constants: Map<string, ReadonlyMap<string, Typed>>
  readonly diagnostics: Diagnostic[]
}

// `modules` maps a source-root-relative path to its Lean module name, for the imports an AST lists.
type CompileOptions = { readonly sourceRoot: string; readonly modules?: Readonly<Record<string, string>> }

export function compileFile(file: string, options: CompileOptions): CompileResult {
  const { modules, diagnostics } = compileFiles([file], options)
  const module = modules[0]
  return module === undefined ? { ok: false, diagnostics } : { ok: true, module }
}

/**
 * Compiles every file, each once, however many others import it: `diagnostics` holds each file's reports one time.
 * `modules` follows the order of `files`, with undefined for a file that was rejected or imports one that was.
 */
export function compileFiles(
  files: readonly string[],
  options: CompileOptions,
): { readonly modules: readonly (AstModule | undefined)[]; readonly diagnostics: readonly Diagnostic[] } {
  const session: Session = {
    sourceRoot: options.sourceRoot,
    modules: new Map(Object.entries(options.modules ?? {})),
    done: new Map(),
    open: new Set(),
    constants: new Map(),
    diagnostics: [],
  }
  const modules = files.map((file) => {
    if (!SUFFIXES.some((suffix) => file.endsWith(suffix))) throw new Error(`${file} is not a theorem file: its name must end in ${SUFFIXES.join(', ')}`)
    const resolved = path.resolve(file)
    return session.done.has(resolved) ? session.done.get(resolved) : compileModule(session, resolved)
  })
  return { modules, diagnostics: session.diagnostics }
}

function compileModule(session: Session, file: string): AstModule | undefined {
  const result = compileOne(session, file)
  if (!result.ok) session.diagnostics.push(...result.diagnostics)
  const module = result.ok ? result.module : undefined
  session.done.set(file, module)
  return module
}

// The result's diagnostics are this file's own: a failed import has already added its own to the session.
function compileOne(session: Session, file: string): CompileResult {
  const source = path.relative(session.sourceRoot, file).split(path.sep).join('/')
  const twin = twinOf(file)
  if (twin !== undefined) return { ok: false, diagnostics: [diagnostic('S130', { file: source, line: 1, column: 1 }, path.basename(twin))] }
  const checked = openFile(file)
  const unchecked = tscDiagnostics(checked, source)
  if (unchecked.length > 0) return { ok: false, diagnostics: unchecked }
  const ctx: Context = {
    checked,
    file: source,
    diagnostics: [],
    globals: new Set(),
    types: new Map(),
    functions: new Map(),
    constants: new Map(),
    stdlib: new Set(),
    checkedBrands: new Set(),
    lifting: emptyLifting(),
    compile: { expr: compileExpr, block: compileBlock },
  }
  session.open.add(file)
  const imports = importAll(session, ctx)
  session.open.delete(file)
  if (imports === undefined) return { ok: false, diagnostics: sorted(ctx.diagnostics) }
  const importedBrands = new Set(ctx.checkedBrands)
  const types: (AstTypeDecl | undefined)[] = []
  const functions: (AstFunction | undefined)[] = []
  const checkedBrands = new Map<string, ts.TypeAliasDeclaration>()
  const constructors = new Map<string, (TypedFunction | undefined)[]>()
  const constants = new Map<string, Typed>()
  for (const statement of checked.sourceFile.statements) {
    if (ts.isImportDeclaration(statement)) continue
    if (ts.isTypeAliasDeclaration(statement)) {
      types.push(compileTypeDecl(ctx, statement))
      if (ctx.checkedBrands.has(statement.name.text)) checkedBrands.set(statement.name.text, statement)
    } else if (ts.isFunctionDeclaration(statement)) {
      const fn = compileFunction(ctx, statement)
      const brand = brandConstructor(ctx, statement)?.brand
      // The imported brand's check is its own constructor's; a second one here could build values that check rejects.
      if (brand !== undefined && importedBrands.has(brand)) reject(ctx, 'S123', statement)
      if (brand !== undefined) constructors.set(brand, [...(constructors.get(brand) ?? []), fn])
      // A lambda becomes a definition the closure in its parent names, so Lean must see it first.
      functions.push(...ctx.lifting.lifted.splice(0).map(serialise), serialise(fn))
    } else if (ts.isVariableStatement(statement)) {
      const constant = compileConstant(ctx, statement)
      if (constant !== undefined) {
        constants.set(...constant)
        ctx.constants.set(...constant)
        continue
      }
      // Reported already, so the places that read it stay silent.
      for (const { name } of statement.declarationList.declarations) {
        if (ts.isIdentifier(name) && !ctx.constants.has(name.text)) ctx.constants.set(name.text, undefined)
      }
    } else reject(ctx, topLevelCode(statement), statement)
  }
  session.constants.set(file, constants)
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
    return { ok: false, diagnostics: sorted(ctx.diagnostics) }
  }
  const loops = loopRecords(
    ctx,
    definedFunctions.filter((fn) => fn.lifted === undefined).map((fn) => fn.name),
  )
  const listed = imports.length > 0 ? { imports } : {}
  return { ok: true, module: { version: 6, source, ...listed, types: [...definedTypes, ...loops], functions: definedFunctions } }
}

function twinOf(file: string): string | undefined {
  const suffix = SUFFIXES.find((candidate) => file.endsWith(candidate)) ?? ''
  const stem = file.slice(0, file.length - suffix.length)
  return SUFFIXES.filter((other) => other !== suffix)
    .map((other) => stem + other)
    .find(isFile)
}

function isFile(file: string): boolean {
  return fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true
}

function tscDiagnostics(checked: Checked, source: string): readonly Diagnostic[] {
  // A suppression comment would hide the very errors S100 exists to report, and the type queries
  // below assume the file passes tsc --strict.
  const suppressions = [...checked.sourceFile.text.matchAll(/@ts-(ignore|expect-error|nocheck)\b/g)]
  if (suppressions.length > 0) {
    return suppressions.map((m) => {
      const { line, character } = checked.sourceFile.getLineAndCharacterOfPosition(m.index)
      return diagnostic('S100', { file: source, line: line + 1, column: character + 1 }, `a ${m[0]} comment`)
    })
  }
  return checked.diagnostics().map(({ line, column, message }) => {
    const position = checked.sourceFile.getPositionOfLineAndCharacter(line - 1, column - 1)
    return diagnostic('S100', { file: source, line, column, detail: mathArgument(checked.sourceFile, position, message) }, message)
  })
}

function sorted(diagnostics: readonly Diagnostic[]): readonly Diagnostic[] {
  return diagnostics.toSorted((a, b) => a.line - b.line || a.column - b.column)
}

// Imports come first whatever their place in the file, as TypeScript hoists them, so every declaration is checked against
// the whole import closure. The result is undefined when an imported file failed: its uses would only repeat its reports.
function importAll(session: Session, ctx: Context): readonly AstImport[] | undefined {
  const closure = new Map<string, AstImport>()
  const owners = new Map<string, string>()
  // What each direct import itself imports.
  const reaches = new Map<string, ReadonlySet<string>>()
  let failed = false
  for (const statement of ctx.checked.sourceFile.statements) {
    const target = ts.isImportDeclaration(statement) ? compileImport(ctx, statement) : undefined
    if (target === undefined) continue
    if (session.open.has(target)) {
      reject(ctx, 'S129', statement)
      continue
    }
    const module = target === CALENDAR.source ? CALENDAR.ast : session.done.has(target) ? session.done.get(target) : compileModule(session, target)
    if (module === undefined) failed = true
    const own = module === undefined ? undefined : importOf(session, module)
    if (module !== undefined && own !== undefined) reaches.set(own.source, new Set((module.imports ?? []).map((entry) => entry.source)))
    importConstants(ctx, statement, session.constants.get(target))
    for (const entry of module === undefined || own === undefined ? [] : [...(module.imports ?? []), own]) {
      if (closure.has(entry.source)) continue
      const names = [...entry.types, ...entry.functions].map((decl) => decl.name)
      if (names.some((name) => owners.has(name))) reject(ctx, 'S116', statement)
      for (const name of names) owners.set(name, entry.source)
      closure.set(entry.source, entry)
      declareImport(ctx, entry)
    }
  }
  if (failed) return undefined
  return joinedUnder([...closure.values()], reaches)
}

// The module's Lean call table extends the last import's, which holds what that one imports. Any other import is joined to it.
function joinedUnder(closure: readonly AstImport[], reaches: ReadonlyMap<string, ReadonlySet<string>>): readonly AstImport[] {
  const last = closure.at(-1)
  const held = last === undefined ? undefined : reaches.get(last.source)
  return closure.map(({ source, module, types, functions }) => {
    const plain = { source, module, types, functions }
    return source === last?.source || held?.has(source) === true ? plain : { ...plain, joined: true }
  })
}

function importConstants(ctx: Context, statement: ts.Statement, constants: ReadonlyMap<string, Typed> | undefined): void {
  const bindings = ts.isImportDeclaration(statement) ? statement.importClause?.namedBindings : undefined
  if (bindings === undefined || !ts.isNamedImports(bindings)) return
  for (const { name } of bindings.elements) {
    const value = constants?.get(name.text)
    if (value === undefined) continue
    ctx.constants.set(name.text, value)
    ctx.globals.add(name.text)
  }
}

function importOf(session: Session, module: AstModule): AstImport {
  if (module === CALENDAR.ast) {
    return { source: CALENDAR.source, module: CALENDAR.module, types: module.types, functions: module.functions.map(signatureOf) }
  }
  const lean = session.modules.get(module.source)
  if (lean === undefined) throw new Error(`no Lean module configured for ${module.source}`)
  return { source: module.source, module: lean, types: module.types, functions: module.functions.map(signatureOf) }
}

function signatureOf({ name, typeParams, params, result }: AstFunction): AstSignature {
  return typeParams === undefined ? { name, params, result } : { name, typeParams, params, result }
}

// The result is the absolute path of the theorem file to compile, for an import of one that passed the checks, or the calendar's
// source for an import of its names from the standard library.
export function compileImport(ctx: Context, node: ts.ImportDeclaration): string | undefined {
  const clause = node.importClause
  const bindings = clause?.namedBindings
  const specifier = ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : ''
  const fromStdlib = specifier === '@zodacjs/stdlib'
  const target = fromStdlib ? undefined : theoremFile(ctx, specifier)
  if ((!fromStdlib && target === undefined) || clause?.name !== undefined || bindings === undefined || !ts.isNamedImports(bindings)) {
    reject(ctx, 'S113', node)
    return undefined
  }
  let usesCalendar = false
  for (const element of bindings.elements) {
    const name = element.name.text
    const isCalendar = fromStdlib && CALENDAR_NAMES.has(name)
    // A renamed import would let a name stand for another export, which Lean, opening the module whole, would not follow.
    if (element.propertyName !== undefined || (fromStdlib && !isCalendar && !STDLIB_NAMES.has(name))) {
      reject(ctx, 'S113', element)
      continue
    }
    usesCalendar ||= isCalendar
    if (!fromStdlib || isCalendar) continue
    ctx.stdlib.add(name)
    // As a global, no parameter or const can shadow the name and pass for the stdlib function.
    ctx.globals.add(name)
  }
  return usesCalendar ? CALENDAR.source : target
}

function theoremFile(ctx: Context, specifier: string): string | undefined {
  if (!/^\.\.?\//.test(specifier) || !SUFFIXES.some((suffix) => specifier.endsWith(suffix))) return undefined
  const target = path.resolve(path.dirname(ctx.checked.sourceFile.fileName), specifier)
  return isFile(target) ? target : undefined
}

function withCheck(decl: Extract<AstTypeDecl, { kind: 'brand' }>, constructors: readonly (TypedFunction | undefined)[] = []): AstTypeDecl | undefined {
  const [fn, ...extra] = constructors
  const [param] = fn?.params ?? []
  if (fn === undefined || extra.length > 0 || param === undefined || fn.body.kind !== 'if') return undefined
  return { ...decl, check: { param: param.name, predicate: toAst(fn.body.cond) } }
}

// The version 5 keys are left out when empty, so a module without them serialises to the same JSON text as its version 4 form.
function serialise(fn: TypedFunction | undefined): AstFunction | undefined {
  if (fn === undefined) return undefined
  const { name, typeParams = [], params, result, recursion, lifted } = fn
  return {
    name,
    ...(typeParams.length > 0 ? { typeParams } : {}),
    params,
    result,
    ...(recursion === undefined ? {} : { recursion }),
    ...(lifted === undefined ? {} : { lifted }),
    body: toAst(fn.body),
  }
}

function topLevelCode(statement: ts.Statement): DiagnosticCode {
  if (ts.isImportEqualsDeclaration(statement)) return 'S113'
  if (ts.isExportDeclaration(statement) && statement.moduleSpecifier !== undefined) return 'S113'
  return 'S112'
}
