import assert from 'node:assert/strict'
import { describe, test } from 'vitest'
import { findViolations, isChecked } from './word-blocklist.mjs'

const rulesHit = (text, path = 'a.ts') => findViolations(text, path).map((v) => v.rule.name)

describe('banned everywhere', () => {
  test('matches each word form in code, strings and docs', () => {
    assert.deepEqual(rulesHit('const testHarnesses = "harnessing"', 'a.ts'), ['harness'])
    assert.deepEqual(rulesHit('A seamless flow.', 'a.md'), ['seam'])
    assert.deepEqual(rulesHit('# load bearing\nload-bearing', 'a.md'), ['load-bearing', 'load-bearing'])
    assert.deepEqual(rulesHit("const empty = '—'"), ['em-dash'])
    assert.deepEqual(rulesHit('// fails silently, deliberately'), ['silently', 'deliberately'])
    assert.deepEqual(rulesHit('re-derived and re-deriving', 'a.md'), ['re-derive', 're-derive'])
  })

  test('does not match words that merely contain a banned word', () => {
    assert.deepEqual(rulesHit('const seamstress = 1; const deliberation = 2'), [])
  })

  test('reports the real line and column', () => {
    const [violation] = findViolations('const a = 1\n  // a seam\n', 'a.ts')
    assert.equal(violation.line, 2)
    assert.equal(violation.col, 8)
    assert.equal(violation.match, 'seam')
  })
})

describe('plan-step-in-comment', () => {
  test('flags plan references in TS comments', () => {
    assert.deepEqual(rulesHit('// migrated from VTL (Step 14f)'), ['plan-step-in-comment'])
    assert.deepEqual(rulesHit('/* built in slice 2 */'), ['plan-step-in-comment'])
    assert.deepEqual(rulesHit('{/* wave 3 */}', 'a.tsx'), ['plan-step-in-comment'])
  })

  test('allows numbered wizard and algorithm steps', () => {
    assert.deepEqual(rulesHit('// Step 1: load all companies\n// on the completion step (step 3)'), [])
    assert.deepEqual(rulesHit('// Step 2b: update the remaining leave types'), [])
  })

  test('ignores strings, templates and regexes that look like comments', () => {
    assert.deepEqual(rulesHit("const a = 'step 3'"), [])
    assert.deepEqual(rulesHit('const url = `${host}// step 3`'), [])
    assert.deepEqual(rulesHit('const r = /\\/\\/ step 3/'), [])
    assert.deepEqual(rulesHit('const el = <p>step 3</p>', 'a.tsx'), [])
  })

  test('reads YAML comments but not quoted hashes', () => {
    assert.deepEqual(rulesHit('a: 1 # done in slice 7', 'a.yaml'), ['plan-step-in-comment'])
    assert.deepEqual(rulesHit('a: "#slice 7"', 'a.yml'), [])
  })

  test('is not applied to markdown', () => {
    assert.deepEqual(rulesHit('Step 3 ships the API', 'a.md'), [])
  })
})

describe('isChecked', () => {
  test('skips roadmap, exempt files and other extensions', () => {
    assert.equal(isChecked('packages/codec/src/a.ts'), true)
    assert.equal(isChecked('roadmap/archive/plan.md'), false)
    assert.equal(isChecked('scripts/word-blocklist.mjs'), false)
    assert.equal(isChecked('packages/codec/package.json'), false)
  })
})
