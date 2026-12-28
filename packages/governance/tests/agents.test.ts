import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

/** The command table of the phase's contracts: each command and the flags it takes. */
const COMMANDS: Record<string, readonly string[]> = {
  init: [],
  compile: ['--config', '--check'],
  verify: ['--config', '--base', '--json'],
  drt: ['--config', '--runs', '--seed'],
  test: ['--config', '--runs', '--seed'],
  mutate: ['--config', '--base', '--module', '--runs', '--seed'],
  watch: ['--config'],
  compare: ['--runs', '--seed'],
  'property list': ['--config'],
  'property show': ['--config'],
  'property examples': ['--config', '--answers'],
  'property approve': ['--config', '--key'],
  'property retire': ['--config', '--key'],
}

const AGENTS = ['property-writer', 'property-reader', 'property-breaker']
const COMMAND_FILES = ['commands/property.md', 'commands/property-holes.md']
const PROMPTS = [...AGENTS.map((name) => `agents/${name}.md`), ...COMMAND_FILES]

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

function frontmatter(path: string): Record<string, string> {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(read(path))?.[1]
  if (block === undefined) throw new Error(`${path} has no frontmatter`)
  const entries = block.split(/\n(?=\S)/).map((entry): [string, string] => {
    const colon = entry.indexOf(':')
    return [
      entry.slice(0, colon),
      entry
        .slice(colon + 1)
        .replace(/^ >\n/, '')
        .replace(/\s+/g, ' ')
        .trim(),
    ]
  })
  return Object.fromEntries(entries)
}

const tools = (name: string) => frontmatter(`agents/${name}.md`).tools

test.each(AGENTS)('%s has a name that matches its file, and a description', (name) => {
  const fields = frontmatter(`agents/${name}.md`)
  expect(fields.name).toBe(name)
  expect(fields.description?.length).toBeGreaterThan(40)
})

test.each(COMMAND_FILES)('%s has a description and says what it takes', (path) => {
  const fields = frontmatter(path)
  expect(fields.description?.length).toBeGreaterThan(40)
  expect(fields['argument-hint']).toBeTruthy()
})

test('the writer and the breaker have the tools their work needs', () => {
  expect(tools('property-writer')).toBe('Read, Edit, Write, Grep, Glob, Bash')
  expect(tools('property-breaker')).toBe('Read, Write, Grep, Glob, Bash')
})

test('the reader has no tools, and is refused file and shell access by name', () => {
  expect(tools('property-reader')).toBe('[]')
  const refused = frontmatter('agents/property-reader.md').disallowedTools?.split(', ')
  expect(refused).toEqual(expect.arrayContaining(['Read', 'Edit', 'Write', 'Grep', 'Glob', 'Bash']))
})

test.each([...PROMPTS, 'README.md', 'ENFORCE.md', '../cli/ZODAC.md'])('every zodac command %s names exists, with flags it takes', (path) => {
  const named = [...read(path).matchAll(/(?:`|^ *)zodac ([a-z][^`\n]*)/gm)].map((match) => match[1] ?? '')
  if (path !== 'agents/property-reader.md') expect(named).not.toEqual([])
  for (const text of named) {
    const command = Object.keys(COMMANDS).find((name) => text === name || text.startsWith(`${name} `))
    expect(command, `zodac ${text}`).toBeDefined()
    for (const flag of text.match(/--[a-z]+/g) ?? []) expect(COMMANDS[command ?? ''], `zodac ${text}`).toContain(flag)
  }
})

test.each(PROMPTS)('%s names no command but zodac', (path) => {
  expect(read(path)).not.toMatch(/(?:`|^ *)(?:make|pnpm|npm|npx|lake|lean|git|node) /m)
})

test('ENFORCE.md changes nothing without a person, and names no single agent tool', () => {
  const text = read('ENFORCE.md')
  expect(text).toContain('Wait for confirmation.')
  expect(text).toContain('Do not implement it without the confirmation.')
  expect(text).not.toMatch(/claude|cursor|copilot|codex|PreToolUse/i)
})

test('the command runs its steps in order', () => {
  const steps = ['zodac test', 'zodac property show', 'property-breaker', 'zodac property examples', '--answers', 'zodac property approve']
  const body = read('commands/property.md').split('## Step 1')[1] ?? ''
  const places = steps.map((step) => body.indexOf(step))
  expect(places).not.toContain(-1)
  expect(places).toEqual([...places].sort((a, b) => a - b))
  expect(read('commands/property.md').match(/^## Step \d/gm)).toHaveLength(7)
})
