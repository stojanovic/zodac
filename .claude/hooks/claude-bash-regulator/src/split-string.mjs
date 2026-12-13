const LONG_SPLIT_RE = /^--split-string(=|$)/,
  // GNU env's short options. The first one that takes a value swallows the rest of the token, so
  // `-uSHELL` is `-u SHELL` and nothing after the `u` is an option at all.
  TAKES_A_VALUE = 'uCS'

/**
 * Whether a token is `env`'s split-string option, which runs its value as a command. It hides inside
 * a short-option cluster too: GNU env reads `-iS"npm test"` as `-i` plus `-S "npm test"` and runs it.
 */
function isSplitStringToken(token) {
  if (LONG_SPLIT_RE.test(token)) {
    return true
  }
  if (!/^-[^-]/.test(token)) {
    return false
  }

  for (const letter of token.slice(1)) {
    if (letter === 'S') {
      return true
    }
    if (TAKES_A_VALUE.includes(letter)) {
      return false
    }
  }

  return false
}

export { isSplitStringToken }
