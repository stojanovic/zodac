# @zodacjs/stdlib

The library that [Zodac](https://github.com/stojanovic/zodac)'s theorem files import. It runs in production, so it is small, 3 KB minified, and has no dependencies. A bundler leaves out the functions you don't use.

```ts
import { addMonths, type Day, endOfMonth, max } from '@zodacjs/stdlib'

export function amountDue(price: bigint, paid: bigint): bigint {
  return max(price - paid, 0n)
}

export function dueOn(sent: Day): Day {
  return endOfMonth(addMonths(sent, 1n))
}
```

| What | Names |
| --- | --- |
| Whole numbers | `min`, `max`, `divide`, `remainder`, `nonZero` |
| Lists | `length`, `elementAt`, `slice`, `range`, `sortBy`, `uncons`, `equals` |
| Maps with a fixed order | `OrderedMap`, `emptyMap`, `get`, `set`, `remove`, `size`, `entries` |
| Results and branded types | `Result`, `ok`, `err`, `Brand`, `Checked` |
| Dates without a time | `Day`, `dayOf`, `dateOf`, `addDays`, `addMonths`, `endOfMonth`, `weekdayOf` and more |

The calendar's rules are proven for every day. `@zodacjs/stdlib/edge` converts between `Day`, `Date`, text and time zones. It is for the code around a theorem file, and it is tested, not proven.

[Writing theorem files](https://github.com/stojanovic/zodac/blob/main/docs/writing-theorem-files.md) has an example of each. MIT license.
