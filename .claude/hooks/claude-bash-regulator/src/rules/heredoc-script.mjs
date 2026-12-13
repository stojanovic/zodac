/*
 * A program fed to an interpreter on stdin via a heredoc.
 *
 *   python3 - <<'EOF'
 *   … forty lines …
 *   EOF
 *
 * This is `inline-script-too-complex` spelled differently, and it deserves the
 * same answer. The policy there - a multi-line program belongs in a file, where
 * it is reviewable, diffable and re-runnable - has nothing to do with which
 * syntax carried the program to the interpreter.
 *
 * WHY IT NEEDS ITS OWN RULE. Both neighbouring rules read the program out of an
 * inline FLAG (`-c`, `-e`, `--eval`). A heredoc puts it on stdin instead, so
 * `inlineBody` returns null, no rule matches, and `python3` is on
 * `common-allowed-commands` - the command would be allowed on the
 * strength of its first token.
 *
 * In practice it does not even get that far: a quoted delimiter (`<<'EOF'`, the
 * form that suppresses every shell expansion and is therefore the SAFEST one to
 * write) makes the parser bail as unparseable before any rule runs. That is why
 * this rule matches the RAW command string: it has to work on commands the
 * tokenizer could not read, which is exactly when the other rules are
 * unavailable.
 *
 * Shells are included alongside the interpreters here, though
 * `inline-script-too-complex` omits them. Its reason for omitting
 * them is that `parse-command` recurses into `sh -c '…'` and evaluates the inner
 * segments properly - which it cannot do for a heredoc body. Absent that
 * recursion, `bash <<EOF` is an unreviewed multi-line script like any other.
 */

import { INTERPRETERS } from './inline-script-too-complex.mjs'

const SHELLS = ['sh', 'bash', 'zsh']

// `<command> [args] <<DELIM`, anchored to the start of a command position so a
// heredoc elsewhere in a pipeline is attributed to the right program. `[^\n<]*`
// keeps the match on one line and stops it reaching across an unrelated `<<`.
// A single `<` (plain stdin redirect from a file) is not a heredoc and not this
// rule's business.
const HEREDOC_TO_INTERPRETER = new RegExp(String.raw`(?:^|[|&;(]|\n)\s*(?:\w+=\S*\s+)*(?:` + [...INTERPRETERS, ...SHELLS].join('|') + String.raw`)\b[^\n<]*<<`)

function feedsHeredocToInterpreter(command) {
  if (typeof command !== 'string') return false
  return HEREDOC_TO_INTERPRETER.test(command)
}

const heredocScriptRule = {
  id: 'heredoc-script',
  decision: 'deny',
  reason:
    'This feeds a multi-line program to an interpreter through a heredoc, which is an inline script by another name - unreviewable in a permission prompt, and invisible to the rules that inspect inline code. ' +
    'If it edits a file: use the Edit tool, with `replace_all: true` when the same text appears more than once. That is the case this rule exists for, and it also keeps the PostToolUse checks (lint-changed) firing, which a shell-side write skips. ' +
    'If it really is a script: `Write` it to /tmp/claude-transient/<name>.mjs (or .py) and run the file. That path is exempt from the absolute-path rule and the script gets reviewed before it runs.',
  matchRaw: feedsHeredocToInterpreter,
}

export { heredocScriptRule, feedsHeredocToInterpreter }
