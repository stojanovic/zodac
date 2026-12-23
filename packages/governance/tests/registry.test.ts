import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { fullName, parseEntry, parseRegistry, type Registry, registryPath, renderRegistry } from '../src/registry.ts'

const lean = fileURLToPath(new URL('../../../lean', import.meta.url))
const hex = 'a'.repeat(64)

const property = { theorem: 'positive', sentence: 'It is positive.', assumptions: ['low: the amount is not negative'], process: 'full' }
const approval = { date: '2026-12-22', lean: '4.36.0', entries: [`approve Golden.Wallet.positive ${hex}`], signature: 'signature' }
const valid = {
  version: 1,
  module: 'Golden.Wallet.Properties',
  checks: ['Golden.Wallet.validate'],
  properties: [property],
  acceptedSurvivors: [{ module: 'Golden.Wallet', function: 'spend', change: '+ to -', reason: 'equal' }],
  approvals: [approval],
}
const parse = (change: object) => parseRegistry(JSON.stringify({ ...valid, ...change }))
const withProperty = (change: object) => () => parse({ properties: [{ ...property, ...change }] })
const withApproval = (change: object) => () => parse({ approvals: [{ ...approval, ...change }] })

test('the golden registries parse and render back to the same text', () => {
  for (const name of ['Decision', 'Ledger', 'Purchase', 'CreditWallet']) {
    const text = readFileSync(registryPath(lean, `Golden.${name}.Properties`), 'utf8')
    expect(renderRegistry(parseRegistry(text))).toBe(text)
  }
})

test('keys are written in one order, whatever order they were read in', () => {
  const frozen = { statement: hex, parts: { b: hex, a: hex }, assumes: {} }
  const full = { ...valid, properties: [{ ...property, killsNothing: 'the type holds it', frozen }] }
  const reverse = (value: object) => Object.fromEntries(Object.entries(value).toReversed())
  const reversed = reverse({ ...full, properties: full.properties.map(reverse), approvals: full.approvals.map(reverse) })
  expect(renderRegistry(parseRegistry(JSON.stringify(reversed)))).toBe(`${JSON.stringify(full, null, 2)}\n`)
})

test('a registry with nothing listed is readable', () => {
  const empty: Registry = { version: 1, module: 'Golden.Wallet.Properties', checks: [], properties: [], acceptedSurvivors: [], approvals: [] }
  expect(parseRegistry(renderRegistry(empty))).toEqual(empty)
})

test.each([
  ['an unknown key', () => parse({ extra: 1 }), "unknown key 'extra'"],
  ['an unknown key in a property', withProperty({ approved: true }), "unknown key 'properties[0].approved'"],
  ['an unknown key in an approval', withApproval({ signer: 'me' }), "unknown key 'approvals[0].signer'"],
  ['a missing key', () => parse({ approvals: undefined }), "missing key 'approvals'"],
  ['a missing property key', withProperty({ process: undefined }), "missing key 'properties[0].process'"],
  ['another version', () => parse({ version: 2 }), "'version' must be 1"],
  ['a version as text', () => parse({ version: '1' }), "'version' must be 1"],
  ['a module without a namespace', () => parse({ module: 'Properties' }), "'module' is"],
  ['a repeated theorem', () => parse({ properties: [property, property] }), "'properties[1].theorem' repeats 'positive'"],
  ['a theorem with a line break', withProperty({ theorem: 'a\nb' }), "'properties[0].theorem' is"],
  ['an empty sentence', withProperty({ sentence: '' }), "'properties[0].sentence' must be"],
  ['a sentence of spaces', withProperty({ sentence: ' \n' }), "'properties[0].sentence' must be"],
  ['an unnamed assumption', withProperty({ assumptions: ['it holds'] }), "'properties[0].assumptions[0]' is"],
  ['another process', withProperty({ process: 'none' }), "'properties[0].process' must be"],
  ['an empty killsNothing', withProperty({ killsNothing: '' }), "'properties[0].killsNothing' must be"],
  ['a frozen part that is no hash', withProperty({ frozen: { statement: hex, parts: { a: 'x' }, assumes: {} } }), "'properties[0].frozen.parts.a' is"],
  ['a repeated check', () => parse({ checks: ['A.b', 'A.b'] }), "'checks[1]' repeats"],
  ['a day that does not exist', withApproval({ date: '2026-02-30' }), "'approvals[0].date' is"],
  ['a month that does not exist', withApproval({ date: '2026-13-01' }), "'approvals[0].date' is"],
  ['a date with a time', withApproval({ date: '2026-12-22T00:00:00Z' }), "'approvals[0].date' is"],
  ['no entries', withApproval({ entries: [] }), "'approvals[0].entries' must name"],
  ['a malformed entry', withApproval({ entries: ['approve x'] }), "'approvals[0].entries[0]' is"],
  ['two entries for one theorem', withApproval({ entries: [`approve A.b ${hex}`, `retire A.b ${hex}`] }), "'approvals[0].entries[1]' repeats 'A.b'"],
  ['no signature', withApproval({ signature: '' }), "'approvals[0].signature' must be"],
  ['a list that is not one', () => parse({ properties: {} }), "'properties' must be an array"],
  ['text that is not JSON', () => parseRegistry('{'), 'not JSON'],
  ['null', () => parseRegistry('null'), 'the registry must be a JSON object'],
])('rejects %s and names it', (_, act, message) => {
  expect(act).toThrow(message)
})

test('an entry is one action, one full name and one hash, and nothing else', () => {
  expect(parseEntry(`retire Golden.Wallet.x₁' ${hex}`)).toEqual({ action: 'retire', theorem: "Golden.Wallet.x₁'", digest: hex })
  for (const entry of [
    `approve A.b ${hex}\napprove A.c ${hex}`,
    `approve A.b ${hex}\n`,
    `approve A.b\u2028 ${hex}`,
    `approve b ${hex}`,
    `approve A.b  ${hex}`,
    `approve A.b ${hex.toUpperCase()}`,
    `approve A.b ${hex}0`,
    `Approve A.b ${hex}`,
    ` approve A.b ${hex}`,
  ]) {
    expect(parseEntry(entry)).toBeUndefined()
  }
})

test('names and paths follow the module', () => {
  expect(registryPath('lean', 'Golden.Wallet.Properties')).toBe('lean/Golden/Wallet/Properties.registry.json')
  expect(fullName('Golden.Wallet.Properties', 'positive')).toBe('Golden.Wallet.positive')
})
