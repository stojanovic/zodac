import { type Field, type FunctionDecl, type Type, typeText } from './program.ts'
import type { Scope, ShapeWriter, World } from './world.ts'

const INT: Type = { kind: 'int' }
const BOOL: Type = { kind: 'bool' }
const arrayOf = (of: Type): Type => ({ kind: 'array', of })
const nullable = (of: Type): Type => ({ kind: 'nullable', of })
const mapOf = (of: Type): Type => ({ kind: 'text', text: `OrderedMap<${typeText(of)}>` })

type Written = {
  /** Only a function that calls itself needs its name before its body. */
  readonly name?: string
  readonly typeParameter?: string
  readonly params: Scope
  readonly result: Type
  readonly body: readonly string[]
}

export function shape(shapeName: string, write: (world: World) => Written): ShapeWriter {
  return {
    shape: shapeName,
    write: (world) => {
      const { name = world.name('function'), typeParameter = '', params, result, body } = write(world)
      const listed = params.map((param) => `${param.name}: ${typeText(param.type)}`).join(', ')
      const head = `export function ${name}${typeParameter}(${listed}): ${typeText(result)}`
      return world.declare({ name, shape: shapeName, params, result, text: `${head} {\n${body.map((line) => `  ${line}`).join('\n')}\n}` })
    },
  }
}

export const local = (world: World, type: Type): Field => ({ name: world.name('local'), type })

/** The type of the elements of a list: mostly a record, sometimes a plain number. */
function itemType(world: World): Type {
  const wanted = world.random.pick([[INT], [INT, INT], [INT, BOOL]])
  return world.random.chance(80) ? world.record(...wanted).type : INT
}

/** Now and then one more number the function takes. */
const extra = (world: World): Scope => (world.random.chance(35) ? [local(world, INT)] : [])

const small = (world: World): string => `${world.random.int(0, 10)}n`

/** An expression that reads this variable. One without it would leave the list or the item unused. */
function reading(variable: Field, write: () => string): string {
  const reads = (text: string) => text.split(/[^\w.]+/).some((word) => word === variable.name || word.startsWith(`${variable.name}.`))
  let text = write()
  for (let tries = 0; tries < 50 && !reads(text); tries++) text = write()
  return text
}

type Reader = { readonly item: Field; readonly others: Scope; readonly depth?: number }
const intOf = (world: World, { item, others, depth }: Reader): string => reading(item, () => world.int([item, ...others], depth))
const boolOf = (world: World, { item, others, depth }: Reader): string => reading(item, () => world.bool([item, ...others], depth))

/** One more value taken into an accumulator. Never a product: random inputs are large and lists are long. */
function combined(world: World, accumulator: string, value: string): string {
  const operator = world.random.pick(['+', '+', 'max', 'min'])
  return operator === '+' ? `${accumulator} + ${value}` : `${operator}(${accumulator}, ${value})`
}

/** The same as a statement of a loop. */
function update(world: World, accumulator: string, value: string): string {
  return world.random.chance(60) ? `${accumulator} += ${value}` : `${accumulator} = ${combined(world, accumulator, value)}`
}

function hasText(type: Type): boolean {
  switch (type.kind) {
    case 'text':
    case 'id':
      return true
    case 'nullable':
    case 'array':
      return hasText(type.of)
    case 'record':
      return type.fields.some((field) => hasText(field.type))
    case 'union':
      return type.variants.some((variant) => variant.fields.some((field) => hasText(field.type)))
    case 'int':
    case 'bool':
    case 'choice':
      return false
  }
}

type Given = { readonly type: Type; readonly text: string }
type Call = { readonly text: string; readonly params: Scope }

/**
 * A call of `fn`. Each given text goes to the first parameter of its type. The rest is an expression over the scope or a
 * new parameter of the caller, which `params` lists.
 */
