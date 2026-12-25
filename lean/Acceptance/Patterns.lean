-- Generated from Acceptance/Patterns.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.Patterns

open Semantics

inductive Stage where
  | queued
  | done
  deriving DecidableEq

instance : Encode Stage := ⟨fun
  | .queued => .record [("kind", .str "queued")]
  | .done => .record [("kind", .str "done")]⟩

@[translation_simp] theorem Stage.encode__queued :
    encode Stage.queued = .record [("kind", .str "queued")] := rfl

@[translation_simp] theorem Stage.encode__done :
    encode Stage.done = .record [("kind", .str "done")] := rfl

inductive Box where
  | small
  | large
  deriving DecidableEq

instance : Encode Box := ⟨fun
  | .small => .record [("kind", .str "small")]
  | .large => .record [("kind", .str "large")]⟩

@[translation_simp] theorem Box.encode__small :
    encode Box.small = .record [("kind", .str "small")] := rfl

@[translation_simp] theorem Box.encode__large :
    encode Box.large = .record [("kind", .str "large")] := rfl

instance : EncodeNotNull Box := ⟨fun r => by cases r <;> simp [Box.encode__small, Box.encode__large]⟩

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

inductive Due where
  | unplanned
  | planned (day : Int)
  deriving DecidableEq

instance : Encode Due := ⟨fun
  | .unplanned => .record [("kind", .str "unplanned")]
  | .planned day => .record [("kind", .str "planned"), ("day", encode day)]⟩

@[translation_simp] theorem Due.encode__unplanned :
    encode Due.unplanned = .record [("kind", .str "unplanned")] := rfl

@[translation_simp] theorem Due.encode__planned (day : Int) :
    encode (Due.planned day) = .record [("kind", .str "planned"), ("day", encode day)] := rfl

structure Order where
  stage : Stage
  route : Route
  due : Due
  rank : Int
  deriving DecidableEq

instance : Encode Order := ⟨fun r => .record [("stage", encode r.stage), ("route", encode r.route), ("due", encode r.due), ("rank", encode r.rank)]⟩

@[translation_simp ←] theorem Order.encode__mk (stage : Stage) (route : Route) (due : Due) (rank : Int) :
    encode (Order.mk stage route due rank) = .record [("stage", encode stage), ("route", encode route), ("due", encode due), ("rank", encode rank)] := rfl

@[translation_simp] theorem Order.field__stage (r : Order) : getField (encode r) "stage" = .ok (encode r.stage) := rfl

@[translation_simp] theorem Order.field__route (r : Order) : getField (encode r) "route" = .ok (encode r.route) := rfl

@[translation_simp] theorem Order.field__due (r : Order) : getField (encode r) "due" = .ok (encode r.due) := rfl

@[translation_simp] theorem Order.field__rank (r : Order) : getField (encode r) "rank" = .ok (encode r.rank) := rfl

instance : EncodeNotNull Order := ⟨fun r => by cases r <;> simp [Order.encode__mk]⟩

structure twoLoops__loop1 where
  ranks__loop1 : List Int
  best__loop1 : Option Int
  deriving DecidableEq

instance : Encode twoLoops__loop1 := ⟨fun r => .record [("ranks__loop1", encode r.ranks__loop1), ("best__loop1", encode r.best__loop1)]⟩

theorem twoLoops__loop1.encode__mk (ranks__loop1 : List Int) (best__loop1 : Option Int) :
    encode (twoLoops__loop1.mk ranks__loop1 best__loop1) = .record [("ranks__loop1", encode ranks__loop1), ("best__loop1", encode best__loop1)] := rfl

@[translation_simp] theorem twoLoops__loop1.field__ranks__loop1 (r : twoLoops__loop1) : getField (encode r) "ranks__loop1" = .ok (encode r.ranks__loop1) := rfl

@[translation_simp] theorem twoLoops__loop1.field__best__loop1 (r : twoLoops__loop1) : getField (encode r) "best__loop1" = .ok (encode r.best__loop1) := rfl

