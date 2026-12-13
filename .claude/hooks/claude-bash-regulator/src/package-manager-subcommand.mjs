/*
 * The index of the real subcommand in an `npm ...` or `pnpm ...` invocation,
 * skipping the flags that can precede it: `pnpm --filter @x/frontend test`,
 * `pnpm -r build`, `pnpm -C packages/codec lint`, `npm --prefix x test`.
 * Without this the subcommand would look like `--filter`.
 *
 * The two tools disagree on `-w`: npm reads it as `--workspace <name>`, pnpm
 * as the boolean `--workspace-root`. So each tool gets its own flag table.
 */
const FLAGS_WITH_ARG = {
  npm: new Set(['--prefix', '--workspace', '-w', '-C', '--registry', '--loglevel']),
  pnpm: new Set([
    '--filter',
    '-F',
    '--filter-prod',
    '-C',
    '--dir',
    '--workspace-dir',
    '--reporter',
    '--loglevel',
    '--test-pattern',
    '--changed-files-ignore-pattern',
  ]),
}

const findEffectiveSubcommandIndex = (tokens) => {
  const withArg = FLAGS_WITH_ARG[tokens[0]] ?? new Set()
  let i = 1
  while (i < tokens.length) {
    const t = tokens[i]
    if (withArg.has(t)) {
      i += 2
      continue
    }
    if (t.startsWith('-')) {
      i += 1
      continue
    }
    break
  }
  return i
}

const effectiveSubcommand = (tokens) => tokens[findEffectiveSubcommandIndex(tokens)]

/*
 * The script a command runs, or null when it runs none. pnpm runs a script by
 * its bare name (`pnpm lint`) as well as through `run`, so for pnpm any
 * subcommand that is not one of its own built-ins is a script name.
 */
const PNPM_BUILTINS = new Set([
  'add',
  'audit',
  'bin',
  'config',
  'create',
  'dedupe',
  'deploy',
  'dlx',
  'env',
  'exec',
  'fetch',
  'help',
  'i',
  'import',
  'info',
  'init',
  'install',
  'install-test',
  'it',
  'licenses',
  'link',
  'list',
  'ln',
  'ls',
  'outdated',
  'pack',
  'patch',
  'patch-commit',
  'patch-remove',
  'prune',
  'publish',
  'rb',
  'rebuild',
  'remove',
  'rm',
  'root',
  'run',
  'run-script',
  'self-update',
  'server',
  'setup',
  'store',
  'un',
  'uninstall',
  'unlink',
  'up',
  'update',
  'upgrade',
  'view',
  'why',
  'cat-file',
  'cat-index',
  'find-hash',
  'start',
  'test',
  't',
  'tst',
])

const scriptOf = (tokens) => {
  const i = findEffectiveSubcommandIndex(tokens),
    sub = tokens[i]
  if (sub === undefined) return null
  if (sub === 'run' || sub === 'run-script') return { name: tokens[i + 1] ?? '', args: tokens.slice(i + 2) }
  if (sub === 'test' || sub === 't' || sub === 'tst') return { name: 'test', args: tokens.slice(i + 1) }
  if (sub === 'start') return { name: 'start', args: tokens.slice(i + 1) }
  if (tokens[0] === 'pnpm' && !PNPM_BUILTINS.has(sub)) return { name: sub, args: tokens.slice(i + 1) }
  return null
}

export { effectiveSubcommand, findEffectiveSubcommandIndex, scriptOf }
