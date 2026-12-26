-- Generated from Acceptance/NullChecks.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.NullChecks

open Semantics

abbrev Cents := { n : Int // n ≥ 0 }

structure Fees where
  fixed : Int
  extra : Option Int
  waived : Bool
  deriving DecidableEq

instance : Encode Fees := ⟨fun r => .record [("fixed", encode r.fixed), ("extra", encode r.extra), ("waived", encode r.waived)]⟩

@[translation_simp ←] theorem Fees.encode__mk (fixed : Int) (extra : Option Int) (waived : Bool) :
    encode (Fees.mk fixed extra waived) = .record [("fixed", encode fixed), ("extra", encode extra), ("waived", encode waived)] := rfl

@[translation_simp] theorem Fees.field__fixed (r : Fees) : getField (encode r) "fixed" = .ok (encode r.fixed) := rfl

@[translation_simp] theorem Fees.field__extra (r : Fees) : getField (encode r) "extra" = .ok (encode r.extra) := rfl

@[translation_simp] theorem Fees.field__waived (r : Fees) : getField (encode r) "waived" = .ok (encode r.waived) := rfl

instance : EncodeNotNull Fees := ⟨fun r => by cases r <;> simp [Fees.encode__mk]⟩

inductive Rule where
  | days (days : Int)
  | manual
  deriving DecidableEq

instance : Encode Rule := ⟨fun
  | .days days => .record [("kind", .str "days"), ("days", encode days)]
  | .manual => .record [("kind", .str "manual")]⟩

@[translation_simp] theorem Rule.encode__days (days : Int) :
    encode (Rule.days days) = .record [("kind", .str "days"), ("days", encode days)] := rfl

@[translation_simp] theorem Rule.encode__manual :
    encode Rule.manual = .record [("kind", .str "manual")] := rfl

instance : EncodeNotNull Rule := ⟨fun r => by cases r <;> simp [Rule.encode__days, Rule.encode__manual]⟩

structure Order where
  fees : Option Fees
  bonus : Option Int
  rule : Option Rule
  cents : Option Cents
  gift : Option Bool
  amounts : Option (List Int)
  placed : Int
  deriving DecidableEq

instance : Encode Order := ⟨fun r => .record [("fees", encode r.fees), ("bonus", encode r.bonus), ("rule", encode r.rule), ("cents", encode r.cents), ("gift", encode r.gift), ("amounts", encode r.amounts), ("placed", encode r.placed)]⟩

@[translation_simp ←] theorem Order.encode__mk (fees : Option Fees) (bonus : Option Int) (rule : Option Rule) (cents : Option Cents) (gift : Option Bool) (amounts : Option (List Int)) (placed : Int) :
    encode (Order.mk fees bonus rule cents gift amounts placed) = .record [("fees", encode fees), ("bonus", encode bonus), ("rule", encode rule), ("cents", encode cents), ("gift", encode gift), ("amounts", encode amounts), ("placed", encode placed)] := rfl

@[translation_simp] theorem Order.field__fees (r : Order) : getField (encode r) "fees" = .ok (encode r.fees) := rfl

@[translation_simp] theorem Order.field__bonus (r : Order) : getField (encode r) "bonus" = .ok (encode r.bonus) := rfl

@[translation_simp] theorem Order.field__rule (r : Order) : getField (encode r) "rule" = .ok (encode r.rule) := rfl

@[translation_simp] theorem Order.field__cents (r : Order) : getField (encode r) "cents" = .ok (encode r.cents) := rfl

@[translation_simp] theorem Order.field__gift (r : Order) : getField (encode r) "gift" = .ok (encode r.gift) := rfl

@[translation_simp] theorem Order.field__amounts (r : Order) : getField (encode r) "amounts" = .ok (encode r.amounts) := rfl

@[translation_simp] theorem Order.field__placed (r : Order) : getField (encode r) "placed" = .ok (encode r.placed) := rfl

structure Wait where
  waitsUntil : Int
  rule : Rule
  deriving DecidableEq

instance : Encode Wait := ⟨fun r => .record [("waitsUntil", encode r.waitsUntil), ("rule", encode r.rule)]⟩

@[translation_simp ←] theorem Wait.encode__mk (waitsUntil : Int) (rule : Rule) :
    encode (Wait.mk waitsUntil rule) = .record [("waitsUntil", encode waitsUntil), ("rule", encode rule)] := rfl

@[translation_simp] theorem Wait.field__waitsUntil (r : Wait) : getField (encode r) "waitsUntil" = .ok (encode r.waitsUntil) := rfl

@[translation_simp] theorem Wait.field__rule (r : Wait) : getField (encode r) "rule" = .ok (encode r.rule) := rfl

instance : EncodeNotNull Wait := ⟨fun r => by cases r <;> simp [Wait.encode__mk]⟩

structure lowestAndCount__loop1 where
  best__loop1 : Option Int
  count__loop1 : Int
  deriving DecidableEq

instance : Encode lowestAndCount__loop1 := ⟨fun r => .record [("best__loop1", encode r.best__loop1), ("count__loop1", encode r.count__loop1)]⟩

theorem lowestAndCount__loop1.encode__mk (best__loop1 : Option Int) (count__loop1 : Int) :
    encode (lowestAndCount__loop1.mk best__loop1 count__loop1) = .record [("best__loop1", encode best__loop1), ("count__loop1", encode count__loop1)] := rfl

@[translation_simp] theorem lowestAndCount__loop1.field__best__loop1 (r : lowestAndCount__loop1) : getField (encode r) "best__loop1" = .ok (encode r.best__loop1) := rfl

@[translation_simp] theorem lowestAndCount__loop1.field__count__loop1 (r : lowestAndCount__loop1) : getField (encode r) "count__loop1" = .ok (encode r.count__loop1) := rfl

@[translation_def] def toCents (n : Int) : Option Cents :=
  if h : n ≥ 0 then
    some ⟨n, h⟩
  else
    none

@[translation_def] def fixedOf (fees : Fees) : Int :=
  fees.fixed

@[translation_def] def extraOf (fees : Fees) : Option Int :=
  fees.extra

@[translation_def] def daysOf (rule : Rule) : Option Int :=
  match rule with
  | .days days => some days
  | .manual => none

@[translation_def] def worth (cents : Cents) : Int :=
  cents.val * 2

@[translation_def] def worthOr (cents : Option Cents) (other : Int) : Int :=
  match cents with
  | none => other
  | some cents => cents.val + other

@[translation_def] def either (first : Int) (second : Int) (isFirst : Bool) : Int :=
  if isFirst then
    first
  else
    second

@[translation_def] def firstOf {T : Type} (first : T) (second : T) (n : Int) : T :=
  if n > 0 then
    first
  else
    second

@[translation_def] def sumOf {T : Type} (items : List T) (amount : T → Int) : Int :=
  items.foldl (fun sum item => sum + (amount item)) (0 : Int)

@[translation_def] def soonerOrFirst (first : Option Wait) (next : Wait) : Wait :=
  match first with
  | none => next
  | some first =>
    if next.waitsUntil < first.waitsUntil then
      next
    else
      first

@[translation_def] def earliest (a : Option Int) (b : Option Int) : Option Int :=
  match a with
  | none => b
  | some a =>
    match b with
    | none => some a
    | some b => some (min a b)

@[translation_def] def resultUsed (order : Order) : Option Int :=
  let fees : Option Fees := order.fees
  match fees with
  | none => none
  | some fees => some ((fixedOf fees) + 1)

@[translation_def] def resultInConst (order : Order) : Option Int :=
  let fees : Option Fees := order.fees
  match fees with
  | none => none
  | some fees =>
    let fixed : Int := fixedOf fees
    some (fixed + 1)

@[translation_def] def resultNullable (order : Order) : Int :=
  let fees : Option Fees := order.fees
  match fees with
  | none => 0
  | some fees =>
    let extra : Option Int := extraOf fees
    match extra with
    | none => fixedOf fees
    | some extra => extra + (either extra 1 fees.waived)

@[translation_def] def ofParameter (fees : Option Fees) : Int :=
  match fees with
  | none => 0
  | some fees => (fixedOf fees) + 1

@[translation_def] def ofNumber (order : Order) : Int :=
  let bonus : Option Int := order.bonus
  match bonus with
  | none => 0
  | some bonus => (either bonus 1 ((bonus > 7) && (bonus < 10))) + 1

@[translation_def] def ofChecked (order : Order) : Int :=
  let cents : Option Cents := order.cents
  match cents with
  | none => worthOr none 1
  | some cents => (worth cents) + (worthOr (some cents) 2)

@[translation_def] def twoChecks (order : Order) : Option Wait :=
  let fees : Option Fees := order.fees
  let rule : Option Rule := order.rule
  match fees with
  | none => none
  | some fees =>
    match rule with
    | none => some { waitsUntil := (fixedOf fees) + 1, rule := .manual }
    | some rule =>
      let days : Option Int := daysOf rule
      match days with
      | none => none
      | some days => some { waitsUntil := order.placed + days, rule := rule }

@[translation_def] def inLoop (orders : List Order) : Option Wait :=
  let first : Option Wait := none
  let first : Option Wait := orders.foldl (fun first order => ((let wait : Option Wait := twoChecks order; (match wait with | none => first | some wait => (if wait.waitsUntil > order.placed then soonerOrFirst first { waitsUntil := wait.waitsUntil, rule := wait.rule } else first))) : Option Wait)) first
  first

@[translation_def] def inFilter (orders : List Order) : Int :=
  ((orders.filter (fun order => (let gift : Option Bool := order.gift; (match gift with | none => false | some gift => gift && ((either order.placed 1 gift) > 3))))).length : Int)

@[translation_def] def toGeneric (order : Order) : Int :=
  let fees : Option Fees := order.fees
  match fees with
  | none => 0
  | some fees => (firstOf fees fees 2).fixed + 1

@[translation_def] def toFunction__lambda1 (amount : Int) : Int :=
  amount * 2

@[translation_def] def toFunction (order : Order) : Int :=
  let amounts : Option (List Int) := order.amounts
  match amounts with
  | none => 0
  | some amounts => (sumOf amounts (fun amount => amount * 2)) + 1

@[translation_def] def closedOver__lambda1 (bonus : Int) (wait : Wait) : Int :=
  wait.waitsUntil * bonus

@[translation_def] def closedOver (order : Order) (waits : List Wait) : Int :=
  let bonus : Option Int := order.bonus
  match bonus with
  | none => 0
  | some bonus => sumOf waits (fun wait => wait.waitsUntil * bonus)

@[translation_def] def plainPassed (next : Wait) (first : Wait) : Wait :=
  soonerOrFirst (some first) next

@[translation_def] def plainAndNullPassed (n : Int) (order : Order) : Int :=
  let first : Option Int := earliest (some n) none
  let second : Option Int := earliest none order.bonus
  (first.getD 0) + (second.getD 1)

@[translation_def] def plainInReduce (waits : List Wait) (first : Wait) : Wait :=
  waits.foldl (fun best wait => soonerOrFirst (some best) wait) first

@[translation_def] def widerStart (waits : List Wait) (start : Int) : Option Int :=
  waits.foldl (fun best wait => earliest best (some wait.waitsUntil)) (let init__fold : Option Int := some start; init__fold)

@[translation_def] def plainInRecursion (ns : List Int) (best : Option Int) : Int :=
  match ns with
  | [] => best.getD 0
  | head :: tail =>
    if head < 0 then
      plainInRecursion tail none
    else
      plainInRecursion tail (some head)

@[translation_def] def booleansPassed (n : Int) (fees : Fees) : Int :=
  (either n 1 true) + (either n 2 fees.waived) - (either n 3 (n > 3))

@[translation_def] def booleanInCallback (ns : List Int) (flags : List Bool) : Int :=
  let waived : Option Bool := elementAt flags 0
  match waived with
  | none => 0
  | some waived => ns.foldl (fun sum n => sum + (either n 1 waived)) (0 : Int)

@[translation_def] def eitherNull (order : Order) : Option Int :=
  let fees : Option Fees := order.fees
  let bonus : Option Int := order.bonus
  match fees with
  | none => none
  | some fees =>
    match bonus with
    | none => none
    | some bonus => some ((fixedOf fees) + bonus)

@[translation_def] def bothPresent (a : Option Int) (b : Option Int) : Int :=
  match a with
  | none =>
    match a with
    | none => b.getD 0
    | some a => a
  | some a =>
    match b with
    | none => a
    | some b =>
      if a < b then
        b - a
      else
        a

@[translation_def] def sharedReads (a : Option Int) (b : Option Int) : Int :=
  match a with
  | none => min (a.getD 1) (b.getD 2)
  | some a =>
    match b with
    | none => min a (b.getD 2)
    | some b => a + b

@[translation_def] def closedOverBoth__lambda1 (bonus : Option Int) (n : Int) : Int :=
  n + (bonus.getD 1)

@[translation_def] def closedOverBoth__lambda2 (bonus : Int) (n : Int) : Int :=
  n + bonus

@[translation_def] def closedOverBoth__lambda3 (bonus : Int) (fees : Fees) (n : Int) : Int :=
  (n * bonus) + fees.fixed

@[translation_def] def closedOverBoth (order : Order) (ns : List Int) : Int :=
  let bonus : Option Int := order.bonus
  let fees : Option Fees := order.fees
  match bonus with
  | none => sumOf ns (fun n => n + (bonus.getD 1))
  | some bonus =>
    match fees with
    | none => sumOf ns (fun n => n + bonus)
    | some fees => sumOf ns (fun n => (n * bonus) + fees.fixed)

@[translation_def] def readsChecked (order : Order) (n : Int) : Bool :=
  let fees : Option Fees := order.fees
  match fees with
  | none => true
  | some fees =>
    if (fixedOf fees) > n then
      true
    else
      false

@[translation_def] def lowest (ns : List Int) : Option Int :=
  let best : Option Int := none
  let best : Option Int := ns.foldl (fun best n => ((match best with | none => n | some best => (if n < best then n else best)) : Int)) best
  best

@[translation_def] def lowestAndCount (ns : List Int) : Int :=
  let best : Option Int := none
  let count : Int := 0
  let loop1__state : lowestAndCount__loop1 := ns.foldl (fun loop1__state n => ((let loop1__join1 : lowestAndCount__loop1 := (let best : Option Int := loop1__state.best__loop1; (match best with | none => { best__loop1 := some n, count__loop1 := loop1__state.count__loop1 } | some best => (if n < best then { best__loop1 := some n, count__loop1 := loop1__state.count__loop1 } else { best__loop1 := loop1__state.best__loop1, count__loop1 := loop1__state.count__loop1 }))); (let best : Option Int := loop1__join1.best__loop1; (let count : Int := loop1__join1.count__loop1; { best__loop1 := best, count__loop1 := count + 1 }))) : lowestAndCount__loop1)) ({ best__loop1 := best, count__loop1 := count } : lowestAndCount__loop1)
  let best : Option Int := loop1__state.best__loop1
  let count : Int := loop1__state.count__loop1
  (best.getD 0) + count

@[translation_def] def lowestFrom (ns : List Int) (best : Option Int) : Int :=
  match ns with
  | [] => best.getD 0
  | head :: tail =>
    match best with
    | none => lowestFrom tail (some head)
    | some best =>
      if head < best then
        lowestFrom tail (some head)
      else
        lowestFrom tail (some best)

def toCents__ast : FunDecl where
  name := "toCents"
  params := ["n"]
  body := .ite (.bin .ge (.var "n") (.int 0)) (.var "n") (.null)

def fixedOf__ast : FunDecl where
  name := "fixedOf"
  params := ["fees"]
  body := .field (.var "fees") "fixed"

def extraOf__ast : FunDecl where
  name := "extraOf"
  params := ["fees"]
  body := .field (.var "fees") "extra"

def daysOf__ast : FunDecl where
  name := "daysOf"
  params := ["rule"]
  body := .ite (.bin .eq (.field (.var "rule") "kind") (.str "days")) (.field (.var "rule") "days") (.null)

def worth__ast : FunDecl where
  name := "worth"
  params := ["cents"]
  body := .bin .mul (.var "cents") (.int 2)

def worthOr__ast : FunDecl where
  name := "worthOr"
  params := ["cents", "other"]
  body := .ite (.bin .eq (.var "cents") (.null)) (.var "other") (.bin .add (.var "cents") (.var "other"))

def either__ast : FunDecl where
  name := "either"
  params := ["first", "second", "isFirst"]
  body := .ite (.var "isFirst") (.var "first") (.var "second")

def firstOf__ast : FunDecl where
  name := "firstOf"
  params := ["first", "second", "n"]
  body := .ite (.bin .gt (.var "n") (.int 0)) (.var "first") (.var "second")

def sumOf__ast : FunDecl where
  name := "sumOf"
  params := ["items", "amount"]
  body := .foldl (.var "items") (.int 0) "sum" "item" (.bin .add (.var "sum") (.apply (.var "amount") [.var "item"]))

def soonerOrFirst__ast : FunDecl where
  name := "soonerOrFirst"
  params := ["first", "next"]
  body := .ite (.bin .eq (.var "first") (.null)) (.var "next") (.ite (.bin .lt (.field (.var "next") "waitsUntil") (.field (.var "first") "waitsUntil")) (.var "next") (.var "first"))

def earliest__ast : FunDecl where
  name := "earliest"
  params := ["a", "b"]
  body := .ite (.bin .eq (.var "a") (.null)) (.var "b") (.ite (.bin .eq (.var "b") (.null)) (.var "a") (.bin .min (.var "a") (.var "b")))

def resultUsed__ast : FunDecl where
  name := "resultUsed"
  params := ["order"]
  body := .let_ "fees" (.field (.var "order") "fees") (.ite (.bin .eq (.var "fees") (.null)) (.null) (.bin .add (.call "fixedOf" [.var "fees"]) (.int 1)))

def resultInConst__ast : FunDecl where
  name := "resultInConst"
  params := ["order"]
  body := .let_ "fees" (.field (.var "order") "fees") (.ite (.bin .eq (.var "fees") (.null)) (.null) (.let_ "fixed" (.call "fixedOf" [.var "fees"]) (.bin .add (.var "fixed") (.int 1))))

def resultNullable__ast : FunDecl where
  name := "resultNullable"
  params := ["order"]
  body := .let_ "fees" (.field (.var "order") "fees") (.ite (.bin .eq (.var "fees") (.null)) (.int 0) (.let_ "extra" (.call "extraOf" [.var "fees"]) (.ite (.bin .eq (.var "extra") (.null)) (.call "fixedOf" [.var "fees"]) (.bin .add (.var "extra") (.call "either" [.var "extra", .int 1, .field (.var "fees") "waived"])))))

def ofParameter__ast : FunDecl where
  name := "ofParameter"
  params := ["fees"]
  body := .ite (.bin .eq (.var "fees") (.null)) (.int 0) (.bin .add (.call "fixedOf" [.var "fees"]) (.int 1))

def ofNumber__ast : FunDecl where
  name := "ofNumber"
  params := ["order"]
  body := .let_ "bonus" (.field (.var "order") "bonus") (.ite (.bin .eq (.var "bonus") (.null)) (.int 0) (.bin .add (.call "either" [.var "bonus", .int 1, .and (.bin .gt (.var "bonus") (.int 7)) (.bin .lt (.var "bonus") (.int 10))]) (.int 1)))

def ofChecked__ast : FunDecl where
  name := "ofChecked"
  params := ["order"]
  body := .let_ "cents" (.field (.var "order") "cents") (.ite (.bin .eq (.var "cents") (.null)) (.call "worthOr" [.null, .int 1]) (.bin .add (.call "worth" [.var "cents"]) (.call "worthOr" [.var "cents", .int 2])))

def twoChecks__ast : FunDecl where
  name := "twoChecks"
  params := ["order"]
  body := .let_ "fees" (.field (.var "order") "fees") (.let_ "rule" (.field (.var "order") "rule") (.ite (.bin .eq (.var "fees") (.null)) (.null) (.ite (.bin .eq (.var "rule") (.null)) (.record [("waitsUntil", .bin .add (.call "fixedOf" [.var "fees"]) (.int 1)), ("rule", .record [("kind", .str "manual")])]) (.let_ "days" (.call "daysOf" [.var "rule"]) (.ite (.bin .eq (.var "days") (.null)) (.null) (.record [("waitsUntil", .bin .add (.field (.var "order") "placed") (.var "days")), ("rule", .var "rule")]))))))

def inLoop__ast : FunDecl where
  name := "inLoop"
  params := ["orders"]
  body := .let_ "first" (.null) (.let_ "first" (.foldl (.var "orders") (.var "first") "first" "order" (.let_ "wait" (.call "twoChecks" [.var "order"]) (.ite (.bin .eq (.var "wait") (.null)) (.var "first") (.ite (.bin .gt (.field (.var "wait") "waitsUntil") (.field (.var "order") "placed")) (.call "soonerOrFirst" [.var "first", .record [("waitsUntil", .field (.var "wait") "waitsUntil"), ("rule", .field (.var "wait") "rule")]]) (.var "first"))))) (.var "first"))

def inFilter__ast : FunDecl where
  name := "inFilter"
  params := ["orders"]
  body := .length (.filter (.var "orders") "order" (.let_ "gift" (.field (.var "order") "gift") (.ite (.bin .eq (.var "gift") (.null)) (.bool false) (.and (.var "gift") (.bin .gt (.call "either" [.field (.var "order") "placed", .int 1, .var "gift"]) (.int 3))))))

def toGeneric__ast : FunDecl where
  name := "toGeneric"
  params := ["order"]
  body := .let_ "fees" (.field (.var "order") "fees") (.ite (.bin .eq (.var "fees") (.null)) (.int 0) (.bin .add (.field (.call "firstOf" [.var "fees", .var "fees", .int 2]) "fixed") (.int 1)))

def toFunction__lambda1__ast : FunDecl where
  name := "toFunction__lambda1"
  params := ["amount"]
  body := .bin .mul (.var "amount") (.int 2)

def toFunction__ast : FunDecl where
  name := "toFunction"
  params := ["order"]
  body := .let_ "amounts" (.field (.var "order") "amounts") (.ite (.bin .eq (.var "amounts") (.null)) (.int 0) (.bin .add (.call "sumOf" [.var "amounts", .closure "toFunction__lambda1" []]) (.int 1)))

def closedOver__lambda1__ast : FunDecl where
  name := "closedOver__lambda1"
  params := ["bonus", "wait"]
  body := .bin .mul (.field (.var "wait") "waitsUntil") (.var "bonus")

def closedOver__ast : FunDecl where
  name := "closedOver"
  params := ["order", "waits"]
  body := .let_ "bonus" (.field (.var "order") "bonus") (.ite (.bin .eq (.var "bonus") (.null)) (.int 0) (.call "sumOf" [.var "waits", .closure "closedOver__lambda1" ["bonus"]]))

def plainPassed__ast : FunDecl where
  name := "plainPassed"
  params := ["next", "first"]
  body := .call "soonerOrFirst" [.var "first", .var "next"]

def plainAndNullPassed__ast : FunDecl where
  name := "plainAndNullPassed"
  params := ["n", "order"]
  body := .let_ "first" (.call "earliest" [.var "n", .null]) (.let_ "second" (.call "earliest" [.null, .field (.var "order") "bonus"]) (.bin .add (.ite (.bin .eq (.var "first") (.null)) (.int 0) (.var "first")) (.ite (.bin .eq (.var "second") (.null)) (.int 1) (.var "second"))))

def plainInReduce__ast : FunDecl where
  name := "plainInReduce"
  params := ["waits", "first"]
  body := .foldl (.var "waits") (.var "first") "best" "wait" (.call "soonerOrFirst" [.var "best", .var "wait"])

def widerStart__ast : FunDecl where
  name := "widerStart"
  params := ["waits", "start"]
  body := .foldl (.var "waits") (.let_ "init__fold" (.var "start") (.var "init__fold")) "best" "wait" (.call "earliest" [.var "best", .field (.var "wait") "waitsUntil"])

def plainInRecursion__ast : FunDecl where
  name := "plainInRecursion"
  params := ["ns", "best"]
  body := .let_ "next" (.uncons (.var "ns")) (.ite (.bin .eq (.var "next") (.null)) (.ite (.bin .eq (.var "best") (.null)) (.int 0) (.var "best")) (.ite (.bin .lt (.field (.var "next") "head") (.int 0)) (.call "plainInRecursion" [.field (.var "next") "tail", .null]) (.call "plainInRecursion" [.field (.var "next") "tail", .field (.var "next") "head"])))

def booleansPassed__ast : FunDecl where
  name := "booleansPassed"
  params := ["n", "fees"]
  body := .bin .sub (.bin .add (.call "either" [.var "n", .int 1, .bool true]) (.call "either" [.var "n", .int 2, .field (.var "fees") "waived"])) (.call "either" [.var "n", .int 3, .bin .gt (.var "n") (.int 3)])

def booleanInCallback__ast : FunDecl where
  name := "booleanInCallback"
  params := ["ns", "flags"]
  body := .let_ "waived" (.elementAt (.var "flags") (.int 0)) (.ite (.bin .eq (.var "waived") (.null)) (.int 0) (.foldl (.var "ns") (.int 0) "sum" "n" (.bin .add (.var "sum") (.call "either" [.var "n", .int 1, .var "waived"]))))

def eitherNull__ast : FunDecl where
  name := "eitherNull"
  params := ["order"]
  body := .let_ "fees" (.field (.var "order") "fees") (.let_ "bonus" (.field (.var "order") "bonus") (.ite (.bin .eq (.var "fees") (.null)) (.null) (.ite (.bin .eq (.var "bonus") (.null)) (.null) (.bin .add (.call "fixedOf" [.var "fees"]) (.var "bonus")))))

def bothPresent__ast : FunDecl where
  name := "bothPresent"
  params := ["a", "b"]
  body := .ite (.bin .eq (.var "a") (.null)) (.ite (.bin .eq (.var "a") (.null)) (.ite (.bin .eq (.var "b") (.null)) (.int 0) (.var "b")) (.var "a")) (.ite (.bin .eq (.var "b") (.null)) (.var "a") (.ite (.bin .lt (.var "a") (.var "b")) (.bin .sub (.var "b") (.var "a")) (.var "a")))

def sharedReads__ast : FunDecl where
  name := "sharedReads"
  params := ["a", "b"]
  body := .ite (.bin .eq (.var "a") (.null)) (.bin .min (.ite (.bin .eq (.var "a") (.null)) (.int 1) (.var "a")) (.ite (.bin .eq (.var "b") (.null)) (.int 2) (.var "b"))) (.ite (.bin .eq (.var "b") (.null)) (.bin .min (.var "a") (.ite (.bin .eq (.var "b") (.null)) (.int 2) (.var "b"))) (.bin .add (.var "a") (.var "b")))

def closedOverBoth__lambda1__ast : FunDecl where
  name := "closedOverBoth__lambda1"
  params := ["bonus", "n"]
  body := .bin .add (.var "n") (.ite (.bin .eq (.var "bonus") (.null)) (.int 1) (.var "bonus"))

def closedOverBoth__lambda2__ast : FunDecl where
  name := "closedOverBoth__lambda2"
  params := ["bonus", "n"]
  body := .bin .add (.var "n") (.var "bonus")

def closedOverBoth__lambda3__ast : FunDecl where
  name := "closedOverBoth__lambda3"
  params := ["bonus", "fees", "n"]
  body := .bin .add (.bin .mul (.var "n") (.var "bonus")) (.field (.var "fees") "fixed")

def closedOverBoth__ast : FunDecl where
  name := "closedOverBoth"
  params := ["order", "ns"]
  body := .let_ "bonus" (.field (.var "order") "bonus") (.let_ "fees" (.field (.var "order") "fees") (.ite (.bin .eq (.var "bonus") (.null)) (.call "sumOf" [.var "ns", .closure "closedOverBoth__lambda1" ["bonus"]]) (.ite (.bin .eq (.var "fees") (.null)) (.call "sumOf" [.var "ns", .closure "closedOverBoth__lambda2" ["bonus"]]) (.call "sumOf" [.var "ns", .closure "closedOverBoth__lambda3" ["bonus", "fees"]]))))

def readsChecked__ast : FunDecl where
  name := "readsChecked"
  params := ["order", "n"]
  body := .let_ "fees" (.field (.var "order") "fees") (.ite (.bin .eq (.var "fees") (.null)) (.bool true) (.ite (.bin .gt (.call "fixedOf" [.var "fees"]) (.var "n")) (.bool true) (.bool false)))

def lowest__ast : FunDecl where
  name := "lowest"
  params := ["ns"]
  body := .let_ "best" (.null) (.let_ "best" (.foldl (.var "ns") (.var "best") "best" "n" (.ite (.bin .eq (.var "best") (.null)) (.var "n") (.ite (.bin .lt (.var "n") (.var "best")) (.var "n") (.var "best")))) (.var "best"))

def lowestAndCount__ast : FunDecl where
  name := "lowestAndCount"
  params := ["ns"]
  body := .let_ "best" (.null) (.let_ "count" (.int 0) (.let_ "loop1__state" (.foldl (.var "ns") (.record [("best__loop1", .var "best"), ("count__loop1", .var "count")]) "loop1__state" "n" (.let_ "loop1__join1" (.let_ "best" (.field (.var "loop1__state") "best__loop1") (.ite (.bin .eq (.var "best") (.null)) (.record [("best__loop1", .var "n"), ("count__loop1", .field (.var "loop1__state") "count__loop1")]) (.ite (.bin .lt (.var "n") (.var "best")) (.record [("best__loop1", .var "n"), ("count__loop1", .field (.var "loop1__state") "count__loop1")]) (.record [("best__loop1", .field (.var "loop1__state") "best__loop1"), ("count__loop1", .field (.var "loop1__state") "count__loop1")])))) (.let_ "best" (.field (.var "loop1__join1") "best__loop1") (.let_ "count" (.field (.var "loop1__join1") "count__loop1") (.record [("best__loop1", .var "best"), ("count__loop1", .bin .add (.var "count") (.int 1))]))))) (.let_ "best" (.field (.var "loop1__state") "best__loop1") (.let_ "count" (.field (.var "loop1__state") "count__loop1") (.bin .add (.ite (.bin .eq (.var "best") (.null)) (.int 0) (.var "best")) (.var "count"))))))

def lowestFrom__ast : FunDecl where
  name := "lowestFrom"
  params := ["ns", "best"]
  body := .let_ "next" (.uncons (.var "ns")) (.ite (.bin .eq (.var "next") (.null)) (.ite (.bin .eq (.var "best") (.null)) (.int 0) (.var "best")) (.ite (.bin .eq (.var "best") (.null)) (.call "lowestFrom" [.field (.var "next") "tail", .field (.var "next") "head"]) (.ite (.bin .lt (.field (.var "next") "head") (.var "best")) (.call "lowestFrom" [.field (.var "next") "tail", .field (.var "next") "head"]) (.call "lowestFrom" [.field (.var "next") "tail", .var "best"]))))

/-- Every function of this module. -/
def table : Table := [toCents__ast, fixedOf__ast, extraOf__ast, daysOf__ast, worth__ast, worthOr__ast, either__ast, firstOf__ast, sumOf__ast, soonerOrFirst__ast, earliest__ast, resultUsed__ast, resultInConst__ast, resultNullable__ast, ofParameter__ast, ofNumber__ast, ofChecked__ast, twoChecks__ast, inLoop__ast, inFilter__ast, toGeneric__ast, toFunction__lambda1__ast, toFunction__ast, closedOver__lambda1__ast, closedOver__ast, plainPassed__ast, plainAndNullPassed__ast, plainInReduce__ast, widerStart__ast, plainInRecursion__ast, booleansPassed__ast, booleanInCallback__ast, eitherNull__ast, bothPresent__ast, sharedReads__ast, closedOverBoth__lambda1__ast, closedOverBoth__lambda2__ast, closedOverBoth__lambda3__ast, closedOverBoth__ast, readsChecked__ast, lowest__ast, lowestAndCount__ast, lowestFrom__ast]

end Acceptance.NullChecks
