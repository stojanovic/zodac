import type { Type } from './program.ts'
import { local, shape } from './shapes-lists.ts'
import { caseOf, comparison, holding, read } from './shapes-values.ts'
import type { ShapeWriter } from './world.ts'

const INT: Type = { kind: 'int' }
const BOOL: Type = { kind: 'bool' }

export const TEXT_SHAPES: readonly ShapeWriter[] = [
  shape('id-compared', (world) => {
    const type = world.idType()
    const { param, fields } = holding(world, type, INT)
    const id = local(world, type)
    const params = [param, id]
    const tested = `${read(param, fields[0])} === ${id.name}`
    if (world.random.chance(50)) {
      return { params, result: BOOL, body: [`return ${tested} && ${comparison(world, read(param, fields[1]), world.int([param], 1))}`] }
    }
    return { params, result: INT, body: [`return ${tested} ? ${world.int([param], 1)} : ${world.int([param], 1)}`] }
  }),

  shape('id-kept', (world) => {
    const type = world.idType()
    const { param, fields } = holding(world, type)
    const ids = local(world, { kind: 'array', of: type })
    const owner = read(param, fields[0])
    return {
      params: [param, ids],
      result: { kind: 'nullable', of: type },
      body: [`return ${ids.name}.includes(${owner}) ? ${owner} : null`],
    }
  }),

  shape('choice-switched', (world) => {
    const type = world.choice()
    const [state, amount] = [local(world, type), local(world, INT)]
    const values = world.random.shuffled(type.values)
    const listed = world.random.chance(50) ? values : values.slice(0, world.random.int(1, values.length - 1))
    const labels = [...listed.map((value) => `case '${value}'`), ...(listed.length < values.length ? ['default'] : [])]
    const cases = labels.flatMap((label) => caseOf(label, world.int([amount], 1)))
    return { params: [state, amount], result: INT, body: [`switch (${state.name}) {`, ...cases, '}'] }
  }),

  shape('choice-compared', (world) => {
    const type = world.choice()
    const { param, fields } = holding(world, type)
    const flag = local(world, BOOL)
    const tested = `${read(param, fields[0])} ${world.random.pick(['===', '!=='])} ${world.value(type, [])}`
    return { params: [param, flag], result: BOOL, body: [`return ${tested} ${world.random.pick(['&&', '||'])} ${flag.name}`] }
  }),

  shape('choice-or-null', (world) => {
    const type = world.choice()
    const { param, fields } = holding(world, type, INT)
    const limit = local(world, INT)
    return {
      params: [param, limit],
      result: { kind: 'nullable', of: type },
      body: [`if (${comparison(world, read(param, fields[1]), limit.name)}) return null`, `return ${read(param, fields[0])}`],
    }
  }),

  shape('choice-in-list', (world) => {
    const type = world.choice()
    const [items, state] = [local(world, { kind: 'array', of: type }), local(world, type)]
    return {
      params: [items, state],
      result: BOOL,
      body: [`return ${items.name}.includes(${world.value(type, [])}) || ${items.name}.includes(${state.name})`],
    }
  }),
]
