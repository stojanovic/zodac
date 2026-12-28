-- Generated from Acceptance/Everyday.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.Everyday

open Semantics

inductive State where
  | «open»
  | «in-progress»
  | closed
  deriving DecidableEq

instance : Encode State := ⟨fun
  | .«open» => .str "open"
  | .«in-progress» => .str "in-progress"
  | .closed => .str "closed"⟩

def State.text__open : String := "open"

@[translation_simp] theorem State.encode__open : Value.str State.text__open = encode State.«open» := rfl

def State.«text__in-progress» : String := "in-progress"

@[translation_simp] theorem State.«encode__in-progress» : Value.str State.«text__in-progress» = encode State.«in-progress» := rfl

def State.text__closed : String := "closed"

@[translation_simp] theorem State.encode__closed : Value.str State.text__closed = encode State.closed := rfl

instance : EncodeNotNull State := ⟨fun a => by cases a <;> nofun⟩

instance : EqualsEncode State .scalar :=
  .ofValues [.«open», .«in-progress», .closed] fun a => by cases a <;> exact ⟨rfl, rfl⟩

inductive Stock where
  | grams (value : Int)
  | pieces (value : Int) (each : Int)
  deriving DecidableEq

instance : Encode Stock := ⟨fun
  | .grams value => .record [("unit", .str "grams"), ("value", encode value)]
  | .pieces value each => .record [("unit", .str "pieces"), ("value", encode value), ("each", encode each)]⟩

@[translation_simp] theorem Stock.encode__grams (value : Int) :
    encode (Stock.grams value) = .record [("unit", .str "grams"), ("value", encode value)] := rfl

@[translation_simp] theorem Stock.encode__pieces (value : Int) (each : Int) :
    encode (Stock.pieces value each) = .record [("unit", .str "pieces"), ("value", encode value), ("each", encode each)] := rfl

structure Crate where
  id : Int
  stock : Stock
  full : Option Bool
  state : State
  deriving DecidableEq

instance : Encode Crate := ⟨fun r => .record [("id", encode r.id), ("stock", encode r.stock), ("full", encode r.full), ("state", encode r.state)]⟩

@[translation_simp ←] theorem Crate.encode__mk (id : Int) (stock : Stock) (full : Option Bool) (state : State) :
    encode (Crate.mk id stock full state) = .record [("id", encode id), ("stock", encode stock), ("full", encode full), ("state", encode state)] := rfl

@[translation_simp] theorem Crate.field__id (r : Crate) : getField (encode r) "id" = .ok (encode r.id) := rfl

@[translation_simp] theorem Crate.field__stock (r : Crate) : getField (encode r) "stock" = .ok (encode r.stock) := rfl

@[translation_simp] theorem Crate.field__full (r : Crate) : getField (encode r) "full" = .ok (encode r.full) := rfl

@[translation_simp] theorem Crate.field__state (r : Crate) : getField (encode r) "state" = .ok (encode r.state) := rfl

structure Packed where
  room : Int
  used : Int
  crates : List Crate
  deriving DecidableEq

instance : Encode Packed := ⟨fun r => .record [("room", encode r.room), ("used", encode r.used), ("crates", encode r.crates)]⟩

@[translation_simp ←] theorem Packed.encode__mk (room : Int) (used : Int) (crates : List Crate) :
    encode (Packed.mk room used crates) = .record [("room", encode room), ("used", encode used), ("crates", encode crates)] := rfl

@[translation_simp] theorem Packed.field__room (r : Packed) : getField (encode r) "room" = .ok (encode r.room) := rfl

@[translation_simp] theorem Packed.field__used (r : Packed) : getField (encode r) "used" = .ok (encode r.used) := rfl

@[translation_simp] theorem Packed.field__crates (r : Packed) : getField (encode r) "crates" = .ok (encode r.crates) := rfl

structure counted__loop1 where
  started__loop1 : Int
  ids__loop1 : Int
  deriving DecidableEq

instance : Encode counted__loop1 := ⟨fun r => .record [("started__loop1", encode r.started__loop1), ("ids__loop1", encode r.ids__loop1)]⟩

theorem counted__loop1.encode__mk (started__loop1 : Int) (ids__loop1 : Int) :
    encode (counted__loop1.mk started__loop1 ids__loop1) = .record [("started__loop1", encode started__loop1), ("ids__loop1", encode ids__loop1)] := rfl

@[translation_simp] theorem counted__loop1.field__started__loop1 (r : counted__loop1) : getField (encode r) "started__loop1" = .ok (encode r.started__loop1) := rfl

