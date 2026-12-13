import { describe, test, expect } from 'vitest'
import { hasInPlaceFlag, inlineWritesFile } from '../../src/rules/edits-files-outside-review.mjs'

describe('hasInPlaceFlag', () => {
  test.each([
    [['sed', '-i', 's/a/b/', 'x.ts']],
    [['sed', '-i.bak', 's/a/b/', 'x.ts']],
    [['sed', '--in-place', 's/a/b/', 'x.ts']],
    [['perl', '-pi', '-e', 's/a/b/', 'x.ts']],
    [['perl', '-pie', 's/a/b/', 'x.ts']],
    [['ruby', '-i', '-pe', 'x', 'x.ts']],
    [['gawk', '-i', 'inplace', '{print}', 'x.ts']],
  ])('%j is an in-place edit', (tokens) => {
    expect(hasInPlaceFlag(tokens)).toBe(true)
  })

  test.each([[['sed', '-n', '1,20p', 'x.ts']], [['sed', '-e', 's/a/b/', 'x.ts']], [['awk', '{print $1}', 'x.ts']], [['grep', '-i', 'foo', 'x.ts']]])(
    '%j is not',
    (tokens) => {
      expect(hasInPlaceFlag(tokens)).toBe(false)
    },
  )
})

describe('inlineWritesFile', () => {
  test.each([
    [['python3', '-c', 'Path("x.ts").write_text(y)']],
    [['node', '-e', 'fs.writeFileSync("x.ts", y)']],
    [['python3', '-c', 'open("x.ts", "w").write(y)']],
    [['node', '--eval=require("fs").writeFileSync("a", "b")']],
    [['python3', '-c', 'os.replace("a", "b")']],
  ])('%j writes a file', (tokens) => {
    expect(inlineWritesFile(tokens)).toBe(true)
  })

  test.each([[['python3', '-c', 'print(1)']], [['node', '-e', 'console.log(require("fs").readFileSync("a", "utf8"))']], [['cat', 'x.ts']]])(
    '%j does not',
    (tokens) => {
      expect(inlineWritesFile(tokens)).toBe(false)
    },
  )
})
