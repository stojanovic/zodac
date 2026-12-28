import { type Field, type FunctionDecl, type RecordType, type Type, typeText, type UnionType } from './program.ts'
import type { Scope, ShapeWriter, World } from './world.ts'

export type Variant = UnionType['variants'][number]
type Written = { readonly name?: string; readonly params: Scope; readonly result: Type; readonly body: readonly string[] }

export const INT: Type = { kind: 'int' }
export const BOOL: Type = { kind: 'bool' }
export const nullable = (of: Type): Type => ({ kind: 'nullable', of })
const text = (written: string): Type => ({ kind: 'text', text: written })

/** The error type behind each `Result<bigint, ...>` written here: the text of a type does not hold the union's variants. */
const errorOf = new WeakMap<Type, UnionType>()

function checkedBrand(world: World): Type {
  const { name, result } = world.use('brand-constructor')
  if (result.kind !== 'nullable') throw new Error(`${name} returns no brand or null`)
  return result.of
}

export const VALUE_SHAPES: readonly ShapeWriter[] = [
  shape('arithmetic', (world) => {
    const { param, fields } = holding(world, INT, INT, BOOL)
    const [left, right, flag] = fields
    const other = local(world, INT)
    const first = local(world, INT)
    const params = [param, other]
    const branches = world.random.shuffled([operation(world, first.name, world.int(params, 1)), first.name])
    return {
      params,
      result: INT,
      body: [`const ${first.name} = ${operation(world, read(param, left), read(param, right))}`, `return ${read(param, flag)} ? ${branches.join(' : ')}`],
    }
  }),

  shape('early-return', (world) => {
    const params = times(world.random.int(1, 3), () => local(world, INT))
    const guards = times(world.random.int(1, 3), () => `if (${world.bool(params)}) return ${world.int(params, 1)}`)
    return { params, result: INT, body: [...guards, `return ${world.int(params)}`] }
  }),

  shape('nullable-field', (world) => {
    const { param, fields } = holding(world, nullable(INT), INT)
    const params = [param, local(world, INT)]
    const held = constant(world, param, fields[0])
    const known = [...params, { name: held.name, type: INT }]
    const branches = world.random.shuffled([world.int(known, 1), held.name])
    return {
      params,
      result: INT,
      body: [
        held.line,
        `if (${held.name} === null) return ${world.int(params, 1)}`,
        `return ${comparison(world, held.name, world.int(params, 1))} ? ${branches.join(' : ')}`,
      ],
    }
  }),

  shape('nullish-default', (world) => {
    const { param, fields } = holding(world, nullable(INT))
    return { params: [param], result: INT, body: [`return ${read(param, fields[0])} ?? ${world.int([param], 1)}`] }
  }),

  shape('record-build', (world) => {
    const { type, fields } = holding(world, INT, BOOL)
    const params = fields.map((field) => local(world, field.type))
    const given = new Map(fields.map((field, k) => [field.name, params[k]?.name]))
    const values = type.fields.map((field) => `${field.name}: ${given.get(field.name) ?? world.value(field.type, params)}`)
    return { params, result: type, body: [`return { ${world.random.shuffled(values).join(', ')} }`] }
  }),

  shape('record-update', (world) => {
    const { type, param, fields } = holding(world, nullable(INT), INT)
    const [cleared, changed] = fields
    const params = [param, local(world, INT)]
    const values = [`${cleared.name}: null`, `${changed.name}: ${operation(world, read(param, changed), world.int(params, 1))}`]
    return { params, result: type, body: [`return { ...${param.name}, ${world.random.shuffled(values).join(', ')} }`] }
  }),

  shape('union-switch', (world) => {
    const union = world.union('payload')
    const params = [local(world, union), local(world, INT)] as const
    return { params, result: INT, body: switchOn(world, { variable: params[0].name, union, answer: (variant) => payload(world, params, variant) }) }
  }),

  shape('union-switch-default', (world) => {
    const union = world.union('plain')
    const param = local(world, union)
    const [first, last] = world.random.shuffled(['true', 'false'])
    const listed = world.random.shuffled(union.variants).slice(0, world.random.int(1, union.variants.length - 1))
    const cases = listed.flatMap(({ tag }, k) => caseOf(`case '${tag}'`, k === 0 ? `${first}` : world.random.pick(['true', 'false'])))
    return { params: [param], result: BOOL, body: [`switch (${param.name}.kind) {`, ...cases, ...caseOf('default', `${last}`), '}'] }
  }),

  shape('union-build', (world) => {
    const union = world.union('payload')
    const [amount, flag] = [local(world, INT), local(world, BOOL)]
    const params = [amount, flag]
    const variants = world.random.shuffled(union.variants)
    const [first, second, third] = [0, 1, 2].map((k) => variantValue(world, variants[k % variants.length] as Variant, params))
    return {
      params,
      result: union,
      body: [`if (${flag.name}) return ${first}`, `return ${comparison(world, amount.name, world.int([], 0))} ? ${second} : ${third}`],
    }
  }),

  shape('union-tag-if', (world) => {
    const union = world.union('payload')
    const param = local(world, union)
    const variant = world.random.pick(union.variants.filter(hasInt))
    return {
      params: [param],
      result: INT,
      body: [`if (${param.name}.kind === '${variant.tag}') return ${payload(world, [param], variant)}`, `return ${world.int([], 0)}`],
    }
  }),

  shape('union-passed-whole', (world) => {
    const helper = world.use('union-switch')
    const params = sameParams(world, helper)
    const rest = operation(world, world.int(params, 0), callOf(world, helper, params))
    return { params, result: INT, body: [`return ${world.random.pick(['min', 'max'])}(${rest}, ${world.int(params, 0)})`] }
  }),

  shape('tag-chosen-passed', (world) => {
    const helper = world.use('union-switch')
    const union = unionTakenBy(helper)
    const [held, factor] = [local(world, union), local(world, INT)]
    const chosen = `${held.name}.kind === '${world.random.pick(union.variants).tag}' ? ${world.random.int(0, 10)}n : ${world.random.int(11, 1000)}n`
    const args = helper.params.map((param) => (param.type.kind === 'union' ? held.name : factor.name))
    return { params: [held], result: INT, body: [`const ${factor.name} = ${chosen}`, `return ${helper.name}(${args.join(', ')})`] }
  }),

  shape('shared-field-read', (world) => {
    const { type, amount, flag } = sharedUnion(world)
    const [held, other] = [local(world, type), local(world, INT)]
    const value = operation(world, `${held.name}.${amount}`, other.name)
    return { params: [held, other], result: INT, body: [`return ${held.name}.${flag} ? ${value} : ${held.name}.${amount}`] }
  }),

  shape('shared-field-in-callback', (world) => {
    const { type, amount, flag } = sharedUnion(world)
    const [items, item] = [local(world, { kind: 'array', of: type }), local(world, type)]
    const tests = [`${item.name}.${flag}`, comparison(world, `${item.name}.${amount}`, world.int([], 0))]
    const kept = world.random.shuffled(tests).join(world.random.pick([' && ', ' || ']))
    const method = world.random.pick(['every', 'some'])
    return { params: [items], result: BOOL, body: [`return ${items.name}.${method}((${item.name}) => ${kept})`] }
  }),

  shape('union-field-passed', (world) => {
    const helper = world.use('union-switch')
    const { param, fields } = holding(world, unionTakenBy(helper), INT)
    return { params: [param], result: INT, body: [`return ${callOf(world, helper, [param, fieldOf(param, fields[0])])}`] }
  }),

  shape('union-field-switch', (world) => {
    const union = world.union('payload')
    const { param, fields } = holding(world, union, INT)
    const held = constant(world, param, fields[0])
    const scope = [held, param] as const
    return {
      params: [param],
      result: INT,
      body: [held.line, ...switchOn(world, { variable: held.name, union, answer: (variant) => payload(world, scope, variant) })],
    }
  }),

  shape('union-field-switch-after-check', (world) => {
    const helper = world.use('union-switch-default')
    const union = world.union('payload')
    const { param, fields } = holding(world, unionTakenBy(helper), union, INT)
    const held = constant(world, param, fields[1])
    const scope = [held, param] as const
    const refused = world.random.pick(union.variants.filter(hasInt))
    const field = world.random.pick(refused.fields.filter((candidate) => candidate.type.kind === 'int'))
    const answer = (variant: Variant): string => {
      const value = payload(world, scope, variant)
      if (variant !== refused) return variant.fields.length === 0 && world.random.chance(30) ? 'null' : value
      const tested = read(held, field)
      return `${world.random.chance(40) ? `${tested} === 0n` : comparison(world, tested, world.int([param], 1))} ? null : ${value}`
    }
    return {
      params: [param],
      result: nullable(INT),
      body: [`if (!${callOf(world, helper, [fieldOf(param, fields[0])])}) return null`, held.line, ...switchOn(world, { variable: held.name, union, answer })],
    }
  }),

  shape('nullable-record-returned', (world) => {
    const helper = world.use('union-switch-default')
    const { type, param, fields } = holding(world, unionTakenBy(helper), INT)
    const least = local(world, INT)
    const tested = [callOf(world, helper, [fieldOf(param, fields[0])]), comparison(world, read(param, fields[1]), atMostOne(world, least))]
    return { params: [param, least], result: nullable(type), body: [`return ${tested.join(' && ')} ? ${param.name} : null`] }
  }),

  shape('null-check-returned', (world) => {
    const helper = world.use('nullable-record-returned')
    const params = sameParams(world, helper)
    const found = local(world, helper.result)
    return {
      params,
      result: BOOL,
      body: [`const ${found.name} = ${callOf(world, helper, params)}`, `return ${found.name} ${world.random.pick(['===', '!=='])} null`],
    }
  }),

  shape('recursive-union', (world) => {
    const [name, typeName] = [world.name('function'), world.name('type')]
    const own = text(typeName)
    const field = (type: Type): Field => ({ name: world.name('field'), type })
    const leaves = [[field(INT)], ...times(world.random.int(0, 1), () => times(world.random.int(0, 1), () => field(INT)))]
    const nested = times(world.random.int(1, 2), () => [field(INT), ...times(world.random.int(1, 2), () => field(own))])
    const variants = world.random.shuffled([...leaves, ...nested]).map((fields) => ({ tag: world.name('tag'), fields }))
    const variantText = ({ tag, fields }: Variant) =>
      `{ ${[`readonly kind: '${tag}'`, ...fields.map((each) => `readonly ${each.name}: ${typeText(each.type)}`)].join('; ')} }`
    world.declareType({ name: typeName, text: `export type ${typeName} = ${variants.map(variantText).join(' | ')}`, uses: [] })
    const param = local(world, own)
    const answer = (variant: Variant): string => {
      if (!variant.fields.some((each) => each.type === own)) return payload(world, [param], variant)
      const parts = variant.fields.map((each) => (each.type === own ? `${name}(${read(param, each)})` : read(param, each)))
      return parts.join(world.random.pick([' + ', ' + ', ' - ']))
    }
    return {
      name,
      params: [param],
      result: INT,
      body: switchOn(world, { variable: param.name, union: { kind: 'union', name: typeName, variants }, answer }),
    }
  }),

  shape('result-build', (world) => {
    const helper = world.use('union-switch-default')
    const error = world.union('payload')
    const { param, fields } = holding(world, unionTakenBy(helper), INT)
    const allowed = local(world, INT)
    const params = [param, allowed]
    const total = read(param, fields[1])
    const refusal = (variants: readonly Variant[]) => `err(${variantValue(world, world.random.pick(variants), params)})`
    const checks = [
      `if (!${callOf(world, helper, [fieldOf(param, fields[0])])}) return ${refusal(error.variants.filter((variant) => variant.fields.length === 0))}`,
      `if (${comparison(world, total, allowed.name)}) return ${refusal(error.variants.filter(hasInt))}`,
    ]
    const result = text(`Result<bigint, ${error.name}>`)
    errorOf.set(result, error)
    const value = world.random.chance(50) ? total : operation(world, total, world.int(params, 1))
    return { params, result, body: [...world.random.shuffled(checks), `return ok(${value})`] }
  }),

  shape('result-read', (world) => {
    const helper = world.use('result-build')
    const params = sameParams(world, helper)
    const result = local(world, helper.result)
    const value = `${result.name}.value`
    const used = world.random.chance(50) ? value : operation(world, value, world.int(params, 1))
    return {
      params,
      result: INT,
      body: [`const ${result.name} = ${callOf(world, helper, params)}`, `return ${result.name}.ok ? ${used} : ${world.int(params, 1)}`],
    }
  }),

  shape('result-error-switch', (world) => {
    const helper = world.use('result-build')
    const union = errorOf.get(helper.result)
    if (union === undefined) throw new Error(`the error type of ${helper.name} is unknown`)
    const params = sameParams(world, helper)
    const [result, error] = [local(world, helper.result), local(world, union)]
    const scope = [error, ...params] as const
    return {
      params,
      result: INT,
      body: [
        `const ${result.name} = ${callOf(world, helper, params)}`,
        `if (${result.name}.ok) return ${world.int(params, 1)}`,
        `const ${error.name} = ${result.name}.error`,
        ...switchOn(world, { variable: error.name, union, answer: (variant) => payload(world, scope, variant) }),
      ],
    }
  }),

  shape('division-guarded', (world) => {
    const [total, people] = [local(world, INT), local(world, INT)]
    const params = [total, people]
    const divisor = local(world, INT)
    const divided = world.random.chance(40) ? total.name : `(${operation(world, total.name, world.int(params, 1))})`
    return {
      params,
      result: INT,
      body: [
        `const ${divisor.name} = nonZero(${people.name})`,
        `if (${divisor.name} === null) return ${world.int(params, 1)}`,
        `return ${divided} ${world.random.pick(['/', '/', '%'])} ${divisor.name}`,
      ],
    }
  }),

  shape('division-result', (world) => {
    const [part, whole] = [local(world, INT), local(world, INT)]
    const divided = operation(world, part.name, world.int([part, whole], 1))
    return {
      params: [part, whole],
      result: text('Result<bigint, DivisionByZero>'),
      body: [`return ${world.random.pick(['divide', 'divide', 'remainder'])}(${divided}, ${whole.name})`],
    }
  }),

  shape('brand-constructor', (world) => {
    const brand = world.name('type')
    world.declareType({ name: brand, text: `export type ${brand} = Checked<bigint, '${brand}'>`, uses: [] })
    const { name } = local(world, INT)
    // The bounds always leave values in between: a brand nothing belongs to would make its users' branches unreachable.
    const [low, high] = [`${world.random.int(-50, 10)}n`, `${world.random.int(20, 1000)}n`]
    const bounds = [
      world.random.pick([`${low} <= ${name}`, `${low} < ${name}`, `${name} >= ${low}`, `${name} > ${low}`]),
      world.random.pick([`${name} <= ${high}`, `${name} < ${high}`, `${high} >= ${name}`, `${high} > ${name}`]),
    ]
    return {
      params: [{ name, type: INT }],
      result: nullable(text(brand)),
      body: [`return ${world.random.shuffled(bounds).join(' && ')} ? (${name} as ${brand}) : null`],
    }
  }),

  shape('brand-used', (world) => {
    const helper = world.use('brand-constructor')
    const param = local(world, INT)
    const found = local(world, helper.result)
    return {
      params: [param],
      result: INT,
      body: [
        `const ${found.name} = ${helper.name}(${param.name})`,
        `if (${found.name} === null) return ${world.int([param], 1)}`,
        `return ${operation(world, found.name, world.int([param], 1))}`,
      ],
    }
  }),

  shape('brand-parameter', (world) => {
    const [amount, brand] = [local(world, INT), local(world, checkedBrand(world))]
    return { params: [amount, brand], result: INT, body: [`return ${operation(world, brand.name, world.int([amount], 1))}`] }
  }),

  shape('brand-passed', (world) => {
    const helper = world.use('brand-parameter')
    const params = helper.params.map((param) => local(world, param.type))
    const call = `${helper.name}(${params.map((param) => param.name).join(', ')})`
    return { params, result: INT, body: [`return ${operation(world, call, world.int(params, 1))}`] }
  }),

  shape('records-equal', (world) => {
    const { type } = holding(world, INT)
    const params = [local(world, type), local(world, type)]
    const compared = world.random.shuffled(params).map((param) => param.name)
    return { params, result: BOOL, body: [`return ${world.random.chance(25) ? '!' : ''}equals(${compared.join(', ')})`] }
  }),

  shape('boolean-mix', (world) => {
    const helper = world.use('union-switch-default')
    const { param, fields } = holding(world, unionTakenBy(helper), INT, nullable(INT))
    const allowed = local(world, INT)
    const parts = [callOf(world, helper, [fieldOf(param, fields[0])]), comparison(world, read(param, fields[1]), atMostOne(world, allowed))]
    const [inner, outer] = world.random.shuffled(['&&', '||'])
    const absent = `${read(param, fields[2])} ${world.random.pick(['===', '!=='])} null`
    return { params: [param, allowed], result: BOOL, body: [`return (${world.random.shuffled(parts).join(` ${inner} `)}) ${outer} ${absent}`] }
  }),

  shape('function-and-split', (world) => {
    const amount = local(world, nullable(INT))
    const change = local(world, text(`(${world.name('local')}: bigint) => bigint`))
    const passed = world.random.chance(50) ? amount.name : operation(world, amount.name, world.int([], 0))
    return {
      params: [amount, change],
      result: INT,
      body: [`if (${amount.name} === null) return ${world.int([], 0)}`, `return ${change.name}(${passed})`],
    }
  }),

  shape('function-passed-on', (world) => {
    const helper = world.use('function-and-split')
    const change = local(world, helper.params.at(-1)?.type ?? INT)
    const [amounts, total, amount] = [local(world, { kind: 'array', of: INT }), local(world, INT), local(world, INT)]
    const call = `${helper.name}(${amount.name}, ${change.name})`
    const added = operationWithoutProduct(world, total.name, call)
    return { params: [amounts, change], result: INT, body: [`return ${amounts.name}.reduce((${total.name}, ${amount.name}) => ${added}, 0n)`] }
  }),

  shape('function-chosen', (world) => {
    const [flag, first, second] = [local(world, BOOL), local(world, INT), local(world, INT)]
    const answer = (param: Field) => `(${param.name}) => ${operation(world, param.name, world.int([param], 1))}`
    return {
      params: [flag],
      result: text(`(${world.name('local')}: bigint) => bigint`),
      body: [`if (${flag.name}) return ${answer(first)}`, `return ${answer(second)}`],
    }
  }),

  shape('booleans-compared', (world) => {
    const { param, fields } = holding(world, BOOL, INT)
    const allowed = local(world, INT)
    const sides = [read(param, fields[0]), `(${comparison(world, read(param, fields[1]), atMostOne(world, allowed))})`]
    return { params: [param, allowed], result: BOOL, body: [`return ${world.random.shuffled(sides).join(world.random.pick([' === ', ' !== ']))}`] }
  }),

  shape('nullable-list', (world) => {
    const { param, fields } = holding(world, INT, nullable(INT))
    const other = local(world, INT)
    const items = [read(param, fields[0]), read(param, fields[1]), 'null', world.int([other], 1)]
    return { params: [param, other], result: { kind: 'array', of: nullable(INT) }, body: [`return [${world.random.shuffled(items).join(', ')}]`] }
  }),

  shape('null-check-then-call', (world) => {
    const helper = world.use('arithmetic')
    const taken = helper.params[0]?.type ?? INT
    const { param, fields } = holding(world, nullable(taken), INT)
    const held = constant(world, param, fields[0])
    const call = callOf(world, helper, [{ name: held.name, type: taken }, param])
    const found = local(world, INT)
    const used = (value: string) => operation(world, value, world.int([param], 1))
    return {
      params: [param],
      result: INT,
      body: [
        held.line,
        `if (${held.name} === null) return ${world.int([param], 1)}`,
        ...(world.random.chance(50) ? [`const ${found.name} = ${call}`, `return ${used(found.name)}`] : [`return ${used(call)}`]),
      ],
    }
  }),

  shape('nullable-parameter', (world) => {
    const [held, other] = [local(world, nullable(INT)), local(world, INT)]
    const known = { name: held.name, type: INT }
    return {
      params: [held, other],
      result: INT,
      body: [`if (${held.name} === null) return ${world.int([other], 1)}`, `return ${operation(world, held.name, world.int([known, other], 1))}`],
    }
  }),

  shape('plain-to-nullable', (world) => {
    const helper = world.use('nullable-parameter')
    const { param, fields } = holding(world, INT)
    const passed = world.random.pick(['null', read(param, fields[0]), world.int([param], 1)])
    const call = `${helper.name}(${passed}, ${world.int([param], 1)})`
    return { params: [param], result: INT, body: [`return ${operation(world, call, world.int([param], 1))}`] }
  }),

  shape('boolean-parameter', (world) => {
    const [amount, flag] = [local(world, INT), local(world, BOOL)]
    const branches = world.random.shuffled([amount.name, operation(world, amount.name, world.int([amount], 1))])
    return { params: [amount, flag], result: INT, body: [`return ${flag.name} ? ${branches.join(' : ')}`] }
  }),

  shape('boolean-passed', (world) => {
    const helper = world.use('boolean-parameter')
    const { param, fields } = holding(world, INT, BOOL)
    const amount = read(param, fields[0])
    const flag = world.random.pick(['true', 'false', read(param, fields[1]), comparison(world, amount, world.int([param], 1))])
    const call = `${helper.name}(${amount}, ${flag})`
    return { params: [param], result: INT, body: [`return ${operation(world, call, world.int([param], 1))}`] }
  }),

  shape('null-check-of-boolean', (world) => {
    const helper = world.use('boolean-parameter')
    const { param, fields } = holding(world, nullable(BOOL), INT)
    const held = constant(world, param, fields[0])
    const most = local(world, INT)
    const call = `${helper.name}(${read(param, fields[1])}, ${held.name})`
    return {
      params: [param, most],
      result: BOOL,
      body: [
        held.line,
        `if (${held.name} === null) return ${world.random.pick(['true', 'false'])}`,
        `return ${held.name} ${world.random.pick(['&&', '||'])} ${comparison(world, call, atMostOne(world, most))}`,
      ],
    }
  }),

  shape('two-null-checks', (world) => {
    const { param, fields } = holding(world, nullable(INT), nullable(INT), INT)
    const [first, second] = [constant(world, param, fields[0]), constant(world, param, fields[1])]
    const known = [param, { name: first.name, type: INT }, { name: second.name, type: INT }]
    const both = operation(world, first.name, second.name)
    const more = world.random.chance(40) ? comparison(world, first.name, world.int([param], 1)) : undefined
    const other = world.int([param], 1)
    const absent = [`${first.name} === null`, `${second.name} === null`, ...(more === undefined ? [] : [more])].join(' || ')
    const present = [`${first.name} !== null`, `${second.name} !== null`, ...(more === undefined ? [] : [more])].join(' && ')
    const value = world.random.chance(50) ? both : `${comparison(world, first.name, second.name)} ? ${both} : ${world.int(known, 1)}`
    const last = world.random.pick([
      [`if (${absent}) return ${other}`, `return ${value}`],
      [`if (${present}) return ${value}`, `return ${other}`],
    ])
    return { params: [param], result: INT, body: [first.line, second.line, ...last] }
  }),

  shape('null-check-in-condition', (world) => {
    const { param, fields } = holding(world, nullable(INT), INT)
    const held = constant(world, param, fields[0])
    const compared = comparison(world, held.name, world.int([param], 1))
    const tested = world.random.pick([`${held.name} === null || ${compared}`, `${held.name} !== null && ${compared}`])
    return { params: [param], result: BOOL, body: [held.line, `return ${tested}`] }
  }),

  shape('tag-compared', (world) => {
    const union = local(world, world.union(world.random.pick(['plain', 'payload'])))
    const flag = local(world, BOOL)
    const tested = tagCompared(world, union)
    const value = world.random.pick([tested, `${tested} ${world.random.pick(['&&', '||'])} ${flag.name}`, `${flag.name} && !(${tested})`])
    return { params: [union, flag], result: BOOL, body: [`return ${value}`] }
  }),

  shape('tag-in-condition', (world) => {
    const type = world.union('payload')
    const [union, other] = [local(world, type), local(world, INT)]
    const variant = world.random.pick(type.variants.filter(hasInt))
    const field = read(union, world.random.pick(variant.fields.filter((candidate) => candidate.type.kind === 'int')))
    const compared = comparison(world, field, world.int([other], 1))
    const taken = operation(world, field, world.int([other], 1))
    const rest = world.int([other], 1)
    const body = world.random.pick([
      [`if (${union.name}.kind === '${variant.tag}' && ${compared}) return ${taken}`, `return ${rest}`],
      [`if (${union.name}.kind !== '${variant.tag}' || ${compared}) return ${rest}`, `return ${taken}`],
    ])
    return { params: [union, other], result: INT, body }
  }),

  shape('tag-through-field', (world) => {
    const { param, fields } = holding(world, world.union('plain'), INT)
    const tested = tagCompared(world, fieldOf(param, fields[0]))
    const amount = read(param, fields[1])
    const branches = world.random.shuffled([amount, operation(world, amount, world.int([], 0))])
    return { params: [param], result: INT, body: [`return ${tested} ? ${branches.join(' : ')}`] }
  }),
]

