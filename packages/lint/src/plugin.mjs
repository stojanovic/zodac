import { readFileSync } from 'node:fs'

const DIAGNOSTICS = {
  S101: {
    reason: 'Floating point is not in the subset: every quantity is a scaled whole number held as a bigint.',
    rewrite: 'Use bigint: write 15000n, and type it bigint.',
  },
  S102: {
    reason: 'A let is allowed only as an accumulator that a later for...of loop in the same function updates.',
    rewrite: 'Use const, or update the let only inside a for...of loop that follows it.',
  },
  S103: {
    reason:
      'The only loop is for...of over an array or range(start, end), whose body only updates let accumulators: no while, do, C-style for, for...in, loop inside a loop, or break, continue or return inside a loop.',
    rewrite: 'Write for (const x of xs) or for (const i of range(start, end)) with let accumulators declared before it, and return after the loop.',
  },
  S104: { reason: 'Failure is not in the subset.', rewrite: 'Return a value for every input.' },
  S105: {
    reason: 'Only null is an absent value, and only through === null, !== null and ??.',
    rewrite: 'Type it T | null and test it with === null, or use ??; never undefined, ?. or an optional property.',
  },
  S107: {
    reason: 'Loose equality coerces, so it can call two different values equal.',
    rewrite: 'Use === or !==, and equals from @zodacjs/stdlib for records and lists.',
  },
  S108: {
    reason:
      'Calls reach earlier functions of the file, functions imported from other theorem files, the function itself through structural recursion, and function values.',
    rewrite: 'Declare the function above its first use or import it, and call a function value through a parameter or const of function type.',
  },
  S109: {
    reason: 'The only assignment is to a let accumulator, inside the for...of loop that updates it.',
    rewrite: 'Assign the let only inside its loop with =, +=, -= or *=, or build a new value with const.',
  },
  S111: {
    reason: 'Theorem files take only readonly data.',
    rewrite: 'Add readonly, or use readonly T[].',
  },
  S112: {
    reason:
      'The subset has bigint and boolean values, text ids and fixed text, readonly records, arrays and discriminated unions, T | null, Result, brands, OrderedMap, generics, function values, const, a record taken apart as { a, b }, if, ?:, switch, calls to earlier, imported or structurally recursive functions, reduce, map, filter, concat, every, some, includes, record and array spread, for...of loops over let accumulators, and length, elementAt, slice, range, sortBy, equals, emptyMap, get, set, remove, size, entries, uncons, min, max and the calendar from @zodacjs/stdlib.',
    rewrite: 'Rewrite it with the constructs listed in the reason.',
  },
  S113: {
    reason: "Theorem files import only @zodacjs/stdlib and other theorem files (.theorem.ts, .zodac.ts or .lean.ts), by name, with the file's real extension.",
    rewrite: "Write import { name } from './other.lean.ts' or from '@zodacjs/stdlib'.",
  },
  S114: {
    reason: 'A record value names every field of its declared type once, or spreads one value of that type first and overrides some of its fields.',
    rewrite: 'Write every field of the declared record type, or { ...value, field: newValue } with value of the same type.',
  },
  S115: {
    reason: 'Text is only held, passed on and compared with === and !==: JavaScript and Lean disagree on its length and order, and joined ids can collide.',
    rewrite: "Declare known values as type State = 'open' | 'closed' and annotate what holds one, and keep an id as a whole string.",
  },
  S139: {
    reason: 'Each value becomes a constructor in Lean, which gives every type a few names of its own and ends a quoted name at ».',
    rewrite: 'Use another text for this value.',
  },
  S116: {
    reason:
      'Names become Lean identifiers: letters and digits with single underscores between them, never a reserved word, a @zodacjs/stdlib export or a name the Lean semantics defines, imported or not. Names with __ are kept for generated code.',
    rewrite: 'Rename it to letters and digits, joined by single underscores, that are not reserved.',
  },
  S118: {
    reason: 'Types become the Lean signature.',
    rewrite: 'Annotate every parameter and the return type.',
  },
  S119: {
    reason: 'Lean declares types in order, and each needs a name.',
    rewrite: "Declare the type above its first use, as type T = { readonly ... } or type T = 'a' | 'b'.",
  },
  S120: {
    reason: 'Every path must end in exactly one return.',
    rewrite: 'End each branch with return, and put nothing after it.',
  },
  S125: { reason: 'Every case of a switch ends in return.', rewrite: 'End each case with return, and put nothing after the switch.' },
  S126: {
    reason: 'Each case names a different tag of the union or value of the fixed text type.',
    rewrite: "Write each value once and as its text, such as case 'open', not as a constant.",
  },
  S127: {
    reason: "An array's length and index are number in JavaScript, and xs[i] is undefined past the end.",
    rewrite: 'Use length(xs) or elementAt(xs, i) from @zodacjs/stdlib.',
  },
  S132: {
    reason: 'JavaScript captures the variable, which later assignments change, while the Lean translation captures its value.',
    rewrite: 'Copy the variable into a const first and use the const in the function.',
  },
  S133: {
    reason: 'Type parameters are unbounded and become Lean type variables, and a function value has one concrete type.',
    rewrite: 'Remove the extends or default, and wrap a generic function in an arrow with concrete types before passing it.',
  },
}

