import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { toJson, type Value } from '@zodacjs/codec'
import type { AstExpr, AstModule, AstType, AstTypeDecl } from '@zodacjs/frontend'
import { leanProgramFile, toolProject } from './lean-project.ts'

/** A hypothesis or a term as `property-run describe` prints it: the AST's expressions and two kinds of its own. */
export type Term = AstExpr | { readonly kind: 'perm'; readonly left: Term; readonly right: Term } | { readonly kind: 'other'; readonly text: string }

export type BinderType = AstType | { readonly kind: 'nat' }

export type Spec = {
  readonly binders: readonly { readonly name: string; readonly type: BinderType }[]
  readonly hypotheses: readonly Term[]
  readonly types: readonly AstTypeDecl[]
}

/** Without a `spec`, the statement cannot be evaluated and `reason` says why. */
export type Described = { readonly theorem: string; readonly statement?: string; readonly spec?: Spec; readonly reason?: string }

export type Counterexample = { readonly input: unknown; readonly conjunct: string; readonly sides: string }

export type Case = {
  readonly outcome: 'held' | 'failed' | 'no-premise' | 'invalid'
  readonly conjunct?: string
  readonly hypothesis?: string
  readonly sides?: string
  /** Of a held case: every conjunct the input reached, in the order of the statement. */
  readonly parts?: readonly { readonly conjunct: string; readonly sides: string }[]
}

export type Tested = {
  readonly theorem: string
  /** `untested`: no input was judged. */
  readonly status: 'tested' | 'untested' | 'untestable' | 'timeout'
  readonly reason?: string
  /** The input whose evaluation passed the time limit. */
  readonly input?: unknown
  readonly inputs: number
  readonly held: number
  readonly failed: number
  /** Inputs that met every hypothesis but the premise of no conjunct. */
  readonly noPremise: number
  /** Inputs Lean could not read, such as a value a brand's check refuses. */
  readonly invalid: number
  readonly firstInvalid?: string
  /** `firstUnmet` counts the inputs for which this hypothesis was the first one not met. */
  readonly hypotheses: readonly { readonly text: string; readonly firstUnmet: number }[]
  readonly conjuncts: readonly { readonly text: string; readonly reached: number }[]
  readonly derivedInstances: readonly string[]
  readonly compileUs: number
  readonly runUs: number
  readonly counterexample?: Counterexample
  /** One per input, in order, when `each` was asked for. */
  readonly cases?: readonly Case[]
}

/** Argument lists by the theorem's short name. */
export type Requests = ReadonlyMap<string, readonly (readonly Value[])[]>

export type Mutant = {
  readonly id: string
  readonly module: string
  readonly ast: AstModule
  /** The changed function: only theorems that reach it, or one of `types`, are evaluated. */
  readonly fn?: string
  /** The types changed with it, by short name. */
  readonly types?: readonly string[]
  /** Inputs evaluated after the job's. Asked for when its process starts, so those of every mutant are never in memory together. */
  readonly requests?: () => Promise<Requests>
}

export type MutantResult = {
  readonly mutant: string
  readonly status: 'invalid' | 'killed' | 'survived' | 'timeout' | 'untested'
  readonly reason?: string
  readonly ms?: number
  readonly elabMs?: number
  readonly tested?: number
  readonly evaluated?: readonly string[]
  readonly unaffected?: readonly string[]
  readonly skipped?: readonly { readonly theorem: string; readonly reason: string }[]
  /** `kernel` is what kernel reduction says of the statement at the input: false confirms the kill, null is stuck. */
  readonly kills?: readonly (Counterexample & { readonly theorem: string; readonly kernel: boolean | null })[]
  readonly theorem?: string
  readonly input?: unknown
}

type Target = {
  /** The Lean project directory. */
  readonly lean: string
  readonly module: string
}

const LOAD_ERROR = 2
const TIMED_OUT = 3
const BATCH = 200

type Ended = { readonly code: number | string | null; readonly stdout: string; readonly stderr: string }

function program(lean: string) {
  const cwd = path.resolve(lean)
  const { dir, leanPath } = toolProject(cwd)
  const env = { ...process.env, LEAN_PATH: leanPath }
  return { file: leanProgramFile(dir), options: { cwd, env } }
}

function invoke(lean: string, args: readonly string[]): Ended {
  const { file, options } = program(lean)
  const ended = spawnSync(file, ['property-run', ...args], { ...options, encoding: 'utf8', maxBuffer: 2 ** 30 })
  if (ended.error !== undefined) throw new Error(`property-run ${args[0]}: ${ended.error.message}`)
  return { code: ended.status ?? ended.signal, stdout: ended.stdout, stderr: ended.stderr }
}

// Only a line break ends a line: a process that died can leave its last one cut off.
function lines<T>(stdout: string): T[] {
  return stdout
    .slice(0, stdout.lastIndexOf('\n') + 1)
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as T)
}

function requestLines(requests: Requests, each: boolean): string {
  return [...requests]
    .map(([theorem, inputs]) => `${JSON.stringify({ theorem, inputs: inputs.map((args) => args.map(toJson)), ...(each ? { each } : {}) })}\n`)
    .join('')
}

const temporaryDirectory = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'property-run-'))

/** Every public theorem of the module, with what its inputs are drawn from. */
export function describe({ lean, module }: Target): readonly Described[] {
  const ended = invoke(lean, ['describe', module])
  if (ended.code !== 0) throw new Error(`property-run describe ${module} exited with ${ended.code}: ${ended.stderr}`)
  return lines(ended.stdout)
}

/** A process that ran out of stack or memory, not one that says what is wrong. */
const isCrash = (code: Ended['code']): boolean => typeof code === 'string' || (code !== null && code > 128)

