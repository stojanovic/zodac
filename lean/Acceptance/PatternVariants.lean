-- Generated from Acceptance/PatternVariants.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.PatternVariants

open Semantics

inductive Box where
  | small
  | large (weight : Int)
  deriving DecidableEq

instance : Encode Box := ⟨fun
  | .small => .record [("kind", .str "small")]
  | .large weight => .record [("kind", .str "large"), ("weight", encode weight)]⟩

@[translation_simp] theorem Box.encode__small :
    encode Box.small = .record [("kind", .str "small")] := rfl

@[translation_simp] theorem Box.encode__large (weight : Int) :
    encode (Box.large weight) = .record [("kind", .str "large"), ("weight", encode weight)] := rfl

inductive Route where
  | pickup
  | post (miles : Int) (box : Box)
  deriving DecidableEq

instance : Encode Route := ⟨fun
  | .pickup => .record [("kind", .str "pickup")]
  | .post miles box => .record [("kind", .str "post"), ("miles", encode miles), ("box", encode box)]⟩

@[translation_simp] theorem Route.encode__pickup :
    encode Route.pickup = .record [("kind", .str "pickup")] := rfl

@[translation_simp] theorem Route.encode__post (miles : Int) (box : Box) :
    encode (Route.post miles box) = .record [("kind", .str "post"), ("miles", encode miles), ("box", encode box)] := rfl

instance : EncodeNotNull Route := ⟨fun r => by cases r <;> simp [Route.encode__pickup, Route.encode__post]⟩

structure Order where
  route : Route
  spare : Option Route
  rank : Int
  deriving DecidableEq

instance : Encode Order := ⟨fun r => .record [("route", encode r.route), ("spare", encode r.spare), ("rank", encode r.rank)]⟩

@[translation_simp ←] theorem Order.encode__mk (route : Route) (spare : Option Route) (rank : Int) :
    encode (Order.mk route spare rank) = .record [("route", encode route), ("spare", encode spare), ("rank", encode rank)] := rfl

@[translation_simp] theorem Order.field__route (r : Order) : getField (encode r) "route" = .ok (encode r.route) := rfl

@[translation_simp] theorem Order.field__spare (r : Order) : getField (encode r) "spare" = .ok (encode r.spare) := rfl

@[translation_simp] theorem Order.field__rank (r : Order) : getField (encode r) "rank" = .ok (encode r.rank) := rfl

instance : EncodeNotNull Order := ⟨fun r => by cases r <;> simp [Order.encode__mk]⟩

structure Tagged where
  box : Box
  count : Int
  deriving DecidableEq

instance : Encode Tagged := ⟨fun r => .record [("box", encode r.box), ("count", encode r.count)]⟩

@[translation_simp ←] theorem Tagged.encode__mk (box : Box) (count : Int) :
    encode (Tagged.mk box count) = .record [("box", encode box), ("count", encode count)] := rfl

@[translation_simp] theorem Tagged.field__box (r : Tagged) : getField (encode r) "box" = .ok (encode r.box) := rfl

@[translation_simp] theorem Tagged.field__count (r : Tagged) : getField (encode r) "count" = .ok (encode r.count) := rfl

inductive Fault where
  | missing
  | low (gap : Int)
  deriving DecidableEq

instance : Encode Fault := ⟨fun
  | .missing => .record [("kind", .str "missing")]
  | .low gap => .record [("kind", .str "low"), ("gap", encode gap)]⟩

@[translation_simp] theorem Fault.encode__missing :
    encode Fault.missing = .record [("kind", .str "missing")] := rfl

@[translation_simp] theorem Fault.encode__low (gap : Int) :
    encode (Fault.low gap) = .record [("kind", .str "low"), ("gap", encode gap)] := rfl

structure Part where
  amount : Int
  isFull : Bool
  note : Option Int
  deriving DecidableEq

instance : Encode Part := ⟨fun r => .record [("amount", encode r.amount), ("isFull", encode r.isFull), ("note", encode r.note)]⟩

@[translation_simp ←] theorem Part.encode__mk (amount : Int) (isFull : Bool) (note : Option Int) :
    encode (Part.mk amount isFull note) = .record [("amount", encode amount), ("isFull", encode isFull), ("note", encode note)] := rfl

@[translation_simp] theorem Part.field__amount (r : Part) : getField (encode r) "amount" = .ok (encode r.amount) := rfl

@[translation_simp] theorem Part.field__isFull (r : Part) : getField (encode r) "isFull" = .ok (encode r.isFull) := rfl

@[translation_simp] theorem Part.field__note (r : Part) : getField (encode r) "note" = .ok (encode r.note) := rfl

inductive Step where
  | paid (part : Part)
  | skipped (isLate : Bool)
  deriving DecidableEq

