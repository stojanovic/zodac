import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { type AstModule, compileFile, type CompileResult } from '@zodac/frontend'
import ts from 'typescript'
import type { SourceModule } from './project.ts'

export type Operator = 'comparison' | 'arithmetic' | 'logical' | 'branch' | 'constant' | 'negate' | 'min-max'

/** One change to one source file: `to` replaces the characters from `start` to `end`. */
export type SourceMutant = {
  readonly operator: Operator
  /** Of the changed code: for a dropped condition, the condition and not the chain it was in. */
  readonly line: number
  readonly column: number
  /** The change in words. */
  readonly label: string
  readonly to: string
  readonly start: number
  readonly end: number
  /** The function the change is in. */
  readonly fn: string
}

/** `rejected` is the code and the reason of the frontend's first diagnostic. */
export type CompiledMutant = { readonly mutant: SourceMutant } & ({ readonly ast: AstModule } | { readonly rejected: string })

const COMPARISONS: Partial<Record<ts.SyntaxKind, readonly string[]>> = {
  [ts.SyntaxKind.LessThanToken]: ['<=', '>'],
  [ts.SyntaxKind.LessThanEqualsToken]: ['<', '>='],
  [ts.SyntaxKind.GreaterThanToken]: ['>=', '<'],
  [ts.SyntaxKind.GreaterThanEqualsToken]: ['>', '<='],
}
const ARITHMETIC: Partial<Record<ts.SyntaxKind, string>> = {
  [ts.SyntaxKind.PlusToken]: '-',
  [ts.SyntaxKind.MinusToken]: '+',
  [ts.SyntaxKind.AsteriskToken]: '+',
  [ts.SyntaxKind.SlashToken]: '*',
  [ts.SyntaxKind.PercentToken]: '/',
}

const isNullCheck = (node: ts.Node): boolean =>
  ts.isBinaryExpression(node) && (node.left.kind === ts.SyntaxKind.NullKeyword || node.right.kind === ts.SyntaxKind.NullKeyword)

/** Every mutant of one file, each a single edit. Null checks that narrow a type are left alone: TypeScript rejects their mutants. */
export function sourceMutants(file: string, text: string): readonly SourceMutant[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, true)
  const found: SourceMutant[] = []
  let fn = ''
  const add = (operator: Operator, node: ts.Node, change: { readonly to: string; readonly dropped?: ts.Node }) => {
    const { to, dropped } = change
    const { line, character } = source.getLineAndCharacterOfPosition((dropped ?? node).getStart(source))
    const shown = (of: string) => of.replaceAll(/\s+/g, ' ')
    const label = dropped === undefined ? `${shown(node.getText(source))} -> ${shown(to)}` : `drop ${shown(dropped.getText(source))}`
    found.push({ operator, line: line + 1, column: character + 1, label, to, start: node.getStart(source), end: node.getEnd(), fn })
  }
  const negated = (cond: ts.Expression) => {
    if (!isNullCheck(cond)) add('negate', cond, { to: `!(${cond.getText(source)})` })
  }
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isTypeAliasDeclaration(node)) return
    if (ts.isFunctionDeclaration(node)) fn = node.name?.text ?? ''
    if (ts.isBinaryExpression(node)) {
      const { kind } = node.operatorToken
      for (const to of COMPARISONS[kind] ?? []) add('comparison', node.operatorToken, { to })
      const arithmetic = ARITHMETIC[kind]
      if (arithmetic !== undefined) add('arithmetic', node.operatorToken, { to: arithmetic })
      if (kind === ts.SyntaxKind.AmpersandAmpersandToken || kind === ts.SyntaxKind.BarBarToken) {
        add('logical', node.operatorToken, { to: kind === ts.SyntaxKind.BarBarToken ? '&&' : '||' })
        add('branch', node, { to: node.left.getText(source), dropped: node.right })
        add('branch', node, { to: node.right.getText(source), dropped: node.left })
      }
    }
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) add('arithmetic', node, { to: node.operand.getText(source) })
    if (ts.isIfStatement(node)) {
      negated(node.expression)
      if (node.elseStatement === undefined && !isNullCheck(node.expression)) add('branch', node, { to: '', dropped: node })
    }
    if (ts.isConditionalExpression(node)) {
      negated(node.condition)
      add('branch', node, { to: `(${node.whenTrue.getText(source)})`, dropped: node.whenFalse })
      add('branch', node, { to: `(${node.whenFalse.getText(source)})`, dropped: node.whenTrue })
    }
    if (ts.isBigIntLiteral(node)) {
      const value = BigInt(node.text.slice(0, -1))
      add('constant', node, { to: `${value + 1n}n` })
      if (value > 0n) add('constant', node, { to: `${value - 1n}n` })
    }
    if (node.kind === ts.SyntaxKind.TrueKeyword) add('constant', node, { to: 'false' })
    if (node.kind === ts.SyntaxKind.FalseKeyword) add('constant', node, { to: 'true' })
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (node.expression.text === 'min') add('min-max', node.expression, { to: 'max' })
      if (node.expression.text === 'max') add('min-max', node.expression, { to: 'min' })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

