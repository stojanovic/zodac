import { describe, test, expect } from 'vitest'
import { deployRule, isPackagePublish, mentionsPublishTool } from '../../src/rules/deploy.mjs'

const split = (command) => command.split(' ')
const matches = (command) => deployRule.matchSegment(split(command))

describe('isPackagePublish', () => {
  test.each([
    'pnpm publish',
    'pnpm -r publish --access public',
    'pnpm --filter @zodac/lint publish',
    'npm publish',
    'npm unpublish x',
    'npm dist-tag add x@1 latest',
    'pnpm release',
    'pnpm run release',
    'pnpm deploy out',
  ])('%s is a publish', (command) => {
    expect(isPackagePublish(split(command))).toBe(true)
  })

  test.each(['pnpm build', 'pnpm test', 'pnpm pack', 'npm view x', 'pnpm lint'])('%s is not', (command) => {
    expect(isPackagePublish(split(command))).toBe(false)
  })
})

describe('mentionsPublishTool', () => {
  test.each(['gh release create v1.0.0', 'gh release upload v1 x.tgz', 'pnpm changeset publish', 'docker push zodac/zodac', 'lake upload v1'])(
    '%s mentions a publish tool',
    (command) => {
      expect(mentionsPublishTool(split(command))).toBe(true)
    },
  )

  test.each(['gh release list', 'gh pr view 1', 'docker build .', 'lake build'])('%s does not', (command) => {
    expect(mentionsPublishTool(split(command))).toBe(false)
  })
})

describe('deployRule', () => {
  test('denies publishing and leaves local checks alone', () => {
    expect(matches('pnpm -r publish')).toBe(true)
    expect(matches('pnpm build')).toBe(false)
  })

  test('the reason interpolates the original command', () => {
    expect(deployRule.reason('pnpm -r publish')).toMatch(/`pnpm -r publish`/)
  })
})
