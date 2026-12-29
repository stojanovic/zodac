import type { AstExpr, AstFunction, AstModule } from '@zodacjs/frontend'

const BIN = { add: '+', sub: '-', mul: '*', div: '/', mod: '%' } as const
const DIVIDE = { div: '/', mod: '%' } as const
const CMP = { lt: '<', le: '<=', gt: '>', ge: '>=', eq: '===', ne: '!==' } as const

// What `match` compares, by the declared name: a union's tag field, or undefined for a choice, whose value is itself
// the text.
type Unions = ReadonlyMap<string, string | undefined>

// The printed module is written outside this package, where the bare specifier would not resolve.
const STDLIB = import.meta.resolve('@zodacjs/stdlib')

const IMPORTABLE = ['elementAt', 'equals', 'get', 'max', 'min', 'range', 'remove', 'set', 'slice', 'sortBy', 'uncons'] as const
type Importable = (typeof IMPORTABLE)[number]

export function printModule(module: AstModule): string {
  const unions = new Map(
    module.types.flatMap((decl): [string, string | undefined][] =>
      decl.kind === 'union' ? [[decl.name, decl.tag]] : decl.kind === 'choice' ? [[decl.name, undefined]] : [],
    ),
  )
  const used = new Set<Importable>()
  const functions = module.functions.map((fn) => printFunction(fn, printer(unions, used))).join('\n')
  const header = used.size === 0 ? '' : `import { ${[...used].sort().join(', ')} } from ${JSON.stringify(STDLIB)};\n`
  return `${header}${functions}\n`
}

function printFunction(fn: AstFunction, print: (expr: AstExpr) => string): string {
  return `export function ${identifier(fn.name)}(${fn.params.map((param) => identifier(param.name)).join(', ')}) { return ${print(fn.body)}; }`
}

// The global the printed forms call: a function, parameter or binder of that name would shadow it.
const RESERVED = new Set(['BigInt'])

// Names are spliced into source text, so only the AST schema's name shape is printed.
function name(text: string): string {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(text) || RESERVED.has(text)) throw new Error(`not an identifier: ${JSON.stringify(text)}`)
  return text
}

// A function, parameter or binder named after an import would shadow it, or clash with it at module scope.
function identifier(text: string): string {
  if ((IMPORTABLE as readonly string[]).includes(text)) throw new Error(`${JSON.stringify(text)} would shadow the standard library's ${text}`)
  return name(text)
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
  return typeof value === 'string' ? JSON.stringify(value) : truthValue(value)
}

function operator(table: Readonly<Record<string, string>>, op: string): string {
  const symbol = Object.hasOwn(table, op) ? table[op] : undefined
  if (symbol === undefined) throw new Error(`unknown operator ${JSON.stringify(op)}`)
  return symbol
}

function matched(unions: Unions, on: string, union: string): string {
  if (!unions.has(union)) throw new Error(`no union named ${union}`)
  const field = unions.get(union)
  return field === undefined ? identifier(on) : `${identifier(on)}.${name(field)}`
}

// Each form prints as plain JavaScript with the meaning of its erased `eval` expression in docs/ast-schema.md.
function printer(unions: Unions, used: Set<Importable>): (expr: AstExpr) => string {
  const call = (fn: Importable, args: readonly string[]): string => {
    used.add(fn)
    return `${fn}(${args.join(', ')})`
  }
  const print = (expr: AstExpr): string => {
    switch (expr.kind) {
      case 'int':
        return literal(expr.value)
      case 'bool':
        return truthValue(expr.value)
      case 'str': {
        const value: unknown = expr.value
        if (typeof value !== 'string') throw new Error(`not a string tag: ${JSON.stringify(value)}`)
        return JSON.stringify(value)
      }
      case 'null':
        return 'null'
      case 'var':
        return identifier(expr.name)
      case 'bin':
        if (expr.op === 'min' || expr.op === 'max') return call(expr.op, [print(expr.left), print(expr.right)])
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
        return `((${identifier(expr.name)}) => ${print(expr.body)})(${print(expr.value)})`
      case 'record':
        return `({ ${expr.fields.map((entry) => `${name(entry.name)}: ${print(entry.value)}`).join(', ')} })`
      case 'field':
        return `(${print(expr.record)}).${name(expr.name)}`
      case 'call':
        return `${identifier(expr.fn)}(${expr.args.map(print).join(', ')})`
      case 'fold':
        return `(${print(expr.array)}).reduce((${identifier(expr.acc)}, ${identifier(expr.item)}) => ${print(expr.body)}, ${print(expr.init)})`
      case 'match': {
        const subject = matched(unions, expr.on, expr.union)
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
        return `(${identifier(expr.on)}.ok ? ${print(expr.ok)} : ${print(expr.err)})`
      case 'map':
        return `(${print(expr.array)}).map((${identifier(expr.item)}) => ${print(expr.body)})`
      case 'filter':
        return `(${print(expr.array)}).filter((${identifier(expr.item)}) => ${print(expr.body)})`
      case 'concat':
        return `(${print(expr.left)}).concat(${print(expr.right)})`
      case 'length':
        return `BigInt((${print(expr.array)}).length)`
      case 'elementAt':
        return call('elementAt', [print(expr.array), print(expr.index)])
      case 'slice':
        return call('slice', [print(expr.array), print(expr.start), print(expr.end)])
      case 'range':
        return call('range', [print(expr.start), print(expr.end)])
      case 'sortBy':
        return call('sortBy', [print(expr.array), `(${identifier(expr.item)}) => ${print(expr.key)}`])
      case 'equals':
        return call('equals', [print(expr.left), print(expr.right)])
      case 'emptyMap':
        return '[]'
      case 'get':
        return call('get', [print(expr.map), print(expr.key)])
      case 'set':
        return call('set', [print(expr.map), print(expr.key), print(expr.value)])
      case 'remove':
        return call('remove', [print(expr.map), print(expr.key)])
      case 'size':
        return `BigInt((${print(expr.map)}).length)`
      case 'entries':
        return print(expr.map)
      // A lifted lambda takes its captures first, so its value is the function with them bound.
      case 'closure':
        return expr.captures.length === 0 ? identifier(expr.fn) : `${identifier(expr.fn)}.bind(null, ${expr.captures.map(identifier).join(', ')})`
      // Every printed form is a primary, member or call expression, or parenthesized, so it is callable as printed.
      case 'apply':
        return `${print(expr.fn)}(${expr.args.map(print).join(', ')})`
      case 'array':
        return `[${expr.items.map(print).join(', ')}]`
      case 'update':
        return `({ ...${print(expr.record)}, ${expr.fields.map((entry) => `${name(entry.name)}: ${print(entry.value)}`).join(', ')} })`
      case 'uncons':
        return call('uncons', [print(expr.array)])
      case 'every':
      case 'some':
        return `(${print(expr.array)}).${expr.kind}((${identifier(expr.item)}) => ${print(expr.body)})`
      default:
        throw new Error(`unknown expression kind ${JSON.stringify((expr as { kind: unknown }).kind)}`)
    }
  }
  return print
}