@[translation_simp] theorem counted__loop1.field__ids__loop1 (r : counted__loop1) : getField (encode r) "ids__loop1" = .ok (encode r.ids__loop1) := rfl

@[translation_def] def withValue (stock : Stock) (value : Int) : Stock :=
  match stock with
  | .grams _ => .grams value
  | .pieces _ each => .pieces value each

@[translation_def] def pack (packed : Packed) (crate : Crate) (order : Stock) : Packed :=
  let room : Int := packed.room
  let amount : Int := (let union__read : Stock := crate.stock; (match union__read with | .grams value => value | .pieces value _ => value))
  if (packed.used + amount) ≤ room then
    { packed with used := packed.used + amount, crates := packed.crates ++ [{ crate with full := some false }] }
  else
    let left : Int := max 0 (room - packed.used)
    let value : Int := (if room = 0 then left else min amount (left + (match order with | .grams value => value | .pieces value _ => value)))
    { room := room, used := packed.used + value, crates := packed.crates ++ [{ crate with stock := withValue crate.stock value, full := some ((room = 0) || (value < amount)) }] }

@[translation_def] def weight (params : Crate) : Int :=
  let stock : Stock := params.stock
  let id : Int := params.id
  let value : Int := (match stock with | .grams value => value | .pieces value _ => value)
  match stock with
  | .grams _ => value
  | .pieces stock__value each =>
    let one : Int := each
    let count : Int := stock__value
    if id = 12 then
      0
    else
      one * count

@[translation_def] def openWeights (crates : List Crate) : List Int :=
  (crates.filter (fun item__fields => (let state : State := item__fields.state; (match state with | .closed => false | _ => true)))).map (fun item__fields => ((let id : Int := item__fields.id; (let full : Option Bool := item__fields.full; (match full with | none => id | some full => id * 10000))) : Int))

@[translation_def] def counted (crates : List Crate) : Int :=
  let started : Int := 0
  let ids : Int := 0
  let loop1__state : counted__loop1 := crates.foldl (fun loop1__state item__fields => ((let id : Int := item__fields.id; (let state : State := item__fields.state; (let loop1__join1 : counted__loop1 := (if state = .«open» then { started__loop1 := loop1__state.started__loop1 + 1, ids__loop1 := loop1__state.ids__loop1 } else { started__loop1 := loop1__state.started__loop1, ids__loop1 := loop1__state.ids__loop1 }); (let started : Int := loop1__join1.started__loop1; (let ids : Int := loop1__join1.ids__loop1; { started__loop1 := started, ids__loop1 := ids + id }))))) : counted__loop1)) ({ started__loop1 := started, ids__loop1 := ids } : counted__loop1)
  let started : Int := loop1__state.started__loop1
  let ids : Int := loop1__state.ids__loop1
  started * ids

@[translation_def] def largest (ns : List Int) : Int :=
  match ns with
  | [] => (-3)
  | head :: tail =>
    let head : Int := head
    let tail : List Int := tail
    tail.foldl (fun most n => max most n) head

@[translation_def] def scaled (n : Int) : Int :=
  if true && (n > 12) then
    n.tdiv 10000
  else
    min n (-3)

@[translation_def] def reopened (crate : Crate) (states : List State) : Crate :=
  if (states.any (fun includes__item => includes__item = .«open»)) || (crate.state = .«open») then
    { crate with state := .«open» }
  else
    crate

def withValue__ast : FunDecl where
  name := "withValue"
  params := ["stock", "value"]
  body := .ite (.bin .eq (.field (.var "stock") "unit") (.str "grams")) (.record [("unit", .str "grams"), ("value", .var "value")]) (.record [("unit", .str "pieces"), ("value", .var "value"), ("each", .field (.var "stock") "each")])

def pack__ast : FunDecl where
  name := "pack"
  params := ["packed", "crate", "order"]
  body := .let_ "room" (.field (.var "packed") "room") (.let_ "amount" (.let_ "union__read" (.field (.var "crate") "stock") (.field (.var "union__read") "value")) (.ite (.bin .le (.bin .add (.field (.var "packed") "used") (.var "amount")) (.var "room")) (.record [("room", .field (.var "packed") "room"), ("used", .bin .add (.field (.var "packed") "used") (.var "amount")), ("crates", .concat (.field (.var "packed") "crates") (.array [.record [("id", .field (.var "crate") "id"), ("stock", .field (.var "crate") "stock"), ("full", .bool false), ("state", .field (.var "crate") "state")]]))]) (.let_ "left" (.bin .max (.int 0) (.bin .sub (.var "room") (.field (.var "packed") "used"))) (.let_ "value" (.ite (.bin .eq (.var "room") (.int 0)) (.var "left") (.bin .min (.var "amount") (.bin .add (.var "left") (.field (.var "order") "value")))) (.record [("room", .var "room"), ("used", .bin .add (.field (.var "packed") "used") (.var "value")), ("crates", .concat (.field (.var "packed") "crates") (.array [.record [("id", .field (.var "crate") "id"), ("stock", .call "withValue" [.field (.var "crate") "stock", .var "value"]), ("full", .or (.bin .eq (.var "room") (.int 0)) (.bin .lt (.var "value") (.var "amount"))), ("state", .field (.var "crate") "state")]]))])))))

