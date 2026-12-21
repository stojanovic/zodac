import path from 'node:path'
import ts from 'typescript'

export { ts }

export type TscDiagnostic = { readonly line: number; readonly column: number; readonly message: string }

export type Checked = {
  readonly sourceFile: ts.SourceFile
  diagnostics(): readonly TscDiagnostic[]
  isBigInt(node: ts.Node): boolean
}

const BIGINT_FLAGS = ts.TypeFlags.BigInt | ts.TypeFlags.BigIntLiteral

export function openFile(file: string): Checked {
  const resolved = path.resolve(file)
  // The program follows the file's imports, so the types of other theorem files resolve; they are named by their real extension.
  const program = ts.createProgram([resolved], {
    strict: true,
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    allowImportingTsExtensions: true,
    noEmit: true,
    lib: ['lib.es2023.d.ts'],
    types: [],
    skipLibCheck: true,
  })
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
