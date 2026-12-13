import { effectiveSubcommand } from '../package-manager-subcommand.mjs'

/*
 * Commands that run a package the repo does not pin, or run an arbitrary
 * command behind a package-manager name: `npx`, `pnpx`, `npm exec`,
 * `pnpm dlx`, `pnpm create`. `pnpm exec` only reaches node_modules/.bin and
 * PATH, but it is still a wrapper whose first word says nothing about what runs,
 * so it gets the same answer: name the script or the binary directly.
 */
const FETCH_AND_RUN = {
  npm: new Set(['exec', 'x', 'create', 'init']),
  pnpm: new Set(['dlx', 'exec', 'create']),
}

const npxRule = {
  id: 'npx',
  decision: 'deny',
  reason:
    'Project policy forbids `npx`, `pnpx`, `npm exec`, `pnpm dlx`, `pnpm exec` and `pnpm create`: they run a package the repo does not pin, or hide which command runs. ' +
    'Run a root script instead (`pnpm test`, `pnpm lint`, `pnpm typecheck`), or the binary directly from node_modules/.bin (`node_modules/.bin/vitest run <file>`). ' +
    'If the tool is not installed yet, ask the user to add it with `pnpm add -D`.',
  matchSegment: (tokens) => tokens[0] === 'npx' || tokens[0] === 'pnpx' || (FETCH_AND_RUN[tokens[0]]?.has(effectiveSubcommand(tokens)) ?? false),
}

export { npxRule }
