import type { AstExpr, AstField, AstFunction, AstModule, AstType, AstTypeDecl } from '@zodac/frontend'
import { expect, test } from 'vitest'
import { coverage, sampleProgramModule } from '../src/generate.ts'

const INT: AstType = { kind: 'int' }
const BOOL: AstType = { kind: 'bool' }
const NON_ZERO: AstType = { kind: 'library', name: 'NonZero' }
const DIVISION_BY_ZERO: AstType = { kind: 'library', name: 'DivisionByZero' }
const OUTCOME: AstType = { kind: 'result', value: INT, error: DIVISION_BY_ZERO }
const nullable = (inner: AstType): AstType => ({ kind: 'nullable', inner })
const array = (element: AstType): AstType => ({ kind: 'array', element })

const COVERAGE_KEYS = [
  'int',
  'bool',
  'str',
  'null',
  'var',
  'bin',
  'cmp',
  'and',
  'or',
  'not',
  'if',
  'let',
  'record',
  'field',
  'call',
  'fold',
  'match',
  'ifNull',
  'coalesce',
  'cast',
  'ok',
  'err',
  'divide',
  'matchResult',
  'bin:add',
  'bin:sub',
  'bin:mul',
  'bin:div',
  'bin:mod',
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
  // Inside a `match` arm or a `matchResult` branch: the fields a read on that variable may name.
  readonly narrowed: ReadonlyMap<string, readonly AstField[]>
  readonly accumulators: AstType[]
}

function bind(scope: Scope, name: string, type: AstType): Scope {
  expect(scope.vars.has(name), `${name} is bound twice`).toBe(false)
  return { ...scope, vars: new Map([...scope.vars, [name, type]]) }
}

function narrow(scope: Scope, name: string, fields: readonly AstField[]): Scope {
  expect(scope.narrowed.has(name), `${name} is narrowed twice`).toBe(false)
  return { ...scope, narrowed: new Map([...scope.narrowed, [name, fields]]) }
}

function passes(run: () => void): boolean {
  try {
    run()
    return true
  } catch {
    return false
  }
}

function union(scope: Scope, name: string): Extract<AstTypeDecl, { kind: 'union' }> {
  const decl = scope.types.get(name)
  if (decl?.kind !== 'union') throw new Error(`${name} is not a union`)
  return decl
}

function tagOf(decl: Extract<AstTypeDecl, { kind: 'union' }>, fields: readonly AstField[]): string | boolean {
  const field = fields.find((entry) => entry.name === decl.tag)
  if (field?.type.kind !== 'literal') throw new Error(`a variant of ${decl.name} has no literal tag`)
  return field.type.value
}

function fieldsOf(scope: Scope, expr: Extract<AstExpr, { kind: 'record' }>): readonly AstField[] {
  const decl = scope.types.get(expr.type)
  if (decl?.kind === 'record') return decl.fields
  if (decl?.kind !== 'union') throw new Error(`unknown type ${expr.type}`)
  const value = expr.fields.find((entry) => entry.name === decl.tag)?.value
  if (value?.kind !== 'str') throw new Error(`a ${expr.type} literal has no str tag`)
  const variant = decl.variants.find((candidate) => tagOf(decl, candidate.fields) === value.value)
  if (variant === undefined) throw new Error(`${expr.type} has no variant ${value.value}`)
  return variant.fields
}

