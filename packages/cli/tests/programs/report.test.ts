import { expect, test } from 'vitest'
import { programReport, tallyOf } from '../../src/programs/report.ts'

const none = { proven: 0, unproven: 0, blocked: 0, timeout: 0 }

test('the report has a line per shape, by share and then name, and the seconds last', () => {
  const tally = {
    reduce: { ...none, proven: 4 },
    filter: { ...none, proven: 4 },
    'call-chain': { ...none, blocked: 2 },
    map: { proven: 1, unproven: 1, blocked: 3, timeout: 1 },
    'every-some': { ...none, unproven: 12 },
  }
  expect(programReport({ seed: 7, programs: 5, seconds: 42, tally })).toBe(
    [
      'seed 7, 5 programs',
      '',
      'shape       written  proven  unproven  blocked  over time  share',
      'every-some       12       0        12        0          0     0%',
      'map               6       1         1        3          1    33%',
      'filter            4       4         0        0          0   100%',
      'reduce            4       4         0        0          0   100%',
      'call-chain        2       0         0        2          0      -',
      '',
      '42 seconds',
      '',
    ].join('\n'),
  )
})

test('a share is rounded down, so one unproven function is enough to miss 100%', () => {
  const report = programReport({ seed: 1, programs: 1, seconds: 1, tally: { map: { ...none, proven: 999, unproven: 1 } } })
  expect(report).toContain(' 99%')
  expect(report).not.toContain('100%')
})

test('shapes with the same printed share are sorted by name', () => {
  const tally = {
    reduce: { ...none, proven: 332, unproven: 668 },
    filter: { ...none, proven: 339, unproven: 661 },
    map: { ...none, proven: 331, unproven: 669 },
  }
  const lines = programReport({ seed: 1, programs: 1, seconds: 1, tally }).split('\n')
  expect(lines.slice(3, 6).map((line) => line.split(' ')[0])).toEqual(['filter', 'map', 'reduce'])
})

test('the tally counts judged functions by status', () => {
  const tally = tallyOf([
    {
      id: 'A',
      kind: 'judged',
      functions: [
        { name: 'f', shape: 'map', status: 'proven' },
        { name: 'g', shape: 'map', status: 'unproven' },
        { name: 'h', shape: 'constructor', status: 'blocked' },
      ],
    },
    { id: 'B', kind: 'judged', functions: [{ name: 'f', shape: 'map', status: 'proven' }] },
  ])
  expect(tally).toEqual({ map: { ...none, proven: 2, unproven: 1 }, constructor: { ...none, blocked: 1 } })
})

test('the tally counts every shape of a program that ran over the time limit', () => {
  expect(tallyOf([{ id: 'A', kind: 'timeout', detail: 'late', shapes: ['map', 'map', 'filter'], isCompared: true }])).toEqual({
    map: { ...none, timeout: 2 },
    filter: { ...none, timeout: 1 },
  })
})

test.each(['rejected', 'unbuilt', 'refused', 'disagrees'] as const)('the tally leaves out a program that is %s', (kind) => {
  expect(tallyOf([{ id: 'A', kind, detail: 'why' }])).toEqual({})
})
