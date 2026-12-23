import path from 'node:path'
import ts from 'typescript'

export { ts }

export const TYPESCRIPT_VERSION = ts.version

export type TscDiagnostic = { readonly line: number; readonly column: number; readonly message: string }

export type Checked = {
  readonly sourceFile: ts.SourceFile
  diagnostics(): readonly TscDiagnostic[]
  isBigInt(node: ts.Node): boolean
}

const BIGINT_FLAGS = ts.TypeFlags.BigInt | ts.TypeFlags.BigIntLiteral

const OPTIONS: ts.CompilerOptions = {
  strict: true,
  target: ts.ScriptTarget.ES2023,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  allowImportingTsExtensions: true,
  noEmit: true,
  lib: ['lib.es2023.d.ts'],
  types: [],
  skipLibCheck: true,
}

const parsedLibraries = new Map<string, ts.SourceFile | undefined>()

/** Reads every file again for each program, except TypeScript's own library, which is most of the parsing and cannot change. */
function compilerHost(): ts.CompilerHost {
  const host = ts.createCompilerHost(OPTIONS)
  const libraries = host.getDefaultLibLocation?.()
  const parse = host.getSourceFile
  host.getSourceFile = (file, ...rest) => {
    if (libraries === undefined || path.dirname(file) !== path.normalize(libraries)) return parse(file, ...rest)
    if (!parsedLibraries.has(file)) parsedLibraries.set(file, parse(file, ...rest))
    return parsedLibraries.get(file)
  }
  return host
}

export function openFile(file: string): Checked {
  const resolved = path.resolve(file)
  // The program follows the file's imports, so the types of other theorem files resolve; they are named by their real extension.
  const program = ts.createProgram([resolved], OPTIONS, compilerHost())
  const checker = program.getTypeChecker()
  const parsed = program.getSourceFile(resolved)
  return {
    // A file that could not be read still yields a source file; the program's "file not found" error rejects it.
    sourceFile: parsed ?? ts.createSourceFile(resolved, '', ts.ScriptTarget.ES2023),
    diagnostics: () => ts.getPreEmitDiagnostics(program, parsed).map(toPosition),
    isBigInt: (node) => (checker.getTypeAtLocation(node).flags & BIGINT_FLAGS) !== 0,
  }
}

function toPosition(d: ts.Diagnostic): TscDiagnostic {
  const message = ts.flattenDiagnosticMessageText(d.messageText, '\n')
  if (d.file === undefined || d.start === undefined) return { line: 1, column: 1, message }
  const { line, character } = d.file.getLineAndCharacterOfPosition(d.start)
  return { line: line + 1, column: character + 1, message }
}