instance : Encode Step := ⟨fun
  | .paid part => .record [("kind", .str "paid"), ("part", encode part)]
  | .skipped isLate => .record [("kind", .str "skipped"), ("isLate", encode isLate)]⟩

@[translation_simp] theorem Step.encode__paid (part : Part) :
    encode (Step.paid part) = .record [("kind", .str "paid"), ("part", encode part)] := rfl

@[translation_simp] theorem Step.encode__skipped (isLate : Bool) :
    encode (Step.skipped isLate) = .record [("kind", .str "skipped"), ("isLate", encode isLate)] := rfl

structure Budget where
  left : Int
  parts : List Part
  deriving DecidableEq

instance : Encode Budget := ⟨fun r => .record [("left", encode r.left), ("parts", encode r.parts)]⟩

@[translation_simp ←] theorem Budget.encode__mk (left : Int) (parts : List Part) :
    encode (Budget.mk left parts) = .record [("left", encode left), ("parts", encode parts)] := rfl

@[translation_simp] theorem Budget.field__left (r : Budget) : getField (encode r) "left" = .ok (encode r.left) := rfl

@[translation_simp] theorem Budget.field__parts (r : Budget) : getField (encode r) "parts" = .ok (encode r.parts) := rfl

inductive Amount where
  | days (days : Int)
  | hours (hours : Int)
  deriving DecidableEq

instance : Encode Amount := ⟨fun
  | .days days => .record [("unit", .str "days"), ("days", encode days)]
  | .hours hours => .record [("unit", .str "hours"), ("hours", encode hours)]⟩

@[translation_simp] theorem Amount.encode__days (days : Int) :
    encode (Amount.days days) = .record [("unit", .str "days"), ("days", encode days)] := rfl

@[translation_simp] theorem Amount.encode__hours (hours : Int) :
    encode (Amount.hours hours) = .record [("unit", .str "hours"), ("hours", encode hours)] := rfl

inductive Stock where
  | grams (value : Int) (flag : Bool)
  | pieces (value : Int) (flag : Bool)
  deriving DecidableEq

instance : Encode Stock := ⟨fun
  | .grams value flag => .record [("kind", .str "grams"), ("value", encode value), ("flag", encode flag)]
  | .pieces value flag => .record [("kind", .str "pieces"), ("value", encode value), ("flag", encode flag)]⟩

@[translation_simp] theorem Stock.encode__grams (value : Int) (flag : Bool) :
    encode (Stock.grams value flag) = .record [("kind", .str "grams"), ("value", encode value), ("flag", encode flag)] := rfl

@[translation_simp] theorem Stock.encode__pieces (value : Int) (flag : Bool) :
    encode (Stock.pieces value flag) = .record [("kind", .str "pieces"), ("value", encode value), ("flag", encode flag)] := rfl

structure sameLength__loop1 where
  kept__loop1 : List Order
  seen__loop1 : Int
  deriving DecidableEq

instance : Encode sameLength__loop1 := ⟨fun r => .record [("kept__loop1", encode r.kept__loop1), ("seen__loop1", encode r.seen__loop1)]⟩

theorem sameLength__loop1.encode__mk (kept__loop1 : List Order) (seen__loop1 : Int) :
    encode (sameLength__loop1.mk kept__loop1 seen__loop1) = .record [("kept__loop1", encode kept__loop1), ("seen__loop1", encode seen__loop1)] := rfl

@[translation_simp] theorem sameLength__loop1.field__kept__loop1 (r : sameLength__loop1) : getField (encode r) "kept__loop1" = .ok (encode r.kept__loop1) := rfl

@[translation_simp] theorem sameLength__loop1.field__seen__loop1 (r : sameLength__loop1) : getField (encode r) "seen__loop1" = .ok (encode r.seen__loop1) := rfl

structure bestAndCount__loop1 where
  best__loop1 : Option Int
  count__loop1 : Int
  deriving DecidableEq

instance : Encode bestAndCount__loop1 := ⟨fun r => .record [("best__loop1", encode r.best__loop1), ("count__loop1", encode r.count__loop1)]⟩

theorem bestAndCount__loop1.encode__mk (best__loop1 : Option Int) (count__loop1 : Int) :
    encode (bestAndCount__loop1.mk best__loop1 count__loop1) = .record [("best__loop1", encode best__loop1), ("count__loop1", encode count__loop1)] := rfl

@[translation_simp] theorem bestAndCount__loop1.field__best__loop1 (r : bestAndCount__loop1) : getField (encode r) "best__loop1" = .ok (encode r.best__loop1) := rfl

@[translation_simp] theorem bestAndCount__loop1.field__count__loop1 (r : bestAndCount__loop1) : getField (encode r) "count__loop1" = .ok (encode r.count__loop1) := rfl

@[translation_def] def weightOf (box : Box) : Int :=
  match box with
  | .small => 100
  | .large weight => weight

