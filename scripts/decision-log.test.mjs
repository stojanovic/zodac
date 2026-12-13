import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, test } from 'vitest'
import { appendDecision, buildRow, csvField, findRewrites, newId, parseCsv, readRows, toEvalCases } from './decision-log.mjs'

const NOW = '2026-11-07T14:05:00.000Z'
const PROBLEM = 'A new accrual policy stores a default flag. Existing policies keep their stored value; only policies created from now on get it.'

const entry = (overrides = {}) => ({
  plan: 'roadmap/a.md',
  decision: '2',
  title: 'Default on',
  problem: PROBLEM,
  class: 'repair',
  boundary: 'B9',
  event: 'closed',
  decided_by: 'developer',
  owner: 'dev@example.com',
  agent: 'main-session',
  reasoning: 'Chose on, over off',
  ...overrides,
})

const tempLog = () => join(mkdtempSync(join(tmpdir(), 'decision-log-')), 'log.csv')

describe('csv round trip', () => {
  test('quotes commas, quotes and newlines, and parses them back', () => {
    const tricky = 'Chose "a", over b\nbecause c'
    assert.equal(csvField(tricky), '"Chose ""a"", over b\nbecause c"')
    assert.deepEqual(parseCsv(`x,${csvField(tricky)}\n`), [['x', tricky]])
  })

  test('leaves plain values unquoted', () => {
    assert.equal(csvField('repair'), 'repair')
  })
})

describe('buildRow', () => {
  test('ids are the day plus random hex, so rows appended on two branches do not clash', () => {
    assert.equal(
      newId(NOW, () => 'a3f9c2'),
      'D-20261107-a3f9c2',
    )
    assert.match(buildRow(entry(), [], NOW).id, /^D-20261107-[0-9a-f]{6}$/)
  })

  test('undo decisions are not logged, except a logged row lowered to undo', () => {
    assert.throws(() => buildRow(entry({ class: 'undo' }), [], NOW), /undo decisions are not logged/)
    assert.throws(() => buildRow(entry({ class: 'undo', event: 'proposed' }), [], NOW), /undo decisions are not logged/)
    assert.equal(buildRow(entry({ class: 'undo', event: 'reclassified', supersedes: 'D-0001' }), [{ id: 'D-0001' }], NOW).class, 'undo')
  })

  test('every field is a single line, so a union merge keeps rows whole', () => {
    assert.throws(() => buildRow(entry({ reasoning: 'Chose a\nover b' }), [], NOW), /reasoning must be a single line/)
  })

  test('stamps the current time unless one is given', () => {
    assert.equal(buildRow(entry(), [], NOW).timestamp, NOW)
    assert.equal(buildRow(entry({ timestamp: '2026-11-06T09:00:00Z' }), [], NOW).timestamp, '2026-11-06T09:00:00Z')
    assert.throws(() => buildRow(entry({ timestamp: '2026-11-06' }), [], NOW), /ISO 8601 UTC/)
  })

  test('rejects unknown classes, events and deciders', () => {
    assert.throws(() => buildRow(entry({ class: 'severe' }), [], NOW), /class must be/)
    assert.throws(() => buildRow(entry({ event: 'changed' }), [], NOW), /event must be/)
    assert.throws(() => buildRow(entry({ decided_by: 'bot' }), [], NOW), /decided_by must be/)
  })

  test('requires the problem, the boundary, the owner, the agent and the reasoning', () => {
    assert.throws(
      () => buildRow(entry({ problem: '', boundary: '', owner: '', agent: ' ', reasoning: '' }), [], NOW),
      /missing: problem, boundary, owner, agent, reasoning/,
    )
  })

  test('the problem must not hand the evaluator its answer', () => {
    assert.throws(() => buildRow(entry({ problem: `${PROBLEM} This is Answer territory.` }), [], NOW), /must not name a class/)
    assert.throws(() => buildRow(entry({ problem: `${PROBLEM} It is classed [repair].` }), [], NOW), /must not name a class/)
    assert.throws(() => buildRow(entry({ problem: `${PROBLEM} See row B10 of the map.` }), [], NOW), /must not name a class/)
    assert.doesNotThrow(() => buildRow(entry({ problem: `${PROBLEM} A gate repair agent changed it.` }), [], NOW))
  })

  test('the problem stays between a sentence and a page', () => {
    assert.throws(() => buildRow(entry({ problem: 'Too short.' }), [], NOW), /80-1200 characters/)
    assert.throws(() => buildRow(entry({ problem: 'x'.repeat(1201) }), [], NOW), /80-1200 characters/)
  })

  test('boundary is a map row id, a + list of them, or unmapped', () => {
    for (const boundary of ['B4', 'B6+B8', 'unmapped']) assert.equal(buildRow(entry({ boundary }), [], NOW).boundary, boundary)
    assert.throws(() => buildRow(entry({ boundary: 'row 4' }), [], NOW), /boundary must be/)
  })

  test('model is optional', () => {
    assert.equal(buildRow(entry(), [], NOW).model, '')
    assert.equal(buildRow(entry({ model: 'claude-opus-5-5' }), [], NOW).model, 'claude-opus-5-5')
  })

  test('a reclassification must name an existing row', () => {
    assert.throws(() => buildRow(entry({ event: 'reclassified' }), [], NOW), /must name the row/)
    assert.throws(() => buildRow(entry({ event: 'reclassified', supersedes: 'D-0007' }), [], NOW), /not in the log/)
    assert.equal(buildRow(entry({ event: 'reclassified', supersedes: 'D-0001' }), [{ id: 'D-0001' }], NOW).supersedes, 'D-0001')
  })
})

