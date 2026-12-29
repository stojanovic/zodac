import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { encode } from '@zodacjs/codec'
import { compileFile } from '@zodacjs/frontend'
import { expect, test } from 'vitest'
import { runLean } from '../src/run-lean.ts'

const DIR = join(import.meta.dirname, 'test262')
const LEAN_PROJECT = resolve(import.meta.dirname, '../../../lean')

/** An assertion of test262: what the standard says an expression gives, or does not give. */
type Assertion = { readonly name: string; readonly expression: string; readonly isSame: boolean; readonly value: bigint | boolean }

function valueOf(text: string): bigint | boolean {
  if (text === 'true' || text === 'false') return text === 'true'
  const [, sign, digits] = /^(-?)(\w+)n$/.exec(text) ?? []
  if (digits === undefined) throw new Error(`not a literal: ${text}`)
  return sign === '-' ? -BigInt(digits) : BigInt(digits)
}

const ASSERTIONS = readdirSync(DIR)
  .filter((file) => file.endsWith('.js.txt'))
  .flatMap((file): readonly Assertion[] => {
    const text = readFileSync(join(DIR, file), 'utf8')
    const found = [...text.matchAll(/^assert\.(sameValue|notSameValue)\(\s*([^,]+),\s*([^,]+),/gm)]
    if (found.length !== text.match(/\bassert\b/g)?.length) throw new Error(`${file} has an assertion this test does not read`)
    return found.map(([, kind, expression = '', value = ''], i) => ({
      name: `${basename(file, '.js.txt').replaceAll(/-(\w)/g, (_, letter: string) => letter.toUpperCase())}${i}`,
      expression: expression.trim(),
      isSame: kind === 'sameValue',
      value: valueOf(value.trim()),
    }))
  })

/** The expression as test262 has it. TypeScript refuses `1n === 2n`, so the sides of an equality are named first. */
function functionOf({ name, expression, value }: Assertion): string {
  const [, left, operator, right] = /^(.+) ([!=]==) (.+)$/.exec(expression) ?? []
  const body =
    operator === undefined ? `return ${expression}` : `const left: bigint = ${left}\n  const right: bigint = ${right}\n  return left ${operator} right`
  return `export function ${name}(): ${typeof value} {\n  ${body}\n}\n`
}

test('eval gives what test262 expects of bigint arithmetic and comparisons', { timeout: 600_000 }, async () => {
  expect(ASSERTIONS).toHaveLength(1474)
  const dir = mkdtempSync(join(tmpdir(), 'zodac-test262-'))
  const source = join(dir, 'test262.theorem.ts')
  writeFileSync(source, ASSERTIONS.map(functionOf).join('\n'))
  const result = compileFile(source, { sourceRoot: dir })
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics.slice(0, 3)))
  const ast = join(dir, 'test262.ast.json')
  writeFileSync(ast, JSON.stringify(result.module))
  const outcomes = await runLean({ leanProject: LEAN_PROJECT, ast, calls: ASSERTIONS.map(({ name }) => ({ function: name, args: [] })) })
  const wrong = ASSERTIONS.flatMap(({ name, expression, isSame, value }, i) => {
    const outcome = outcomes[i]
    const holds = outcome?.kind === 'ok' && (outcome.value === encode(value)) === isSame
    return holds ? [] : [{ name, expression, isSame, value, outcome }]
  })
  expect(wrong).toEqual([])
})
