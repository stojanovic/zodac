import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { toolProject } from '../src/lean-project.ts'

const projects: string[] = []

function project(manifest?: unknown): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-lean-project-'))
  projects.push(root)
  if (manifest !== undefined) {
    fs.writeFileSync(path.join(root, 'lake-manifest.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest))
  }
  return root
}

afterEach(() => {
  for (const root of projects.splice(0)) fs.rmSync(root, { recursive: true, force: true })
})

const git = (name: string, more: object = {}) => ({ type: 'git', name, url: 'https://example.com/x', rev: 'abc', inherited: false, ...more })
const manifest = (...packages: readonly object[]) => ({ version: '1.1.0', packagesDir: '.lake/packages', packages, name: 'app' })
const libs = (...dirs: readonly string[]) => dirs.map((dir) => path.join(dir, '.lake/build/lib/lean')).join(path.delimiter)

test('without a manifest the project is its own tool', () => {
  const root = project()
  expect(toolProject(root)).toEqual({ dir: root, leanPath: libs(root) })
})

test('a relative project directory gives absolute paths', () => {
  const root = project()
  expect(toolProject(path.relative(process.cwd(), root))).toEqual({ dir: root, leanPath: libs(root) })
})

test.each([
  ['no packages', manifest()],
  ['no packages key', { version: '1.1.0' }],
])('a manifest with %s gives the project alone', (_, content) => {
  const root = project(content)
  expect(toolProject(root)).toEqual({ dir: root, leanPath: libs(root) })
})

test('a manifest without zodac keeps the project as the tool, before its packages', () => {
  const root = project(manifest(git('batteries')))
  expect(toolProject(root)).toEqual({ dir: root, leanPath: libs(root, path.join(root, '.lake/packages/batteries')) })
})

test.each([
  ['a subDir', { subDir: 'lean' }, '.lake/packages/zodac/lean'],
  ['no subDir', {}, '.lake/packages/zodac'],
  ['a null subDir', { subDir: null }, '.lake/packages/zodac'],
])('a git package with %s', (_, more, where) => {
  const root = project(manifest(git('zodac', more)))
  const dir = path.join(root, where)
  expect(toolProject(root)).toEqual({ dir, leanPath: libs(dir, root) })
})

test('git packages are looked up in the packagesDir of the manifest', () => {
  const root = project({ ...manifest(git('zodac', { subDir: 'lean' })), packagesDir: 'vendor' })
  expect(toolProject(root).dir).toBe(path.join(root, 'vendor/zodac/lean'))
})

test('without a packagesDir it is .lake/packages', () => {
  const root = project({ packages: [git('zodac')] })
  expect(toolProject(root).dir).toBe(path.join(root, '.lake/packages/zodac'))
})

test('a path package is absolute, or relative to the project', () => {
  const elsewhere = project()
  const at = (dir: string) => project(manifest({ type: 'path', name: 'zodac', dir, inherited: false }))
  expect(toolProject(at(elsewhere)).dir).toBe(elsewhere)
  const root = at('../tool/lean')
  const dir = path.resolve(root, '../tool/lean')
  expect(toolProject(root)).toEqual({ dir, leanPath: libs(dir, root) })
})

test('the tool comes first, then the project, then the other packages, whatever the order of the manifest', () => {
  const root = project(manifest(git('batteries'), git('zodac', { subDir: 'lean' }), { type: 'path', name: 'local', dir: 'local' }))
  const at = (dir: string) => path.join(root, dir)
  expect(toolProject(root).leanPath).toBe(libs(at('.lake/packages/zodac/lean'), root, at('.lake/packages/batteries'), at('local')))
})

test('a directory that two entries share is listed once', () => {
  const root = project(manifest({ type: 'path', name: 'zodac', dir: '.' }, { type: 'path', name: 'a', dir: 'a' }, { type: 'path', name: 'b', dir: 'a/' }))
  expect(toolProject(root)).toEqual({ dir: root, leanPath: libs(root, path.join(root, 'a')) })
})

test.each([
  ['that is not JSON', '{ "packages": ['],
  ['that is empty', ''],
  ['that is not an object', '[]'],
  ['whose packages are not an array', { packages: {} }],
  ['with a packagesDir that is not a string', { packagesDir: 1, packages: [] }],
  ['with a package that is not an object', { packages: [null] }],
  ['with a package that has no name', { packages: [{ type: 'path', dir: 'x' }] }],
  ['with a path package that has no dir', { packages: [{ type: 'path', name: 'zodac' }] }],
  ['with a subDir that is not a string', { packages: [git('zodac', { subDir: 1 })] }],
  ['with a package of an unknown type', { packages: [{ type: 'tarball', name: 'zodac' }] }],
])('a manifest %s is an error that names the file', (_, content) => {
  const root = project(content)
  expect(() => toolProject(root)).toThrow(path.join(root, 'lake-manifest.json'))
})