def weight__ast : FunDecl where
  name := "weight"
  params := ["params"]
  body := .let_ "stock" (.field (.var "params") "stock") (.let_ "id" (.field (.var "params") "id") (.let_ "value" (.field (.var "stock") "value") (.ite (.bin .eq (.field (.var "stock") "unit") (.str "grams")) (.var "value") (.let_ "one" (.field (.var "stock") "each") (.let_ "count" (.field (.var "stock") "value") (.ite (.bin .eq (.var "id") (.int 12)) (.int 0) (.bin .mul (.var "one") (.var "count"))))))))

def openWeights__ast : FunDecl where
  name := "openWeights"
  params := ["crates"]
  body := .map (.filter (.var "crates") "item__fields" (.let_ "state" (.field (.var "item__fields") "state") (.ite (.bin .eq (.var "state") (.str State.text__closed)) (.bool false) (.bool true)))) "item__fields" (.let_ "id" (.field (.var "item__fields") "id") (.let_ "full" (.field (.var "item__fields") "full") (.ite (.bin .eq (.var "full") (.null)) (.var "id") (.bin .mul (.var "id") (.int 10000)))))

def counted__ast : FunDecl where
  name := "counted"
  params := ["crates"]
  body := .let_ "started" (.int 0) (.let_ "ids" (.int 0) (.let_ "loop1__state" (.foldl (.var "crates") (.record [("started__loop1", .var "started"), ("ids__loop1", .var "ids")]) "loop1__state" "item__fields" (.let_ "id" (.field (.var "item__fields") "id") (.let_ "state" (.field (.var "item__fields") "state") (.let_ "loop1__join1" (.ite (.bin .eq (.var "state") (.str State.text__open)) (.record [("started__loop1", .bin .add (.field (.var "loop1__state") "started__loop1") (.int 1)), ("ids__loop1", .field (.var "loop1__state") "ids__loop1")]) (.record [("started__loop1", .field (.var "loop1__state") "started__loop1"), ("ids__loop1", .field (.var "loop1__state") "ids__loop1")])) (.let_ "started" (.field (.var "loop1__join1") "started__loop1") (.let_ "ids" (.field (.var "loop1__join1") "ids__loop1") (.record [("started__loop1", .var "started"), ("ids__loop1", .bin .add (.var "ids") (.var "id"))]))))))) (.let_ "started" (.field (.var "loop1__state") "started__loop1") (.let_ "ids" (.field (.var "loop1__state") "ids__loop1") (.bin .mul (.var "started") (.var "ids"))))))

def largest__ast : FunDecl where
  name := "largest"
  params := ["ns"]
  body := .let_ "next" (.uncons (.var "ns")) (.ite (.bin .eq (.var "next") (.null)) (.int (-3)) (.let_ "head" (.field (.var "next") "head") (.let_ "tail" (.field (.var "next") "tail") (.foldl (.var "tail") (.var "head") "most" "n" (.bin .max (.var "most") (.var "n"))))))

def scaled__ast : FunDecl where
  name := "scaled"
  params := ["n"]
  body := .ite (.and (.bool true) (.bin .gt (.var "n") (.int 12))) (.bin .div (.var "n") (.int 10000)) (.bin .min (.var "n") (.int (-3)))

def reopened__ast : FunDecl where
  name := "reopened"
  params := ["crate", "states"]
  body := .ite (.or (.any (.var "states") "includes__item" (.bin .eq (.var "includes__item") (.str State.text__open))) (.bin .eq (.field (.var "crate") "state") (.str State.text__open))) (.record [("id", .field (.var "crate") "id"), ("stock", .field (.var "crate") "stock"), ("full", .field (.var "crate") "full"), ("state", .str State.text__open)]) (.var "crate")

/-- Every function of this module. -/
def table : Table := [withValue__ast, pack__ast, weight__ast, openWeights__ast, counted__ast, largest__ast, scaled__ast, reopened__ast]

end Acceptance.Everyday
