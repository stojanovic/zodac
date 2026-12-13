import process from 'node:process'

// The whole of stdin as a string. `readFileSync(0)` looks equivalent but throws
// EAGAIN when the pipe is non-blocking and the writer has not finished, which
// turns a well-formed hook payload into "invalid JSON".
export async function readStdin() {
  let data = ''
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) data += chunk
  return data
}