@[translation_def] def orZero (amount : Option Int) : Int :=
  match amount with
  | none => 0
  | some amount => amount

@[translation_def] def nullablePassedWhole (amount : Option Int) (extra : Int) : Int :=
  (orZero amount) + extra

@[translation_def] def nullablePassedAndTested (amount : Option Int) : Int :=
  match amount with
  | none => orZero amount
  | some amount => (orZero (some amount)) + amount

@[translation_def] def checked (amount : Int) : Except Fault Int :=
  if amount < 0 then
    .error (.low (0 - amount))
  else
    .ok amount

@[translation_def] def valueOf (result : Except Fault Int) : Int :=
  match result with
  | .ok value => value
  | .error _ => 0

@[translation_def] def resultPassedWhole (result : Except Fault Int) (extra : Int) : Int :=
  (valueOf result) + extra

@[translation_def] def resultComputed (amount : Int) : Int :=
  let result : Except Fault Int := checked amount
  match result with
  | .ok value =>
    if value > 10 then
      value
    else
      10
  | .error _ => 0 - 1

@[translation_def] def faultOfComputed (amount : Int) : Int :=
  let result : Except Fault Int := checked amount
  match result with
  | .ok value => value
  | .error error =>
    let fault : Fault := error
    match fault with
    | .missing => 0
    | .low gap =>
      if gap > 5 then
        gap
      else
        5

@[translation_def] def boxFor (order : Order) (most : Int) : Box :=
  if order.rank > most then
    .small
  else
    .large most

@[translation_def] def switchOnComputed (order : Order) (most : Int) : Int :=
  let box : Box := boxFor order most
  match box with
  | .small => order.rank
  | .large weight =>
    if weight > 3 then
      weight
    else
      3

@[translation_def] def nestedSwitch (order : Order) (most : Int) : Int :=
  let route : Route := order.route
  match route with
  | .pickup => 0
  | .post miles box =>
    let inner : Box := box
    match inner with
    | .small =>
      if miles = most then
        1
      else
        2
    | .large _ =>
      match inner with
      | .small => 0
      | .large weight =>
        if weight > most then
          weight
        else
          most

@[translation_def] def spareRoute (order : Order) (most : Int) : Int :=
  let spare : Option Route := order.spare
  match spare with
  | none => 0
  | some spare =>
    match spare with
    | .pickup => 1
    | .post miles _ =>
      if miles = most then
        2
      else
        3

@[translation_def] def fieldPassedAndSwitched (order : Order) : Int :=
  let route : Route := order.route
  match route with
  | .pickup => 0
  | .post miles box =>
    if (weightOf box) > miles then
      weightOf box
    else
      miles

@[translation_def] def keepsUnion (box : Box) (count : Int) : Tagged :=
  { box := box, count := count + (weightOf box) }

@[translation_def] def returnsUnion (box : Box) (other : Box) : Box :=
  if (weightOf box) > (weightOf other) then
    box
  else
    other

@[translation_def] def sumOver (orders : List Order) (box : Box) : Int :=
  orders.foldl (fun sum order => sum + (order.rank * (weightOf box))) (0 : Int)

@[translation_def] def anyBoxed (orders : List Order) (box : Box) (most : Int) : Bool :=
  orders.any (fun order => (switchOnComputed order most) > (weightOf box))

@[translation_def] def countWeights (orders : List Order) (box : Box) : Int :=
  match orders with
  | [] => 0
  | _ :: tail => (weightOf box) + (countWeights tail box)

@[translation_def] def firstTwo (orders : List Order) : Int :=
  match orders with
  | [] => 0
  | head :: tail =>
    match tail with
    | [] => head.rank
    | after__head :: _ =>
      if head.rank > after__head.rank then
        head.rank
      else
        after__head.rank

@[translation_def] def routeAt (orders : List Order) (i : Int) : Int :=
  let order : Option Order := elementAt orders i
  match order with
  | none => 0
  | some order =>
    let route : Route := order.route
    match route with
    | .pickup => order.rank
    | .post miles _ =>
      if miles > 0 then
        miles
      else
        0

@[translation_def] def sameLength (orders : List Order) : List Order :=
  let kept : List Order := []
  let seen : Int := 0
  let loop1__state : sameLength__loop1 := orders.foldl (fun loop1__state order => ((let kept : List Order := (if order.rank > loop1__state.seen__loop1 then loop1__state.kept__loop1 ++ [order] else loop1__state.kept__loop1); { kept__loop1 := kept, seen__loop1 := loop1__state.seen__loop1 + 1 }) : sameLength__loop1)) ({ kept__loop1 := kept, seen__loop1 := seen } : sameLength__loop1)
  let kept : List Order := loop1__state.kept__loop1
  let seen : Int := loop1__state.seen__loop1
  kept

@[translation_def] def onlyRanks (orders : List Order) : List Int :=
  let ranks : List Int := []
  let ranks : List Int := orders.foldl (fun ranks order => ranks ++ [order.rank]) ranks
  ranks

