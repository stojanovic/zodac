import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import type { Command } from './args.ts'
import { type Config, checkImportOrder, compileOptions } from './config.ts'
import { astPath, modulePath, runLake } from './lake.ts'

/** Without `project`, the single-file form: the source root is the working directory and nothing can be imported. */
export async function compile(command: Extract<Command, { command: 'compile' }>, project?: Config): Promise<number> {
  // Loaded here, not at the top: the frontend pulls in the TypeScript compiler, which verify and help never need.
  const { compileFile, formatDiagnostic } = await import('@zodac/frontend')
  const result = compileFile(command.file, compileOptions(project))
  if (!result.ok) {
    for (const d of result.diagnostics) process.stderr.write(formatDiagnostic(d) + '\n')
    return 1
  }
  if (project !== undefined) checkImportOrder(project, command.module, result.module)
  const out = resolve(command.out)
  const astFile = join(out, astPath(command.module))
  await mkdir(dirname(astFile), { recursive: true })
  await writeFile(astFile, JSON.stringify(result.module, null, 2) + '\n')
  const translate = await runLake(resolve(command.leanProject), ['exe', 'translate', astFile, command.module, out])
  if (translate.code !== 0) {
    process.stderr.write(translate.stderr)
    throw new Error(`translate failed (exit ${translate.code})`)
  }
  const base = modulePath(command.module)
  const generated = [`${base}.lean`, `${base}/Equiv.lean`].map((f) => join(out, f))
  const missing = generated.filter((f) => !existsSync(f))
  if (missing.length > 0) throw new Error(`translate exited 0 but did not write ${missing.join(', ')}`)
  return 0
}
