const REMOTE_SUBCOMMANDS = ['pull', 'fetch', 'clone', 'push'],
  // Global options that take their value as the next token; attached forms
  // (`-C.`, `-cuser.name=x`, `--git-dir=.git`) are a single token.
  OPTIONS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env']),
  // Leaves out what could reach main under another name: `:` and `+` refspecs, `@`, variables and patterns.
  BRANCH_NAME = /^[A-Za-z0-9][\w./-]*$/,
  RESOLVES_TO_MAIN = /^(main|HEAD|refs\/.*|heads\/.*)$/i,
  findSubcommandIndex = (tokens) => {
    let i = 1
    while (i < tokens.length && typeof tokens[i] === 'string' && tokens[i].startsWith('-')) {
      i += OPTIONS_WITH_VALUE.has(tokens[i]) ? 2 : 1
    }
    return i
  },
  isBranchPush = (tokens) => {
    if (tokens[0] !== 'git' || tokens[1] !== 'push') return false
    const [remote, branch, ...rest] = tokens[2] === '-u' || tokens[2] === '--set-upstream' ? tokens.slice(3) : tokens.slice(2)
    return remote === 'origin' && rest.length === 0 && typeof branch === 'string' && BRANCH_NAME.test(branch) && !RESOLVES_TO_MAIN.test(branch)
  },
  gitBranchPushRule = {
    id: 'git-branch-push',
    decision: 'allow',
    matchSegment: isBranchPush,
  },
  gitRemoteRule = {
    id: 'git-remote',
    decision: 'deny',
    reason: (command) =>
      `Git operations involving the remote are not allowed inside a Claude Code session, except \`git push origin <branch>\` (or with \`-u\`) for a branch named in full that is not main. Ask the user to run \`${command}\` directly.`,
    matchSegment: (tokens) => tokens[0] === 'git' && REMOTE_SUBCOMMANDS.includes(tokens[findSubcommandIndex(tokens)]),
  }

export { gitBranchPushRule, gitRemoteRule }