// The branches of a form whose type is its branches' type, each with the scope it runs in.
function branches(expr: AstExpr, scope: Scope): readonly { readonly expr: AstExpr; readonly scope: Scope }[] | undefined {
  switch (expr.kind) {
    case 'if':
      check(expr.cond, BOOL, scope)
      return [
        { expr: expr.then, scope },
        { expr: expr.else, scope },
      ]
    case 'let':
      expect(expr.type.kind).not.toBe('array')
      check(expr.value, expr.type, scope)
      return [{ expr: expr.body, scope: bind(scope, expr.name, expr.type) }]
    case 'ifNull': {
      if (expr.value.kind !== 'var') throw new Error('ifNull on a non-variable')
      const type = scope.vars.get(expr.value.name)
      if (type?.kind !== 'nullable') throw new Error(`ifNull on ${expr.value.name}, which is not nullable`)
      const narrowed = { ...scope, vars: new Map([...scope.vars, [expr.value.name, type.inner]]) }
      return [
        { expr: expr.then, scope },
        { expr: expr.else, scope: narrowed },
      ]
    }
    case 'match': {
      const decl = union(scope, expr.union)
      expect(scope.vars.get(expr.on)).toEqual({ kind: 'union', name: expr.union })
      const tags = expr.arms.map((arm) => arm.tag)
      expect(new Set(tags).size).toBe(tags.length)
      const variants = decl.variants.map((variant) => tagOf(decl, variant.fields))
      expect(variants).toEqual(expect.arrayContaining(tags))
      expect(tags.length).toBeGreaterThanOrEqual(1)
      if (expr.default === null) expect(tags.length).toBe(variants.length)
      else expect(tags.length).toBeLessThan(variants.length)
      const arms = expr.arms.map((arm) => {
        const variant = decl.variants.find((candidate) => tagOf(decl, candidate.fields) === arm.tag)
        return { expr: arm.body, scope: narrow(scope, expr.on, variant?.fields.filter((entry) => entry.name !== decl.tag) ?? []) }
      })
      return expr.default === null ? arms : [...arms, { expr: expr.default, scope: narrow(scope, expr.on, []) }]
    }
    case 'matchResult': {
      const type = scope.vars.get(expr.on)
      if (type?.kind !== 'result') throw new Error(`matchResult on ${expr.on}, which is not a result`)
      return [
        { expr: expr.ok, scope: narrow(scope, expr.on, [{ name: 'value', type: type.value }]) },
        { expr: expr.err, scope: narrow(scope, expr.on, [{ name: 'error', type: type.error }]) },
      ]
    }
    default:
      return undefined
  }
}

function infer(expr: AstExpr, scope: Scope): AstType {
  const forks = branches(expr, scope)
  if (forks !== undefined) {
    const [first, ...rest] = forks
    if (first === undefined) throw new Error(`${expr.kind} with no branch`)
    const type = infer(first.expr, first.scope)
    rest.forEach((fork) => check(fork.expr, type, fork.scope))
    return type
  }
  switch (expr.kind) {
    case 'var': {
      const type = scope.vars.get(expr.name)
      if (type === undefined) throw new Error(`unbound ${expr.name}`)
      return type
    }
    case 'field': {
      const fields =
        expr.record.kind === 'var' && scope.narrowed.has(expr.record.name)
          ? scope.narrowed.get(expr.record.name)
          : ((type) => (type.kind === 'record' ? (scope.types.get(type.name) as Extract<AstTypeDecl, { kind: 'record' }> | undefined)?.fields : undefined))(
              infer(expr.record, scope),
            )
      const field = fields?.find((candidate) => candidate.name === expr.name)
      if (field === undefined) throw new Error(`no field ${expr.name} on ${JSON.stringify(expr.record)}`)
      return field.type
    }
    case 'call': {
      const callee = scope.earlier.get(expr.fn)
      if (callee === undefined) throw new Error(`${expr.fn} is not an earlier function of the same program`)
      expect(expr.args).toHaveLength(callee.params.length)
      expr.args.forEach((arg, index) => check(arg, callee.params[index]?.type ?? INT, scope))
      return callee.result
    }
    case 'fold': {
      const items = infer(expr.array, scope)
      if (items.kind !== 'array') throw new Error('fold over a non-array')
      const acc = infer(expr.init, scope)
      check(expr, acc, scope)
      return acc
    }
    case 'record': {
      const decl = scope.types.get(expr.type)
      check(expr, { kind: decl?.kind === 'union' ? 'union' : 'record', name: expr.type }, scope)
      return { kind: decl?.kind === 'union' ? 'union' : 'record', name: expr.type }
    }
    case 'int':
    case 'bin':
      check(expr, INT, scope)
      return INT
    case 'bool':
    case 'cmp':
    case 'and':
    case 'or':
    case 'not':
      check(expr, BOOL, scope)
      return BOOL
    case 'divide':
      check(expr, OUTCOME, scope)
      return OUTCOME
    default:
      throw new Error(`cannot infer the type of ${expr.kind}`)
  }
}

