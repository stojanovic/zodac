# zodac.config.json

A project lists its theorem files in `zodac.config.json`. `zodac compile`, `zodac verify` and `zodac drt` take it with `--config <path>` and run on every module it lists, in its order. The single-file form (`zodac compile <file> --module <Module.Name>`) keeps working without a config.

## Format

```json
{
  "sourceRoot": ".",
  "lean": "lean",
  "modules": [
    { "file": "src/money.theorem.ts", "module": "Wallet.Money", "mustProve": true },
    { "file": "src/rules.lean.ts", "module": "Wallet.Rules", "mustProve": true },
    { "file": "src/experiments.zodac.ts", "module": "Wallet.Experiments", "mustProve": false }
  ]
}
```

| Key | Meaning |
| --- | --- |
| `sourceRoot` | The directory import paths and an AST's `source` are relative to. |
| `lean` | The Lake project the generated Lean, the AST JSON and the reports go to. |
| `modules` | Every theorem file, in build order. Not empty. |
| `modules[i].file` | The theorem file. It ends in `.theorem.ts`, `.zodac.ts` or `.lean.ts` and lies inside `sourceRoot`. |
| `modules[i].module` | Its Lean module name: dotted capitalised names like `Golden.Purchase`. |
| `modules[i].mustProve` | `true` when an unproven function in this module fails `verify`; `false` when it is a warning. |

Every path is relative to the directory holding the config. Each key is required, and any other key is an error naming it, as are a repeated `file` or `module`.

**Order is dependency order.** A module may import only modules listed before it. `compile`, `verify` and `drt` stop with exit code 2 when a module imports one listed after it, or one the config does not list.

## `zodac verify --config`

For each module, `verify` builds the equivalence module, runs `check-statements` as the single-module form does, and writes `<lean>/<Module/Path>.report.json`:

```json
{
  "module": "Wallet.Money",
  "mustProve": true,
  "proven": 1,
  "total": 2,
  "functions": [
    { "name": "low", "verdict": "proven", "reasons": [], "constructs": ["minmax"] },
    { "name": "total", "verdict": "unproven", "reasons": ["statement mismatch"], "constructs": ["recursion:uncons", "uncons"] }
  ]
}
```

`verdict` is `proven` only when `check-statements` proved the function; anything else is `unproven`, with the checker's reasons. `constructs` lists, in this order, the constructs the function uses, read from the module's AST:

| Construct | The function |
| --- | --- |
| `recursion:union`, `recursion:uncons`, `recursion:countdown` | recurses in that form (the AST's `recursion.kind`) |
| `closure` | builds a function value |
| `apply` | calls a function value |
| `lambda` | is a lifted lambda, or the function one was lifted from |
| `generic` | has type parameters |
| `import` | calls a function of an imported module |
| `update` | uses record spread, `{ ...r, f: v }` |
| `array` | writes an array literal |
| `uncons` | calls `uncons` |
| `every`, `some` | calls `every` or `some` |
| `minmax` | calls `min` or `max` |

It then prints, per module, proven/total, and per construct, the number of functions using it, how many of them are proven and the share, marking a share below 90%. Unproven functions are printed as errors for a `mustProve` module and as warnings otherwise.

Exit codes: 1 when a `mustProve` module has an unproven function, otherwise 0; 2 when the config is invalid or the tooling fails (`lake` missing, an AST file missing, checker output that does not match the AST).

## `zodac compile --config` and `zodac drt --config`

`compile` compiles each module in order, passing the config's file-to-module map to the frontend so imports resolve, and stops at the first module that fails. `drt` runs each module's comparison with `--runs` and `--seed` and exits with the worst code of all modules. Like `compile`, it passes the config's file-to-module map to the frontend; the single-file `zodac drt <file>` has no map, so it rejects a file that imports another theorem file. CI (`scripts/drt-ci.mjs`) runs `zodac drt --config zodac.config.json`, so its DRT targets are the config's modules.
