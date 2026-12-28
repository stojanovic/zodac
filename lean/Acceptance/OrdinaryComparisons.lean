-- Generated from Acceptance/OrdinaryComparisons.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.OrdinaryComparisons

open Semantics

abbrev RoomId := String

inductive Access where
  | full
  | «day-only»
  | none
  deriving DecidableEq

instance : Encode Access := ⟨fun
  | .full => .str "full"
  | .«day-only» => .str "day-only"
  | .none => .str "none"⟩

def Access.text__full : String := "full"

@[translation_simp] theorem Access.encode__full : Value.str Access.text__full = encode Access.full := rfl

def Access.«text__day-only» : String := "day-only"

@[translation_simp] theorem Access.«encode__day-only» : Value.str Access.«text__day-only» = encode Access.«day-only» := rfl

def Access.text__none : String := "none"

@[translation_simp] theorem Access.encode__none : Value.str Access.text__none = encode Access.none := rfl

instance : EncodeNotNull Access := ⟨fun a => by cases a <;> nofun⟩

instance : EqualsEncode Access .scalar :=
  .ofValues [.full, .«day-only», .none] fun a => by cases a <;> exact ⟨rfl, rfl⟩

inductive Place where
  | house
  | room (room : RoomId) (beds : Int)
  | garden (plots : Int) (beds : Int)
  deriving DecidableEq

instance : Encode Place := ⟨fun
  | .house => .record [("kind", .str "house")]
  | .room room beds => .record [("kind", .str "room"), ("room", encode room), ("beds", encode beds)]
  | .garden plots beds => .record [("kind", .str "garden"), ("plots", encode plots), ("beds", encode beds)]⟩

@[translation_simp] theorem Place.encode__house :
    encode Place.house = .record [("kind", .str "house")] := rfl

@[translation_simp] theorem Place.encode__room (room : RoomId) (beds : Int) :
    encode (Place.room room beds) = .record [("kind", .str "room"), ("room", encode room), ("beds", encode beds)] := rfl

@[translation_simp] theorem Place.encode__garden (plots : Int) (beds : Int) :
    encode (Place.garden plots beds) = .record [("kind", .str "garden"), ("plots", encode plots), ("beds", encode beds)] := rfl

inductive Spot where
  | anywhere
  | room (room : RoomId)
  deriving DecidableEq

instance : Encode Spot := ⟨fun
  | .anywhere => .record [("kind", .str "anywhere")]
  | .room room => .record [("kind", .str "room"), ("room", encode room)]⟩

@[translation_simp] theorem Spot.encode__anywhere :
    encode Spot.anywhere = .record [("kind", .str "anywhere")] := rfl

@[translation_simp] theorem Spot.encode__room (room : RoomId) :
    encode (Spot.room room) = .record [("kind", .str "room"), ("room", encode room)] := rfl

instance : EncodeNotNull Spot := ⟨fun r => by cases r <;> simp [Spot.encode__anywhere, Spot.encode__room]⟩

inductive Price where
  | fixed (amount : Int)
  | nightly (amount : Int)
  deriving DecidableEq

instance : Encode Price := ⟨fun
  | .fixed amount => .record [("kind", .str "fixed"), ("amount", encode amount)]
  | .nightly amount => .record [("kind", .str "nightly"), ("amount", encode amount)]⟩

@[translation_simp] theorem Price.encode__fixed (amount : Int) :
    encode (Price.fixed amount) = .record [("kind", .str "fixed"), ("amount", encode amount)] := rfl

@[translation_simp] theorem Price.encode__nightly (amount : Int) :
    encode (Price.nightly amount) = .record [("kind", .str "nightly"), ("amount", encode amount)] := rfl

structure Stay where
  «from» : Int
  «until» : Option Int
  access : Option Access
  room : Option RoomId
  price : Price
  deriving DecidableEq

instance : Encode Stay := ⟨fun r => .record [("from", encode r.«from»), ("until", encode r.«until»), ("access", encode r.access), ("room", encode r.room), ("price", encode r.price)]⟩

@[translation_simp ←] theorem Stay.encode__mk («from» : Int) («until» : Option Int) (access : Option Access) (room : Option RoomId) (price : Price) :
    encode (Stay.mk «from» «until» access room price) = .record [("from", encode «from»), ("until", encode «until»), ("access", encode access), ("room", encode room), ("price", encode price)] := rfl

@[translation_simp] theorem Stay.field__from (r : Stay) : getField (encode r) "from" = .ok (encode r.«from») := rfl

