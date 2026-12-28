# Tests from test262

Twelve files of [test262](https://github.com/tc39/test262), the test suite of the JavaScript standard, at commit `3bdf15a6e251c469fea90cc613486b84272785a7`. `../test262.test.ts` checks that `eval` gives the answers they expect. The files are unchanged, except for their names, and `LICENSE` is the license of test262.

| Here | In `test/language/expressions/` |
| --- | --- |
| `addition`, `subtraction`, `multiplication`, `division`, `modulus` | `<name>/bigint-arithmetic.js` |
| `unary-minus` | `unary-minus/bigint.js` |
| `less-than`, `less-than-or-equal`, `greater-than`, `greater-than-or-equal`, `strict-equals`, `strict-does-not-equals` | `<name>/bigint-and-bigint.js` |

The other `bigint` files of those folders are about code that Zodac rejects, such as a `bigint` with a `number`, conversions and division by zero.