function callTo(world: World, fn: FunctionDecl, from: { readonly given: readonly Given[]; readonly scope: Scope }): Call {
  const left = [...from.given]
  const params: Field[] = []
  const args = fn.params.map(({ type }) => {
    const at = left.findIndex((given) => typeText(given.type) === typeText(type))
    const [given] = at === -1 ? [] : left.splice(at, 1)
    if (given !== undefined) return given.text
    // A null or an empty array needs a declared type, and nobody can make up a value of a type written by hand.
    const writable = type.kind !== 'nullable' && type.kind !== 'array' && !hasText(type)
    if (writable && world.random.chance(50)) return world.value(type, [...from.scope, ...params])
    const param = local(world, type)
    params.push(param)
    return param.name
  })
  return { text: `${fn.name}(${args.join(', ')})`, params }
}

const asGiven = ({ name, type }: Field): Given => ({ type, text: name })

type NumberOf = { readonly before: readonly string[]; readonly value: string }

/** A number made from a call's result, whatever its type, with the statements it needs before it. */
function numberFrom(world: World, call: string, type: Type): NumberOf {
  if (type.kind === 'int') return { before: [], value: call }
  if (type.kind === 'bool') return { before: [], value: `(${call} ? 1n : 0n)` }
  const found = local(world, type)
  const isNullableInt = type.kind === 'nullable' && type.of.kind === 'int'
  return { before: [`const ${found.name} = ${call}`], value: isNullableInt ? `(${found.name} ?? ${small(world)})` : world.int([found]) }
}

function reduceOver(world: World, item: Field, { before, value }: NumberOf): string {
  const total = world.name('local')
  const next = combined(world, total, value)
  const body = before.length === 0 ? next : `{\n    ${[...before, `return ${next}`].join('\n    ')}\n  }`
  return `reduce((${total}, ${item.name}) => ${body}, ${small(world)})`
}

const loopSum = shape('loop-sum', (world) => {
  const fn = world.use('arithmetic')
  const kinds = ['record', 'union', 'int', 'bool']
  const type = kinds.flatMap((kind) => fn.params.filter((param) => param.type.kind === kind))[0]?.type ?? INT
  const [items, item, total] = [local(world, arrayOf(type)), local(world, type), world.name('local')]
  const call = callTo(world, fn, { given: [asGiven(item)], scope: [item] })
  const { before, value } = numberFrom(world, call.text, fn.result)
  const step = update(world, total, value)
  const loop = `for (const ${item.name} of ${items.name})`
  return {
    params: [items, ...call.params],
    result: INT,
    body: [
      `let ${total} = ${small(world)}`,
      ...(before.length === 0 ? [`${loop} ${step}`] : [`${loop} {`, ...[...before, step].map((line) => `  ${line}`), '}']),
      `return ${total}`,
    ],
  }
})

const loopWithCondition = shape('loop-with-condition', (world) => {
  const type = itemType(world)
  const [items, item, count] = [local(world, arrayOf(type)), local(world, type), world.name('local')]
  const others = extra(world)
  const value = world.random.chance(50) ? '1n' : intOf(world, { item, others })
  return {
    params: [items, ...others],
    result: INT,
    body: [
      `let ${count} = ${small(world)}`,
      `for (const ${item.name} of ${items.name}) {`,
      `  if (${boolOf(world, { item, others })}) ${update(world, count, value)}`,
      '}',
      `return ${count}`,
    ],
  }
})

const loopTwoAccumulators = shape('loop-two-accumulators', (world) => {
  const type = itemType(world)
  const [items, item, first, second] = [local(world, arrayOf(type)), local(world, type), local(world, INT), local(world, INT)]
  const others = extra(world)
  const accumulators = [first, second]
  const [left, right] = world.random.shuffled(accumulators.map(({ name }) => name))
  return {
    params: [items, ...others],
    result: INT,
    body: [
      ...accumulators.map(({ name }) => `let ${name} = ${small(world)}`),
      `for (const ${item.name} of ${items.name}) {`,
      ...accumulators.map(({ name }) => `  ${update(world, name, intOf(world, { item, others, depth: 1 }))}`),
      '}',
      `return ${world.random.pick([`${left} - ${right}`, `${left} + ${right}`, `max(${left}, ${right})`, `${left} > ${right} ? ${left} : ${right}`])}`,
    ],
  }
})

