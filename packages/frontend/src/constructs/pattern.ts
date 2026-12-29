import type { AstParam, AstType } from '../ast.ts'
import { ts } from '../checker.ts'
import { bind, declareLocal, isName, narrowingOf, reject, type Site } from '../context.ts'
import type { Detail } from '../diagnostics.ts'
import { INT, letIn, type Typed } from '../typed.ts'
import { fieldType } from './field.ts'
import { unreadField, variantFieldType } from './union.ts'

/** A name with its value. Either is undefined after a diagnostic. */
export type Binding = { readonly name: string; readonly type: AstType | undefined; readonly value: Typed | undefined }

/** The site the code after a pattern sees, and the lets around it. `accepted` is false after a rejected name or element. */
type Opened = { readonly accepted: boolean; readonly site: Site; readonly bindings: readonly Binding[] }

/** The variable a pattern takes apart. `written` is the expression it stands for in the source, for messages. */
type Source = { readonly name: string; readonly type: AstType | undefined; readonly written?: ts.Expression }

const REASON = 'A pattern in braces takes fields of one record, each under one name.'

function unsupported(element: ts.BindingElement): Detail | undefined {
  if (element.dotDotDotToken !== undefined) return { reason: REASON, rewrite: `Take the fields you need by name, not \`${element.getText()}\`.` }
  if (element.initializer !== undefined) {
    return { reason: REASON, rewrite: 'Take the field without a default, and write what stands for a missing value after it: maybe ?? 0n.' }
  }
  return ts.isIdentifier(element.name)
    ? undefined
    : { reason: REASON, rewrite: 'Take a record apart one level at a time: first the field, then its own fields.' }
}

const RESERVED = 'A field can have this name, but a variable cannot: Lean keeps the word for itself.'

const LIST: Detail = {
  reason: 'A list can be of any length, so an item taken by its place may be missing.',
  rewrite: 'Read each item with elementAt(xs, 0n) from @zodacjs/stdlib, which gives null when there is none, or use a record with a name for each part.',
}

/** The names a pattern gives, also a rejected one, so that their uses are not reported as unknown. */
function namesIn(pattern: ts.BindingPattern): readonly string[] {
  return pattern.elements.flatMap((element) => {
    if (ts.isOmittedExpression(element)) return []
    return ts.isIdentifier(element.name) ? [element.name.text] : namesIn(element.name)
  })
}

function partType(site: Site, { name, type }: Source, field: string): AstType | undefined {
  if (type?.kind === 'record') return fieldType(site.ctx, type, field)
  if (type?.kind === 'union') return variantFieldType(site.ctx, { name, type, narrowing: narrowingOf(site, name) }, field)
  if (type?.kind === 'entry') return field === 'key' ? INT : field === 'value' ? type.value : undefined
  if (type?.kind !== 'uncons') return undefined
  return field === 'head' ? type.element : field === 'tail' ? { kind: 'array', element: type.element } : undefined
}

