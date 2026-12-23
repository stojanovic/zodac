import { join } from 'node:path'

/** sha256 hex of the statement, of each item it names, and of each item its assumptions reach. */
export type Frozen = {
  readonly statement: string
  readonly parts: Readonly<Record<string, string>>
  readonly assumes: Readonly<Record<string, string>>
}

export type Process = 'full' | 'before-process'

export type Property = {
  /** Without the namespace, which is the module name minus its last segment. */
  readonly theorem: string
  readonly sentence: string
  readonly assumptions: readonly string[]
  readonly process: Process
  readonly killsNothing?: string
  /** Only names what moved. Never trusted. */
  readonly frozen?: Frozen
}

export type AcceptedSurvivor = { readonly module: string; readonly function: string; readonly change: string; readonly reason: string }

export type ApprovalTerms = { readonly date: string; readonly lean: string; readonly entries: readonly string[] }

export type Approval = ApprovalTerms & { readonly signature: string }

export type Registry = {
  readonly version: 1
  readonly module: string
  readonly checks: readonly string[]
  readonly properties: readonly Property[]
  readonly acceptedSurvivors: readonly AcceptedSurvivor[]
  readonly approvals: readonly Approval[]
}

export type Entry = { readonly action: 'approve' | 'retire'; readonly theorem: string; readonly digest: string }

export class RegistryError extends Error {}

const SEGMENT = String.raw`[\p{L}_][\p{L}\p{N}_'!?]*`
const LEAN_NAME = new RegExp(String.raw`^${SEGMENT}(?:\.${SEGMENT})*$`, 'u')
const ENTRY = new RegExp(String.raw`^(approve|retire) (${SEGMENT}(?:\.${SEGMENT})+) ([0-9a-f]{64})$`, 'u')
const PROPERTY_MODULE = /^[A-Z][A-Za-z0-9_]*(?:\.[A-Z][A-Za-z0-9_]*)+$/
const SHA256 = /^[0-9a-f]{64}$/
const ASSUMPTION = /^[^:\s][^:]*: \S/

type Keys = { readonly required: readonly string[]; readonly optional?: readonly string[] }

function fields(value: unknown, path: string, { required, optional = [] }: Keys): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new RegistryError(`${path === '' ? 'the registry' : `'${path}'`} must be a JSON object`)
  }
  const record = value as Record<string, unknown>
  const name = (key: string) => (path === '' ? key : `${path}.${key}`)
  const known = [...required, ...optional]
  const unknown = Object.keys(record).find((key) => !known.includes(key))
  if (unknown !== undefined) throw new RegistryError(`unknown key '${name(unknown)}': use only ${known.join(', ')}`)
  const missing = required.find((key) => !Object.hasOwn(record, key))
  if (missing !== undefined) throw new RegistryError(`missing key '${name(missing)}'`)
  return record
}

function text(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new RegistryError(`'${path}' must be a non-empty string`)
  return value
}

function matching(value: unknown, path: string, rule: { readonly pattern: RegExp; readonly form: string }): string {
  const found = text(value, path)
  if (!rule.pattern.test(found)) throw new RegistryError(`'${path}' is ${JSON.stringify(found)}: use ${rule.form}`)
  return found
}

const leanName = { pattern: LEAN_NAME, form: 'a dotted Lean name' }
const sha256Hex = { pattern: SHA256, form: '64 lowercase hex digits' }

function list<T>(value: unknown, path: string, item: (value: unknown, path: string) => T): T[] {
  if (!Array.isArray(value)) throw new RegistryError(`'${path}' must be an array`)
  return value.map((entry: unknown, i) => item(entry, `${path}[${i}]`))
}

function rejectRepeats(names: readonly string[], path: (index: number) => string): void {
  const seen = new Set<string>()
  for (const [i, name] of names.entries()) {
    if (seen.has(name)) throw new RegistryError(`'${path(i)}' repeats '${name}': list it once`)
    seen.add(name)
  }
}

function hashes(value: unknown, path: string): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new RegistryError(`'${path}' must be a JSON object`)
  return Object.fromEntries(Object.entries(value).map(([name, hash]) => [name, matching(hash, `${path}.${name}`, sha256Hex)]))
}

function parseFrozen(value: unknown, path: string): Frozen {
  const record = fields(value, path, { required: ['statement', 'parts', 'assumes'] })
  return {
    statement: matching(record.statement, `${path}.statement`, sha256Hex),
    parts: hashes(record.parts, `${path}.parts`),
    assumes: hashes(record.assumes, `${path}.assumes`),
  }
}

