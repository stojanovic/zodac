-- Generated from Acceptance/ClosedLimits.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.ClosedLimits

open Semantics

abbrev Celsius := { n : Int // ((n ≥ (-90)) ∧ ¬(n > 60)) ∧ (n ≠ (-1)) }

inductive Mode where
  | fast
  | slow (step : Int)
  deriving DecidableEq

instance : Encode Mode := ⟨fun
  | .fast => .record [("kind", .str "fast")]
  | .slow step => .record [("kind", .str "slow"), ("step", encode step)]⟩

@[translation_simp] theorem Mode.encode__fast :
    encode Mode.fast = .record [("kind", .str "fast")] := rfl

@[translation_simp] theorem Mode.encode__slow (step : Int) :
    encode (Mode.slow step) = .record [("kind", .str "slow"), ("step", encode step)] := rfl

structure Reading where
  station : Int
  value : Int
  checked : Bool
  deriving DecidableEq

instance : Encode Reading := ⟨fun r => .record [("station", encode r.station), ("value", encode r.value), ("checked", encode r.checked)]⟩

@[translation_simp ←] theorem Reading.encode__mk (station : Int) (value : Int) (checked : Bool) :
    encode (Reading.mk station value checked) = .record [("station", encode station), ("value", encode value), ("checked", encode checked)] := rfl

@[translation_simp] theorem Reading.field__station (r : Reading) : getField (encode r) "station" = .ok (encode r.station) := rfl

@[translation_simp] theorem Reading.field__value (r : Reading) : getField (encode r) "value" = .ok (encode r.value) := rfl

@[translation_simp] theorem Reading.field__checked (r : Reading) : getField (encode r) "checked" = .ok (encode r.checked) := rfl

instance : EncodeNotNull Reading := ⟨fun r => by cases r <;> simp [Reading.encode__mk]⟩

@[translation_def] def celsius (n : Int) : Option Celsius :=
  if h : ((n ≥ (-90)) ∧ ¬(n > 60)) ∧ (n ≠ (-1)) then
    some ⟨n, h⟩
  else
    none

@[translation_def] def warmer (degrees : Int) (base : Celsius) : Int :=
  base.val + degrees

@[translation_def] def warmerTwice (degrees : Int) (base : Celsius) : Int :=
  (warmer degrees base) + (warmer 1 base)

@[translation_def] def sumOf {T : Type} (items : List T) (amount : T → Int) : Int :=
  items.foldl (fun sum item => sum + (amount item)) (0 : Int)

@[translation_def] def checkedSum__lambda1 (reading : Reading) : Int :=
  reading.value

@[translation_def] def checkedSum (readings : List Reading) : Int :=
  sumOf (readings.filter (fun reading => reading.checked && (reading.value > (-40)))) (fun reading => reading.value)

@[translation_def] def chosenSum__lambda1 (other : Int) (reading : Reading) : Int :=
  if reading.checked then
    other
  else
    reading.value - reading.value

@[translation_def] def chosenSum (readings : List Reading) (other : Int) : Int :=
  sumOf readings (fun reading => (if reading.checked then other else reading.value - reading.value))

@[translation_def] def allCheckedSomeCold (readings : List Reading) : Bool :=
  (readings.all (fun reading => reading.checked)) && (readings.any (fun reading => reading.value < 0))

@[translation_def] def knownStations (readings : List Reading) (positions : List Int) : Int :=
  (((positions.map (fun position => ((let reading : Option Reading := elementAt readings position; (match reading with | none => (-1) | some reading => reading.station)) : Int))) : List Int).length : Int)

@[translation_def] def twoMaps (key : Int) (reading : Reading) : Int :=
  let values : IntMap Int := IntMap.set IntMap.empty key reading.value
  let readings : IntMap Reading := IntMap.set IntMap.empty key reading
  let value : Option Int := IntMap.get values key
  let found : Option Reading := IntMap.get readings key
  match found with
  | none => 0
  | some found => (value.getD 0) + found.station

@[translation_def] def differs (reading : Reading) (most : Int) : Bool :=
  reading.checked ≠ (reading.value > most)

@[translation_def] def agrees (reading : Reading) (most : Int) : Reading :=
  { reading with checked := reading.checked = (reading.value ≤ most) }

@[translation_def] def keptLast (n : Int) (sum : Int) (rate : Int) : Int :=
  if n ≤ 0 then
    sum
  else
    keptLast (n - 1) (sum + (rate + rate)) rate
termination_by n.toNat
decreasing_by omega

@[translation_def] def keptUnread (rate : Int) (n : Int) (sum : Int) : Int :=
  if n ≤ 0 then
    sum
  else
    keptUnread rate (n - 1) (sum + n)
termination_by n.toNat
decreasing_by omega

@[translation_def] def keptInCondition (n : Int) (sum : Int) (most : Int) : Int :=
  if n ≤ 0 then
    sum
  else if sum > most then
    most
  else
    keptInCondition (n - 1) (sum + n) most
termination_by n.toNat
decreasing_by omega

@[translation_def] def clashing (f : Int → Int) (fv : Int) (hf : Int) : Int :=
  f (fv + hf)

@[translation_def] def clashingTable (t : Int) (f : Int → Int) (ht : Int) : Int :=
  (f t) * ht

@[translation_def] def sumWith (readings : List Reading) (amount : Reading → Int) : Int :=
  match readings with
  | [] => 0
  | head :: tail => (amount head) + (sumWith tail amount)

@[translation_def] def countWith (n : Int) (sum : Int) (step : Int → Int) : Int :=
  if n ≤ 0 then
    sum
  else
    countWith (n - 1) (sum + (step n)) step
termination_by n.toNat
decreasing_by omega

@[translation_def] def stationsTwice (readings : List Reading) (positions : List Int) : Int :=
  let found : List Int := positions.map (fun position => ((let reading : Option Reading := elementAt readings position; (match reading with | none => 0 | some reading => reading.station)) : Int))
  let values : List Int := positions.map (fun position => ((let reading : Option Reading := elementAt readings (position + 1); (match reading with | none => 1 | some reading => reading.value)) : Int))
  ((found.filter (fun station => station > 0)).length : Int) + (values.length : Int)

@[translation_def] def readingsOrNone (reading : Reading) (other : Option Int) : List (Option Int) :=
  [some reading.value, none, other]

@[translation_def] def spreadNullable (x : Int) (ys : List (Option Int)) : List (Option Int) :=
  [some x] ++ ys

@[translation_def] def spreadBoth (x : Int) (ys : List (Option Int)) : List (Option Int) :=
  ((ys ++ [some x, none]) ++ ys) ++ [some 1]

@[translation_def] def nestedEmpty (xs : List Int) : List (Option (List Int)) :=
  [some xs, some [], some [1, 2], none]

@[translation_def] def constRead (n : Int) (sum : Int) (rate : Int) : Int :=
  if n ≤ 0 then
    sum
  else
    let next : Int := sum + rate
    constRead (n - 1) next rate
termination_by n.toNat
decreasing_by omega

@[translation_def] def coalesceRead (n : Int) (sum : Int) (cap : Option Int) : Int :=
  if n ≤ 0 then
    sum
  else
    let most : Int := cap.getD 100
    coalesceRead (n - 1) (sum + most) cap
termination_by n.toNat
decreasing_by omega

@[translation_def] def nullTest (n : Int) (sum : Int) (cap : Option Int) : Int :=
  if n ≤ 0 then
    sum
  else
    match cap with
    | none => sum
    | some cap => nullTest (n - 1) (sum + cap) (some cap)
termination_by n.toNat
decreasing_by omega

@[translation_def] def nullInArgument (n : Int) (sum : Int) (cap : Option Int) : Int :=
  if n ≤ 0 then
    sum
  else
    nullInArgument (n - 1) (match cap with | none => sum + 1 | some cap => sum + cap) cap
termination_by n.toNat
decreasing_by omega

@[translation_def] def firstNull (cap : Option Int) (n : Int) (sum : Int) : Int :=
  match cap with
  | none => sum
  | some cap =>
    if n ≤ 0 then
      sum
    else
      firstNull (some cap) (n - 1) (sum + cap)
termination_by n.toNat
decreasing_by omega

@[translation_def] def switchKept (n : Int) (sum : Int) (mode : Mode) : Int :=
  if n ≤ 0 then
    sum
  else
    match mode with
    | .fast => switchKept (n - 1) (sum + 10) mode
    | .slow step => switchKept (n - 1) (sum + step) mode
termination_by n.toNat
decreasing_by all_goals omega

@[translation_def] def paramT (t : Int → Int) : Int :=
  t 1

@[translation_def] def both (h : Int → Int) (v : Int → Int) : Int :=
  (h 1) + (v 2)

@[translation_def] def callsBoth__lambda1 (n : Int) (x : Int) : Int :=
  x + n

@[translation_def] def callsBoth__lambda2 (x : Int) : Int :=
  x * 2

@[translation_def] def callsBoth (n : Int) : Int :=
  both (fun x => x + n) (fun x => x * 2)

def celsius__ast : FunDecl where
  name := "celsius"
  params := ["n"]
  body := .ite (.and (.and (.bin .ge (.var "n") (.int (-90))) (.not (.bin .gt (.var "n") (.int 60)))) (.bin .ne (.var "n") (.int (-1)))) (.var "n") (.null)

def warmer__ast : FunDecl where
  name := "warmer"
  params := ["degrees", "base"]
  body := .bin .add (.var "base") (.var "degrees")

def warmerTwice__ast : FunDecl where
  name := "warmerTwice"
  params := ["degrees", "base"]
  body := .bin .add (.call "warmer" [.var "degrees", .var "base"]) (.call "warmer" [.int 1, .var "base"])

def sumOf__ast : FunDecl where
  name := "sumOf"
  params := ["items", "amount"]
  body := .foldl (.var "items") (.int 0) "sum" "item" (.bin .add (.var "sum") (.apply (.var "amount") [.var "item"]))

def checkedSum__lambda1__ast : FunDecl where
  name := "checkedSum__lambda1"
  params := ["reading"]
  body := .field (.var "reading") "value"

def checkedSum__ast : FunDecl where
  name := "checkedSum"
  params := ["readings"]
  body := .call "sumOf" [.filter (.var "readings") "reading" (.and (.field (.var "reading") "checked") (.bin .gt (.field (.var "reading") "value") (.int (-40)))), .closure "checkedSum__lambda1" []]

def chosenSum__lambda1__ast : FunDecl where
  name := "chosenSum__lambda1"
  params := ["other", "reading"]
  body := .ite (.field (.var "reading") "checked") (.var "other") (.bin .sub (.field (.var "reading") "value") (.field (.var "reading") "value"))

def chosenSum__ast : FunDecl where
  name := "chosenSum"
  params := ["readings", "other"]
  body := .call "sumOf" [.var "readings", .closure "chosenSum__lambda1" ["other"]]

def allCheckedSomeCold__ast : FunDecl where
  name := "allCheckedSomeCold"
  params := ["readings"]
  body := .and (.every (.var "readings") "reading" (.field (.var "reading") "checked")) (.any (.var "readings") "reading" (.bin .lt (.field (.var "reading") "value") (.int 0)))

def knownStations__ast : FunDecl where
  name := "knownStations"
  params := ["readings", "positions"]
  body := .length (.map (.var "positions") "position" (.let_ "reading" (.elementAt (.var "readings") (.var "position")) (.ite (.bin .eq (.var "reading") (.null)) (.int (-1)) (.field (.var "reading") "station"))))

def twoMaps__ast : FunDecl where
  name := "twoMaps"
  params := ["key", "reading"]
  body := .let_ "values" (.mapSet (.emptyMap) (.var "key") (.field (.var "reading") "value")) (.let_ "readings" (.mapSet (.emptyMap) (.var "key") (.var "reading")) (.let_ "value" (.mapGet (.var "values") (.var "key")) (.let_ "found" (.mapGet (.var "readings") (.var "key")) (.ite (.bin .eq (.var "found") (.null)) (.int 0) (.bin .add (.ite (.bin .eq (.var "value") (.null)) (.int 0) (.var "value")) (.field (.var "found") "station"))))))

def differs__ast : FunDecl where
  name := "differs"
  params := ["reading", "most"]
  body := .bin .ne (.field (.var "reading") "checked") (.bin .gt (.field (.var "reading") "value") (.var "most"))

def agrees__ast : FunDecl where
  name := "agrees"
  params := ["reading", "most"]
  body := .record [("station", .field (.var "reading") "station"), ("value", .field (.var "reading") "value"), ("checked", .bin .eq (.field (.var "reading") "checked") (.bin .le (.field (.var "reading") "value") (.var "most")))]

def keptLast__ast : FunDecl where
  name := "keptLast"
  params := ["n", "sum", "rate"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.var "sum") (.call "keptLast" [.bin .sub (.var "n") (.int 1), .bin .add (.var "sum") (.bin .add (.var "rate") (.var "rate")), .var "rate"])

def keptUnread__ast : FunDecl where
  name := "keptUnread"
  params := ["rate", "n", "sum"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.var "sum") (.call "keptUnread" [.var "rate", .bin .sub (.var "n") (.int 1), .bin .add (.var "sum") (.var "n")])

def keptInCondition__ast : FunDecl where
  name := "keptInCondition"
  params := ["n", "sum", "most"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.var "sum") (.ite (.bin .gt (.var "sum") (.var "most")) (.var "most") (.call "keptInCondition" [.bin .sub (.var "n") (.int 1), .bin .add (.var "sum") (.var "n"), .var "most"]))

def clashing__ast : FunDecl where
  name := "clashing"
  params := ["f", "fv", "hf"]
  body := .apply (.var "f") [.bin .add (.var "fv") (.var "hf")]

def clashingTable__ast : FunDecl where
  name := "clashingTable"
  params := ["t", "f", "ht"]
  body := .bin .mul (.apply (.var "f") [.var "t"]) (.var "ht")

def sumWith__ast : FunDecl where
  name := "sumWith"
  params := ["readings", "amount"]
  body := .let_ "next" (.uncons (.var "readings")) (.ite (.bin .eq (.var "next") (.null)) (.int 0) (.bin .add (.apply (.var "amount") [.field (.var "next") "head"]) (.call "sumWith" [.field (.var "next") "tail", .var "amount"])))

def countWith__ast : FunDecl where
  name := "countWith"
  params := ["n", "sum", "step"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.var "sum") (.call "countWith" [.bin .sub (.var "n") (.int 1), .bin .add (.var "sum") (.apply (.var "step") [.var "n"]), .var "step"])

def stationsTwice__ast : FunDecl where
  name := "stationsTwice"
  params := ["readings", "positions"]
  body := .let_ "found" (.map (.var "positions") "position" (.let_ "reading" (.elementAt (.var "readings") (.var "position")) (.ite (.bin .eq (.var "reading") (.null)) (.int 0) (.field (.var "reading") "station")))) (.let_ "values" (.map (.var "positions") "position" (.let_ "reading" (.elementAt (.var "readings") (.bin .add (.var "position") (.int 1))) (.ite (.bin .eq (.var "reading") (.null)) (.int 1) (.field (.var "reading") "value")))) (.bin .add (.length (.filter (.var "found") "station" (.bin .gt (.var "station") (.int 0)))) (.length (.var "values"))))

def readingsOrNone__ast : FunDecl where
  name := "readingsOrNone"
  params := ["reading", "other"]
  body := .concat (.array [.field (.var "reading") "value"]) (.concat (.array [.null]) (.array [.var "other"]))

def spreadNullable__ast : FunDecl where
  name := "spreadNullable"
  params := ["x", "ys"]
  body := .concat (.array [.var "x"]) (.var "ys")

def spreadBoth__ast : FunDecl where
  name := "spreadBoth"
  params := ["x", "ys"]
  body := .concat (.concat (.concat (.var "ys") (.concat (.array [.var "x"]) (.array [.null]))) (.var "ys")) (.array [.int 1])

def nestedEmpty__ast : FunDecl where
  name := "nestedEmpty"
  params := ["xs"]
  body := .concat (.array [.var "xs"]) (.concat (.array [.array []]) (.concat (.array [.concat (.array [.int 1]) (.array [.int 2])]) (.array [.null])))

def constRead__ast : FunDecl where
  name := "constRead"
  params := ["n", "sum", "rate"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.var "sum") (.let_ "next" (.bin .add (.var "sum") (.var "rate")) (.call "constRead" [.bin .sub (.var "n") (.int 1), .var "next", .var "rate"]))

def coalesceRead__ast : FunDecl where
  name := "coalesceRead"
  params := ["n", "sum", "cap"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.var "sum") (.let_ "most" (.ite (.bin .eq (.var "cap") (.null)) (.int 100) (.var "cap")) (.call "coalesceRead" [.bin .sub (.var "n") (.int 1), .bin .add (.var "sum") (.var "most"), .var "cap"]))

def nullTest__ast : FunDecl where
  name := "nullTest"
  params := ["n", "sum", "cap"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.var "sum") (.ite (.bin .eq (.var "cap") (.null)) (.var "sum") (.call "nullTest" [.bin .sub (.var "n") (.int 1), .bin .add (.var "sum") (.var "cap"), .var "cap"]))

def nullInArgument__ast : FunDecl where
  name := "nullInArgument"
  params := ["n", "sum", "cap"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.var "sum") (.call "nullInArgument" [.bin .sub (.var "n") (.int 1), .ite (.bin .eq (.var "cap") (.null)) (.bin .add (.var "sum") (.int 1)) (.bin .add (.var "sum") (.var "cap")), .var "cap"])

def firstNull__ast : FunDecl where
  name := "firstNull"
  params := ["cap", "n", "sum"]
  body := .ite (.bin .eq (.var "cap") (.null)) (.var "sum") (.ite (.bin .le (.var "n") (.int 0)) (.var "sum") (.call "firstNull" [.var "cap", .bin .sub (.var "n") (.int 1), .bin .add (.var "sum") (.var "cap")]))

def switchKept__ast : FunDecl where
  name := "switchKept"
  params := ["n", "sum", "mode"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.var "sum") (.ite (.bin .eq (.field (.var "mode") "kind") (.str "fast")) (.call "switchKept" [.bin .sub (.var "n") (.int 1), .bin .add (.var "sum") (.int 10), .var "mode"]) (.call "switchKept" [.bin .sub (.var "n") (.int 1), .bin .add (.var "sum") (.field (.var "mode") "step"), .var "mode"]))

def paramT__ast : FunDecl where
  name := "paramT"
  params := ["t"]
  body := .apply (.var "t") [.int 1]

def both__ast : FunDecl where
  name := "both"
  params := ["h", "v"]
  body := .bin .add (.apply (.var "h") [.int 1]) (.apply (.var "v") [.int 2])

def callsBoth__lambda1__ast : FunDecl where
  name := "callsBoth__lambda1"
  params := ["n", "x"]
  body := .bin .add (.var "x") (.var "n")

def callsBoth__lambda2__ast : FunDecl where
  name := "callsBoth__lambda2"
  params := ["x"]
  body := .bin .mul (.var "x") (.int 2)

def callsBoth__ast : FunDecl where
  name := "callsBoth"
  params := ["n"]
  body := .call "both" [.closure "callsBoth__lambda1" ["n"], .closure "callsBoth__lambda2" []]

/-- Every function of this module. -/
def table : Table := [celsius__ast, warmer__ast, warmerTwice__ast, sumOf__ast, checkedSum__lambda1__ast, checkedSum__ast, chosenSum__lambda1__ast, chosenSum__ast, allCheckedSomeCold__ast, knownStations__ast, twoMaps__ast, differs__ast, agrees__ast, keptLast__ast, keptUnread__ast, keptInCondition__ast, clashing__ast, clashingTable__ast, sumWith__ast, countWith__ast, stationsTwice__ast, readingsOrNone__ast, spreadNullable__ast, spreadBoth__ast, nestedEmpty__ast, constRead__ast, coalesceRead__ast, nullTest__ast, nullInArgument__ast, firstNull__ast, switchKept__ast, paramT__ast, both__ast, callsBoth__lambda1__ast, callsBoth__lambda2__ast, callsBoth__ast]

end Acceptance.ClosedLimits
