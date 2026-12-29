# Changelog

`@zodacjs/cli`, `@zodacjs/stdlib` and `@zodacjs/lint` are released together, with one version. [Upgrade](docs/installing.md#upgrade) all three in one change.

## 1.0.1

- Without Lean, `zodac` says how to install it, in place of `spawn lake ENOENT`.
- The first run says that it downloads Lean and builds Zodac, and that it is still working.
- `zodac init` prints the next commands so that they work as they are.

## 1.0.0

The first release.

- **Theorem files:** a strict part of TypeScript that Zodac compiles to Lean, with a proof for each function that the translation is right. [Writing theorem files](docs/writing-theorem-files.md) shows everything it takes.
- **Comparison with Node:** `zodac drt` runs both versions on random inputs.
- **Properties:** rules stated in Lean, tested, proven, and signed by a person. `zodac mutate` shows what no rule notices.
- **Comparing a port:** `zodac compare` runs existing code and its replacement on the same inputs. It needs no Lean.
- **Dates:** a calendar in `@zodacjs/stdlib` whose rules are proven for every day, and converters for time zones in `@zodacjs/stdlib/edge`.
- **Lint plugin** for ESLint and oxlint.
- **Claude Code:** agents and commands that go from a sentence to a proven rule, and a guard that keeps an agent from changing a signed one.

### Known limits

- Only whole numbers, as `bigint`. Text can be compared and passed on, and nothing else.
- No generic types of your own, and no functions inside records or lists. The compiler says what to write instead.
- A few forms compile and do not prove, among them `equals` on two `T | null` or two `Result` values. The [guide](docs/writing-theorem-files.md#when-a-file-compiles-and-a-function-does-not-prove) lists the others with a way around each. The comparison with Node still covers such a function.
- `zodac mutate` does not change a constant that is imported from another file.
- [What the signing screen does not show](docs/properties.md#known-limits).
