// `push` is here too, not only in the settings.json deny: that deny matches a
// command prefix, so `git -C . push` walked straight past it.
const REMOTE_SUBCOMMANDS = ['pull', 'fetch', 'clone', 'push'],
  // Global options that take their value as the next token; attached forms
  // (`-C.`, `-cuser.name=x`, `--git-dir=.git`) are a single token.
  OPTIONS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env']),
  findSubcommandIndex = (tokens) => {
    let i = 1
    while (i < tokens.length && typeof tokens[i] === 'string' && tokens[i].startsWith('-')) {
      i += OPTIONS_WITH_VALUE.has(tokens[i]) ? 2 : 1
    }
    return i
  },
  gitRemoteRule = {
    id: 'git-remote',
    decision: 'deny',
    reason: (command) => `Git operations involving the remote are not allowed inside a Claude Code session. Ask the user to run \`${command}\` directly.`,
    matchSegment: (tokens) => tokens[0] === 'git' && REMOTE_SUBCOMMANDS.includes(tokens[findSubcommandIndex(tokens)]),
  }

export { gitRemoteRule }
