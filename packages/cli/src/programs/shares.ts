export type Share = { readonly proven: number; readonly judged: number; readonly decision?: string }
export type Shares = {
  readonly version: 1
  readonly seed: number
  readonly programs: number
  readonly shapes: Readonly<Record<string, Share>>
  /** The decision for each shape that is gone, which has no share to carry it. */
  readonly removed?: Readonly<Record<string, string>>
  /** The decision for another seed or fewer programs, which can hide a share that fell. */
  readonly sample?: string
}
export type Tally = Readonly<Record<string, { readonly proven: number; readonly unproven: number; readonly blocked: number; readonly timeout: number }>>

type Keys = { readonly required: readonly string[]; readonly optional?: readonly string[] }

function object(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${path === '' ? 'the shares file' : `'${path}'`} must be a JSON object`)
  }
  return value as Record<string, unknown>
}

function fields(value: unknown, path: string, { required, optional = [] }: Keys): Record<string, unknown> {
  const record = object(value, path)
  const name = (key: string) => (path === '' ? key : `${path}.${key}`)
  const known = [...required, ...optional]
  const unknown = Object.keys(record).find((key) => !known.includes(key))
  if (unknown !== undefined) throw new Error(`unknown key '${name(unknown)}': use only ${known.join(', ')}`)
  const missing = required.find((key) => !Object.hasOwn(record, key))
  if (missing !== undefined) throw new Error(`missing key '${name(missing)}'`)
  return record
}

function count(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`'${path}' is ${JSON.stringify(value)}: use a whole number from 0 up`)
  }
  return value
}

function decisionId(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`'${path}' must be the id of a decision`)
  return value
}

function parseShare(value: unknown, path: string): Share {
  const record = fields(value, path, { required: ['proven', 'judged'], optional: ['decision'] })
  const proven = count(record.proven, `${path}.proven`)
  const judged = count(record.judged, `${path}.judged`)
  if (proven > judged) throw new Error(`'${path}.proven' is ${proven}, more than the ${judged} judged`)
  return { proven, judged, ...(Object.hasOwn(record, 'decision') ? { decision: decisionId(record.decision, `${path}.decision`) } : {}) }
}

function each<T>(value: unknown, path: string, item: (value: unknown, path: string) => T): Record<string, T> {
  return Object.fromEntries(Object.entries(object(value, path)).map(([name, entry]) => [name, item(entry, `${path}.${name}`)]))
}

export function parseShares(text: string): Shares {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    throw new Error(`the shares file is not JSON: ${(error as Error).message}`, { cause: error })
  }
  const top = fields(json, '', { required: ['version', 'seed', 'programs', 'shapes'], optional: ['removed', 'sample'] })
  if (top.version !== 1) throw new Error(`'version' must be 1`)
  if (count(top.programs, 'programs') === 0) throw new Error("'programs' is 0: use a whole number from 1 up")
  return {
    version: 1,
    seed: count(top.seed, 'seed'),
    programs: count(top.programs, 'programs'),
    shapes: each(top.shapes, 'shapes', parseShare),
    ...(Object.hasOwn(top, 'removed') ? { removed: each(top.removed, 'removed', decisionId) } : {}),
    ...(Object.hasOwn(top, 'sample') ? { sample: decisionId(top.sample, 'sample') } : {}),
  }
}

function byName<T>(record: Readonly<Record<string, T>>): Record<string, T> {
  return Object.fromEntries(
    Object.keys(record)
      .toSorted()
      .map((name) => [name, record[name] as T]),
  )
}

export function renderShares(shares: Shares): string {
  const shapes = Object.entries(byName(shares.shapes)).map(([shape, { proven, judged, decision }]) => [shape, { proven, judged, decision }])
  const ordered = {
    version: shares.version,
    seed: shares.seed,
    programs: shares.programs,
    shapes: Object.fromEntries(shapes),
    removed: shares.removed && byName(shares.removed),
    sample: shares.sample,
  }
  return `${JSON.stringify(ordered, null, 2)}\n`
}

/** `judged` is proven + unproven + timeout. A blocked function counts for neither, because its own proof was never the problem. */
export function sharesOf(tally: Tally): Readonly<Record<string, Share>> {
  return Object.fromEntries(Object.entries(tally).map(([shape, { proven, unproven, timeout }]) => [shape, { proven, judged: proven + unproven + timeout }]))
}

/** Only an own key counts: a shape may be called `constructor`. */
function own<T>(record: Readonly<Record<string, T>> | undefined, name: string): T | undefined {
  return record !== undefined && Object.hasOwn(record, name) ? record[name] : undefined
}

function shareOf(shapes: Shares['shapes'], shape: string): Share | undefined {
  const share = own(shapes, shape)
  return share === undefined || share.judged === 0 ? undefined : share
}

function isLower(now: Share, before: Share): boolean {
  return BigInt(now.proven) * BigInt(before.judged) < BigInt(before.proven) * BigInt(now.judged)
}

/** One line per shape whose share is lower than before, or that is gone. Compared in whole numbers, never as rounded percentages. */
export function fallen(before: Shares['shapes'], now: Shares['shapes']): readonly { readonly shape: string; readonly text: string }[] {
  return Object.keys(before)
    .toSorted()
    .flatMap((shape) => {
      const old = shareOf(before, shape)
      if (old === undefined) return []
      const share = shareOf(now, shape)
      const was = `before ${old.proven} of ${old.judged}`
      if (share === undefined) return [{ shape, text: `${shape}: no longer generated, ${was}` }]
      return isLower(share, old) ? [{ shape, text: `${shape}: ${share.proven} of ${share.judged} proven, ${was}` }] : []
    })
}

type Sample = Pick<Shares, 'seed' | 'programs'>

/** More programs of the same seed hold all the earlier ones, so only another seed or fewer programs count as another sample. */
function otherSample(before: Sample, now: Sample): string | undefined {
  if (now.seed === before.seed && now.programs >= before.programs) return undefined
  return `the sample: ${now.programs} programs of seed ${now.seed}, before ${before.programs} of seed ${before.seed}`
}

/**
 * The next committed file. A shape that fell gets `decision`, and so does another sample; without one this throws and
 * names them. A shape keeps an old decision until its share rises, so that a second update does not lose it.
 */
export function updated(before: Shares | undefined, now: Omit<Shares, 'version'>, decision: string | undefined): Shares {
  const fell = fallen(before?.shapes ?? {}, now.shapes)
  const given = decision ?? ''
  const sampled = before && otherSample(before, now)
  const changes = [...(sampled === undefined ? [] : [sampled]), ...fell.map(({ text }) => text)]
  if (changes.length > 0 && given.trim() === '') {
    throw new Error(`a share may go down only with a developer's decision:\n${changes.join('\n')}`)
  }
  const decided = new Map(fell.map(({ shape }) => [shape, given]))
  const isGone = (shape: string) => shareOf(now.shapes, shape) === undefined
  const next = ([shape, { proven, judged }]: [string, Share]): [string, Share] => {
    const old = own(before?.shapes, shape)
    const reason = decided.get(shape) ?? (old !== undefined && !isLower(old, { proven, judged }) ? old.decision : undefined)
    return [shape, { proven, judged, ...(reason === undefined ? {} : { decision: reason }) }]
  }
  const removed = [...Object.entries(before?.removed ?? {}), ...decided].filter(([shape]) => isGone(shape))
  return {
    version: 1,
    seed: now.seed,
    programs: now.programs,
    shapes: Object.fromEntries(
      Object.entries(now.shapes)
        .filter(([shape]) => !isGone(shape))
        .map(next),
    ),
    ...(removed.length > 0 ? { removed: Object.fromEntries(removed) } : {}),
    ...(sampled !== undefined ? { sample: given } : before?.sample === undefined ? {} : { sample: before.sample }),
  }
}

