import type { Field } from './program.ts'
import { local, shape } from './shapes-lists.ts'
import { BOOL, caseOf, comparison, hasInt, holding, INT, nullable, operation, payload, read, sharedUnion, type Variant } from './shapes-values.ts'
import { LEAN_WORDS } from './words.ts'
import type { ShapeWriter, World } from './world.ts'

/** A union, one of its variants that holds an int, and all others, which tests rule out. */
function variantLeft(world: World): { readonly held: Field; readonly last: Variant; readonly others: readonly Variant[]; readonly amount: string } {
  const union = world.union('payload')
  const held = local(world, union)
  const last = world.random.pick(union.variants.filter(hasInt))
  const others = world.random.shuffled(union.variants.filter((variant) => variant !== last))
  const amount = read(held, world.random.pick(last.fields.filter((field) => field.type.kind === 'int')))
  return { held, last, others, amount }
}

/** A type whose values === compares, and a variable of it. */
function comparable(world: World): Field {
  return local(world, world.random.pick([INT, BOOL, world.idType(), world.choice()]))
}

/** A pattern that takes the fields of a record, some under another name, and the variables it gives. */
function pattern(world: World, fields: readonly Field[]): { readonly text: string; readonly taken: readonly Field[] } {
  const parts = fields.map((field) => (world.random.chance(60) ? { text: field.name, taken: field } : renamed(world, field)))
  return { text: `{ ${world.random.shuffled(parts.map(({ text }) => text)).join(', ')} }`, taken: parts.map(({ taken }) => taken) }
}

function renamed(world: World, field: Field): { readonly text: string; readonly taken: Field } {
  const variable = local(world, field.type)
  return { text: `${field.name}: ${variable.name}`, taken: variable }
}

const equality = (world: World): string => world.random.pick(['===', '!=='])

