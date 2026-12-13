/*
 * File edits made through the shell, which skip every review this repo relies on.
 *
 * Two shapes, one problem:
 *   `sed -i 's/a/b/' src/app.ts`
 *   `python3 -c "p=Path('a.ts'); p.write_text(re.sub(...))"`
 *
 * Both rewrite tracked files. Neither produces a diff the user reviews, and -
 * the part that actually bites - neither fires the `PostToolUse` hooks, which
 * are matched on `Edit|Write|MultiEdit`. A bulk search-and-replace done this way
 * skips `lint-changed`, so a lint error lands unexamined.
 *
 * `sed` is on `common-allowed-commands` for its read-only uses (`sed -n '1,20p'`,
 * which is useful and stays allowed), so before this rule the in-place
 * form inherited that allow on the strength of the command name alone.
 *
 * The redirect is the Edit / MultiEdit tool: same edit, reviewable diff, hooks
 * fire. For a mechanical sweep across many files, writing a script to
 * `/tmp/claude-transient/` and running it is still available, and still shows the
 * user the script first.
 */

// In-place flags on the stream editors. `-i` is unambiguous on all of these;
// GNU sed also takes `-i.bak`, and perl bundles as `-pi`, `-pie`, `-i.bak`.
const STREAM_EDITORS = new Set(['sed', 'perl', 'ruby', 'awk', 'gawk'])

function hasInPlaceFlag(tokens) {
  if (!STREAM_EDITORS.has(tokens[0])) return false
  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (typeof token !== 'string' || !token.startsWith('-')) continue
    if (token === '--in-place' || token.startsWith('--in-place=')) return true
    if (token.startsWith('--')) continue
    // A short-flag cluster: -i, -i.bak, -pi, -pie. Anything after the `i` is a
    // backup suffix, not another flag, so presence of `i` is the whole test.
    const cluster = token.slice(1)
    const backupSplit = cluster.indexOf('.')
    const flags = backupSplit === -1 ? cluster : cluster.slice(0, backupSplit)
    if (flags.includes('i')) return true
  }
  return false
}

/*
 * Inline interpreter code that writes a file. A small, literal set
 * of idioms rather than an attempt to understand the program: the goal is to
 * catch the ordinary search-and-replace one-liner, not to be a sandbox. Anything
 * cleverer than these is long enough to be caught by the inline-length rule.
 */
const WRITE_IDIOMS = [
  /\bwrite_text\s*\(/, // pathlib
  /\bwriteFileSync\s*\(/, // node fs
  /\bfs\.writeFile\b/,
  // open(path, "w" | "a" | "x" | "r+"), positional or mode=; a read-only open has none of w/a/x/+
  /\bopen\s*\([^)]*,\s*(?:mode\s*=\s*)?['"][^'"]*[wax+]/,
  /\bshutil\.(move|copy)/,
  /\bos\.replace\s*\(/,
  /\bos\.rename\s*\(/,
  /\brenameSync\s*\(/,
  /\bunlinkSync\s*\(/,
  /\bos\.remove\s*\(/,
  /\.truncate\s*\(/,
]

const INLINE_FLAGS = new Set(['-e', '--eval', '-c', '-p', '--print', '-E'])
const INTERPRETERS = new Set(['node', 'deno', 'bun', 'python', 'python3', 'perl', 'ruby', 'php'])

function inlineWritesFile(tokens) {
  if (!INTERPRETERS.has(tokens[0])) return false
  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (typeof token !== 'string') continue
    let body = null
    const joined = /^(--eval|--print)=([\s\S]+)$/.exec(token)
    if (joined) body = joined[2]
    else if (INLINE_FLAGS.has(token) && typeof tokens[i + 1] === 'string') body = tokens[i + 1]
    else if (/^-[ecpE].+/.test(token)) body = token.slice(2)
    if (body !== null) return WRITE_IDIOMS.some((re) => re.test(body))
  }
  return false
}

const editsFilesOutsideReviewRule = {
  id: 'edits-files-outside-review',
  decision: 'deny',
  reason:
    'This edits files through the shell, which produces no reviewable diff and skips the PostToolUse checks (lint-changed) - those only run on Edit/Write/MultiEdit. ' +
    'Use the Edit or MultiEdit tool instead. ' +
    'For a mechanical sweep across many files, write a script to /tmp/claude-transient/ and run it, so the script itself is reviewed first. ' +
    "Read-only uses are unaffected: `sed -n '1,20p' file` and the like are still allowed.",
  matchSegment: (tokens) => hasInPlaceFlag(tokens) || inlineWritesFile(tokens),
}

export { editsFilesOutsideReviewRule, hasInPlaceFlag, inlineWritesFile }
