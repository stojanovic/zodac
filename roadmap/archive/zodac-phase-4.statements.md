# Expected statements for the credit wallet (what `expectedStatement` must build)

`table` is the module's own table (its imports' tables followed by its own functions). The checker compares each
`<f>__correct` against these exactly. `__limit`, `__within`, `__returns`, `__applies` and `__imported` are proof
helpers the checker does not state.

## Data-only (one form)

`theorem f__correct (p₁ : A₁) … : Returns table "f" [encode p₁, …] (encode (f p₁ …))`
Zero parameters: `Returns table "f" [] (encode f)`.

| Module | Function | Statement |
| --- | --- | --- |
| Money | maxAmount | `Returns table "maxAmount" [] (encode maxAmount)` |
| Money | isAmount | `∀ (x : Int), Returns table "isAmount" [encode x] (encode (isAmount x))` |
| Rules | ruleGrant | `∀ (rule : GrantRule), Returns table "ruleGrant" [encode rule] (encode (ruleGrant rule))` |
| Rules | isValidRule | `∀ (rule : GrantRule), Returns table "isValidRule" [encode rule] (encode (isValidRule rule))` |
| Rules | withGrantRule | `∀ (rules : PlanRules) (rule : GrantRule), Returns table "withGrantRule" [encode rules, encode rule] (encode (withGrantRule rules rule))` |
| Rules | spendFloor | `∀ (r : PlanRules), Returns table "spendFloor" [encode r] (encode (spendFloor r))` |
| Rules | isValidLastDay | `∀ (cycleLength : Int) (lastDay : Option Int), Returns table "isValidLastDay" [encode cycleLength, encode lastDay] (encode (isValidLastDay cycleLength lastDay))` |
| Wallet | maxCycleLength, maxSpends | `Returns table "<f>" [] (encode <f>)` |
| Wallet | isValidSpend | `∀ (cycleLength : Int) (s : Spend), Returns table "isValidSpend" [encode cycleLength, encode s] (encode (isValidSpend cycleLength s))` |
| Wallet | isValid | `∀ (i : CycleInput), Returns table "isValid" [encode i] (encode (isValid i))` |
| Wallet | proratedGrant | `∀ (grant cycleLength activeFrom : Int), Returns table "proratedGrant" [encode grant, encode cycleLength, encode activeFrom] (encode (proratedGrant grant cycleLength activeFrom))` |
| Wallet | carriedOver | `∀ (previousBalance cap : Int), Returns table "carriedOver" [encode previousBalance, encode cap] (encode (carriedOver previousBalance cap))` |
| Wallet | spendAmount | `∀ (s : Spend), Returns table "spendAmount" [encode s] (encode (spendAmount s))` |
| Wallet | sumAmounts | `∀ (spends : List Spend), Returns table "sumAmounts" [encode spends] (encode (sumAmounts spends))` |
| Wallet | countsAgainstCarry | `∀ (s : Spend) (lastDay : Int), Returns table "countsAgainstCarry" [encode s, encode lastDay] (encode (countsAgainstCarry s lastDay))` |
| Wallet | onOrBefore__lambda1 (lifted lambda) | `∀ (lastDay : Int) (s : Spend), Returns table "onOrBefore__lambda1" [encode lastDay, encode s] (encode (onOrBefore__lambda1 lastDay s))` |
| Wallet | spentThrough | `∀ (spends : List Spend) (lastDay : Int), Returns table "spentThrough" [encode spends, encode lastDay] (encode (spentThrough spends lastDay))` |
| Wallet | unspentCarry | `∀ (carry : Int) (spends : List Spend) (lastDay : Int), Returns table "unspentCarry" [encode carry, encode spends, encode lastDay] (encode (unspentCarry carry spends lastDay))` |
| Wallet | expiredAmount | `∀ (i : CycleInput) (carried : Int), Returns table "expiredAmount" [encode i, encode carried] (encode (expiredAmount i carried))` |
| Wallet | closeCycle | `∀ (i : CycleInput), Returns table "closeCycle" [encode i] (encode (closeCycle i))` |
| Wallet | withSpend | `∀ (i : CycleInput) (s : Spend), Returns table "withSpend" [encode i, encode s] (encode (withSpend i s))` |
| Wallet | canSpend | `∀ (i : CycleInput) (amount : Int), Returns table "canSpend" [encode i, encode amount] (encode (canSpend i amount))` |
| Cycles | nextCycle | `∀ (i : CycleInput) (r : CycleResult), Returns table "nextCycle" [encode i, encode r] (encode (nextCycle i r))` |
| Cycles | closeCycles | `∀ (i : CycleInput) (n : Int), Returns table "closeCycles" [encode i, encode n] (encode (closeCycles i n))` |

Recursion (ruleGrant, isValidRule, unspentCarry, closeCycles) does not change the statement.

## Generic, with a function-typed parameter

Each type parameter adds `{T : Type} [Encode T]`. A parameter `f : (x: A) => B` becomes two binders, `(fv : Value)` and
`(f : A → B)`, then a hypothesis; `fv` takes `f`'s place in the argument list.

| Module | Function | Statement |
| --- | --- | --- |
| Money | sumBy | `∀ {T : Type} [Encode T] (xs : List T) (fv : Value) (f : T → Int), (∀ x : T, Applies table fv [encode x] (encode (f x))) → Returns table "sumBy" [encode xs, fv] (encode (sumBy xs f))` |

## Function-typed result

| Module | Function | Statement |
| --- | --- | --- |
| Wallet | onOrBefore | `∀ (lastDay : Int), ∃ v, Returns table "onOrBefore" [encode lastDay] v ∧ ∀ s : Spend, Applies table v [encode s] (encode (onOrBefore lastDay s))` |
