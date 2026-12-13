import process from 'node:process'
import { readStdin } from '../../read-stdin.mjs'
import { evaluateCommand } from '../src/evaluate-command.mjs'
import { rules } from '../src/rules.mjs'

function regulate(event) {
  if (event && event.permission_mode === 'bypassPermissions' && event.tool_name === 'Bash') {
    return {
      exitCode: 2,
      stderr: 'claude-bash-regulator: bypassPermissions mode is not allowed in this project; restart Claude Code without --permission-mode bypassPermissions.',
    }
  }
  if (!event || event.tool_name !== 'Bash') {
    return { exitCode: 0 }
  }
  const command = event.tool_input && event.tool_input.command,
    decision = evaluateCommand({ command, rules })
  if (decision.decision === 'no-match') {
    return { exitCode: 0 }
  }
  const payload = {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: decision.decision,
      permissionDecisionReason: decision.reason,
    },
  }
  return { exitCode: 0, stdout: JSON.stringify(payload) }
}

const main = async () => {
  let parsed, result
  try {
    parsed = JSON.parse(await readStdin())
  } catch {
    process.stderr.write('claude-bash-regulator: invalid JSON on stdin\n')
    process.exit(1)
  }
  try {
    result = regulate(parsed)
  } catch (err) {
    process.stderr.write(`claude-bash-regulator: ${err.message}\n`)
    process.exit(1)
  }
  if (result.stderr) {
    process.stderr.write(`${result.stderr}\n`)
  }
  if (result.stdout) {
    process.stdout.write(result.stdout)
  }
  process.exit(result.exitCode)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}

export { regulate }
