export type Point = {
  readonly x: bigint
  readonly y: bigint
}

export type Path = {
  readonly points: readonly Point[]
  readonly distance: bigint
}

export function negate(p: Point): Point {
  return { x: -p.x, y: 0n - p.y }
}

export function larger(a: bigint, b: bigint): bigint {
  return a >= b ? a : b
}

export function clamp(p: Point, limit: bigint): Point {
  const x = larger(p.x, 0n)
  if (x > limit) {
    return { y: p.y, x: limit }
  } else {
    return { x, y: p.y }
  }
}

export function sum(start: Point, points: readonly Point[]): Point {
  return points.reduce((acc, p) => {
    const next: Point = { x: acc.x + p.x, y: acc.y + p.y * 2n }
    return next.x === 0n ? acc : next
  }, start)
}

export function pathTotal(path: Path): bigint {
  const origin: Point = { x: 0n, y: 0n }
  const total = sum(origin, path.points)
  return total.x + total.y + path.distance
}
