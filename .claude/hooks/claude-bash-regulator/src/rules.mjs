import { nodeAbsolutePathRule } from './rules/node-absolute-path.mjs'
import { npxRule } from './rules/npx.mjs'
import { deployRule } from './rules/deploy.mjs'
import { npmReadOnlyRule, npmRedirectRule, pnpmAllowedRule, pnpmInstallRule } from './rules/package-managers.mjs'
import { lakeAllowedRule, lakeDependencyRule } from './rules/lean-toolchain.mjs'
import { gitBranchPushRule, gitRemoteRule } from './rules/git-remote.mjs'
import { sudoRule } from './rules/sudo.mjs'
import { envSplitStringRule } from './rules/env-split-string.mjs'
import { editsFilesOutsideReviewRule } from './rules/edits-files-outside-review.mjs'
import { inlineScriptTooComplexRule } from './rules/inline-script-too-complex.mjs'
import { heredocScriptRule } from './rules/heredoc-script.mjs'
import { allowCommands } from './allow-commands.mjs'
import { regexAllowRule } from './regex-allow-rule.mjs'

/*
 * The ordered array IS the policy: first match wins, per segment.
 *
 * `git checkout/stash` are absent. They are denied by `permissions.deny` in
 * .claude/settings.json, and a rule here that only repeated that would be a
 * second place to keep in sync. `git push` is only here: a deny there would
 * also block the branch pushes this list allows. Anything this list
 * leaves unmatched falls through to settings.json and then to the user prompt.
 */
const rules = [
  nodeAbsolutePathRule,

  // pnpm is the package manager. The deny and ask rules MUST precede the allows:
  // `pnpm exec`, `pnpm publish` and `pnpm add` all start with `pnpm`.
  npxRule,
  deployRule,
  npmRedirectRule,
  npmReadOnlyRule,
  pnpmInstallRule,
  pnpmAllowedRule,

  // The ask MUST precede the allow, or `lake exe cache get` would pass as a `lake exe`.
  lakeDependencyRule,
  lakeAllowedRule,

  // The allow MUST precede the deny, which matches every push.
  gitBranchPushRule,
  gitRemoteRule,
  sudoRule,

  // MUST precede `common-allowed-commands`: `env` is on that allowlist, so without this an
  // `env -S "<anything>"` would be allowed on the strength of its first token alone.
  envSplitStringRule,

  // All three MUST precede `common-allowed-commands`: `node`, `sed` and `awk` are
  // on that allowlist, so an inline program, a heredoc'd one or an in-place edit
  // under any of them would otherwise be allowed on the strength of its first token alone.
  //
  // `heredocScriptRule` is the only rule in this list that matches on the RAW
  // command string, and the raw-command fallback depends on that: it is the one that
  // has to keep working when the tokenizer gives up (a quoted `<<'EOF'` delimiter is
  // unparseable by design), and `evaluateCommand` re-runs the raw deny rules in
  // exactly that case.
  editsFilesOutsideReviewRule,
  inlineScriptTooComplexRule,
  heredocScriptRule,

  // Absent on purpose: `curl` and `wget` (network access is a prompt, not a default),
  // `rm`, `mv` and `cp` (deleting or moving files is a main-session decision), `tee`
  // (writes a file the redirect check cannot see), `python3` (not in the dev container).
  allowCommands({
    id: 'common-allowed-commands',
    commands: [
      'awk',
      'basename',
      'bat',
      'cat',
      'cd',
      'cmp',
      'cut',
      'date',
      'diff',
      'dirname',
      'echo',
      'env',
      'file',
      'find',
      'grep',
      'head',
      'jq',
      'lean',
      'ls',
      'make',
      'mkdir',
      'node',
      'node22',
      'oxfmt',
      'oxlint',
      'printf',
      'pwd',
      'realpath',
      'rg',
      'sed',
      'sha256sum',
      'sort',
      'stat',
      'tail',
      'test',
      'touch',
      'tr',
      'tree',
      'tsc',
      'uniq',
      'vitest',
      'wc',
      'which',
      'xxd',
    ],
  }),

  regexAllowRule({
    id: 'git-readonly-subcommands',
    regex: /^git(\s+-[Cc]\s+\S+)*\s+(diff|log|show|status|blame|ls-files|rev-parse|describe|mv|rm)(\s|$)/,
  }),
]

export { rules }
