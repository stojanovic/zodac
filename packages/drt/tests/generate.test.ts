import type { AstExpr, AstFunction, AstModule, AstType, AstTypeDecl } from '@zodac/frontend'
import { expect, test } from 'vitest'
import { coverage, sampleProgramModule } from '../src/generate.ts'

const INT: AstType = { kind: 'int' }

const COVERAGE_KEYS = [
  'int',
  'var',
  'bin',
  'cmp',
  'if',
  'let',
  'record',
  'field',
  'call',
  'fold',
  'bin:add',
  'bin:sub',
  'bin:mul',
  'cmp:lt',
  'cmp:le',
  'cmp:gt',
  'cmp:ge',
  'cmp:eq',
  'cmp:ne',
  'field:nested',
  'fold:computed',
  'fold:field',
]

type Scope = {
  readonly types: ReadonlyMap<string, AstTypeDecl>
  readonly earlier: ReadonlyMap<string, AstFunction>
  readonly vars: ReadonlyMap<string, AstType>
  readonly accumulators: AstType[]
}

function bind(scope: Scope, name: string, type: AstType): Scope {
  expect(scope.vars.has(name), `${name} is bound twice`).toBe(false)
  return { ...scope, vars: new Map([...scope.vars, [name, type]]) }
}

function intOperands(left: AstExpr, right: AstExpr, scope: Scope): void {
  expect(typeOf(left, scope)).toEqual(INT)
  expect(typeOf(right, scope)).toEqual(INT)
}

function typeOf(expr: AstExpr, scope: Scope): AstType {
  switch (expr.kind) {
    case 'int':
      expect(expr.value).toMatch(/^-?(0|[1-9][0-9]*)$/)
      expect(expr.value).not.toBe('-0')
      return INT
    case 'var': {
      const type = scope.vars.get(expr.name)
      if (type === undefined) throw new Error(`unbound ${expr.name}`)
      return type
    }
    case 'bin':
      intOperands(expr.left, expr.right, scope)
      return INT
    case 'cmp':
      throw new Error('cmp outside an if condition')
    case 'if': {
      if (expr.cond.kind !== 'cmp') throw new Error('if condition is not a cmp')
      intOperands(expr.cond.left, expr.cond.right, scope)
      const type = typeOf(expr.then, scope)
      expect(typeOf(expr.else, scope)).toEqual(type)
      return type
    }
    case 'let':
      expect(expr.type.kind).not.toBe('array')
      expect(typeOf(expr.value, scope)).toEqual(expr.type)
      return typeOf(expr.body, bind(scope, expr.name, expr.type))
    case 'record': {
      const decl = scope.types.get(expr.type)
      if (decl === undefined) throw new Error(`unknown type ${expr.type}`)
      expect(expr.fields.map((field) => field.name)).toEqual(decl.fields.map((field) => field.name))
      expr.fields.forEach((field, index) => expect(typeOf(field.value, scope)).toEqual(decl.fields[index]?.type))
      return { kind: 'record', name: expr.type }
    }
    case 'field': {
      const type = typeOf(expr.record, scope)
      if (type.kind !== 'record') throw new Error('field read on a non-record')
      const field = scope.types.get(type.name)?.fields.find((candidate) => candidate.name === expr.name)
      if (field === undefined) throw new Error(`no field ${expr.name} in ${type.name}`)
      return field.type
    }
    case 'call': {
      const callee = scope.earlier.get(expr.fn)
      if (callee === undefined) throw new Error(`${expr.fn} is not an earlier function of the same program`)
      expect(expr.args.map((arg) => typeOf(arg, scope))).toEqual(callee.params.map((param) => param.type))
      return callee.result
    }
    case 'fold': {
      const array = typeOf(expr.array, scope)
      if (array.kind !== 'array') throw new Error('fold over a non-array')
      const acc = typeOf(expr.init, scope)
      expect(acc.kind).not.toBe('array')
      scope.accumulators.push(acc)
      expect(typeOf(expr.body, bind(bind(scope, expr.acc, acc), expr.item, array.element))).toEqual(acc)
      return acc
    }
  }
}

function children(expr: AstExpr): readonly AstExpr[] {
  switch (expr.kind) {
    case 'int':
    case 'var':
      return []
    case 'bin':
    case 'cmp':
      return [expr.left, expr.right]
    case 'if':
      return [expr.cond, expr.then, expr.else]
    case 'let':
      return [expr.value, expr.body]
    case 'record':
      return expr.fields.map((field) => field.value)
    case 'field':
      return [expr.record]
    case 'call':
      return expr.args
    case 'fold':
      return [expr.array, expr.init, expr.body]
  }
}

function depth(expr: AstExpr): number {
  return 1 + Math.max(0, ...children(expr).map(depth))
}

