import { describe, test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const BIN = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'regulate.mjs')

const runBin = (stdinPayload) => {
  const result = spawnSync('node', [BIN], { input: stdinPayload, encoding: 'utf8' })
  return { exitCode: result.status, stdout: result.stdout, stderr: result.stderr }
}

const decisionOf = (command) => {
  const result = runBin(JSON.stringify({ tool_name: 'Bash', permission_mode: 'default', tool_input: { command } }))
  if (result.stdout === '') {
    return { decision: 'no-match' }
  }
  const payload = JSON.parse(result.stdout)
  return {
    decision: payload.hookSpecificOutput.permissionDecision,
    reason: payload.hookSpecificOutput.permissionDecisionReason,
  }
}

describe('regulate.mjs bin entry', () => {
  describe('bypassPermissions refusal', () => {
    test('exits with code 2 and emits stderr when permission_mode is bypassPermissions', () => {
      const result = runBin(
        JSON.stringify({
          tool_name: 'Bash',
          permission_mode: 'bypassPermissions',
          tool_input: { command: 'ls' },
        }),
      )
      expect(result.exitCode).toBe(2)
      expect(result.stderr).toMatch(/bypassPermissions mode is not allowed/)
      expect(result.stdout).toBe('')
    })

    test('bypassPermissions blocks regardless of the command', () => {
      const result = runBin(
        JSON.stringify({
          tool_name: 'Bash',
          permission_mode: 'bypassPermissions',
          tool_input: { command: 'cat /etc/hosts' },
        }),
      )
      expect(result.exitCode).toBe(2)
      expect(result.stdout).toBe('')
    })
  })

  describe('non-Bash tools', () => {
    test('exits 0 with empty stdout when tool_name is not Bash', () => {
      const result = runBin(
        JSON.stringify({
          tool_name: 'Edit',
          permission_mode: 'default',
          tool_input: { file_path: '/tmp/x.txt' },
        }),
      )
      expect(result.exitCode).toBe(0)
      expect(result.stdout).toBe('')
    })

    test('does not apply the bypassPermissions check to non-Bash tools', () => {
      const result = runBin(
        JSON.stringify({
          tool_name: 'Edit',
          permission_mode: 'bypassPermissions',
          tool_input: { file_path: '/tmp/x.txt' },
        }),
      )
      expect(result.exitCode).toBe(0)
      expect(result.stdout).toBe('')
    })
  })

  describe('decision plumbing', () => {
    test('exits 0 with empty stdout when no rule matches (falls through to prompt)', () => {
      const result = runBin(
        JSON.stringify({
          tool_name: 'Bash',
          permission_mode: 'default',
          tool_input: { command: 'totally-unknown-binary --arg' },
        }),
      )
      expect(result.exitCode).toBe(0)
      expect(result.stdout).toBe('')
    })

    test('a tooComplex parse emits deny JSON (heredoc with no close)', () => {
      const result = runBin(
        JSON.stringify({
          tool_name: 'Bash',
          permission_mode: 'default',
          tool_input: { command: 'cat <<EOF' },
        }),
      )
      expect(result.exitCode).toBe(0)
      const parsed = JSON.parse(result.stdout)
      expect(parsed.hookSpecificOutput.permissionDecision).toBe('deny')
      expect(parsed.hookSpecificOutput.permissionDecisionReason).toMatch(/could not be parsed/)
    })
  })

  describe('malformed input', () => {
    test('exits non-zero (not 2) with stderr when stdin is not valid JSON', () => {
      const result = runBin('not-json')
      expect(result.exitCode).not.toBe(0)
      expect(result.exitCode).not.toBe(2)
      expect(result.stderr).toMatch(/invalid JSON on stdin/)
      expect(result.stdout).toBe('')
    })

    test('exits non-zero (not 2) with stderr when an internal error is thrown', () => {
      const result = runBin(JSON.stringify({ tool_name: 'Bash', permission_mode: 'default', tool_input: {} }))
      expect(result.exitCode).not.toBe(0)
      expect(result.exitCode).not.toBe(2)
      expect(result.stderr).toMatch(/^claude-bash-regulator: /)
      expect(result.stdout).toBe('')
    })
  })
})

