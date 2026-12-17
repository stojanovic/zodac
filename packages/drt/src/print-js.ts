import type { AstExpr, AstFunction, AstModule } from '@zodac/frontend'

const BIN = { add: '+', sub: '-', mul: '*', div: '/', mod: '%' } as const
const DIVIDE = { div: '/', mod: '%' } as const
const CMP = { lt: '<', le: '<=', gt: '>', ge: '>=', eq: '===', ne: '!==' } as const

// Each union's tag field name, by union name: `match` reads it.
type Unions = ReadonlyMap<string, string>

export function printModule(module: AstModule): string {
  const unions = new Map(module.types.flatMap((decl): [string, string][] => (decl.kind === 'union' ? [[decl.name, decl.tag]] : [])))
  return `${module.functions.map((fn) => printFunction(fn, unions)).join('\n')}\n`
}

function printFunction(fn: AstFunction, unions: Unions): string {
  return `export function ${name(fn.name)}(${fn.params.map((param) => name(param.name)).join(', ')}) { return ${printer(unions)(fn.body)}; }`
}

// The globals the printed standard-library forms call: a function, parameter or binder of that name would shadow it.
const RESERVED = new Set(['Array', 'BigInt', 'Number', 'Object', 'undefined'])

// The standard library's `equals`, as one expression: generated programs are written without imports.
const EQUALS =
  '(function equals(a, b) { if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => equals(x, b[i])); ' +
  "if (typeof a === 'object' && a !== null) { if (typeof b !== 'object' || b === null || Array.isArray(b)) return false; " +
  'const ka = Object.keys(a); return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && equals(a[k], b[k])); } ' +
  'return a === b; })'

// Names are spliced into source text, so only the AST schema's name shape is printed.
function name(text: string): string {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(text) || RESERVED.has(text)) throw new Error(`not an identifier: ${JSON.stringify(text)}`)
  return text
}

function literal(value: string): string {
  if (!/^-?(0|[1-9][0-9]*)$/.test(value) || value === '-0') throw new Error(`not a canonical int literal: ${JSON.stringify(value)}`)
  return value.startsWith('-') ? `(${value}n)` : `${value}n`
}

function truthValue(value: unknown): string {
  if (typeof value !== 'boolean') throw new Error(`not a boolean: ${JSON.stringify(value)}`)
  return String(value)
}

function tag(value: unknown): string {
  return typeof value === 'string' ? `'${name(value)}'` : truthValue(value)
}

function operator(table: Readonly<Record<string, string>>, op: string): string {
  const symbol = Object.hasOwn(table, op) ? table[op] : undefined
  if (symbol === undefined) throw new Error(`unknown operator ${JSON.stringify(op)}`)
  return symbol
}

function tagField(unions: Unions, union: string): string {
  const field = unions.get(union)
  if (field === undefined) throw new Error(`no union named ${union}`)
  return name(field)
}

