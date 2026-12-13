import { effectiveSubcommand, scriptOf } from '../package-manager-subcommand.mjs'

/*
 * Anything that publishes this repo: an npm release of the packages, a GitHub
 * release, a pushed container image or a Lake upload. Once published, other
 * people install it, so a mistake cannot be reverted, only superseded.
 *
 * Three spellings reach the same place: the package manager directly
 * (`pnpm publish`, `pnpm -r publish`, `npm publish`), a script that wraps it
 * (`pnpm release`), and a release tool (`gh release create`, `changeset publish`).
 * `git push` is denied by git-remote. Local packing (`pnpm pack`) changes
 * nothing outside the tree and stays available.
 */
const PUBLISH_SUBCOMMANDS = new Set(['publish', 'unpublish', 'deprecate', 'dist-tag', 'deploy'])
const PUBLISH_SCRIPTS = new Set(['publish', 'release', 'deploy', 'prepublish', 'prepublishOnly', 'predeploy'])

function isPackagePublish(tokens) {
  if (tokens[0] !== 'npm' && tokens[0] !== 'pnpm') return false
  if (PUBLISH_SUBCOMMANDS.has(effectiveSubcommand(tokens) ?? '')) return true
  return PUBLISH_SCRIPTS.has(scriptOf(tokens)?.name ?? '')
}

/*
 * Token presence rather than position, so a wrapper (`pnpm changeset -- publish`)
 * cannot hide the verb behind a script name. This over-approximates, which is
 * the safe direction: a false positive costs one rephrase, a false negative
 * costs a release.
 */
function mentionsPublishTool(tokens) {
  const has = (t) => tokens.includes(t)
  if (has('gh') && has('release') && (has('create') || has('upload') || has('edit'))) return true
  if (has('changeset') && has('publish')) return true
  if (has('docker') && has('push')) return true
  if (has('lake') && has('upload')) return true
  return false
}

const deployRule = {
  id: 'deploy',
  decision: 'deny',
  reason: (command) =>
    'Publishing is not allowed inside a Claude Code session: a released package, tag or image reaches other people and cannot be taken back. ' +
    `Ask the user to run \`${command}\` directly. ` +
    'To check a release locally instead: `pnpm build`, `pnpm test`, or `pnpm pack` to see what the tarball would contain.',
  matchSegment: (tokens) => isPackagePublish(tokens) || mentionsPublishTool(tokens),
}

export { deployRule, isPackagePublish, mentionsPublishTool }
