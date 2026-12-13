/*
 * Lake and elan. Building and elaborating Lean only writes under lean/.lake,
 * so those run without a prompt. Three things do not:
 *
 * - `lake update`, `lake new`, `lake init` and `lake exe cache` change the
 *   manifest or fetch code from the network: dependency changes, which need a
 *   person, the same as `pnpm add`.
 * - `elan` changes which Lean toolchain runs. The version is pinned in
 *   lean/lean-toolchain and in the dev container, and a tactic that proves on
 *   one release can fail on the next.
 * - `lake env <cmd>` runs any command with Lean's paths set, so only
 *   `lake env lean ...` is allowed; anything else under it is a wrapper.
 *
 * `lake upload` is a publish and is denied by the deploy rule, which runs first.
 */
const LAKE_ALLOWED = new Set(['build', 'check-build', 'test', 'lint', 'query', 'print-paths', 'clean', 'lean', 'check-test', 'check-lint', 'help'])

// An option that takes a value (`lake -d lean build`) makes its value look like
// the subcommand, which then matches nothing and falls through to a prompt.
const lakeAllowedRule = {
  id: 'lake-allowed',
  decision: 'allow',
  matchSegment: (tokens) => {
    if (tokens[0] !== 'lake') return false
    if (tokens.length === 2 && (tokens[1] === '--version' || tokens[1] === '--help')) return true
    const i = tokens.findIndex((t, index) => index > 0 && !t.startsWith('-'))
    const sub = tokens[i],
      next = tokens[i + 1]
    if (i === -1) return false
    if (sub === 'env') return next === 'lean'
    if (sub === 'exe') return next !== undefined && next !== 'cache'
    if (sub === 'script') return next === 'list'
    return LAKE_ALLOWED.has(sub)
  },
}

const lakeDependencyRule = {
  id: 'lean-toolchain-change',
  decision: 'ask',
  reason:
    'Confirm before changing Lean dependencies or the toolchain. The Lean version is pinned in lean/lean-toolchain and in devtools/docker/Dockerfile, and the two must move together; ' +
    'a Lake dependency is a dependency like any other and needs a stated reason.',
  matchSegment: (tokens) => {
    if (tokens[0] === 'elan') return !(tokens[1] === 'show' || tokens[1] === '--version' || tokens[1] === 'which')
    if (tokens[0] !== 'lake') return false
    return tokens.includes('update') || tokens.includes('new') || tokens.includes('init') || (tokens.includes('exe') && tokens.includes('cache'))
  },
}

export { lakeAllowedRule, lakeDependencyRule }
