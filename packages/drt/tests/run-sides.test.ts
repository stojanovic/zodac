import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import type { Call } from '../src/protocol.ts'
import { runLean } from '../src/run-lean.ts'
import { runNode } from '../src/run-node.ts'

const leanProject = fileURLToPath(new URL('../../../lean', import.meta.url))
const ast = fileURLToPath(new URL('../../../lean/Acceptance/TextValues.ast.json', import.meta.url))
const source = fileURLToPath(new URL('../../../examples/golden/fixtures/text-values.theorem.ts', import.meta.url))

const COMPOSED = '\u00e9'
const DECOMPOSED = 'e\u0301'
const EMOJI = '\u{1f642}'

// Random ids are seldom two equal unusual texts. The answers are written out, as two sides can agree on a wrong one.
const PAIRS: readonly (readonly [a: string, b: string, isSame: boolean])[] = [
  ['', '', true],
  [COMPOSED, COMPOSED, true],
  [DECOMPOSED, DECOMPOSED, true],
  [EMOJI, EMOJI, true],
  [COMPOSED, DECOMPOSED, false],
  [DECOMPOSED, COMPOSED, false],
  ['', EMOJI, false],
]

test('Lean and both Node binaries compare unusual ids by their exact text', { timeout: 600_000 }, async () => {
  const cases = PAIRS.flatMap(([a, b, isSame]): (readonly [Call, boolean])[] => [
    [{ function: 'sameId', args: [a, b] }, isSame],
    [{ function: 'otherWorker', args: [a, b] }, !isSame],
    [{ function: 'hasId', args: [['id0', a], b] }, isSame],
  ])
  const calls = cases.map(([call]) => call)
  const expected = cases.map(([, answer]) => ({ kind: 'ok', value: String(answer) }))
  const [lean, node, node22] = await Promise.all([
    runLean({ leanProject, ast, calls }),
    runNode({ node: 'node', module: source, calls }),
    runNode({ node: 'node22', module: source, calls }),
  ])
  expect({ lean, node, node22 }).toEqual({ lean: expected, node: expected, node22: expected })
})