function shape(name: string, written: (world: World) => Written): ShapeWriter {
  return {
    shape: name,
    write: (world) => {
      const { name: own = world.name('function'), params, result, body } = written(world)
      const listed = params.map((param) => `${param.name}: ${typeText(param.type)}`).join(', ')
      const lines = body.map((line) => `  ${line}`).join('\n')
      return world.declare({ name: own, shape: name, params, result, text: `export function ${own}(${listed}): ${typeText(result)} {\n${lines}\n}` })
    },
  }
}

function tagCompared(world: World, { name, type }: Field): string {
  if (type.kind !== 'union') throw new Error(`${name} is no union`)
  return `${name}.kind ${world.random.pick(['===', '!=='])} '${world.random.pick(type.variants).tag}'`
}

function times<T>(count: number, make: () => T): readonly T[] {
  return Array.from({ length: count }, make)
}

function local(world: World, type: Type): Field {
  return { name: world.name('local'), type }
}

/** A parameter that holds a record with a field of each type, and those fields. */
export function holding<const T extends readonly Type[]>(
  world: World,
  ...types: T
): { readonly type: RecordType; readonly param: Field; readonly fields: { readonly [K in keyof T]: Field } } {
  const { type, fields } = world.record(...types)
  return { type, param: local(world, type), fields: fields as { readonly [K in keyof T]: Field } }
}

