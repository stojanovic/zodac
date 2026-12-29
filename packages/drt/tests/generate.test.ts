import type { AstExpr, AstField, AstFunction, AstModule, AstType, AstTypeDecl } from '@zodacjs/frontend'
import { expect, test } from 'vitest'
import { TEXT_IDS } from '../src/arbitrary.ts'
import { BODY_SIZE, coverage, sampleProgramModule } from '../src/generate.ts'
import { poolServes } from '../src/pool.ts'

const INT: AstType = { kind: 'int' }
const BOOL: AstType = { kind: 'bool' }
const TEXT: AstType = { kind: 'text' }
const NON_ZERO: AstType = { kind: 'library', name: 'NonZero' }
const DIVISION_BY_ZERO: AstType = { kind: 'library', name: 'DivisionByZero' }
const OUTCOME: AstType = { kind: 'result', value: INT, error: DIVISION_BY_ZERO }
const nullable = (inner: AstType): AstType => ({ kind: 'nullable', inner })
const array = (element: AstType): AstType => ({ kind: 'array', element })
const orderedMap = (value: AstType): AstType => ({ kind: 'orderedMap', value })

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
  'map',
  'filter',
  'concat',
  'length',
  'elementAt',
  'slice',
  'range',
  'sortBy',
  'equals',
  'emptyMap',
  'get',
  'set',
  'remove',
  'size',
  'entries',
  'closure',
  'apply',
  'array',
  'update',
  'uncons',
  'every',
  'some',
  'bin:add',
  'bin:sub',
  'bin:mul',
  'bin:min',
  'bin:max',
  'bin:div',
  'bin:mod',
  'cmp:lt',
  'cmp:le',
  'cmp:gt',
  'cmp:ge',
  'cmp:eq',
  'cmp:ne',
  'cmp:text',
  'cmp:choice',
  'match:choice',
  'field:nested',
  'fold:computed',
  'fold:field',
  'concat:literal',
]

type Scope = {
  readonly types: ReadonlyMap<string, AstTypeDecl>
  readonly earlier: ReadonlyMap<string, AstFunction>
  readonly vars: ReadonlyMap<string, AstType>
  // Inside a `match` arm or a `matchResult` branch: the fields a read on that variable may name.
  readonly narrowed: ReadonlyMap<string, readonly AstField[]>
  readonly accumulators: AstType[]
  // The program's value types, to type a `map` whose body's type cannot be inferred.
  readonly allowed: readonly AstType[]
  // Under a value bound to a name or iterated over, where nothing may grow an array or a map.
  readonly small: boolean
}

type Fold = Extract<AstExpr, { kind: 'fold' }>

const signatureOf = (fn: AstFunction): AstType => ({ kind: 'function', params: fn.params.map((param) => param.type), result: fn.result })
const firstOrder = (fn: AstFunction): boolean => !fn.params.some((param) => param.type.kind === 'function')

function bind(scope: Scope, name: string, type: AstType): Scope {
  expect(scope.vars.has(name), `${name} is bound twice`).toBe(false)
  return { ...scope, vars: new Map([...scope.vars, [name, type]]) }
}

function holds(scope: Scope, type: AstType): boolean {
  switch (type.kind) {
    case 'array':
    case 'orderedMap':
    case 'entry':
    case 'uncons':
      return true
    case 'nullable':
      return holds(scope, type.inner)
    case 'result':
      return holds(scope, type.value) || holds(scope, type.error)
    case 'record':
    case 'union': {
      const decl = scope.types.get(type.name)
      const fields = decl?.kind === 'record' ? decl.fields : decl?.kind === 'union' ? decl.variants.flatMap((variant) => variant.fields) : []
      return fields.some((entry) => holds(scope, entry.type))
    }
    default:
      return false
  }
}

const smallFor = (scope: Scope, type: AstType): Scope => (holds(scope, type) ? { ...scope, small: true } : scope)

function attempt<T>(run: () => T): T | undefined {
  try {
    return run()
  } catch {
    return undefined
  }
}

// Types an array a form iterates over or measures. A `map` does not write its element type, so when inference fails
// each array of a program type is tried, with accumulators set aside, until one fits the array and its use.
function withArray(expr: AstExpr, scope: Scope, use: (element: AstType, at: Scope) => void): void {
  const run = (type: AstType, at: Scope) => {
    if (type.kind !== 'array') throw new Error(`${expr.kind} is not an array`)
    check(expr, type, at)
    use(type.element, at)
  }
  const inferred = attempt(() => infer(expr, { ...scope, accumulators: [] }))
  const entries = scope.allowed.flatMap((type): AstType[] => (type.kind === 'orderedMap' ? [{ kind: 'entry', value: type.value }] : []))
  const elements = [...scope.allowed, ...scope.allowed.map(array), ...entries]
  const candidates = [...(inferred === undefined ? [] : [inferred]), ...elements.map(array)]
  const found = candidates.find((type) => passes(() => run(type, { ...scope, accumulators: [] })))
  if (found === undefined) throw new Error(`no array type fits ${JSON.stringify(expr)}`)
  run(found, scope)
}

