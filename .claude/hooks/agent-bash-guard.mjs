#!/usr/bin/env node
// PreToolUse Bash guard for role-restricted subagents, wired from an agent's
// `hooks:` frontmatter:
//
//   command: node "$CLAUDE_PROJECT_DIR/.claude/hooks/agent-bash-guard.mjs" --allow "make step-test" --allow "git diff"
//
// WHY THIS EXISTS RATHER THAN A `tools:` ENTRY. The obvious spelling -
// `tools: Read, Edit, Bash(make step-test:*)` - does not do what it looks like.
// Per the subagent docs, an entry with a specifier "still removes the whole tool
// from the subagent, not only the matching commands", so that line would hand the
// agent unrestricted Bash. The restriction has to be a hook.
//
// Every segment of a compound command must match an allowed prefix, using the
// regulator's own parser - otherwise `make step-test x && pnpm test` would pass on
// the strength of its first words.

import process from 'node:process'
import { readStdin } from './read-stdin.mjs'

function parseAllowList(argv) {
  const allowed = []
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--allow' && typeof argv[i + 1] === 'string') {
      allowed.push(argv[i + 1].trim())
      i += 1
    }
  }
  return allowed
}

function segmentIsAllowed(tokens, allowed) {
  const joined = unwrapWrappers(tokens, wrappers).join(' ')
  if (joined.length === 0) return true
  return allowed.some((prefix) => joined === prefix || joined.startsWith(`${prefix} `))
}

function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    }),
  )
  process.exit(0)
}

// A hook that crashes with a non-2 exit code does not block the command, so a
// missing parser file would lift the restriction with no error. Load it dynamically
// and deny everything if it cannot be loaded.
let parseCommand, unwrapWrappers, wrappers
try {
  ;({ parseCommand } = await import('./claude-bash-regulator/src/parse-command.mjs'))
  ;({ unwrapWrappers } = await import('./claude-bash-regulator/src/unwrap-wrappers.mjs'))
  ;({ wrappers } = await import('./claude-bash-regulator/src/wrappers.mjs'))
} catch (error) {
  deny(`agent-bash-guard: the command parser failed to load (${error.message}), so every command is denied. Report this as blocked.`)
}

const allowed = parseAllowList(process.argv.slice(2))
if (allowed.length === 0) {
  process.stderr.write('agent-bash-guard: no --allow entries configured\n')
  process.exit(1)
}

// Deny rather than exit 1: a non-2 exit does not block the command, so an unreadable
// payload would lift the restriction for exactly the call it could not check.
let event
try {
  event = JSON.parse(await readStdin())
} catch (error) {
  deny(
    `agent-bash-guard: the hook payload could not be read (${error.message}), so the command cannot be checked. Retry it once; if it is denied again, report this as blocked.`,
  )
}

if (!event || event.tool_name !== 'Bash') process.exit(0)

const command = event.tool_input?.command
const restriction =
  `Your role allows only: ${allowed.map((a) => `\`${a}\``).join(', ')}. ` +
  'This denial is the restriction working as designed, not an obstacle to route around - ' +
  'repo-wide commands belong to the gate agent at the wave boundary, because parallel agents share one working tree. ' +
  'If your step cannot be verified within that allowance, stop and report it instead.'

const parsed = parseCommand(typeof command === 'string' ? command : '')
if (parsed.tooComplex) {
  deny(`agent-bash-guard: this command could not be parsed, so it cannot be checked. ${restriction}`)
}
if (!parsed.segments.every((segment) => segmentIsAllowed(segment.tokens, allowed))) {
  deny(`agent-bash-guard: \`${command}\` is outside this agent's allowed commands. ${restriction}`)
}

process.exit(0)
