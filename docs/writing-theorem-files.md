# Writing theorem files

A theorem file holds pure business logic in the part of TypeScript that Zodac can translate to Lean. Production runs the file as it is. Its name ends in `.theorem.ts`, `.zodac.ts` or `.lean.ts`.

A file compiles as a whole or not at all: each rejected construct is reported with a code from [diagnostics.md](diagnostics.md), and that table names the rewrite. The [lint plugin](../packages/lint/README.md) shows most of them while you type. A test compiles every example below.

## The short version

- Every number is a `bigint`. Money and percentages are scaled whole numbers, such as cents and basis points.
- Everything is `readonly`, and every function returns a value for every input: no `throw`, no `undefined`, no mutation.
- Declare types and functions above their first use, and write out every parameter and return type.
- Text is an id or a fixed value. It is held, passed on and compared, never measured, ordered or joined. See [Text](#text).
- Import only from `@zodacjs/stdlib` and other theorem files. Reading the clock, a database or the network happens outside, and the result comes in as a parameter.

## Records, conditions and null

```ts
export type Order = {
  readonly amount: bigint
  readonly discount: bigint | null
  readonly gift: boolean
}

export function total(order: Order): bigint {
  if (order.gift) return 0n
  const discount = order.discount
  if (discount === null) return order.amount
  return order.amount > discount ? order.amount - discount : 0n
}

export function withoutDiscount(order: Order): Order {
  return { ...order, discount: null }
}
```

- A condition is a boolean: write `x > 0n`, not `x`.
- `Math` works only with `number`: in Node, `Math.min(1n, 2n)` throws. Use `min` and `max` from `@zodacjs/stdlib`, and write `n < 0n ? -n : n` for `Math.abs`.
- `null` is the only absent value. Test it with `=== null` or use `??`. Put a nullable field in a `const` before you test it, as `discount` above.
- `===` and `!==` also compare a `T | null` with a value: `order.discount === 5n` is false for `null`. Where a variable equals a value, it is known not to be `null`.
- A record literal names every field, or spreads one value of the same type first.
- `===` compares `bigint`, `boolean`, text and `null`, and a union's tag as described below. For records and arrays, use `equals` from `@zodacjs/stdlib`.
- Take a record apart with braces, in a `const`, a parameter, a callback or a `for...of`. Each name takes one field, without a default and one level at a time. For a list, read each item with `elementAt`.
- A `const` at the top of a file holds a whole number, a boolean or a fixed text, written as a literal. Lean shows its value and not its name. For anything else, and where the name should show in a property, write a function without parameters.

```ts
export type Status = 'draft' | 'sent'
export type Line = { readonly price: bigint; readonly count: bigint; readonly status: Status }

const MOST = 500n
const FIRST: Status = 'draft'

export function lineTotal({ price, count }: Line): bigint {
  return price * count
}

export function drafts(lines: readonly Line[]): bigint {
  let sum = 0n
  for (const { status, count: many } of lines) {
    if (status === FIRST) sum += many
  }
  return sum
}

export function isLarge(line: Line): boolean {
  const { price } = line
  return price > MOST || lineTotal(line) > MOST
}
```

## Unions and switch

Every variant has the same tag field with its own string. A `switch` covers every variant, or has a `default`, and every case ends in `return`.

```ts
export type Payment =
  | { readonly kind: 'card'; readonly amount: bigint }
  | { readonly kind: 'split'; readonly first: Payment; readonly second: Payment }

export function paid(payment: Payment): bigint {
  switch (payment.kind) {
    case 'card':
      return payment.amount
    case 'split':
      return paid(payment.first) + paid(payment.second)
  }
}
```

Compare a tag with `===` or `!==` anywhere a boolean fits. As in TypeScript, the comparison decides which fields can be read:

- Where it holds, the fields of that variant.
- Where it does not, the fields that all remaining variants have with the same type. That includes the rest of the function after an `if` that returns, the other half of a `?:`, and what follows `||`. A `switch` there needs a case only for the variants that are left.
- Without a comparison, the fields that every variant has.

```ts
export type Method = { readonly kind: 'card'; readonly fee: bigint } | { readonly kind: 'cash' }
export type Order = { readonly method: Method; readonly total: bigint }

export function toPay(method: Method, amount: bigint): bigint {
  if (method.kind === 'cash') return amount
  const fee = method.fee
  return amount + fee
}

export function isFree(method: Method): boolean {
  return method.kind === 'cash' || method.fee === 0n
}

export function needsCheck(method: Method, amount: bigint): boolean {
  return method.kind === 'card' && amount > method.fee
}

export function isCash(order: Order): boolean {
  return order.method.kind === 'cash'
}
```

To read the fields of only some variants, the union has to be in a variable. Write `const method = order.method` first and compare `method.kind`. An arrow function written directly in `map`, `reduce` or another array method knows what a test outside it found. One that is kept in a `const` or passed to your own function does not: test inside it, or read the field into a `const` first.

## Text

There are two kinds of text:

- **An id** is a `string`, or a branded one: `Brand<string, 'WorkerId'>`. A theorem file never makes one up. It compares an id only with another id of the same type.
- **Fixed text** is a type that lists its values: `type State = 'open' | 'in-progress'`. Lean knows every value, so a `switch` can cover them all.

```ts
import { type Brand } from '@zodacjs/stdlib'

export type WorkerId = Brand<string, 'WorkerId'>
export type State = 'open' | 'in-progress' | 'people:read'
export type Hold = { readonly worker: WorkerId; readonly state: State; readonly before: State | null }

export function isMine(hold: Hold, worker: WorkerId): boolean {
  return hold.worker === worker && hold.state !== 'open'
}

export function rank(state: State): bigint {
  switch (state) {
    case 'open':
      return 1n
    case 'in-progress':
      return 2n
    default:
      return 3n
  }
}

export function start(hold: Hold): Hold {
  return { ...hold, state: 'in-progress', before: hold.state }
}

export function anyOpen(states: readonly State[], workers: readonly WorkerId[], worker: WorkerId): boolean {
  return states.includes('open') || workers.includes(worker)
}

export function wasOpen(hold: Hold, earlier: readonly (State | null)[]): boolean {
  return hold.before === 'open' || earlier.includes('open')
}
```

- A tag or a fixed value can be any text, such as `'people:read'` or `'2xx'`, apart from a few names Lean needs itself (S139). Lean writes it in quotes where it has to: `.«people:read»`.
- Give a `const` that holds a fixed value its type: `const state: State = 'open'`.
- Two fixed text types are two types in Lean, even when they list the same values. Turn one into the other with a `switch`.
- A `switch` on fixed text needs a variable: write `const state = hold.state` first.
- `list.includes(value)` works on lists of ids, fixed text, `bigint` and `boolean`, also when the list or the value can hold `null`.

## Division

A divisor must be known not to be zero. A literal is, when it is written in place: `amount / 10000n`. For any other divisor, `nonZero` gives a value to test once and then divide by; `divide` and `remainder` return a `Result`.

```ts
import { type DivisionByZero, type Result, divide, nonZero } from '@zodacjs/stdlib'

export function percent(amount: bigint, basisPoints: bigint): bigint {
  return (amount * basisPoints) / 10000n
}

export function share(amount: bigint, people: bigint): bigint {
  const count = nonZero(people)
  if (count === null) return 0n
  return amount / count
}

export function ratio(part: bigint, whole: bigint): Result<bigint, DivisionByZero> {
  return divide(part * 10000n, whole)
}
```

Division truncates toward zero, as in JavaScript: `-7n / 2n` is `-3n`. In a Lean property, `/` and `%` on `Int` round differently for negative numbers. Write `Int.tdiv` and `Int.tmod` there to say what the program does.

## Errors as values

Return a `Result` where other code would throw. The error is a tagged type of your own.

```ts
import { type Result, err, ok } from '@zodacjs/stdlib'

export type TooLarge = { readonly kind: 'tooLarge'; readonly available: bigint }

export function withdraw(balance: bigint, amount: bigint): Result<bigint, TooLarge> {
  if (amount > balance) return err({ kind: 'tooLarge', available: balance })
  return ok(balance - amount)
}

export function balanceAfter(balance: bigint, amount: bigint): bigint {
  const result = withdraw(balance, amount)
  return result.ok ? result.value : balance
}
```

## Brands

A `Brand` keeps two kinds of `bigint` apart where a value is passed on: a function that takes `Days` refuses `Hours`. It does not stop `days + hours`, because TypeScript lets any two `bigint`s be added and gives a plain `bigint`. To protect a sum, put it in a function that takes the brands.

A `Checked` brand also carries a condition: it has one constructor, in exactly this form, and a property may then rely on the condition. The condition compares the parameter with literals, also negative ones, and joins comparisons with `&&`, `||` and `!`: `-40n <= n && n <= 60n`.

```ts
import { type Brand, type Checked } from '@zodacjs/stdlib'

export type UserId = Brand<bigint, 'UserId'>

export type Cents = Checked<bigint, 'Cents'>

export function cents(n: bigint): Cents | null {
  return n >= 0n ? (n as Cents) : null
}

export type Account = { readonly owner: UserId; readonly balance: Cents }
```

## Arrays

`map`, `filter`, `reduce`, `concat`, `every` and `some` are methods. Length, index, slicing, ranges and sorting come from `@zodacjs/stdlib`, because the JavaScript versions use `number` or `undefined`.

```ts
import { elementAt, length, slice, sortBy } from '@zodacjs/stdlib'

export type Item = { readonly id: bigint; readonly price: bigint }

export function sum(items: readonly Item[]): bigint {
  return items.reduce((total, item) => total + item.price, 0n)
}

export function cheapest(items: readonly Item[]): Item | null {
  return elementAt(
    sortBy(items, (item) => item.price),
    0n,
  )
}

export function withoutLast(items: readonly Item[]): readonly Item[] {
  return slice(items, 0n, length(items) - 1n)
}

export function add(items: readonly Item[], item: Item): readonly Item[] {
  return [...items, item]
}
```

`OrderedMap` holds values by `bigint` key, with `emptyMap`, `get`, `set`, `remove`, `size` and `entries`.

## Loops

The only loop is `for...of`, over an array or `range(start, end)`. Its body updates `let` variables declared before it, and the function returns after it. There is no loop inside a loop: put the inner one in a function of its own.

```ts
import { elementAt, length, range } from '@zodacjs/stdlib'

export function weighted(prices: readonly bigint[]): bigint {
  let total = 0n
  for (const i of range(0n, length(prices))) {
    const price = elementAt(prices, i)
    if (price !== null) total += price * i
  }
  return total
}
```

Give `range` an end that is bounded, such as a length. `range(0n, n)` builds an array of `n` elements, and `zodac drt` tries very large values of a `bigint` parameter, so it runs out of memory.

## Recursion

A recursive call must pass a smaller value, so that Lean accepts that it ends. Three forms count: a field of the union being switched on (`paid` above), the `tail` from `uncons`, and `n - 1n` below a guard. Write it through the parameter, as `next.tail` and `years - 1n` below: a name taken from a record with braces does not count.

```ts
import { max, uncons } from '@zodacjs/stdlib'

export function largest(xs: readonly bigint[], soFar: bigint): bigint {
  const next = uncons(xs)
  if (next === null) return soFar
  return largest(next.tail, max(soFar, next.head))
}

export function compound(amount: bigint, years: bigint): bigint {
  if (years <= 0n) return amount
  return compound(amount + amount, years - 1n)
}
```

Lean has no stack limit and Node does, so prefer a loop for input that can be thousands of items long.

## Generics and function values

```ts
export function sumBy<T>(xs: readonly T[], f: (x: T) => bigint): bigint {
  return xs.reduce((total, x) => total + f(x), 0n)
}

export function above(floor: bigint): (x: bigint) => boolean {
  return (x) => x > floor
}

export function sum(xs: readonly bigint[]): bigint {
  return sumBy(xs, (x) => x)
}

export function sumAbove(xs: readonly bigint[], floor: bigint): bigint {
  return sum(xs.filter(above(floor)))
}
```

- A type parameter has no `extends` and no default.
- Only functions have type parameters. In place of a type `Box<T>`, write the type out for each type it is used with.
- A function value is a parameter of a function or its result. It cannot be in a record, a list, a `T | null` or another function type. In place of a record with a function in it, name the choices as a fixed text and `switch` on it.
- An arrow may not read a `let` variable: copy it into a `const` first.

## Dates

A date is a `Day`: the number of days since 1 January 1970, without a time or a time zone. `@zodacjs/stdlib` has the calendar. Its rules are proven for every day, such as that a date and its day lead to each other.

| Function | Gives |
| --- | --- |
| `dayOf(year, month, day)` | The day, or `null` when there is no such date. `month` is 1 for January |
| `dateOf(day)` | A `CalendarDate`: `{ year, month, day }` |
| `weekdayOf(day)` | 0 for Sunday to 6 for Saturday, as `getUTCDay` |
| `startOfMonth(day)`, `endOfMonth(day)` | The first and the last day of its month |
| `addDays(day, n)` | |
| `addMonths(day, n)`, `addYears(day, n)` | The same day of another month, or its last day when it is shorter: 31 January plus one month is 28 or 29 February |
| `dayInMonth(day, n)` | The `n`th day of its month, or the last one when the month is shorter: `dayInMonth(day, 31n)` is the end of any month |
| `monthsBetween(first, last)` | How many months later the month of `last` is: 1 from 31 January to 1 February |
| `daysInMonth(year, month)`, `isLeapYear(year)` | |

```ts
import { addDays, addMonths, type Day, endOfMonth, length, min, range, weekdayOf } from '@zodacjs/stdlib'

export type Period = { readonly first: Day; readonly last: Day }

const SUNDAY = 0n
const SATURDAY = 6n

/** A month from any day: from 31 January to 27 February. */
export function monthFrom(first: Day): Period {
  return { first, last: addDays(addMonths(first, 1n), -1n) }
}

export function isWorkday(day: Day, holidays: readonly Day[]): boolean {
  const weekday = weekdayOf(day)
  return weekday !== SATURDAY && weekday !== SUNDAY && !holidays.includes(day)
}

/** At most a year, so that the range has an end. */
export function workdays({ first, last }: Period, holidays: readonly Day[]): bigint {
  const days = min(last - first + 1n, 366n)
  return length(range(0n, days).filter((n) => isWorkday(addDays(first, n), holidays)))
}

export function isOverdue(due: Day, today: Day): boolean {
  return today > endOfMonth(due)
}
```

- **Days are whole numbers,** so `<`, `===`, `sortBy` and `last - first` work. A calculation gives a `bigint` again: use `addDays` for a new `Day`. So do `min` and `max`: write `min(due, endOfMonth(due)) as Day`.
- **The time zone is decided outside.** One moment can be two different days in two places, and a rule that forgets it is wrong only for some users. The code around the theorem file turns the moment into a day of the right zone, and passes today's day as a parameter.
- **For that code,** `@zodacjs/stdlib/edge` has `dayFromDate(date, timeZone)`, `startOfDay(day, timeZone)`, `dateFromDay(day)`, `dayFromText('2026-12-28')` and `textFromDay(day)`. They are tested, not proven, and a theorem file cannot import them.
- **The end of a day** is a millisecond before `startOfDay(addDays(day, 1n), timeZone)`. Don't calculate it by hand: in some zones the clocks skip midnight once a year.
- **Adding a month twice is not adding two months:** from 31 January, two steps of one month end on 28 March. Keep the first day, and add the whole number of months to it.
- **A moment in time** stays a `bigint`, such as milliseconds.
- **The names are taken** in a file that imports any of them: such a file cannot declare its own `dateOf`.
- **For your own proofs about dates,** the calendar's theorems are in the Lean module `Zodac.CalendarRules`, among them `dateOf_addMonths`, `addDays_endOfMonth` (the day after a month's last one is the first of the next) and `lt_of_monthsBetween` (a day of an earlier month is an earlier day). Write `import Zodac.CalendarRules` in your properties file. If Lean says that its `object file` does not exist, run `lake build Zodac.CalendarRules` in the Lean project once.

