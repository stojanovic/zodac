import { spawn } from 'node:child_process'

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

/** Zodac's own programs need their package, as in `@zodac/translate`: Lake prefers a program of the project with the same name. */
export function runLake(cwd: string, args: readonly string[]): Promise<LakeRun> {
  return new Promise((done, fail) => {
    const child = spawn('lake', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()))
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()))
    child.on('error', fail)
    child.on('close', (code) => done({ code, stdout, stderr }))
  })
}
