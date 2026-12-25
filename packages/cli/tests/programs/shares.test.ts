import { describe, expect, test } from 'vitest'
import { fallen, parseShares, renderShares, sharesOf, undecided, updated } from '../../src/programs/shares.ts'
import type { Share, Shares } from '../../src/programs/shares.ts'

const share = (proven: number, judged: number, decision?: string): Share => ({ proven, judged, ...(decision === undefined ? {} : { decision }) })
const file = (shapes: Shares['shapes'], removed?: Shares['removed']): Shares => ({
  version: 1,
  seed: 7,
  programs: 200,
  shapes,
  ...(removed === undefined ? {} : { removed }),
})
const json = (change: Record<string, unknown>) => JSON.stringify({ ...file({ map: share(3, 4) }), ...change })
const shapeJson = (value: unknown) => json({ shapes: { map: value } })
const closed = new Set(['new-one', 'old-one'])

describe('parseShares', () => {
  test('reads every documented key', () => {
    const shares = file({ map: share(3, 4, 'd1'), filter: share(0, 0) }, { reduce: 'd2' })
    expect(parseShares(JSON.stringify(shares))).toEqual(shares)
  })

  test.each([
    ['text that is not JSON', '{', 'not JSON'],
    ['an array', '[]', 'must be a JSON object'],
    ['null', 'null', 'must be a JSON object'],
    ['another version', json({ version: 2 }), "'version' must be 1"],
    ['a version as text', json({ version: '1' }), "'version' must be 1"],
    ['a missing key', json({ seed: undefined }), "missing key 'seed'"],
    ['an unknown key', json({ note: 1 }), "unknown key 'note'"],
    ['a negative seed', json({ seed: -1 }), "'seed'"],
    ['a fractional number of programs', json({ programs: 1.5 }), "'programs'"],
    ['a number too large to be exact', json({ programs: 2 ** 53 }), "'programs'"],
    ['shapes as an array', json({ shapes: [] }), "'shapes' must be a JSON object"],
    ['a shape that is no object', shapeJson(3), "'shapes.map' must be a JSON object"],
    ['an unknown key in a shape', shapeJson({ proven: 1, judged: 1, blocked: 1 }), "unknown key 'shapes.map.blocked'"],
    ['a missing key in a shape', shapeJson({ proven: 1 }), "missing key 'shapes.map.judged'"],
    ['a negative count', shapeJson({ proven: -1, judged: 1 }), "'shapes.map.proven'"],
    ['a fractional count', shapeJson({ proven: 1, judged: 1.5 }), "'shapes.map.judged'"],
    ['a count as text', shapeJson({ proven: '1', judged: 1 }), "'shapes.map.proven'"],
    ['more proven than judged', shapeJson({ proven: 5, judged: 4 }), "'shapes.map.proven' is 5, more than the 4 judged"],
    ['an empty decision', shapeJson({ proven: 1, judged: 1, decision: ' ' }), "'shapes.map.decision'"],
    ['a decision that is null', shapeJson({ proven: 1, judged: 1, decision: null }), "'shapes.map.decision'"],
    ['removed as an array', json({ removed: [] }), "'removed' must be a JSON object"],
    ['a removed shape without a decision', json({ removed: { reduce: '' } }), "'removed.reduce'"],
  ])('rejects %s', (_name, text, message) => {
    expect(() => parseShares(text)).toThrow(message)
  })
})

describe('renderShares', () => {
  test('sorts by name, indents by 2 and ends with a line break', () => {
    const text = renderShares(file({ map: share(3, 4, 'd1'), filter: share(1, 1) }, { reduce: 'd2', 'call-chain': 'd3' }))
    expect(text).toBe(`{
  "version": 1,
  "seed": 7,
  "programs": 200,
  "shapes": {
    "filter": {
      "proven": 1,
      "judged": 1
    },
    "map": {
      "proven": 3,
      "judged": 4,
      "decision": "d1"
    }
  },
  "removed": {
    "call-chain": "d3",
    "reduce": "d2"
  }
}
`)
  })

  test.each([
    ['no shapes', file({})],
    ['nothing removed', file({ map: share(3, 4), filter: share(0, 0) })],
    ['an empty removed', file({}, {})],
    ['decisions', file({ map: share(3, 4, 'd1') }, { reduce: 'd2' })],
    ['a name every object inherits', file(Object.fromEntries([['__proto__', share(1, 2)]]))],
  ])('is read back unchanged with %s', (_name, shares) => {
    const text = renderShares(shares)
    expect(parseShares(text)).toStrictEqual(shares)
    expect(renderShares(parseShares(text))).toBe(text)
  })
})

test('sharesOf counts a timeout as judged and a blocked function not at all', () => {
  expect(
    sharesOf({
      map: { proven: 5, unproven: 2, blocked: 9, timeout: 1 },
      filter: { proven: 0, unproven: 0, blocked: 3, timeout: 0 },
    }),
  ).toEqual({ map: share(5, 8), filter: share(0, 0) })
})

