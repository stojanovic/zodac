import type { Value } from '@zodac/codec'
import type { AstFunction, AstModule, AstType, AstTypeDecl } from '@zodac/frontend'
import fc from 'fast-check'
import type { Call } from './protocol.ts'

type Types = ReadonlyMap<string, AstTypeDecl>

export function arbitraryFor(type: AstType, types: Types): fc.Arbitrary<Value> {
  switch (type.kind) {
    case 'int':
      return fc.oneof(fc.bigInt({ min: -1000n, max: 1000n }), fc.bigInt({ min: -(2n ** 70n), max: 2n ** 70n }))
    case 'array':
      return fc.array(arbitraryFor(type.element, types), { maxLength: 8 })
    case 'record': {
      const decl = types.get(type.name)
      if (decl === undefined) throw new Error(`unknown record type ${type.name}`)
      return fc.record(Object.fromEntries(decl.fields.map((field) => [field.name, arbitraryFor(field.type, types)])))
    }
  }
}

export function argumentsFor(fn: AstFunction, types: Types): fc.Arbitrary<Value[]> {
  return fc.tuple(...fn.params.map((param) => arbitraryFor(param.type, types)))
}

export function sampleCalls(module: AstModule, options: { readonly runs: number; readonly seed: number }): readonly Call[] {
  const types = new Map(module.types.map((decl) => [decl.name, decl]))
  return module.functions.flatMap((fn) =>
    fc.sample(argumentsFor(fn, types), { numRuns: options.runs, seed: options.seed }).map((args) => ({ function: fn.name, args })),
  )
}
