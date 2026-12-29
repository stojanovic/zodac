import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { compileFiles, formatDiagnostic } from '@zodacjs/frontend'
import { afterAll, expect } from 'vitest'
import { type FunctionDecl, type Program, printProgram } from '../../src/programs/program.ts'
import { randomFrom } from '../../src/programs/random.ts'
import { createWorld, type ShapeWriter, type World } from '../../src/programs/world.ts'

export const SEEDS = Array.from({ length: 60 }, (_, seed) => seed)

const reference = fs.readFileSync(path.resolve(import.meta.dirname, 'shapes.theorem.ts.txt'), 'utf8')
/** The reference example of each shape. */
export const examples = new Map([...reference.matchAll(/^\/\/ ([a-z-]+)\n(export function [^]*?\n\})$/gm)].map(([, shape = '', text = '']) => [shape, text]))

type Fixture = {
  readonly writer: (shape: string) => ShapeWriter
  readonly worldOf: (...parts: readonly (string | number)[]) => World
  /** The shape alone in a program, once per seed. */
  readonly writtenAlone: (shape: string) => readonly { readonly fn: FunctionDecl; readonly program: Program }[]
  /** Fails with the source and the diagnostics of the first programs the frontend rejects. */
  readonly expectAccepted: (group: string, programs: readonly Program[]) => void
}

/** `label` keeps the random programs of one test file apart from those of another. */
export function fixtureFor(shapes: readonly ShapeWriter[], label: string): Fixture {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-shapes-'))
  fs.mkdirSync(path.join(dir, 'node_modules/@zodacjs'), { recursive: true })
  fs.symlinkSync(path.resolve(import.meta.dirname, '../../../stdlib'), path.join(dir, 'node_modules/@zodacjs/stdlib'))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  const writer = (shape: string): ShapeWriter => {
    const found = shapes.find((candidate) => candidate.shape === shape)
    if (found === undefined) throw new Error(`no writer for ${shape}`)
    return found
  }
  const worldOf = (...parts: readonly (string | number)[]): World => createWorld(randomFrom(label, ...parts), writer)
  return {
    writer,
    worldOf,
    writtenAlone: (shape) =>
      SEEDS.map((seed) => {
        const world = worldOf(shape, seed)
        const fn = writer(shape).write(world)
        return { fn, program: world.program() }
      }),
    expectAccepted: (group, programs) => {
      const sources = programs.map((program, seed) => ({ seed, file: `${group.replaceAll('-', '')}${seed}.theorem.ts`, text: printProgram(program) }))
      for (const { file, text } of sources) fs.writeFileSync(path.join(dir, file), text)
      const { diagnostics } = compileFiles(
        sources.map(({ file }) => path.join(dir, file)),
        { sourceRoot: dir },
      )
      const rejected = sources.flatMap(({ seed, file, text }) => {
        const found = diagnostics.filter((diagnostic) => diagnostic.file === file).map(formatDiagnostic)
        return found.length === 0 ? [] : [`${group}, seed ${seed}\n${found.join('\n')}\n\n${text}`]
      })
      if (rejected.length > 0) throw new Error(`${rejected.length} of ${sources.length} programs rejected\n\n${rejected.slice(0, 3).join('\n')}`)
      expect(diagnostics).toEqual([])
    },
  }
}
