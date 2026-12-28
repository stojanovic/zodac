# Comparing a port with the code it replaces

When you move existing code to a theorem file, the first question is whether it still does the same. `zodac compare` runs the old and the new code on the same inputs and shows where they differ. It needs no Lean and no config, so you can use it before you prove anything, and also for a rewrite that has nothing to do with Zodac.

**No difference found is evidence, not proof.** It says something about the inputs that ran and nothing about the others. Zodac's proofs are about the new code alone: they show that the Lean equals the TypeScript, and that your rules hold for it. This comparison is the only link to the old code.

## An example

A library charges 10 cents for each day a book is late, after three free days, up to a limit:

```ts old-fee.ts
export function lateFee(daysLate: number, isMember: boolean): number {
  if (daysLate <= 3) return 0
  return Math.min((daysLate - 3) * 0.1, isMember ? 2 : 5)
}
```

The port counts in whole cents:

```ts late-fee.theorem.ts
export function lateFee(daysLate: bigint, isMember: boolean): bigint {
  if (daysLate <= 4n) return 0n
  const fee = (daysLate - 3n) * 10n
  const most = isMember ? 200n : 500n
  return fee < most ? fee : most
}
```

The comparison is a TypeScript file that exports `comparison`:

```ts compare-fee.ts
import * as fc from 'fast-check'
import { lateFee as port } from './late-fee.theorem.ts'
import { lateFee as original } from './old-fee.ts'

type Input = { readonly daysLate: number; readonly isMember: boolean }

export const comparison = {
  inputs: fc.record({ daysLate: fc.nat(100), isMember: fc.boolean() }),
  original: ({ daysLate, isMember }: Input) => original(daysLate, isMember),
  port: ({ daysLate, isMember }: Input) => Number(port(BigInt(daysLate), isMember)) / 100,
  cases: [
    { name: 'last free day', input: { daysLate: 3, isMember: false } },
    { name: 'a member at the limit', input: { daysLate: 23, isMember: true } },
  ],
  differences: {
    'floating point': {
      when: (a: number, b: number) => Math.abs(a - b) < 1e-9,
      because: 'The port is exact, and the old code is off by a rounding error.',
    },
  },
  expected: ({ daysLate }: Input) => (daysLate <= 3 ? 0 : undefined),
}
```

Run it:

```console
$ zodac compare compare-fee.ts --seed 1
2 of 2 fixed cases are equal
10000 random inputs, seed 1
  equal            8513
  floating point   1198
    The port is exact, and the old code is off by a rounding error.
    input     { daysLate: 6, isMember: false }
    original  0.30000000000000004
    port      0.3
  unexplained       289
    input     { daysLate: 4, isMember: false }
    original  0.1
    port      0
'expected' knew the right result of 1071 of 10000 random inputs
The two sides differ. Correct the port, or give the difference a name under 'differences' when it is expected.
```

- **`floating point`** is a difference that was expected, so it has a name. It is counted, shown with the smallest input the command found, and passes.
- **`unexplained`** is any other difference. Its input points at the mistake: the port gives one free day too many. With `daysLate <= 3n` the command passes.

Both fixed cases are equal here, although the port is wrong. That is common, and why the random inputs matter.

## The file

| Key | Meaning |
| --- | --- |
| `inputs` | A [fast-check](https://fast-check.dev) arbitrary of the input. Add `fast-check` to your development dependencies. |
| `original` | The old code, as a function of one input. |
| `port` | The new code with the conversions around it, as a function of the same input. |
| `cases` | Optional. Inputs with a name that run every time, before the random ones. |
| `differences` | Optional. By name, a function of both results and the input that returns `true` when the difference is an expected one. The first name that fits counts. With `{ when, because }`, `when` is that function and the report prints the text `because`: say which side is right. |
| `expected` | Optional. The right result of an input, or `undefined` where you don't know it. |

- **`expected` finds what both sides get wrong.** A port that copies a mistake is equal to the old code, so nothing else reports it. The function is asked on every input, and where the port gives another result, the input is `wrong` and the command fails. It need not know every result: a rule for one kind of input is enough.
- **A name that never occurs** is listed with 0. Perhaps the port now copies the old mistake, or the inputs never reach it.
- **For a list or a record,** the report also shows the first place where the two differ, such as `[5].value`.
- **Equal** means equal all the way down. `0` and `-0` are equal, `NaN` equals `NaN`, and a field that is `undefined` is not the same as a missing one.
- **An exception is a result.** When both sides throw, they agree, whatever the messages say, and the report counts those inputs apart. When one side throws, it is a difference, and a function under `differences` is given the error in place of a result.
- **Each side gets its own copy** of the input, so a side that sorts a list in place does not change what the other one sees. Objects of your own classes are shared.
- **Both sides have to be pure.** Pass the clock and anything read from a database as part of the input. A promise is an error.

`--runs` defaults to 10,000. The seed is printed, and `--seed` repeats a run. `--seeds 6` runs six seeds at the same time, counting up from the first one. The screen shows five items of a longer list, and `--report <file>` writes everything in full. With several seeds, each gets a file of its own, such as `report-7.txt` for seed 7. The command exits with 0 when every difference has a name, 1 when one has none, when the port is `wrong`, or when nothing was compared because both sides threw on every random input or `expected` knew none, and 2 when the file is wrong.

## How to do it well

1. **Write down what the old code does before you port it.** Every rounding and where it happens, what happens on a boundary day, the order in which amounts are used up, missing and negative values. Where the code disagrees with its tests or its comments, write a question for the people who own the rule. Don't decide it in the port.
2. **Take the cases from the existing tests,** and add every input that once was a bug.
3. **Draw inputs near the edges.** Spread evenly, random numbers rarely hit the place where rules change: exactly the limit, one unit beside it, zero, the first and the last day, a leap day, an empty list, two equal ids. Mix them in with `fc.oneof`. A rule with a rare exception needs the exception among the inputs: a mistake about leap years shows up only with a year such as 2100.
4. **Keep the conversion thin.** Nothing proves it. If it has rules of its own, they belong in the theorem file.
5. **Name a difference only when you know its cause.** A wide tolerance hides mistakes: a difference of a whole cent is no floating point error. Say in the function exactly what is allowed.
6. **Decide which side is right,** and write it under `because`. The old code can be the wrong one. Then the difference is a bug you found, and changing the behavior is a decision for whoever owns the rule. Once it is decided, put the right result under `expected`.
7. **Check that the comparison can fail.** Make a few mistakes in the port on purpose, such as a limit one unit too high or a boundary day left out, and see that each is reported. If one is not, the inputs never reach it.
8. **Before you trust the result, do a long run with several seeds,** such as `--runs 200000 --seeds 6`. A cause that needs one time zone out of hundreds and one day of the year can stay unseen in tens of thousands of inputs.

Keep the file and run it in CI for as long as the old code is still in use.
