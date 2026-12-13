import { describe, test, expect } from 'vitest'
import { mergeDecisions } from '../src/merge-decisions.mjs'

describe('mergeDecisions', () => {
  test('deny beats ask and allow', () => {
    expect(mergeDecisions([{ decision: 'allow' }, { decision: 'ask', reason: 'a' }, { decision: 'deny', reason: 'd' }])).toEqual({
      decision: 'deny',
      reason: 'd',
    })
  })

  test('ask beats allow', () => {
    expect(mergeDecisions([{ decision: 'allow' }, { decision: 'ask', reason: 'a' }])).toEqual({
      decision: 'ask',
      reason: 'a',
    })
  })

  test('every blocking reason is reported, deduplicated', () => {
    const merged = mergeDecisions([
      { decision: 'deny', reason: 'one' },
      { decision: 'deny', reason: 'one' },
      { decision: 'deny', reason: 'two' },
    ])
    expect(merged.reason).toBe('one\n\ntwo')
  })

  test('a single unmatched segment downgrades an otherwise-allowed command', () => {
    expect(mergeDecisions([{ decision: 'allow' }, { decision: 'no-match' }])).toEqual({
      decision: 'no-match',
    })
  })

  test('no segments at all is no-match, never allow', () => {
    expect(mergeDecisions([])).toEqual({ decision: 'no-match' })
  })

  test('all-allow stays allow', () => {
    expect(mergeDecisions([{ decision: 'allow' }, { decision: 'allow' }]).decision).toBe('allow')
  })
})
