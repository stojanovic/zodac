// Node flags whose next token is a module to load, so an absolute path there
// runs code exactly as a script path does.
const MODULE_FLAGS = new Set(['-r', '--require', '--import', '--loader', '--experimental-loader'])

const isForbiddenPath = (token) => typeof token === 'string' && token.startsWith('/') && !token.startsWith('/tmp/claude-transient/')

// Options may precede the script (`node --no-warnings /abs/x.mjs`), so every
// token up to the first positional argument is checked, not just tokens[1].
function runsAbsolutePath(tokens) {
  if (tokens[0] !== 'node') return false
  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (typeof token !== 'string') continue
    const attached = /^(--require|--import|--loader|--experimental-loader)=(.+)$/.exec(token)
    if (attached) {
      if (isForbiddenPath(attached[2])) return true
      continue
    }
    if (MODULE_FLAGS.has(token)) {
      if (isForbiddenPath(tokens[i + 1])) return true
      i += 1
      continue
    }
    if (token.startsWith('-')) continue
    return isForbiddenPath(token)
  }
  return false
}

const nodeAbsolutePathRule = {
  id: 'node-absolute-path',
  decision: 'deny',
  reason:
    'Do not run node scripts using absolute paths. Use a relative path instead (e.g. node .claude/scripts/resolve-step-test.mjs). Scripts under /tmp/claude-transient/ are exempt.',
  matchSegment: runsAbsolutePath,
}

export { nodeAbsolutePathRule }
