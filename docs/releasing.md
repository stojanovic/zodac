# Releasing

For the person who publishes. Agents prepare a release and never publish one.

A project gets Zodac's Lean code from the commit a release was packed from, and checks it by hash. So the commit has to be on GitHub before the packages are on npm, and it must never be rewritten.

## Before

1. Set the new version in `packages/cli/package.json`, `packages/stdlib/package.json` and `packages/lint/package.json`, and describe it in [CHANGELOG.md](../CHANGELOG.md).
2. Run `pnpm zodac compile --config zodac.config.json`, commit, and push to `main`.
3. Wait until every job of CI has passed for that commit, the install test too.

## Publish

For the first release only: sign in at [npmjs.com](https://www.npmjs.com), turn on two-factor authentication, and create the organization `zodacjs`. The names of the packages start with it, because `zodac` was taken.

```sh
npm login
pnpm build --release
```

`--release` refuses a checkout with changes, or a commit that is not on `origin/main`. It publishes nothing, and prints three `npm publish` commands. Run them in that order: the CLI needs the library.

npm never takes the same version twice. If something is wrong after the first command, correct it and release the next version.

## After

1. Tag the commit and push the tag: `git tag v<version> && git push origin v<version>`.
2. In an empty folder, follow [Getting started](getting-started.md) up to step 2, with the packages from npm.
3. Create a release on GitHub from the tag, with the text of the changelog.