@[translation_simp] theorem Stay.field__until (r : Stay) : getField (encode r) "until" = .ok (encode r.«until») := rfl

@[translation_simp] theorem Stay.field__access (r : Stay) : getField (encode r) "access" = .ok (encode r.access) := rfl

@[translation_simp] theorem Stay.field__room (r : Stay) : getField (encode r) "room" = .ok (encode r.room) := rfl

@[translation_simp] theorem Stay.field__price (r : Stay) : getField (encode r) "price" = .ok (encode r.price) := rfl

inductive Notice where
  | «open»
  | closed («until» : Int) («at» : Int)
  deriving DecidableEq

instance : Encode Notice := ⟨fun
  | .«open» => .record [("kind", .str "open")]
  | .closed «until» «at» => .record [("kind", .str "closed"), ("until", encode «until»), ("at", encode «at»)]⟩

@[translation_simp] theorem Notice.encode__open :
    encode Notice.«open» = .record [("kind", .str "open")] := rfl

@[translation_simp] theorem Notice.encode__closed («until» : Int) («at» : Int) :
    encode (Notice.closed «until» «at») = .record [("kind", .str "closed"), ("until", encode «until»), ("at", encode «at»)] := rfl

inductive Chain where
  | «end»
  | link (next : Chain) (size1 : Int)
  deriving DecidableEq

def Chain.encode__ : Chain → Value
  | .«end» => .record [("kind", .str "end")]
  | .link next size1 => .record [("kind", .str "link"), ("next", Chain.encode__ next), ("size1", encode size1)]

instance : Encode Chain := ⟨Chain.encode__⟩

@[translation_simp] theorem Chain.encode__end :
    encode Chain.«end» = .record [("kind", .str "end")] := rfl

@[translation_simp] theorem Chain.encode__link (next : Chain) (size1 : Int) :
    encode (Chain.link next size1) = .record [("kind", .str "link"), ("next", encode next), ("size1", encode size1)] := rfl

@[translation_def] def allows (spot : Spot) (room : RoomId) : Bool :=
  match spot with
  | .anywhere => true
  | .room spot__room => spot__room = room

@[translation_def] def allowsEither (spot : Spot) (room : RoomId) : Bool :=
  match spot with
  | .anywhere => true
  | .room spot__room =>
    if spot__room = room then
      true
    else
      false

@[translation_def] def allowsMaybe (spot : Option Spot) (room : RoomId) : Bool :=
  match spot with
  | none => false
  | some spot =>
    match spot with
    | .anywhere => false
    | .room spot__room =>
      if spot__room = room then
        true
      else
        false

@[translation_def] def bedsLeft (place : Place) (taken : Int) : Int :=
  match place with
  | .house => 0
  | .room _ beds =>
    let beds : Int := beds
    beds - taken
  | .garden _ beds =>
    let beds : Int := beds
    beds - taken

@[translation_def] def plotsLeft (place : Place) : Int :=
  match place with
  | .house => 0
  | .room _ _ => 0
  | .garden plots _ => plots

@[translation_def] def isRoomy (place : Place) (room : RoomId) (least : Int) : Bool :=
  match place with
  | .house => true
  | .room place__room _ => place__room = room
  | .garden plots _ => plots > least

@[translation_def] def accessRank (access : Access) : Int :=
  match access with
  | .full => 2
  | _ =>
    match access with
    | .«day-only» => 1
    | _ => 0

@[translation_def] def chainLength (chain : Chain) : Int :=
  match chain with
  | .«end» => 0
  | .link next _ => (chainLength next) + 1

@[translation_def] def scaledBeds (place : Place) (factors : List Int) : List Int :=
  match place with
  | .house => factors
  | .room _ place__beds => factors.map (fun beds => beds * place__beds)
  | .garden _ place__beds => factors.map (fun beds => beds * place__beds)

@[translation_def] def failure (result : Except Int Int) : Int :=
  match result with
  | .ok value => value
  | .error result__error =>
    let error : Int := result__error + 1
    error * result__error

@[translation_def] def isFull (access : Option Access) : Bool :=
  match access with
  | none => false
  | some access =>
    match access with
    | .full => true
    | _ => false

@[translation_def] def rankOrZero (access : Option Access) : Int :=
  match access with
  | none => 0
  | some access =>
    match access with
    | .full => accessRank access
    | _ =>
      if (match access with | .«day-only» => true | _ => false) || (match access with | .none => true | _ => false) then
        1
      else
        0