@[translation_def] def countRanks (orders : List Order) : Int :=
  let ranks : List Int := []
  let ranks : List Int := orders.foldl (fun ranks order => ranks ++ [order.rank]) ranks
  (ranks.length : Int) + 1

@[translation_def] def allWeights (orders : List Order) : List Int :=
  let weights : List Int := []
  let weights : List Int := orders.foldl (fun weights order => weights ++ [order.rank, routeAt [order] 0]) weights
  weights

@[translation_def] def scaledSum {T : Type} (items : List T) (amount : T → Int) (scale : Int) : Int :=
  items.foldl (fun sum item => sum + ((amount item) * scale)) (0 : Int)

@[translation_def] def sumWhere {T : Type} (isKept : T → Bool) (items : List T) (amount : T → Int) : Int :=
  items.foldl (fun sum item => (if isKept item then sum + (amount item) else sum)) (0 : Int)

@[translation_def] def scaledRanks__lambda1 (order : Order) : Int :=
  order.rank

@[translation_def] def scaledRanks (orders : List Order) (scale : Int) : Int :=
  scaledSum orders (fun order => order.rank) scale

@[translation_def] def bestAndCount (orders : List Order) : Option Int :=
  let best : Option Int := none
  let count : Int := 0
  let loop1__state : bestAndCount__loop1 := orders.foldl (fun loop1__state order => ((let best : Option Int := (let best : Option Int := loop1__state.best__loop1; (match best with | none => some order.rank | some best => (if order.rank > best then some order.rank else some best))); { best__loop1 := best, count__loop1 := loop1__state.count__loop1 + 1 }) : bestAndCount__loop1)) ({ best__loop1 := best, count__loop1 := count } : bestAndCount__loop1)
  let best : Option Int := loop1__state.best__loop1
  let count : Int := loop1__state.count__loop1
  best

@[translation_def] def paidParts (amounts : List Int) (budget : Int) : List Part :=
  let state : Budget := { left := budget, parts := [] }
  let state : Budget := amounts.foldl (fun state amount => ({ left := state.left - (min amount state.left), parts := state.parts ++ [{ amount := min amount state.left, isFull := amount ≤ state.left, note := none }] } : Budget)) state
  state.parts

@[translation_def] def addSteps (done : List Step) (amount : Int) (isLate : Bool) : List Step :=
  done ++ [.paid { amount := amount, isFull := true, note := some (amount + 1) }, .skipped (!isLate)]

@[translation_def] def countSteps (done : List Step) (isLate : Bool) : Int :=
  ((done ++ ([.skipped isLate] : List Step)).length : Int) + 1

@[translation_def] def addFlags (flags : List Bool) (days : List (Option Int)) (n : Int) : Int :=
  ((flags ++ ([n < 5, false] : List Bool)).length : Int) + ((days ++ ([none, some n] : List (Option Int))).length : Int)

@[translation_def] def scaled (amount : Amount) (factor : Int) : Int :=
  match amount with
  | .days days => days * factor
  | .hours hours => hours * factor

@[translation_def] def inUnits (amount : Amount) : Int :=
  let factor : Int := (match amount with | .days _ => 10000 | .hours _ => 100)
  (scaled amount factor) + 1

@[translation_def] def smallParts (amounts : List Int) : List Part :=
  amounts.map (fun (amount : Int) => (({ amount := 0, isFull := amount < 5, note := (if amount = 0 then none else some 2) } : Part) : Part))

@[translation_def] def roundedDays (days : List Int) : List (Option Int) :=
  days.map (fun day => ((if day < 5 then none else some 2) : Option Int))

@[translation_def] def nextDays (days : List (Option Int)) : List (Option Int) :=
  days.map (fun day => ((match day with | none => none | some day => some (day + 1)) : Option Int))

@[translation_def] def flagsBelow (days : List Int) (most : Int) : List Bool :=
  (days.map (fun (day : Int) => (day < most : Bool))) ++ ([most < 1] : List Bool)

@[translation_def] def flagsInLoop (days : List Int) : List Bool :=
  days.foldl (fun flags day => flags ++ ([day < 1] : List Bool)) []

@[translation_def] def scaledAll (amount : Amount) (factors : List Int) : List Int :=
  let base : Int := (match amount with | .days _ => 10000 | .hours _ => 100)
  factors.map (fun factor => scaled amount (base + factor))

@[translation_def] def stockValue (stock : Stock) (extra : Int) : Int :=
  ((match stock with | .grams value _ => value | .pieces value _ => value) * 2) + extra

