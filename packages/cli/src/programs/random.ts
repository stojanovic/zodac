import { createHash } from 'node:crypto'

export type Random = {
  /** Both ends included. */
  readonly int: (min: number, max: number) => number
  readonly pick: <T>(items: readonly T[]) => T
  readonly chance: (percent: number) => boolean
  readonly shuffled: <T>(items: readonly T[]) => readonly T[]
}

/** The same parts always give the same sequence, and different parts independent ones. */
export function randomFrom(...parts: readonly (string | number)[]): Random {
  const next = mulberry32(createHash('sha256').update(JSON.stringify(parts)).digest().readUInt32BE(0))
  const int = (min: number, max: number): number => {
    if (max < min) throw new RangeError(`no whole number from ${min} to ${max}`)
    return min + Math.floor(next() * (max - min + 1))
  }
  return {
    int,
    pick: (items) => {
      const [item] = items.slice(int(0, items.length - 1))
      return item as (typeof items)[number]
    },
    chance: (percent) => next() * 100 < percent,
    shuffled: (items) => {
      const left = [...items]
      return items.flatMap(() => left.splice(int(0, left.length - 1), 1))
    },
  }
}

function mulberry32(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}