function checkFold(expr: Fold, expected: AstType, scope: Scope): void {
  const fold = (acc: AstType, at: Scope) => () =>
    withArray(expr.array, { ...at, small: true }, (element, source) => {
      const inside = smallFor({ ...at, accumulators: source.accumulators }, acc)
      check(expr.init, acc, inside)
      if (acc.kind !== 'array' && acc.kind !== 'orderedMap') return check(expr.body, acc, bind(bind(inside, expr.acc, acc), expr.item, element))
      // A map starts empty and gains at most one key an item; an array may gain more, so only outside a bound value.
      if (acc.kind === 'orderedMap') expect(expr.init).toEqual({ kind: 'emptyMap', value: acc.value })
      else expect(at.small, 'a fold that builds an array under a bound value').toBe(false)
      return checkGrowth(expr, acc, bind(inside, expr.item, element))
    })
  // A fold whose accumulator is `T` also makes a `T | null`.
  const acc = expected.kind === 'nullable' && !passes(fold(expected, { ...scope, accumulators: [] })) ? expected.inner : expected
  fold(acc, scope)()
  scope.accumulators.push(acc)
}

// The accumulator of a fold that builds an array or a map is out of scope except as the first operand of one step.
function checkGrowth(expr: Fold, acc: AstType, scope: Scope): void {
  const { body } = expr
  const own = (operand: AstExpr) => operand.kind === 'var' && operand.name === expr.acc
  if (acc.kind === 'array' && body.kind === 'concat' && own(body.left)) return check(body.right, acc, scope)
  if (acc.kind === 'orderedMap' && body.kind === 'set' && own(body.map)) {
    check(body.key, INT, scope)
    return check(body.value, acc.value, scope)
  }
  if (acc.kind === 'orderedMap' && body.kind === 'remove' && own(body.map)) return check(body.key, INT, scope)
  if (acc.kind === 'orderedMap') throw new Error(`a fold that builds a map with a ${body.kind} body`)
  check(body, acc, scope)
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

// What the arms of a match on `name` tell apart, each with the fields a read inside its arm may name.
function casesOf(scope: Scope, name: string): readonly { readonly tag: string | boolean; readonly fields: readonly AstField[] }[] {
  const decl = scope.types.get(name)
  if (decl?.kind === 'choice') return decl.values.map((tag) => ({ tag, fields: [] }))
  if (decl?.kind !== 'union') throw new Error(`${name} is neither a union nor a choice`)
  return decl.variants.map(({ fields }) => ({ tag: tagOf(decl, fields), fields: fields.filter((entry) => entry.name !== decl.tag) }))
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
      check(expr.value, expr.type, smallFor(scope, expr.type))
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
      const cases = casesOf(scope, expr.union)
      expect(scope.vars.get(expr.on)).toEqual({ kind: scope.types.get(expr.union)?.kind, name: expr.union })
      const tags = expr.arms.map((arm) => arm.tag)
      expect(new Set(tags).size).toBe(tags.length)
      expect(cases.map((entry) => entry.tag)).toEqual(expect.arrayContaining(tags))
      expect(tags.length).toBeGreaterThanOrEqual(1)
      if (expr.default === null) expect(tags.length).toBe(cases.length)
      else expect(tags.length).toBeLessThan(cases.length)
      const arms = expr.arms.map((arm) => ({
        expr: arm.body,
        scope: narrow(scope, expr.on, cases.find((entry) => entry.tag === arm.tag)?.fields ?? []),
      }))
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
          : ((type) => {
              if (type.kind === 'entry')
                return [
                  { name: 'key', type: INT },
                  { name: 'value', type: type.value },
                ]
              if (type.kind === 'uncons')
                return [
                  { name: 'head', type: type.element },
                  { name: 'tail', type: array(type.element) },
                ]
              return type.kind === 'record' ? (scope.types.get(type.name) as Extract<AstTypeDecl, { kind: 'record' }> | undefined)?.fields : undefined
            })(infer(expr.record, scope))
      const field = fields?.find((candidate) => candidate.name === expr.name)
      if (field === undefined) throw new Error(`no field ${expr.name} on ${JSON.stringify(expr.record)}`)
      return field.type
    }
    case 'call': {
      const callee = scope.earlier.get(expr.fn)
      if (callee === undefined) throw new Error(`${expr.fn} is not an earlier function of the same program`)
      expect(expr.args).toHaveLength(callee.params.length)
      expr.args.forEach((arg, index) => {
        const type = callee.params[index]?.type ?? INT
        check(arg, type, smallFor(scope, type))
      })
      return callee.result
    }
    case 'apply': {
      if (expr.fn.kind !== 'var') throw new Error('apply of a non-variable')
      const type = infer(expr.fn, scope)
      if (type.kind !== 'function') throw new Error(`apply of ${expr.fn.name}, which is not a function`)
      expect(expr.args).toHaveLength(type.params.length)
      expr.args.forEach((arg, index) => {
        const param = type.params[index] ?? INT
        check(arg, param, smallFor(scope, param))
      })
      return type.result
    }
    case 'array': {
      const [first] = expr.items
      if (first === undefined) throw new Error('cannot infer the type of []')
      const type = array(infer(first, scope))
      check(expr, type, scope)
      return type
    }
    case 'fold': {
      const acc = infer(expr.init, scope)
      check(expr, acc, scope)
      return acc
    }
    case 'map': {
      const source = infer(expr.array, scope)
      if (source.kind !== 'array') throw new Error('map over a non-array')
      const type = array(infer(expr.body, bind(scope, expr.item, source.element)))
      check(expr, type, scope)
      return type
    }
    case 'filter':
    case 'slice':
    case 'sortBy':
    case 'concat': {
      const type = infer(expr.kind === 'concat' ? expr.left : expr.array, scope)
      check(expr, type, scope)
      return type
    }
    case 'range':
      check(expr, array(INT), scope)
      return array(INT)
    case 'emptyMap':
      return orderedMap(expr.value)
    case 'set':
    case 'remove': {
      const type = infer(expr.map, scope)
      check(expr, type, scope)
      return type
    }
    case 'entries': {
      const map = infer(expr.map, scope)
      if (map.kind !== 'orderedMap') throw new Error('entries of a non-map')
      return array({ kind: 'entry', value: map.value })
    }
    case 'length':
    case 'size':
      check(expr, INT, scope)
      return INT
    case 'equals':
    case 'every':
    case 'some':
      check(expr, BOOL, scope)
      return BOOL
    case 'update':
      check(expr, { kind: 'record', name: expr.type }, scope)
      return { kind: 'record', name: expr.type }
    case 'record': {
      const decl = scope.types.get(expr.type)
      check(expr, { kind: decl?.kind === 'union' ? 'union' : 'record', name: expr.type }, scope)
      return { kind: decl?.kind === 'union' ? 'union' : 'record', name: expr.type }
    }
    case 'int':
    case 'bin':
      check(expr, INT, scope)
      return INT
    case 'str': {
      const type: AstType = expr.type === undefined ? TEXT : { kind: 'choice', name: expr.type }
      check(expr, type, scope)
      return type
    }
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

function check(expr: AstExpr, expected: AstType, outer: Scope): void {
  // A value that holds no array or map carries none out, so what it is built from need not stay small.
  const scope = outer.small && !holds(outer, expected) ? { ...outer, small: false } : outer
  const forks = branches(expr, scope)
  if (forks !== undefined) return forks.forEach((fork) => check(fork.expr, expected, fork.scope))
  if (expr.kind === 'var' || expr.kind === 'field' || expr.kind === 'call' || expr.kind === 'apply') {
    const actual = infer(expr, scope)
    if (expected.kind === 'nullable' && JSON.stringify(actual) === JSON.stringify(expected.inner)) return
    return expect(actual).toEqual(expected)
  }
  if (expr.kind === 'fold') return checkFold(expr, expected, scope)
  if (expr.kind === 'null') return expect(expected.kind).toBe('nullable')
  // `elementAt` and `get` make a `T | null`, never a `T`.
  if (expr.kind === 'elementAt') {
    if (expected.kind !== 'nullable') throw new Error(`elementAt where a ${expected.kind} is expected`)
    check(expr.array, array(expected.inner), scope)
    return check(expr.index, INT, scope)
  }
  if (expr.kind === 'get') {
    if (expected.kind !== 'nullable') throw new Error(`get where a ${expected.kind} is expected`)
    check(expr.map, orderedMap(expected.inner), scope)
    return check(expr.key, INT, scope)
  }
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
    case 'str': {
      if (expected.kind === 'text') {
        expect(expr.type).toBeUndefined()
        return expect(TEXT_IDS).toContain(expr.value)
      }
      if (expected.kind !== 'choice') throw new Error(`a str where a ${expected.kind} is expected`)
      expect(expr.type).toBe(expected.name)
      return expect(casesOf(scope, expected.name).map((entry) => entry.tag)).toContain(expr.value)
    }
    case 'bin':
      expect(expected).toEqual(INT)
      check(expr.left, INT, scope)
      return check(expr.right, expr.op === 'div' || expr.op === 'mod' ? NON_ZERO : INT, scope)
    case 'cmp': {
      expect(expected).toEqual(BOOL)
      const choices = [...scope.types.values()].flatMap((decl): AstType[] => (decl.kind === 'choice' ? [{ kind: 'choice', name: decl.name }] : []))
      const operands = expr.op === 'eq' || expr.op === 'ne' ? [INT, BOOL, TEXT, ...choices] : [INT]
      for (const operand of operands) {
        // Kept when it fits: checking the left side again would double the work at every level of nesting.
        const accumulators: AstType[] = []
        if (!passes(() => check(expr.left, operand, { ...scope, accumulators }))) continue
        scope.accumulators.push(...accumulators)
        return check(expr.right, operand, scope)
      }
      throw new Error(`${expr.op} on ${JSON.stringify(expr.left)}, which has no type it compares`)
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
    case 'closure': {
      const callee = scope.earlier.get(expr.fn)
      if (callee === undefined) throw new Error(`${expr.fn} is not an earlier function of the same program`)
      expect(expr.captures).toEqual([])
      expect(firstOrder(callee), `${expr.fn}, passed by name, takes a function`).toBe(true)
      return expect(signatureOf(callee)).toEqual(expected)
    }
    case 'update': {
      expect(expected).toEqual({ kind: 'record', name: expr.type })
      expect(scope.vars.get(expr.record.name)).toEqual(expected)
      const decl = scope.types.get(expr.type)
      if (decl?.kind !== 'record') throw new Error(`update of ${expr.type}, which is not a record`)
      const names = expr.fields.map((entry) => entry.name)
      expect(names.length).toBeGreaterThanOrEqual(1)
      // Declared order, each field once.
      expect(names).toEqual(decl.fields.map((entry) => entry.name).filter((name) => names.includes(name)))
      return expr.fields.forEach((entry) => check(entry.value, decl.fields.find((candidate) => candidate.name === entry.name)?.type ?? INT, scope))
    }
    default:
      return checkCollection(expr, expected, scope)
  }
}

function checkCollection(expr: AstExpr, expected: AstType, scope: Scope): void {
  switch (expr.kind) {
    case 'map': {
      if (expected.kind !== 'array') throw new Error(`map where a ${expected.kind} is expected`)
      return withArray(expr.array, { ...scope, small: true }, (element, source) =>
        check(expr.body, expected.element, bind({ ...scope, accumulators: source.accumulators }, expr.item, element)),
      )
    }
    case 'filter':
    case 'sortBy': {
      if (expected.kind !== 'array') throw new Error(`${expr.kind} where a ${expected.kind} is expected`)
      check(expr.array, expected, { ...scope, small: true })
      const inside = bind(scope, expr.item, expected.element)
      return expr.kind === 'filter' ? check(expr.body, BOOL, inside) : check(expr.key, INT, inside)
    }
    case 'slice':
      expect(expected.kind).toBe('array')
      check(expr.array, expected, scope)
      check(expr.start, INT, scope)
      return check(expr.end, INT, scope)
    case 'concat':
      expect(expected.kind).toBe('array')
      expect(scope.small, 'concat under a bound value').toBe(false)
      check(expr.left, expected, scope)
      return check(expr.right, expected, scope)
    case 'range': {
      expect(expected).toEqual(array(INT))
      // Literal bounds in [-3, 3] and [-3, 5]: a range is at most 8 long.
      const bound = (value: AstExpr) => (value.kind === 'int' ? Number(value.value) : Number.NaN)
      expect(bound(expr.start)).toBeGreaterThanOrEqual(-3)
      expect(bound(expr.start)).toBeLessThanOrEqual(3)
      expect(bound(expr.end)).toBeGreaterThanOrEqual(-3)
      expect(bound(expr.end)).toBeLessThanOrEqual(5)
      check(expr.start, INT, scope)
      return check(expr.end, INT, scope)
    }
    case 'length':
      expect(expected).toEqual(INT)
      return withArray(expr.array, scope, () => undefined)
    case 'size':
      expect(expected).toEqual(INT)
      return expect(infer(expr.map, scope).kind).toBe('orderedMap')
    case 'equals':
      expect(expected).toEqual(BOOL)
      expect(['int', 'bool', 'record', 'array']).toContain(expr.type.kind)
      check(expr.left, expr.type, scope)
      return check(expr.right, expr.type, scope)
    case 'emptyMap':
      return expect(expected).toEqual(orderedMap(expr.value))
    case 'set':
      if (expected.kind !== 'orderedMap') throw new Error(`set where a ${expected.kind} is expected`)
      expect(scope.small, 'set under a bound value').toBe(false)
      check(expr.map, expected, scope)
      check(expr.key, INT, scope)
      return check(expr.value, expected.value, scope)
    case 'remove':
      if (expected.kind !== 'orderedMap') throw new Error(`remove where a ${expected.kind} is expected`)
      check(expr.map, expected, scope)
      return check(expr.key, INT, scope)
    case 'entries':
      if (expected.kind !== 'array' || expected.element.kind !== 'entry') throw new Error(`entries where a ${expected.kind} is expected`)
      return check(expr.map, orderedMap(expected.element.value), scope)
    case 'array':
      if (expected.kind !== 'array') throw new Error(`an array literal where a ${expected.kind} is expected`)
      expect(expr.items.length).toBeLessThanOrEqual(2)
      return expr.items.forEach((item) => check(item, expected.element, scope))
    case 'uncons':
      if (expected.kind !== 'uncons') throw new Error(`uncons where a ${expected.kind} is expected`)
      return check(expr.array, array(expected.element), { ...scope, small: true })
    case 'every':
    case 'some':
      expect(expected).toEqual(BOOL)
      return withArray(expr.array, { ...scope, small: true }, (element, source) =>
        check(expr.body, BOOL, bind({ ...scope, accumulators: source.accumulators }, expr.item, element)),
      )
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
    case 'emptyMap':
      return []
    case 'bin':
    case 'cmp':
    case 'and':
    case 'or':
    case 'divide':
    case 'concat':
    case 'equals':
      return [expr.left, expr.right]
    case 'map':
    case 'filter':
      return [expr.array, expr.body]
    case 'length':
      return [expr.array]
    case 'elementAt':
      return [expr.array, expr.index]
    case 'slice':
      return [expr.array, expr.start, expr.end]
    case 'range':
      return [expr.start, expr.end]
    case 'sortBy':
      return [expr.array, expr.key]
    case 'get':
    case 'remove':
      return [expr.map, expr.key]
    case 'set':
      return [expr.map, expr.key, expr.value]
    case 'size':
    case 'entries':
      return [expr.map]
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
    case 'closure':
      return []
    case 'apply':
      return [expr.fn, ...expr.args]
    case 'array':
      return expr.items
    case 'update':
      return [expr.record, ...expr.fields.map((field) => field.value)]
    case 'uncons':
      return [expr.array]
    case 'every':
    case 'some':
      return [expr.array, expr.body]
  }
}

const all = (expr: AstExpr): readonly AstExpr[] => [expr, ...children(expr).flatMap(all)]

function depth(expr: AstExpr): number {
  return 1 + Math.max(0, ...children(expr).map(depth))
}

const size = (expr: AstExpr): number => all(expr).length

function calls(expr: AstExpr): readonly string[] {
  return all(expr).flatMap((node) => (node.kind === 'call' ? [node.fn] : []))
}

function programOf(name: string): string {
  const match = /^(p\d+)(?:C|[Tf]\d+)$/.exec(name)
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
  const [first] = types
  expect(first).toEqual({ kind: 'choice', name: expect.stringMatching(/^p\d+C$/), values: ['v0', 'in-progress', 'open'] })
  const choice: AstType = { kind: 'choice', name: first?.name ?? '' }
  const records = types.slice(1, -1)
  expect(records.length).toBeGreaterThanOrEqual(1)
  expect(records.length).toBeLessThanOrEqual(3)
  const named: AstType[] = []
  for (const decl of records) {
    if (decl.kind !== 'record') throw new Error(`${decl.name} is a ${decl.kind} before the union`)
    // A field is a scalar, a record type declared earlier, an array of either or a nullable scalar, so no type reaches itself.
    const scalars = [INT, BOOL, TEXT, choice]
    const elements = [...scalars, ...named]
    const fieldTypes = [...elements, ...elements.map(array), ...scalars.map(nullable)]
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
      expect([INT, BOOL, TEXT, choice, ...named]).toContainEqual(field.type)
    })
  })
  const maps = [orderedMap(INT), orderedMap(named[0] ?? INT)]
  return [
    INT,
    BOOL,
    TEXT,
    choice,
    ...named,
    { kind: 'union', name: last.name },
    NON_ZERO,
    DIVISION_BY_ZERO,
    OUTCOME,
    nullable(INT),
    nullable(BOOL),
    nullable(NON_ZERO),
    ...maps,
  ]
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
    // At most one parameter, the last, takes a function: the signature of an earlier function that takes none.
    const [values, functions] = [fn.params.filter((param) => param.type.kind !== 'function'), fn.params.filter((param) => param.type.kind === 'function')]
    expect(functions.length).toBeLessThanOrEqual(1)
    if (functions.length === 1) expect(fn.params.at(-1)).toBe(functions[0])
    const signatures = [...earlier.values()].filter(firstOrder).map(signatureOf)
    expect(signatures).toEqual(expect.arrayContaining(functions.map((param) => param.type)))
    // Otherwise sampling a call of this function finds no pool value to pass and throws.
    for (const { type } of functions) if (type.kind === 'function') expect(poolServes(type, types), `${fn.name} takes ${JSON.stringify(type)}`).toBe(true)
    expect([...allowed, ...allowed.map(array)]).toEqual(expect.arrayContaining(values.map((param) => param.type)))
    // An array result only ever matches a parameter's type.
    expect([...allowed, ...values.map((param) => param.type)]).toContainEqual(fn.result)
    const empty: Scope = { types, earlier, vars: new Map(), narrowed: new Map(), accumulators, allowed, small: false }
    const scope = fn.params.reduce((outer, param) => bind(outer, param.name, param.type), empty)
    check(fn.body, fn.result, smallFor(scope, fn.result))
    expect(size(fn.body), `${fn.name} has more than ${BODY_SIZE} nodes`).toBeLessThanOrEqual(BODY_SIZE)
    earlier.set(fn.name, fn)
  }
  return accumulators
}