const collectCall = shape('collect-call', (world) => {
  const union = world.random.chance(25) ? world.union(world.random.pick(['plain', 'payload'])) : undefined
  const held = union === undefined ? undefined : world.record(INT, union)
  const item = local(world, held?.type ?? itemType(world))
  const others = extra(world)
  const field = held?.fields.find((candidate) => candidate.type === union)
  const element: Given =
    field !== undefined
      ? { type: field.type, text: `${item.name}.${field.name}` }
      : world.random.chance(30)
        ? asGiven(item)
        : { type: INT, text: intOf(world, { item, others, depth: 1 }) }
  const collected = local(world, arrayOf(element.type))
  const branches = world.random.shuffled([`[...${collected.name}, ${element.text}]`, collected.name])
  return { params: [collected, item, ...others], result: collected.type, body: [`return ${boolOf(world, { item, others })} ? ${branches.join(' : ')}`] }
})

const keepCall = shape('keep-call', (world) => {
  const { type, fields } = world.record(INT)
  const operator = world.random.pick(['<', '<=', '>', '>='])
  if (world.random.chance(30)) {
    const [best, item] = [local(world, nullable(type)), local(world, type)]
    const field = world.random.pick(fields).name
    return {
      params: [best, item],
      result: best.type,
      body: [`if (${best.name} === null) return ${item.name}`, `return ${item.name}.${field} ${operator} ${best.name}.${field} ? ${item.name} : ${best.name}`],
    }
  }
  const [best, item] = [local(world, nullable(INT)), local(world, world.random.chance(80) ? type : INT)]
  const others = extra(world)
  const value = intOf(world, { item, others, depth: 1 })
  const [left, right] = world.random.shuffled([value, best.name])
  return {
    params: [best, item, ...others],
    result: best.type,
    body: [`if (${best.name} === null) return ${value}`, `return ${left} ${operator} ${right} ? ${left} : ${right}`],
  }
})

/** A loop that hands its accumulator and each item to a function of the other shape. */
const loopThrough = (world: World, helper: string, start: string): Written => {
  const fn = world.use(helper)
  const isItem = ({ type }: Field) => type.kind !== 'text' && typeText(type) !== typeText(fn.result)
  const type = fn.params.find(isItem)?.type ?? INT
  const [items, item, kept] = [local(world, arrayOf(type)), local(world, type), local(world, fn.result)]
  const call = callTo(world, fn, { given: [asGiven(kept), asGiven(item)], scope: [item] })
  return {
    params: [items, ...call.params],
    result: fn.result,
    body: [
      `let ${kept.name}: ${typeText(fn.result)} = ${start}`,
      `for (const ${item.name} of ${items.name}) ${kept.name} = ${call.text}`,
      `return ${kept.name}`,
    ],
  }
}

const reduce = shape('reduce', (world) => {
  const type = itemType(world)
  const [items, item] = [local(world, arrayOf(type)), local(world, type)]
  const others = extra(world)
  const value = intOf(world, { item, others })
  return { params: [items, ...others], result: INT, body: [`return ${items.name}.${reduceOver(world, item, { before: [], value })}`] }
})

const filter = shape('filter', (world) => {
  const type = itemType(world)
  const [items, item] = [local(world, arrayOf(type)), local(world, type)]
  const others = extra(world)
  return { params: [items, ...others], result: items.type, body: [`return ${items.name}.filter((${item.name}) => ${boolOf(world, { item, others })})`] }
})

const map = shape('map', (world) => {
  const type = itemType(world)
  const [items, item] = [local(world, arrayOf(type)), local(world, type)]
  const others = extra(world)
  const result = world.random.pick([INT, INT, BOOL])
  const value = result === INT ? intOf(world, { item, others }) : boolOf(world, { item, others })
  return { params: [items, ...others], result: arrayOf(result), body: [`return ${items.name}.map((${item.name}) => ${value})`] }
})

/** Items of a record with a flag, or of a union, written out: Lean has to work out their type from the list. */
function withAdded(world: World): { readonly items: Field; readonly others: Scope; readonly text: string } {
  const type = world.random.chance(60) ? world.record(INT, BOOL).type : world.union('payload')
  const [items, amount, flag] = [local(world, arrayOf(type)), local(world, INT), local(world, BOOL)]
  const others = [amount, flag]
  const added = Array.from({ length: world.random.int(1, 2) }, () => world.value(type, others))
  return { items, others, text: `[...${items.name}, ${added.join(', ')}]` }
}