function parseProperty(value: unknown, path: string): Property {
  const record = fields(value, path, {
    required: ['theorem', 'sentence', 'assumptions', 'process'],
    optional: ['killsNothing', 'frozen'],
  })
  const { process } = record
  if (process !== 'full' && process !== 'before-process') throw new RegistryError(`'${path}.process' must be 'full' or 'before-process'`)
  return {
    theorem: matching(record.theorem, `${path}.theorem`, leanName),
    sentence: text(record.sentence, `${path}.sentence`),
    assumptions: list(record.assumptions, `${path}.assumptions`, (item, at) => matching(item, at, { pattern: ASSUMPTION, form: "'name: what must hold'" })),
    process,
    ...(Object.hasOwn(record, 'killsNothing') ? { killsNothing: text(record.killsNothing, `${path}.killsNothing`) } : {}),
    ...(Object.hasOwn(record, 'frozen') ? { frozen: parseFrozen(record.frozen, `${path}.frozen`) } : {}),
  }
}

function parseSurvivor(value: unknown, path: string): AcceptedSurvivor {
  const record = fields(value, path, { required: ['module', 'function', 'change', 'reason'] })
  return {
    module: text(record.module, `${path}.module`),
    function: text(record.function, `${path}.function`),
    change: text(record.change, `${path}.change`),
    reason: text(record.reason, `${path}.reason`),
  }
}

function isDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const time = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(time.getTime()) && time.toISOString().startsWith(date)
}

export function parseEntry(entry: string): Entry | undefined {
  const [, action, theorem, digest] = ENTRY.exec(entry) ?? []
  if (action === undefined || theorem === undefined || digest === undefined) return undefined
  return { action: action as Entry['action'], theorem, digest }
}

/** Throws unless every term is one a person can sign without ambiguity; `path` prefixes the field it names. */
export function checkTerms({ date, lean, entries }: ApprovalTerms, path = ''): void {
  if (!isDate(date)) throw new RegistryError(`'${path}date' is ${JSON.stringify(date)}: use a real date as YYYY-MM-DD`)
  text(lean, `${path}lean`)
  if (entries.length === 0) throw new RegistryError(`'${path}entries' must name at least one property`)
  const theorems = entries.map((entry, i) => {
    const parsed = parseEntry(entry)
    if (parsed === undefined) {
      throw new RegistryError(`'${path}entries[${i}]' is ${JSON.stringify(entry)}: use 'approve|retire <Full.Name> <64 hex>'`)
    }
    return parsed.theorem
  })
  rejectRepeats(theorems, (i) => `${path}entries[${i}]`)
}

function parseApproval(value: unknown, path: string): Approval {
  const record = fields(value, path, { required: ['date', 'lean', 'entries', 'signature'] })
  const approval = {
    date: text(record.date, `${path}.date`),
    lean: text(record.lean, `${path}.lean`),
    entries: list(record.entries, `${path}.entries`, text),
    signature: text(record.signature, `${path}.signature`),
  }
  checkTerms(approval, `${path}.`)
  return approval
}

export function parseRegistry(source: string): Registry {
  let json: unknown
  try {
    json = JSON.parse(source)
  } catch (error) {
    throw new RegistryError(`the registry is not JSON: ${(error as Error).message}`)
  }
  const top = fields(json, '', { required: ['version', 'module', 'checks', 'properties', 'acceptedSurvivors', 'approvals'] })
  if (top.version !== 1) throw new RegistryError(`'version' must be 1`)
  const module = matching(top.module, 'module', { pattern: PROPERTY_MODULE, form: 'a name like Golden.Purchase.Properties' })
  const checks = list(top.checks, 'checks', (item, path) => matching(item, path, leanName))
  rejectRepeats(checks, (i) => `checks[${i}]`)
  const properties = list(top.properties, 'properties', parseProperty)
  rejectRepeats(
    properties.map((p) => p.theorem),
    (i) => `properties[${i}].theorem`,
  )
  return {
    version: 1,
    module,
    checks,
    properties,
    acceptedSurvivors: list(top.acceptedSurvivors, 'acceptedSurvivors', parseSurvivor),
    approvals: list(top.approvals, 'approvals', parseApproval),
  }
}

export function renderRegistry(registry: Registry): string {
  const ordered = {
    version: registry.version,
    module: registry.module,
    checks: registry.checks,
    properties: registry.properties.map((p) => ({
      theorem: p.theorem,
      sentence: p.sentence,
      assumptions: p.assumptions,
      process: p.process,
      killsNothing: p.killsNothing,
      frozen: p.frozen && { statement: p.frozen.statement, parts: p.frozen.parts, assumes: p.frozen.assumes },
    })),
    acceptedSurvivors: registry.acceptedSurvivors.map((s) => ({ module: s.module, function: s.function, change: s.change, reason: s.reason })),
    approvals: registry.approvals.map((a) => ({ date: a.date, lean: a.lean, entries: a.entries, signature: a.signature })),
  }
  return `${JSON.stringify(ordered, null, 2)}\n`
}

export function registryPath(lean: string, module: string): string {
  return join(lean, `${module.replaceAll('.', '/')}.registry.json`)
}

/** `canSpend` listed by `Golden.CreditWallet.Properties` is `Golden.CreditWallet.canSpend`. */
export function fullName(module: string, theorem: string): string {
  return `${module.slice(0, module.lastIndexOf('.'))}.${theorem}`
}
