import { effectiveSubcommand, scriptOf } from '../package-manager-subcommand.mjs'

/*
 * pnpm is this repo's package manager. npm is in the container only because
 * Node ships it: an `npm install` here writes a package-lock.json next to
 * pnpm-lock.yaml and a node_modules layout pnpm does not manage. So npm keeps
 * its read-only registry queries and is redirected for everything else.
 */
const NPM_READ_ONLY = new Set([
  'view',
  'info',
  'show',
  'v',
  'search',
  'ping',
  'explain',
  'why',
  'ls',
  'list',
  'outdated',
  'root',
  'prefix',
  'help',
  '--version',
  '-v',
])

const npmRedirectRule = {
  id: 'npm-redirect',
  decision: 'deny',
  reason:
    'This repo uses pnpm, not npm: npm would write package-lock.json and an npm-managed node_modules. ' +
    'Use the pnpm form: `pnpm test`, `pnpm lint`, `pnpm <script>`, or ask the user to run `pnpm add -D <pkg>` for a dependency. ' +
    'Read-only registry queries such as `npm view <pkg> version` stay allowed.',
  matchSegment: (tokens) => tokens[0] === 'npm' && !NPM_READ_ONLY.has(effectiveSubcommand(tokens) ?? '--version'),
}

const npmReadOnlyRule = {
  id: 'npm-read-only',
  decision: 'allow',
  matchSegment: (tokens) => tokens[0] === 'npm' && NPM_READ_ONLY.has(effectiveSubcommand(tokens) ?? '--version'),
}

const DEPENDENCY_SUBCOMMANDS = new Set([
  'install',
  'i',
  'add',
  'remove',
  'rm',
  'uninstall',
  'un',
  'update',
  'up',
  'upgrade',
  'dedupe',
  'prune',
  'link',
  'ln',
  'unlink',
  'import',
  'rebuild',
  'rb',
  'patch',
  'patch-commit',
  'patch-remove',
  'fetch',
  'install-test',
  'it',
  'self-update',
  'setup',
  'env',
])

const pnpmInstallRule = {
  id: 'pnpm-install',
  decision: 'ask',
  reason:
    'Confirm before changing dependencies: the spec adds a dependency only when it is clearly worth it, and an install rewrites pnpm-lock.yaml. ' +
    'Say which package, which workspace, and why nothing already in the repo covers it.',
  matchSegment: (tokens) => {
    if (tokens[0] !== 'pnpm') return false
    const sub = effectiveSubcommand(tokens) ?? ''
    if (DEPENDENCY_SUBCOMMANDS.has(sub)) return true
    // `pnpm audit` alone is read-only; `--fix` rewrites the manifest overrides.
    return sub === 'audit' && tokens.includes('--fix')
  },
}

/*
 * Root scripts that only read the tree or write build output. `dev` and
 * `watch` are absent: they never exit, so a session that runs one hangs until
 * the user kills it. `format` writes to source, and is here because every
 * handover requires it and oxfmt only changes layout, never behaviour.
 */
const SAFE_SCRIPTS = new Set(['build', 'check:words', 'format', 'format:check', 'lean:build', 'lint', 'test', 'typecheck'])

const PNPM_READ_ONLY = new Set(['list', 'ls', 'why', 'outdated', 'audit', 'root', 'bin', 'view', 'info', 'licenses', 'store'])

// `decision` also has `add`, which appends to roadmap/decision-log.csv, so only its read-only `verify` is allowed.
const isDecisionVerify = (args) => {
  const rest = args[0] === '--' ? args.slice(1) : args
  return rest.length === 1 && rest[0] === 'verify'
}

const pnpmAllowedRule = {
  id: 'pnpm-allowed',
  decision: 'allow',
  matchSegment: (tokens) => {
    if (tokens[0] !== 'pnpm') return false
    const script = scriptOf(tokens)
    if (script) {
      if (script.name === 'decision') return isDecisionVerify(script.args)
      return SAFE_SCRIPTS.has(script.name)
    }
    const sub = effectiveSubcommand(tokens) ?? ''
    if (sub === 'store') return tokens.includes('path') || tokens.includes('status')
    return sub !== '' && PNPM_READ_ONLY.has(sub)
  },
}

export { npmReadOnlyRule, npmRedirectRule, pnpmAllowedRule, pnpmInstallRule }
