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

// Names are spliced into source text, so only the AST schema's name shape is printed.
function name(text: string): string {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(text)) throw new Error(`not an identifier: ${JSON.stringify(text)}`)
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
      default:
        throw new Error(`unknown expression kind ${JSON.stringify((expr as { kind: unknown }).kind)}`)
    }
  }
  return print
}
