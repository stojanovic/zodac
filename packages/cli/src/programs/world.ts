import { RESERVED_NAMES } from '@zodacjs/frontend'
import { type ChoiceType, type Field, type FunctionDecl, type Program, type RecordType, type Type, type TypeDecl, typeText, type UnionType } from './program.ts'
import type { Random } from './random.ts'
import { ADJECTIVES, NOUNS, VERBS } from './words.ts'

export type Scope = readonly Field[]
export type ShapeWriter = {
  readonly shape: string
  /** Declares one function of this shape in the world and returns it. It may ask the world for types and other functions first. */
  readonly write: (world: World) => FunctionDecl
}
export type World = {
  readonly random: Random
  /** A name nothing in the program has yet. */
  readonly name: (role: 'function' | 'type' | 'field' | 'tag' | 'local') => string
  /**
   * A record with a field of each of these types, an existing one when there is one, and the field for each. One that holds
   * an id is only for who asks for an id: others may need a value of the record, and nobody can make up an id.
   */
  readonly record: (...types: readonly Type[]) => { readonly type: RecordType; readonly fields: readonly Field[] }
  /** `plain`: no variant has fields. `payload`: at least one variant has an int field and at least one has none. */
  readonly union: (kind: 'plain' | 'payload') => UnionType
  /** A type of three or four fixed texts, two of them no plain names. */
  readonly choice: () => ChoiceType
  /** `string`, or the one brand of it that the program has. */
  readonly idType: () => Type
  /** Declares a type written by hand, such as a brand or a recursive union. */
  readonly declareType: (decl: TypeDecl) => void
  /** Adds the function to the program, with `uses` worked out from its text. */
  readonly declare: (fn: Omit<FunctionDecl, 'uses'>) => FunctionDecl
  /** A function of that shape: one the program has, or a new one. */
  readonly use: (shape: string) => FunctionDecl
  /** Expressions over what is in scope, at most `depth` operators deep. One with an operator is in parentheses, so it fits anywhere. */
  readonly int: (scope: Scope, depth?: number) => string
  readonly bool: (scope: Scope, depth?: number) => string
  /** An expression for a place whose type TypeScript knows. A `text` or an `id` has to be in scope. */
  readonly value: (type: Type, scope: Scope) => string
  /** What was declared so far. */
  readonly program: () => Program
}

const INT: Type = { kind: 'int' }
const BOOL: Type = { kind: 'bool' }
const SPECIAL_TEXTS = ['in-progress', 'people:read', '2xx', 'open', 'not found']

