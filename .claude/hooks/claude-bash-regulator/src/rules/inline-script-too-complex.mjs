/*
 * Inline interpreter code that is too long to review in a permission prompt.
 *
 * `node -e "…"` / `python3 -c "…"` and friends carry a whole program inside one
 * shell token. The regulator cannot split that into segments the way it splits
 * `a && b`, so an inline script is opaque to every other rule in the list: it
 * is judged entirely on its first token. `node` and `python3` are in
 * `common-allowed-commands`, so without this rule a hundred-line inline program
 * would be ALLOWED, while the same program under bare `python` or
 * `perl` would fall through to a prompt showing an unreadable wall of code.
 * Both outcomes are wrong, and in opposite directions.
 *
 * So: redirect rather than judge. A script written to a file is reviewed
 * through the normal file-write path - readable, diffable, and re-runnable -
 * which is a strictly better review surface than a quoted shell argument.
 * `/tmp/claude-transient/` is the sanctioned home for these: the
 * `node-absolute-path` rule already exempts it by name.
 *
 * Short one-liners are left alone. `node -e "console.log(1)"` is
 * reviewable at a glance and forcing it through a file would be pure friction.
 * The threshold is about what a human can actually read in a prompt, not about
 * inline code being wrong.
 */

// A newline means the author was writing a program, not a one-liner - that is
// the strongest signal on its own. The character ceiling catches the
// single-line blob that chains twenty statements with semicolons.
const MAX_INLINE_CHARS = 300

// Interpreters that take a program as an argument. `sh`/`bash -c` are absent on
// purpose: `parse-command` recurses INTO those and evaluates the inner shell
// segments against the full ruleset, so they are already reviewed properly.
const INLINE_FLAGS = new Set(['-e', '--eval', '-c', '-p', '--print', '-E'])
const INTERPRETERS = new Set(['node', 'deno', 'bun', 'python', 'python3', 'perl', 'ruby', 'php'])

function inlineBody(tokens) {
  if (!INTERPRETERS.has(tokens[0])) return null
  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (typeof token !== 'string') continue
    // `--eval=<code>` and `-e<code>` are the same thing spelled differently.
    const joined = /^(--eval|--print)=([\s\S]+)$/.exec(token)
    if (joined) return joined[2]
    if (INLINE_FLAGS.has(token)) return typeof tokens[i + 1] === 'string' ? tokens[i + 1] : null
    if (/^-[ecpE].+/.test(token)) return token.slice(2)
  }
  return null
}

function isTooComplex(body) {
  if (body === null) return false
  return body.includes('\n') || body.length > MAX_INLINE_CHARS
}

const inlineScriptTooComplexRule = {
  id: 'inline-script-too-complex',
  decision: 'deny',
  reason:
    'This inline script is too long to review in a permission prompt. Write it to a file and run the file instead: ' +
    '`Write` it to /tmp/claude-transient/<name>.mjs (or .py), then run `node /tmp/claude-transient/<name>.mjs`. ' +
    'That path is exempt from the absolute-path rule, and a written file is reviewable and re-runnable in a way a quoted shell argument is not. ' +
    'If the work really is a one-liner, shorten it instead - the limit is one line and ' +
    MAX_INLINE_CHARS +
    ' characters.',
  matchSegment: (tokens) => isTooComplex(inlineBody(tokens)),
}

export { inlineScriptTooComplexRule, inlineBody, isTooComplex, INTERPRETERS, MAX_INLINE_CHARS }