@[translation_def] def flaggedStock (stocks : List Stock) (least : Int) : Int :=
  (stocks.filter (fun (stock : Stock) => ((match stock with | .grams _ flag => flag | .pieces _ flag => flag) && (((match stock with | .grams value _ => value | .pieces value _ => value) : Int) > least) : Bool))).foldl (fun (sum : Int) (stock : Stock) => (sum + (match stock with | .grams value _ => value | .pieces value _ => value) : Int)) (0 : Int)

@[translation_def] def stockAfterCheck (stock : Stock) : Int :=
  match stock with
  | .grams _ _ => stockValue stock 1
  | .pieces value _ =>
    let value : Int := value
    if value > 5 then
      value
    else
      5

@[translation_def] def emptyThenEmpty (orders : List Order) : Int :=
  let ranks : List Int := []
  let ranks : List Int := orders.foldl (fun ranks order => ranks ++ [order.rank]) ranks
  let kept : List Order := []
  let kept : List Order := orders.foldl (fun kept order => kept ++ [order]) kept
  (ranks.length : Int) + (kept.length : Int)

def weightOf__ast : FunDecl where
  name := "weightOf"
  params := ["box"]
  body := .ite (.bin .eq (.field (.var "box") "kind") (.str "small")) (.int 100) (.field (.var "box") "weight")

def orZero__ast : FunDecl where
  name := "orZero"
  params := ["amount"]
  body := .ite (.bin .eq (.var "amount") (.null)) (.int 0) (.var "amount")

def nullablePassedWhole__ast : FunDecl where
  name := "nullablePassedWhole"
  params := ["amount", "extra"]
  body := .bin .add (.call "orZero" [.var "amount"]) (.var "extra")

def nullablePassedAndTested__ast : FunDecl where
  name := "nullablePassedAndTested"
  params := ["amount"]
  body := .ite (.bin .eq (.var "amount") (.null)) (.call "orZero" [.var "amount"]) (.bin .add (.call "orZero" [.var "amount"]) (.var "amount"))

def checked__ast : FunDecl where
  name := "checked"
  params := ["amount"]
  body := .ite (.bin .lt (.var "amount") (.int 0)) (.record [("ok", .bool false), ("error", .record [("kind", .str "low"), ("gap", .bin .sub (.int 0) (.var "amount"))])]) (.record [("ok", .bool true), ("value", .var "amount")])

def valueOf__ast : FunDecl where
  name := "valueOf"
  params := ["result"]
  body := .ite (.field (.var "result") "ok") (.field (.var "result") "value") (.int 0)

def resultPassedWhole__ast : FunDecl where
  name := "resultPassedWhole"
  params := ["result", "extra"]
  body := .bin .add (.call "valueOf" [.var "result"]) (.var "extra")

def resultComputed__ast : FunDecl where
  name := "resultComputed"
  params := ["amount"]
  body := .let_ "result" (.call "checked" [.var "amount"]) (.ite (.field (.var "result") "ok") (.ite (.bin .gt (.field (.var "result") "value") (.int 10)) (.field (.var "result") "value") (.int 10)) (.bin .sub (.int 0) (.int 1)))

def faultOfComputed__ast : FunDecl where
  name := "faultOfComputed"
  params := ["amount"]
  body := .let_ "result" (.call "checked" [.var "amount"]) (.ite (.field (.var "result") "ok") (.field (.var "result") "value") (.let_ "fault" (.field (.var "result") "error") (.ite (.bin .eq (.field (.var "fault") "kind") (.str "missing")) (.int 0) (.ite (.bin .gt (.field (.var "fault") "gap") (.int 5)) (.field (.var "fault") "gap") (.int 5)))))

def boxFor__ast : FunDecl where
  name := "boxFor"
  params := ["order", "most"]
  body := .ite (.bin .gt (.field (.var "order") "rank") (.var "most")) (.record [("kind", .str "small")]) (.record [("kind", .str "large"), ("weight", .var "most")])

def switchOnComputed__ast : FunDecl where
  name := "switchOnComputed"
  params := ["order", "most"]
  body := .let_ "box" (.call "boxFor" [.var "order", .var "most"]) (.ite (.bin .eq (.field (.var "box") "kind") (.str "small")) (.field (.var "order") "rank") (.ite (.bin .gt (.field (.var "box") "weight") (.int 3)) (.field (.var "box") "weight") (.int 3)))

def nestedSwitch__ast : FunDecl where
  name := "nestedSwitch"
  params := ["order", "most"]
  body := .let_ "route" (.field (.var "order") "route") (.ite (.bin .eq (.field (.var "route") "kind") (.str "pickup")) (.int 0) (.let_ "inner" (.field (.var "route") "box") (.ite (.bin .eq (.field (.var "inner") "kind") (.str "small")) (.ite (.bin .eq (.field (.var "route") "miles") (.var "most")) (.int 1) (.int 2)) (.ite (.bin .eq (.field (.var "inner") "kind") (.str "large")) (.ite (.bin .gt (.field (.var "inner") "weight") (.var "most")) (.field (.var "inner") "weight") (.var "most")) (.int 0)))))