export function createWorld(random: Random, writer: (shape: string) => ShapeWriter): World {
  const names = new Set<string>()
  const types: TypeDecl[] = []
  const functions: FunctionDecl[] = []
  const records: RecordType[] = []
  const unions: UnionType[] = []
  const choices: ChoiceType[] = []
  let brand: Type | undefined
  const expressions = expressionWriter(random)

  const name: World['name'] = (role) => {
    for (let tries = 0; ; tries++) {
      // The number ends the search in a program so large that it has used every combination.
      const candidate = `${combined(random, role)}${tries < 100 ? '' : tries}`
      if (names.has(candidate) || RESERVED_NAMES.has(candidate)) continue
      names.add(candidate)
      return candidate
    }
  }

  const claim = (declared: string): void => {
    if ([...types, ...functions].some((decl) => decl.name === declared)) throw new Error(`the program already declares ${declared}`)
    names.add(declared)
  }
  const usesOf = (text: string, self: string): readonly string[] => {
    const words = new Set(text.match(/\w+/g))
    return [...types, ...functions].map((decl) => decl.name).filter((declared) => declared !== self && words.has(declared))
  }
  const declareType = (decl: TypeDecl): void => {
    claim(decl.name)
    types.push(decl)
  }
  const declareAs = (type: RecordType | UnionType | ChoiceType, body: string): void =>
    declareType({ name: type.name, text: `export type ${type.name} = ${body}`, uses: usesOf(body, type.name) })

  const smallFields = (count: number): readonly Field[] => Array.from({ length: count }, () => ({ name: name('field'), type: random.pick([INT, INT, BOOL]) }))

  const world: World = {
    random,
    name,
    record: (...wanted) => {
      // A value of an id, or of a type written by hand, has to be in scope.
      const isGiven = (type: Type): boolean => type.kind === 'id' || type.kind === 'text' || (type.kind === 'nullable' && isGiven(type.of))
      const usable = wanted.some(isGiven) ? records : records.filter((type) => !type.fields.some((field) => isGiven(field.type)))
      const found = usable.flatMap((type) => {
        const fields = fieldsFor(random.shuffled(type.fields), wanted)
        return fields === undefined ? [] : [{ type, fields }]
      })
      if (found.length > 0) return random.pick(found)
      const fields = wanted.map((type) => ({ name: name('field'), type }))
      const others = smallFields(random.int(wanted.length === 0 ? 1 : 0, 2))
      const type: RecordType = { kind: 'record', name: name('type'), fields: random.shuffled([...fields, ...others]) }
      declareAs(type, `{ ${fieldsText(type.fields)} }`)
      records.push(type)
      return { type, fields }
    },
    union: (kind) => {
      const existing = unions.filter((type) => type.variants.every((variant) => variant.fields.length === 0) === (kind === 'plain'))
      if (existing.length > 0 && random.chance(50)) return random.pick(existing)
      const count = random.int(2, 4)
      const filled = kind === 'plain' ? 0 : random.int(1, count - 1)
      const payload = (first: Field) => random.shuffled([first, ...smallFields(random.int(0, 2))])
      const variants = Array.from({ length: count }, (_, k) => ({
        tag: name('tag'),
        fields: k < filled ? payload({ name: name('field'), type: k === 0 ? INT : random.pick([INT, BOOL]) }) : [],
      }))
      const type: UnionType = { kind: 'union', name: name('type'), variants: random.shuffled(variants) }
      declareAs(type, type.variants.map(({ tag, fields }) => `{ ${[`readonly kind: '${tag}'`, ...fields.map(fieldText)].join('; ')} }`).join(' | '))
      unions.push(type)
      return type
    },
    choice: () => {
      if (choices.length > 0 && random.chance(50)) return random.pick(choices)
      const plain = Array.from({ length: random.int(1, 2) }, () => name('tag'))
      const values = random.shuffled([...random.shuffled(SPECIAL_TEXTS).slice(0, 2), ...plain])
      const type: ChoiceType = { kind: 'choice', name: name('type'), values }
      declareAs(type, values.map((value) => `'${value}'`).join(' | '))
      choices.push(type)
      return type
    },
    idType: () => {
      if (random.chance(50)) return { kind: 'id' }
      if (brand === undefined) {
        const declared = name('type')
        declareType({ name: declared, text: `export type ${declared} = Brand<string, '${declared}'>`, uses: [] })
        brand = { kind: 'id', name: declared }
      }
      return brand
    },
    declareType,
    declare: (fn) => {
      claim(fn.name)
      const declared = { ...fn, uses: usesOf(fn.text, fn.name) }
      functions.push(declared)
      return declared
    },
    use: (shape) => {
      const existing = functions.filter((fn) => fn.shape === shape)
      return existing.length > 0 ? random.pick(existing) : writer(shape).write(world)
    },
    ...expressions,
    program: () => ({ types: [...types], functions: [...functions] }),
  }
  return world
}

function combined(random: Random, role: Parameters<World['name']>[0]): string {
  const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)
  const noun = random.pick(NOUNS)
  const adjective = random.pick(ADJECTIVES)
  const described = adjective + capital(noun)
  switch (role) {
    case 'function':
      return random.pick(VERBS) + capital(noun)
    case 'type':
      return capital(random.chance(60) ? noun : described)
    case 'tag':
      return random.chance(80) ? adjective : described
    case 'field':
    case 'local':
      return random.chance(60) ? noun : described
  }
}

const fieldText = ({ name, type }: Field): string => `readonly ${name}: ${typeText(type)}`
const fieldsText = (fields: readonly Field[]): string => fields.map(fieldText).join('; ')

/** A different field for each wanted type, or undefined when the record has too few of one. */
function fieldsFor(fields: readonly Field[], wanted: readonly Type[]): readonly Field[] | undefined {
  const left = [...fields]
  const found = wanted.flatMap((type) => {
    const at = left.findIndex((field) => typeText(field.type) === typeText(type))
    return at === -1 ? [] : left.splice(at, 1)
  })
  return found.length === wanted.length ? found : undefined
}

/** The variables of this type, and the fields of this type of the variables that hold a record. */
function readsOf(scope: Scope, type: Type): { readonly variables: readonly string[]; readonly fields: readonly string[] } {
  const wanted = typeText(type)
  const named = (fields: readonly Field[]) => fields.filter((field) => typeText(field.type) === wanted).map((field) => field.name)
  return {
    variables: named(scope),
    fields: scope.flatMap((variable) => (variable.type.kind === 'record' ? named(variable.type.fields).map((field) => `${variable.name}.${field}`) : [])),
  }
}

