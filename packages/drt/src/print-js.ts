import type { AstExpr, AstFunction, AstModule } from '@zodac/frontend'

const BIN = { add: '+', sub: '-', mul: '*' } as const
const CMP = { lt: '<', le: '<=', gt: '>', ge: '>=', eq: '===', ne: '!==' } as const

export function printModule(module: AstModule): string {
  return `${module.functions.map(printFunction).join('\n')}\n`
}

function printFunction(fn: AstFunction): string {
  return `export function ${name(fn.name)}(${fn.params.map((param) => name(param.name)).join(', ')}) { return ${printExpr(fn.body)}; }`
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

function operator(table: Readonly<Record<string, string>>, op: string): string {
  const symbol = Object.hasOwn(table, op) ? table[op] : undefined
  if (symbol === undefined) throw new Error(`unknown operator ${JSON.stringify(op)}`)
  return symbol
}

function printExpr(expr: AstExpr): string {
  switch (expr.kind) {
    case 'int':
      return literal(expr.value)
    case 'var':
      return name(expr.name)
    case 'bin':
      return `(${printExpr(expr.left)} ${operator(BIN, expr.op)} ${printExpr(expr.right)})`
    case 'cmp':
      return `(${printExpr(expr.left)} ${operator(CMP, expr.op)} ${printExpr(expr.right)})`
    case 'if':
      return `(${printExpr(expr.cond)} ? ${printExpr(expr.then)} : ${printExpr(expr.else)})`
    case 'let':
      return `((${name(expr.name)}) => ${printExpr(expr.body)})(${printExpr(expr.value)})`
    case 'record':
      return `({ ${expr.fields.map((entry) => `${name(entry.name)}: ${printExpr(entry.value)}`).join(', ')} })`
    case 'field':
      return `(${printExpr(expr.record)}).${name(expr.name)}`
    case 'call':
      return `${name(expr.fn)}(${expr.args.map(printExpr).join(', ')})`
    case 'fold':
      return `(${printExpr(expr.array)}).reduce((${name(expr.acc)}, ${name(expr.item)}) => ${printExpr(expr.body)}, ${printExpr(expr.init)})`
    default:
      throw new Error(`unknown expression kind ${JSON.stringify((expr as { kind: unknown }).kind)}`)
  }
}