## Several files

Import by name, with the real extension.

```ts
// money.theorem.ts
export function isAmount(x: bigint): boolean {
  return 0n <= x && x <= 1000000000n
}
```

```ts
import { isAmount } from './money.theorem.ts'

export function isTransfer(amount: bigint, fee: bigint): boolean {
  return isAmount(amount) && isAmount(fee) && fee <= amount
}
```

- Files may not import each other in a cycle (S129). Move what both need into a third file.
- A `const` can be imported like a function. Its value takes the place of its name.
- Two files in one directory may not differ only in their suffix (S130).
- In `zodac.config.json`, list a file after the ones it imports.

## Names

Types, fields, functions, parameters and variables are letters and digits, joined by single underscores. Tags and fixed values are free text (see [Text](#text)). Everything `@zodacjs/stdlib` exports and a few names of Zodac's own are taken, so `set` and `size` are rejected (S116), and so are `limit`, `lookup`, `run`, `Value`, `Shape` and `Table`. Lean keywords, such as `end`, `have`, `from`, `until` and `steps`, are rejected too, except as the name of a field: Lean writes `readonly until: bigint` as `«until»`. [diagnostics.md](diagnostics.md#reserved-words-s116) has the list.

## What is rejected

One example per code, except the two codes under "Several files". The comment says what to write instead. Some mistakes also cause a second report, so start with the first.

```ts rejected
// S100: correct the TypeScript error first
export function f(a: bigint): bigint {
  return missing
}

// S101: type it bigint and write 2n
export function f(a: bigint): bigint {
  const n = 2
  return a
}

// S102: use const
export function f(a: bigint): bigint {
  let b = a
  return b
}

// S103: no return, break or while; use filter, some or recursion on uncons(xs)
export function f(xs: readonly bigint[]): bigint {
  for (const x of xs) {
    if (x > 0n) return x
  }
  return 0n
}

// S104: return a Result or null
export function f(a: bigint): bigint {
  if (a < 0n) {
    throw new Error('negative')
  }
  return a
}

// S105: readonly note: bigint | null
export type Order = { readonly note?: bigint }

// S106: a > 0n
export function f(a: bigint): bigint {
  return a ? 1n : 0n
}

// S107: ===
export function f(a: bigint, b: bigint): boolean {
  return a == b
}

// S108: declare g above f
export function f(a: bigint): bigint {
  return g(a)
}
export function g(a: bigint): bigint {
  return a
}

// S109: build a new value with const
export function f(a: bigint): bigint {
  a = a + 1n
  return a
}

// S110: divide by a literal or a nonZero(n), or use divide(a, b)
export function f(a: bigint, b: bigint): bigint {
  return a / b
}

// S111: readonly amount: bigint
export type Order = { amount: bigint }

// S112: write it with supported operators, here a * a
export function f(a: bigint): bigint {
  return a ** 2n
}

// S113: import { max } from '@zodacjs/stdlib'
import * as lib from '@zodacjs/stdlib'
export function f(a: bigint): bigint {
  return lib.max(a, 0n)
}

// S114: name every field of the record type
export function f(a: bigint): bigint {
  const pair = { a, b: a }
  return pair.a
}

// S115: keep the two ids apart, in a record
export function key(team: string, worker: string): string {
  return team + worker
}

// S116: rename it
export function theorem(a: bigint): bigint {
  return a
}

// S118: write the return type
export function f(a: bigint) {
  return a
}

// S119: declare Item above Order
export type Order = { readonly item: Item }
export type Item = { readonly price: bigint }

// S120: put nothing after a return
export function f(a: bigint): bigint {
  if (a > 0n) {
    return a
    const b = a
  }
  return 0n
}

// S121: add the missing case or a default
export type Mark = { readonly kind: 'dot' } | { readonly kind: 'line' }
export function f(m: Mark): bigint {
  switch (m.kind) {
    case 'dot':
      return 0n
  }
  return 1n
}

// S122: build it with cents(n)
import { type Checked } from '@zodacjs/stdlib'
export type Cents = Checked<bigint, 'Cents'>
export function cents(n: bigint): Cents | null {
  return n >= 0n ? (n as Cents) : null
}
export function f(n: bigint): Cents {
  return n as Cents
}

// S123: give the brand its one constructor
import { type Checked } from '@zodacjs/stdlib'
export type Cents = Checked<bigint, 'Cents'>

// S124: give every variant a tag field
export type Mark = { readonly width: bigint } | { readonly radius: bigint }

// S125: end every case with return, and put nothing after the switch
export type Mark = { readonly kind: 'dot' } | { readonly kind: 'line' }
export function f(m: Mark): bigint {
  switch (m.kind) {
    case 'dot':
      return 0n
    default:
      break
  }
  return 1n
}

// S139: use another text, because Lean gives every type a rec of its own
export type Music = 'rec' | 'play'

// S140: declare type Owner = 'system' | 'team', and compare a value of that type
export function isSystem(id: string): boolean {
  return id === 'system'
}

// S136: compare n itself, and check the rest in another function
import { type Checked } from '@zodacjs/stdlib'
export type Step = Checked<bigint, 'Step'>
export function step(n: bigint): Step | null {
  return n + 1n > 5n ? (n as Step) : null
}

// S137: take bonus: bigint, and let the caller pass the value
export function f(amount: bigint, bonus: () => bigint): bigint {
  return amount + bonus()
}

// S138: move the code after the checks into a function of a, b and n
export function f(a: bigint | null, b: bigint | null, n: bigint): bigint {
  if (a !== null && b !== null && a > n) return a + b
  if (a !== null && b !== null && b > n) return a - b
  if (a !== null && b !== null && a < b) return b - a
  if (a !== null && b !== null && b < a) return a * b
  return 0n
}

// S126: remove the second case
export type Mark = { readonly kind: 'dot' } | { readonly kind: 'line' }
export function f(m: Mark): bigint {
  switch (m.kind) {
    case 'dot':
      return 0n
    case 'dot':
      return 1n
    default:
      return 2n
  }
}

// S127: length(xs), and elementAt(xs, 0n) for an element
export function f(xs: readonly bigint[]): boolean {
  return xs.length === xs.length
}

// S131: pass a smaller value on every path
export function f(n: bigint): bigint {
  return f(n + 1n)
}

// S132: copy total into a const and read that
export function f(xs: readonly bigint[]): readonly bigint[] {
  let total = 0n
  for (const x of xs) {
    total += x
  }
  const shift = (x: bigint): bigint => x + total
  return xs.map(shift)
}

// S133: remove the extends
export function f<T extends bigint>(x: T): T {
  return x
}
```

## When a file compiles and a function does not prove

A function that compiles can still be reported as unproven, because Lean could not finish the proof that the translation is right. The comparison with Node still covers it. Functions that call it are reported as "depends on unproven" with its name, so correct it first. These are known causes:

| What does not prove | Write instead |
| --- | --- |
| A function that chooses which function to return: `if (up) return (x) => x + 1n`, then another `return` | Return one arrow and choose inside it. |
| A function parameter passed on inside a callback: `xs.reduce((sum, x) => sum + twice(f, x), 0n)` | Use `f` in the callback itself, or map with `f` first. |
| A function that takes a function, called inside a callback: `orders.map((order) => apply(priceOf, order))` | Move the call into a function that takes `order`, and map with that one. |
| `equals` on two `T \| null` or two `Result` values | Check both for `null`, or for `ok`, and use `equals` on what is left. |
| A null check on a generic value: `pick<T>(first: T \| null, next: T)` | Write the function for the type you use it with. |
| A function value that reads a `const` or a union and is passed to your own function: `apply((x) => rate * x, n)` after `const rate = ...` | Move the call into a function that takes `rate` as a parameter. |
| Two `T \| null` compared twice in one loop body: `if (x === m) t += 1n`, then `if (x !== m && x !== null) t += x` | Move the body into a function that returns what to add. |

"Known proof limits" in [render-rules.md](render-rules.md#known-proof-limits) lists the others.

## Code that is easy to state properties about

- One function per rule, named after the rule. A property can only mention what is exported.
- Put the check of an input in a function of its own that returns a boolean, such as `isValid`. A property then takes `isValid x = true` as its assumption.
- Name a limit once, in a function such as `maxAmount()`.
- Return the parts a rule is about as fields of the result, not only the final total.

[properties.md](properties.md) says how to state and approve a property.