@[translation_def] def sameRoom (first : Option RoomId) (second : Option RoomId) : Bool :=
  match first with
  | none =>
    match second with
    | none => true
    | some second => false
  | some first =>
    match second with
    | none => false
    | some second => first = second

@[translation_def] def nextNight (night : Option Int) (wanted : Int) : Int :=
  match night with
  | none => wanted
  | some night =>
    if night = wanted then
      night + 1
    else
      wanted

@[translation_def] def isHere (stay : Stay) (room : RoomId) (isOpen : Option Bool) : Int :=
  let nullable__read : Option RoomId := stay.room
  match nullable__read with
  | none => 0
  | some nullable__read =>
    if nullable__read = room then
      match isOpen with
      | none =>
        let nullable__read : Option Access := stay.access
        match nullable__read with
        | none => 1
        | some nullable__read =>
          match nullable__read with
          | .full => 1
          | _ => 1
      | some isOpen =>
        if isOpen = false then
          0
        else
          let nullable__read : Option Access := stay.access
          match nullable__read with
          | none => 1
          | some nullable__read =>
            match nullable__read with
            | .full => 2
            | _ => 1
    else
      0

@[translation_def] def dayPrice (access : Option Access) (nights : Option Int) (amount : Int) : Int :=
  match access with
  | none => 0
  | some access =>
    match access with
    | .full => amount
    | _ =>
      if (match access with | .«day-only» => true | _ => false) && (nights ≠ none) then
        amount.tdiv 2
      else
        0

@[translation_def] def hasFull (accesses : List (Option Access)) : Bool :=
  accesses.any (fun includes__item => (match includes__item with | none => false | some includes__item => (match includes__item with | .full => true | _ => false)))

@[translation_def] def countUnknown (accesses : List (Option Access)) (access : Option Access) : Int :=
  if accesses.any (fun includes__item => includes__item = none) then
    1
  else if accesses.any (fun includes__item => (match includes__item with | none => (match access with | none => true | some access => false) | some includes__item => (match access with | none => false | some access => includes__item = access))) then
    2
  else
    3

@[translation_def] def isMissing (nights : List (Option Int)) (night : Option Int) (last : Int) : Bool :=
  !(nights.any (fun includes__item => (match includes__item with | none => (match night with | none => true | some night => false) | some includes__item => (match night with | none => false | some night => includes__item = night)))) && (let includes__value : Int := last + 1; nights.any (fun includes__item => (match includes__item with | none => false | some includes__item => includes__item = includes__value)))

@[translation_def] def untilOrNull (stay : Stay) : Option Int :=
  stay.«until»

@[translation_def] def total (stay : Stay) (nights : Int) : Int :=
  (let union__read : Price := stay.price; (match union__read with | .fixed amount => amount | .nightly amount => amount)) * nights

@[translation_def] def share (amount : Int) (basisPoints : Int) : Int :=
  ((amount * basisPoints) + 5000).tdiv 10000

@[translation_def] def minutes (seconds : Int) : Int :=
  seconds.tmod 60

@[translation_def] def extended (stay : Stay) (nights : Int) : Stay :=
  { stay with «from» := stay.«from», «until» := some (stay.«from» + nights) }

@[translation_def] def closedFor (notice : Notice) (now : Int) : Int :=
  match notice with
  | .«open» => 0
  | .closed notice__until notice__at => notice__until - notice__at - now

@[translation_def] def closing (start : Int) (days : Int) : Notice :=
  .closed (start + days) start

def allows__ast : FunDecl where
  name := "allows"
  params := ["spot", "room"]
  body := .ite (.bin .eq (.field (.var "spot") "kind") (.str "anywhere")) (.bool true) (.bin .eq (.field (.var "spot") "room") (.var "room"))

def allowsEither__ast : FunDecl where
  name := "allowsEither"
  params := ["spot", "room"]
  body := .ite (.bin .eq (.field (.var "spot") "kind") (.str "anywhere")) (.bool true) (.ite (.bin .eq (.field (.var "spot") "room") (.var "room")) (.bool true) (.bool false))

def allowsMaybe__ast : FunDecl where
  name := "allowsMaybe"
  params := ["spot", "room"]
  body := .ite (.bin .eq (.var "spot") (.null)) (.bool false) (.ite (.bin .eq (.field (.var "spot") "kind") (.str "anywhere")) (.bool false) (.ite (.bin .eq (.field (.var "spot") "room") (.var "room")) (.bool true) (.bool false)))