@[translation_def] def isDone (stage : Stage) : Bool :=
  match stage with
  | .queued => false
  | .done => true

@[translation_def] def weigh (box : Box) : Int :=
  match box with
  | .small => 2
  | .large => 1

@[translation_def] def dayOf (due : Due) : Int :=
  match due with
  | .unplanned => 0
  | .planned day => day

@[translation_def] def unionPassedWhole (box : Box) (factor : Int) : Int :=
  (weigh box) * factor

@[translation_def] def unionPassedTwice (box : Box) (factor : Int) : Int :=
  if (weigh box) > factor then
    weigh box
  else
    factor

@[translation_def] def unionWithFieldPassed (due : Due) (box : Box) : Int :=
  (dayOf due) + (weigh box)

@[translation_def] def unionPassedAndSwitched (due : Due) : Int :=
  match due with
  | .unplanned => dayOf due
  | .planned day => (dayOf due) + day

@[translation_def] def passedToPassed (box : Box) : Int :=
  unionPassedWhole box 3

@[translation_def] def boolThenSwitch (order : Order) : Option Int :=
  if isDone order.stage then
    none
  else
    let route : Route := order.route
    match route with
    | .pickup => some 0
    | .post miles _ => some miles

@[translation_def] def boolThenCompare (order : Order) (most : Int) : Option Box :=
  if isDone order.stage then
    none
  else
    let route : Route := order.route
    match route with
    | .pickup => none
    | .post miles box =>
      if miles > most then
        some .small
      else
        some box

@[translation_def] def choiceOnPayload (order : Order) (most : Int) : Int :=
  let route : Route := order.route
  match route with
  | .pickup => 0
  | .post miles _ =>
    if miles = most then
      1
    else
      2

@[translation_def] def tagThenTag (order : Order) : Option Int :=
  let stage : Stage := order.stage
  match stage with
  | .queued =>
    let due : Due := order.due
    match due with
    | .unplanned => some order.rank
    | .planned day => some day
  | .done => none

@[translation_def] def tagThenSwitch (order : Order) (most : Int) : Option Int :=
  let stage : Stage := order.stage
  match stage with
  | .queued =>
    let route : Route := order.route
    match route with
    | .pickup => some order.rank
    | .post miles _ =>
      if miles > most then
        some most
      else
        some miles
  | .done => none

@[translation_def] def payloadInTag (order : Order) (now : Int) : Option Int :=
  let due : Due := order.due
  match due with
  | .unplanned => some order.rank
  | .planned day =>
    if day > now then
      some day
    else
      none

@[translation_def] def findOrder (order : Order) (least : Int) : Option Order :=
  if order.rank > least then
    some order
  else
    none

@[translation_def] def noOrder (order : Order) (least : Int) : Bool :=
  let found : Option Order := findOrder order least
  found = none

@[translation_def] def hasOrder (order : Order) (least : Int) : Bool :=
  (findOrder order least) ≠ none

@[translation_def] def noOrderAnd (order : Order) (least : Int) (other : Bool) : Bool :=
  let found : Option Order := findOrder order least
  (found = none) && other

@[translation_def] def addRank (ranks : List Int) (order : Order) : List Int :=
  if order.rank > 0 then
    ranks ++ [order.rank]
  else
    ranks

@[translation_def] def loopFromEmpty (orders : List Order) : List Int :=
  let ranks : List Int := []
  let ranks : List Int := orders.foldl (fun ranks order => addRank ranks order) ranks
  ranks

@[translation_def] def higher (best : Option Int) (order : Order) : Option Int :=
  match best with
  | none => some order.rank
  | some best =>
    if order.rank > best then
      some order.rank
    else
      some best

@[translation_def] def loopFromNull (orders : List Order) : Option Int :=
  let best : Option Int := none
  let best : Option Int := orders.foldl (fun best order => higher best order) best
  best

