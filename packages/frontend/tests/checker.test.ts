import { expect, test } from 'vitest'
import { functionLines } from '../src/checker.ts'

test('a function has the line it is declared at, however it is written, and not one a comment names', () => {
  const text = `/*
function total(): bigint
*/
export type Total = bigint

export
  function total(): bigint {
  return 1n
}
/** Half. */ function half(): bigint { return 0n }
`
  expect([...functionLines(text)]).toEqual([
    ['total', 6],
    ['half', 10],
  ])
})
