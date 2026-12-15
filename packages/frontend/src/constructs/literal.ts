import type { ts } from '../checker.ts'
import type { Site } from '../context.ts'
import { INT, type Typed } from '../typed.ts'

export function compileLiteral(_site: Site, node: ts.BigIntLiteral): Typed {
  return { kind: 'int', type: INT, value: BigInt(node.text.slice(0, -1)).toString() }
}