/** What is wrong with `current` compared with an earlier commit's file: a shape fell without a new decision that a developer closed. */
export function undecided(base: Shares, current: Shares, developerDecisions: ReadonlySet<string>): readonly string[] {
  const sampled = otherSample(base, current)
  const sample =
    sampled === undefined ? [] : unsettled({ text: sampled, place: 'sample', decision: current.sample, earlier: [base.sample] }, developerDecisions)
  const shapes = fallen(base.shapes, current.shapes).flatMap(({ shape, text }) => {
    const share = shareOf(current.shapes, shape)
    const decision = share === undefined ? own(current.removed, shape) : share.decision
    const place = share === undefined ? `removed.${shape}` : `shapes.${shape}.decision`
    const earlier = [own(base.shapes, shape)?.decision, own(base.removed, shape)]
    return unsettled({ text, place, decision, earlier }, developerDecisions)
  })
  return [...sample, ...shapes]
}

type Change = { readonly text: string; readonly place: string; readonly decision: string | undefined; readonly earlier: readonly (string | undefined)[] }

function unsettled({ text, place, decision, earlier }: Change, developerDecisions: ReadonlySet<string>): readonly string[] {
  if (decision === undefined) return [`${text}. Name the developer's decision in '${place}'`]
  if (earlier.includes(decision)) return [`${text}. The decision '${decision}' was for an earlier change: this one needs its own`]
  return developerDecisions.has(decision) ? [] : [`${text}. '${decision}' is not a new decision a developer closed`]
}