function check(expr: AstExpr, expected: AstType, scope: Scope): void {
  const forks = branches(expr, scope)
  if (forks !== undefined) return forks.forEach((fork) => check(fork.expr, expected, fork.scope))
  if (expr.kind === 'var' || expr.kind === 'field' || expr.kind === 'call') {
    const actual = infer(expr, scope)
    if (expected.kind === 'nullable' && JSON.stringify(actual) === JSON.stringify(expected.inner)) return
    return expect(actual).toEqual(expected)
  }
  if (expr.kind === 'fold') {
    const items = infer(expr.array, scope)
    if (items.kind !== 'array') throw new Error('fold over a non-array')
    expect(expected.kind).not.toBe('array')
    // A fold whose accumulator is `T` also makes a `T | null`.
    const fold = (acc: AstType) => () => {
      check(expr.init, acc, scope)
      check(expr.body, acc, bind(bind(scope, expr.acc, acc), expr.item, items.element))
    }
    const acc = expected.kind === 'nullable' && !passes(fold(expected)) ? expected.inner : expected
    fold(acc)()
    scope.accumulators.push(acc)
    return
  }
  if (expr.kind === 'null') return expect(expected.kind).toBe('nullable')
  // Every other form makes a value that is never null, which a nullable type also accepts.
  checkValue(expr, expected.kind === 'nullable' ? expected.inner : expected, scope)
}

function checkValue(expr: AstExpr, expected: AstType, scope: Scope): void {
  switch (expr.kind) {
    case 'int':
      expect(expected).toEqual(INT)
      expect(expr.value).toMatch(/^-?(0|[1-9][0-9]*)$/)
      return expect(expr.value).not.toBe('-0')
    case 'bool':
      expect(expected).toEqual(BOOL)
      return expect(typeof expr.value).toBe('boolean')
    case 'bin':
      expect(expected).toEqual(INT)
      check(expr.left, INT, scope)
      return check(expr.right, expr.op === 'div' || expr.op === 'mod' ? NON_ZERO : INT, scope)
    case 'cmp': {
      expect(expected).toEqual(BOOL)
      const operand = expr.op === 'eq' || expr.op === 'ne' ? (passes(() => check(expr.left, INT, scope)) ? INT : BOOL) : INT
      check(expr.left, operand, scope)
      return check(expr.right, operand, scope)
    }
    case 'and':
    case 'or':
      expect(expected).toEqual(BOOL)
      check(expr.left, BOOL, scope)
      return check(expr.right, BOOL, scope)
    case 'not':
      expect(expected).toEqual(BOOL)
      return check(expr.operand, BOOL, scope)
    case 'record': {
      const decl = scope.types.get(expr.type)
      expect(expected).toEqual({ kind: decl?.kind === 'union' ? 'union' : 'record', name: expr.type })
      const fields = fieldsOf(scope, expr)
      expect(expr.fields.map((entry) => entry.name)).toEqual(fields.map((entry) => entry.name))
      return expr.fields.forEach((entry, index) => {
        const type = fields[index]?.type
        if (type?.kind === 'literal') return expect(entry.value).toEqual({ kind: 'str', value: type.value })
        return check(entry.value, type ?? INT, scope)
      })
    }
    case 'coalesce':
      check(expr.value, nullable(expected), scope)
      return check(expr.fallback, expected, scope)
    case 'cast':
      expect(expr.brand).toBe('NonZero')
      expect(expected).toEqual(NON_ZERO)
      return check(expr.value, INT, scope)
    case 'ok':
      if (expected.kind !== 'result') throw new Error('ok outside a result')
      return check(expr.value, expected.value, scope)
    case 'err':
      if (expected.kind !== 'result') throw new Error('err outside a result')
      return check(expr.error, expected.error, scope)
    case 'divide':
      expect(expected).toEqual(OUTCOME)
      check(expr.left, INT, scope)
      return check(expr.right, INT, scope)
    default:
      throw new Error(`${expr.kind} where a ${expected.kind} is expected`)
  }
}

