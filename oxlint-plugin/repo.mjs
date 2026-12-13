// Repo-wide custom lint rules. Each message names the fix, not only the problem.
// This plugin lints the repo's own code; the plugin Zodac ships for theorem files is a package of its own.

const IT_MESSAGE = 'Use test() instead of it() in tests.'

const noTestIt = {
  create(context) {
    return {
      "CallExpression[callee.name='it']": (node) => context.report({ node, message: IT_MESSAGE }),
    }
  },
}

const AWAIT_IN_IF_MESSAGE = 'Do not await inside an if condition. Await into a named const first, then test it.'
const FUNCTION_TYPES = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration'])

// The first await in the expression itself. A function written inside it awaits on its own, not in the condition.
function findAwait(node) {
  if (!node || typeof node.type !== 'string' || FUNCTION_TYPES.has(node.type)) return undefined
  if (node.type === 'AwaitExpression') return node
  for (const [key, child] of Object.entries(node)) {
    if (key === 'parent') continue
    for (const candidate of Array.isArray(child) ? child : [child]) {
      const found = candidate && typeof candidate === 'object' ? findAwait(candidate) : undefined
      if (found) return found
    }
  }
  return undefined
}

const noAwaitInIfCondition = {
  create(context) {
    return {
      IfStatement(node) {
        const awaited = findAwait(node.test)
        if (awaited) context.report({ node: awaited, message: AWAIT_IN_IF_MESSAGE })
      },
    }
  },
}

// Returns the callee when the function's whole body calls it with exactly the function's own parameters.
// Method calls (`PATTERN.test(x)`), type arguments and type guards are not plain forwarding: the wrapper adds something.
function forwardedCallee(fn) {
  const [only, ...rest] = fn.body.type === 'BlockStatement' ? fn.body.body : [{ type: 'ReturnStatement', argument: fn.body }]
  if (rest.length > 0 || only?.type !== 'ReturnStatement' || fn.returnType?.typeAnnotation?.type === 'TSTypePredicate') return undefined
  const call = only.argument?.type === 'AwaitExpression' ? only.argument.argument : only.argument
  if (call?.type !== 'CallExpression' || call.callee.type !== 'Identifier' || call.typeArguments) return undefined
  if (fn.params.length === 0 || fn.params.length !== call.arguments.length) return undefined
  const forwardsParams = fn.params.every(
    (param, index) => param.type === 'Identifier' && call.arguments[index].type === 'Identifier' && call.arguments[index].name === param.name,
  )
  return forwardsParams ? call.callee : undefined
}

// A wrapper passed as a value (`.custom(sanitized)`, `items.map(parse)`) exists to drop the extra arguments its
// caller passes, so only wrappers that are exclusively called by name in this file are reported.
const noPassThroughWrapper = {
  create(context) {
    const candidates = []
    const identifierCounts = new Map()
    const callCounts = new Map()
    const increment = (counts, name) => counts.set(name, (counts.get(name) ?? 0) + 1)
    const addCandidate = (id, fn) => {
      const callee = id && fn && forwardedCallee(fn)
      if (callee) candidates.push({ name: id.name, fn, target: context.sourceCode.getText(callee) })
    }
    const checkDeclaration = (node) => addCandidate(node.id, node)
    const checkVariable = (node) => {
      if (node.init?.type === 'ArrowFunctionExpression' || node.init?.type === 'FunctionExpression') addCandidate(node.id, node.init)
    }
    return {
      'Program > FunctionDeclaration': checkDeclaration,
      'Program > ExportNamedDeclaration > FunctionDeclaration': checkDeclaration,
      'Program > VariableDeclaration > VariableDeclarator': checkVariable,
      'Program > ExportNamedDeclaration > VariableDeclaration > VariableDeclarator': checkVariable,
      Identifier: (node) => increment(identifierCounts, node.name),
      'CallExpression > Identifier.callee': (node) => increment(callCounts, node.name),
      'Program:exit': () => {
        for (const { name, fn, target } of candidates) {
          // The declaration's own name is the one identifier that is neither a call nor a value use.
          if ((identifierCounts.get(name) ?? 0) - 1 > (callCounts.get(name) ?? 0)) continue
          context.report({ node: fn, message: `${name} only forwards its arguments to ${target}. Call ${target} directly instead of wrapping it.` })
        }
      },
    }
  },
}

export default {
  meta: { name: 'repo' },
  rules: {
    'no-test-it': noTestIt,
    'no-await-in-if-condition': noAwaitInIfCondition,
    'no-pass-through-wrapper': noPassThroughWrapper,
  },
}