export function applied(text: string, mutant: SourceMutant): string {
  const changed = text.slice(0, mutant.start) + mutant.to + text.slice(mutant.end)
  if (mutant.operator !== 'min-max') return changed
  // On the line of the brace, so every other line keeps its number, and first, so a trailing comma stays valid.
  return changed.replace(/import\s*\{([^}]*)\}(?=\s*from\s*(['"])@zodac\/stdlib\2)/, (whole, names: string) =>
    names.split(',').some((name) => name.trim() === mutant.to) ? whole : `import { ${mutant.to},${names}}`,
  )
}

/**
 * Compiles each mutant of `module`, by default all of them, in a temporary copy of the sources: the originals are only
 * read. The unchanged copy must compile to the module's AST first, or a fault of the copy would pass for rejected mutants.
 */
export function compileMutants(modules: readonly SourceModule[], module: string, mutants?: readonly SourceMutant[]): readonly CompiledMutant[] {
  const target = modules.find((each) => each.module === module)
  if (target === undefined) throw new Error(`no configured module ${module}`)
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-mutants-'))
  try {
    for (const { file } of modules) copySource(path.resolve(file), temporary)
    const copy = path.join(temporary, path.resolve(target.file))
    const root = path.resolve(copy, ...target.ast.source.split('/').map(() => '..'))
    const original = fs.readFileSync(copy, 'utf8')
    const names = Object.fromEntries(modules.map((each) => [each.ast.source, each.module]))
    const compile = (text: string) => {
      fs.writeFileSync(copy, text)
      return compileFile(copy, { sourceRoot: root, modules: names })
    }
    const unchanged = compile(original)
    if (!unchanged.ok) throw new Error(`${target.file} does not compile: ${firstReason(unchanged)}`)
    if (JSON.stringify(unchanged.module) !== JSON.stringify(target.ast)) throw new Error(`${target.file} changed since it was compiled`)
    return (mutants ?? sourceMutants(target.file, original)).map((mutant) => {
      const result = compile(applied(original, mutant))
      return result.ok ? { mutant, ast: result.module } : { mutant, rejected: firstReason(result) }
    })
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true })
  }
}

// The copy keeps the file's whole absolute path, so each node_modules an import can resolve from has one place to be linked at.
function copySource(file: string, temporary: string): void {
  const copy = path.join(temporary, file)
  fs.mkdirSync(path.dirname(copy), { recursive: true })
  fs.writeFileSync(copy, fs.readFileSync(file))
  for (let directory = path.dirname(file); directory !== path.dirname(directory); directory = path.dirname(directory)) {
    const [packages, link] = [path.join(directory, 'node_modules'), path.join(temporary, directory, 'node_modules')]
    if (fs.existsSync(packages) && !fs.existsSync(link)) fs.symlinkSync(packages, link)
  }
}

function firstReason({ diagnostics: [first] }: Extract<CompileResult, { ok: false }>): string {
  return first === undefined ? 'the frontend gave no reason' : `${first.code}: ${first.reason}`
}