const itemsAdded = shape('items-added', (world) => {
  const { items, others, text } = withAdded(world)
  return { params: [items, ...others], result: items.type, body: [`return ${text}`] }
})

const addedItemsMeasured = shape('added-items-measured', (world) => {
  const { items, others, text } = withAdded(world)
  return { params: [items, ...others], result: INT, body: [`return length(${text}) + ${world.int(others, 1)}`] }
})

const mapToOther = shape('map-to-other', (world) => {
  const [items, item] = [local(world, arrayOf(INT)), local(world, INT)]
  const test = boolOf(world, { item, others: [], depth: 1 })
  if (world.random.chance(50)) {
    const branches = world.random.shuffled(['null', small(world)])
    return { params: [items], result: arrayOf(nullable(INT)), body: [`return ${items.name}.map((${item.name}) => (${test} ? ${branches.join(' : ')}))`] }
  }
  const { type, fields } = world.record(BOOL)
  const values = type.fields.map((field) => `${field.name}: ${field.name === fields[0]?.name ? test : world.value(field.type, [item])}`)
  return { params: [items], result: arrayOf(type), body: [`return ${items.name}.map((${item.name}) => ({ ${values.join(', ')} }))`] }
})

const everySome = shape('every-some', (world) => {
  const type = itemType(world)
  const [items, item] = [local(world, arrayOf(type)), local(world, type)]
  const others = extra(world)
  const tests = world.random.shuffled(['every', 'some']).map((method) => `${items.name}.${method}((${item.name}) => ${boolOf(world, { item, others })})`)
  return { params: [items, ...others], result: BOOL, body: [`return ${tests.join(world.random.pick([' && ', ' || ']))}`] }
})

const firstBy = shape('first-by', (world) => {
  const type = itemType(world)
  const [items, item] = [local(world, arrayOf(type)), local(world, type)]
  const others = extra(world)
  const key = intOf(world, { item, others, depth: world.random.int(0, 2) })
  return { params: [items, ...others], result: nullable(type), body: [`return elementAt(sortBy(${items.name}, (${item.name}) => ${key}), 0n)`] }
})

const arrayOfUnions = shape('array-of-unions', (world) => {
  const fn = world.use('union-tag-if')
  const type = fn.params.find((param) => param.type.kind === 'union')?.type ?? world.union('payload')
  const [items, item] = [local(world, arrayOf(type)), local(world, type)]
  const call = callTo(world, fn, { given: [asGiven(item)], scope: [item] })
  const amount = numberFrom(world, call.text, fn.result)
  return { params: [items, ...call.params], result: INT, body: [`return ${items.name}.${reduceOver(world, item, amount)}`] }
})

const unconsRecursion = shape('uncons-recursion', (world) => {
  const name = world.name('function')
  const type = itemType(world)
  const [items, best, next] = [local(world, arrayOf(type)), local(world, INT), world.name('local')]
  const others = extra(world)
  const value = intOf(world, { item: { name: `${next}.head`, type }, others })
  const args = [`${next}.tail`, combined(world, best.name, value), ...others.map((other) => other.name)]
  return {
    name,
    params: [items, best, ...others],
    result: INT,
    body: [`const ${next} = uncons(${items.name})`, `if (${next} === null) return ${best.name}`, `return ${name}(${args.join(', ')})`],
  }
})

const headAndTailPassed = shape('head-and-tail-passed', (world) => {
  const fn = world.use('uncons-recursion')
  const listed = fn.params.flatMap(({ type }) => (type.kind === 'array' ? [type] : []))[0]
  const type = listed?.of ?? INT
  const [items, next] = [local(world, arrayOf(type)), world.name('local')]
  const head: Field = { name: `${next}.head`, type }
  const first: Given = { type: INT, text: intOf(world, { item: head, others: [], depth: 1 }) }
  const call = callTo(world, fn, { given: [{ type: items.type, text: `${next}.tail` }, first], scope: [head] })
  return {
    params: [items, ...call.params],
    result: fn.result,
    body: [`const ${next} = uncons(${items.name})`, `if (${next} === null) return ${world.value(fn.result, [])}`, `return ${call.text}`],
  }
})

