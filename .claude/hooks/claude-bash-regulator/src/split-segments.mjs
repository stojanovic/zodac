import { consumeHeredoc } from './consume-heredoc.mjs'

function isPotentialHeredocOpener(command, i) {
  return command[i] === '<' && command[i + 1] === '<'
}

function pushSegment(state) {
  state.segments.push(state.current)
  state.current = ''
}

function appendBodySubstitutions(state, substitutionSpans) {
  for (const span of substitutionSpans) {
    state.current = state.current.replace(/\s+$/, '')
    state.current += (state.current.length === 0 ? '' : ' ') + span
  }
}

function stepInsideSingle(state, command, ch) {
  state.current += ch
  if (ch === "'") {
    state.inSingle = false
  }
  state.i += 1
}

function stepInsideDouble(state, command, ch) {
  if (ch === '\\' && state.i + 1 < command.length) {
    state.current += ch + command[state.i + 1]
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

function tryEnterQuoteOrSubstitution(state, command, ch) {
  if (ch === '\\' && state.i + 1 < command.length) {
    state.current += ch + command[state.i + 1]
    state.i += 2
    return true
  }
  if (ch === "'") {
    state.inSingle = true
    state.current += ch
    state.i += 1
    return true
  }
  if (ch === '"') {
    state.inDouble = true
    state.current += ch
    state.i += 1
    return true
  }
  if (ch === '`') {
    state.inBacktick = !state.inBacktick
    state.current += ch
    state.i += 1
    return true
  }
  if (state.inBacktick) {
    state.current += ch
    state.i += 1
    return true
  }
  if (ch === '$' && command[state.i + 1] === '(') {
    state.dollarDepth += 1
    state.current += '$('
    state.i += 2
    return true
  }
  // Process substitution runs a command the rules would never see; it is rare
  // enough in legitimate use that failing closed costs nothing.
  if ((ch === '<' || ch === '>') && command[state.i + 1] === '(') {
    state.aborted = true
    return true
  }
  return false
}

function trySplitOperator(state, command, ch) {
  if (command.startsWith('&&', state.i) || command.startsWith('||', state.i)) {
    pushSegment(state)
    state.i += 2
    return true
  }
  if (ch === ';' || ch === '|' || ch === '\n') {
    pushSegment(state)
    state.i += 1
    return true
  }
  // A lone `&` backgrounds one command and starts the next. The redirect forms
  // `2>&1`, `>&2` and `&>` are not separators.
  const prev = state.current[state.current.length - 1]
  if (ch === '&' && prev !== '>' && prev !== '<' && command[state.i + 1] !== '>') {
    pushSegment(state)
    state.i += 1
    return true
  }
  return false
}

function tryHeredoc(state, command) {
  if (!isPotentialHeredocOpener(command, state.i)) {
    return false
  }
  const consumed = consumeHeredoc(command, state.i)
  if (consumed.tooComplex) {
    state.aborted = true
    return true
  }
  appendBodySubstitutions(state, consumed.substitutionSpans)
  state.i = consumed.endIndex
  pushSegment(state)
  // `cat <<EOF && npx foo`: the rest of the opener line is more command, not
  // part of the heredoc, so it is split and judged like any other text.
  if (consumed.restOfLine.trim().length > 0) {
    const rest = splitSegments(consumed.restOfLine)
    if (rest.tooComplex) {
      state.aborted = true
      return true
    }
    state.segments.push(...rest.segments)
  }
  return true
}

function stepOuter(state, command, ch) {
  if (tryEnterQuoteOrSubstitution(state, command, ch)) {
    return
  }
  if (tryHeredoc(state, command)) {
    return
  }
  if (trySplitOperator(state, command, ch)) {
    return
  }
  state.current += ch
  state.i += 1
}

function stepScanner(state, command, ch) {
  if (state.inSingle) {
    stepInsideSingle(state, command, ch)
    return
  }
  if (state.inDouble) {
    stepInsideDouble(state, command, ch)
    return
  }
  if (state.dollarDepth > 0) {
    stepInsideDollar(state, ch)
    return
  }
  stepOuter(state, command, ch)
}

function splitSegments(command) {
  const state = {
    segments: [],
    current: '',
    i: 0,
    inSingle: false,
    inDouble: false,
    dollarDepth: 0,
    inBacktick: false,
    aborted: false,
  }
  while (state.i < command.length && !state.aborted) {
    stepScanner(state, command, command[state.i])
  }
  if (state.aborted || state.inSingle || state.inDouble || state.dollarDepth > 0 || state.inBacktick) {
    return { tooComplex: true }
  }
  state.segments.push(state.current)
  return { segments: state.segments.map((s) => s.trim()).filter((s) => s.length > 0) }
}

export { splitSegments }
