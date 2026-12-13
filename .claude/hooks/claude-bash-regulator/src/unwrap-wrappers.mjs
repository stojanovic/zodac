import { isSplitStringToken } from './split-string.mjs'

const ASSIGNMENT_RE = /^[A-Za-z_][A-Za-z0-9_]*=/,
  FLAG_RE = /^-{1,2}[A-Za-z0-9]/,
  // Options whose value is the next token rather than part of it, so the value is not the command.
  OPTIONS_TAKING_A_VALUE = new Set(['-u', '--unset', '-C', '--chdir']),
  isAssignmentToken = (token) => ASSIGNMENT_RE.test(token),
  isFlagToken = (token) => token === '--' || FLAG_RE.test(token)

function unwrapWrappers(tokens, wrappers) {
  let current = tokens.slice()
  // Every pass eats at least the wrapper token, so a chain can never be longer than the command is.
  // A fixed cap would leave a long enough chain unresolved, and the rules would then judge `env`
  // instead of the command it wraps - which the first-token rules (npx, sudo, npm) would never see.
  for (let iteration = 0; iteration <= tokens.length; iteration += 1) {
    while (current.length > 0 && isAssignmentToken(current[0])) {
      current = current.slice(1)
    }
    if (current.length === 0 || !wrappers.includes(current[0])) {
      return current
    }
    const wrapped = current
    const options = []
    current = current.slice(1)
    while (current.length > 0 && (isFlagToken(current[0]) || isAssignmentToken(current[0]))) {
      const option = current[0]
      options.push(option)
      current = current.slice(1)
      if (OPTIONS_TAKING_A_VALUE.has(option)) {
        current = current.slice(1)
      }
    }
    // A split-string option holds the real command, so stripping it would hide that command from
    // the rules and leave only the wrapper for them to judge. Keep the wrapper so a rule can.
    if (options.some(isSplitStringToken)) {
      return wrapped
    }
    // Nothing follows the wrapper, so the wrapper IS the command (`env` on its
    // own prints the environment). Keep it, or the rules see an empty segment
    // and no allow rule can ever match it.
    if (current.length === 0) {
      return wrapped
    }
  }
  return current
}

export { unwrapWrappers }
