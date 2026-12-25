import { expect, test } from 'vitest'
import { generateProgram } from '../../src/programs/generate.ts'
import type { FunctionDecl, Program } from '../../src/programs/program.ts'
import { shrink } from '../../src/programs/shrink.ts'

const fn = (name: string, ...uses: readonly string[]): FunctionDecl => ({
  name,
  shape: 'arithmetic',
  params: [],
  result: { kind: 'int' },
  text: `export function ${name}(): bigint {\n  return ${[...uses.map((used) => `${used}()`), '1n'].join(' + ')}\n}`,
  uses,
})
const namesOf = (program: Program): readonly string[] => program.functions.map((each) => each.name)

/** Shrinks, and lists the functions of every program the check was asked about. */
async function shrunk(program: Program, fails: (names: readonly string[]) => boolean): Promise<{ readonly left: Program; readonly asked: readonly string[] }> {
  const asked: string[] = []
  const left = await shrink(program, async (smaller) => {
    asked.push(namesOf(smaller).join(' '))
    return fails(namesOf(smaller))
  })
  return { left, asked }
}

/** The function and everything it uses, directly or through others. A name is declared above its first use. */
function needsOf(program: Program, name: string): ReadonlySet<string> {
  const needed = new Set([name])
  for (const decl of [...program.types, ...program.functions].toReversed()) if (needed.has(decl.name)) for (const used of decl.uses) needed.add(used)
  return needed
}

test('leaves the function that fails and what it needs, for every function of 30 generated programs', async () => {
  for (let index = 0; index < 30; index++) {
    const program = generateProgram(5, index)
    for (const { name } of program.functions) {
      const { left, asked } = await shrunk(program, (names) => names.includes(name))
      const needed = needsOf(program, name)
      expect(left.functions).toEqual(program.functions.filter((each) => needed.has(each.name)))
      expect(left.types).toEqual(program.types.filter((each) => needed.has(each.name)))
      // The first round removes all there is to remove, and the second finds nothing.
      expect(asked.length).toBeLessThanOrEqual(program.functions.length + left.functions.length)
    }
  }
})

test('tries the last function first, once per round, and never asks about a program without functions', async () => {
  const program = { types: [], functions: [fn('a'), fn('b', 'a'), fn('c'), fn('d', 'b')] }
  const { left, asked } = await shrunk(program, (names) => names.includes('b'))
  expect(namesOf(left)).toEqual(['a', 'b'])
  expect(asked).toEqual(['a b c', 'a b', 'a', 'a'])
})

test('starts again after a round that removed something', async () => {
  const program = { types: [], functions: [fn('a'), fn('b'), fn('c')] }
  const { left, asked } = await shrunk(program, (names) => ['a c', 'a'].includes(names.join(' ')))
  expect(namesOf(left)).toEqual(['a'])
  expect(asked).toEqual(['a b', 'a c', 'c', 'a'])
})

test('a check that always fails leaves one function', async () => {
  const { left } = await shrunk(generateProgram(5, 0), () => true)
  expect(left.functions).toHaveLength(1)
})

test('a program no part of which fails stays as it is', async () => {
  const program = generateProgram(5, 0)
  const { left, asked } = await shrunk(program, () => false)
  expect(left).toEqual(program)
  expect(asked.length).toBeLessThanOrEqual(program.functions.length)
})

test('an error in the check is not taken for an answer', async () => {
  const check = async () => {
    throw new Error('no Lean here')
  }
  await expect(shrink(generateProgram(5, 0), check)).rejects.toThrow('no Lean here')
})
