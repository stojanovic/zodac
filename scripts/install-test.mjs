#!/usr/bin/env node
// Installs Zodac into an empty project and checks what an adopter needs, on Linux and macOS.
// Everything it writes, the signing key too, is in one temporary directory. --keep leaves that directory in place.
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve, sep } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { parseArgs } from 'node:util'

const ROOT = resolve(import.meta.dirname, '..')
const CONFIG = 'zodac.config.json'
const PROPERTY = 'Shop.total_nonneg'
const REGISTRY = 'lean/Shop/Properties.registry.json'
const EXAMPLE = 'src/total.theorem.ts'
const INIT_FILES = [
  'lean/lakefile.toml',
  EXAMPLE,
  'ZODAC.md',
  '.claude/agents/property-breaker.md',
  '.claude/agents/property-reader.md',
  '.claude/agents/property-writer.md',
  '.claude/commands/property.md',
  '.claude/commands/property-holes.md',
  '.claude/hooks/property-guard.mjs',
]

/** The files in a Markdown text, by the name behind the language of each code block. */
const filesIn = (markdown) => new Map([...markdown.matchAll(/^```\w+ (\S+)\n([\s\S]*?)^```$/gm)].map(([, name, text]) => [name, text]))

/** The page a new user follows. Its files are the ones used here, so it cannot go out of date. */
const GUIDE = filesIn(readFileSync(join(ROOT, 'docs/getting-started.md'), 'utf8'))
const PROPERTIES = GUIDE.get('lean/Shop/Properties.lean')

const DUE = `import { addMonths, type Day } from '@zodacjs/stdlib'

export function dueOn(sent: Day): Day {
  return addMonths(sent, 1n)
}
`

// Inside a git hook these point at another repository.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))

const { values: options } = parseArgs({ options: { keep: { type: 'boolean', default: false } } })

const temp = mkdtempSync(join(tmpdir(), 'zodac-install-'))
process.on('exit', () => {
  if (options.keep) console.log(`kept ${temp}`)
  else rmSync(temp, { recursive: true, force: true, maxRetries: 5 })
})
for (const [signal, code] of Object.entries({ SIGHUP: 129, SIGINT: 130, SIGTERM: 143 })) process.on(signal, () => process.exit(code))

const project = join(temp, 'project')
const key = join(temp, 'key')
const inProject = (path) => join(project, path)
const read = (path) => readFileSync(inProject(path), 'utf8')
const write = (path, text) => writeFileSync(inProject(path), text)
const writeJson = (path, value) => write(path, `${JSON.stringify(value, null, 2)}\n`)

class Failure extends Error {}

function fail(reason, { command, code, output }) {
  throw new Failure(`${reason}\ncommand: ${command}\nexit code: ${code}\noutput:\n${output}`)
}

/** Fails unless the command ends with `exit` and its output has every text or pattern in `shows`. */
function run([program, ...args], { exit = 0, shows = [], cwd = project, env = ENV, input } = {}) {
  const { status, signal, stdout, stderr, error } = spawnSync(program, args, { cwd, env, input, encoding: 'utf8', maxBuffer: 1 << 28 })
  const output = [stdout, stderr, error?.message].filter(Boolean).join('\n')
  const result = { command: [program, ...args].join(' '), code: status ?? signal ?? 'none', output, stdout }
  if (error !== undefined || status !== exit) fail(`expected exit code ${exit}`, result)
  for (const wanted of shows) {
    const found = wanted instanceof RegExp ? wanted.test(output) : output.includes(wanted)
    if (!found) fail(`expected the output to have ${wanted}`, result)
  }
  return result
}

const zodacCommand = (args) => [inProject('node_modules/.bin/zodac'), ...args]
const zodac = (args, expected) => run(zodacCommand([...args, '--config', CONFIG]), expected)
const verify = (expected) => zodac(['verify'], expected)

async function check(name, action) {
  // A signal that came during the last command is handled here, as spawnSync blocks the event loop.
  await setImmediate()
  try {
    action()
  } catch (error) {
    throw new Failure(`FAILED ${name}\n${error instanceof Failure ? error.message : error.stack}`)
  }
  console.log(`ok ${name}`)
}

function commit(message) {
  const identity = ['-c', 'user.name=install-test', '-c', 'user.email=install-test@example.invalid', '-c', 'commit.gpgsign=false']
  run(['git', 'add', '--all'])
  run(['git', ...identity, 'commit', '--quiet', '-m', message])
}

/** The text of every file in the project, by path, without what npm installed. */
function projectFiles() {
  const installed = inProject('node_modules') + sep
  const paths = readdirSync(project, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => !path.startsWith(installed))
  return new Map(paths.map((path) => [path, readFileSync(path, 'utf8')]))
}

