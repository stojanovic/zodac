import { STDLIB_NAMES } from '@zodacjs/frontend'

export type Type =
  | { readonly kind: 'int' }
  | { readonly kind: 'bool' }
  /** A `string`, or the brand of that name. */
  | { readonly kind: 'id'; readonly name?: string }
  | ChoiceType
  | RecordType
  | UnionType
  | { readonly kind: 'nullable'; readonly of: Type }
  | { readonly kind: 'array'; readonly of: Type }
  /** Anything a shape writes by hand, such as `Result<bigint, Refusal>`. */
  | { readonly kind: 'text'; readonly text: string }
export type Field = { readonly name: string; readonly type: Type }
export type ChoiceType = { readonly kind: 'choice'; readonly name: string; readonly values: readonly string[] }
export type RecordType = { readonly kind: 'record'; readonly name: string; readonly fields: readonly Field[] }
export type UnionType = {
  readonly kind: 'union'
  readonly name: string
  readonly variants: readonly { readonly tag: string; readonly fields: readonly Field[] }[]
}

/** `uses` names the declared types and functions the text mentions. */
export type TypeDecl = { readonly name: string; readonly text: string; readonly uses: readonly string[] }
export type FunctionDecl = {
  readonly name: string
  /** The shape's name from the reference file. */
  readonly shape: string
  readonly params: readonly Field[]
  readonly result: Type
  readonly text: string
  readonly uses: readonly string[]
}
export type Program = { readonly types: readonly TypeDecl[]; readonly functions: readonly FunctionDecl[] }

export function typeText(type: Type): string {
  switch (type.kind) {
    case 'int':
      return 'bigint'
    case 'bool':
      return 'boolean'
    case 'id':
      return type.name ?? 'string'
    case 'choice':
    case 'record':
    case 'union':
      return type.name
    case 'nullable':
      return type.of.kind === 'nullable' ? typeText(type.of) : `${operand(type.of)} | null`
    case 'array':
      return `readonly ${operand(type.of)}[]`
    case 'text':
      return type.text
  }
}

function operand(type: Type): string {
  const text = typeText(type)
  return /^\w+$/.test(text) ? text : `(${text})`
}

/** The TypeScript source: the import of what it uses from @zodacjs/stdlib, then the types, then the functions, in order. */
export function printProgram(program: Program): string {
  const types = program.types.map((decl) => decl.text)
  const functions = program.functions.map((fn) => fn.text)
  const names = stdlibNames([...types, ...functions].join('\n'))
  const listed = names.map((name) => (/^[A-Z]/.test(name) ? `type ${name}` : name)).join(', ')
  const imports = names.length === 0 ? [] : [`import { ${listed} } from '@zodacjs/stdlib'`]
  return `${[...imports, ...types, ...functions].join('\n\n')}\n`
}

function stdlibNames(text: string): readonly string[] {
  const code = text.replaceAll(/'[^'\n]*'|\/\/.*|\/\*[\s\S]*?\*\//g, ' ')
  // `result.ok` reads a field, while the name after the dots of a spread is a use.
  const words = code.replaceAll('...', ' ').match(/(?<![\w$.])[A-Za-z]\w*/g) ?? []
  return [...new Set(words)].filter((word) => STDLIB_NAMES.has(word)).toSorted()
}

/** Without the named function, everything that uses it directly or through others, and the types nothing needs any more. */
export function without(program: Program, name: string): Program {
  if (!program.functions.some((fn) => fn.name === name)) throw new Error(`the program has no function ${name}`)
  const all = [...program.types, ...program.functions]
  const gone = closure([name], (reached) => all.filter((decl) => decl.uses.some((used) => reached.has(used))).map((decl) => decl.name))
  const functions = program.functions.filter((fn) => !gone.has(fn.name))
  const needed = closure(
    functions.map((fn) => fn.name),
    (reached) => all.filter((decl) => reached.has(decl.name)).flatMap((decl) => decl.uses),
  )
  return { types: program.types.filter((decl) => needed.has(decl.name)), functions }
}

function closure(start: readonly string[], step: (reached: ReadonlySet<string>) => readonly string[]): ReadonlySet<string> {
  const reached = new Set(start)
  for (let before = -1; before < reached.size;) {
    before = reached.size
    for (const name of step(reached)) reached.add(name)
  }
  return reached
}
