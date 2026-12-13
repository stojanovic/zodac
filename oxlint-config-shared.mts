import { fileURLToPath } from 'node:url'

// Absolute paths, so a package's own oxlint.config.mts can spread these from any depth.
export const sharedJsPlugins = [fileURLToPath(new URL('./oxlint-plugin/repo.mjs', import.meta.url))]

// Every rule is listed explicitly and `correctness` is off, so an oxlint upgrade changes nothing
// until a rule is added here. `error` is enforced now; `warn` is a ratchet: new code adds none,
// and a rule moves to `error` once its count reaches zero.

export const sharedRules = {
  'eslint/constructor-super': 'error',
  'eslint/for-direction': 'error',
  'eslint/getter-return': 'error',
  'eslint/no-async-promise-executor': 'error',
  'eslint/no-case-declarations': 'error',
  'eslint/no-class-assign': 'error',
  'eslint/no-compare-neg-zero': 'error',
  'eslint/no-cond-assign': ['error', 'except-parens'],
  'eslint/no-const-assign': 'error',
  'eslint/no-constant-condition': 'error',
  'eslint/no-control-regex': 'error',
  'eslint/no-debugger': 'error',
  'eslint/no-delete-var': 'error',
  'eslint/no-dupe-class-members': 'error',
  'eslint/no-dupe-else-if': 'error',
  'eslint/no-dupe-keys': 'error',
  'eslint/no-duplicate-case': 'error',
  'eslint/no-empty': 'error',
  'eslint/no-empty-character-class': 'error',
  'eslint/no-empty-pattern': 'error',
  'eslint/no-empty-static-block': 'error',
  'eslint/no-ex-assign': 'error',
  'eslint/no-extra-boolean-cast': 'error',
  'eslint/no-fallthrough': 'error',
  'eslint/no-func-assign': 'error',
  'eslint/no-global-assign': 'error',
  'eslint/no-import-assign': 'error',
  'eslint/no-invalid-regexp': 'error',
  'eslint/no-irregular-whitespace': 'error',
  'eslint/no-loss-of-precision': 'error',
  'eslint/no-misleading-character-class': 'error',
  'eslint/no-new-native-nonconstructor': 'error',
  'eslint/no-nonoctal-decimal-escape': 'error',
  'eslint/no-obj-calls': 'error',
  'eslint/no-prototype-builtins': 'error',
  'eslint/no-regex-spaces': 'error',
  'eslint/no-self-assign': 'error',
  'eslint/no-setter-return': 'error',
  'eslint/no-shadow-restricted-names': 'error',
  'eslint/no-sparse-arrays': 'error',
  'eslint/no-this-before-super': 'error',
  'eslint/no-unexpected-multiline': 'error',
  'eslint/no-unsafe-finally': 'error',
  'eslint/no-unsafe-negation': 'error',
  'eslint/no-unsafe-optional-chaining': 'error',
  'eslint/no-unused-labels': 'error',
  'eslint/no-unused-private-class-members': 'error',
  'eslint/no-useless-backreference': 'error',
  'eslint/no-useless-escape': 'error',
  'eslint/no-with': 'error',
  'eslint/require-yield': 'error',
  'eslint/use-isnan': 'error',
  'eslint/valid-typeof': 'error',
  'eslint/no-array-constructor': 'error',
  'eslint/id-denylist': ['error', 'any', 'Number', 'number', 'String', 'string', 'Boolean', 'boolean', 'Undefined', 'undefined'],

  // Prefer one typed object parameter over many positional arguments
  'eslint/max-params': ['warn', { max: 3 }],
  'repo/no-pass-through-wrapper': 'warn',
  // An await hidden in a condition is easy to miss
  'repo/no-await-in-if-condition': 'warn',
  'eslint/no-console': 'warn',
  'eslint/no-unused-vars': [
    'warn',
    {
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
      caughtErrorsIgnorePattern: '.*',
    },
  ],

  // Ratchets carried over from the earlier project; promote each to error while the count is zero
  'eslint/no-useless-assignment': 'warn',
  'eslint/no-constant-binary-expression': 'warn',
  'eslint/no-unassigned-vars': 'warn',
  'eslint/no-unreachable': 'warn',
  'eslint/no-redeclare': 'warn',
  'eslint/no-useless-catch': 'warn',
  'typescript/no-explicit-any': 'warn',
  'typescript/no-unsafe-argument': 'warn',
  'typescript/no-misused-promises': 'warn',

  'typescript/ban-ts-comment': 'error',
  'typescript/no-extra-non-null-assertion': 'error',
  'typescript/no-misused-new': 'error',
  'typescript/no-namespace': 'error',
  'typescript/no-non-null-asserted-optional-chain': 'error',
  'typescript/no-this-alias': 'error',
  'typescript/no-unnecessary-type-constraint': 'error',
  'typescript/no-unsafe-declaration-merging': 'error',
  'typescript/prefer-as-const': 'error',
  'typescript/prefer-namespace-keyword': 'error',
  'typescript/triple-slash-reference': 'error',
}

export const testFileOverride = {
  files: ['**/*.test.ts', '**/*.test.mts', '**/*.test.mjs', '**/tests/**/*.ts'],
  rules: {
    'repo/no-test-it': 'error',
  },
}

// Repo tooling prints its results; console output there is the interface, not debugging left behind.
export const toolingOverride = {
  files: ['scripts/**', '.claude/**', 'oxlint-plugin/**'],
  rules: {
    'eslint/no-console': 'off',
  },
}

export const nodeEnv = { node: true, es2024: true }
