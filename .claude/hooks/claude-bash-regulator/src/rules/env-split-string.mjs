import { isSplitStringToken } from '../split-string.mjs'

/*
 * `env` is allowed because it prints the environment. `env -S "sam deploy"` is a different thing
 * wearing the same name: the option runs its argument as a command, and because the option looks
 * like an ordinary flag the segment reaching the allowlist is just `env`. Deny the shape instead of
 * trying to re-parse the string, so no rule can be bypassed by hiding a command inside it.
 */
const envSplitStringRule = {
  id: 'env-split-string',
  decision: 'deny',
  reason: () =>
    'env -S / --split-string runs its argument as a command, which hides that command from these rules. Run the command directly, with any variables as `NAME=value command` assignments.',
  matchSegment: (tokens) => tokens[0] === 'env' && tokens.slice(1).some(isSplitStringToken),
}

export { envSplitStringRule }
