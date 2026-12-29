import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { compileFiles, formatDiagnostic, RESERVED_NAMES } from '@zodacjs/frontend'
import { afterAll, expect, test } from 'vitest'
import { type FunctionDecl, type Program, printProgram, type Type, typeText } from '../../src/programs/program.ts'
import { type Random, randomFrom } from '../../src/programs/random.ts'
import { NOUNS, VERBS } from '../../src/programs/words.ts'
import { createWorld, type Scope, type ShapeWriter, type World } from '../../src/programs/world.ts'

const int: Type = { kind: 'int' }
const bool: Type = { kind: 'bool' }
const nullable = (of: Type): Type => ({ kind: 'nullable', of })
const array = (of: Type): Type => ({ kind: 'array', of })

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-world-'))
fs.mkdirSync(path.join(dir, 'node_modules/@zodacjs'), { recursive: true })
fs.symlinkSync(path.resolve(import.meta.dirname, '../../../stdlib'), path.join(dir, 'node_modules/@zodacjs/stdlib'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

function reports(programs: readonly Program[]): readonly string[] {
  const files = programs.map((program, k) => {
    const file = path.join(dir, `seed${k}.theorem.ts`)
    fs.writeFileSync(file, printProgram(program))
    return file
  })
  const lines = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8').split('\n')
  return compileFiles(files, { sourceRoot: dir }).diagnostics.map((d) => `${formatDiagnostic(d)}\n  ${lines(d.file)[d.line - 1]}`)
}

const noWriter = (shape: string): ShapeWriter => {
  throw new Error(`no writer for ${shape}`)
}
const worldOf = (seed: number): World => createWorld(randomFrom('world test', seed), noWriter)
const seeds = (count: number) => Array.from({ length: count }, (_, seed) => seed)

function declare(world: World, given: { readonly params: Scope; readonly result: Type; readonly body: string }): FunctionDecl {
  const name = world.name('function')
  const params = given.params.map((param) => `${param.name}: ${typeText(param.type)}`).join(', ')
  const text = `export function ${name}(${params}): ${typeText(given.result)} {\n${given.body}\n}`
  return world.declare({ name, shape: 'arithmetic', params: given.params, result: given.result, text })
}

const local = (world: World, type: Type) => ({ name: world.name('local'), type })

/** A parameter that holds a record with a field of every kind of type. */
function recordParam(world: World): { readonly name: string; readonly type: Type } {
  const { type } = world.record(int, bool, int, nullable(int), array(int), world.union('plain'), world.union('payload'))
  return local(world, type)
}

function returning(world: World, result: Type, write: (scope: Scope) => string): void {
  const params = [recordParam(world)]
  declare(world, { params, result, body: `  return ${write(params)}` })
}

test('the frontend accepts every kind of expression, for 200 seeds', { timeout: 120_000 }, () => {
  const programs = seeds(200).map((seed) => {
    const world = worldOf(seed)
    returning(world, int, (scope) => world.int(scope))
    returning(world, bool, (scope) => world.bool(scope))
    returning(world, int, (scope) => world.int(scope, 4))
    returning(world, bool, (scope) => world.bool(scope, 4))
    const { type: record } = world.record(int, world.union('payload'))
    const { type: outer } = world.record(record, nullable(record), array(record))
    const unions = [world.union('plain'), world.union('payload')]
    for (const type of [int, bool, record, outer, nullable(int), nullable(record), array(int), array(nullable(int)), array(array(int)), ...unions]) {
      returning(world, type, (scope) => world.value(type, scope))
      declare(world, { params: [], result: type, body: `  return ${world.value(type, [])}` })
    }
    return world.program()
  })
  expect(reports(programs).slice(0, 5)).toEqual([])
})

// One comparison must not make TypeScript reject a later one, whatever the statements between them.
test('the frontend accepts expressions that follow each other in one function, for 200 seeds', { timeout: 120_000 }, () => {
  const programs = seeds(200).map((seed) => {
    const world = worldOf(seed)
    const params = [recordParam(world), local(world, int), local(world, bool)]
    const [first, second, third] = [local(world, int), local(world, int), local(world, bool)]
    const scope = [...params, first, second, third]
    const body = [
      `  const ${first.name} = ${world.int([], 0)}`,
      `  const ${second.name} = ${world.int([], 0)}`,
      `  const ${third.name} = ${world.bool([], 0)}`,
      ...seeds(4).map(() => `  if (${world.bool(scope, 3)}) return ${world.int(scope, 3)}`),
      `  if (${world.bool([], 0)}) return ${first.name}`,
      `  return ${world.int(scope, 3)}`,
    ]
    declare(world, { params, result: int, body: body.join('\n') })
    return world.program()
  })
  expect(reports(programs).slice(0, 5)).toEqual([])
})

test('many comparisons of one field, or of one const that holds a literal, are accepted together', { timeout: 120_000 }, () => {
  const programs = seeds(200).map((seed) => {
    const world = worldOf(seed)
    const { type, fields } = world.record(int)
    const param = local(world, type)
    const constant = local(world, int)
    const onlyField: Scope = [{ ...param, type: { ...type, fields } }]
    for (const [scope, depth] of [
      [onlyField, 1],
      [onlyField, 2],
      [[constant], 2],
    ] as const) {
      const checks = seeds(10).map((k) => `  if (${world.bool(scope, depth)}) return ${k}n`)
      const body = [`  const ${constant.name} = ${world.int([], 0)}`, ...checks, `  return ${constant.name}`].join('\n')
      declare(world, { params: [param], result: int, body })
    }
    return world.program()
  })
  expect(reports(programs).slice(0, 5)).toEqual([])
})

test('names never repeat, are never reserved and look like their role', () => {
  const world = worldOf(1)
  const roles = ['function', 'type', 'field', 'tag', 'local'] as const
  const named = roles.map((role) => ({ role, names: seeds(300).map(() => world.name(role)) }))
  const all = named.flatMap(({ names }) => names)
  expect(new Set(all).size).toBe(all.length)
  expect(all.filter((name) => RESERVED_NAMES.has(name) || !/^[A-Za-z][A-Za-z0-9]*$/.test(name))).toEqual([])
  for (const { role, names } of named) expect(names.filter((name) => /^[A-Z]/.test(name) !== (role === 'type'))).toEqual([])
})

test('names go on after every combination of words is used', () => {
  const world = worldOf(2)
  const count = VERBS.length * NOUNS.length + 50
  expect(new Set(seeds(count).map(() => world.name('function'))).size).toBe(count)
})

test('a combined name that is reserved is picked again', () => {
  const random = randomFrom('reserved')
  const words = new Map<unknown, string[]>([
    [VERBS, ['non', 'charge']],
    [NOUNS, ['zero', 'invoice']],
  ])
  const scripted: Random = { ...random, pick: (items) => (words.get(items)?.shift() as (typeof items)[number] | undefined) ?? random.pick(items) }
  expect(RESERVED_NAMES.has('nonZero')).toBe(true)
  expect(createWorld(scripted, noWriter).name('function')).toBe('chargeInvoice')
})

test('record gives a different field for each type, and reuses a record that has them all', () => {
  for (const seed of seeds(100)) {
    const world = worldOf(seed)
    const { type, fields } = world.record(int, bool, int)
    expect(fields.map((field) => field.type)).toEqual([int, bool, int])
    expect(new Set(fields.map((field) => field.name)).size).toBe(3)
    expect(type.fields).toEqual(expect.arrayContaining([...fields]))
    const again = world.record(int, int)
    expect(again.type).toBe(type)
    expect(new Set(again.fields.map((field) => field.name)).size).toBe(2)
    expect(world.record(nullable(type)).type).not.toBe(type)
    expect(world.program().types).toHaveLength(2)
  }
})

test('a record asked for without types still has a field', () => {
  for (const seed of seeds(50)) expect(worldOf(seed).record().type.fields.length).toBeGreaterThan(0)
})

test('a plain union has no fields, and a payload union has a variant with an int field and one without fields', () => {
  for (const seed of seeds(100)) {
    const world = worldOf(seed)
    for (const { variants } of seeds(4).map(() => world.union('plain'))) {
      expect(variants.length).toBeGreaterThanOrEqual(2)
      expect(variants.every((variant) => variant.fields.length === 0)).toBe(true)
    }
    for (const { variants } of seeds(4).map(() => world.union('payload'))) {
      expect(variants.some((variant) => variant.fields.some((field) => field.type.kind === 'int'))).toBe(true)
      expect(variants.some((variant) => variant.fields.length === 0)).toBe(true)
    }
  }
})

test('declare works out what the text uses, and a name is declared once', () => {
  const world = worldOf(3)
  const { type } = world.record(int)
  world.declareType({ name: 'Tier', text: 'export type Tier = { readonly inner: bigint }', uses: [] })
  const base = declare(world, { params: [local(world, type)], result: int, body: '  return 1n' })
  const caller = declare(world, { params: [local(world, array({ kind: 'text', text: 'Tier' }))], result: int, body: `  return ${base.name}()` })
  expect(base.uses).toEqual([type.name])
  expect(caller.uses).toEqual(['Tier', base.name])
  expect(world.program().functions).toEqual([base, caller])
  expect(() => world.declare(base)).toThrow(`already declares ${base.name}`)
  expect(() => world.declareType({ name: 'Tier', text: '', uses: [] })).toThrow('already declares Tier')
})

test('a function that calls itself does not use itself, and a record lists the types of its fields', () => {
  const world = worldOf(4)
  const union = world.union('plain')
  const { type } = world.record(union)
  expect(world.program().types.find((decl) => decl.name === type.name)?.uses).toEqual([union.name])
  const own = world.declare({
    name: 'countDown',
    shape: 'countdown',
    params: [],
    result: int,
    text: 'export function countDown(): bigint { return countDown() }',
  })
  expect(own.uses).toEqual([])
})

test('use gives a function of the shape the program has, and asks the writer only when there is none', () => {
  const asked: string[] = []
  const world = createWorld(randomFrom('use'), (shape) => ({
    shape,
    write: (given) => {
      asked.push(shape)
      const name = given.name('function')
      return given.declare({ name, shape, params: [], result: int, text: `export function ${name}(): bigint {\n  return 1n\n}` })
    },
  }))
  const first = world.use('countdown')
  expect(world.use('countdown')).toBe(first)
  expect(world.use('reduce')).not.toBe(first)
  expect(asked).toEqual(['countdown', 'reduce'])
})

const nesting = (text: string): number => {
  let [depth, deepest] = [0, 0]
  for (const character of text) {
    if (character === '(') depth += 1
    if (character === ')') depth -= 1
    deepest = Math.max(deepest, depth)
  }
  return deepest
}

test.each([0, 1, 2, 3])('an expression of depth %i has at most that many operators inside each other', (depth) => {
  const scopes: readonly Scope[] = [[], [{ name: 'total', type: int }], [{ name: 'late', type: bool }]]
  for (const seed of seeds(200)) {
    const world = worldOf(seed)
    for (const scope of scopes) {
      for (const text of [world.int(scope, depth), world.bool(scope, depth)]) {
        // Every operator has its own parentheses, so an expression without any is one variable, field or literal.
        expect(nesting(text), text).toBeLessThanOrEqual(depth)
        if (nesting(text) === 0) expect(text).toMatch(/^[\w.]+$/)
      }
    }
  }
})

test('the expressions use every operator, the variables, the fields and literals from 0n to 1000n', () => {
  const texts = seeds(300).flatMap((seed) => {
    const world = worldOf(seed)
    const line: Type = {
      kind: 'record',
      name: 'Line',
      fields: [
        { name: 'price', type: int },
        { name: 'taxed', type: bool },
      ],
    }
    const scope = [
      { name: 'line', type: line },
      { name: 'total', type: int },
      { name: 'late', type: bool },
    ]
    return [world.int(scope), world.bool(scope)]
  })
  const all = texts.join('\n')
  const expected = [' + ', ' - ', ' * ', 'min(', 'max(', ' ? ', ' < ', ' <= ', ' > ', ' >= ', ' === ', ' !== ', ' && ', ' || ', '(!']
  expect([...expected, 'line.price', 'line.taxed', 'total', 'late'].filter((part) => !all.includes(part))).toEqual([])
  const literals = [...all.matchAll(/(\d+)n/g)].map(([, digits]) => Number(digits))
  expect(Math.max(...literals)).toBeLessThanOrEqual(1000)
  expect(all).not.toMatch(/\d+n [!=]== \d+n/)
})

test('a value of a type written by hand is a variable of that type, or refused', () => {
  const type: Type = { kind: 'text', text: 'OrderedMap<bigint>' }
  const world = worldOf(5)
  expect(seeds(20).map(() => world.value(type, [{ name: 'prices', type }]))).toEqual(seeds(20).map(() => 'prices'))
  expect(() => world.value(type, [])).toThrow('OrderedMap<bigint>')
})

test('a choice has three or four different values, two of them no plain names, and is reused about half of the time', () => {
  const special = ['in-progress', 'people:read', '2xx', 'open', 'not found']
  const seen = new Set<string>()
  let reused = 0
  for (const seed of seeds(100)) {
    const world = worldOf(seed)
    const [first, second] = [world.choice(), world.choice()]
    if (first === second) reused += 1
    for (const { name, values } of [first, second]) {
      expect([3, 4]).toContain(values.length)
      expect(new Set(values).size).toBe(values.length)
      expect(values.filter((value) => special.includes(value))).toHaveLength(2)
      const text = `export type ${name} = ${values.map((value) => `'${value}'`).join(' | ')}`
      expect(world.program().types).toContainEqual({ name, text, uses: [] })
      for (const value of values) seen.add(value)
    }
  }
  expect(special.filter((value) => !seen.has(value))).toEqual([])
  expect(reused).toBeGreaterThan(25)
  expect(reused).toBeLessThan(75)
})

test('an id is a string or the one brand of the program', () => {
  const branded = seeds(50).flatMap((seed) => {
    const world = worldOf(seed)
    const names = seeds(10).map(() => typeText(world.idType()))
    const brands = names.filter((name) => name !== 'string')
    expect(new Set(brands).size).toBeLessThanOrEqual(1)
    const [brand] = brands
    expect(world.program().types).toEqual(brand === undefined ? [] : [{ name: brand, text: `export type ${brand} = Brand<string, '${brand}'>`, uses: [] }])
    return brands
  })
  expect(branded.length).toBeGreaterThan(150)
  expect(branded.length).toBeLessThan(350)
})

test('a value of a choice is a read or one of its values in quotes', () => {
  const world = worldOf(6)
  const type = world.choice()
  const quoted = type.values.map((value) => `'${value}'`)
  const written = new Set(seeds(200).map(() => world.value(type, [{ name: 'state', type }])))
  expect([...written].toSorted()).toEqual([...quoted, 'state'].toSorted())
})

test.each<Type>([{ kind: 'id' }, { kind: 'id', name: 'WorkerId' }])('a value of the id %j is a read, or refused', (type) => {
  const world = worldOf(7)
  const scope: Scope = [{ name: 'hold', type: { kind: 'record', name: 'Hold', fields: [{ name: 'owner', type }] } }]
  expect(new Set(seeds(20).map(() => world.value(type, scope)))).toEqual(new Set(['hold.owner']))
  expect(() => world.value(type, [])).toThrow(`no value of the type ${typeText(type)} is in scope`)
})

test('a record with an id is given only to who asks for an id, because nobody else can write one', () => {
  for (const seed of seeds(50)) {
    const world = worldOf(seed)
    const id = world.idType()
    const { type } = world.record(id, int)
    const other = world.record(int).type
    expect(other).not.toBe(type)
    expect(() => world.value(other, [])).not.toThrow()
    expect(world.record(id).type).toBe(type)
  }
})

test('the frontend accepts choices and ids wherever a value fits, for 100 seeds', { timeout: 120_000 }, () => {
  const programs = seeds(100).map((seed) => {
    const world = worldOf(seed)
    const choice = world.choice()
    const { type: holder } = world.record(choice, nullable(choice), array(choice), int)
    for (const type of [choice, holder, nullable(choice), array(choice), array(holder)]) {
      const params = [local(world, holder), local(world, choice)]
      declare(world, { params, result: type, body: `  return ${world.value(type, params)}` })
    }
    const id = world.idType()
    const { type: owned } = world.record(id, int)
    for (const type of [id, owned, nullable(id), array(id)]) {
      const params = [local(world, owned), local(world, id)]
      declare(world, { params, result: type, body: `  return ${world.value(type, params)}` })
    }
    return world.program()
  })
  expect(reports(programs).slice(0, 5)).toEqual([])
})

test('the same seed writes the same program', () => {
  const written = (seed: number) => {
    const world = worldOf(seed)
    returning(world, int, (scope) => world.int(scope))
    return printProgram(world.program())
  }
  expect(written(7)).toBe(written(7))
  expect(written(7)).not.toBe(written(8))
})