describe('fallen', () => {
  const texts = (before: Shares['shapes'], now: Shares['shapes']) => fallen(before, now).map(({ text }) => text)

  test('names the numbers of a share that fell', () => {
    expect(fallen({ 'union-switch': share(24, 24) }, { 'union-switch': share(20, 24) })).toEqual([
      { shape: 'union-switch', text: 'union-switch: 20 of 24 proven, before 24 of 24' },
    ])
  })

  test('notices one function of 24', () => {
    expect(texts({ map: share(24, 24) }, { map: share(23, 24) })).toEqual(['map: 23 of 24 proven, before 24 of 24'])
  })

  test.each([
    ['equal with other numbers', share(12, 24), share(25, 50)],
    ['equal at zero', share(0, 24), share(0, 3)],
    ['higher with fewer proven', share(12, 24), share(6, 7)],
  ])('accepts a share that is %s', (_name, before, now) => {
    expect(fallen({ map: before }, { map: now })).toEqual([])
  })

  test('notices a lower share with more proven', () => {
    expect(texts({ map: share(6, 7) }, { map: share(12, 24) })).toEqual(['map: 12 of 24 proven, before 6 of 7'])
  })

  test('compares exactly where a rounded product would be equal', () => {
    const large = Number.MAX_SAFE_INTEGER
    expect(texts({ map: share(large - 1, large) }, { map: share(large - 2, large - 1) })).toHaveLength(1)
  })

  test.each([
    ['is missing', {}],
    ['has nothing judged', { 'union-switch': share(0, 0) }],
  ])('a shape that %s is gone', (_name, now) => {
    expect(texts({ 'union-switch': share(24, 24) }, now)).toEqual(['union-switch: no longer generated, before 24 of 24'])
    expect(texts({ 'union-switch': share(0, 24) }, now)).toEqual(['union-switch: no longer generated, before 0 of 24'])
  })

  test('a shape without a share before cannot fall', () => {
    expect(fallen({ map: share(0, 0) }, { map: share(0, 5), filter: share(0, 5) })).toEqual([])
    expect(fallen({ map: share(0, 0) }, {})).toEqual([])
  })

  test('a name every object inherits is not found by accident', () => {
    expect(texts({ constructor: share(1, 1) }, {})).toEqual(['constructor: no longer generated, before 1 of 1'])
  })

  test('lists the shapes by name', () => {
    expect(fallen({ map: share(1, 1), filter: share(1, 1) }, {}).map(({ shape }) => shape)).toEqual(['filter', 'map'])
  })
})

describe('updated', () => {
  const next = (shapes: Shares['shapes']) => ({ seed: 7, programs: 300, shapes })

  test('takes everything from the first run', () => {
    expect(updated(undefined, next({ map: share(0, 4) }), undefined)).toStrictEqual({ version: 1, seed: 7, programs: 300, shapes: { map: share(0, 4) } })
  })

  test('gives the decision only to the shapes that fell', () => {
    const before = file({ map: share(4, 4), filter: share(4, 4), reduce: share(4, 4) })
    const now = next({ map: share(3, 4), filter: share(4, 4), reduce: share(2, 4), 'loop-sum': share(1, 4) })
    expect(updated(before, now, 'd1').shapes).toStrictEqual({
      map: share(3, 4, 'd1'),
      filter: share(4, 4),
      reduce: share(2, 4, 'd1'),
      'loop-sum': share(1, 4),
    })
  })

  test.each([undefined, '', ' '])('throws and names every shape that fell when the decision is %j', (decision) => {
    const before = file({ map: share(4, 4), filter: share(4, 4), reduce: share(4, 4) })
    const attempt = () => updated(before, next({ map: share(3, 4), reduce: share(4, 4) }), decision)
    expect(attempt).toThrow('map: 3 of 4 proven, before 4 of 4')
    expect(attempt).toThrow('filter: no longer generated, before 4 of 4')
    expect(attempt).not.toThrow('reduce')
  })

  test('a share keeps its old decision while it stays equal, and loses it when it rises', () => {
    const before = file({ map: share(3, 4, 'd1') })
    expect(updated(before, next({ map: share(6, 8) }), 'd2').shapes).toStrictEqual({ map: share(6, 8, 'd1') })
    expect(updated(before, next({ map: share(4, 4) }), 'd2').shapes).toStrictEqual({ map: share(4, 4) })
  })

  test.each([
    ['another seed', { seed: 8, programs: 200 }],
    ['fewer programs', { seed: 7, programs: 199 }],
  ])('%s needs a decision, also when no share fell', (_name, sample) => {
    const shapes = { map: share(4, 4) }
    expect(() => updated(file({ map: share(3, 4) }), { ...sample, shapes }, undefined)).toThrow('the sample')
    const written = updated(file({ map: share(3, 4) }), { ...sample, shapes }, 'new-one')
    expect(written.sample).toBe('new-one')
    expect(parseShares(renderShares(written))).toEqual(written)
    expect(updated(written, { ...sample, shapes }, undefined).sample).toBe('new-one')
    expect(undecided(file({ map: share(3, 4) }), written, closed)).toEqual([])
    expect(undecided(file({ map: share(3, 4) }), written, new Set())).toHaveLength(1)
    expect(undecided(file({ map: share(3, 4) }), { ...file(shapes), ...sample }, closed)).toHaveLength(1)
    expect(undecided({ ...file({ map: share(3, 4) }), sample: 'new-one' }, written, closed)).toHaveLength(1)
  })

  test('a decision that comes with the new numbers is not taken over', () => {
    const now = next({ map: share(3, 4, 'new-one') })
    expect(() => updated(file({ map: share(4, 4) }), now, undefined)).toThrow('map')
    expect(updated(undefined, now, undefined).shapes).toStrictEqual({ map: share(3, 4) })
  })

  test.each([
    ['is missing', {}],
    ['has nothing judged', { map: share(0, 0) }],
  ])('a shape that %s moves to removed', (_name, shapes) => {
    expect(updated(file({ map: share(4, 4, 'd1') }), next(shapes), 'd2')).toStrictEqual({
      version: 1,
      seed: 7,
      programs: 300,
      shapes: {},
      removed: { map: 'd2' },
    })
  })

  test('a removed shape keeps its decision until it is generated again', () => {
    const before = file({}, { map: 'd1', filter: 'd2' })
    expect(updated(before, next({ map: share(1, 4) }), undefined)).toStrictEqual({
      version: 1,
      seed: 7,
      programs: 300,
      shapes: { map: share(1, 4) },
      removed: { filter: 'd2' },
    })
  })
})