describe('node absolute-path', () => {
  test('blocks node with an absolute path script', () => {
    const { decision, reason } = decisionOf('node /home/user/x.mjs')
    expect(decision).toBe('deny')
    expect(reason).toMatch(/Do not run node scripts using absolute paths/)
  })

  test('blocks node with an absolute path after a chained command', () => {
    expect(decisionOf('cd /tmp && node /home/user/x.mjs').decision).toBe('deny')
  })

  test('exempts scripts under /tmp/claude-transient/', () => {
    expect(decisionOf('node /tmp/claude-transient/probe.mjs').decision).toBe('allow')
  })

  test('does not match a binary whose name only contains "node"', () => {
    expect(decisionOf('mynode /tmp/x.mjs').decision).toBe('no-match')
  })

  test('relative node paths are allowed', () => {
    expect(decisionOf('node .claude/scripts/resolve-step-test.mjs packages/codec/src/x.ts').decision).toBe('allow')
  })
})

describe('pnpm is the package manager here: safe scripts allow', () => {
  test.each([
    'pnpm test',
    'pnpm t',
    'pnpm --filter @zodac/codec test',
    'pnpm -r build',
    'pnpm lint',
    'pnpm typecheck',
    'pnpm format && pnpm check:words',
    'pnpm lean:build',
    'pnpm decision verify',
    'pnpm ls',
    'pnpm why vitest',
    'npm view vitest version',
  ])('"%s" -> allow', (command) => {
    expect(decisionOf(command).decision).toBe('allow')
  })

  test.each(['pnpm dev', 'pnpm run watch', 'pnpm start', 'pnpm decision add --plan x'])(
    '"%s" -> no-match (long-running or unclassified, falls through to a prompt)',
    (command) => {
      expect(decisionOf(command).decision).toBe('no-match')
    },
  )
})

describe('dependency changes ask', () => {
  test.each([
    'pnpm install',
    'pnpm add -D fast-check',
    'pnpm --filter @zodac/codec add fast-check',
    'pnpm remove vitest',
    'pnpm update',
    'lake update',
    'elan default stable',
  ])('"%s" -> ask', (command) => {
    expect(decisionOf(command).decision).toBe('ask')
  })
})

describe('npm is redirected to pnpm', () => {
  test.each(['npm install', 'npm test', 'npm run build', 'npm ci'])('"%s" -> deny', (command) => {
    const { decision, reason } = decisionOf(command)
    expect(decision).toBe('deny')
    expect(reason).toMatch(/uses pnpm/)
  })
})

describe('npx, pnpm dlx and pnpm exec are denied', () => {
  test('npx -> deny', () => {
    const { decision, reason } = decisionOf('npx prettier --write .')
    expect(decision).toBe('deny')
    expect(reason).toMatch(/forbids `npx`/)
  })

  test.each(['pnpm dlx tsx x.ts', 'pnpm exec vitest', 'time npx prettier', 'cd packages && npx tsc'])('"%s" -> deny', (command) => {
    expect(decisionOf(command).decision).toBe('deny')
  })
})

describe('publishing is denied, local checks are not', () => {
  test.each([
    'pnpm publish',
    'pnpm -r publish --access public',
    'npm publish',
    'pnpm release',
    'gh release create v0.1.0',
    'docker push zodac/zodac',
    'lake upload v1',
    'cd packages/lint && pnpm publish',
  ])('"%s" -> deny', (command) => {
    expect(decisionOf(command).decision).toBe('deny')
  })

  test('the deny reason quotes the command and names the local alternatives', () => {
    const { reason } = decisionOf('pnpm -r publish')
    expect(reason).toMatch(/Ask the user to run `pnpm -r publish` directly/)
    expect(reason).toMatch(/pnpm pack/)
  })

  test.each(['pnpm build', 'lake build'])('"%s" -> allow (local checks are untouched)', (command) => {
    expect(decisionOf(command).decision).toBe('allow')
  })
})

