import { splitSegments } from './split-segments.mjs'

const ASSIGNMENT_RE = /^[A-Za-z_][A-Za-z0-9_]*=/

function pushToken(state) {
  if (state.current.length > 0) {
    state.tokens.push(state.current)
    state.current = ''
  }
}

function stepInsideDouble(state, text, ch) {
  if (ch === '\\' && state.i + 1 < text.length) {
    state.current += ch + text[state.i + 1]
    state.i += 2
    return
  }
  state.current += ch
  if (ch === '"') {
    state.inDouble = false
  }
  state.i += 1
}

function stepInsideDollar(state, ch) {
  if (ch === '(') {
    state.dollarDepth += 1
  } else if (ch === ')') {
    state.dollarDepth -= 1
  }
  state.current += ch
  state.i += 1
}

function stepOutside(state, text, ch) {
  if (ch === '\\' && state.i + 1 < text.length) {
    state.current += ch + text[state.i + 1]
    state.i += 2
    return
  }
  if (ch === "'") {
    state.inSingle = true
    state.current += ch
    state.i += 1
    return
  }
  if (ch === '"') {
    state.inDouble = true
    state.current += ch
    state.i += 1
    return
  }
  if (ch === '`') {
    state.inBacktick = true
    state.current += ch
    state.i += 1
    return
  }
  if (ch === '$' && text[state.i + 1] === '(') {
    state.dollarDepth += 1
    state.current += '$('
    state.i += 2
    return
  }
  if (ch === ' ' || ch === '\t' || ch === '\n') {
    pushToken(state)
    state.i += 1
    return
  }
  state.current += ch
  state.i += 1
}

function stepTokenizer(state, text) {
  const ch = text[state.i]
  if (state.inSingle) {
    state.current += ch
    if (ch === "'") {
      state.inSingle = false
    }
    state.i += 1
    return
  }
  if (state.inDouble) {
    stepInsideDouble(state, text, ch)
    return
  }
  if (state.inBacktick) {
    state.current += ch
    if (ch === '`') {
      state.inBacktick = false
    }
    state.i += 1
    return
  }
  if (state.dollarDepth > 0) {
    stepInsideDollar(state, ch)
    return
  }
  stepOutside(state, text, ch)
}

function tokenize(text) {
  const state = {
    tokens: [],
    current: '',
    i: 0,
    inSingle: false,
    inDouble: false,
    dollarDepth: 0,
    inBacktick: false,
  }
  while (state.i < text.length) {
    stepTokenizer(state, text)
  }
  if (state.inSingle || state.inDouble || state.dollarDepth > 0 || state.inBacktick) {
    return { tooComplex: true }
  }
  pushToken(state)
  return { tokens: state.tokens }
}

function stripQuotes(token) {
  if (token.length >= 2 && token.startsWith("'") && token.endsWith("'")) {
    return token.slice(1, -1)
  }
  if (token.length >= 2 && token.startsWith('"') && token.endsWith('"')) {
    return token.slice(1, -1)
  }
  return token
}

function stripEnvAssignments(tokens) {
  let i = 0
  while (i < tokens.length && ASSIGNMENT_RE.test(tokens[i])) {
    i += 1
  }
  return tokens.slice(i)
}

function isRedirectOp(token) {
  return /^[0-9]?>{1,2}$/.test(token) || /^[0-9]?<$/.test(token) || token === '&>' || token === '&>>'
}

function isFusedRedirect(token) {
  return /^[0-9]?>&[0-9]+$/.test(token) || /^&?[0-9]?>>[^ \t]/.test(token) || /^&?[0-9]?>[^ \t&]/.test(token)
}

/*
 * Where an output redirection may point without counting as a file edit: the
 * discard devices, a file descriptor, or scratch space under /tmp. Anything
 * else writes a file through the shell, skipping the diff review and the
 * PostToolUse checks that only fire on Edit/Write.
 */
function isSafeRedirectTarget(target) {
  const t = stripQuotes(target ?? '')
  return /^\/dev\/(null|stdout|stderr)$/.test(t) || t.startsWith('/tmp/') || /^&[0-9]$/.test(t)
}

