import { type Brand, elementAt, emptyMap, equals, err, get, length, ok, type OrderedMap, type Result, set, uncons } from '@zodacjs/stdlib'
export type WorkerId = Brand<string, 'WorkerId'>
export type State = 'open' | 'in-progress' | 'people:read' | '2xx' | 'not "found"' | 'done'
export type Kind = 'medical' | 'payroll' | 'encode' | 'State' | '🙂'
export type Hold = { readonly owner: string; readonly worker: WorkerId; readonly state: State; readonly kind: Kind | null; readonly days: bigint }
export type Owner =
  | { readonly kind: 'team-lead'; readonly id: WorkerId }
  | { readonly kind: 'end'; readonly state: State }
  | { readonly kind: 'Hold'; readonly hold: Hold }
export type Paid = 'sick' | 'vacation'
export type Leave = 'sick' | 'vacation' | 'other' | 'unpaid-leave'
export type Rule = { readonly kind: 'sick'; readonly most: bigint } | { readonly kind: 'other'; readonly leave: Leave }
export type Letter = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j' | 'k' | 'l' | 'm' | 'n' | 'o' | 'p' | 'q' | 'r' | 's' | 't' | 'u' | 'v' | 'w'

export function sameId(a: string, b: string): boolean {
  return a === b
}

export function otherWorker(a: WorkerId, b: WorkerId): boolean {
  return a !== b
}

export function keepWorker(a: WorkerId): WorkerId {
  return a
}

export function ownerOf(h: Hold): string {
  return h.owner
}

export function daysOf(h: Hold, id: WorkerId): bigint {
  return h.worker === id && h.days > 0n ? h.days : 0n
}

export function pickId(a: string, b: string, flag: boolean): string {
  const picked = flag ? a : b
  return picked
}

export function idOrNull(h: Hold, id: string): string | null {
  if (h.owner !== id) return null
  return h.owner
}

export function firstOr(ids: readonly string[], fallback: string): string {
  const first = elementAt(ids, 0n)
  return first ?? fallback
}

export function presentId(id: string | null, other: string): boolean {
  return id !== null && id === other
}

export function hasId(ids: readonly string[], id: string): boolean {
  return ids.includes(id)
}

export function hasWorker(ids: readonly WorkerId[], h: Hold): boolean {
  return ids.includes(h.worker)
}

export function keptOwner(h: Hold, ids: readonly string[]): string | null {
  return ids.includes(h.owner) ? h.owner : null
}

export function hasDays(days: readonly bigint[], n: bigint): boolean {
  return days.includes(n + 1n) || days.includes(7n)
}

export function hasFlag(flags: readonly boolean[], flag: boolean): boolean {
  return flags.includes(!flag) || flags.includes(true)
}

export function isOpen(s: State): boolean {
  return s === 'open'
}

export function notProgress(s: State, flag: boolean): boolean {
  return 'in-progress' !== s && flag
}

export function eitherState(s: State): boolean {
  return s === 'people:read' || s === '2xx' || !(s !== 'not "found"')
}

export function stateRank(s: State): bigint {
  switch (s) {
    case 'open':
      return 1n
    case 'in-progress':
      return 2n
    case 'people:read':
      return 3n
    case '2xx':
      return 4n
    case 'not "found"':
      return 5n
    case 'done':
      return 6n
  }
}

export function nextState(s: State): State {
  switch (s) {
    case 'open':
      return 'in-progress'
    case 'in-progress':
      return 'done'
    default:
      return s
  }
}

export function chained(s: State, n: bigint): bigint {
  if (s === 'open') return n
  if (s === 'in-progress') return n + 1n
  if (s === 'people:read') return n + 2n
  if (s === '2xx') return n + 3n
  return n + 4n
}

export function sameState(a: State, b: State): boolean {
  return a === b
}

export function changed(h: Hold, s: State): boolean {
  return h.state !== s
}

