import { type Program, without } from './program.ts'

/** Removes functions, last first, as long as what is left still fails, until none can go. */
export async function shrink(program: Program, fails: (smaller: Program) => Promise<boolean>): Promise<Program> {
  let smallest = program
  for (let before = Number.POSITIVE_INFINITY; smallest.functions.length < before;) {
    before = smallest.functions.length
    // Whatever uses a function comes after it, so what goes with it was tried before it in the same round.
    for (const { name } of smallest.functions.toReversed()) {
      const smaller = without(smallest, name)
      if (smaller.functions.length === 0) continue
      const stillFails = await fails(smaller)
      if (stillFails) smallest = smaller
    }
  }
  return smallest
}