// Lean says why it stopped in the first line. A stack trace of many lines can follow.
const lastWords = (stderr: string): string => (stderr.trim().split('\n', 1)[0] ?? '').slice(0, 200)

const crashed = (theorem: string, inputs: number, { code, stderr }: Ended): Tested => ({
  theorem,
  status: 'untestable',
  reason: `Lean ended with ${code} while evaluating it: ${lastWords(stderr)}`,
  inputs,
  held: 0,
  failed: 0,
  noPremise: 0,
  invalid: 0,
  hypotheses: [],
  conjuncts: [],
  derivedInstances: [],
  compileUs: 0,
  runUs: 0,
})

/**
 * One result per requested theorem, in the order of `requests`. A theorem that passes the time limit or crashes ends the
 * Lean process, so the theorems after it run in a new one.
 */
export function run({ lean, module, requests, each = false }: Target & { readonly requests: Requests; readonly each?: boolean }): readonly Tested[] {
  const directory = temporaryDirectory()
  const file = path.join(directory, 'requests.jsonl')
  const theorems = [...requests.keys()]
  const results: Tested[] = []
  try {
    while (results.length < theorems.length) {
      const rest = new Map([...requests].slice(results.length))
      fs.writeFileSync(file, requestLines(rest, each))
      const ended = invoke(lean, ['run', module, file])
      const { code } = ended
      const answered = lines<Tested>(ended.stdout)
      const unanswered = isCrash(code) ? [...rest][answered.length] : undefined
      if (code !== 0 && code !== TIMED_OUT && unanswered === undefined) throw new Error(`property-run run ${module} exited with ${code}: ${ended.stderr}`)
      if (unanswered !== undefined) answered.push(crashed(unanswered[0], unanswered[1].length, ended))
      const isComplete = code === 0 ? answered.length === rest.size : code !== TIMED_OUT || answered.at(-1)?.status === 'timeout'
      if (!isComplete || answered.some((result, k) => result.theorem !== theorems[results.length + k])) {
        throw new Error(`property-run run ${module} did not answer its requests in order: ${answered.length} of ${rest.size} results`)
      }
      results.push(...answered)
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
  return results
}

export type Job = {
  /** The Lean project directory. */
  readonly lean: string
  /** The covered modules in dependency order, each with its unchanged generated Lean file: absolute, or relative to `lean`. */
  readonly modules: readonly { readonly module: string; readonly file: string }[]
  readonly properties: { readonly module: string; readonly file: string }
  readonly requests: Requests
  /** Evaluate every theorem on every mutant instead of stopping at the first counterexample. */
  readonly all?: boolean
  /** Mutants per process, at least 1. */
  readonly batch?: number
  readonly mutants: readonly Mutant[]
}

/** One result per mutant, in order. A mutant that hangs or crashes its process is a `timeout`, and a new process takes the rest. */
export async function mutate(job: Job): Promise<readonly MutantResult[]> {
  const directory = temporaryDirectory()
  const inputs = path.join(directory, 'inputs.jsonl')
  const file = path.join(directory, 'job.json')
  const results: MutantResult[] = []
  try {
    fs.writeFileSync(inputs, requestLines(job.requests, false))
    while (results.length < job.mutants.length) {
      const batch = nextBatch(job, results.length)
      const mutants: object[] = []
      for (const [k, { requests, ...mutant }] of batch.entries()) {
        const own = path.join(directory, `inputs-${k}.jsonl`)
        if (requests !== undefined) fs.writeFileSync(own, requestLines(await requests(), false))
        mutants.push(requests === undefined ? mutant : { ...mutant, inputs: own })
      }
      fs.writeFileSync(file, JSON.stringify({ modules: job.modules, properties: job.properties, all: job.all ?? false, inputs, mutants }))
      const ended = await invokeAsync(job.lean, ['mutate', file])
      results.push(...resultsOf(batch, ended))
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
  return results
}

// One process per changed module: a second import in one process cannot map the toolchain at its address and copies it.
function nextBatch(job: Job, start: number): readonly Mutant[] {
  const rest = job.mutants.slice(start, start + Math.max(1, job.batch ?? BATCH))
  const other = rest.findIndex((mutant) => mutant.module !== rest[0]?.module)
  return other === -1 ? rest : rest.slice(0, other)
}

function resultsOf(batch: readonly Mutant[], { code, stdout, stderr }: Ended): readonly MutantResult[] {
  if (code === LOAD_ERROR) throw new Error(`property-run mutate exited with ${code}: ${stderr}`)
  const answered = lines<MutantResult>(stdout)
  const isComplete = code === 0 ? answered.length === batch.length : code !== TIMED_OUT || answered.at(-1)?.status === 'timeout'
  if (!isComplete || answered.some((result, k) => result.mutant !== batch[k]?.id)) {
    throw new Error(`property-run mutate did not answer its mutants in order: ${answered.length} of ${batch.length} results`)
  }
  const crashed = code === 0 || code === TIMED_OUT ? undefined : batch[answered.length]
  if (crashed === undefined) return answered
  return [...answered, { mutant: crashed.id, status: 'timeout', reason: `the process ended with ${code}: ${lastWords(stderr)}` }]
}

function invokeAsync(lean: string, args: readonly string[]): Promise<Ended> {
  return new Promise((resolve, reject) => {
    const { file, options } = program(lean)
    const child = spawn(file, ['property-run', ...args], options)
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk))
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk))
    child.on('error', reject)
    child.on('close', (code, signal) => resolve({ code: code ?? signal, stdout, stderr }))
  })
}