const countdown = shape('countdown', (world) => {
  const name = world.name('function')
  const [amount, left] = [local(world, INT), local(world, INT)]
  const others = extra(world)
  const added = world.random.chance(40) ? amount.name : world.int([left, ...others], 1)
  const params = world.random.shuffled([amount, left, ...others])
  const next = new Map([
    [amount, combined(world, amount.name, added)],
    [left, `${left.name} - 1n`],
  ])
  const args = params.map((param) => next.get(param) ?? param.name)
  const guard = `if (${left.name} <= ${world.random.int(0, 3)}n)`
  return { name, params, result: INT, body: [`${guard} return ${amount.name}`, `return ${name}(${args.join(', ')})`] }
})

const orderedMap = shape('ordered-map', (world) => {
  const [counts, current] = [local(world, mapOf(INT)), world.name('local')]
  const { type, fields } = world.record(INT)
  const holder = local(world, world.random.chance(40) ? type : INT)
  const key = holder.type === INT ? holder.name : `${holder.name}.${world.random.pick(fields).name}`
  const others = extra(world)
  const added = world.random.chance(40) ? '1n' : world.int([holder, ...others], 1)
  return {
    params: [counts, holder, ...others],
    result: counts.type,
    body: [
      `const ${current} = get(${counts.name}, ${key})`,
      `return set(${counts.name}, ${key}, ${combined(world, `(${current} ?? ${small(world)})`, added)})`,
    ],
  }
})

const orderedMapBuilt = shape('ordered-map-built', (world) => {
  const fn = world.use('ordered-map')
  const given = fn.params.filter(({ type }) => typeText(type).startsWith('OrderedMap<')).map(({ type }) => ({ type, text: 'emptyMap()' }))
  const holders = fn.params.filter(({ type }) => type.kind === 'int' || type.kind === 'record').slice(0, 1)
  const own = holders.map(({ type }) => local(world, type))
  const call = callTo(world, fn, { given: [...given, ...own.map(asGiven)], scope: own })
  return { params: [...own, ...call.params], result: fn.result, body: [`return ${call.text}`] }
})

const genericFunction = shape('generic-function', (world) => {
  const element: Type = { kind: 'text', text: 'T' }
  const [items, item] = [local(world, arrayOf(element)), local(world, element)]
  const amountOf = local(world, { kind: 'text', text: `(${item.name}: T) => bigint` })
  const others = extra(world)
  const amount = `${amountOf.name}(${item.name})`
  const value = others.map((other) => `(${amount} ${world.random.pick(['+', '-', '*'])} ${other.name})`)[0] ?? amount
  return {
    typeParameter: '<T>',
    params: [items, amountOf, ...others],
    result: INT,
    body: [`return ${items.name}.${reduceOver(world, item, { before: [], value })}`],
  }
})

/** A call of a generic function with a list and an arrow over its items. */
function genericCall(world: World, listText: (items: Field, item: Field) => string): Written {
  const fn = world.use('generic-function')
  const type = itemType(world)
  const [items, item] = [local(world, arrayOf(type)), local(world, type)]
  const others = extra(world)
  const given = fn.params.flatMap((param): readonly Given[] => {
    if (param.type.kind === 'array') return [{ type: param.type, text: listText(items, item) }]
    if (param.type.kind !== 'text') return []
    return [{ type: param.type, text: `(${item.name}) => ${intOf(world, { item, others, depth: 1 })}` }]
  })
  const call = callTo(world, fn, { given, scope: others })
  return { params: [items, ...others, ...call.params], result: fn.result, body: [`return ${call.text}`] }
}