describe('appendDecision', () => {
  test('creates the log with a header, then appends without touching earlier rows', () => {
    const path = tempLog()
    const first = appendDecision(entry({ reasoning: 'first, with a comma' }), { path, now: NOW })
    const afterFirst = readFileSync(path, 'utf8')
    const second = appendDecision(entry({ event: 'reclassified', supersedes: first.id, class: 'answer', agent: 'implementer s51' }), {
      path,
      now: '2026-11-08T08:00:00.000Z',
    })
    const afterSecond = readFileSync(path, 'utf8')

    assert.ok(afterSecond.startsWith(afterFirst))
    assert.deepEqual(
      readRows(afterSecond).map((r) => [r.id, r.timestamp, r.class, r.agent, r.supersedes, r.reasoning]),
      [
        [first.id, NOW, 'repair', 'main-session', '', 'first, with a comma'],
        [second.id, '2026-11-08T08:00:00.000Z', 'answer', 'implementer s51', first.id, 'Chose on, over off'],
      ],
    )
  })

  test('refuses a file whose header was changed', () => {
    const path = tempLog()
    writeFileSync(path, 'id,date\n')
    assert.throws(() => appendDecision(entry(), { path, now: NOW }), /header must be/)
  })
})

describe('toEvalCases', () => {
  test('emits one case per decision that still stands, with the label kept out of the input', () => {
    const rows = [
      {
        id: 'D-0001',
        plan: 'p',
        decision: '2',
        problem: 'old wording',
        class: 'answer',
        boundary: 'B10',
        reasoning: 'r1',
        decided_by: 'developer',
        supersedes: '',
      },
      { id: 'D-0002', plan: 'p', decision: '3', problem: 'other', class: 'undo', boundary: 'B1', reasoning: 'r2', decided_by: 'agent', supersedes: '' },
      {
        id: 'D-0003',
        plan: 'p',
        decision: '2',
        problem: 'new wording',
        class: 'repair',
        boundary: 'B9',
        reasoning: 'r3',
        decided_by: 'developer',
        supersedes: 'D-0001',
      },
    ]
    assert.deepEqual(toEvalCases(rows), [
      { id: 'D-0002', plan: 'p', decision: '3', problem: 'other', expected: { class: 'undo', boundary: 'B1' }, reasoning: 'r2', decided_by: 'agent' },
      {
        id: 'D-0003',
        plan: 'p',
        decision: '2',
        problem: 'new wording',
        expected: { class: 'repair', boundary: 'B9' },
        reasoning: 'r3',
        decided_by: 'developer',
      },
    ])
  })
})

describe('findRewrites', () => {
  test('accepts appended rows', () => {
    assert.deepEqual(findRewrites('h\na\n', 'h\na\nb\n'), [])
  })

  test('reports an edited or removed committed row', () => {
    assert.deepEqual(findRewrites('h\na\nb\n', 'h\nA\n'), [
      { line: 2, committed: 'a', current: 'A' },
      { line: 3, committed: 'b', current: '(removed)' },
    ])
  })
})
