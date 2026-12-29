import { spawn } from 'node:child_process'
import { Readable } from 'node:stream'
import { encode, fromJson, toJson, type Value } from '@zodacjs/codec'

/** With `then`, the function's result is a function value, applied to each argument list in turn. */
export type Call = { readonly function: string; readonly args: readonly Value[]; readonly then?: readonly (readonly Value[])[] }

export type Outcome = { readonly kind: 'ok'; readonly value: string } | { readonly kind: 'error'; readonly message: string }

export type NodeName = 'node' | 'node22'

const STDERR_TAIL = 4000
const CHUNK_CALLS = 200

// A function whose work grows with an argument (a range over a 2^70 bound) never answers; a hang reports nothing, so
// the process is killed and the run fails instead. The limit is on the wait for each reply, not on the whole batch,
// which can hold hundreds of thousands of calls; the first reply also waits for startup, which may build drt-eval.
const FIRST_REPLY_MS = 600_000
const NEXT_REPLY_MS = 120_000

export function requestLine(call: Call): string {
  const encoded = (values: readonly Value[]) => values.map((value) => toJson(value))
  const request = { function: call.function, args: encoded(call.args) }
  return JSON.stringify(call.then === undefined ? request : { ...request, then: call.then.map(encoded) })
}

// In chunks, because the requests of a large run together are longer than the longest string Node allows.
function* requestChunks(calls: readonly Call[]): Generator<string> {
  for (let start = 0; start < calls.length; start += CHUNK_CALLS) {
    yield calls
      .slice(start, start + CHUNK_CALLS)
      .map((call) => `${requestLine(call)}\n`)
      .join('')
  }
}

export function parseReply(line: string): Outcome {
  const reply: unknown = JSON.parse(line)
  if (typeof reply !== 'object' || reply === null || Array.isArray(reply)) throw new Error(`reply is not an object: ${line}`)
  const keys = Object.keys(reply)
  if (keys.length === 1 && 'ok' in reply) return { kind: 'ok', value: encode(fromJson(reply.ok)) }
  if (keys.length === 1 && 'error' in reply && typeof reply.error === 'string') return { kind: 'error', message: reply.error }
  throw new Error(`reply is neither {"ok": <value>} nor {"error": <string>}: ${line}`)
}

function outcomes(label: string, stdout: string, expected: number): readonly Outcome[] {
  const lines = stdout.split('\n')
  if (lines.pop() !== '') throw new Error(`${label} did not end its last reply with a newline`)
  if (lines.length !== expected) throw new Error(`${label} gave ${lines.length} replies for ${expected} calls`)
  return lines.map((line) => parseReply(line))
}

export type Exchange = {
  readonly label: string
  readonly command: string
  readonly args: readonly string[]
  readonly cwd?: string
  readonly calls: readonly Call[]
  readonly timeoutMs?: number
}

/** Writes every call as a request line to one process and reads one reply per call. */
export function exchange(options: Exchange): Promise<readonly Outcome[]> {
  return new Promise((done, fail) => {
    const child = spawn(options.command, options.args, { cwd: options.cwd, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let timer: NodeJS.Timeout | undefined
    const wait = (limit: number) => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const answered = stdout.split('\n').length - 1
        const pending = options.calls[answered]
        child.kill('SIGKILL')
        const at = pending === undefined ? '' : `; the pending call was ${requestLine(pending)}`
        fail(new Error(`${options.label} gave no reply for ${limit} ms after ${answered} of ${options.calls.length} calls${at}`))
      }, limit)
    }
    wait(options.timeoutMs ?? FIRST_REPLY_MS)
    child.on('close', () => clearTimeout(timer))
    // Decoded as streams, so a UTF-8 character split across two chunks stays whole.
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk
      if (chunk.includes('\n')) wait(options.timeoutMs ?? NEXT_REPLY_MS)
    })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk))
    child.on('error', fail)
    // A write error means the process stopped reading; its exit code and stderr, reported on close, say why.
    child.stdin.on('error', () => {})
    child.on('close', (code) => {
      if (code !== 0) return fail(new Error(`${options.label} exited with ${code}: ${stderr.slice(-STDERR_TAIL)}`))
      try {
        done(outcomes(options.label, stdout, options.calls.length))
      } catch (error) {
        fail(error)
      }
    })
    Readable.from(requestChunks(options.calls)).on('error', fail).pipe(child.stdin)
  })
}