describe('undecided', () => {
  const base = file({ map: share(24, 24, 'old-one'), filter: share(12, 24) })

  test('accepts equal, higher and new shares without a decision', () => {
    expect(undecided(base, file({ map: share(5, 5), filter: share(25, 50), reduce: share(0, 9) }), new Set())).toEqual([])
  })

  test('reports a fall without a decision', () => {
    const problems = undecided(base, file({ map: share(23, 24), filter: share(12, 24) }), closed)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('map: 23 of 24 proven, before 24 of 24')
  })

  test('accepts one new decision for several shapes', () => {
    const current = file({ map: share(23, 24, 'new-one'), filter: share(11, 24, 'new-one') })
    expect(undecided(base, current, closed)).toEqual([])
  })

  test('reports a decision copied from the base', () => {
    const problems = undecided(base, file({ map: share(23, 24, 'old-one'), filter: share(12, 24) }), closed)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain("'old-one'")
  })

  test('accepts a decision the base has for another shape only', () => {
    expect(undecided(base, file({ map: share(24, 24), filter: share(11, 24, 'old-one') }), closed)).toEqual([])
  })

  test('reports a decision no developer closed', () => {
    const problems = undecided(base, file({ map: share(23, 24, 'by-agent'), filter: share(12, 24) }), closed)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain("'by-agent'")
  })

  test.each([
    ['missing', {}],
    ['without anything judged', { map: share(0, 0, 'new-one') }],
  ])('a shape that is %s needs a new developer decision in removed', (_name, gone) => {
    const current = (removed?: Shares['removed']) => file({ ...gone, filter: share(12, 24) }, removed)
    const refused: readonly Shares['removed'][] = [undefined, {}, { filter: 'new-one' }, { map: 'by-agent' }, { map: 'old-one' }]
    for (const removed of refused) {
      const problems = undecided(base, current(removed), closed)
      expect(problems).toHaveLength(1)
      expect(problems[0]).toContain('map: no longer generated, before 24 of 24')
    }
    expect(undecided(base, current({ map: 'new-one' }), closed)).toEqual([])
  })

  test('an entry in removed does not excuse a shape that is still generated', () => {
    expect(undecided(base, file({ map: share(1, 24), filter: share(12, 24) }, { map: 'new-one' }), closed)).toHaveLength(1)
  })

  test("the base's decision in removed counts as used", () => {
    const again = file({ map: share(24, 24) }, { map: 'old-one' })
    expect(undecided(again, file({}, { map: 'old-one' }), closed)).toHaveLength(1)
    expect(undecided(again, file({ map: share(1, 24, 'old-one') }), closed)).toHaveLength(1)
  })

  test('a name every object inherits has no decision by accident', () => {
    expect(undecided(file({ constructor: share(1, 1) }), file({}, {}), closed)).toHaveLength(1)
  })

  test('accepts what updated writes with a new decision, and only then', () => {
    const now = { seed: 7, programs: 200, shapes: { filter: share(11, 24) } }
    expect(undecided(base, updated(base, now, 'new-one'), closed)).toEqual([])
    expect(undecided(base, updated(base, now, 'by-agent'), closed)).toHaveLength(2)
  })
})