def bedsLeft__ast : FunDecl where
  name := "bedsLeft"
  params := ["place", "taken"]
  body := .ite (.bin .eq (.field (.var "place") "kind") (.str "house")) (.int 0) (.let_ "beds" (.field (.var "place") "beds") (.bin .sub (.var "beds") (.var "taken")))

def plotsLeft__ast : FunDecl where
  name := "plotsLeft"
  params := ["place"]
  body := .ite (.bin .eq (.field (.var "place") "kind") (.str "house")) (.int 0) (.ite (.bin .eq (.field (.var "place") "kind") (.str "room")) (.int 0) (.field (.var "place") "plots"))

def isRoomy__ast : FunDecl where
  name := "isRoomy"
  params := ["place", "room", "least"]
  body := .ite (.bin .eq (.field (.var "place") "kind") (.str "house")) (.bool true) (.ite (.bin .eq (.field (.var "place") "kind") (.str "room")) (.bin .eq (.field (.var "place") "room") (.var "room")) (.bin .gt (.field (.var "place") "plots") (.var "least")))

def accessRank__ast : FunDecl where
  name := "accessRank"
  params := ["access"]
  body := .ite (.bin .eq (.var "access") (.str Access.text__full)) (.int 2) (.ite (.bin .eq (.var "access") (.str Access.«text__day-only»)) (.int 1) (.int 0))

def chainLength__ast : FunDecl where
  name := "chainLength"
  params := ["chain"]
  body := .ite (.bin .eq (.field (.var "chain") "kind") (.str "end")) (.int 0) (.bin .add (.call "chainLength" [.field (.var "chain") "next"]) (.int 1))

def scaledBeds__ast : FunDecl where
  name := "scaledBeds"
  params := ["place", "factors"]
  body := .ite (.bin .eq (.field (.var "place") "kind") (.str "house")) (.var "factors") (.map (.var "factors") "beds" (.bin .mul (.var "beds") (.field (.var "place") "beds")))

def failure__ast : FunDecl where
  name := "failure"
  params := ["result"]
  body := .ite (.field (.var "result") "ok") (.field (.var "result") "value") (.let_ "error" (.bin .add (.field (.var "result") "error") (.int 1)) (.bin .mul (.var "error") (.field (.var "result") "error")))

def isFull__ast : FunDecl where
  name := "isFull"
  params := ["access"]
  body := .ite (.bin .eq (.var "access") (.null)) (.bool false) (.ite (.bin .eq (.var "access") (.str Access.text__full)) (.bool true) (.bool false))

def rankOrZero__ast : FunDecl where
  name := "rankOrZero"
  params := ["access"]
  body := .ite (.bin .eq (.var "access") (.null)) (.int 0) (.ite (.bin .eq (.var "access") (.str Access.text__full)) (.call "accessRank" [.var "access"]) (.ite (.or (.ite (.bin .eq (.var "access") (.str Access.«text__day-only»)) (.bool true) (.bool false)) (.ite (.bin .eq (.var "access") (.str Access.text__none)) (.bool true) (.bool false))) (.int 1) (.int 0)))

def sameRoom__ast : FunDecl where
  name := "sameRoom"
  params := ["first", "second"]
  body := .ite (.bin .eq (.var "first") (.null)) (.ite (.bin .eq (.var "second") (.null)) (.bool true) (.bool false)) (.ite (.bin .eq (.var "second") (.null)) (.bool false) (.bin .eq (.var "first") (.var "second")))

def nextNight__ast : FunDecl where
  name := "nextNight"
  params := ["night", "wanted"]
  body := .ite (.bin .eq (.var "night") (.null)) (.var "wanted") (.ite (.bin .eq (.var "night") (.var "wanted")) (.bin .add (.var "night") (.int 1)) (.var "wanted"))

def isHere__ast : FunDecl where
  name := "isHere"
  params := ["stay", "room", "isOpen"]
  body := .let_ "nullable__read" (.field (.var "stay") "room") (.ite (.bin .eq (.var "nullable__read") (.null)) (.int 0) (.ite (.bin .eq (.var "nullable__read") (.var "room")) (.ite (.bin .eq (.var "isOpen") (.null)) (.let_ "nullable__read" (.field (.var "stay") "access") (.ite (.bin .eq (.var "nullable__read") (.null)) (.int 1) (.ite (.bin .eq (.var "nullable__read") (.str Access.text__full)) (.int 1) (.int 1)))) (.ite (.bin .eq (.var "isOpen") (.bool false)) (.int 0) (.let_ "nullable__read" (.field (.var "stay") "access") (.ite (.bin .eq (.var "nullable__read") (.null)) (.int 1) (.ite (.bin .eq (.var "nullable__read") (.str Access.text__full)) (.int 2) (.int 1)))))) (.int 0)))