function expressionWriter(random: Random): Pick<World, 'int' | 'bool' | 'value'> {
  // TypeScript narrows `x` to 5n after `x === 5n` and then rejects `x === 6n`. A const may have a literal as its type from
  // the start. So only a field is compared with any expression, once in the program; every other `===` has an operator's
  // result on its other side, whose type is always bigint or boolean.
  const compared = new Set<string>()

  const reads = (scope: Scope, type: Type): readonly string[] => {
    const { variables, fields } = readsOf(scope, type)
    return [...variables, ...fields]
  }
  const literal = () => `${random.chance(50) ? random.int(0, 10) : random.int(0, 1000)}n`

  const arithmetic = (scope: Scope, depth: number): string => {
    const [left, right] = [int(scope, depth - 1), int(scope, depth - 1)]
    const operator = random.pick(['+', '-', '*', 'min', 'max'])
    return operator.startsWith('m') ? `${operator}(${left}, ${right})` : `(${left} ${operator} ${right})`
  }

  const int = (scope: Scope, depth = 2): string => {
    const known = reads(scope, INT)
    if (depth <= 0 || random.chance(20)) return known.length > 0 && random.chance(75) ? random.pick(known) : literal()
    const conditionFits = depth > 1 || reads(scope, BOOL).length > 0
    if (!conditionFits || random.chance(80)) return arithmetic(scope, depth)
    return `(${bool(scope, depth - 1)} ? ${int(scope, depth - 1)} : ${int(scope, depth - 1)})`
  }

  const ordered = (scope: Scope, depth: number): string => `(${int(scope, depth - 1)} ${random.pick(['<', '<=', '>', '>='])} ${int(scope, depth - 1)})`

  const equality = (scope: Scope, depth: number): string | undefined => {
    const fresh = readsOf(scope, INT).fields.filter((field) => !compared.has(field))
    const flags = reads(scope, BOOL)
    const options = [
      ...fresh.map((field) => ({ read: field, other: () => int(scope, depth - 1) })),
      ...(depth > 1 ? reads(scope, INT).map((read) => ({ read, other: () => arithmetic(scope, depth - 1) })) : []),
      ...(depth > 1 ? flags.map((read) => ({ read, other: () => ordered(scope, depth - 1) })) : []),
    ]
    if (options.length === 0) return undefined
    const { read, other } = random.pick(options)
    compared.add(read)
    const sides = random.chance(80) ? [read, other()] : [other(), read]
    return `(${sides.join(random.pick([' === ', ' !== ']))})`
  }

  const bool = (scope: Scope, depth = 2): string => {
    const known = reads(scope, BOOL)
    if (depth <= 0) return random.pick(known.length > 0 ? known : ['true', 'false'])
    if (known.length > 0 && random.chance(25)) return random.pick(known)
    if ((depth > 1 || known.length > 0) && random.chance(45)) {
      const operator = random.pick(['&&', '||', '!'])
      return operator === '!' ? `(!${bool(scope, depth - 1)})` : `(${bool(scope, depth - 1)} ${operator} ${bool(scope, depth - 1)})`
    }
    return (random.chance(40) ? equality(scope, depth) : undefined) ?? ordered(scope, depth)
  }

  const value = (type: Type, scope: Scope): string => {
    const known = reads(scope, type)
    if (known.length > 0 && (type.kind === 'text' || type.kind === 'id' || random.chance(50))) return random.pick(known)
    const fieldValues = (fields: readonly Field[]) => fields.map((field) => `${field.name}: ${value(field.type, scope)}`)
    switch (type.kind) {
      case 'int':
        return int(scope)
      case 'bool':
        return random.chance(30) ? random.pick(['true', 'false']) : bool(scope)
      case 'choice':
        return `'${random.pick(type.values)}'`
      case 'record':
        return `{ ${fieldValues(type.fields).join(', ')} }`
      case 'union': {
        const { tag, fields } = random.pick(type.variants)
        return `{ ${[`kind: '${tag}'`, ...fieldValues(fields)].join(', ')} }`
      }
      case 'nullable':
        return random.chance(30) ? 'null' : value(type.of, scope)
      case 'array': {
        // The frontend rejects [1n, null] as an array of bigint | null: an element has to be null or of that very type.
        const element = () => (type.of.kind === 'nullable' ? random.pick(['null', ...reads(scope, type.of)]) : value(type.of, scope))
        return `[${Array.from({ length: random.int(0, 3) }, element).join(', ')}]`
      }
      case 'id':
      case 'text':
        throw new Error(`no value of the type ${typeText(type)} is in scope, and one written by hand cannot be made up`)
    }
  }

  return { int, bool, value }
}
