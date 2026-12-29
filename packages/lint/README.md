# @zodacjs/lint

Reports code Zodac cannot translate while you type, with the same codes and rewrites as `zodac compile`. One plugin works in ESLint and in oxlint. Use the one your project already has.

The rules apply only to theorem files: `.theorem.ts`, `.zodac.ts` and `.lean.ts`. The rest of your code keeps its own rules.

## ESLint

ESLint 10 with a flat config, and `@typescript-eslint/parser` to read TypeScript. Add this entry to `eslint.config.mjs`:

```js eslint.config.mjs
import parser from '@typescript-eslint/parser'
import zodac, { recommended, THEOREM_SUFFIXES } from '@zodacjs/lint'

export default [
  {
    files: THEOREM_SUFFIXES.map((suffix) => `**/*${suffix}`),
    languageOptions: { parser },
    plugins: { subset: zodac },
    rules: recommended,
  },
]
```

The plugin's key must be `subset`, because the rule names in `recommended` start with it.

## oxlint

oxlint reads TypeScript itself, so it needs no parser. Use a TypeScript config, `oxlint.config.ts`, so that the rule list can be imported:

```ts oxlint.config.ts
import { recommended, THEOREM_SUFFIXES } from '@zodacjs/lint'

export default {
  jsPlugins: ['@zodacjs/lint'],
  overrides: [
    {
      files: THEOREM_SUFFIXES.map((suffix) => `**/*${suffix}`),
      rules: recommended,
    },
  ],
}
```

## Check that it works

Save this as `check.theorem.ts` and run your linter. It must report `S101` and `S107`:

```ts check.theorem.ts
export function check(a: bigint): boolean {
  const count = 1
  return a == 0n
}
```

Then delete the file. If nothing is reported, the config does not match the file's name or the plugin did not load.

## In the editor and in CI

- **Editor:** the ESLint and oxc extensions read the same config, so nothing more is needed.
- **CI:** run your usual lint command. Do not ignore theorem files, and do not turn a `subset` rule off in a file: the compiler rejects the same code.
- **Agents:** run the linter on each theorem file an agent edits, so that it sees the code and the rewrite at once.

The linter does not know types, so it cannot find every problem: a condition that is not a boolean (S106) or a division by a value that may be zero (S110) shows only when you run `zodac compile`. Compile decides what is accepted.