def spareRoute__ast : FunDecl where
  name := "spareRoute"
  params := ["order", "most"]
  body := .let_ "spare" (.field (.var "order") "spare") (.ite (.bin .eq (.var "spare") (.null)) (.int 0) (.ite (.bin .eq (.field (.var "spare") "kind") (.str "pickup")) (.int 1) (.ite (.bin .eq (.field (.var "spare") "miles") (.var "most")) (.int 2) (.int 3))))

def fieldPassedAndSwitched__ast : FunDecl where
  name := "fieldPassedAndSwitched"
  params := ["order"]
  body := .let_ "route" (.field (.var "order") "route") (.ite (.bin .eq (.field (.var "route") "kind") (.str "pickup")) (.int 0) (.ite (.bin .gt (.call "weightOf" [.field (.var "route") "box"]) (.field (.var "route") "miles")) (.call "weightOf" [.field (.var "route") "box"]) (.field (.var "route") "miles")))

def keepsUnion__ast : FunDecl where
  name := "keepsUnion"
  params := ["box", "count"]
  body := .record [("box", .var "box"), ("count", .bin .add (.var "count") (.call "weightOf" [.var "box"]))]

def returnsUnion__ast : FunDecl where
  name := "returnsUnion"
  params := ["box", "other"]
  body := .ite (.bin .gt (.call "weightOf" [.var "box"]) (.call "weightOf" [.var "other"])) (.var "box") (.var "other")

def sumOver__ast : FunDecl where
  name := "sumOver"
  params := ["orders", "box"]
  body := .foldl (.var "orders") (.int 0) "sum" "order" (.bin .add (.var "sum") (.bin .mul (.field (.var "order") "rank") (.call "weightOf" [.var "box"])))

def anyBoxed__ast : FunDecl where
  name := "anyBoxed"
  params := ["orders", "box", "most"]
  body := .any (.var "orders") "order" (.bin .gt (.call "switchOnComputed" [.var "order", .var "most"]) (.call "weightOf" [.var "box"]))

def countWeights__ast : FunDecl where
  name := "countWeights"
  params := ["orders", "box"]
  body := .let_ "next" (.uncons (.var "orders")) (.ite (.bin .eq (.var "next") (.null)) (.int 0) (.bin .add (.call "weightOf" [.var "box"]) (.call "countWeights" [.field (.var "next") "tail", .var "box"])))

def firstTwo__ast : FunDecl where
  name := "firstTwo"
  params := ["orders"]
  body := .let_ "next" (.uncons (.var "orders")) (.ite (.bin .eq (.var "next") (.null)) (.int 0) (.let_ "after" (.uncons (.field (.var "next") "tail")) (.ite (.bin .eq (.var "after") (.null)) (.field (.field (.var "next") "head") "rank") (.ite (.bin .gt (.field (.field (.var "next") "head") "rank") (.field (.field (.var "after") "head") "rank")) (.field (.field (.var "next") "head") "rank") (.field (.field (.var "after") "head") "rank")))))

def routeAt__ast : FunDecl where
  name := "routeAt"
  params := ["orders", "i"]
  body := .let_ "order" (.elementAt (.var "orders") (.var "i")) (.ite (.bin .eq (.var "order") (.null)) (.int 0) (.let_ "route" (.field (.var "order") "route") (.ite (.bin .eq (.field (.var "route") "kind") (.str "post")) (.ite (.bin .gt (.field (.var "route") "miles") (.int 0)) (.field (.var "route") "miles") (.int 0)) (.field (.var "order") "rank"))))

def sameLength__ast : FunDecl where
  name := "sameLength"
  params := ["orders"]
  body := .let_ "kept" (.array []) (.let_ "seen" (.int 0) (.let_ "loop1__state" (.foldl (.var "orders") (.record [("kept__loop1", .var "kept"), ("seen__loop1", .var "seen")]) "loop1__state" "order" (.let_ "kept" (.ite (.bin .gt (.field (.var "order") "rank") (.field (.var "loop1__state") "seen__loop1")) (.concat (.field (.var "loop1__state") "kept__loop1") (.array [.var "order"])) (.field (.var "loop1__state") "kept__loop1")) (.record [("kept__loop1", .var "kept"), ("seen__loop1", .bin .add (.field (.var "loop1__state") "seen__loop1") (.int 1))]))) (.let_ "kept" (.field (.var "loop1__state") "kept__loop1") (.let_ "seen" (.field (.var "loop1__state") "seen__loop1") (.var "kept")))))

def onlyRanks__ast : FunDecl where
  name := "onlyRanks"
  params := ["orders"]
  body := .let_ "ranks" (.array []) (.let_ "ranks" (.foldl (.var "orders") (.var "ranks") "ranks" "order" (.concat (.var "ranks") (.array [.field (.var "order") "rank"]))) (.var "ranks"))