/** Made once, as most tests here read the same 200 programs. */
const SAMPLE = sampleProgramModule({ programs: 200, seed: 1 })
// Type-checking 200 programs passes vitest's 5-second default on a busy CI runner.
const CHECKS_ALL = { timeout: 120_000 }

test('the same seed gives the same module and another seed a different one', () => {
  const first = sampleProgramModule({ programs: 30, seed: 7 })
  expect(sampleProgramModule({ programs: 30, seed: 7 })).toEqual(first)
  expect(sampleProgramModule({ programs: 30, seed: 8 })).not.toEqual(first)
})

test('50 programs from seed 1 come out the same on a second run', () => {
  expect(sampleProgramModule({ programs: 50, seed: 1 })).toEqual(sampleProgramModule({ programs: 50, seed: 1 }))
})

test('a module is version 6 from a generated source and holds every program', () => {
  const module = sampleProgramModule({ programs: 25, seed: 3 })
  expect(module.version).toBe(6)
  expect(module.source).toBe('generated')
  expect([...programs(module).keys()].sort()).toEqual(Array.from({ length: 25 }, (_, index) => `p${index}`).sort())
})

test('zero programs give an empty module and a bad count is rejected', () => {
  expect(sampleProgramModule({ programs: 0, seed: 1 })).toEqual({ version: 6, source: 'generated', types: [], functions: [] })
  expect(() => sampleProgramModule({ programs: -1, seed: 1 })).toThrow(RangeError)
  expect(() => sampleProgramModule({ programs: 1.5, seed: 1 })).toThrow(RangeError)
})

