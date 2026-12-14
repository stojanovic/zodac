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