@[translation_def] def addOrder (kept : List Order) (order : Order) : List Order :=
  if order.rank > 0 then
    kept ++ [order]
  else
    kept

@[translation_def] def loopThenLength (orders : List Order) : List Order :=
  let kept : List Order := []
  let kept : List Order := orders.foldl (fun kept order => addOrder kept order) kept
  kept.filter (fun order => order.rank > 1)

@[translation_def] def reduceFromEmpty (orders : List Order) : List Int :=
  orders.foldl (fun ranks order => addRank ranks order) []

@[translation_def] def twoLoops (orders : List Order) : Option Int :=
  let ranks : List Int := []
  let best : Option Int := none
  let loop1__state : twoLoops__loop1 := orders.foldl (fun loop1__state order => ((let ranks : List Int := addRank loop1__state.ranks__loop1 order; { ranks__loop1 := ranks, best__loop1 := higher loop1__state.best__loop1 order }) : twoLoops__loop1)) ({ ranks__loop1 := ranks, best__loop1 := best } : twoLoops__loop1)
  let ranks : List Int := loop1__state.ranks__loop1
  let best : Option Int := loop1__state.best__loop1
  best

@[translation_def] def countFrom (first : Order) (others : List Order) : Int :=
  others.foldl (fun sum order => sum + order.rank) first.rank

@[translation_def] def headAndTail (orders : List Order) : Int :=
  match orders with
  | [] => 0
  | head :: tail => countFrom head tail

@[translation_def] def headAndTailPlus (orders : List Order) (extra : Int) : Int :=
  match orders with
  | [] => extra
  | head :: tail => (countFrom head tail) + extra

def isDone__ast : FunDecl where
  name := "isDone"
  params := ["stage"]
  body := .ite (.bin .eq (.field (.var "stage") "kind") (.str "done")) (.bool true) (.bool false)

def weigh__ast : FunDecl where
  name := "weigh"
  params := ["box"]
  body := .ite (.bin .eq (.field (.var "box") "kind") (.str "small")) (.int 2) (.int 1)

def dayOf__ast : FunDecl where
  name := "dayOf"
  params := ["due"]
  body := .ite (.bin .eq (.field (.var "due") "kind") (.str "unplanned")) (.int 0) (.field (.var "due") "day")

def unionPassedWhole__ast : FunDecl where
  name := "unionPassedWhole"
  params := ["box", "factor"]
  body := .bin .mul (.call "weigh" [.var "box"]) (.var "factor")

def unionPassedTwice__ast : FunDecl where
  name := "unionPassedTwice"
  params := ["box", "factor"]
  body := .ite (.bin .gt (.call "weigh" [.var "box"]) (.var "factor")) (.call "weigh" [.var "box"]) (.var "factor")

def unionWithFieldPassed__ast : FunDecl where
  name := "unionWithFieldPassed"
  params := ["due", "box"]
  body := .bin .add (.call "dayOf" [.var "due"]) (.call "weigh" [.var "box"])

def unionPassedAndSwitched__ast : FunDecl where
  name := "unionPassedAndSwitched"
  params := ["due"]
  body := .ite (.bin .eq (.field (.var "due") "kind") (.str "unplanned")) (.call "dayOf" [.var "due"]) (.bin .add (.call "dayOf" [.var "due"]) (.field (.var "due") "day"))

def passedToPassed__ast : FunDecl where
  name := "passedToPassed"
  params := ["box"]
  body := .call "unionPassedWhole" [.var "box", .int 3]

def boolThenSwitch__ast : FunDecl where
  name := "boolThenSwitch"
  params := ["order"]
  body := .ite (.call "isDone" [.field (.var "order") "stage"]) (.null) (.let_ "route" (.field (.var "order") "route") (.ite (.bin .eq (.field (.var "route") "kind") (.str "pickup")) (.int 0) (.field (.var "route") "miles")))

