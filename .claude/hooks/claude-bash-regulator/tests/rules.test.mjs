import { describe, test, expect } from 'vitest'
import { rules } from '../src/rules.mjs'

const idOf = (rule) => rule.id
const indexOf = (id) => rules.findIndex((r) => r.id === id)

describe('assembled rules array', () => {
  test('no duplicate ids', () => {
    const ids = rules.map(idOf)
    const seen = new Set()
    for (const id of ids) {
      expect(seen.has(id)).toBe(false)
      seen.add(id)
    }
  })

  test('every rule has a non-empty id', () => {
    for (const rule of rules) {
      expect(typeof rule.id).toBe('string')
      expect(rule.id.length).toBeGreaterThan(0)
    }
  })

  test('every rule has decision allow, ask, or deny', () => {
    for (const rule of rules) {
      expect(['allow', 'ask', 'deny']).toContain(rule.decision)
    }
  })

  test('every deny rule has a non-empty reason', () => {
    for (const rule of rules) {
      if (rule.decision === 'deny') {
        expect(typeof rule.reason === 'string' || typeof rule.reason === 'function').toBe(true)
        if (typeof rule.reason === 'string') {
          expect(rule.reason.length).toBeGreaterThan(0)
        }
      }
    }
  })

  test('every allow rule has NO reason (allow decisions need no explanation)', () => {
    for (const rule of rules) {
      if (rule.decision === 'allow') {
        expect(rule.reason).toBeUndefined()
      }
    }
  })

  test('no rule declares BOTH matchSegment and matchRaw', () => {
    for (const rule of rules) {
      const both = typeof rule.matchSegment === 'function' && typeof rule.matchRaw === 'function'
      expect(both).toBe(false)
    }
  })

  test('every rule declares at least one of matchSegment or matchRaw', () => {
    for (const rule of rules) {
      const some = typeof rule.matchSegment === 'function' || typeof rule.matchRaw === 'function'
      expect(some).toBe(true)
    }
  })
})

describe('expected rule ids', () => {
  const expectedIds = [
    'node-absolute-path',
    'npx',
    'deploy',
    'npm-redirect',
    'npm-read-only',
    'pnpm-install',
    'pnpm-allowed',
    'lean-toolchain-change',
    'lake-allowed',
    'git-branch-push',
    'git-remote',
    'sudo',
    'env-split-string',
    'edits-files-outside-review',
    'inline-script-too-complex',
    'heredoc-script',
    'common-allowed-commands',
    'git-readonly-subcommands',
  ]

  test.each(expectedIds)('rule %s is present in the assembled array', (id) => {
    expect(indexOf(id)).toBeGreaterThanOrEqual(0)
  })

  test('the array contains exactly the expected rules, in the documented order', () => {
    expect(rules.map(idOf)).toEqual(expectedIds)
  })
})

describe('ordering invariants', () => {
  test('absolute-path deny precedes the common-allowed-commands group', () => {
    expect(indexOf('node-absolute-path')).toBeLessThan(indexOf('common-allowed-commands'))
  })

  test('git-remote deny follows only the branch-push allow and precedes the read-only one', () => {
    expect(indexOf('git-branch-push')).toBeLessThan(indexOf('git-remote'))
    expect(indexOf('git-remote')).toBeLessThan(indexOf('git-readonly-subcommands'))
  })

  test('pnpm deny/ask rules precede pnpm-allowed (so exec, publish and add are not auto-allowed)', () => {
    expect(indexOf('npx')).toBeLessThan(indexOf('pnpm-allowed'))
    expect(indexOf('deploy')).toBeLessThan(indexOf('pnpm-allowed'))
    expect(indexOf('pnpm-install')).toBeLessThan(indexOf('pnpm-allowed'))
    expect(indexOf('deploy')).toBeLessThan(indexOf('npm-read-only'))
  })

  test('the lake ask and the publish deny precede lake-allowed', () => {
    expect(indexOf('lean-toolchain-change')).toBeLessThan(indexOf('lake-allowed'))
    expect(indexOf('deploy')).toBeLessThan(indexOf('lake-allowed'))
  })

  test('env-split-string deny precedes common-allowed-commands, which allows bare env', () => {
    expect(indexOf('env-split-string')).toBeLessThan(indexOf('common-allowed-commands'))
  })

  test('shell-side edit and inline-script denies precede common-allowed-commands', () => {
    for (const id of ['edits-files-outside-review', 'inline-script-too-complex', 'heredoc-script']) {
      expect(indexOf(id)).toBeLessThan(indexOf('common-allowed-commands'))
    }
  })

  test('exactly one rule matches on the raw command string, and it is a deny', () => {
    const raw = rules.filter((r) => typeof r.matchRaw === 'function')
    expect(raw.map(idOf)).toEqual(['heredoc-script'])
    expect(raw[0].decision).toBe('deny')
  })
})