function calls(expr: AstExpr): readonly string[] {
  return [...(expr.kind === 'call' ? [expr.fn] : []), ...children(expr).flatMap(calls)]
}

function programOf(name: string): string {
  const match = /^(p\d+)[Tf]\d+$/.exec(name)
  if (match?.[1] === undefined) throw new Error(`${name} is not a generated name`)
  return match[1]
}

function programs(module: AstModule): ReadonlyMap<string, { types: AstTypeDecl[]; functions: AstFunction[] }> {
  const byProgram = new Map<string, { types: AstTypeDecl[]; functions: AstFunction[] }>()
  const entry = (name: string) => {
    const key = programOf(name)
    const found = byProgram.get(key) ?? { types: [], functions: [] }
    byProgram.set(key, found)
    return found
  }
  module.types.forEach((decl) => entry(decl.name).types.push(decl))
  module.functions.forEach((fn) => entry(fn.name).functions.push(fn))
  return byProgram
}

function checkProgram(program: { readonly types: readonly AstTypeDecl[]; readonly functions: readonly AstFunction[] }): readonly AstType[] {
  expect(program.types.length).toBeGreaterThanOrEqual(1)
  expect(program.types.length).toBeLessThanOrEqual(3)
  expect(program.functions.length).toBeGreaterThanOrEqual(2)
  expect(program.functions.length).toBeLessThanOrEqual(4)
  program.types.forEach((decl, position) => {
    // A field is an int, a record type declared earlier, or an array of either, so no type reaches itself.
    const earlier = [INT, ...program.types.slice(0, position).map((other): AstType => ({ kind: 'record', name: other.name }))]
    const fieldTypes = [...earlier, ...earlier.map((element): AstType => ({ kind: 'array', element }))]
    decl.fields.forEach((field, index) => {
      expect(field.name).toBe(`f${index}`)
      expect(fieldTypes).toContainEqual(field.type)
    })
    expect(decl.fields.length).toBeGreaterThanOrEqual(1)
    expect(decl.fields.length).toBeLessThanOrEqual(3)
  })
  const types = new Map(program.types.map((decl) => [decl.name, decl]))
  const allowed = [INT, ...program.types.map((decl): AstType => ({ kind: 'record', name: decl.name }))]
  const earlier = new Map<string, AstFunction>()
  const accumulators: AstType[] = []
  for (const fn of program.functions) {
    expect(fn.params.length).toBeGreaterThanOrEqual(1)
    expect(fn.params.length).toBeLessThanOrEqual(3)
    expect([...allowed, ...allowed.map((element): AstType => ({ kind: 'array', element }))]).toEqual(
      expect.arrayContaining(fn.params.map((param) => param.type)),
    )
    // An array result only ever matches a parameter's type.
    expect([...allowed, ...fn.params.map((param) => param.type)]).toContainEqual(fn.result)
    const empty: Scope = { types, earlier, vars: new Map(), accumulators }
    const scope = fn.params.reduce((outer, param) => bind(outer, param.name, param.type), empty)
    expect(typeOf(fn.body, scope)).toEqual(fn.result)
    expect(depth(fn.body)).toBeLessThanOrEqual(4)
    earlier.set(fn.name, fn)
  }
  return accumulators
}

test('the same seed gives the same module and another seed a different one', () => {
  const first = sampleProgramModule({ programs: 30, seed: 7 })
  expect(sampleProgramModule({ programs: 30, seed: 7 })).toEqual(first)
  expect(sampleProgramModule({ programs: 30, seed: 8 })).not.toEqual(first)
})

test('a module is version 2 from a generated source and holds every program', () => {
  const module = sampleProgramModule({ programs: 25, seed: 3 })
  expect(module.version).toBe(2)
  expect(module.source).toBe('generated')
  expect([...programs(module).keys()].sort()).toEqual(Array.from({ length: 25 }, (_, index) => `p${index}`).sort())
})

test('zero programs give an empty module and a bad count is rejected', () => {
  expect(sampleProgramModule({ programs: 0, seed: 1 })).toEqual({ version: 2, source: 'generated', types: [], functions: [] })
  expect(() => sampleProgramModule({ programs: -1, seed: 1 })).toThrow(RangeError)
  expect(() => sampleProgramModule({ programs: 1.5, seed: 1 })).toThrow(RangeError)
})

test('type, function and binder names are unique', () => {
  const module = sampleProgramModule({ programs: 100, seed: 11 })
  const names = [...module.types.map((decl) => decl.name), ...module.functions.map((fn) => fn.name)]
  expect(new Set(names).size).toBe(names.length)
  for (const [key, program] of programs(module)) {
    program.types.forEach((decl, index) => expect(decl.name).toBe(`${key}T${index}`))
    program.functions.forEach((fn, index) => expect(fn.name).toBe(`${key}f${index}`))
  }
})