const callChain = shape('call-chain', (world) => {
  const [sum, reduceBy, finish] = [world.use('loop-sum'), world.use('union-passed-whole'), world.use('early-return')]
  const list = sum.params.find((param) => param.type.kind === 'array')?.type ?? arrayOf(INT)
  const union = reduceBy.params.find((param) => param.type.kind === 'union')?.type ?? world.union('payload')
  // Others ask the world for values of its records, so a record never gets a field nobody can make up a value for.
  const { type, fields } = world.record(...[list, union].filter((held) => !hasText(held)))
  const [order, gross, net] = [local(world, type), local(world, INT), local(world, INT)]
  const read = fields.map((field): Given => ({ type: field.type, text: `${order.name}.${field.name}` }))
  const lengths = read.filter((given) => given.type.kind === 'array').map((given): Given => ({ type: INT, text: `length(${given.text})` }))

  const first = callTo(world, sum, { given: read, scope: [order] })
  const grossFrom = numberFrom(world, first.text, sum.result)
  const second = callTo(world, reduceBy, { given: [...read, asGiven(gross)], scope: [order, gross] })
  const netFrom = numberFrom(world, second.text, reduceBy.result)
  const third = callTo(world, finish, { given: [asGiven(net), ...lengths], scope: [order, gross, net] })
  const last = numberFrom(world, third.text, finish.result)
  return {
    params: [order, ...first.params, ...second.params, ...third.params],
    result: INT,
    body: [
      ...grossFrom.before,
      `const ${gross.name} = ${grossFrom.value}`,
      ...netFrom.before,
      `const ${net.name} = ${netFrom.value}`,
      `if (${net.name} ${world.random.pick(['<=', '<', '>', '>='])} ${small(world)}) return ${world.random.pick([small(world), gross.name])}`,
      ...last.before,
      `return ${combined(world, net.name, last.value)}`,
    ],
  }
})

type Positions = { readonly items: Field; readonly positions: Field; readonly others: Scope }

/** `length(positions.map(...))` with a callback that branches on the item it finds, as lines. */
function branchingMap(world: World, { items, positions, others }: Positions): readonly string[] {
  const type = items.type.kind === 'array' ? items.type.of : INT
  const [position, item] = [local(world, INT), local(world, type)]
  return [
    `length(`,
    `  ${positions.name}.map((${position.name}) => {`,
    `    const ${item.name} = elementAt(${items.name}, ${position.name})`,
    `    if (${item.name} === null) return ${small(world)}`,
    `    return ${intOf(world, { item, others: [position, ...others] })}`,
    `  }),`,
  ]
}

const branchingMapInside = shape('branching-map-inside', (world) => {
  const [items, positions, others] = [local(world, arrayOf(itemType(world))), local(world, arrayOf(INT)), extra(world)]
  const [head, ...rest] = branchingMap(world, { items, positions, others })
  return {
    params: [...world.random.shuffled([items, positions]), ...others],
    result: INT,
    body: [`return ${head}`, ...rest, world.random.chance(50) ? ')' : `) + ${small(world)}`],
  }
})

const twoBranchingMaps = shape('two-branching-maps', (world) => {
  const [items, positions, others] = [local(world, arrayOf(itemType(world))), local(world, arrayOf(INT)), extra(world)]
  const [[head, ...rest], [secondHead, ...secondRest]] = [0, 1].map(() => branchingMap(world, { items, positions, others })) as [string[], string[]]
  return {
    params: [...world.random.shuffled([items, positions]), ...others],
    result: INT,
    body: [`return ${head}`, ...rest, `) + ${secondHead}`, ...secondRest, ')'],
  }
})

const recursionWithFunction = shape('recursion-with-function', (world) => {
  const name = world.name('function')
  const type = itemType(world)
  const [items, next] = [local(world, arrayOf(type)), world.name('local')]
  const amountOf = local(world, { kind: 'text', text: `(${world.name('local')}: ${typeText(type)}) => bigint` })
  const [taken, rest] = [`${amountOf.name}(${next}.head)`, `${name}(${next}.tail, ${amountOf.name})`]
  return {
    name,
    params: [items, amountOf],
    result: INT,
    body: [`const ${next} = uncons(${items.name})`, `if (${next} === null) return ${small(world)}`, `return ${combined(world, taken, rest)}`],
  }
})

