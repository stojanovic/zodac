import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { leanProgramFile, toolProject } from '@zodacjs/properties/lean-project'

export { LEAN_PROGRAM } from '@zodacjs/properties/lean-project'

// `Golden.Purchase` becomes `Golden/Purchase`; lean/Translate/Render.lean's `modulePath` follows the same rule.
export function modulePath(module: string): string {
  return module.replaceAll('.', '/')
}

// The AST JSON's path inside a Lean project, next to the generated files.
export function astPath(module: string): string {
  return `${modulePath(module)}.ast.json`
}

export type LakeRun = { readonly code: number | null; readonly stdout: string; readonly stderr: string }

/** Whether every target built. A build that was killed says nothing about its targets, so it throws. */
export async function lakeBuild(lean: string, targets: readonly string[]): Promise<{ readonly ok: boolean; readonly log: string }> {
  const run = await runLake(lean, ['build', ...targets])
  if (run.code === null) throw new Error('lake build was killed before it finished')
  return { ok: run.code === 0, log: run.stdout + run.stderr }
}

export const lastLines = (log: string): string => log.trimEnd().split('\n').slice(-40).join('\n')

/** The modules Lake blames for a failed build. */
export const blamed = (log: string): readonly string[] => [...log.matchAll(/^- (\S+)$/gm)].map(([, module = '']) => module)

export type LeanError = { readonly line: number; readonly message: string }

/** The errors a build log has for one Lean file, with the first line of each message. */
export const errorsIn = (log: string, file: string): readonly LeanError[] =>
  [...log.matchAll(/^error: (.+?\.lean):(\d+):\d+: (.*)$/gm)].flatMap(([, path, line, message = '']) =>
    path === file ? [{ line: Number(line), message }] : [],
  )

/** After `timeout` milliseconds the program is killed, and the run's code is null. */
type RunOptions = { readonly cwd: string; readonly env?: NodeJS.ProcessEnv; readonly timeout?: number }

export function runProgram(file: string, args: readonly string[], options: RunOptions): Promise<LakeRun> {
  return new Promise((done, fail) => {
    const child = spawn(file, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk))
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk))
    child.on('error', fail)
    child.on('close', (code) => done({ code, stdout, stderr }))
  })
}

/** Zodac's own program needs its package, as in `@zodac/zodac-lean`: Lake prefers a program of the project with the same name. */
export async function runLake(cwd: string, args: readonly string[]): Promise<LakeRun> {
  const stop = isBuilt(cwd) ? () => {} : reportFirstRun()
  try {
    return await runProgram('lake', args, { cwd })
  } catch (error) {
    // A working directory that is gone gives ENOENT too.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || !existsSync(cwd)) throw error
    throw new Error(NO_LEAN, { cause: error })
  } finally {
    stop()
  }
}

const NO_LEAN = `Lean is not installed, or this shell does not find it: there is no 'lake' on the PATH.
Install elan, Lean's version manager, which downloads the version that Zodac needs:
  curl -sSf https://elan.lean-lang.org/elan-init.sh | sh
Then open a new terminal, or run:
  source ~/.elan/env
Other ways to install it: https://lean-lang.org/install/`

function isBuilt(lean: string): boolean {
  try {
    return existsSync(leanProgramFile(toolProject(lean).dir))
  } catch {
    // A manifest that cannot be read is reported by what reads it next.
    return false
  }
}

const QUIET_MS = 3000
const EVERY_MS = 30_000
let isAnnounced = false

/** The first run can take minutes in which Lake prints nothing here. Says so once it takes long, until the result is called. */
function reportFirstRun(): () => void {
  const started = performance.now()
  const tell = () => {
    const seconds = Math.round((performance.now() - started) / 1000)
    process.stderr.write(isAnnounced ? `still working, ${seconds} s\n` : `${FIRST_RUN}\n`)
    isAnnounced = true
  }
  let every: NodeJS.Timeout | undefined
  const first = setTimeout(() => {
    tell()
    every = setInterval(tell, EVERY_MS)
  }, QUIET_MS)
  return () => {
    clearTimeout(first)
    clearInterval(every)
  }
}

const FIRST_RUN = `The first run downloads Lean, about 3 GB on disk, when it is not there, and builds Zodac's Lean code. This can take several minutes.`