export const THEOREM_SUFFIXES = ['.theorem.ts', '.zodac.ts', '.lean.ts']

function rule(code, visitors) {
  const { reason, rewrite } = DIAGNOSTICS[code]
  return {
    meta: { type: 'problem', docs: { description: `${code}: ${reason}` }, schema: [] },
    create(context) {
      const report = (node, text = context.sourceCode.getText(node)) => {
        const construct = text.slice(0, 40)
        context.report({ node, message: `${code} ${construct}: ${reason} Rewrite: ${rewrite}` })
      }
      return visitors(report, context)
    },
  }
}

const isKey = (node) => {
  const parent = node.parent
  if (parent === undefined || parent === null || parent.computed) return false
  if (parent.type === 'MemberExpression') return parent.property === node
  return parent.key === node
}

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'])
const ACCUMULATE = new Set(['=', '+=', '-=', '*='])

const isConstOf = (loop) => loop.await !== true && loop.left.type === 'VariableDeclaration' && loop.left.kind === 'const'

const isWithin = (node, ancestor) => {
  for (let at = node.parent; at; at = at.parent) if (at === ancestor) return true
  return false
}

const target = (write) => (write.type === 'AssignmentExpression' ? write.left : write.argument)

// The function whose for (const x of ...) loop body holds this accumulator update, or null.
function loopFunction(write) {
  if (write.type !== 'AssignmentExpression' || !ACCUMULATE.has(write.operator) || write.left.type !== 'Identifier') return null
  let inLoop = false
  for (let child = write, at = write.parent; at; child = at, at = at.parent) {
    if (FUNCTIONS.has(at.type)) return inLoop ? at : null
    if (at.type === 'ForOfStatement' && at.body === child && isConstOf(at)) inLoop = true
  }
  return null
}

// The function whose statement list, or an if block in it, declares this let: the frontend's statement tails.
function letFunction(declaration) {
  const named = declaration.declarations.every((d) => d.id.type === 'Identifier')
  if (declaration.kind !== 'let' || !named || declaration.parent?.type !== 'BlockStatement') return null
  for (let child = declaration.parent, at = child.parent; at; child = at, at = at.parent) {
    if (FUNCTIONS.has(at.type)) return at.body === child ? at : null
    if (at.type !== 'BlockStatement' && at.type !== 'IfStatement') return null
  }
  return null
}

function accumulators(declarations, writes) {
  const lets = new Set()
  const updates = new Set()
  for (const declaration of declarations) {
    const fn = letFunction(declaration)
    if (fn === null) continue
    const names = declaration.declarations.map((d) => d.id.name)
    const block = declaration.parent
    const own = writes.filter((w) => target(w).type === 'Identifier' && names.includes(target(w).name) && isWithin(w, block))
    const updated = names.every((name) => own.some((w) => target(w).name === name))
    if (updated && own.every((w) => loopFunction(w) === fn)) {
      lets.add(declaration)
      for (const w of own) updates.add(w)
    }
  }
  return { lets, updates }
}

const accumulatorVisitors = (finish) => {
  const declarations = []
  const writes = []
  const write = (node) => writes.push(node)
  return {
    VariableDeclaration(node) {
      if (node.kind === 'let' || node.kind === 'var') declarations.push(node)
    },
    AssignmentExpression: write,
    UpdateExpression: write,
    'Program:exit'() {
      finish({ declarations, writes, ...accumulators(declarations, writes) })
    },
  }
}

const loopVisitors = (report) => {
  const exited = new Set()
  const forOfs = []
  const exit = (node) => {
    for (let at = node.parent; at && !FUNCTIONS.has(at.type); at = at.parent) if (at.type === 'ForOfStatement') exited.add(at)
  }
  const loop = (node) => {
    exit(node)
    if (node.type === 'ForOfStatement') forOfs.push(node)
    else report(node)
  }
  return {
    ForStatement: loop,
    ForInStatement: loop,
    ForOfStatement: loop,
    WhileStatement: loop,
    DoWhileStatement: loop,
    ReturnStatement: exit,
    BreakStatement: exit,
    ContinueStatement: exit,
    'Program:exit'() {
      for (const node of forOfs) if (exited.has(node) || !isConstOf(node) || isInCallbackInLoop(node)) report(node)
    },
  }
}

const statementsOf = (node) => (node === null || node === undefined ? [] : node.type === 'BlockStatement' ? node.body : [node])