// Each form prints as plain JavaScript with the meaning of its erased `eval` expression in docs/ast-schema.md.
function printer(unions: Unions): (expr: AstExpr) => string {
  const print = (expr: AstExpr): string => {
    switch (expr.kind) {
      case 'int':
        return literal(expr.value)
      case 'bool':
        return truthValue(expr.value)
      case 'str': {
        const value: unknown = expr.value
        if (typeof value !== 'string') throw new Error(`not a string tag: ${JSON.stringify(value)}`)
        return `'${name(value)}'`
      }
      case 'null':
        return 'null'
      case 'var':
        return name(expr.name)
      case 'bin':
        return `(${print(expr.left)} ${operator(BIN, expr.op)} ${print(expr.right)})`
      case 'cmp':
        return `(${print(expr.left)} ${operator(CMP, expr.op)} ${print(expr.right)})`
      case 'and':
        return `(${print(expr.left)} && ${print(expr.right)})`
      case 'or':
        return `(${print(expr.left)} || ${print(expr.right)})`
      case 'not':
        return `(!${print(expr.operand)})`
      case 'if':
        return `(${print(expr.cond)} ? ${print(expr.then)} : ${print(expr.else)})`
      case 'let':
        return `((${name(expr.name)}) => ${print(expr.body)})(${print(expr.value)})`
      case 'record':
        return `({ ${expr.fields.map((entry) => `${name(entry.name)}: ${print(entry.value)}`).join(', ')} })`
      case 'field':
        return `(${print(expr.record)}).${name(expr.name)}`
      case 'call':
        return `${name(expr.fn)}(${expr.args.map(print).join(', ')})`
      case 'fold':
        return `(${print(expr.array)}).reduce((${name(expr.acc)}, ${name(expr.item)}) => ${print(expr.body)}, ${print(expr.init)})`
      case 'match': {
        const subject = `${name(expr.on)}.${tagField(unions, expr.union)}`
        // Without a default, the last arm is the untested fallback, as in the erasure.
        const tested = expr.default === null ? expr.arms.slice(0, -1) : expr.arms
        const fallback = expr.default ?? expr.arms.at(-1)?.body
        if (fallback === undefined) throw new Error(`a match on ${expr.on} has no arm and no default`)
        return tested.reduceRight((rest, arm) => `(${subject} === ${tag(arm.tag)} ? ${print(arm.body)} : ${rest})`, print(fallback))
      }
      case 'ifNull':
        return `(${print(expr.value)} === null ? ${print(expr.then)} : ${print(expr.else)})`
      case 'coalesce':
        return `(${print(expr.value)} ?? ${print(expr.fallback)})`
      case 'cast':
        name(expr.brand)
        return print(expr.value)
      case 'ok':
        return `({ ok: true, value: ${print(expr.value)} })`
      case 'err':
        return `({ ok: false, error: ${print(expr.error)} })`
      case 'divide': {
        const [left, symbol, right] = [print(expr.left), operator(DIVIDE, expr.op), print(expr.right)]
        return `(${right} === 0n ? { ok: false, error: { kind: 'divisionByZero' } } : { ok: true, value: (${left} ${symbol} ${right}) })`
      }
      case 'matchResult':
        return `(${name(expr.on)}.ok ? ${print(expr.ok)} : ${print(expr.err)})`
      case 'map':
        return `(${print(expr.array)}).map((${name(expr.item)}) => ${print(expr.body)})`
      case 'filter':
        return `(${print(expr.array)}).filter((${name(expr.item)}) => ${print(expr.body)})`
      case 'concat':
        return `(${print(expr.left)}).concat(${print(expr.right)})`
      case 'length':
        return `BigInt((${print(expr.array)}).length)`
      // The standard-library forms take their operands as arguments of an inline arrow, so each operand runs once,
      // in order, in the caller's scope, and the arrow's own names never capture a name of the program.
      case 'elementAt':
        return `((xs, i) => (i < 0n || i >= BigInt(xs.length) ? null : xs[Number(i)]))(${print(expr.array)}, ${print(expr.index)})`
      case 'slice':
        return `((xs, s, e) => { const clamp = (i) => (i < 0n ? 0 : i > BigInt(xs.length) ? xs.length : Number(i)); return xs.slice(clamp(s), clamp(e)); })(${print(expr.array)}, ${print(expr.start)}, ${print(expr.end)})`
      case 'range':
        return `((s, e) => Array.from({ length: s < e ? Number(e - s) : 0 }, (_, i) => s + BigInt(i)))(${print(expr.start)}, ${print(expr.end)})`
      case 'sortBy': {
        const item = name(expr.item)
        return `(${print(expr.array)}).map((${item}) => ({ k: ${print(expr.key)}, x: ${item} })).sort((p, q) => (p.k < q.k ? -1 : p.k > q.k ? 1 : 0)).map((e) => e.x)`
      }
      case 'equals':
        return `${EQUALS}(${print(expr.left)}, ${print(expr.right)})`
      case 'emptyMap':
        return '[]'
      case 'get':
        return `((m, k) => ((e) => (e === undefined ? null : e.value))(m.find((x) => x.key === k)))(${print(expr.map)}, ${print(expr.key)})`
      case 'set':
        return `((m, k, v) => ((i) => (i === -1 ? [...m, { key: k, value: v }] : [...m.slice(0, i), { key: k, value: v }, ...m.slice(m[i].key === k ? i + 1 : i)]))(m.findIndex((x) => k <= x.key)))(${print(expr.map)}, ${print(expr.key)}, ${print(expr.value)})`
      case 'remove':
        return `((m, k) => m.filter((x) => x.key !== k))(${print(expr.map)}, ${print(expr.key)})`
      case 'size':
        return `BigInt((${print(expr.map)}).length)`
      case 'entries':
        return print(expr.map)
      default:
        throw new Error(`unknown expression kind ${JSON.stringify((expr as { kind: unknown }).kind)}`)
    }
  }
  return print
}