def countRanks__ast : FunDecl where
  name := "countRanks"
  params := ["orders"]
  body := .let_ "ranks" (.array []) (.let_ "ranks" (.foldl (.var "orders") (.var "ranks") "ranks" "order" (.concat (.var "ranks") (.array [.field (.var "order") "rank"]))) (.bin .add (.length (.var "ranks")) (.int 1)))

def allWeights__ast : FunDecl where
  name := "allWeights"
  params := ["orders"]
  body := .let_ "weights" (.array []) (.let_ "weights" (.foldl (.var "orders") (.var "weights") "weights" "order" (.concat (.var "weights") (.concat (.array [.field (.var "order") "rank"]) (.array [.call "routeAt" [.array [.var "order"], .int 0]])))) (.var "weights"))

def scaledSum__ast : FunDecl where
  name := "scaledSum"
  params := ["items", "amount", "scale"]
  body := .foldl (.var "items") (.int 0) "sum" "item" (.bin .add (.var "sum") (.bin .mul (.apply (.var "amount") [.var "item"]) (.var "scale")))

def sumWhere__ast : FunDecl where
  name := "sumWhere"
  params := ["isKept", "items", "amount"]
  body := .foldl (.var "items") (.int 0) "sum" "item" (.ite (.apply (.var "isKept") [.var "item"]) (.bin .add (.var "sum") (.apply (.var "amount") [.var "item"])) (.var "sum"))

def scaledRanks__lambda1__ast : FunDecl where
  name := "scaledRanks__lambda1"
  params := ["order"]
  body := .field (.var "order") "rank"

def scaledRanks__ast : FunDecl where
  name := "scaledRanks"
  params := ["orders", "scale"]
  body := .call "scaledSum" [.var "orders", .closure "scaledRanks__lambda1" [], .var "scale"]

def bestAndCount__ast : FunDecl where
  name := "bestAndCount"
  params := ["orders"]
  body := .let_ "best" (.null) (.let_ "count" (.int 0) (.let_ "loop1__state" (.foldl (.var "orders") (.record [("best__loop1", .var "best"), ("count__loop1", .var "count")]) "loop1__state" "order" (.let_ "best" (.let_ "best" (.field (.var "loop1__state") "best__loop1") (.ite (.bin .eq (.var "best") (.null)) (.field (.var "order") "rank") (.ite (.bin .gt (.field (.var "order") "rank") (.var "best")) (.field (.var "order") "rank") (.var "best")))) (.record [("best__loop1", .var "best"), ("count__loop1", .bin .add (.field (.var "loop1__state") "count__loop1") (.int 1))]))) (.let_ "best" (.field (.var "loop1__state") "best__loop1") (.let_ "count" (.field (.var "loop1__state") "count__loop1") (.var "best")))))

def paidParts__ast : FunDecl where
  name := "paidParts"
  params := ["amounts", "budget"]
  body := .let_ "state" (.record [("left", .var "budget"), ("parts", .array [])]) (.let_ "state" (.foldl (.var "amounts") (.var "state") "state" "amount" (.record [("left", .bin .sub (.field (.var "state") "left") (.bin .min (.var "amount") (.field (.var "state") "left"))), ("parts", .concat (.field (.var "state") "parts") (.array [.record [("amount", .bin .min (.var "amount") (.field (.var "state") "left")), ("isFull", .bin .le (.var "amount") (.field (.var "state") "left")), ("note", .null)]]))])) (.field (.var "state") "parts"))

def addSteps__ast : FunDecl where
  name := "addSteps"
  params := ["done", "amount", "isLate"]
  body := .concat (.var "done") (.concat (.array [.record [("kind", .str "paid"), ("part", .record [("amount", .var "amount"), ("isFull", .bool true), ("note", .bin .add (.var "amount") (.int 1))])]]) (.array [.record [("kind", .str "skipped"), ("isLate", .not (.var "isLate"))]]))

def countSteps__ast : FunDecl where
  name := "countSteps"
  params := ["done", "isLate"]
  body := .bin .add (.length (.concat (.var "done") (.array [.record [("kind", .str "skipped"), ("isLate", .var "isLate")]]))) (.int 1)

def addFlags__ast : FunDecl where
  name := "addFlags"
  params := ["flags", "days", "n"]
  body := .bin .add (.length (.concat (.var "flags") (.concat (.array [.bin .lt (.var "n") (.int 5)]) (.array [.bool false])))) (.length (.concat (.var "days") (.concat (.array [.null]) (.array [.var "n"]))))

def scaled__ast : FunDecl where
  name := "scaled"
  params := ["amount", "factor"]
  body := .ite (.bin .eq (.field (.var "amount") "unit") (.str "days")) (.bin .mul (.field (.var "amount") "days") (.var "factor")) (.bin .mul (.field (.var "amount") "hours") (.var "factor"))

