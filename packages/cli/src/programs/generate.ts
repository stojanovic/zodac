import type { Program } from './program.ts'
import { randomFrom } from './random.ts'
import { LIST_SHAPES } from './shapes-lists.ts'
import { ORDINARY_SHAPES } from './shapes-ordinary.ts'
import { TEXT_SHAPES } from './shapes-text.ts'
import { VALUE_SHAPES } from './shapes-values.ts'
import { createWorld, type ShapeWriter } from './world.ts'

const WRITERS: readonly ShapeWriter[] = [...VALUE_SHAPES, ...LIST_SHAPES, ...TEXT_SHAPES, ...ORDINARY_SHAPES]

export const SHAPES: readonly string[] = WRITERS.map((writer) => writer.shape)
export const SHAPES_PER_PROGRAM = 6

/** Depends on nothing but its arguments, so one program can be made again on its own. */
export function generateProgram(seed: number, index: number): Program {
  if (!Number.isSafeInteger(index) || index < 0) throw new RangeError(`programs are numbered from 0, so there is no program ${index}`)
  const world = createWorld(randomFrom(seed, 'program', index), writerOf)
  for (let slot = 0; slot < SHAPES_PER_PROGRAM; slot++) world.use(dealt(seed, index * SHAPES_PER_PROGRAM + slot))
  return world.program()
}

/** Every round of the deck has each shape once, so all shapes are written about equally often. */
function dealt(seed: number, slot: number): string {
  const round = Math.floor(slot / SHAPES.length)
  return randomFrom(seed, 'deck', round).shuffled(SHAPES)[slot % SHAPES.length] as string
}

function writerOf(shape: string): ShapeWriter {
  const found = WRITERS.find((writer) => writer.shape === shape)
  if (found === undefined) throw new Error(`no writer for ${shape}`)
  return found
}
