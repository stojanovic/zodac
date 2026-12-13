import { describe, test, expect } from 'vitest'
import { parseCommand } from '../src/parse-command.mjs'

const tokensOf = (command) => parseCommand(command).segments.map((s) => s.tokens)

describe('segment splitting', () => {
  test.each([
    ['a && b', [['a'], ['b']]],
    ['a || b', [['a'], ['b']]],
    ['a ; b', [['a'], ['b']]],
    ['a | b', [['a'], ['b']]],
  ])('%s splits into top-level segments', (command, expected) => {
    expect(tokensOf(command)).toEqual(expected)
  })

  test('operators inside quotes do not split', () => {
    expect(tokensOf('echo "a && b"')).toEqual([['echo', 'a && b']])
  })
})

describe('per-segment normalisation', () => {
  test('env assignments are stripped', () => {
    expect(tokensOf('FOO=1 BAR=2 npm test')).toEqual([['npm', 'test']])
  })

  test('redirects are stripped', () => {
    expect(tokensOf('npm test > /tmp/out.log 2>&1')).toEqual([['npm', 'test']])
  })

  test('a fully quoted token is unquoted', () => {
    expect(tokensOf('grep "a b" x.ts')).toEqual([['grep', 'a b', 'x.ts']])
  })

  test('a partly quoted token keeps its quotes, so the space does not split it', () => {
    expect(tokensOf('make step-test FILES="a.ts b.ts"')).toEqual([['make', 'step-test', 'FILES="a.ts b.ts"']])
  })
})

describe('recursion into nested commands', () => {
  test('command substitution becomes its own segment', () => {
    expect(tokensOf('echo $(npx prettier)')).toEqual([['echo'], ['npx', 'prettier']])
  })

  test('backticks behave like $()', () => {
    expect(tokensOf('echo `git fetch`')).toEqual([['echo'], ['git', 'fetch']])
  })

  test('sh -c is recursed into', () => {
    expect(tokensOf('sh -c "git fetch origin"')).toEqual([
      ['sh', '-c'],
      ['git', 'fetch', 'origin'],
    ])
  })

  test('a subshell is unwrapped rather than left as an opaque token', () => {
    expect(tokensOf('(npx prettier .)')).toEqual([['npx', 'prettier', '.']])
  })

  // The group splits on its own `;`, so it never arrives as one segment: the
  // closing `}` becomes a segment of pure punctuation that collapses to zero
  // tokens. What matters is that the inner command is exposed to the rules.
  test('a brace group split by its own semicolon still exposes the inner command', () => {
    expect(tokensOf('{ npx prettier; }')).toEqual([['npx', 'prettier'], []])
  })

  test('a loop body is flattened into segments', () => {
    expect(tokensOf('for f in a b; do npx prettier $f; done')).toContainEqual(['npx', 'prettier', '$f'])
  })
})

describe('tooComplex', () => {
  test.each(['cat <<EOF', "cat <<'EOF'\nfoo\nEOF", 'cat <<-EOF\nfoo\nEOF', 'echo "unbalanced'])('%s is reported as tooComplex', (command) => {
    expect(parseCommand(command).tooComplex).toBe(true)
  })

  test('a well-formed heredoc is parsed, and its body substitutions are lifted out', () => {
    const parsed = parseCommand('cat <<EOF\n$(git fetch)\nEOF')
    expect(parsed.tooComplex).toBeUndefined()
    expect(parsed.segments.map((s) => s.tokens)).toContainEqual(['git', 'fetch'])
  })
})