function stripRedirects(tokens) {
  const result = []
  let unsafeWrite = null,
    i = 0
  while (i < tokens.length) {
    const token = tokens[i]
    if (isRedirectOp(token)) {
      if (token.includes('>') && !isSafeRedirectTarget(tokens[i + 1])) unsafeWrite = tokens[i + 1] ?? token
      i += 2
      continue
    }
    if (isFusedRedirect(token)) {
      const target = token.replace(/^&?[0-9]?>{1,2}/, '')
      if (!/^&[0-9]+$/.test(target) && !isSafeRedirectTarget(target)) unsafeWrite = target
      i += 1
      continue
    }
    result.push(token)
    i += 1
  }
  return { tokens: result, unsafeWrite }
}

/*
 * Pulls every `$(...)` and backtick span out of a token, wherever it sits:
 * `prefix$(cmd)` runs `cmd` just as surely as `$(cmd)` does. Returns null for an
 * unbalanced span, which the caller treats as unparseable.
 */
function splitToken(token) {
  const innerCommands = []
  let rest = '',
    i = 0
  while (i < token.length) {
    if (token[i] === '$' && token[i + 1] === '(') {
      let depth = 1,
        j = i + 2
      while (j < token.length && depth > 0) {
        if (token[j] === '(') depth += 1
        else if (token[j] === ')') depth -= 1
        j += 1
      }
      if (depth !== 0) return null
      innerCommands.push(token.slice(i + 2, j - 1))
      i = j
      continue
    }
    if (token[i] === '`') {
      const close = token.indexOf('`', i + 1)
      if (close === -1) return null
      innerCommands.push(token.slice(i + 1, close))
      i = close + 1
      continue
    }
    rest += token[i]
    i += 1
  }
  return { rest, innerCommands }
}

function extractSubstitutions(tokens) {
  const innerCommands = [],
    remaining = []
  for (const token of tokens) {
    const split = splitToken(token)
    if (split === null) return null
    innerCommands.push(...split.innerCommands)
    if (split.rest.length > 0) remaining.push(split.rest)
  }
  return { tokens: remaining, innerCommands }
}

/*
 * A segment wrapped in a subshell - `( npx foo )` or `(cmd; cmd)` - or in a
 * brace group `{ cmd; }`. Returns the inner command, or null.
 *
 * Without this, `(npx tsc)` tokenizes with a leading `(npx`, which matches no
 * rule, so a DENIED command degrades to a prompt purely by being parenthesised.
 * That is a downgrade in exactly the wrong direction: the deny rules exist so a
 * human is never asked to approve these at all.
 *
 * Balance is checked rather than assumed, so `(a) && (b)` - where the segment
 * text opens and closes twice - is not mistaken for one wrapped command.
 */
function unwrapGroup(segText) {
  const text = segText.trim()
  const open = text[0]
  if (open !== '(' && open !== '{') return null
  const close = open === '(' ? ')' : '}'
  let depth = 0,
    quote = null
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quote) {
      if (ch === quote && text[i - 1] !== '\\') quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === open) depth += 1
    else if (ch === close) {
      depth -= 1
      // Closed before the end, so the group does not wrap the whole segment.
      if (depth === 0 && i !== text.length - 1) return null
    }
  }
  if (depth !== 0) return null
  const inner = text.slice(1, -1).trim()
  // A brace group requires a terminating `;` in shell; drop it so the inner
  // parse sees a clean command rather than an empty trailing segment.
  return inner.replace(/;$/, '').trim() || null
}

/*
 * Bare grouping punctuation left on a segment after splitting.
 *
 * `{ npx foo; }` splits on its own `;`, so the group never reaches
 * `unwrapGroup` as one segment - the first segment arrives as `{ npx foo` and
 * the second as `}`. Dropping the punctuation tokens leaves `npx foo` for the
 * rules to judge, which is the whole point. A segment that was ONLY punctuation
 * collapses to zero tokens, which `evaluate-command` already treats as nothing
 * to decide.
 */