test('type, function and binder names are unique', () => {
  const module = sampleProgramModule({ programs: 100, seed: 11 })
  const names = [...module.types.map((decl) => decl.name), ...module.functions.map((fn) => fn.name)]
  expect(new Set(names).size).toBe(names.length)
  for (const [key, program] of programs(module)) {
    program.types.forEach((decl, index) => expect(decl.name).toBe(index === 0 ? `${key}C` : `${key}T${index - 1}`))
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

test('every closure names an earlier function of the same program that takes no function, so no run recurses', () => {
  const module = sampleProgramModule({ programs: 200, seed: 5 })
  const position = new Map(module.functions.map((fn, index) => [fn.name, index]))
  const byName = new Map(module.functions.map((fn) => [fn.name, fn]))
  let closures = 0
  module.functions.forEach((fn, index) => {
    for (const expr of all(fn.body)) {
      if (expr.kind !== 'closure') continue
      closures += 1
      expect(programOf(expr.fn)).toBe(programOf(fn.name))
      expect(position.get(expr.fn)).toBeLessThan(index)
      expect(expr.captures).toEqual([])
      const callee = byName.get(expr.fn)
      if (callee === undefined) throw new Error(`no function ${expr.fn}`)
      expect(firstOrder(callee)).toBe(true)
    }
  })
  expect(closures).toBeGreaterThan(0)
})

test('every uncons is bound by a let whose body tests that name for null first', () => {
  const exprs = expressions(SAMPLE)
  const splits = exprs.filter((expr) => expr.kind === 'let' && expr.value.kind === 'uncons')
  expect(splits.length).toBe(exprs.filter((expr) => expr.kind === 'uncons').length)
  expect(splits.length).toBeGreaterThan(0)
  for (const expr of splits) {
    if (expr.kind !== 'let') throw new Error('not a let')
    expect(expr.type).toEqual({ kind: 'nullable', inner: { kind: 'uncons', element: expect.anything() } })
    expect(expr.body.kind === 'ifNull' && expr.body.value).toEqual({ kind: 'var', name: expr.name })
  }
})

test('200 programs pass a function by name to one that applies it, and use every literal, update, uncons and quantifier shape', CHECKS_ALL, () => {
  const module = SAMPLE
  const exprs = expressions(module)
  const has = (found: (expr: AstExpr) => boolean, what: string) => expect(exprs.some(found), what).toBe(true)
  const byName = new Map(module.functions.map((fn) => [fn.name, fn]))
  const applies = (name: string) => all(byName.get(name)?.body ?? { kind: 'null' }).some((expr) => expr.kind === 'apply')
  has((expr) => expr.kind === 'call' && expr.args.some((arg) => arg.kind === 'closure') && applies(expr.fn), 'a closure passed to a function that applies it')
  for (const count of [0, 1, 2]) has((expr) => expr.kind === 'array' && expr.items.length === count, `an array literal of ${count} items`)
  has((expr) => expr.kind === 'concat' && expr.right.kind === 'array' && expr.left.kind !== 'array', 'a spread then items')
  has((expr) => expr.kind === 'update' && expr.fields.length > 1, 'an update of more than one field')
  has((expr) => expr.kind === 'field' && expr.name === 'head', 'a head read')
  has((expr) => expr.kind === 'field' && expr.name === 'tail', 'a tail read')
  for (const program of programs(module).values()) checkProgram(program)
})

test('every program has the declared shape and is well-typed, and every body has at most BODY_SIZE nodes', CHECKS_ALL, () => {
  const module = sampleProgramModule({ programs: 200, seed: 13 })
  for (const program of programs(module).values()) checkProgram(program)
  expect(coverage(module).err).toBeGreaterThan(0)
})

test('the size budget, not a depth limit, bounds a body: bodies fill most of it and some nest deeper than 4', () => {
  const bodies = sampleProgramModule({ programs: 200, seed: 13 }).functions.map((fn) => fn.body)
  expect(BODY_SIZE).toBe(24)
  expect(Math.max(...bodies.map(size))).toBeGreaterThanOrEqual(BODY_SIZE - 4)
  expect(Math.max(...bodies.map(depth))).toBeGreaterThan(4)
})

test('200 programs cover every expression kind and operator', () => {
  const counts = coverage(SAMPLE)
  expect(Object.keys(counts).sort()).toEqual([...COVERAGE_KEYS].sort())
  for (const key of COVERAGE_KEYS) expect(counts[key], key).toBeGreaterThan(0)
})

test('200 programs have negative literals, lets of both types and folds over a parameter with both accumulator kinds', CHECKS_ALL, () => {
  const module = SAMPLE
  const exprs = expressions(module)
  expect(exprs.some((expr) => expr.kind === 'int' && expr.value.startsWith('-'))).toBe(true)
  expect(exprs.some((expr) => expr.kind === 'let' && expr.type.kind === 'record')).toBe(true)
  expect(exprs.some((expr) => expr.kind === 'let' && expr.type.kind === 'int')).toBe(true)
  const accumulators = [...programs(module).values()].flatMap((program) => checkProgram(program).map((type) => type.kind))
  expect(accumulators).toContain('int')
  expect(accumulators).toContain('record')
})

test('200 programs have a record type with an array field and a fold over an array read from a record', CHECKS_ALL, () => {
  const module = SAMPLE
  expect(module.types.some((decl) => decl.kind === 'record' && decl.fields.some((field) => field.type.kind === 'array'))).toBe(true)
  expect(expressions(module).some((expr) => expr.kind === 'fold' && expr.array.kind === 'field')).toBe(true)
  for (const program of programs(module).values()) checkProgram(program)
})

test('200 programs use booleans as values, every union, nullable, result and division form in each of its shapes, and nullable and result parameters', () => {
  const module = SAMPLE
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
  const unionLiterals = new Set(
    exprs.flatMap((expr) =>
      expr.kind === 'record' && expr.fields[0]?.name === 'tag' && expr.fields[0].value.kind === 'str' ? [expr.fields[0].value.value] : [],
    ),
  )
  expect([...unionLiterals].sort()).toEqual(['v0', 'v1', 'v2'])
})

test('200 programs have folds that build an array and a map by one step, map parameters, reads of an entry and ranges both empty and not', CHECKS_ALL, () => {
  const module = SAMPLE
  const exprs = expressions(module)
  const has = (found: (expr: AstExpr) => boolean, what: string) => expect(exprs.some(found), what).toBe(true)
  const own = (expr: Fold, operand: AstExpr) => operand.kind === 'var' && operand.name === expr.acc
  has((expr) => expr.kind === 'fold' && expr.body.kind === 'concat' && own(expr, expr.body.left), 'a fold that concatenates onto its accumulator')
  has((expr) => expr.kind === 'fold' && expr.body.kind === 'set' && own(expr, expr.body.map), 'a fold that sets a key in its accumulator')
  has((expr) => expr.kind === 'fold' && expr.body.kind === 'remove' && own(expr, expr.body.map), 'a fold that removes a key from its accumulator')
  has((expr) => expr.kind === 'field' && expr.name === 'key', 'an entry key read')
  has((expr) => expr.kind === 'field' && expr.name === 'value' && expr.record.kind === 'var', 'an entry value read')
  const bound = (expr: AstExpr) => (expr.kind === 'int' ? Number(expr.value) : Number.NaN)
  has((expr) => expr.kind === 'range' && bound(expr.start) >= bound(expr.end), 'an empty range')
  has((expr) => expr.kind === 'range' && bound(expr.start) < 0 && bound(expr.end) > 0, 'a range across zero')
  has((expr) => expr.kind === 'equals' && expr.type.kind === 'record', 'equals on records')
  has((expr) => expr.kind === 'equals' && expr.type.kind === 'array', 'equals on arrays')
  has((expr) => expr.kind === 'equals' && expr.type.kind === 'bool', 'equals on booleans')
  expect(module.functions.some((fn) => fn.params.some((param) => param.type.kind === 'orderedMap'))).toBe(true)
  const accumulators = [...programs(module).values()].flatMap((program) => checkProgram(program).map((type) => type.kind))
  expect(accumulators).toContain('array')
  expect(accumulators).toContain('orderedMap')
})

test('200 programs compare and match text: eq and ne on ids and on fixed values, every value as an arm, with and without a default', () => {
  const module = SAMPLE
  const exprs = expressions(module)
  const comparisons = exprs.flatMap((expr) => (expr.kind === 'cmp' ? [expr] : []))
  const isText = (expr: AstExpr) => expr.kind === 'str' && expr.type === undefined
  const isFixed = (expr: AstExpr) => expr.kind === 'str' && expr.type !== undefined
  for (const op of ['eq', 'ne'] as const) {
    const operands = comparisons.filter((expr) => expr.op === op).flatMap((expr) => [expr.left, expr.right])
    expect(operands.some(isText), `${op} on ids`).toBe(true)
    expect(operands.some(isFixed), `${op} on fixed values`).toBe(true)
  }
  const onChoice = exprs.flatMap((expr) => (expr.kind === 'match' && expr.union.endsWith('C') ? [expr] : []))
  expect(onChoice.some((expr) => expr.default === null)).toBe(true)
  expect(onChoice.some((expr) => expr.default !== null)).toBe(true)
  expect([...new Set(onChoice.flatMap((expr) => expr.arms.map((arm) => arm.tag)))].sort()).toEqual(['in-progress', 'open', 'v0'])
  const recordFields = module.types.flatMap((decl) => (decl.kind === 'record' ? decl.fields.map((entry) => entry.type.kind) : []))
  const variantFields = module.types.flatMap((decl) =>
    decl.kind === 'union' ? decl.variants.flatMap((variant) => variant.fields.map((entry) => entry.type.kind)) : [],
  )
  for (const kinds of [recordFields, variantFields]) expect(kinds).toEqual(expect.arrayContaining(['text', 'choice']))
})

test('the check on generated programs refuses a comparison of two different types', () => {
  const values = ['id0', 'open']
  const scope: Scope = {
    types: new Map([
      ['C', { kind: 'choice', name: 'C', values }],
      ['D', { kind: 'choice', name: 'D', values }],
    ]),
    earlier: new Map(),
    vars: new Map([
      ['id', TEXT],
      ['c', { kind: 'choice', name: 'C' }],
      ['d', { kind: 'choice', name: 'D' }],
      ['n', INT],
      ['b', BOOL],
      ['maybe', nullable(TEXT)],
    ]),
    narrowed: new Map(),
    accumulators: [],
    allowed: [],
    small: false,
  }
  const read = (name: string): AstExpr => ({ kind: 'var', name })
  const accepts = (op: 'eq' | 'lt', left: AstExpr, right: AstExpr) => passes(() => check({ kind: 'cmp', op, left, right }, BOOL, scope))
  const id: AstExpr = { kind: 'str', value: 'id0' }
  const fixed: AstExpr = { kind: 'str', value: 'id0', type: 'C' }
  expect(accepts('eq', read('id'), id)).toBe(true)
  expect(accepts('eq', read('c'), fixed)).toBe(true)
  const names = [...scope.vars.keys()]
  for (const left of names) for (const right of names) if (left !== right) expect(accepts('eq', read(left), read(right)), `${left} === ${right}`).toBe(false)
  expect(accepts('eq', read('id'), fixed)).toBe(false)
  expect(accepts('eq', read('c'), id)).toBe(false)
  expect(accepts('eq', read('d'), fixed)).toBe(false)
  expect(accepts('eq', read('c'), { kind: 'str', value: 'closed', type: 'C' })).toBe(false)
  expect(accepts('lt', read('id'), id)).toBe(false)
  expect(accepts('lt', read('c'), fixed)).toBe(false)
})

test('every cast is the nonZero shape: a non-zero test, the cast of the same value, and null', () => {
  const module = SAMPLE
  const exprs = expressions(module)
  const shapes = exprs.filter((expr) => expr.kind === 'if' && expr.then.kind === 'cast')
  expect(shapes.length).toBe(exprs.filter((expr) => expr.kind === 'cast').length)
  for (const expr of shapes) {
    if (expr.kind !== 'if' || expr.then.kind !== 'cast') throw new Error('not a cast shape')
    expect(expr.cond).toEqual({ kind: 'cmp', op: 'ne', left: expr.then.value, right: { kind: 'int', value: '0' } })
    expect(expr.else).toEqual({ kind: 'null' })
  }
})

// One test per seed, so the time limit covers 200 programs and not all 2000.
test.for(Array.from({ length: 10 }, (_, k) => 100 + k))(
  'generation never runs out of choices, stays well-typed and builds a division error from seed %i',
  CHECKS_ALL,
  (seed) => {
    const module = sampleProgramModule({ programs: 200, seed })
    for (const program of programs(module).values()) checkProgram(program)
    expect(coverage(module).err).toBeGreaterThan(0)
  },
)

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
    version: 6,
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
    version: 6,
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

test('coverage tells ids from fixed text by a literal or a parameter, and counts no comparison whose operands tell nothing', () => {
  const read = (name: string): AstExpr => ({ kind: 'var', name })
  const eq = (left: AstExpr, right: AstExpr): AstExpr => ({ kind: 'cmp', op: 'eq', left, right })
  const field: AstExpr = { kind: 'field', record: read('r'), name: 'f0' }
  const match = (on: string, union: string): AstExpr => ({ kind: 'match', on, union, arms: [{ tag: 'v0', body: read('n') }], default: read('n') })
  const count = (body: AstExpr) => {
    const counts = coverage({
      version: 6,
      source: 'generated',
      types: [
        { kind: 'choice', name: 'C', values: ['v0', 'open'] },
        { kind: 'union', name: 'U', tag: 'tag', variants: [{ fields: [{ name: 'tag', type: { kind: 'literal', value: 'v0' } }] }] },
      ],
      functions: [
        // Another function's parameter of the same name says nothing about this one's.
        { name: 'f', params: [{ name: 'n', type: TEXT }], result: INT, body: { kind: 'int', value: '0' } },
        {
          name: 'g',
          params: [
            { name: 'id', type: TEXT },
            { name: 'c', type: { kind: 'choice', name: 'C' } },
            { name: 'n', type: INT },
          ],
          result: BOOL,
          body,
        },
      ],
    })
    return [counts['cmp:text'], counts['cmp:choice'], counts['match:choice']]
  }
  expect(count(eq(read('id'), field))).toEqual([1, 0, 0])
  expect(count(eq(field, { kind: 'str', value: 'id0' }))).toEqual([1, 0, 0])
  expect(count(eq(field, read('c')))).toEqual([0, 1, 0])
  expect(count(eq({ kind: 'str', value: 'open', type: 'C' }, field))).toEqual([0, 1, 0])
  expect(count(eq({ kind: 'str', value: 'open' }, read('c')))).toEqual([0, 1, 0])
  expect(count(eq(read('n'), { kind: 'int', value: '0' }))).toEqual([0, 0, 0])
  expect(count(eq(field, read('local')))).toEqual([0, 0, 0])
  expect(count(match('c', 'C'))).toEqual([0, 0, 1])
  expect(count(match('u', 'U'))).toEqual([0, 0, 0])
})

test('coverage reaches every child of the collection and map forms', () => {
  const x: AstExpr = { kind: 'var', name: 'x' }
  const m: AstExpr = { kind: 'emptyMap', value: INT }
  const body: AstExpr = {
    kind: 'length',
    array: {
      kind: 'concat',
      left: { kind: 'map', array: x, item: 'i', body: { kind: 'elementAt', array: x, index: x } },
      right: {
        kind: 'filter',
        array: { kind: 'slice', array: x, start: x, end: x },
        item: 'i',
        body: {
          kind: 'equals',
          type: INT,
          left: { kind: 'size', map: { kind: 'set', map: m, key: x, value: x } },
          right: { kind: 'get', map: { kind: 'remove', map: m, key: x }, key: x },
        },
      },
    },
  }
  const sorted: AstExpr = { kind: 'sortBy', array: { kind: 'range', start: x, end: x }, item: 'i', key: { kind: 'entries', map: m } }
  const counts = coverage({
    version: 6,
    source: 'generated',
    types: [],
    functions: [
      { name: 'f', params: [], result: INT, body },
      { name: 'g', params: [], result: INT, body: sorted },
    ],
  })
  expect(counts).toEqual({
    ...Object.fromEntries(COVERAGE_KEYS.map((key) => [key, 0])),
    length: 1,
    concat: 1,
    map: 1,
    elementAt: 1,
    filter: 1,
    slice: 1,
    equals: 1,
    size: 1,
    set: 1,
    get: 1,
    remove: 1,
    emptyMap: 3,
    sortBy: 1,
    range: 1,
    entries: 1,
    var: 12,
  })
})

test('coverage reaches every child of the function-value, literal, update, uncons and quantifier forms, and counts a spread', () => {
  const x: AstExpr = { kind: 'var', name: 'x' }
  const body: AstExpr = {
    kind: 'every',
    array: { kind: 'concat', left: x, right: { kind: 'array', items: [{ kind: 'uncons', array: x }] } },
    item: 'i',
    body: {
      kind: 'some',
      array: { kind: 'array', items: [] },
      item: 'j',
      body: {
        kind: 'apply',
        fn: { kind: 'closure', fn: 'g', captures: [] },
        args: [
          { kind: 'update', record: { kind: 'var', name: 'r' }, type: 'T', fields: [{ name: 'f0', value: { kind: 'bin', op: 'min', left: x, right: x } }] },
        ],
      },
    },
  }
  const counts = coverage({ version: 6, source: 'generated', types: [], functions: [{ name: 'f', params: [], result: BOOL, body }] })
  expect(counts).toEqual({
    ...Object.fromEntries(COVERAGE_KEYS.map((key) => [key, 0])),
    every: 1,
    concat: 1,
    'concat:literal': 1,
    array: 2,
    uncons: 1,
    some: 1,
    apply: 1,
    closure: 1,
    update: 1,
    bin: 1,
    'bin:min': 1,
    var: 5,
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
  const counts = coverage({ version: 6, source: 'generated', types: [], functions: [{ name: 'f', params: [], result: INT, body }] })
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
