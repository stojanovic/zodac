import { spawn } from 'node:child_process'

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
export const runLake = (cwd: string, args: readonly string[]): Promise<LakeRun> => runProgram('lake', args, { cwd })