export function read(variable: Field, field: Field): string {
  return `${variable.name}.${field.name}`
}

/** The field as something to pass on: its name is the text that reads it. */
function fieldOf(variable: Field, field: Field): Field {
  return { name: read(variable, field), type: field.type }
}

/** A const that holds a field, often under the field's own name. */
function constant(world: World, variable: Field, field: Field): Field & { readonly line: string } {
  const name = world.random.chance(60) ? field.name : world.name('local')
  return { name, type: field.type, line: `const ${name} = ${read(variable, field)}` }
}

/** Without parentheses around it, so only for a place where any expression fits. */
export function operation(world: World, left: string, right: string): string {
  const operator = world.random.pick(['+', '-', '*', 'min', 'max'])
  return operator.startsWith('m') ? `${operator}(${left}, ${right})` : `${left} ${operator} ${right}`
}

/** For an accumulator: random inputs are large and lists are long. */
function operationWithoutProduct(world: World, left: string, right: string): string {
  const operator = world.random.pick(['+', 'min', 'max'])
  return operator === '+' ? `${left} + ${right}` : `${operator}(${left}, ${right})`
}

export function comparison(world: World, left: string, right: string): string {
  return `${left} ${world.random.pick(['<', '<=', '>', '>='])} ${right}`
}

/** The variable itself, or it with one operator. */
function atMostOne(world: World, variable: Field): string {
  return world.random.chance(60) ? variable.name : `(${operation(world, variable.name, world.int([], 0))})`
}