def inUnits__ast : FunDecl where
  name := "inUnits"
  params := ["amount"]
  body := .let_ "factor" (.ite (.bin .eq (.field (.var "amount") "unit") (.str "days")) (.int 10000) (.int 100)) (.bin .add (.call "scaled" [.var "amount", .var "factor"]) (.int 1))

def smallParts__ast : FunDecl where
  name := "smallParts"
  params := ["amounts"]
  body := .map (.var "amounts") "amount" (.record [("amount", .int 0), ("isFull", .bin .lt (.var "amount") (.int 5)), ("note", .ite (.bin .eq (.var "amount") (.int 0)) (.null) (.int 2))])

def roundedDays__ast : FunDecl where
  name := "roundedDays"
  params := ["days"]
  body := .map (.var "days") "day" (.ite (.bin .lt (.var "day") (.int 5)) (.null) (.int 2))

def nextDays__ast : FunDecl where
  name := "nextDays"
  params := ["days"]
  body := .map (.var "days") "day" (.ite (.bin .eq (.var "day") (.null)) (.null) (.bin .add (.var "day") (.int 1)))

def flagsBelow__ast : FunDecl where
  name := "flagsBelow"
  params := ["days", "most"]
  body := .concat (.map (.var "days") "day" (.bin .lt (.var "day") (.var "most"))) (.array [.bin .lt (.var "most") (.int 1)])

def flagsInLoop__ast : FunDecl where
  name := "flagsInLoop"
  params := ["days"]
  body := .foldl (.var "days") (.array []) "flags" "day" (.concat (.var "flags") (.array [.bin .lt (.var "day") (.int 1)]))

def scaledAll__ast : FunDecl where
  name := "scaledAll"
  params := ["amount", "factors"]
  body := .let_ "base" (.ite (.bin .eq (.field (.var "amount") "unit") (.str "days")) (.int 10000) (.int 100)) (.map (.var "factors") "factor" (.call "scaled" [.var "amount", .bin .add (.var "base") (.var "factor")]))

def stockValue__ast : FunDecl where
  name := "stockValue"
  params := ["stock", "extra"]
  body := .bin .add (.bin .mul (.field (.var "stock") "value") (.int 2)) (.var "extra")

def flaggedStock__ast : FunDecl where
  name := "flaggedStock"
  params := ["stocks", "least"]
  body := .foldl (.filter (.var "stocks") "stock" (.and (.field (.var "stock") "flag") (.bin .gt (.field (.var "stock") "value") (.var "least")))) (.int 0) "sum" "stock" (.bin .add (.var "sum") (.field (.var "stock") "value"))

def stockAfterCheck__ast : FunDecl where
  name := "stockAfterCheck"
  params := ["stock"]
  body := .ite (.bin .eq (.field (.var "stock") "kind") (.str "grams")) (.call "stockValue" [.var "stock", .int 1]) (.let_ "value" (.field (.var "stock") "value") (.ite (.bin .gt (.var "value") (.int 5)) (.var "value") (.int 5)))

def emptyThenEmpty__ast : FunDecl where
  name := "emptyThenEmpty"
  params := ["orders"]
  body := .let_ "ranks" (.array []) (.let_ "ranks" (.foldl (.var "orders") (.var "ranks") "ranks" "order" (.concat (.var "ranks") (.array [.field (.var "order") "rank"]))) (.let_ "kept" (.array []) (.let_ "kept" (.foldl (.var "orders") (.var "kept") "kept" "order" (.concat (.var "kept") (.array [.var "order"]))) (.bin .add (.length (.var "ranks")) (.length (.var "kept"))))))

/-- Every function of this module. -/
def table : Table := [weightOf__ast, orZero__ast, nullablePassedWhole__ast, nullablePassedAndTested__ast, checked__ast, valueOf__ast, resultPassedWhole__ast, resultComputed__ast, faultOfComputed__ast, boxFor__ast, switchOnComputed__ast, nestedSwitch__ast, spareRoute__ast, fieldPassedAndSwitched__ast, keepsUnion__ast, returnsUnion__ast, sumOver__ast, anyBoxed__ast, countWeights__ast, firstTwo__ast, routeAt__ast, sameLength__ast, onlyRanks__ast, countRanks__ast, allWeights__ast, scaledSum__ast, sumWhere__ast, scaledRanks__lambda1__ast, scaledRanks__ast, bestAndCount__ast, paidParts__ast, addSteps__ast, countSteps__ast, addFlags__ast, scaled__ast, inUnits__ast, smallParts__ast, roundedDays__ast, nextDays__ast, flagsBelow__ast, flagsInLoop__ast, scaledAll__ast, stockValue__ast, flaggedStock__ast, stockAfterCheck__ast, emptyThenEmpty__ast]

end Acceptance.PatternVariants