export const ORDINARY_SHAPES: readonly ShapeWriter[] = [
  shape('variant-left', (world) => {
    const { held, last, others } = variantLeft(world)
    const other = local(world, INT)
    const guards = others.map((variant) => `if (${held.name}.kind === '${variant.tag}') return ${payload(world, [held, other], variant)}`)
    return { params: [held, other], result: INT, body: [...guards, `return ${payload(world, [held, other], last)}`] }
  }),

  shape('variant-left-joined', (world) => {
    const { held, others, amount } = variantLeft(world)
    const other = local(world, INT)
    const compared = comparison(world, amount, world.int([other], 1))
    if (world.random.chance(50)) {
      return {
        params: [held, other],
        result: BOOL,
        body: [`return ${[...others.map((each) => `${held.name}.kind === '${each.tag}'`), compared].join(' || ')}`],
      }
    }
    const tested = [...others.map((each) => `${held.name}.kind !== '${each.tag}'`), compared].join(' && ')
    return { params: [held, other], result: INT, body: [`return ${tested} ? ${operation(world, amount, other.name)} : ${world.int([other], 1)}`] }
  }),

  shape('variant-left-switched', (world) => {
    const { held, last, others } = variantLeft(world)
    const other = local(world, INT)
    const [first, ...rest] = others
    if (first === undefined) throw new Error('a union has two variants or more')
    const answer = (variant: Variant) => payload(world, [held, other], variant)
    const cases = world.random.shuffled([last, ...rest]).flatMap((variant) => caseOf(`case '${variant.tag}'`, answer(variant)))
    return {
      params: [held, other],
      result: INT,
      body: [`if (${held.name}.kind === '${first.tag}') return ${answer(first)}`, `switch (${held.name}.kind) {`, ...cases, '}'],
    }
  }),

  shape('nullable-compared', (world) => {
    const value = comparable(world)
    const maybe = local(world, nullable(value.type))
    const amount = local(world, INT)
    const params = [maybe, value, amount]
    const tested = `${maybe.name} ${equality(world)} ${value.name}`
    const joined = world.random.pick([tested, `${tested} && ${comparison(world, amount.name, world.int([], 0))}`, `${amount.name} > 0n || ${tested}`])
    if (world.random.chance(40)) return { params, result: BOOL, body: [`return ${joined}`] }
    return { params, result: INT, body: [`if (${joined}) return ${world.int([amount], 1)}`, `return ${world.int([amount], 1)}`] }
  }),

  shape('nullables-compared', (world) => {
    const { type } = comparable(world)
    const { param, fields } = holding(world, nullable(type))
    const other = local(world, nullable(type))
    const tested = `${read(param, fields[0])} ${equality(world)} ${other.name}`
    if (world.random.chance(50)) return { params: [param, other], result: BOOL, body: [`return ${tested}`] }
    return { params: [param, other], result: INT, body: [`return ${tested} ? ${world.int([], 0)} : ${world.int([], 0)}`] }
  }),

  shape('nullable-included', (world) => {
    const value = comparable(world)
    const items = local(world, { kind: 'array', of: nullable(value.type) })
    const wanted = world.random.chance(50) ? value : { name: value.name, type: nullable(value.type) }
    const found = `${items.name}.includes(${wanted.name})`
    const flag = local(world, BOOL)
    const params = [items, wanted, flag]
    if (world.random.chance(40)) return { params, result: INT, body: [`return ${found} ? ${world.int([], 0)} : ${world.int([], 0)}`] }
    return {
      params,
      result: BOOL,
      body: [`return ${world.random.pick([found, `!${found}`, `${flag.name} && ${found}`, `${found} || ${items.name}.includes(null)`])}`],
    }
  }),

  shape('union-field-read', (world) => {
    const { type, amount, flag } = sharedUnion(world)
    const { param, fields } = holding(world, type, INT)
    const held = read(param, fields[0])
    const total = operation(world, `${held}.${amount}`, read(param, fields[1]))
    return { params: [param], result: INT, body: [`return ${held}.${flag} ? ${total} : ${held}.${amount}`] }
  }),

  shape('keyword-field', (world) => {
    const [first, second] = world.random.shuffled(LEAN_WORDS)
    const name = world.name('type')
    const text = world.random.chance(50)
      ? `{ readonly ${first}: bigint; readonly ${second}: boolean }`
      : `{ readonly kind: '${world.name('tag')}'; readonly ${first}: bigint; readonly ${second}: boolean } | { readonly kind: '${world.name('tag')}'; readonly ${first}: bigint; readonly ${second}: boolean }`
    world.declareType({ name, text: `export type ${name} = ${text}`, uses: [] })
    const [held, other] = [local(world, { kind: 'text', text: name }), local(world, INT)]
    const amount = `${held.name}.${first}`
    return { params: [held, other], result: INT, body: [`return ${held.name}.${second} ? ${operation(world, amount, other.name)} : ${amount}`] }
  }),

  shape('literal-divisor', (world) => {
    const [amount, rate] = [local(world, INT), local(world, INT)]
    const divisor = `${world.random.pick([2, 7, 60, 100, 10_000])}n`
    const divided = `(${operation(world, amount.name, world.int([rate], 1))})`
    return {
      params: [amount, rate],
      result: INT,
      body: [`return ${operation(world, `${divided} ${world.random.pick(['/', '/', '%'])} ${divisor}`, rate.name)}`],
    }
  }),

  shape('const-destructured', (world) => {
    const { param, fields } = holding(world, INT, BOOL)
    const { text, taken } = pattern(world, fields)
    const [amount, flag] = taken as [Field, Field]
    const other = local(world, INT)
    const written = operation(world, amount.name, other.name)
    return { params: [param, other], result: INT, body: [`const ${text} = ${param.name}`, `return ${flag.name} ? ${written} : ${amount.name}`] }
  }),

  shape('parameter-destructured', (world) => {
    const { type, fields } = world.record(INT, BOOL)
    const { text, taken } = pattern(world, fields)
    const [amount, flag] = taken as [Field, Field]
    const other = local(world, INT)
    if (world.random.chance(40)) {
      const written = operation(world, amount.name, other.name)
      return { params: [{ name: text, type }, other], result: INT, body: [`return ${flag.name} ? ${written} : ${other.name}`] }
    }
    const items = local(world, { kind: 'array', of: type })
    const sum = local(world, INT)
    if (world.random.chance(50)) {
      const loop = [`for (const ${text} of ${items.name}) {`, `  if (${flag.name}) ${sum.name} += ${amount.name}`, '}']
      return { params: [items, other], result: INT, body: [`let ${sum.name} = ${other.name}`, ...loop, `return ${sum.name}`] }
    }
    const step = `${flag.name} ? ${sum.name} + ${amount.name} : ${sum.name}`
    return { params: [items, other], result: INT, body: [`return ${items.name}.reduce((${sum.name}, ${text}) => ${step}, ${other.name})`] }
  }),

  shape('constant', (world) => {
    const name = world.name('type')
    const value = `${world.random.pick(['', '', '-'])}${world.random.pick([1, 7, 12, 100, 10_000])}n`
    world.declareType({ name, text: `const ${name} = ${value}`, uses: [] })
    const [amount, other] = [local(world, INT), local(world, INT)]
    const written = `${amount.name} ${world.random.pick(['/', '%', '+', '*'])} ${name}`
    return { params: [amount, other], result: INT, body: [`return ${comparison(world, other.name, name)} ? ${written} : ${name}`] }
  }),

  shape('local-named-as-field', (world) => {
    const { held, last, others, amount } = variantLeft(world)
    const other = local(world, INT)
    const own = amount.slice(held.name.length + 1)
    const guards = world.random.chance(50)
      ? [`if (${held.name}.kind !== '${last.tag}') return ${other.name}`]
      : others.map((variant) => `if (${held.name}.kind === '${variant.tag}') return ${other.name}`)
    return {
      params: [held, other],
      result: INT,
      body: [
        ...guards,
        `const ${own} = ${operation(world, world.random.pick([amount, other.name]), world.int([other], 0))}`,
        `return ${operation(world, own, amount)}`,
      ],
    }
  }),
]
