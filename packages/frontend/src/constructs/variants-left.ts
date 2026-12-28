import { ts } from '../checker.ts'
import { narrowingOf, type Site } from '../context.ts'
import { presentType } from '../typed.ts'
import { stripParens } from './literal.ts'
import { joinedCondition } from './null-checks.ts'
import { variantFieldType, variantKnownWhen } from './union.ts'

/** Whether the union variable `on` is known to hold one variant when the condition is `outcome`. */
function isVariantKnown(site: Site, on: string, { cond, outcome }: { readonly cond: ts.Expression; readonly outcome: boolean }): boolean {
  const known = (inner: ts.Expression, when: boolean): boolean => isVariantKnown(site, on, { cond: inner, outcome: when })
  const joined = joinedCondition(cond)
  if (joined === undefined) return variantKnownWhen(site, cond, outcome) === on
  if (joined.kind === 'not') return known(joined.operand, !outcome)
  return outcome === (joined.kind === 'and') && (known(joined.left, outcome) || known(joined.right, outcome))
}

/**
 * Whether statements or expressions that follow each other need to know which variants of `on`, or which of its fixed values, are
 * left: they read a field that not every variant has, where no test inside them names the variant, or switch on it without a case
 * for each. Other code is compiled as if nothing were known, so that the bindings around it stay where they are.
 */
export function needsVariantsLeft(site: Site, on: string, nodes: readonly ts.Node[]): boolean {
  const type = site.scope.get(on)
  const held = type && presentType(type)
  const decl = held?.kind === 'union' || held?.kind === 'choice' ? site.ctx.types.get(held.name) : undefined
  if (decl?.kind !== 'union' && decl?.kind !== 'choice') return false
  const narrowing = narrowingOf(site, on)
  if (narrowing !== undefined && 'variant' in narrowing) return false
  const known = (cond: ts.Expression, outcome: boolean): boolean => isVariantKnown(site, on, { cond, outcome })
  const isOn = (node: ts.Expression): boolean => ts.isIdentifier(node) && node.text === on

  const inBranches = (cond: ts.Expression, whenTrue: ts.Node, whenFalse: ts.Node | undefined): boolean =>
    inNode(cond) || (!known(cond, true) && inNode(whenTrue)) || (whenFalse !== undefined && !known(cond, false) && inNode(whenFalse))

  const inSwitch = (node: ts.SwitchStatement): boolean => {
    const subject = stripParens(node.expression)
    const isSubject =
      decl.kind === 'choice' ? isOn(subject) : ts.isPropertyAccessExpression(subject) && isOn(subject.expression) && subject.name.text === decl.tag
    const { clauses } = node.caseBlock
    if (!isSubject) return clauses.some((clause) => inList(clause.statements))
    const count = decl.kind === 'choice' ? decl.values.length : decl.variants.length
    if (!clauses.some(ts.isDefaultClause) && clauses.length < count) return true
    return clauses.some((clause) => (decl.kind === 'choice' || ts.isDefaultClause(clause)) && inList(clause.statements))
  }

  // Every branch of an if returns or ends a loop body, so what follows an if without else is its other branch.
  const inList = (list: readonly ts.Node[]): boolean => {
    for (const node of list) {
      if (inNode(node)) return true
      if (ts.isIfStatement(node) && node.elseStatement === undefined && known(node.expression, false)) return false
    }
    return false
  }

  const inNode = (node: ts.Node): boolean => {
    if (ts.isIfStatement(node)) return inBranches(node.expression, node.thenStatement, node.elseStatement)
    if (ts.isConditionalExpression(node)) return inBranches(node.condition, node.whenTrue, node.whenFalse)
    if (ts.isSwitchStatement(node)) return inSwitch(node)
    if (ts.isBlock(node)) return inList(node.statements)
    const joined = ts.isBinaryExpression(node) ? joinedCondition(node) : undefined
    if (joined !== undefined && joined.kind !== 'not') return inNode(joined.left) || (!known(joined.left, joined.kind === 'and') && inNode(joined.right))
    if (held?.kind === 'union' && decl.kind === 'union') {
      const differs = (field: string): boolean =>
        field !== decl.tag && variantFieldType(site.ctx, { name: on, type: held, narrowing: undefined }, field) === undefined
      if (ts.isPropertyAccessExpression(node) && isOn(node.expression)) return differs(node.name.text)
      if (ts.isVariableDeclaration(node) && node.initializer !== undefined && isOn(stripParens(node.initializer)) && ts.isObjectBindingPattern(node.name)) {
        return node.name.elements.some((element) => differs((element.propertyName ?? element.name).getText()))
      }
    }
    return ts.forEachChild(node, inNode) === true
  }

  return inList(nodes)
}