describe('git', () => {
  test.each([
    'git -C /path/to/repo status',
    'git status --porcelain',
    'git diff HEAD',
    'git diff origin/develop..HEAD',
    'git log --oneline -20',
    'git -c color.ui=never status',
  ])('"%s" -> allow', (command) => {
    expect(decisionOf(command).decision).toBe('allow')
  })

  test.each(['git fetch origin develop', 'git pull', 'git clone https://github.com/foo/bar'])('"%s" -> deny', (command) => {
    expect(decisionOf(command).decision).toBe('deny')
  })

  test('the git-remote reason quotes the command verbatim', () => {
    expect(decisionOf('git fetch origin develop --tags').reason).toMatch(/Ask the user to run `git fetch origin develop --tags` directly/)
  })

  test.each(['git commit -m foo', 'git checkout develop', 'git stash'])('"%s" -> no-match (left to the settings.json deny)', (command) => {
    expect(decisionOf(command).decision).toBe('no-match')
  })

  // The settings.json deny is a prefix match, which `git -C . push` walks past,
  // so the regulator owns push as well.
  test.each(['git push', 'git -C . push origin HEAD'])('"%s" -> deny', (command) => {
    expect(decisionOf(command).decision).toBe('deny')
  })
})

describe('sudo', () => {
  test('sudo make deploy -> deny with the command quoted', () => {
    const { decision, reason } = decisionOf('sudo make deploy')
    expect(decision).toBe('deny')
    expect(reason).toMatch(/Ask the user to run `sudo make deploy` directly/)
  })

  test('xargs sudo cmd -> deny (wrapper unwrapped, then sudo matches)', () => {
    expect(decisionOf('xargs sudo cmd').decision).toBe('deny')
  })

  test('which sudo -> allow (sudo is only blocked when it IS the command)', () => {
    expect(decisionOf('which sudo').decision).toBe('allow')
  })
})

describe('shell-side file edits', () => {
  test('sed -n read-only -> allow', () => {
    expect(decisionOf("sed -n '1,20p' packages/codec/src/index.ts").decision).toBe('allow')
  })

  test.each([
    "sed -i 's/a/b/' packages/codec/src/index.ts",
    "sed -i.bak 's/a/b/' x.ts",
    "perl -pi -e 's/a/b/' x.ts",
    "python3 -c \"open('x.ts','w').write(1)\"",
  ])('"%s" -> deny', (command) => {
    expect(decisionOf(command).decision).toBe('deny')
  })

  test('the deny reason redirects to Edit and names this repo PostToolUse checks', () => {
    const { reason } = decisionOf("sed -i 's/a/b/' x.ts")
    expect(reason).toMatch(/Edit or MultiEdit/)
    expect(reason).toMatch(/lint-changed/)
  })
})

describe('inline scripts', () => {
  test('a short one-liner stays allowed', () => {
    expect(decisionOf('node -e "console.log(1)"').decision).toBe('allow')
  })

  test('a long one-liner is denied and redirected to a file', () => {
    const { decision, reason } = decisionOf(`node -e "${'x'.repeat(320)}"`)
    expect(decision).toBe('deny')
    expect(reason).toMatch(/claude-transient/)
  })

  test('a multi-line inline program is denied regardless of length', () => {
    expect(decisionOf('node -e "const a = 1\nconsole.log(a)"').decision).toBe('deny')
  })
})

