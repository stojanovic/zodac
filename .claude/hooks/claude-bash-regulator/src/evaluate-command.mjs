import { parseCommand } from './parse-command.mjs'
import { unwrapWrappers } from './unwrap-wrappers.mjs'
import { wrappers } from './wrappers.mjs'
import { evaluateSegment } from './evaluate-segment.mjs'
import { mergeDecisions } from './merge-decisions.mjs'

/*
 * An unparseable command is one the regulator has NOT reviewed, so it is denied
 * rather than handed to the user as a prompt.
 *
 * A prompt here would carry no reason - no rule ran, so there is nothing to say
 * beyond "could not parse" - which asks a human to be the ruleset with less
 * information than the ruleset has. And "unparseable" is not a neutral category:
 * a quoted heredoc is both the hardest thing here to tokenize AND the most
 * convenient way to hand an interpreter a program, so the commands that land in
 * this branch are disproportionately the ones the deny rules exist for.
 *
 * Two things soften the deny. Raw deny rules run first, so a command with a
 * specific problem still gets its specific message. And the fallback names a way
 * out that always works: a program in a file is reviewable in a way a shell
 * argument is not, which is the same redirect `inline-script-too-complex` makes.
 *
 * Only DENY rules are consulted here, never allow rules. A regex allow that
 * matched part of a command nobody could tokenize would be granting permission
 * on the strength of a prefix.
 */
const UNPARSEABLE_REASON =
  'claude-bash-regulator: this command could not be parsed (quoted heredoc, unbalanced quote, brace expansion or similar), so no rule was able to inspect it. ' +
  'Denied rather than asked, because an unparseable command is one the regulator has not actually reviewed. ' +
  'To edit a file, use the Edit tool - `replace_all: true` when the same text appears more than once - which keeps the PostToolUse checks firing. ' +
  'For a multi-line script, `Write` it to /tmp/claude-transient/<name>.mjs (or .py) and run the file. ' +
  'Otherwise rewrite the command in a simpler form: one line, no heredoc, balanced quotes.'

const redirectReason = (target) =>
  `claude-bash-regulator: the output redirection to \`${target}\` writes a file through the shell, which produces no reviewable diff and skips the PostToolUse checks (lint-changed). ` +
  'Use the Write or Edit tool for files in the repo. For logs and scratch output, redirect to /tmp/claude-transient/ or /dev/null, which stay allowed.'

function rawDenyRules(rules) {
  return rules.filter((rule) => typeof rule.matchRaw === 'function' && rule.decision === 'deny')
}

function evaluateCommand({ command, rules }) {
  const parsed = parseCommand(command)
  if (parsed.tooComplex) {
    // No segments means no token-based rule can run, but the raw ones still can,
    // and they carry a better reason than the fallback does.
    const raw = evaluateSegment({
      tokens: [],
      originalCommandString: command,
      rules: rawDenyRules(rules),
    })
    if (raw.decision !== 'no-match') {
      return raw
    }
    return { decision: 'deny', reason: UNPARSEABLE_REASON }
  }
  const perSegmentDecisions = parsed.segments.map((segment) => {
    if (segment.unsafeWrite) {
      return { decision: 'deny', reason: redirectReason(segment.unsafeWrite) }
    }
    const unwrapped = unwrapWrappers(segment.tokens, wrappers)
    if (unwrapped.length === 0) {
      return { decision: 'no-match' }
    }
    return evaluateSegment({ tokens: unwrapped, originalCommandString: command, rules })
  })
  return mergeDecisions(perSegmentDecisions)
}

export { evaluateCommand, UNPARSEABLE_REASON }