def boolThenCompare__ast : FunDecl where
  name := "boolThenCompare"
  params := ["order", "most"]
  body := .ite (.call "isDone" [.field (.var "order") "stage"]) (.null) (.let_ "route" (.field (.var "order") "route") (.ite (.bin .eq (.field (.var "route") "kind") (.str "pickup")) (.null) (.ite (.bin .gt (.field (.var "route") "miles") (.var "most")) (.record [("kind", .str "small")]) (.field (.var "route") "box"))))

def choiceOnPayload__ast : FunDecl where
  name := "choiceOnPayload"
  params := ["order", "most"]
  body := .let_ "route" (.field (.var "order") "route") (.ite (.bin .eq (.field (.var "route") "kind") (.str "pickup")) (.int 0) (.ite (.bin .eq (.field (.var "route") "miles") (.var "most")) (.int 1) (.int 2)))

def tagThenTag__ast : FunDecl where
  name := "tagThenTag"
  params := ["order"]
  body := .let_ "stage" (.field (.var "order") "stage") (.ite (.bin .eq (.field (.var "stage") "kind") (.str "done")) (.null) (.let_ "due" (.field (.var "order") "due") (.ite (.bin .eq (.field (.var "due") "kind") (.str "planned")) (.field (.var "due") "day") (.field (.var "order") "rank"))))

def tagThenSwitch__ast : FunDecl where
  name := "tagThenSwitch"
  params := ["order", "most"]
  body := .let_ "stage" (.field (.var "order") "stage") (.ite (.bin .eq (.field (.var "stage") "kind") (.str "done")) (.null) (.let_ "route" (.field (.var "order") "route") (.ite (.bin .eq (.field (.var "route") "kind") (.str "pickup")) (.field (.var "order") "rank") (.ite (.bin .gt (.field (.var "route") "miles") (.var "most")) (.var "most") (.field (.var "route") "miles")))))

def payloadInTag__ast : FunDecl where
  name := "payloadInTag"
  params := ["order", "now"]
  body := .let_ "due" (.field (.var "order") "due") (.ite (.bin .eq (.field (.var "due") "kind") (.str "planned")) (.ite (.bin .gt (.field (.var "due") "day") (.var "now")) (.field (.var "due") "day") (.null)) (.field (.var "order") "rank"))

def findOrder__ast : FunDecl where
  name := "findOrder"
  params := ["order", "least"]
  body := .ite (.bin .gt (.field (.var "order") "rank") (.var "least")) (.var "order") (.null)

def noOrder__ast : FunDecl where
  name := "noOrder"
  params := ["order", "least"]
  body := .let_ "found" (.call "findOrder" [.var "order", .var "least"]) (.bin .eq (.var "found") (.null))

def hasOrder__ast : FunDecl where
  name := "hasOrder"
  params := ["order", "least"]
  body := .bin .ne (.call "findOrder" [.var "order", .var "least"]) (.null)

def noOrderAnd__ast : FunDecl where
  name := "noOrderAnd"
  params := ["order", "least", "other"]
  body := .let_ "found" (.call "findOrder" [.var "order", .var "least"]) (.and (.bin .eq (.var "found") (.null)) (.var "other"))

def addRank__ast : FunDecl where
  name := "addRank"
  params := ["ranks", "order"]
  body := .ite (.bin .gt (.field (.var "order") "rank") (.int 0)) (.concat (.var "ranks") (.array [.field (.var "order") "rank"])) (.var "ranks")

def loopFromEmpty__ast : FunDecl where
  name := "loopFromEmpty"
  params := ["orders"]
  body := .let_ "ranks" (.array []) (.let_ "ranks" (.foldl (.var "orders") (.var "ranks") "ranks" "order" (.call "addRank" [.var "ranks", .var "order"])) (.var "ranks"))

