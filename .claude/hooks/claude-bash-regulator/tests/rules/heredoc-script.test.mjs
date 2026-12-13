import { describe, test, expect } from 'vitest'
import { feedsHeredocToInterpreter } from '../../src/rules/heredoc-script.mjs'

describe('feedsHeredocToInterpreter', () => {
  test.each([
    ["python3 - <<'EOF'\nprint(1)\nEOF"],
    ['python3 <<EOF\nprint(1)\nEOF'],
    ['node <<EOF\nconsole.log(1)\nEOF'],
    ['bash <<EOF\nls\nEOF'],
    ['sh <<-EOF\nls\nEOF'],
    ['ls && python3 - <<EOF\nprint(1)\nEOF'],
    ['cat x | python3 - <<EOF\nprint(1)\nEOF'],
    ['LOG=1 python3 - <<EOF\nprint(1)\nEOF'],
  ])('%s feeds a program to an interpreter', (command) => {
    expect(feedsHeredocToInterpreter(command)).toBe(true)
  })

  test.each([['cat <<EOF\nfoo\nEOF'], ['tee /tmp/x <<EOF\nfoo\nEOF'], ['python3 script.py'], ['python3 < script.py']])('%s does not', (command) => {
    expect(feedsHeredocToInterpreter(command)).toBe(false)
  })

  test('a non-string command is not a match', () => {
    expect(feedsHeredocToInterpreter(undefined)).toBe(false)
  })
})