/** The command, run in a simulated terminal, as an approval asks a person. */
function inTerminal(words) {
  if (process.platform === 'darwin') return ['script', '-q', '/dev/null', ...words]
  return ['script', '-qec', words.join(' '), '/dev/null']
}

// Links count even when their target is gone, as Zodac also sees those.
const holds = (dir, name) => lstatSync(join(dir, name), { throwIfNoEntry: false }) !== undefined

function onPath(name) {
  const dir = (ENV.PATH ?? '').split(delimiter).find((entry) => entry !== '' && existsSync(join(entry, name)))
  if (dir === undefined) throw new Failure(`there is no ${name} on the PATH`)
  return resolve(dir, name)
}

function pathWithOneNode() {
  const dir = join(temp, 'bin')
  mkdirSync(dir)
  symlinkSync(process.execPath, join(dir, 'node'))
  for (const name of ['git', 'lake']) symlinkSync(onPath(name), join(dir, name))
  return [dir, ...['/usr/bin', '/bin'].filter((system) => !holds(system, 'node22'))].join(delimiter)
}

async function main() {
  // On Linux `script` takes the approve command as one string, which a shell splits.
  if (process.platform !== 'darwin' && /[^\w@%+=:,./-]/.test(temp)) {
    throw new Failure(`${temp} has a space or another character a shell would read: set TMPDIR to a directory without one`)
  }

  let packages = []
  await check('pack', () => {
    const packed = run([process.execPath, 'scripts/pack.mjs', '--out', join(temp, 'packages'), '--lean-url', `file://${ROOT}`], { cwd: ROOT })
    packages = packed.stdout.trim().split('\n')
    if (packages.length !== 3 || !packages.every((path) => path.endsWith('.tgz') && existsSync(path))) fail('expected the paths of three .tgz files', packed)
  })

  await check('install', () => {
    mkdirSync(project)
    writeJson('package.json', { name: 'trial', private: true, type: 'module' })
    const { version } = JSON.parse(readFileSync(join(ROOT, 'node_modules/oxlint/package.json'), 'utf8'))
    run(['npm', 'install', '--save-exact', ...packages, `oxlint@${version}`])
  })

  await check('init', () => {
    const result = run(zodacCommand(['init']))
    const missing = INIT_FILES.filter((path) => !existsSync(inProject(path)))
    if (missing.length > 0) fail(`expected init to write ${missing.join(', ')}`, result)
    if (read(EXAMPLE) !== GUIDE.get(EXAMPLE)) fail(`expected ${EXAMPLE} as docs/getting-started.md shows it`, result)
    // As the page says to run it.
    run(['npm', 'pkg', 'set', 'scripts.zodac=zodac'])
    run(['npm', 'run', 'zodac', '--', '--version'], { shows: [JSON.parse(read('node_modules/@zodacjs/cli/package.json')).version] })
  })

  await check('init again replaces nothing', () => {
    // The project's own change: a line break means nothing in any of them.
    for (const path of INIT_FILES) appendFileSync(inProject(path), '\n')
    const before = projectFiles()
    const result = run(zodacCommand(['init']))
    const after = projectFiles()
    const replaced = [...before.keys()].filter((path) => after.get(path) !== before.get(path))
    if (replaced.length > 0) fail(`expected init to keep ${replaced.join(', ')}`, result)
  })

  await check('compile', () => zodac(['compile']))
  await check('verify', () => verify({ shows: ['translation proven     1/1'] }))
  await check('drt', () => {
    zodac(['drt', '--runs', '200'], { shows: ['total: 200 cases agree'] })
    const hasNode22 = (ENV.PATH ?? '').split(delimiter).some((dir) => holds(dir, 'node22'))
    verify({ shows: [hasNode22 ? /200 cases, Node v\S+ and v22\S+$/m : /200 cases, Node v\S+$/m] })
  })

  await check('verify needs a git repository for a property', () => {
    write('lean/Shop/Properties.lean', PROPERTIES)
    write(REGISTRY, GUIDE.get(REGISTRY))
    writeJson(CONFIG, { ...JSON.parse(read(CONFIG)), ...JSON.parse(GUIDE.get(CONFIG)) })
    verify({ exit: 2, shows: ['there is no git repository'] })
  })

  await check('key and first commit', () => {
    run(['ssh-keygen', '-q', '-t', 'ed25519', '-N', '', '-C', 'install-test', '-f', key])
    const [type, data] = readFileSync(`${key}.pub`, 'utf8').split(' ')
    write('approvers', `install-test namespaces="property-approval" ${type} ${data}\n`)
    run(['git', 'init', '--quiet', '-b', 'main'])
    commit('Add the project')
  })

  await check('test', () => zodac(['test'], { shows: [`${PROPERTY}: passed on`] }))
  await check('mutate', () => zodac(['mutate'], { shows: [/[1-9]\d* of \d+ killed/, /survivor .*- -> \+/] }))
  await check('property show', () => zodac(['property', 'show', PROPERTY]))
  await check('property examples', () => {
    const result = zodac(['property', 'examples', PROPERTY])
    try {
      JSON.parse(result.stdout)
    } catch (error) {
      fail(`expected JSON: ${error.message}`, result)
    }
  })

  await check('verify awaits the approval', () => verify({ exit: 1, shows: ['awaits approval'] }))
  await check('property approve', () => {
    const words = zodacCommand(['property', 'approve', PROPERTY, '--config', CONFIG, '--key', key])
    run(inTerminal(words), { input: 'yes\n' })
  })
  await check('verify accepts the approval', () => {
    commit('Approve the property')
    verify({ shows: ['1 approved, 0 awaiting'] })
  })

  await check('lint', () => {
    const blocks = filesIn(read('node_modules/@zodacjs/lint/README.md'))
    for (const name of ['oxlint.config.ts', 'check.theorem.ts']) {
      if (!blocks.has(name)) throw new Failure(`the README of @zodacjs/lint has no code block named ${name}`)
      write(name, blocks.get(name))
    }
    run([inProject('node_modules/.bin/oxlint'), 'check.theorem.ts'], { exit: 1, shows: ['S101', 'S107'] })
    rmSync(inProject('check.theorem.ts'))
  })

  await check('guard', () => {
    const edit = { file_path: inProject(REGISTRY), old_string: 'never negative', new_string: 'always positive' }
    // The reason too, as the guard also denies whatever it cannot read.
    run([process.execPath, '.claude/hooks/property-guard.mjs'], {
      input: JSON.stringify({ tool_name: 'Edit', tool_input: edit, cwd: project }),
      shows: ['"permissionDecision":"deny"', 'is a property registry'],
    })
  })

  await check('verify refuses a library that hides one of its own', () => {
    const lakefile = read('lean/lakefile.toml')
    write('lean/lakefile.toml', `${lakefile}\n[[lean_lib]]\nname = "Codec"\nglobs = ["Codec.*"]\n`)
    mkdirSync(inProject('lean/Codec'))
    write('lean/Codec/Mine.lean', 'def mine := 1\n')
    verify({ exit: 2, shows: [/has a Lean library .*\bCodec\b/] })
    write('lean/lakefile.toml', lakefile)
    rmSync(inProject('lean/Codec'), { recursive: true })
  })

  await check('a program of the project does not replace the checker', () => {
    const lakefile = read('lean/lakefile.toml')
    write('lean/lakefile.toml', `${lakefile}\n[[lean_exe]]\nname = "zodac-lean"\nroot = "Impostor"\n`)
    write('lean/Impostor.lean', 'def main : IO Unit := IO.println "impostor"\n')
    verify({ shows: ['translation proven     1/1'] })
    write('lean/lakefile.toml', lakefile)
    rmSync(inProject('lean/Impostor.lean'))
  })

  await check('verify refuses another build file for its own programs', () => {
    const manifest = read('lean/lake-manifest.json')
    const lakefile = read('lean/.lake/packages/zodac/lean/lakefile.toml')
    write('lean/other.toml', lakefile)
    write('lean/lake-manifest.json', manifest.replace('"lakefile.toml"', '"../../../../other.toml"'))
    verify({ exit: 2, shows: ['from its own lakefile.toml'] })
    write('lean/lake-manifest.json', manifest)
    rmSync(inProject('lean/other.toml'))
  })

  await check('verify refuses changed Lean code of its own', () => {
    const core = 'lean/.lake/packages/zodac/lean/Semantics/Core.lean'
    const text = read(core)
    write(core, `${text}\n-- changed\n`)
    verify({ exit: 2, shows: ['is not the one Zodac'] })
    write(core, text)
  })
  await check('verify accepts the project again', () => verify())

  await check('drt with one Node', () => {
    const env = { ...ENV, PATH: pathWithOneNode() }
    zodac(['drt', '--runs', '200'], { env, shows: ['there is no node22 on the PATH'] })
    verify({ shows: [/200 cases, Node v\S+$/m] })
  })

  await check('a file that uses the calendar', () => {
    write('src/due.theorem.ts', DUE)
    const config = JSON.parse(read(CONFIG))
    writeJson(CONFIG, { ...config, modules: [...config.modules, { file: 'src/due.theorem.ts', module: 'Shop.Due', mustProve: true }] })
    zodac(['compile'])
    zodac(['drt', '--runs', '200'], { shows: ['Shop.Due'] })
    verify({ shows: ['Shop.Due'] })
  })
}

try {
  await main()
} catch (error) {
  console.error(error instanceof Failure ? error.message : error)
  process.exitCode = 1
}