function children(expr: AstExpr): readonly AstExpr[] {
  switch (expr.kind) {
    case 'int':
    case 'bool':
    case 'str':
    case 'null':
    case 'var':
      return []
    case 'bin':
    case 'cmp':
    case 'and':
    case 'or':
    case 'divide':
      return [expr.left, expr.right]
    case 'not':
      return [expr.operand]
    case 'if':
    case 'ifNull':
      return [...(expr.kind === 'if' ? [expr.cond] : [expr.value]), expr.then, expr.else]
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
    case 'match':
      return [...expr.arms.map((arm) => arm.body), ...(expr.default === null ? [] : [expr.default])]
    case 'coalesce':
      return [expr.value, expr.fallback]
    case 'cast':
    case 'ok':
      return [expr.value]
    case 'err':
      return [expr.error]
    case 'matchResult':
      return [expr.ok, expr.err]
  }
}

const all = (expr: AstExpr): readonly AstExpr[] => [expr, ...children(expr).flatMap(all)]

function depth(expr: AstExpr): number {
  return 1 + Math.max(0, ...children(expr).map(depth))
}

function calls(expr: AstExpr): readonly string[] {
  return all(expr).flatMap((node) => (node.kind === 'call' ? [node.fn] : []))
}

function programOf(name: string): string {
  const match = /^(p\d+)[Tf]\d+$/.exec(name)
  if (match?.[1] === undefined) throw new Error(`${name} is not a generated name`)
  return match[1]
}

type Program = { readonly types: AstTypeDecl[]; readonly functions: AstFunction[] }

