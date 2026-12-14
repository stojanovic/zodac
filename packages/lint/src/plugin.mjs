const DIAGNOSTICS = {
  S101: {
    reason: 'Floating point is not in the subset: every quantity is a scaled whole number held as a bigint.',
    rewrite: 'Use bigint: write 15000n, and type it bigint.',
  },
  S102: { reason: 'Values never change in the subset.', rewrite: 'Use const.' },
  S103: { reason: 'Loops are not in phase 1.', rewrite: 'Use xs.reduce((acc, x) => ..., init).' },
  S104: { reason: 'Failure is not in phase 1.', rewrite: 'Return a value for every input.' },
  S105: {
    reason: 'Absent and untyped values are not in the subset.',
    rewrite: 'Use bigint or a declared record type.',
  },
  S107: {
    reason: 'Loose equality coerces, and JavaScript compares records by reference.',
    rewrite: 'Use === or !== on bigint values.',
  },
  S109: { reason: 'Values never change in the subset.', rewrite: 'Build a new record instead.' },
  S110: {
    reason: 'Division needs a rule for zero and for negative operands, which arrives with Result in phase 2.',
    rewrite: 'Restructure the calculation without division.',
  },
  S113: {
    reason: 'Theorem files import nothing in phase 1.',
    rewrite: 'Copy the needed function into this file.',
  },
  S115: { reason: 'Strings are not in phase 1.', rewrite: 'Use a bigint id.' },
  S117: {
    reason: 'Boolean values are not in phase 1.',
    rewrite: 'Use nested if statements or ?: with a comparison as the condition.',
  },
}

function rule(code, visitors) {
  const { reason, rewrite } = DIAGNOSTICS[code]
  return {
    meta: { type: 'problem', docs: { description: `${code}: ${reason}` }, schema: [] },
    create(context) {
      const report = (node) => {
        const construct = context.sourceCode.getText(node).slice(0, 40)
        context.report({ node, message: `${code} ${construct}: ${reason} Rewrite: ${rewrite}` })
      }
      return visitors(report)
    },
  }
}

const isKey = (node) => {
  const parent = node.parent
  if (parent === undefined || parent === null || parent.computed) return false
  if (parent.type === 'MemberExpression') return parent.property === node
  return parent.key === node
}

const isModuleSource = (node) => {
  const parent = node.parent
  return (
    parent !== undefined &&
    parent !== null &&
    ['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(parent.type) &&
    parent.source === node
  )
}

const rules = {
  'no-let': rule('S102', (report) => ({
    VariableDeclaration(node) {
      if (node.kind === 'let' || node.kind === 'var') report(node)
    },
  })),
  'no-loops': rule('S103', (report) => ({
    ForStatement: report,
    ForInStatement: report,
    ForOfStatement: report,
    WhileStatement: report,
    DoWhileStatement: report,
  })),
  'no-throw': rule('S104', (report) => ({ ThrowStatement: report, TryStatement: report })),
  'no-absent': rule('S105', (report) => ({
    Literal(node) {
      if (node.value === null && node.raw === 'null') report(node)
    },
    Identifier(node) {
      if (node.optional === true || (node.name === 'undefined' && !isKey(node))) report(node)
    },
    ChainExpression: report,
    TSPropertySignature(node) {
      if (node.optional === true) report(node)
    },
    PropertyDefinition(node) {
      if (node.optional === true) report(node)
    },
  })),
  'no-loose-equality': rule('S107', (report) => ({
    BinaryExpression(node) {
      if (node.operator === '==' || node.operator === '!=') report(node)
    },
  })),
  'no-assignment': rule('S109', (report) => ({ AssignmentExpression: report, UpdateExpression: report })),
  'no-division': rule('S110', (report) => ({
    BinaryExpression(node) {
      if (node.operator === '/' || node.operator === '%') report(node)
    },
  })),
  'no-number': rule('S101', (report) => ({
    Literal(node) {
      if (typeof node.value === 'number') report(node)
    },
  })),
  'no-string': rule('S115', (report) => ({
    Literal(node) {
      if (typeof node.value === 'string' && !isModuleSource(node)) report(node)
    },
    TemplateLiteral: report,
  })),
  'no-boolean': rule('S117', (report) => ({
    Literal(node) {
      if (typeof node.value === 'boolean') report(node)
    },
    LogicalExpression(node) {
      if (node.operator === '&&' || node.operator === '||') report(node)
    },
    UnaryExpression(node) {
      if (node.operator === '!') report(node)
    },
  })),
  'no-imports': rule('S113', (report) => ({
    ImportDeclaration: report,
    ExportAllDeclaration: report,
    ExportNamedDeclaration(node) {
      if (node.source !== null && node.source !== undefined) report(node)
    },
  })),
}

export const recommended = Object.fromEntries(Object.keys(rules).map((id) => [`subset/${id}`, 'error']))

export default { meta: { name: 'subset' }, rules }