describe('heredocs', () => {
  test('cat <<EOF with a plain body -> allow', () => {
    expect(decisionOf('cat <<EOF\nfoo\nEOF').decision).toBe('allow')
  })

  test('a substitution inside a heredoc body is recursed into', () => {
    expect(decisionOf('cat <<EOF\n$(npx prettier)\nEOF').decision).toBe('deny')
  })

  test('an unmatched inner command downgrades the whole command to a prompt', () => {
    expect(decisionOf('cat <<EOF\n$(rm -rf /tmp/foo)\nEOF').decision).toBe('no-match')
  })

  test('a program fed to an interpreter by heredoc -> deny (raw match survives tooComplex)', () => {
    const { decision, reason } = decisionOf("python3 - <<'EOF'\nprint(1)\nEOF")
    expect(decision).toBe('deny')
    expect(reason).toMatch(/heredoc/)
  })

  test.each(["cat <<'EOF'\nfoo\nEOF", 'cat <<-EOF\nfoo\nEOF', 'cat <<"EOF"\nfoo\nEOF', 'cat <<EOF'])('"%s" -> deny (unparseable is unreviewed)', (command) => {
    const { decision, reason } = decisionOf(command)
    expect(decision).toBe('deny')
    expect(reason).toMatch(/could not be parsed|heredoc/)
  })
})

describe('compound commands and common utilities', () => {
  test.each([
    'ls -la',
    'cat packages/codec/package.json',
    'grep -rn "bigint" packages/codec/src',
    'rg "bigint" packages',
    'jq . package.json',
    'make step-test FILES="packages/codec/src/codec.ts"',
    'cd packages/codec && pnpm test',
    'cd packages/codec && ls',
    'FOO=1 time pnpm test',
    'echo hello && pnpm --filter @zodac/codec lint',
    'env',
    'env | grep LEAN',
  ])('"%s" -> allow', (command) => {
    expect(decisionOf(command).decision).toBe('allow')
  })

  test('env as a wrapper still resolves to the wrapped command', () => {
    expect(decisionOf('env FOO=1 npx prettier').decision).toBe('deny')
  })

  test.each([
    'env -S "pnpm -r publish --access public"',
    "env -S'pnpm release'",
    'env --split-string="pnpm publish"',
    'env --split-string=ls',
    'env -u HOME -S "pnpm publish"',
    // GNU env reads -iS as -i plus -S, so the cluster runs the command just the same.
    'env -iS"pnpm release"',
    "env -0S'pnpm publish'",
  ])('"%s" -> deny, because the option hides the real command', (command) => {
    const decision = decisionOf(command)
    expect(decision.decision).toBe('deny')
    expect(decision.reason).toMatch(/split-string/)
  })

  // An option that takes a value is not a split-string, however much it looks like one.
  test('"env -uSHELL pnpm test" -> allow, because -u takes SHELL as its value', () => {
    expect(decisionOf('env -uSHELL pnpm test').decision).toBe('allow')
  })

  // The rules that name an executable (npx, sudo, npm) only ever look at the first token, so a chain
  // deep enough to outlast the unwrapping would hand them `env` and walk the real command past them.
  describe('a wrapper chain of any depth still reaches the rule for the command it wraps', () => {
    const nested = (depth, command) => `${'env '.repeat(depth)}${command}`

    test.each([2, 8, 9, 40])('%i deep', (depth) => {
      expect(decisionOf(nested(depth, 'npx prettier --write .')).decision).toBe('deny')
      expect(decisionOf(nested(depth, 'sudo rm -rf /tmp/x')).decision).toBe('deny')
      expect(decisionOf(nested(depth, 'pnpm publish')).decision).toBe('deny')
      expect(decisionOf(nested(depth, 'pnpm add lodash')).decision).toBe('ask')
      expect(decisionOf(nested(depth, 'pnpm test')).decision).toBe('allow')
    })
  })

  test('one denied segment denies the whole command', () => {
    expect(decisionOf('ls && pnpm publish').decision).toBe('deny')
  })

  test('one unmatched segment downgrades the whole command to a prompt', () => {
    expect(decisionOf('cat foo | some-unknown-tool').decision).toBe('no-match')
  })

  test('a deny inside a subshell is not laundered by the parentheses', () => {
    expect(decisionOf('(npx prettier .)').decision).toBe('deny')
  })

  test('a deny inside sh -c is recursed into', () => {
    expect(decisionOf('sh -c "git fetch origin"').decision).toBe('deny')
  })
})