export function hasInt(variant: Variant): boolean {
  return variant.fields.some((field) => field.type.kind === 'int')
}

function variantValue(world: World, { tag, fields }: Variant, scope: Scope): string {
  return `{ ${[`kind: '${tag}'`, ...fields.map((field) => `${field.name}: ${world.value(field.type, scope)}`)].join(', ')} }`
}

export function caseOf(label: string, answer: string): readonly string[] {
  return [`  ${label}:`, `    return ${answer}`]
}

function switchOn(
  world: World,
  on: { readonly variable: string; readonly union: UnionType; readonly answer: (variant: Variant) => string },
): readonly string[] {
  const cases = world.random.shuffled(on.union.variants).flatMap((variant) => caseOf(`case '${variant.tag}'`, on.answer(variant)))
  return [`switch (${on.variable}.kind) {`, ...cases, '}']
}

/** An int that reads a field of the variant, where the first variable of the scope is known to hold that variant. */
export function payload(world: World, scope: readonly [Field, ...Field[]], variant: Variant): string {
  const [variable, ...others] = scope
  if (variant.fields.length === 0) return world.int(others, 1)
  const known: Scope = [...others, { name: variable.name, type: { kind: 'record', name: variant.tag, fields: variant.fields } }]
  const ints = variant.fields.filter((field) => field.type.kind === 'int')
  const other = world.int(known, 1)
  if (ints.length === 0) return `${read(variable, world.random.pick(variant.fields))} ? ${other} : ${world.int(known, 1)}`
  const field = read(variable, world.random.pick(ints))
  return world.random.pick([field, operation(world, field, other), `${comparison(world, field, other)} ? ${other} : ${field}`])
}