const twoEmptyMaps = shape('two-empty-maps', (world) => {
  const { type } = world.record(INT)
  const [key, item] = [local(world, INT), local(world, type)]
  const [numbers, records] = [local(world, mapOf(INT)), local(world, mapOf(type))]
  const [amount, found] = [world.name('local'), local(world, type)]
  const filled = (map: Field, value: string) => `const ${map.name}: ${typeText(map.type)} = set(emptyMap(), ${key.name}, ${value})`
  return {
    params: world.random.shuffled([key, item]),
    result: INT,
    body: [
      ...world.random.shuffled([filled(numbers, intOf(world, { item, others: [key], depth: 1 })), filled(records, item.name)]),
      ...world.random.shuffled([`const ${amount} = get(${numbers.name}, ${key.name})`, `const ${found.name} = get(${records.name}, ${key.name})`]),
      `if (${found.name} === null) return ${small(world)}`,
      `return ${combined(world, `(${amount} ?? ${small(world)})`, intOf(world, { item: found, others: [key], depth: 1 }))}`,
    ],
  }
})

const reduceWidened = shape('reduce-widened', (world) => {
  const [items, item, best, start] = [local(world, arrayOf(INT)), local(world, INT), world.name('local'), local(world, INT)]
  const from = world.random.pick([start.name, start.name, small(world), 'null'])
  const kept = `${best} === null ? ${intOf(world, { item, others: [], depth: 1 })} : ${combined(world, best, item.name)}`
  return {
    params: [items, start],
    result: nullable(INT),
    body: [`return ${items.name}.reduce<bigint | null>((${best}, ${item.name}) => (${kept}), ${from})`],
  }
})

const nullCheckInCallback = shape('null-check-in-callback', (world) => {
  const fn = world.use('generic-function')
  const { type: holder, fields } = world.record(nullable(INT))
  const type = itemType(world)
  const [held, items, item, known] = [local(world, holder), local(world, arrayOf(type)), local(world, type), local(world, INT)]
  const given = fn.params.flatMap((param): readonly Given[] => {
    if (param.type.kind === 'array') return [{ type: param.type, text: items.name }]
    if (param.type.kind !== 'text') return []
    return [{ type: param.type, text: `(${item.name}) => ${combined(world, intOf(world, { item, others: [], depth: 1 }), known.name)}` }]
  })
  const call = callTo(world, fn, { given, scope: [known] })
  return {
    params: [held, items, ...call.params],
    result: INT,
    body: [`const ${known.name} = ${held.name}.${fields[0]?.name}`, `if (${known.name} === null) return ${small(world)}`, `return ${call.text}`],
  }
})

const loopKeepsBest = shape('loop-keeps-best', (world) => {
  const type = itemType(world)
  const [items, item, best, count] = [local(world, arrayOf(type)), local(world, type), world.name('local'), world.name('local')]
  const value = intOf(world, { item, others: [], depth: 1 })
  const counts = world.random.chance(50)
  const operator = world.random.pick(['<', '<=', '>', '>='])
  return {
    params: [items],
    result: INT,
    body: [
      `let ${best}: bigint | null = null`,
      ...(counts ? [`let ${count} = ${small(world)}`] : []),
      `for (const ${item.name} of ${items.name}) {`,
      `  if (${best} === null || ${value} ${operator} ${best}) ${best} = ${value}`,
      ...(counts ? [`  ${update(world, count, '1n')}`] : []),
      '}',
      `return ${counts ? combined(world, `(${best} ?? ${small(world)})`, count) : `${best} ?? ${small(world)}`}`,
    ],
  }
})

export const LIST_SHAPES: readonly ShapeWriter[] = [
  loopSum,
  loopWithCondition,
  loopTwoAccumulators,
  collectCall,
  shape('loop-from-empty', (world) => loopThrough(world, 'collect-call', '[]')),
  keepCall,
  shape('loop-from-null', (world) => loopThrough(world, 'keep-call', 'null')),
  reduce,
  filter,
  map,
  everySome,
  firstBy,
  arrayOfUnions,
  unconsRecursion,
  headAndTailPassed,
  countdown,
  orderedMap,
  orderedMapBuilt,
  genericFunction,
  shape('generic-call', (world) => genericCall(world, (items) => items.name)),
  callChain,
  shape('filtered-to-generic', (world) =>
    genericCall(world, (items, item) => `${items.name}.filter((${item.name}) => ${boolOf(world, { item, others: [] })})`),
  ),
  branchingMapInside,
  twoBranchingMaps,
  recursionWithFunction,
  twoEmptyMaps,
  reduceWidened,
  nullCheckInCallback,
  loopKeepsBest,
  itemsAdded,
  addedItemsMeasured,
  mapToOther,
]