export function fieldState(h: Hold, n: bigint): bigint {
  if (h.state === 'done' && h.days > n) return h.days
  return h.state === 'open' ? n : 0n
}

export function kindOrNull(h: Hold): Kind | null {
  if (h.days > 3n) return 'medical'
  return h.state === 'open' ? null : h.kind
}

export function kindOr(h: Hold): Kind {
  return h.kind ?? 'payroll'
}

export function nullKind(k: Kind | null): bigint {
  if (k === null || k === 'medical') return 0n
  return k === 'encode' ? 1n : 2n
}

export function writtenOut(k: 'medical' | 'payroll' | 'encode' | 'State' | '🙂' | null): boolean {
  return k === null
}

export function nullField(h: Hold): boolean {
  const kind = h.kind
  return kind !== null && (kind === 'State' || kind === '🙂')
}

export function close(h: Hold): Hold {
  return { ...h, state: 'done', kind: null }
}

export function newHold(owner: string, worker: WorkerId, days: bigint): Hold {
  return { owner, worker, state: 'open', kind: 'payroll', days }
}

export function ownerState(o: Owner): State {
  switch (o.kind) {
    case 'team-lead':
      return 'open'
    case 'end':
      return o.state
    case 'Hold':
      return o.hold.state
  }
}

export function lead(id: WorkerId): Owner {
  return { kind: 'team-lead', id }
}

export function ended(flag: boolean): Owner {
  return { kind: 'end', state: flag ? 'done' : '2xx' }
}

export function isLead(o: Owner, id: WorkerId): boolean {
  return o.kind === 'team-lead' && o.id === id
}

export function countOpen(holds: readonly Hold[]): bigint {
  return length(holds.filter((h) => h.state === 'open'))
}

export function owners(holds: readonly Hold[]): readonly string[] {
  return holds.map((h) => h.owner)
}

export function allDone(holds: readonly Hold[]): readonly State[] {
  return holds.map((h) => (h.days > 0n ? 'done' : 'open'))
}

export function doneOnly(holds: readonly Hold[]): bigint {
  const states: readonly State[] = holds.map((h) => (h.days > 0n ? 'done' : 'open'))
  return length(states.filter((s) => s === 'done'))
}

export function anyMine(holds: readonly Hold[], id: string): boolean {
  return holds.some((h) => h.owner === id && h.state !== 'done')
}

export function everyMine(holds: readonly Hold[], id: string): boolean {
  return holds.every((h) => h.owner === id)
}

export function daysOfWorker(holds: readonly Hold[], id: WorkerId): bigint {
  return holds.reduce((sum, h) => (h.worker === id ? sum + h.days : sum), 0n)
}

export function lastState(holds: readonly Hold[]): State {
  return holds.reduce<State>((last, h) => (h.days > 0n ? h.state : last), 'open')
}

export function hasOpen(states: readonly State[], s: State): boolean {
  return states.includes('open') || states.includes(s)
}

export function hasNext(states: readonly State[], s: State): boolean {
  return states.includes(nextState(s))
}

export function addDone(states: readonly State[]): readonly State[] {
  return [...states, 'done']
}

export function paidDays(holds: readonly Hold[]): bigint {
  const paid: readonly State[] = ['open', 'people:read']
  return holds.filter((h) => paid.includes(h.state)).reduce((sum, h) => sum + h.days, 0n)
}

export function loopState(holds: readonly Hold[], id: string): State {
  let last: State = 'open'
  for (const h of holds) {
    if (h.owner === id) last = h.state
  }
  return last
}

export function loopBoth(holds: readonly Hold[]): bigint {
  let days = 0n
  let owner: string | null = null
  for (const h of holds) {
    if (h.state === 'in-progress') days += h.days
    owner = h.owner
  }
  return owner === null ? 0n : days
}

export function countFrom(ids: readonly string[], id: string): bigint {
  const next = uncons(ids)
  if (next === null) return 0n
  return (next.head === id ? 1n : 0n) + countFrom(next.tail, id)
}