const namesIn = (file) => new Set(JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')))

export const RESERVED_NAMES = namesIn('./reserved-names.json')

/** The reserved names a field may have: the words Lean reads as keywords. */
export const LEAN_TOKENS = namesIn('./lean-tokens.json')

const STDLIB_TYPES = new Set(['Brand', 'Checked', 'Result', 'NonZero', 'DivisionByZero', 'Entry', 'OrderedMap', 'Uncons'])

// The library calls the frontend compiles; an imported stdlib type called as a function is S108.
const STDLIB_FUNCTIONS = new Set([
  'ok',
  'err',
  'divide',
  'remainder',
  'nonZero',
  'length',
  'elementAt',
  'slice',
  'range',
  'sortBy',
  'equals',
  'emptyMap',
  'get',
  'set',
  'remove',
  'size',
  'entries',
  'uncons',
  'min',
  'max',
])

export const STDLIB_NAMES = new Set([...STDLIB_TYPES, ...STDLIB_FUNCTIONS])

const CALENDAR_TYPES = new Set(['CalendarDate', 'Day'])

/** The calendar of @zodacjs/stdlib is a theorem file, so its names are like those of any other: free unless a file imports them. */
export const CALENDAR_NAMES = new Set([
  ...CALENDAR_TYPES,
  ...'addDays addMonths addYears dateOf dayInMonth dayOf daysInMonth endOfMonth isLeapYear monthsBetween startOfMonth weekdayOf'.split(' '),
])

const NAME = /^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/
const ITERATIONS = new Set(['ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement'])
const METHODS = new Set(['reduce', 'map', 'filter', 'concat', 'every', 'some', 'includes'])
const LIBRARY_TYPE_ARGUMENTS = new Map([
  ['Result', 2],
  ['NonZero', 0],
  ['DivisionByZero', 0],
  ['OrderedMap', 1],
  ['Entry', 1],
])

// Where each call that takes a callback holds its inline arrow, how many arguments the call takes, and how many parameters the arrow has.
const CALLBACKS = new Map([
  ['reduce', { index: 0, arity: 2, params: 2 }],
  ['map', { index: 0, arity: 1, params: 1 }],
  ['filter', { index: 0, arity: 1, params: 1 }],
  ['every', { index: 0, arity: 1, params: 1 }],
  ['some', { index: 0, arity: 1, params: 1 }],
  ['sortBy', { index: 1, arity: 2, params: 1 }],
])

const FRONTEND_CODES = ['S108', 'S111', 'S116', 'S118', 'S119', 'S120', 'S125', 'S126', 'S129', 'S130', 'S131', 'S132', 'S133', 'S139']

// As isLeanValue in the frontend's diagnostics.ts. Two more names, taken only in a union that contains itself, are left to compile.
const GENERATED_NAMES = new Set('rec recOn casesOn noConfusion noConfusionType ctorIdx ctorElim ctorElimType ofNat ofNat_ctorIdx'.split(' '))
const isLeanValue = (text) => !GENERATED_NAMES.has(text) && !/[»\r\p{Cs}]|^(?:encode|text)__|^(?:true|false)__$/u.test(text)

const absent = (value) => value === null || value === undefined
const startOf = (node) => node.range[0]
const annotation = (node) => node?.typeAnnotation?.typeAnnotation
const typeArguments = (node) => node.typeArguments?.params ?? []
const isName = (text) => NAME.test(text) && !RESERVED_NAMES.has(text)
const isMethod = (callee) => callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier'
const memberName = (member) => (member.computed !== true && member.key?.type === 'Identifier' ? member.key.name : '')
const literalType = (node) => (node?.type === 'TSLiteralType' && node.literal.type === 'Literal' ? node.literal.value : undefined)
const isTag = (value) => typeof value === 'string' || typeof value === 'boolean'
const tagType = (node) => (isTag(literalType(node)) ? literalType(node) : undefined)
const stringType = (node) => (typeof literalType(node) === 'string' ? literalType(node) : undefined)
const isNullLiteral = (node) => node?.type === 'Literal' && node.raw === 'null'
const branchOf = (statement) => ({ statements: statementsOf(statement), owner: statement })

const flag = (a, code, node) => a.out[code].push({ node })

const checkName = (a, node, text = node.name) => {
  if (!isName(text)) a.out.S116.push({ node, text })
}

// The properties of `{ a, b: c }` when each takes one field under one name, as the frontend accepts them.
const takenFields = (target) =>
  target.type === 'ObjectPattern' && target.properties.every((each) => each.type === 'Property' && each.computed !== true && each.value.type === 'Identifier')
    ? target.properties
    : []

const targetNames = (target) => (target.type === 'Identifier' ? [target.name] : takenFields(target).map((each) => each.value.name))

function checkTarget(a, target) {
  if (target.type === 'Identifier') checkName(a, target)
  for (const each of takenFields(target)) checkName(a, each.shorthand ? each : each.value, each.value.name)
}

const isTarget = (node) => node.type === 'Identifier' || node.type === 'ObjectPattern' || node.type === 'ArrayPattern'

const referenceName = (node) =>
  node?.type === 'TSTypeReference' && node.typeName.type === 'Identifier' && absent(node.typeArguments) ? node.typeName.name : undefined

// The frontend matches only x.tag on a plain variable: (x).tag has no variable to narrow.
const isTagSubject = (node) =>
  node.type === 'MemberExpression' &&
  !node.computed &&
  node.optional !== true &&
  node.property.type === 'Identifier' &&
  node.object.type === 'Identifier' &&
  startOf(node.object) === startOf(node)

const isCallback = (node, params) =>
  node?.type === 'ArrowFunctionExpression' &&
  node.async !== true &&
  node.returnType?.typeAnnotation?.type !== 'TSTypePredicate' &&
  node.params.length === params &&
  node.params.every((param) => isTarget(param) && param.optional !== true)

function checkType(a, node) {
  if (absent(node)) return
  if (node.type === 'TSParenthesizedType') checkType(a, node.typeAnnotation)
  else if (node.type === 'TSTypeOperator') {
    if (node.operator === 'readonly' && node.typeAnnotation?.type === 'TSArrayType') checkType(a, node.typeAnnotation.elementType)
  } else if (node.type === 'TSUnionType') {
    const others = node.types.filter((member) => member.type !== 'TSNullKeyword')
    if (others.length === 1 && node.types.length === 2) checkType(a, others[0])
  } else if (node.type === 'TSTypeReference') checkReference(a, node)
  else if (node.type === 'TSTypeLiteral') flag(a, 'S119', node)
  else if (node.type === 'TSArrayType') flag(a, 'S111', node)
}

function checkReference(a, node) {
  const name = node.typeName.type === 'Identifier' ? node.typeName.name : ''
  const args = typeArguments(node)
  if (name === 'ReadonlyArray' && args.length === 1) checkType(a, args[0])
  else if (name === 'Array') flag(a, 'S111', node)
  else if (a.env.stdlib.has(name) && LIBRARY_TYPE_ARGUMENTS.get(name) === args.length) for (const arg of args) checkType(a, arg)
  else if (a.env.stdlib.has(name) || !a.env.types.has(name)) flag(a, 'S119', node)
  else for (const arg of args) checkType(a, arg)
}

const typeParameterNames = (node) => (node.typeParameters?.params ?? []).map((param) => (typeof param.name === 'string' ? param.name : param.name.name))

const withTypeParameters = (a, node) => ({ ...a, env: { ...a.env, types: new Set([...a.env.types, ...typeParameterNames(node)]) } })

// The frontend registers a type's name before its body: a union may name itself, and a record that does is S131, not S119.
function checkTypeAlias(a, node) {
  checkName(a, node.id)
  a.env.types.add(node.id.name)
  if (node.declare !== true) checkAliasBody(withTypeParameters(a, node), node)
}

function checkAliasBody(a, alias) {
  const body = alias.typeAnnotation
  const tagged = body.type === 'TSTypeLiteral' && body.members.some((m) => m.type === 'TSPropertySignature' && stringType(annotation(m)) !== undefined)
  if (tagged) checkVariants(a, [body])
  else if (body.type === 'TSTypeLiteral') checkFields(a, body, undefined)
  else if (body.type === 'TSUnionType' && body.types.every((member) => stringType(member) !== undefined)) checkTexts(a, body.types)
  else if (body.type === 'TSUnionType') checkVariants(a, body.types)
  else if (body.type === 'TSTypeReference') checkBrand(a, alias)
}

function checkTexts(a, members) {
  for (const member of members) if (!isLeanValue(stringType(member))) flag(a, 'S139', member)
}

function tagValue(variant, name) {
  const member = variant.members.find((m) => m.type === 'TSPropertySignature' && memberName(m) === name)
  return tagType(annotation(member))
}

function findTag(variants) {
  return variants[0].members.map(memberName).find((name) => {
    const values = variants.map((variant) => tagValue(variant, name))
    return name !== '' && values.every((value) => value !== undefined) && new Set(values).size === values.length
  })
}

function checkVariants(a, members) {
  const tag = members.every((member) => member.type === 'TSTypeLiteral') ? findTag(members) : undefined
  if (tag !== undefined) for (const variant of members) checkFields(a, variant, tag)
}

function checkFields(a, literal, tag) {
  for (const member of literal.members) {
    if (member.type !== 'TSPropertySignature' || memberName(member) === '') continue
    a.env.fields.add(member.key.name)
    if (!LEAN_TOKENS.has(member.key.name)) checkName(a, member.key)
    if (member.readonly !== true) flag(a, 'S111', member)
    const type = annotation(member)
    const value = tagType(type)
    if (type === undefined) flag(a, 'S118', member)
    else if (member.key.name !== tag) checkType(a, type)
    else if (typeof value === 'string') checkTexts(a, [type])
  }
}

function checkBrand(a, alias) {
  const reference = alias.typeAnnotation
  const kind = reference.typeName.type === 'Identifier' ? reference.typeName.name : ''
  const [base, label, ...extra] = typeArguments(reference)
  const branded = (kind === 'Brand' || kind === 'Checked') && a.env.stdlib.has(kind) && base !== undefined && extra.length === 0
  if (!branded || stringType(label) !== alias.id.name) return
  checkType(a, base)
  if (kind === 'Checked' && base.type === 'TSBigIntKeyword') a.env.brands.add(alias.id.name)
}

const isTheoremPath = (source) => /^\.\.?\//.test(source) && THEOREM_SUFFIXES.some((suffix) => source.endsWith(suffix))

const isNamedImport = (node) =>
  (node.source.value === '@zodacjs/stdlib' || isTheoremPath(node.source.value)) && node.specifiers.every((specifier) => specifier.type === 'ImportSpecifier')

// import {} from 'x' and import 'x' both have no specifiers; only the braces tell them apart.
const hasBraces = (context, node) =>
  context.sourceCode
    .getText(node)
    .slice(0, startOf(node.source) - startOf(node))
    .includes('{')

function checkImport(a, node) {
  if (!isNamedImport(node)) return
  for (const specifier of node.specifiers) {
    const { imported, local } = specifier
    // `x as x` is a rename the frontend rejects, so only a specifier whose two names are one token binds the name.
    if (startOf(imported) !== startOf(local)) continue
    if (node.source.value === '@zodacjs/stdlib') {
      if (STDLIB_NAMES.has(local.name)) a.env.stdlib.add(local.name)
      else if (CALENDAR_TYPES.has(local.name)) a.env.types.add(local.name)
      else if (CALENDAR_NAMES.has(local.name)) a.env.functions.add(local.name)
      continue
    }
    a.env.types.add(local.name)
    if (node.importKind !== 'type' && specifier.importKind !== 'type') a.env.functions.add(local.name)
  }
}

function checkFunction(a, node) {
  if (absent(node.id)) return
  checkName(a, node.id)
  const inner = withTypeParameters(a, node)
  for (const param of node.params) {
    if (!isTarget(param) || param.name === 'this') continue
    checkTarget(a, param)
    const type = annotation(param)
    if (type === undefined) flag(a, 'S118', param)
    else checkType(inner, type)
  }
  const result = node.returnType?.typeAnnotation
  if (result === undefined) flag(a, 'S118', node.id)
  else checkType(inner, result)
  const env = { ...inner.env, stdlib: new Set(a.env.stdlib), functions: new Set([...a.env.functions, node.id.name]) }
  a.envs.set(node, env)
  if (!isBrandConstructor(a, node)) checkTail({ ...a, env }, { statements: node.body.body, owner: node.body })
  a.env.functions.add(node.id.name)
}

function nullableName(node) {
  if (node?.type !== 'TSUnionType' || node.types.length !== 2) return undefined
  const [first, second] = node.types
  if (second.type === 'TSNullKeyword') return referenceName(first)
  return first.type === 'TSNullKeyword' ? referenceName(second) : undefined
}

// The frontend compiles a checked brand's constructor apart from other bodies, and a call in its predicate is S122, not S108.
function isBrandConstructor(a, node) {
  const brand = nullableName(node.returnType?.typeAnnotation)
  const [param, ...extraParams] = node.params
  const [statement, ...extraStatements] = node.body.body
  if (brand === undefined || !a.env.brands.has(brand) || extraParams.length > 0 || extraStatements.length > 0) return false
  if (param?.type !== 'Identifier' || annotation(param)?.type !== 'TSBigIntKeyword' || statement?.type !== 'ReturnStatement') return false
  const body = statement.argument
  const cast = body?.type === 'ConditionalExpression' && isNullLiteral(body.alternate) ? body.consequent : undefined
  return (
    cast?.type === 'TSAsExpression' &&
    referenceName(cast.typeAnnotation) === brand &&
    cast.expression.type === 'Identifier' &&
    cast.expression.name === param.name
  )
}

// The statements still to check and the node a missing return is reported at, as the frontend compiles a body.
function checkTail(a, tail) {
  const [first, ...rest] = tail.statements
  if (first === undefined) {
    flag(a, 'S120', tail.owner)
    return
  }
  const after = { statements: rest, owner: tail.owner }
  const check = STATEMENT_CHECKS.get(first.type)
  if (check !== undefined) check(a, first, after)
  else {
    if (first.type === 'ExpressionStatement') a.roots.add(first.expression)
    if (rest.length > 0) checkTail(a, after)
  }
}

function checkReturn(a, statement, after) {
  const [extra] = after.statements
  if (extra !== undefined) flag(a, 'S120', extra)
  if (absent(statement.argument)) flag(a, 'S120', statement)
  else a.roots.add(statement.argument)
}

function checkDeclarator(a, statement) {
  const [declarator, ...extra] = statement.declarations
  if (declarator === undefined || extra.length > 0 || absent(declarator.init)) return false
  checkTarget(a, declarator.id)
  checkType(a, annotation(declarator.id))
  a.roots.add(declarator.init)
  return true
}

function checkConst(a, statement, after) {
  if (checkDeclarator(a, statement)) checkTail(a, after)
}

function checkIf(a, statement, after) {
  a.roots.add(statement.test)
  checkTail(a, branchOf(statement.consequent))
  if (absent(statement.alternate)) {
    checkTail(a, after)
    return
  }
  checkTail(a, branchOf(statement.alternate))
  const [extra] = after.statements
  if (extra !== undefined) flag(a, 'S120', extra)
}

function checkSwitch(a, statement, after) {
  const [extra] = after.statements
  if (extra !== undefined) flag(a, 'S125', extra)
  // A plain variable holds fixed text; of any other type, the frontend rejects the switch itself.
  if (isTagSubject(statement.discriminant) || statement.discriminant.type === 'Identifier') checkCases(a, statement.cases)
}

function caseStatements(clause) {
  const [only, ...others] = clause.consequent
  return only?.type === 'BlockStatement' && others.length === 0 ? only.body : clause.consequent
}

function checkCases(a, cases) {
  const seen = new Set()
  for (const clause of cases) {
    const statements = caseStatements(clause)
    const tag = absent(clause.test) || clause.test.type !== 'Literal' || !isTag(clause.test.value) ? undefined : clause.test.value
    const named = absent(clause.test) || (tag !== undefined && !seen.has(tag))
    if (tag !== undefined) seen.add(tag)
    if (!named) flag(a, 'S126', clause)
    else if (statements.at(-1)?.type !== 'ReturnStatement') flag(a, 'S125', clause)
    else checkTail(a, { statements, owner: clause })
  }
}

function checkForOf(a, statement, after) {
  const item = loopItem(statement)
  if (item !== undefined && !isInsideLoop(statement)) {
    a.roots.add(statement.right)
    checkTarget(a, item)
    checkLoopBody(a, statementsOf(statement.body))
  }
  checkTail(a, after)
}

function isInsideLoop(statement) {
  for (let at = statement.parent; at; at = at.parent) if (ITERATIONS.has(at.type)) return true
  return false
}

// A loop directly inside another is reported at the outer loop; across a callback the frontend reaches the inner one on its own.
function isInCallbackInLoop(statement) {
  let crossed = false
  for (let at = statement.parent; at; at = at.parent) {
    if (FUNCTIONS.has(at.type)) crossed = true
    else if (crossed && ITERATIONS.has(at.type)) return true
  }
  return false
}

function loopItem(statement) {
  const list = statement.left
  if (statement.await === true || list.type !== 'VariableDeclaration' || list.kind !== 'const') return undefined
  const [declaration, ...extra] = list.declarations
  return declaration !== undefined && extra.length === 0 ? declaration.id : undefined
}

// A loop body never ends in a return, so it has no S120; each statement is checked once, as the frontend reports it once.
function checkLoopBody(a, statements) {
  for (const statement of statements) {
    const expression = statement.type === 'ExpressionStatement' ? statement.expression : undefined
    if (expression?.type === 'AssignmentExpression') {
      if (expression.left.type === 'Identifier' && ACCUMULATE.has(expression.operator)) a.roots.add(expression.right)
    } else if (expression !== undefined) a.roots.add(expression)
    else if (statement.type === 'VariableDeclaration') checkDeclarator(a, statement)
    else if (statement.type === 'IfStatement') {
      a.roots.add(statement.test)
      checkLoopBody(a, [...statementsOf(statement.consequent), ...statementsOf(statement.alternate)])
    }
  }
}

const STATEMENT_CHECKS = new Map([
  ['ReturnStatement', checkReturn],
  ['VariableDeclaration', checkConst],
  ['IfStatement', checkIf],
  ['SwitchStatement', checkSwitch],
  ['ForOfStatement', checkForOf],
])

function callbackOf(a, call) {
  const callee = call.callee
  if (isMethod(callee)) return callee.property.name === 'sortBy' ? undefined : CALLBACKS.get(callee.property.name)
  const imported = callee.type === 'Identifier' && callee.name === 'sortBy' && a.env.stdlib.has('sortBy')
  return imported ? CALLBACKS.get('sortBy') : undefined
}

// Only an arrow must be an inline callback; any other argument there is a function value the frontend binds and applies.
function callbackFits(a, call) {
  const callback = callbackOf(a, call)
  if (callback === undefined) return true
  const argument = call.arguments[callback.index]
  return call.arguments.length === callback.arity && (argument.type !== 'ArrowFunctionExpression' || isCallback(argument, callback.params))
}

const FUNCTION_VALUES = new Set(['FunctionExpression', 'ArrowFunctionExpression'])

const isNamed = (node, name) => targetNames(node).includes(name)

function declaredIn(scope, child, name) {
  if (FUNCTIONS.has(scope.type)) return scope.params.some((param) => isNamed(param, name)) ? 'param' : undefined
  if (scope.type === 'ForOfStatement') {
    const item = scope.body === child ? loopItem(scope) : undefined
    return item !== undefined && isNamed(item, name) ? 'const' : undefined
  }
  const statements = scope.type === 'BlockStatement' ? scope.body : scope.type === 'SwitchCase' ? scope.consequent : []
  const declaration = statements.find((s) => s.type === 'VariableDeclaration' && s.declarations.some((d) => isNamed(d.id, name)))
  return declaration?.kind
}

// An arrow the frontend compiles into the combinator itself. It runs while its call is evaluated, so no assignment comes
// between the read and the use, and it is not a function value. sortBy is a reserved name, so it is the library's.
function isInlineCallback(node) {
  const call = node.parent
  if (node.type !== 'ArrowFunctionExpression' || call.type !== 'CallExpression') return false
  const name = isMethod(call.callee) ? call.callee.property.name : call.callee.name
  return (name === 'sortBy') !== isMethod(call.callee) && call.arguments[CALLBACKS.get(name)?.index] === node
}

// The nearest declaration of name inside a function around node, and whether a function value lies between the two.
function bindingOf(node, name) {
  let crossed = false
  for (let child = node, at = node.parent; at; child = at, at = at.parent) {
    const kind = declaredIn(at, child, name)
    if (kind !== undefined) return { kind, crossed }
    if (FUNCTION_VALUES.has(at.type) && !isInlineCallback(at)) crossed = true
  }
  return undefined
}

const isFunctionValue = (call) => ['param', 'const'].includes(bindingOf(call, call.callee.name)?.kind)

// S108 as far as syntax decides it; a method's receiver must also be an array, which needs types. Without types, a call
// of a name some record of this file declares as a field is taken as a field call.
function isUnknownCall(a, call) {
  const callee = call.callee
  if (call.optional === true || callee.optional === true) return false
  if (startOf(callee) !== startOf(call)) return true
  if (isMethod(callee) && METHODS.has(callee.property.name)) return !callbackFits(a, call)
  if (isMethod(callee)) return !a.env.fields.has(callee.property.name)
  if (callee.type !== 'Identifier') return true
  if (a.env.stdlib.has(callee.name) && STDLIB_FUNCTIONS.has(callee.name)) {
    return callee.name === 'sortBy' && call.arguments.length === 2 && !callbackFits(a, call)
  }
  return !a.env.functions.has(callee.name) && !isFunctionValue(call)
}

const rejectsArguments = (a, call) => call.optional === true || call.callee.optional === true || isUnknownCall(a, call)

// Whether the frontend compiles this node: it sits in an expression the body check reached, crossing no function other
// than a compiled callback and no call whose arguments the frontend rejects unread.
function isReached(a, node) {
  for (let at = node; at; at = at.parent) {
    if (a.roots.has(at)) return true
    if (at !== node && FUNCTIONS.has(at.type)) return false
    const parent = at.parent
    if (parent?.type === 'CallExpression' && parent.arguments.includes(at) && rejectsArguments(a, parent)) return false
  }
  return false
}

function isCompiledCallback(a, arrow) {
  const call = arrow.parent
  if (call?.type !== 'CallExpression') return false
  const callback = callbackOf(a, call)
  return callback !== undefined && call.arguments[callback.index] === arrow && call.arguments.length === callback.arity && !rejectsArguments(a, call)
}

function enclosingEnv(a, node) {
  for (let at = node.parent; at; at = at.parent) if (a.envs.has(at)) return a.envs.get(at)
  return undefined
}

// Arrows arrive outer first, so a callback inside another callback's block body is checked after that body's roots exist.
function checkCallbacks(a, arrows) {
  for (const arrow of arrows) {
    const env = enclosingEnv(a, arrow)
    if (env === undefined) continue
    const at = withTypeParameters({ ...a, env }, arrow)
    if (!isCompiledCallback(at, arrow) || !isReached(at, arrow)) continue
    for (const param of arrow.params) checkTarget(at, param)
    if (arrow.params.length === 2) checkType(at, typeArguments(arrow.parent)[0])
    if (arrow.body.type === 'BlockStatement') checkTail(at, { statements: arrow.body.body, owner: arrow.body })
    else a.roots.add(arrow.body)
  }
}

const isLiteral = (node) =>
  node?.type === 'UnaryExpression' && node.operator === '-' ? isBigInt(node.argument) : isBigInt(node) || (node?.type === 'Literal' && isTag(node.value))
const isBigInt = (node) => node?.type === 'Literal' && typeof node.bigint === 'string'

/** A top-level const with a literal, which stands for its value. The frontend reads no name of any other. */
function checkConstant(a, node) {
  const [declarator, ...extra] = node.declarations
  if (node.kind !== 'const' || extra.length > 0 || declarator.id.type !== 'Identifier' || !isLiteral(declarator.init)) return
  checkName(a, declarator.id)
  checkType(a, annotation(declarator.id))
}

function declarationOf(statement) {
  const declaration = statement.declaration
  if (statement.type === 'ExportNamedDeclaration' && !absent(declaration)) return declaration
  return statement.type === 'ExportDefaultDeclaration' && declaration.type === 'FunctionDeclaration' ? declaration : statement
}

// The frontend's checks that syntax decides, walked in its order: types, functions and imports as the file declares them.
function analyse({ program, calls, arrows }) {
  const a = {
    out: Object.fromEntries(FRONTEND_CODES.map((code) => [code, []])),
    roots: new Set(),
    envs: new Map(),
    env: { types: new Set(), stdlib: new Set(), functions: new Set(), brands: new Set(), fields: new Set() },
  }
  for (const statement of program.body) {
    const node = declarationOf(statement)
    if (node.type === 'TSTypeAliasDeclaration') checkTypeAlias(a, node)
    else if (node.type === 'FunctionDeclaration') checkFunction(a, node)
    else if (node.type === 'ImportDeclaration') checkImport(a, node)
    else if (node.type === 'VariableDeclaration') checkConstant(a, node)
  }
  checkCallbacks(a, arrows)
  for (const call of calls) {
    const at = { ...a, env: enclosingEnv(a, call) }
    if (at.env !== undefined && isReached(at, call) && isUnknownCall(at, call)) flag(a, 'S108', call)
  }
  return a.out
}

const TYPE_EXPRESSIONS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'TSInstantiationExpression'])