test('every call targets an earlier function of the same program', () => {
  const module = sampleProgramModule({ programs: 200, seed: 5 })
  const position = new Map(module.functions.map((fn, index) => [fn.name, index]))
  module.functions.forEach((fn, index) => {
    for (const callee of calls(fn.body)) {
      expect(programOf(callee)).toBe(programOf(fn.name))
      expect(position.get(callee)).toBeLessThan(index)
    }
  })
})

test('every program has the declared shape and is well-typed with depth at most 4', () => {
  const module = sampleProgramModule({ programs: 200, seed: 13 })
  for (const program of programs(module).values()) checkProgram(program)
})

test('200 programs cover every expression kind and operator', () => {
  const counts = coverage(sampleProgramModule({ programs: 200, seed: 1 }))
  expect(Object.keys(counts).sort()).toEqual([...COVERAGE_KEYS].sort())
  for (const key of COVERAGE_KEYS) expect(counts[key], key).toBeGreaterThan(0)
})

test('200 programs have negative literals, lets of both types and folds over a parameter with both accumulator kinds', () => {
  const module = sampleProgramModule({ programs: 200, seed: 1 })
  const all = (expr: AstExpr): readonly AstExpr[] => [expr, ...children(expr).flatMap(all)]
  const exprs = module.functions.flatMap((fn) => all(fn.body))
  expect(exprs.some((expr) => expr.kind === 'int' && expr.value.startsWith('-'))).toBe(true)
  expect(exprs.some((expr) => expr.kind === 'let' && expr.type.kind === 'record')).toBe(true)
  expect(exprs.some((expr) => expr.kind === 'let' && expr.type.kind === 'int')).toBe(true)
  const accumulators = [...programs(module).values()].flatMap((program) => checkProgram(program).map((type) => type.kind))
  expect(accumulators).toContain('int')
  expect(accumulators).toContain('record')
})

test('200 programs have a record type with an array field and a fold over an array read from a record', () => {
  const module = sampleProgramModule({ programs: 200, seed: 1 })
  expect(module.types.some((decl) => decl.fields.some((field) => field.type.kind === 'array'))).toBe(true)
  const all = (expr: AstExpr): readonly AstExpr[] => [expr, ...children(expr).flatMap(all)]
  const exprs = module.functions.flatMap((fn) => all(fn.body))
  expect(exprs.some((expr) => expr.kind === 'fold' && expr.array.kind === 'field')).toBe(true)
  for (const program of programs(module).values()) checkProgram(program)
})

test('generation never runs out of choices and stays well-typed across seeds', () => {
  for (let seed = 100; seed < 110; seed += 1) {
    for (const program of programs(sampleProgramModule({ programs: 200, seed })).values()) checkProgram(program)
  }
})

test('coverage counts a fold over a field read under fold:field and fold:computed, and a fold over a parameter under neither', () => {
  const ints: AstType = { kind: 'array', element: INT }
  const fold = (array: AstExpr): AstExpr => ({
    kind: 'fold',
    array,
    init: { kind: 'int', value: '0' },
    acc: 'acc',
    item: 'item',
    body: { kind: 'var', name: 'acc' },
  })
  const module: AstModule = {
    version: 2,
    source: 'generated',
    types: [{ name: 'T', fields: [{ name: 'f0', type: ints }] }],
    functions: [
      {
        name: 'f',
        params: [{ name: 'r', type: { kind: 'record', name: 'T' } }],
        result: INT,
        body: fold({ kind: 'field', record: { kind: 'var', name: 'r' }, name: 'f0' }),
      },
      { name: 'g', params: [{ name: 'xs', type: ints }], result: INT, body: fold({ kind: 'var', name: 'xs' }) },
    ],
  }
  const counts = coverage(module)
  expect(counts['fold']).toBe(2)
  expect(counts['fold:field']).toBe(1)
  expect(counts['fold:computed']).toBe(1)
  expect(counts['field:nested']).toBe(0)
})

test('coverage counts each node once and each operator under its kind', () => {
  const module: AstModule = {
    version: 2,
    source: 'generated',
    types: [],
    functions: [
      {
        name: 'f',
        params: [{ name: 'x', type: INT }],
        result: INT,
        body: {
          kind: 'if',
          cond: { kind: 'cmp', op: 'lt', left: { kind: 'var', name: 'x' }, right: { kind: 'int', value: '-1' } },
          then: { kind: 'bin', op: 'mul', left: { kind: 'var', name: 'x' }, right: { kind: 'var', name: 'x' } },
          else: { kind: 'int', value: '0' },
        },
      },
    ],
  }
  const counts = coverage(module)
  expect(counts).toEqual({
    ...Object.fromEntries(COVERAGE_KEYS.map((key) => [key, 0])),
    if: 1,
    cmp: 1,
    'cmp:lt': 1,
    bin: 1,
    'bin:mul': 1,
    var: 3,
    int: 2,
  })
})
