import { statSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import type { Command } from './args.ts'
import { type Config, loadConfig } from './config.ts'
import { compileModules, renderModules, writeChanged, writeModules } from './generate.ts'
import { checkInstall, InstallError } from './install.ts'
import { currentLock, lockPath, renderLock } from './lock.ts'

const POLL_MS = 100

/** `seen` is the state of `files` before the pass read them, so a save during the pass shows as a change. */
type Pass = { readonly files: readonly string[]; readonly seen: string; readonly errors: number; readonly written: number }

/** The time, size and inode of each file: a save changes one of them, whether it writes in place or renames a new file over it. */
function stamps(files: readonly string[]): string {
  return files
    .map((file) => {
      const found = statSync(file, { throwIfNoEntry: false })
      return found === undefined ? 'missing' : `${found.mtimeMs} ${found.size} ${found.ino}`
    })
    .join('\n')
}

function shown(path: string): string {
  return relative(process.cwd(), path)
}

/** `checked` holds the Lean projects whose install passed the check, which is too slow to repeat on every save. */
type Watch = { readonly configFile: string; readonly print: (line: string) => void; readonly checked: Set<string> }

/** One pass over the project. A failure becomes a printed line and a count. Only a refused install ends the watch. */
async function pass({ configFile, print, checked }: Watch): Promise<Pass> {
  const configSeen = stamps([configFile])
  let config: Config
  try {
    config = await loadConfig(configFile)
  } catch (error) {
    print(`${shown(configFile)}:1:1 config: ${(error as Error).message}`)
    return { files: [configFile], seen: configSeen, errors: 1, written: 0 }
  }
  const files = [configFile, ...config.modules.map((m) => m.file)]
  const seen = [configSeen, stamps(files.slice(1))].join('\n')
  let errors = 0
  try {
    if (!checked.has(config.lean)) await checkInstall(config.lean)
    checked.add(config.lean)
    const { formatDiagnostic } = await import('@zodacjs/frontend')
    const { modules, diagnostics } = await compileModules(config)
    errors = diagnostics.length
    for (const d of diagnostics) print(formatDiagnostic({ ...d, file: shown(resolve(config.sourceRoot, d.file)) }))
    const generated = await renderModules(config, modules)
    const written = (await writeModules(config, generated)).map((path) => resolve(config.lean, path))
    // The lock covers the whole project, so a rejected module leaves it as it is.
    const lock = errors === 0 ? renderLock(await currentLock(config, generated)) : undefined
    const locked = lock !== undefined && (await writeChanged(lockPath(config), lock))
    if (locked) written.push(lockPath(config))
    for (const path of written) print(`wrote ${shown(path)}`)
    return { files, seen, errors, written: written.length }
  } catch (error) {
    if (error instanceof InstallError) throw error
    print(`${shown(configFile)}:1:1 tool: ${(error as Error).message}`)
    return { files, seen, errors: errors + 1, written: 0 }
  }
}

/**
 * Compiles on every save until it is interrupted. It polls: a container whose files are mounted from the host may
 * never receive their file events, and nothing reports that.
 */
export async function watchProject(command: Extract<Command, { action: 'watch' }>): Promise<number> {
  const configFile = resolve(command.config)
  // One line per message, so an editor's problem matcher and an agent can both split on newlines.
  const print = (line: string) => void process.stdout.write(line.replaceAll(/\s*\n\s*/g, ' ') + '\n')
  const checked = new Set<string>()
  for (;;) {
    const from = performance.now()
    print('watch: start')
    const { files, seen, errors, written } = await pass({ configFile, print, checked })
    print(`watch: done, ${errors} errors, ${written} files written, ${Math.round(performance.now() - from)} ms`)
    while (stamps(files) === seen) await new Promise((resume) => setTimeout(resume, POLL_MS))
    // An editor may save several files at once: wait until half an interval passes without a change.
    for (let last = ''; last !== stamps(files);) {
      last = stamps(files)
      await new Promise((resume) => setTimeout(resume, POLL_MS / 2))
    }
  }
}
