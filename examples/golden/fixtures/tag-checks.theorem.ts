import { length } from '@zodacjs/stdlib'
export type Scope = { readonly kind: 'all' } | { readonly kind: 'category'; readonly id: bigint } | { readonly kind: 'medical'; readonly level: bigint }
export type Status = { readonly kind: 'active' } | { readonly kind: 'lifted'; readonly day: bigint }
export type Hold = { readonly scope: Scope; readonly status: Status; readonly rank: bigint }
export type File = { readonly hold: Hold; readonly spare: Scope | null; readonly flag: boolean }
export type Tree = { readonly kind: 'leaf'; readonly n: bigint } | { readonly kind: 'node'; readonly left: Tree; readonly right: Tree }
export type Switch = { readonly on: true; readonly n: bigint } | { readonly on: false }

export function isAll(s: Scope): boolean {
  return s.kind === 'all'
}

export function notAll(s: Scope): boolean {
  return s.kind !== 'all'
}

export function andFlag(s: Scope, b: boolean): boolean {
  return s.kind === 'medical' && b
}

export function orFlag(s: Scope, b: boolean): boolean {
  return b || !('all' === s.kind)
}

export function readsVariant(s: Scope, id: bigint): boolean {
  return s.kind === 'category' && s.id === id
}

export function throughField(h: Hold): boolean {
  return h.status.kind === 'lifted'
}

export function throughTwo(f: File, n: bigint): bigint {
  if (f.hold.status.kind === 'lifted' && f.hold.rank > n) return n + 1n
  return f.hold.scope.kind === 'all' ? 1n : 2n
}

export function throughFieldIf(h: Hold): bigint {
  if (h.status.kind === 'lifted') return h.rank
  return 0n
}

export function guard(s: Scope, t: Status): bigint {
  if (s.kind !== 'category' || t.kind !== 'lifted') return 0n
  return s.id + t.day
}

export function mixed(f: File, n: bigint): bigint {
  const spare = f.spare
  if (spare === null || spare.kind === 'all') return n
  switch (spare.kind) {
    case 'category':
      return spare.id
    default:
      return n + 1n
  }
}

export function nullAndTag(s: Scope | null): bigint {
  if (s !== null && s.kind === 'medical' && s.level > 3n) return s.level
  return 1n
}

export function retested(s: Scope, b: boolean): bigint {
  if (s.kind === 'all' || b) return s.kind === 'all' ? 1n : 2n
  return 3n
}

export function countMedical(holds: readonly Hold[]): bigint {
  return length(holds.filter((h) => h.scope.kind === 'medical' && h.status.kind !== 'lifted'))
}

export function anyOf(holds: readonly Hold[], id: bigint): boolean {
  return holds.some((h) => {
    const s = h.scope
    return s.kind === 'all' || (s.kind === 'category' && s.id === id)
  })
}

export function loopTag(holds: readonly Hold[]): bigint {
  let total = 0n
  let seen = false
  for (const h of holds) {
    if (h.status.kind === 'lifted' || h.rank > 3n) total += h.rank
    if (h.scope.kind === 'all') seen = true
  }
  return seen ? total : 0n
}

export function compareTwo(a: Scope, b: Scope): boolean {
  return (a.kind === 'all') === (b.kind === 'all')
}

export function passedOn(s: Scope, n: bigint): bigint {
  return n * 2n + (isAll(s) || s.kind === 'medical' ? 1n : 0n)
}

export function treeHasLeft(t: Tree): bigint {
  if (t.kind === 'node' && t.left.kind === 'leaf') return 1n
  return 0n
}

export function depth(t: Tree): bigint {
  switch (t.kind) {
    case 'leaf':
      return t.n
    case 'node':
      return depth(t.left) + (t.right.kind === 'leaf' ? 1n : depth(t.right))
  }
}

export function boolTag(s: Switch, n: bigint): boolean {
  return s.on === true && s.n > n
}

export function countdown(n: bigint, s: Scope): bigint {
  if (n <= 0n) return s.kind === 'all' ? 1n : 0n
  return countdown(n - 1n, s) + (s.kind === 'medical' && s.level > n ? 1n : 2n)
}