function stripGroupTokens(tokens) {
  let start = 0,
    end = tokens.length
  while (start < end && (tokens[start] === '(' || tokens[start] === '{')) start += 1
  while (end > start && (tokens[end - 1] === ')' || tokens[end - 1] === '}')) end -= 1
  const sliced = tokens.slice(start, end)
  /*
   * The opener can also be ATTACHED to the command name - `(npx foo | head)`
   * splits on its own pipe, so the group never arrives balanced and the first
   * segment begins with the single token `(npx`. Strip it there too, or the
   * command name never matches a rule and a deny degrades to a prompt.
   *
   * Only the FIRST token is touched. Rules key on the command name and its
   * subcommand, so a stray `)` clinging to a trailing argument changes no
   * decision, whereas stripping it could corrupt a legitimate argument that
   * ends in a bracket.
   */
  if (sliced.length > 0) {
    const head = sliced[0]
    if (typeof head === 'string' && head.length > 1 && (head[0] === '(' || head[0] === '{')) {
      return [head.replace(/^[({]+/, ''), ...sliced.slice(1)]
    }
  }
  return sliced
}

function consumeLoopBlock(segments, start) {
  let i = start + 1
  while (i < segments.length && !/^do\b/.test(segments[i])) {
    i += 1
  }
  if (i >= segments.length) {
    return null
  }
  const bodyStart = i
  while (i < segments.length && segments[i] !== 'done') {
    i += 1
  }
  if (i >= segments.length) {
    return null
  }
  const bodySegments = segments.slice(bodyStart, i).map((s, idx) => (idx === 0 ? s.replace(/^do\s+/, '') : s))
  return { bodySegments, nextIndex: i + 1 }
}

/*
 * The part of a loop header that runs. A `while`/`until` condition is itself a
 * command; a `for` word list runs only its substitutions. Dropping the header,
 * as this used to, let `while npx foo; do ...; done` through unexamined.
 */
function loopHeaderCommands(head) {
  const condition = /^(?:while|until)\s+([\s\S]+)$/.exec(head)
  if (condition) return [condition[1]]
  const tokenized = tokenize(head)
  if (tokenized.tooComplex) return [head]
  const extracted = extractSubstitutions(tokenized.tokens)
  return extracted === null ? [head] : extracted.innerCommands
}

function collapseLoopBlocks(segments) {
  const result = []
  let i = 0
  while (i < segments.length) {
    const head = segments[i]
    if (/^(for|while|until)\b/.test(head)) {
      const block = consumeLoopBlock(segments, i)
      if (block) {
        result.push(...loopHeaderCommands(head), ...block.bodySegments)
        i = block.nextIndex
        continue
      }
    }
    result.push(head)
    i += 1
  }
  return result
}

function processShellC(tokens) {
  if (tokens.length < 3) {
    return null
  }
  if (tokens[0] !== 'sh' && tokens[0] !== 'bash') {
    return null
  }
  if (tokens[1] !== '-c') {
    return null
  }
  const innerCommand = stripQuotes(tokens[2])
  return { outerTokens: [tokens[0], '-c'], innerCommand }
}

function parseCommand(command) {
  const split = splitSegments(command)
  if (split.tooComplex) {
    return { tooComplex: true }
  }
  const collapsed = collapseLoopBlocks(split.segments),
    output = []
  for (const segText of collapsed) {
    // Subshell / brace group: evaluate what is INSIDE it, so wrapping a command
    // in parentheses cannot launder it past a deny rule.
    const grouped = unwrapGroup(segText)
    if (grouped !== null) {
      const inner = parseCommand(grouped)
      if (inner.tooComplex) {
        return { tooComplex: true }
      }
      output.push(...inner.segments)
      continue
    }
    const tokResult = tokenize(segText)
    if (tokResult.tooComplex) {
      return { tooComplex: true }
    }
    const redirected = stripRedirects(stripEnvAssignments(tokResult.tokens)),
      { unsafeWrite } = redirected,
      cleaned = stripGroupTokens(redirected.tokens.map(stripQuotes)),
      shellC = processShellC(cleaned)
    if (shellC) {
      output.push({ tokens: shellC.outerTokens, originalText: segText, unsafeWrite })
      const inner = parseCommand(shellC.innerCommand)
      if (inner.tooComplex) {
        return { tooComplex: true }
      }
      output.push(...inner.segments)
      continue
    }
    const extracted = extractSubstitutions(cleaned)
    if (extracted === null) {
      return { tooComplex: true }
    }
    output.push({ tokens: extracted.tokens, originalText: segText, unsafeWrite })
    for (const innerCmd of extracted.innerCommands) {
      const innerParsed = parseCommand(innerCmd)
      if (innerParsed.tooComplex) {
        return { tooComplex: true }
      }
      output.push(...innerParsed.segments)
    }
  }
  return { segments: output }
}

export { parseCommand }
