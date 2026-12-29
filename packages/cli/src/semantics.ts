import { writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Command } from './args.ts'
import { announcedNodes } from './nodes.ts'

export async function semantics(command: Extract<Command, { command: 'semantics' }>): Promise<number> {
  const { runSemantics } = await import('@zodacjs/drt/semantics')
  const seed = command.seed ?? Math.floor(Math.random() * 2 ** 31)
  process.stdout.write(`seed ${seed}\n`)
  const leanProject = resolve(command.leanProject)
  const regressions = join(leanProject, 'semantics.regressions.json')
  try {
    const nodes = announcedNodes()
    const result = await runSemantics({ leanProject, programs: command.programs, runs: command.runs, seed, nodes: nodes.map(({ name }) => name) })
    if (result.disagreements.length === 0) {
      process.stdout.write(`${result.cases} cases agree over ${result.programs} programs\n`)
      const counts = Object.entries(result.coverage).map(([key, count]) => `${key}=${count}`)
      process.stdout.write(`coverage: ${counts.join(' ')}\n`)
      return 0
    }
    for (const { function: name, args, outcomes: sides } of result.disagreements) {
      const outcomes = Object.entries(sides).map(([side, outcome]) => `${side} ${JSON.stringify(outcome)}`)
      process.stdout.write(`${name}(${args}): ${outcomes.join(', ')}\n`)
    }
    const disagreements = result.disagreements.map(({ function: name, args, outcomes }) => ({ function: name, args, outcomes }))
    const saved = { seed, programs: command.programs, runs: command.runs, disagreements }
    await writeFile(regressions, JSON.stringify(saved, null, 2) + '\n')
    process.stdout.write(`saved ${disagreements.length} disagreements to ${regressions}\n`)
    return 1
  } catch (error) {
    process.stderr.write(`zodac semantics: ${(error as Error).message}\n`)
    return 2
  }
}