def dayPrice__ast : FunDecl where
  name := "dayPrice"
  params := ["access", "nights", "amount"]
  body := .ite (.bin .eq (.var "access") (.null)) (.int 0) (.ite (.bin .eq (.var "access") (.str Access.text__full)) (.var "amount") (.ite (.and (.ite (.bin .eq (.var "access") (.str Access.«text__day-only»)) (.bool true) (.bool false)) (.bin .ne (.var "nights") (.null))) (.bin .div (.var "amount") (.int 2)) (.int 0)))

def hasFull__ast : FunDecl where
  name := "hasFull"
  params := ["accesses"]
  body := .any (.var "accesses") "includes__item" (.ite (.bin .eq (.var "includes__item") (.null)) (.bool false) (.ite (.bin .eq (.var "includes__item") (.str Access.text__full)) (.bool true) (.bool false)))

def countUnknown__ast : FunDecl where
  name := "countUnknown"
  params := ["accesses", "access"]
  body := .ite (.any (.var "accesses") "includes__item" (.bin .eq (.var "includes__item") (.null))) (.int 1) (.ite (.any (.var "accesses") "includes__item" (.ite (.bin .eq (.var "includes__item") (.null)) (.ite (.bin .eq (.var "access") (.null)) (.bool true) (.bool false)) (.ite (.bin .eq (.var "access") (.null)) (.bool false) (.bin .eq (.var "includes__item") (.var "access"))))) (.int 2) (.int 3))

def isMissing__ast : FunDecl where
  name := "isMissing"
  params := ["nights", "night", "last"]
  body := .and (.not (.any (.var "nights") "includes__item" (.ite (.bin .eq (.var "includes__item") (.null)) (.ite (.bin .eq (.var "night") (.null)) (.bool true) (.bool false)) (.ite (.bin .eq (.var "night") (.null)) (.bool false) (.bin .eq (.var "includes__item") (.var "night")))))) (.let_ "includes__value" (.bin .add (.var "last") (.int 1)) (.any (.var "nights") "includes__item" (.ite (.bin .eq (.var "includes__item") (.null)) (.bool false) (.bin .eq (.var "includes__item") (.var "includes__value")))))

def untilOrNull__ast : FunDecl where
  name := "untilOrNull"
  params := ["stay"]
  body := .field (.var "stay") "until"

def total__ast : FunDecl where
  name := "total"
  params := ["stay", "nights"]
  body := .bin .mul (.let_ "union__read" (.field (.var "stay") "price") (.field (.var "union__read") "amount")) (.var "nights")

def share__ast : FunDecl where
  name := "share"
  params := ["amount", "basisPoints"]
  body := .bin .div (.bin .add (.bin .mul (.var "amount") (.var "basisPoints")) (.int 5000)) (.int 10000)

def minutes__ast : FunDecl where
  name := "minutes"
  params := ["seconds"]
  body := .bin .mod (.var "seconds") (.int 60)

def extended__ast : FunDecl where
  name := "extended"
  params := ["stay", "nights"]
  body := .record [("from", .field (.var "stay") "from"), ("until", .bin .add (.field (.var "stay") "from") (.var "nights")), ("access", .field (.var "stay") "access"), ("room", .field (.var "stay") "room"), ("price", .field (.var "stay") "price")]

def closedFor__ast : FunDecl where
  name := "closedFor"
  params := ["notice", "now"]
  body := .ite (.bin .eq (.field (.var "notice") "kind") (.str "open")) (.int 0) (.bin .sub (.bin .sub (.field (.var "notice") "until") (.field (.var "notice") "at")) (.var "now"))

def closing__ast : FunDecl where
  name := "closing"
  params := ["start", "days"]
  body := .record [("kind", .str "closed"), ("until", .bin .add (.var "start") (.var "days")), ("at", .var "start")]

/-- Every function of this module. -/
def table : Table := [allows__ast, allowsEither__ast, allowsMaybe__ast, bedsLeft__ast, plotsLeft__ast, isRoomy__ast, accessRank__ast, chainLength__ast, scaledBeds__ast, failure__ast, isFull__ast, rankOrZero__ast, sameRoom__ast, nextNight__ast, isHere__ast, dayPrice__ast, hasFull__ast, countUnknown__ast, isMissing__ast, untilOrNull__ast, total__ast, share__ast, minutes__ast, extended__ast, closedFor__ast, closing__ast]

end Acceptance.OrdinaryComparisons
