import { defineConfig } from 'vitest/config'

// One runner for the whole repo: each package under packages/ is its own project,
// and the repo tooling (the Bash regulator, the decision log, the word blocklist)
// is one more.
export default defineConfig({
  test: {
    projects: [
      'packages/*',
      {
        test: {
          name: 'tooling',
          include: ['scripts/**/*.test.mjs', '.claude/**/tests/**/*.test.mjs', '.claude/scripts/**/*.test.mjs'],
        },
      },
    ],
  },
})
