import { defineConfig } from 'vitest/config'

// One runner for the whole repo: each package under packages/ and examples/ is its
// own project, and the repo tooling (the Bash regulator, the decision log, the word
// blocklist) is one more.
export default defineConfig({
  test: {
    globalSetup: ['./scripts/lean-prebuild.setup.mjs'],
    projects: [
      'packages/*',
      'examples/*',
      {
        test: {
          name: 'tooling',
          include: ['scripts/**/*.test.mjs', '.claude/**/tests/**/*.test.mjs', '.claude/scripts/**/*.test.mjs'],
        },
      },
    ],
  },
})