function programs(module: AstModule): ReadonlyMap<string, Program> {
  const byProgram = new Map<string, Program>()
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

function expressions(module: AstModule): readonly AstExpr[] {
  return module.functions.flatMap((fn) => all(fn.body))
}

function checkTypes(types: readonly AstTypeDecl[]): readonly AstType[] {
  const records = types.slice(0, -1)
  expect(records.length).toBeGreaterThanOrEqual(1)
  expect(records.length).toBeLessThanOrEqual(3)
  const named: AstType[] = []
  for (const decl of records) {
    if (decl.kind !== 'record') throw new Error(`${decl.name} is a ${decl.kind} before the union`)
    // A field is a scalar, a record type declared earlier, an array of either or a nullable scalar, so no type reaches itself.
    const elements = [INT, BOOL, ...named]
    const fieldTypes = [...elements, ...elements.map(array), nullable(INT), nullable(BOOL)]
    decl.fields.forEach((field, index) => {
      expect(field.name).toBe(`f${index}`)
      expect(fieldTypes).toContainEqual(field.type)
    })
    expect(decl.fields.length).toBeGreaterThanOrEqual(1)
    expect(decl.fields.length).toBeLessThanOrEqual(3)
    named.push({ kind: 'record', name: decl.name })
  }
  const last = types.at(-1)
  if (last?.kind !== 'union') throw new Error('a program does not end with its union')
  expect(last.tag).toBe('tag')
  expect(last.variants.length).toBeGreaterThanOrEqual(2)
  expect(last.variants.length).toBeLessThanOrEqual(3)
  last.variants.forEach((variant, index) => {
    expect(variant.fields[0]).toEqual({ name: 'tag', type: { kind: 'literal', value: `v${index}` } })
    expect(variant.fields.length).toBeLessThanOrEqual(3)
    variant.fields.slice(1).forEach((field, position) => {
      expect(field.name).toBe(`f${position}`)
      expect([INT, BOOL, ...named]).toContainEqual(field.type)
    })
  })
  return [INT, BOOL, ...named, { kind: 'union', name: last.name }, NON_ZERO, DIVISION_BY_ZERO, OUTCOME, nullable(INT), nullable(BOOL), nullable(NON_ZERO)]
}

function checkProgram(program: Program): readonly AstType[] {
  const allowed = checkTypes(program.types)
  expect(program.functions.length).toBeGreaterThanOrEqual(2)
  expect(program.functions.length).toBeLessThanOrEqual(4)
  const types = new Map(program.types.map((decl) => [decl.name, decl]))
  const earlier = new Map<string, AstFunction>()
  const accumulators: AstType[] = []
  for (const fn of program.functions) {
    expect(fn.params.length).toBeGreaterThanOrEqual(1)
    expect(fn.params.length).toBeLessThanOrEqual(3)
    expect([...allowed, ...allowed.map(array)]).toEqual(expect.arrayContaining(fn.params.map((param) => param.type)))
    // An array result only ever matches a parameter's type.
    expect([...allowed, ...fn.params.map((param) => param.type)]).toContainEqual(fn.result)
    const empty: Scope = { types, earlier, vars: new Map(), narrowed: new Map(), accumulators }
    const scope = fn.params.reduce((outer, param) => bind(outer, param.name, param.type), empty)
    check(fn.body, fn.result, scope)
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

test('a module is version 3 from a generated source and holds every program', () => {
  const module = sampleProgramModule({ programs: 25, seed: 3 })
  expect(module.version).toBe(3)
  expect(module.source).toBe('generated')
  expect([...programs(module).keys()].sort()).toEqual(Array.from({ length: 25 }, (_, index) => `p${index}`).sort())
})

test('zero programs give an empty module and a bad count is rejected', () => {
  expect(sampleProgramModule({ programs: 0, seed: 1 })).toEqual({ version: 3, source: 'generated', types: [], functions: [] })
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
  const exprs = expressions(module)
  expect(exprs.some((expr) => expr.kind === 'int' && expr.value.startsWith('-'))).toBe(true)
  expect(exprs.some((expr) => expr.kind === 'let' && expr.type.kind === 'record')).toBe(true)
  expect(exprs.some((expr) => expr.kind === 'let' && expr.type.kind === 'int')).toBe(true)
  const accumulators = [...programs(module).values()].flatMap((program) => checkProgram(program).map((type) => type.kind))
  expect(accumulators).toContain('int')
  expect(accumulators).toContain('record')
})

test('200 programs have a record type with an array field and a fold over an array read from a record', () => {
  const module = sampleProgramModule({ programs: 200, seed: 1 })
  expect(module.types.some((decl) => decl.kind === 'record' && decl.fields.some((field) => field.type.kind === 'array'))).toBe(true)
  expect(expressions(module).some((expr) => expr.kind === 'fold' && expr.array.kind === 'field')).toBe(true)
  for (const program of programs(module).values()) checkProgram(program)
})

test('200 programs use booleans as values, every union, nullable, result and division form in each of its shapes, and nullable and result parameters', () => {
  const module = sampleProgramModule({ programs: 200, seed: 1 })
  const exprs = expressions(module)
  const has = (found: (expr: AstExpr) => boolean, what: string) => expect(exprs.some(found), what).toBe(true)
  has((expr) => expr.kind === 'bool' && expr.value, 'true')
  has((expr) => expr.kind === 'bool' && !expr.value, 'false')
  has((expr) => expr.kind === 'cmp' && (expr.op === 'eq' || expr.op === 'ne') && expr.left.kind === 'bool', 'eq or ne on booleans')
  const conditions = new Set(exprs.flatMap((expr) => (expr.kind === 'if' ? [expr.cond] : [])))
  has((expr) => expr.kind === 'cmp' && !conditions.has(expr), 'a comparison used as a value')
  has((expr) => expr.kind === 'match' && expr.default === null, 'a match without a default')
  has((expr) => expr.kind === 'match' && expr.default !== null, 'a match with a default')
  has((expr) => expr.kind === 'divide' && expr.op === 'div', 'divide')
  has((expr) => expr.kind === 'divide' && expr.op === 'mod', 'remainder')
  const params = new Map(module.functions.flatMap((fn) => fn.params.map((param) => [`${fn.name}.${param.name}`, param.type] as const)))
  const paramOf = (fn: AstFunction, name: string) => params.get(`${fn.name}.${name}`)
  const bodies = (found: (fn: AstFunction, expr: AstExpr) => boolean) => module.functions.some((fn) => all(fn.body).some((expr) => found(fn, expr)))
  expect(
    bodies((fn, expr) => expr.kind === 'ifNull' && expr.value.kind === 'var' && paramOf(fn, expr.value.name)?.kind === 'nullable'),
    'ifNull on a parameter',
  ).toBe(true)
  expect(
    bodies((fn, expr) => expr.kind === 'matchResult' && paramOf(fn, expr.on)?.kind === 'result'),
    'matchResult on a parameter',
  ).toBe(true)
  const unionLiterals = new Set(exprs.flatMap((expr) => (expr.kind === 'record' && expr.fields[0]?.value.kind === 'str' ? [expr.fields[0].value.value] : [])))
  expect([...unionLiterals].sort()).toEqual(['v0', 'v1', 'v2'])
})

test('every cast is the nonZero shape: a non-zero test, the cast of the same value, and null', () => {
  const module = sampleProgramModule({ programs: 200, seed: 1 })
  const exprs = expressions(module)
  const shapes = exprs.filter((expr) => expr.kind === 'if' && expr.then.kind === 'cast')
  expect(shapes.length).toBe(exprs.filter((expr) => expr.kind === 'cast').length)
  for (const expr of shapes) {
    if (expr.kind !== 'if' || expr.then.kind !== 'cast') throw new Error('not a cast shape')
    expect(expr.cond).toEqual({ kind: 'cmp', op: 'ne', left: expr.then.value, right: { kind: 'int', value: '0' } })
    expect(expr.else).toEqual({ kind: 'null' })
  }
})

test('generation never runs out of choices and stays well-typed across seeds', () => {
  for (let seed = 100; seed < 110; seed += 1) {
    for (const program of programs(sampleProgramModule({ programs: 200, seed })).values()) checkProgram(program)
  }
})

test('coverage counts a fold over a field read under fold:field and fold:computed, and a fold over a parameter under neither', () => {
  const ints = array(INT)
  const fold = (items: AstExpr): AstExpr => ({
    kind: 'fold',
    array: items,
    init: { kind: 'int', value: '0' },
    acc: 'acc',
    item: 'item',
    body: { kind: 'var', name: 'acc' },
  })
  const module: AstModule = {
    version: 3,
    source: 'generated',
    types: [{ kind: 'record', name: 'T', fields: [{ name: 'f0', type: ints }] }],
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
    version: 3,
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

test('coverage reaches every child of the union, nullable, result and division forms', () => {
  const x: AstExpr = { kind: 'var', name: 'x' }
  const body: AstExpr = {
    kind: 'match',
    on: 's',
    union: 'U',
    arms: [{ tag: 'a', body: { kind: 'divide', op: 'mod', left: x, right: x } }],
    default: {
      kind: 'matchResult',
      on: 'o',
      ok: { kind: 'ok', value: { kind: 'bin', op: 'div', left: x, right: { kind: 'cast', brand: 'NonZero', value: x } } },
      err: {
        kind: 'ifNull',
        value: { kind: 'var', name: 'n' },
        then: {
          kind: 'err',
          error: {
            kind: 'coalesce',
            value: { kind: 'null' },
            fallback: {
              kind: 'not',
              operand: { kind: 'and', left: { kind: 'bool', value: true }, right: { kind: 'or', left: { kind: 'str', value: 'a' }, right: x } },
            },
          },
        },
        else: x,
      },
    },
  }
  const counts = coverage({ version: 3, source: 'generated', types: [], functions: [{ name: 'f', params: [], result: INT, body }] })
  expect(counts).toEqual({
    ...Object.fromEntries(COVERAGE_KEYS.map((key) => [key, 0])),
    match: 1,
    divide: 1,
    matchResult: 1,
    ok: 1,
    bin: 1,
    'bin:div': 1,
    cast: 1,
    ifNull: 1,
    err: 1,
    coalesce: 1,
    null: 1,
    not: 1,
    and: 1,
    bool: 1,
    or: 1,
    str: 1,
    var: 7,
  })
})