export function countDown(n: bigint, s: State): bigint {
  if (n <= 0n) return s === 'open' ? 1n : 0n
  return countDown(n - 1n, s) + (s === 'done' ? 1n : 2n)
}

export function pick<T>(flag: boolean, a: T, b: T): T {
  return flag ? a : b
}

export function pickOwner(flag: boolean, h: Hold, id: string): string {
  return pick(flag, h.owner, id)
}

export function pickState(flag: boolean, a: State): State {
  return pick(flag, a, 'done')
}

export function callsState(h: Hold): bigint {
  return stateRank(h.state) + stateRank('open') + (isOpen(nextState(h.state)) ? 1n : 0n)
}

export function callsKind(h: Hold): bigint {
  return nullKind(h.kind) + nullKind(null) + nullKind('payroll')
}

export function parse(h: Hold, id: string): Result<State, Kind> {
  if (h.owner === id) return ok(h.state)
  return err('payroll')
}

export function parsed(h: Hold, id: string): State {
  const r = parse(h, id)
  return r.ok ? r.value : 'done'
}

export function equalHolds(a: Hold, b: Hold): boolean {
  return equals(a, b) && a.days > 0n
}

export function equalStates(a: readonly State[], s: State): boolean {
  return equals(a, [s, 'done'])
}

export function stateAt(states: OrderedMap<State>, day: bigint): State {
  const found = get(states, day)
  return found ?? 'open'
}

export function setState(states: OrderedMap<State>, day: bigint): OrderedMap<State> {
  return set(states, day, 'done')
}

export function firstState(s: State): OrderedMap<State> {
  const empty: OrderedMap<State> = emptyMap()
  return set(empty, 1n, s)
}

export function paidOf(l: Leave): Paid | null {
  switch (l) {
    case 'sick':
      return 'sick'
    case 'vacation':
      return 'vacation'
    default:
      return null
  }
}

export function leaveOf(p: Paid): Leave {
  return p === 'sick' ? 'sick' : 'vacation'
}

export function rankOf(l: Leave): bigint {
  if (l === 'sick') return 1n
  return l === 'unpaid-leave' ? 2n : 3n
}

export function callsShared(p: Paid, l: Leave): bigint {
  return rankOf('sick') + rankOf(leaveOf(p)) + (p === 'sick' ? rankOf(l) : 0n) + rankOf(leaveOf('sick'))
}

export function listShared(leaves: readonly Leave[], p: Paid): readonly Leave[] {
  return p === 'sick' ? [...leaves, 'sick'] : leaves
}

export function paidOr(l: Leave, p: Paid | null): Paid {
  return l === 'sick' ? 'sick' : (p ?? 'sick')
}

export function allows(r: Rule, l: Leave, n: bigint): boolean {
  switch (r.kind) {
    case 'sick':
      return l === 'sick' && n <= r.most
    case 'other':
      return r.leave === l
  }
}

export function ruleFor(l: Leave): Rule {
  if (l === 'sick') return { kind: 'sick', most: 10n }
  return { kind: 'other', leave: 'sick' }
}

export function countSick(rules: readonly Rule[], l: Leave): bigint {
  return length(rules.filter((r) => r.kind === 'sick' || allows(r, l, 1n)))
}

export function letterRank(x: Letter, y: Letter, n: bigint): bigint {
  if (x === 'a' && y !== 'b' && n > 0n) return n
  if (y === 'c' || x === y) return n + 1n
  return x === 'w' ? n + 2n : 0n
}

export function letterIn(letters: readonly Letter[], x: Letter): boolean {
  return letters.includes('q') || letters.includes(x) || x === 'v'
}

export function applyTo(f: (s: State) => boolean, s: State): boolean {
  return f(s)
}

export function appliesOpen(s: State, id: string, other: string): boolean {
  return applyTo((x) => x === 'open' || id === other, s)
}