// A value read: not a key, a type name or the target of a plain assignment. A shorthand property reads through its value.
function isRead(node) {
  const parent = node.parent
  if (parent.type === 'Property' && parent.parent.type === 'ObjectPattern') return false
  if (parent.type === 'Property' && parent.shorthand) return parent.value === node
  if (isKey(node)) return false
  if (parent.type === 'AssignmentExpression' && parent.left === node && parent.operator === '=') return false
  return !parent.type.startsWith('TS') || TYPE_EXPRESSIONS.has(parent.type)
}

const frontendRule = (code) =>
  rule(code, (report) => {
    const found = { program: undefined, calls: [], arrows: [] }
    return {
      Program(node) {
        found.program = node
        found.calls = []
        found.arrows = []
      },
      CallExpression(node) {
        found.calls.push(node)
      },
      ArrowFunctionExpression(node) {
        found.arrows.push(node)
      },
      'Program:exit'() {
        for (const { node, text } of analyse(found)[code]) report(node, text)
      },
    }
  })

const rules = {
  'lean-names': frontendRule('S116'),
  'lean-values': frontendRule('S139'),
  'readonly-data': frontendRule('S111'),
  'typed-signatures': frontendRule('S118'),
  'declaration-order': frontendRule('S119'),
  'single-return': frontendRule('S120'),
  'case-returns': frontendRule('S125'),
  'distinct-cases': frontendRule('S126'),
  'earlier-calls': frontendRule('S108'),
  'no-let': rule('S102', (report) =>
    accumulatorVisitors(({ declarations, lets }) => {
      for (const node of declarations) if (!lets.has(node)) report(node)
    }),
  ),
  'no-loops': rule('S103', loopVisitors),
  'no-length-index': rule('S127', (report) => ({
    MemberExpression(node) {
      if (node.computed || (node.property.type === 'Identifier' && node.property.name === 'length')) report(node)
    },
  })),
  'no-throw': rule('S104', (report) => ({ ThrowStatement: report, TryStatement: report })),
  'no-absent': rule('S105', (report) => ({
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
  'no-assignment': rule('S109', (report) =>
    accumulatorVisitors(({ writes, updates }) => {
      for (const node of writes) if (!updates.has(node)) report(node)
    }),
  ),
  'no-number': rule('S101', (report) => ({
    Literal(node) {
      if (typeof node.value === 'number') report(node)
    },
  })),
  'no-string': rule('S115', (report) => ({ TemplateLiteral: report })),
  'leading-spread': rule('S114', (report) => ({
    ObjectExpression(node) {
      if (node.properties.some((property, index) => property.type === 'SpreadElement' && index > 0)) report(node)
    },
  })),
  'no-let-capture': rule('S132', (report) => ({
    Identifier(node) {
      const binding = isRead(node) ? bindingOf(node, node.name) : undefined
      if (binding?.kind === 'let' && binding.crossed) report(node)
    },
  })),
  'unbounded-generics': rule('S133', (report) => ({
    TSTypeParameter(node) {
      if (node.parent?.type === 'TSTypeParameterDeclaration' && (!absent(node.constraint) || !absent(node.default))) report(node)
    },
  })),
  'no-imports': rule('S113', (report, context) => ({
    ImportDeclaration(node) {
      if (!isNamedImport(node) || (node.specifiers.length === 0 && !hasBraces(context, node))) report(node)
    },
    ExportAllDeclaration: report,
    ExportNamedDeclaration(node) {
      if (node.source !== null && node.source !== undefined) report(node)
    },
  })),
}

export const recommended = Object.fromEntries(Object.keys(rules).map((id) => [`subset/${id}`, 'error']))

export default { meta: { name: 'subset' }, rules }