def higher__ast : FunDecl where
  name := "higher"
  params := ["best", "order"]
  body := .ite (.bin .eq (.var "best") (.null)) (.field (.var "order") "rank") (.ite (.bin .gt (.field (.var "order") "rank") (.var "best")) (.field (.var "order") "rank") (.var "best"))

def loopFromNull__ast : FunDecl where
  name := "loopFromNull"
  params := ["orders"]
  body := .let_ "best" (.null) (.let_ "best" (.foldl (.var "orders") (.var "best") "best" "order" (.call "higher" [.var "best", .var "order"])) (.var "best"))

def addOrder__ast : FunDecl where
  name := "addOrder"
  params := ["kept", "order"]
  body := .ite (.bin .gt (.field (.var "order") "rank") (.int 0)) (.concat (.var "kept") (.array [.var "order"])) (.var "kept")

def loopThenLength__ast : FunDecl where
  name := "loopThenLength"
  params := ["orders"]
  body := .let_ "kept" (.array []) (.let_ "kept" (.foldl (.var "orders") (.var "kept") "kept" "order" (.call "addOrder" [.var "kept", .var "order"])) (.filter (.var "kept") "order" (.bin .gt (.field (.var "order") "rank") (.int 1))))

def reduceFromEmpty__ast : FunDecl where
  name := "reduceFromEmpty"
  params := ["orders"]
  body := .foldl (.var "orders") (.array []) "ranks" "order" (.call "addRank" [.var "ranks", .var "order"])

def twoLoops__ast : FunDecl where
  name := "twoLoops"
  params := ["orders"]
  body := .let_ "ranks" (.array []) (.let_ "best" (.null) (.let_ "loop1__state" (.foldl (.var "orders") (.record [("ranks__loop1", .var "ranks"), ("best__loop1", .var "best")]) "loop1__state" "order" (.let_ "ranks" (.call "addRank" [.field (.var "loop1__state") "ranks__loop1", .var "order"]) (.record [("ranks__loop1", .var "ranks"), ("best__loop1", .call "higher" [.field (.var "loop1__state") "best__loop1", .var "order"])]))) (.let_ "ranks" (.field (.var "loop1__state") "ranks__loop1") (.let_ "best" (.field (.var "loop1__state") "best__loop1") (.var "best")))))

def countFrom__ast : FunDecl where
  name := "countFrom"
  params := ["first", "others"]
  body := .foldl (.var "others") (.field (.var "first") "rank") "sum" "order" (.bin .add (.var "sum") (.field (.var "order") "rank"))

def headAndTail__ast : FunDecl where
  name := "headAndTail"
  params := ["orders"]
  body := .let_ "next" (.uncons (.var "orders")) (.ite (.bin .eq (.var "next") (.null)) (.int 0) (.call "countFrom" [.field (.var "next") "head", .field (.var "next") "tail"]))

def headAndTailPlus__ast : FunDecl where
  name := "headAndTailPlus"
  params := ["orders", "extra"]
  body := .let_ "next" (.uncons (.var "orders")) (.ite (.bin .eq (.var "next") (.null)) (.var "extra") (.bin .add (.call "countFrom" [.field (.var "next") "head", .field (.var "next") "tail"]) (.var "extra")))

/-- Every function of this module. -/
def table : Table := [isDone__ast, weigh__ast, dayOf__ast, unionPassedWhole__ast, unionPassedTwice__ast, unionWithFieldPassed__ast, unionPassedAndSwitched__ast, passedToPassed__ast, boolThenSwitch__ast, boolThenCompare__ast, choiceOnPayload__ast, tagThenTag__ast, tagThenSwitch__ast, payloadInTag__ast, findOrder__ast, noOrder__ast, hasOrder__ast, noOrderAnd__ast, addRank__ast, loopFromEmpty__ast, higher__ast, loopFromNull__ast, addOrder__ast, loopThenLength__ast, reduceFromEmpty__ast, twoLoops__ast, countFrom__ast, headAndTail__ast, headAndTailPlus__ast]

end Acceptance.Patterns
