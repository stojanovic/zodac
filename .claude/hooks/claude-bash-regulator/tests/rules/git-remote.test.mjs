import { describe, test, expect } from 'vitest'
import { evaluateCommand } from '../../src/evaluate-command.mjs'
import { rules } from '../../src/rules.mjs'

const decide = (command) => evaluateCommand({ command, rules })

describe('git push', () => {
  test.each([
    'git push origin fix-typo',
    'git push -u origin claude/fix-typo-Ab12',
    'git push --set-upstream origin release/1.2_x',
    'git push origin main-fixes',
    'git push origin feature/main',
    'git status && git push origin fix-typo',
  ])('"%s" -> allow', (command) => {
    expect(decide(command).decision).toBe('allow')
  })

  test.each([
    ['main', 'git push origin main'],
    ['main with upstream', 'git push -u origin main'],
    ['quoted main', 'git push origin "main"'],
    ['main by its full ref', 'git push origin refs/heads/main'],
    ['main by its partial ref', 'git push origin heads/main'],
    ['main as the target of a refspec', 'git push origin fix-typo:main'],
    ['any refspec', 'git push origin fix-typo:other'],
    ['deleting a branch', 'git push origin :main'],
    ['the current branch, which may be main', 'git push'],
    ['no branch named', 'git push origin'],
    ['HEAD, which may be main', 'git push origin HEAD'],
    ['@, which is HEAD', 'git push origin @'],
    ['a second branch', 'git push origin fix-typo main'],
    ['a variable', 'git push origin $BRANCH'],
    ['a quoted variable', 'git push origin "$BRANCH"'],
    ['a substitution', 'git push origin $(git branch --show-current)'],
    ['a pattern', "git push origin 'ma*'"],
    ['force', 'git push --force origin fix-typo'],
    ['force after the branch', 'git push origin fix-typo --force'],
    ['force through a plus', 'git push origin +fix-typo'],
    ['all branches', 'git push --all origin'],
    ['every ref', 'git push --mirror origin'],
    ['tags', 'git push origin --tags'],
    ['a remote other than origin', 'git push upstream fix-typo'],
    ['a url', 'git push https://github.com/foo/bar fix-typo'],
    ['git options, which can change what is pushed', 'git -c remote.origin.push=fix-typo:main push origin fix-typo'],
    ['an allowed push followed by one to main', 'git push origin fix-typo && git push origin main'],
  ])('%s: "%s" -> deny', (_label, command) => {
    expect(decide(command).decision).toBe('deny')
  })

  test('the reason names the form that is allowed', () => {
    expect(decide('git push origin main').reason).toMatch(/git push origin <branch>/)
  })
})