/** A union whose variants all have the same two fields, which the world's own unions never do. */
export function sharedUnion(world: World): { readonly type: Type; readonly amount: string; readonly flag: string } {
  const [name, amount, flag] = [world.name('type'), world.name('field'), world.name('field')]
  const variants = Array.from(
    { length: world.random.int(2, 3) },
    () => `{ readonly kind: '${world.name('tag')}'; readonly ${amount}: bigint; readonly ${flag}: boolean }`,
  )
  world.declareType({ name, text: `export type ${name} = ${variants.join(' | ')}`, uses: [] })
  return { type: { kind: 'text', text: name }, amount, flag }
}

function unionTakenBy(fn: FunctionDecl): UnionType {
  for (const { type } of fn.params) if (type.kind === 'union') return type
  throw new Error(`${fn.name} takes no union`)
}

function sameParams(world: World, fn: FunctionDecl): Scope {
  return fn.params.map((param) => local(world, param.type))
}

/** A call that passes on what the scope holds of a record or union parameter's type, and any value for the rest. */
function callOf(world: World, fn: FunctionDecl, scope: Scope): string {
  const args = fn.params.map((param) => {
    const held = param.type.kind === 'int' ? undefined : scope.find((variable) => typeText(variable.type) === typeText(param.type))
    return held?.name ?? world.value(param.type, scope)
  })
  return `${fn.name}(${args.join(', ')})`
}
