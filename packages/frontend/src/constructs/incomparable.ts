import type { Detail } from '../diagnostics.ts'
import { instantiate, mentions, parts, presentType, type Type, type Types } from '../typed.ts'

const BY_REFERENCE = 'JavaScript compares records, lists and functions by reference, not by what they hold.'

/**
 * Whether `equals` takes the type. `seen` holds the declared types already entered, so each is walked once. A recursive union,
 * anywhere inside, makes the type undecidable here: equals on one is outside the subset.
 */
export function isDecidable(types: Types, type: Type, seen: Set<string> = new Set()): boolean {
  if (type.kind === 'function' || type.kind === 'typeVar') return false
  const decl = (type.kind === 'record' || type.kind === 'union') && !seen.has(type.name) ? types.get(type.name) : undefined
  if (decl !== undefined) seen.add(decl.name)
  if (decl?.kind === 'union' && decl.variants.some((variant) => variant.fields.some((field) => mentions(field.type, decl.name)))) return false
  const fields = decl?.kind === 'record' ? decl.fields : decl?.kind === 'union' ? decl.variants.flatMap((variant) => variant.fields) : []
  const args = type.kind === 'record' || type.kind === 'union' ? type.args : undefined
  const typeParams = decl?.kind === 'record' || decl?.kind === 'union' ? decl.typeParams : undefined
  const inner = [...parts(type), ...fields.map((field) => instantiate(field.type, typeParams, args))]
  return inner.every((part) => isDecidable(types, part, seen))
}

/** Why `===` and `includes` do not take a value of this type, and what to write: `equals` does not take each of them either. */
export function incomparable(types: Types, given: Type): Detail {
  const type = presentType(given)
  if (type.kind === 'typeVar') {
    return {
      reason: 'A value of a type parameter can be of any type, also one that JavaScript compares by reference.',
      rewrite: `Write the function for the type it is used with, or take the comparison as a parameter: isSame: (a: ${type.name}, b: ${type.name}) => boolean.`,
    }
  }
  if (type.kind === 'function') return { reason: BY_REFERENCE, rewrite: 'Compare what the functions return.' }
  if (!isDecidable(types, type)) {
    return { reason: BY_REFERENCE, rewrite: 'Write a function that compares what the two values hold. For a type that contains itself, it calls itself.' }
  }
  return {
    reason: BY_REFERENCE,
    rewrite:
      'Use equals(a, b) from @zodacjs/stdlib. Where only one of the two can be null, check it for null first. === and !== compare bigint, boolean, text, a tag, and any of these with null.',
  }
}

/** The same for `includes`. */
export function unfindable(types: Types, element: Type): Detail {
  const detail = incomparable(types, element)
  if (!detail.rewrite.startsWith('Use equals')) return detail
  return {
    reason: 'JavaScript finds a record or a list by reference, not by what it holds.',
    rewrite:
      element.kind === 'nullable'
        ? 'Use some with equals from @zodacjs/stdlib: xs.some((x) => x !== null && equals(x, y)), where y is not null.'
        : 'Use some with equals from @zodacjs/stdlib: xs.some((x) => equals(x, y)).',
  }
}

/** A comparison with `null` that is decided before it runs. */
export function comparedWithNull(types: Types, type: Type | undefined): Detail {
  if (type === undefined) return { reason: 'Both sides are null.', rewrite: 'Write true or false.' }
  if (type.kind === 'typeVar') return incomparable(types, type)
  return { reason: 'This value can never be null.', rewrite: 'Remove the test, or type the value T | null.' }
}
