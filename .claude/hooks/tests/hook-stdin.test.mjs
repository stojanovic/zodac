import { spawn } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

const HOOKS = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REGULATOR = resolve(HOOKS, 'claude-bash-regulator/bin/regulate.mjs')
const GUARD = resolve(HOOKS, 'agent-bash-guard.mjs')

// The payload arrives after the hook has started reading, the way a slow writer
// on a non-blocking pipe delivers it. A synchronous read of fd 0 fails here with EAGAIN.
function runWithLateInput({ script, args = [], payload }) {
  return new Promise((done) => {
    const child = spawn('node', [script, ...args], { stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('close', (code) => done({ code, stdout, stderr }))
    setTimeout(() => child.stdin.end(payload), 150)
  })
}

const bash = (command) => JSON.stringify({ tool_name: 'Bash', permission_mode: 'default', tool_input: { command } })
const decision = ({ stdout }) => (stdout ? JSON.parse(stdout).hookSpecificOutput.permissionDecision : 'no-match')

describe('regulator reads a payload that arrives late', () => {
  test('decides instead of reporting invalid JSON', async () => {
    const result = await runWithLateInput({ script: REGULATOR, payload: bash('pnpm add zod') })
    expect(result.stderr).toBe('')
    expect(decision(result)).toBe('ask')
  })
})

describe('agent-bash-guard', () => {
  const allow = ['--allow', 'make step-test', '--allow', 'git status']

  test('lets an allowed command through, late payload or not', async () => {
    const result = await runWithLateInput({ script: GUARD, args: allow, payload: bash('make step-test FILES="a.ts"') })
    expect(result.code).toBe(0)
    expect(result.stdout).toBe('')
  })

  test('denies a compound command whose second segment is not allowed', async () => {
    const result = await runWithLateInput({ script: GUARD, args: allow, payload: bash('make step-test FILES="a.ts" && pnpm test') })
    expect(decision(result)).toBe('deny')
  })

  test('denies when the payload cannot be read, because exit 1 would not block', async () => {
    const result = await runWithLateInput({ script: GUARD, args: allow, payload: 'not json' })
    expect(result.code).toBe(0)
    expect(decision(result)).toBe('deny')
  })
})
