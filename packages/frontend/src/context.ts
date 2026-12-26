import type { AstImport, AstType, AstTypeDecl } from './ast.ts'
import { type Checked, ts } from './checker.ts'
import { type Diagnostic, type DiagnosticCode, diagnostic, RESERVED_NAMES } from './diagnostics.ts'
import type { Type, Typed, TypedFunction } from './typed.ts'

// The result is undefined when any part of the signature failed. Each parameter type that compiled is kept anyway,
// so a literal argument still gets the type TypeScript gives it instead of a second report.
export type Signature = {
  readonly typeParams?: readonly string[]
  readonly params: readonly (AstType | undefined)[]
  readonly result: AstType | undefined
}

// What a test proved about a variable: the variant a union holds, or which half of a result.
export type Narrowing = { readonly variant: string | boolean } | { readonly ok: boolean }

// A variable whose `| null` a test has removed from its type in the scope, which a later test of a part of that type replaces.
type Present = { readonly present: true }

type Narrowings = ReadonlyMap<string, Narrowing | Present>

// `copies`: how often the code at this site is written, when nested null checks repeat it.
export type Site = {
  readonly ctx: Context
  readonly scope: Scope
  readonly narrowings: Narrowings
  readonly expected?: Type
  readonly copies?: number
}

export type Receiver<T extends AstType = AstType> = { readonly name: string; readonly type: T; readonly narrowing: Narrowing | undefined }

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
  readonly lifting: Lifting
  readonly compile: Compilers
}

type Scope = ReadonlyMap<string, AstType | undefined>

// A source function or a lifted lambda being compiled, with the lambdas and callback bindings counted in it so far.
export type Owner = { readonly name: string; readonly typeParams: readonly string[]; lambdas: number; callbacks: number }

export type Hoisted = { readonly name: string; readonly value: Typed }

// An expression compiled at one scope and set of narrowings, with the lets to wrap around it. A binding goes to the innermost
// frame, which no binder or narrowing separates from where its value was compiled.
export type Frame = { readonly scope: Scope; readonly narrowings: Narrowings; readonly bindings: Hoisted[] }

type Lifted = { readonly closure: Typed | undefined; readonly captured: ReadonlyMap<string, AstType | undefined> }

// `owners` lists the functions being compiled, innermost last. `lifted` collects the lambdas lifted from the current source
// function, each after the lambdas lifted from it. `closures` and `callbacks` remember a node compiled twice, so it is lifted
// or numbered once.
export type Lifting = {
  readonly owners: Owner[]
  readonly lifted: TypedFunction[]
  readonly frames: Frame[]
  readonly closures: Map<ts.Node, readonly Lifted[]>
  readonly callbacks: Map<ts.Node, number>
}

export function emptyLifting(): Lifting {
  return { owners: [], lifted: [], frames: [], closures: new Map(), callbacks: new Map() }
}

export const EMPTY_SCOPE: Scope = new Map()

export const EMPTY_NARROWINGS: Narrowings = new Map()

const NAME = /^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/

// The variable of `x.f`, whose fields may depend on a test. `(x).f` and `x?.f` have none, so they read a plain record field.
export function receiverOf(site: Site, node: ts.PropertyAccessExpression): Receiver | undefined {
  if (node.questionDotToken !== undefined || !ts.isIdentifier(node.expression)) return undefined
  const name = node.expression.text
  const type = site.scope.get(name)
  const narrowing = site.narrowings.get(name)
  return type === undefined ? undefined : { name, type, narrowing: narrowing === undefined || 'present' in narrowing ? undefined : narrowing }
}

// What a lifted function keeps of the narrowings: its captured names have the types they have here, but no variant.
export function presentOnly({ narrowings }: Site): Narrowings {
  return new Map([...narrowings].filter(([, narrowing]) => 'present' in narrowing))
}

export function bindPresent(site: Site, name: string, type: AstType): Site {
  const bound = bind(site, name, type)
  return { ...bound, narrowings: new Map(bound.narrowings).set(name, { present: true }) }
}

// A name is bound again only after its S116; the new value was never tested, so it starts without a narrowing.
export function bind(site: Site, name: string, type: AstType | undefined): Site {
  const narrowings = new Map(site.narrowings)
  narrowings.delete(name)
  return { ...site, scope: new Map(site.scope).set(name, type), narrowings }
}

export function reject(ctx: Context, code: DiagnosticCode, node: ts.Node): undefined {
  const sourceFile = ctx.checked.sourceFile
  const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
  const found = diagnostic(code, { file: ctx.file, line: line + 1, column: character + 1 }, node.getText(sourceFile))
  // Code that is compiled once for each check that leads to it is wrong once.
  const known = ctx.diagnostics.some((other) => other.code === code && other.line === found.line && other.column === found.column)
  if (!known) ctx.diagnostics.push(found)
  return undefined
}

export function isName(text: string): boolean {
  return NAME.test(text) && !RESERVED_NAMES.has(text)
}

export function declareName(ctx: Context, scope: Scope, name: ts.Identifier): boolean {
  return declareLocal({ ctx, scope, narrowings: EMPTY_NARROWINGS }, name)
}

export function declareLocal(site: Site, name: ts.Identifier): boolean {
  const text = name.text
  if (isName(text) && !site.ctx.globals.has(text) && !site.scope.has(text) && !boundFields(site).has(text)) return true
  reject(site.ctx, 'S116', name)
  return false
}

// The Lean pattern for a narrowed variable binds its fields by their own names, so a local of the same name would capture them.
function boundFields({ ctx, scope, narrowings }: Site): ReadonlySet<string> {
  const names = new Set<string>()
  for (const [name, narrowing] of narrowings) {
    if ('ok' in narrowing) names.add(narrowing.ok ? 'value' : 'error')
    const variant = 'variant' in narrowing ? narrowing.variant : undefined
    const type = scope.get(name)
    const decl = type?.kind === 'union' ? ctx.types.get(type.name) : undefined
    if (variant === undefined || decl?.kind !== 'union') continue
    const tagged = decl.variants.find((candidate) =>
      candidate.fields.some((field) => field.name === decl.tag && field.type.kind === 'literal' && field.type.value === variant),
    )
    for (const field of tagged?.fields ?? []) if (field.name !== decl.tag) names.add(field.name)
  }
  return names
}

// An imported name is a global like the file's own, so no local shadows it; an imported checked brand stays castable only in its own constructor.
export function declareImport(ctx: Context, imported: AstImport): void {
  for (const decl of imported.types) {
    ctx.globals.add(decl.name)
    ctx.types.set(decl.name, decl)
    if (decl.kind === 'brand' && decl.check !== null) ctx.checkedBrands.add(decl.name)
  }
  for (const fn of imported.functions) {
    ctx.globals.add(fn.name)
    ctx.functions.set(fn.name, { typeParams: fn.typeParams ?? [], params: fn.params.map((param) => param.type), result: fn.result })
  }
}

export function onlyExported(node: ts.HasModifiers): boolean {
  return (node.modifiers ?? []).every((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
}
