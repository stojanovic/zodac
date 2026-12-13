import { describe, test, expect } from 'vitest'
import { evaluateCommand } from '../src/evaluate-command.mjs'
import { rules } from '../src/rules.mjs'

const decisionOf = (command) => evaluateCommand({ command, rules }).decision

// Every command here hides a second command or a file write behind an allowed
// first word. None may come back 'allow': an allow skips both the rules and the
// user's permission prompt.
describe('constructs that used to launder a command past the rules', () => {
  test.each([
    ['output redirection into the repo', 'echo payload > packages/codec/src/file.ts'],
    ['append redirection into the repo', 'cat notes.txt >> packages/codec/src/file.ts'],
    ['fused output redirection', 'echo payload >packages/codec/src/file.ts'],
    ['&> redirection into the repo', 'echo payload &> packages/codec/src/file.ts'],
    ['process substitution', 'cat <(npx prettier --write .)'],
    ['output process substitution', 'echo x > >(npx prettier --write .)'],
    ['substitution embedded in a token', 'echo prefix$(npx prettier --write .)'],
    ['backtick embedded in a token', 'echo prefix`npx prettier --write .`'],
    ['substitution in a for-loop header', 'for f in $(npx prettier --write .); do echo $f; done'],
    ['command in a while-loop header', 'while npx prettier --write .; do echo x; done'],
    ['background operator', 'echo hi & npx prettier --write .'],
    ['newline separator', 'echo hi\nnpx prettier --write .'],
    ['command after a heredoc opener', 'cat <<EOF && npx prettier --write .\nbody\nEOF'],
    ['node option before an absolute script', 'node --no-warnings /Users/someone/x.mjs'],
    ['node --require with an absolute path', 'node --require /Users/someone/x.js scripts/ok.mjs'],
  ])('%s is not auto-allowed', (_label, command) => {
    expect(decisionOf(command)).not.toBe('allow')
  })
})

describe('git global options do not hide a remote subcommand', () => {
  test.each(['git -C. push origin HEAD', 'git -cuser.name=x fetch', 'git --git-dir=.git pull', 'git -C . --no-pager fetch'])('"%s" -> deny', (command) => {
    expect(decisionOf(command)).toBe('deny')
  })
})

describe('writable open() modes in inline interpreters', () => {
  test.each([
    `python3 -c "open('packages/codec/src/a.ts','a').write('x')"`,
    `python3 -c "open('packages/codec/src/a.ts','r+').write('x')"`,
    `python3 -c "open('packages/codec/src/a.ts', mode='x').write('x')"`,
  ])('%s -> deny', (command) => {
    expect(decisionOf(command)).toBe('deny')
  })

  test('a read-only open is not treated as a write', () => {
    expect(decisionOf(`python3 -c "print(open('a.txt', encoding='utf-8').read())"`)).not.toBe('deny')
  })
})

// The fix must not turn every ordinary command into a prompt.
describe('safe forms stay allowed', () => {
  test.each([
    'pnpm test > /tmp/out.log 2>&1',
    'ls 2>/dev/null',
    'grep -rn foo src 2>&1 | head',
    'echo a && echo b',
    'for f in a b; do echo $f; done',
    'echo "a & b"',
    'cat <<EOF\nbody\nEOF',
    'node scripts/ok.mjs',
    'node /tmp/claude-transient/x.mjs',
    'node --no-warnings /tmp/claude-transient/x.mjs',
  ])('"%s" -> allow', (command) => {
    expect(decisionOf(command)).toBe('allow')
  })
})
