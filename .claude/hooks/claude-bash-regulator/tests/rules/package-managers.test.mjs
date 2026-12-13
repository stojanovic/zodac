import { describe, test, expect } from 'vitest'
import { npmReadOnlyRule, npmRedirectRule, pnpmAllowedRule, pnpmInstallRule } from '../../src/rules/package-managers.mjs'
import { npxRule } from '../../src/rules/npx.mjs'

const split = (command) => command.split(' ')
const allows = (command) => pnpmAllowedRule.matchSegment(split(command))
const asks = (command) => pnpmInstallRule.matchSegment(split(command))

describe('pnpmAllowedRule', () => {
  test.each([
    'pnpm test',
    'pnpm t',
    'pnpm run test',
    'pnpm test -- packages/codec/tests/codec.test.ts',
    'pnpm lint',
    'pnpm run lint',
    'pnpm build',
    'pnpm typecheck',
    'pnpm format',
    'pnpm format:check',
    'pnpm check:words',
    'pnpm lean:build',
    'pnpm --filter @zodac/codec test',
    'pnpm -F @zodac/codec run build',
    'pnpm -r build',
    'pnpm -C packages/codec lint',
    'pnpm ls',
    'pnpm why vitest',
    'pnpm outdated',
    'pnpm audit',
    'pnpm view vitest version',
    'pnpm store path',
  ])('%s -> allow', (command) => {
    expect(allows(command)).toBe(true)
  })

  test.each([
    'pnpm dev',
    'pnpm run watch',
    'pnpm start',
    'pnpm publish',
    'pnpm add vitest',
    'pnpm exec vitest',
    'pnpm config set registry http://x',
    'pnpm store prune',
    'pnpm',
  ])('%s is not auto-allowed', (command) => {
    expect(allows(command)).toBe(false)
  })

  test('the decision log is allowed only to verify itself', () => {
    expect(allows('pnpm decision verify')).toBe(true)
    expect(allows('pnpm run decision -- verify')).toBe(true)
    expect(allows('pnpm decision add --plan x')).toBe(false)
    expect(allows('pnpm decision replay')).toBe(false)
    expect(allows('pnpm decision verify --extra')).toBe(false)
    expect(allows('pnpm decision')).toBe(false)
  })

  test('a non-pnpm command never matches', () => {
    expect(allows('make test')).toBe(false)
    expect(allows('npm test')).toBe(false)
  })
})

describe('pnpmInstallRule', () => {
  test.each([
    'pnpm install',
    'pnpm i',
    'pnpm add -D vitest',
    'pnpm -w add oxlint',
    'pnpm remove vitest',
    'pnpm update',
    'pnpm up -L',
    'pnpm dedupe',
    'pnpm link ../x',
    'pnpm audit --fix',
    'pnpm --filter @zodac/codec add fast-check',
    'pnpm env use 22',
  ])('%s -> ask', (command) => {
    expect(asks(command)).toBe(true)
  })

  test('bare `pnpm audit` and running a script never ask', () => {
    expect(asks('pnpm audit')).toBe(false)
    expect(asks('pnpm build')).toBe(false)
  })
})

describe('npm', () => {
  test.each(['npm install', 'npm i -D vitest', 'npm test', 'npm run build', 'npm ci', 'npm publish'])('%s is redirected to pnpm', (command) => {
    expect(npmRedirectRule.matchSegment(split(command))).toBe(true)
  })

  test.each(['npm view vitest version', 'npm view typescript dist-tags', 'npm ls', 'npm why x', 'npm --version'])('%s stays allowed', (command) => {
    expect(npmRedirectRule.matchSegment(split(command))).toBe(false)
    expect(npmReadOnlyRule.matchSegment(split(command))).toBe(true)
  })
})

describe('npxRule', () => {
  test.each([
    'npx prettier',
    'pnpx prettier',
    'npm exec eslint',
    'npm x eslint',
    'pnpm dlx create-vite',
    'pnpm exec vitest run',
    'pnpm --filter x exec tsc',
    'pnpm create vite',
    'npm init vite',
  ])('%s -> deny', (command) => {
    expect(npxRule.matchSegment(split(command))).toBe(true)
  })

  test.each(['pnpm test', 'npm view x', 'node x.mjs'])('%s is not fetch-and-run', (command) => {
    expect(npxRule.matchSegment(split(command))).toBe(false)
  })
})