/** `{ a, b: c }` as one let per name, in the written order, each reading a field of the source. */
function openPattern(site: Site, pattern: ts.BindingPattern, source: Source): Opened {
  const { ctx } = site
  const failed = (): Opened => ({ accepted: false, site: namesIn(pattern).reduce((inner, name) => bind(inner, name, undefined), site), bindings: [] })
  if (ts.isArrayBindingPattern(pattern)) {
    reject(ctx, { code: 'S112', detail: LIST }, pattern)
    return failed()
  }
  const wrong = pattern.elements.find((element) => unsupported(element) !== undefined)
  if (wrong !== undefined) {
    reject(ctx, { code: 'S112', detail: unsupported(wrong) }, wrong)
    return failed()
  }
  const { type, name: from } = source
  let accepted = true
  let inner = site
  const bindings: Binding[] = []
  for (const element of pattern.elements) {
    const target = element.name
    if (!ts.isIdentifier(target)) continue
    const key = element.propertyName ?? target
    const field = ts.isIdentifier(key) ? key.text : ''
    const part = partType(site, source, field)
    if (part === undefined && type !== undefined) {
      const receiver = type.kind === 'union' ? { name: from, type, narrowing: narrowingOf(site, from) } : undefined
      const detail = receiver === undefined ? undefined : unreadField(ctx, { on: source.written, name: field, at: element }, receiver)
      reject(ctx, { code: 'S112', detail }, element)
    }
    // A field may be called `until`, and a variable may not.
    const isOwnName = element.propertyName !== undefined || isName(target.text)
    if (!isOwnName) reject(ctx, { code: 'S116', detail: { reason: RESERVED, rewrite: `Give it another name here: { ${field}: ${field}Value }.` } }, element)
    accepted = isOwnName && declareLocal(inner, target) && accepted
    inner = bind(inner, target.text, part)
    const value: Typed | undefined =
      part === undefined || type === undefined ? undefined : { kind: 'field', type: part, record: { kind: 'var', type, name: from }, name: field }
    bindings.push({ name: target.text, type: part, value })
  }
  return { accepted, site: inner, bindings }
}

/** Takes a compiled value apart. One that is no variable is bound first, so that it is evaluated once. */
export function openValue(
  site: Site,
  pattern: ts.BindingPattern,
  { value, written }: { readonly value: Typed | undefined; readonly written: ts.Expression },
): Opened {
  if (value === undefined || value.kind === 'var') return openPattern(site, pattern, { name: value?.name ?? '', type: value?.type, written })
  const name = 'fields__read'
  const opened = openPattern(site, pattern, { name, type: value.type, written })
  return { ...opened, bindings: [{ name, type: value.type, value }, ...opened.bindings] }
}

/** A parameter or the item of a loop: a plain name, or a pattern over a variable that gets the name `generated`. */
export function bindTarget(
  site: Site,
  target: ts.BindingName,
  { type, generated }: { readonly type: AstType | undefined; readonly generated: string },
): Opened & { readonly name: string } {
  if (!ts.isIdentifier(target)) return { ...openPattern(site, target, { name: generated, type }), name: generated }
  return { name: target.text, accepted: declareLocal(site, target), site: bind(site, target.text, type), bindings: [] }
}

/** Takes the parameters apart that are patterns, in order, at a site that holds every parameter already. */
export function openParams(site: Site, node: ts.SignatureDeclaration, params: readonly (AstParam | undefined)[]): Opened {
  return node.parameters.reduce<Opened>(
    (outer, { name: target }, i) => {
      if (ts.isIdentifier(target)) return outer
      const opened = openPattern(outer.site, target, { name: params[i]?.name ?? '', type: params[i]?.type })
      return { accepted: outer.accepted && opened.accepted, site: opened.site, bindings: [...outer.bindings, ...opened.bindings] }
    },
    { accepted: true, site, bindings: [] },
  )
}

/** The lets of `bindings` around a body. Undefined when any part of it failed. */
export function enclose(bindings: readonly Binding[], body: Typed | undefined): Typed | undefined {
  return bindings.reduceRight<Typed | undefined>(
    (inner, { name, type, value }) =>
      inner === undefined || type === undefined || value === undefined ? undefined : letIn(type, { name, value, body: inner }),
    body,
  )
}

/** The names of parameters that are patterns: `params`, or by their place when the function already uses that name or has it twice. */
export function patternNames(node: ts.SignatureDeclaration, globals: ReadonlySet<string>): readonly (string | undefined)[] {
  if (node.parameters.every((param) => ts.isIdentifier(param.name))) return node.parameters.map(() => undefined)
  const mentions = (child: ts.Node): boolean => (ts.isIdentifier(child) && child.text === 'params') || ts.forEachChild(child, mentions) === true
  let isFree = !globals.has('params') && !mentions(node)
  return node.parameters.map((param, i) => {
    if (ts.isIdentifier(param.name)) return undefined
    const name = isFree ? 'params' : `params__${i + 1}`
    isFree = false
    return name
  })
}
