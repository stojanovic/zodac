import { nodeEnv, sharedJsPlugins, sharedRules, testFileOverride, toolingOverride } from './oxlint-config-shared.mts'

// The root config covers the repo tooling. A package under packages/ adds its own
// oxlint.config.mts that spreads the same shared rules; oxlint applies the nearest
// config to each file, so lint runs from the root for everything.
export default {
  plugins: ['typescript', 'unicorn', 'oxc'],
  categories: { correctness: 'off' },
  env: nodeEnv,
  jsPlugins: sharedJsPlugins,
  rules: sharedRules,
  overrides: [testFileOverride, toolingOverride],
  ignorePatterns: ['node_modules/**', 'dist/**', 'coverage/**', 'lean/.lake/**', 'roadmap/workflows/**'],
}
