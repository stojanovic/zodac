-- Generated from Acceptance/TextValues.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.TextValues

open Semantics

abbrev WorkerId := String

inductive State where
  | «open»
  | «in-progress»
  | «people:read»
  | «2xx»
  | «not "found"»
  | done
  deriving DecidableEq

instance : Encode State := ⟨fun
  | .«open» => .str "open"
  | .«in-progress» => .str "in-progress"
  | .«people:read» => .str "people:read"
  | .«2xx» => .str "2xx"
  | .«not "found"» => .str "not \"found\""
  | .done => .str "done"⟩

def State.text__open : String := "open"

@[translation_simp] theorem State.encode__open : Value.str State.text__open = encode State.«open» := rfl

def State.«text__in-progress» : String := "in-progress"

@[translation_simp] theorem State.«encode__in-progress» : Value.str State.«text__in-progress» = encode State.«in-progress» := rfl

def State.«text__people:read» : String := "people:read"

@[translation_simp] theorem State.«encode__people:read» : Value.str State.«text__people:read» = encode State.«people:read» := rfl

def State.text__2xx : String := "2xx"

@[translation_simp] theorem State.encode__2xx : Value.str State.text__2xx = encode State.«2xx» := rfl

def State.«text__not "found"» : String := "not \"found\""

@[translation_simp] theorem State.«encode__not "found"» : Value.str State.«text__not "found"» = encode State.«not "found"» := rfl

def State.text__done : String := "done"

@[translation_simp] theorem State.encode__done : Value.str State.text__done = encode State.done := rfl

instance : EncodeNotNull State := ⟨fun a => by cases a <;> nofun⟩

instance : EqualsEncode State .scalar :=
  .ofValues [.«open», .«in-progress», .«people:read», .«2xx», .«not "found"», .done] fun a => by cases a <;> exact ⟨rfl, rfl⟩

inductive Kind where
  | medical
  | payroll
  | protected encode
  | protected State
  | «🙂»
  deriving DecidableEq

instance : Encode Kind := ⟨fun
  | .medical => .str "medical"
  | .payroll => .str "payroll"
  | .encode => .str "encode"
  | .State => .str "State"
  | .«🙂» => .str "🙂"⟩

def Kind.text__medical : String := "medical"

@[translation_simp] theorem Kind.encode__medical : Value.str Kind.text__medical = encode Kind.medical := rfl

def Kind.text__payroll : String := "payroll"

@[translation_simp] theorem Kind.encode__payroll : Value.str Kind.text__payroll = encode Kind.payroll := rfl

def Kind.text__encode : String := "encode"

@[translation_simp] theorem Kind.encode__encode : Value.str Kind.text__encode = encode Kind.encode := rfl

def Kind.text__State : String := "State"

@[translation_simp] theorem Kind.encode__State : Value.str Kind.text__State = encode Kind.State := rfl

def Kind.«text__🙂» : String := "🙂"

@[translation_simp] theorem Kind.«encode__🙂» : Value.str Kind.«text__🙂» = encode Kind.«🙂» := rfl

instance : EncodeNotNull Kind := ⟨fun a => by cases a <;> nofun⟩

instance : EqualsEncode Kind .scalar :=
  .ofValues [.medical, .payroll, .encode, .State, .«🙂»] fun a => by cases a <;> exact ⟨rfl, rfl⟩

structure Hold where
  owner : String
  worker : WorkerId
  state : State
  kind : Option Kind
  days : Int
  deriving DecidableEq

instance : Encode Hold := ⟨fun r => .record [("owner", encode r.owner), ("worker", encode r.worker), ("state", encode r.state), ("kind", encode r.kind), ("days", encode r.days)]⟩

@[translation_simp ←] theorem Hold.encode__mk (owner : String) (worker : WorkerId) (state : State) (kind : Option Kind) (days : Int) :
    encode (Hold.mk owner worker state kind days) = .record [("owner", encode owner), ("worker", encode worker), ("state", encode state), ("kind", encode kind), ("days", encode days)] := rfl

@[translation_simp] theorem Hold.field__owner (r : Hold) : getField (encode r) "owner" = .ok (encode r.owner) := rfl

@[translation_simp] theorem Hold.field__worker (r : Hold) : getField (encode r) "worker" = .ok (encode r.worker) := rfl

@[translation_simp] theorem Hold.field__state (r : Hold) : getField (encode r) "state" = .ok (encode r.state) := rfl

@[translation_simp] theorem Hold.field__kind (r : Hold) : getField (encode r) "kind" = .ok (encode r.kind) := rfl

@[translation_simp] theorem Hold.field__days (r : Hold) : getField (encode r) "days" = .ok (encode r.days) := rfl

instance : EqualsEncode Hold (.record [("owner", .scalar), ("worker", .scalar), ("state", .scalar), ("kind", .nullable .scalar), ("days", .scalar)]) :=
  ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, Hold.encode__mk]⟩

inductive Owner where
  | «team-lead» (id : WorkerId)
  | «end» (state : State)
  | protected Hold (hold : Hold)
  deriving DecidableEq

instance : Encode Owner := ⟨fun
  | .«team-lead» id => .record [("kind", .str "team-lead"), ("id", encode id)]
  | .«end» state => .record [("kind", .str "end"), ("state", encode state)]
  | .Hold hold => .record [("kind", .str "Hold"), ("hold", encode hold)]⟩

@[translation_simp] theorem Owner.«encode__team-lead» (id : WorkerId) :
    encode (Owner.«team-lead» id) = .record [("kind", .str "team-lead"), ("id", encode id)] := rfl

@[translation_simp] theorem Owner.encode__end (state : State) :
    encode (Owner.«end» state) = .record [("kind", .str "end"), ("state", encode state)] := rfl

@[translation_simp] theorem Owner.encode__Hold (hold : Hold) :
    encode (Owner.Hold hold) = .record [("kind", .str "Hold"), ("hold", encode hold)] := rfl

inductive Paid where
  | sick
  | vacation
  deriving DecidableEq

instance : Encode Paid := ⟨fun
  | .sick => .str "sick"
  | .vacation => .str "vacation"⟩

def Paid.text__sick : String := "sick"

@[translation_simp] theorem Paid.encode__sick : Value.str Paid.text__sick = encode Paid.sick := rfl

def Paid.text__vacation : String := "vacation"

@[translation_simp] theorem Paid.encode__vacation : Value.str Paid.text__vacation = encode Paid.vacation := rfl

instance : EncodeNotNull Paid := ⟨fun a => by cases a <;> nofun⟩

instance : EqualsEncode Paid .scalar :=
  .ofValues [.sick, .vacation] fun a => by cases a <;> exact ⟨rfl, rfl⟩

inductive Leave where
  | sick
  | vacation
  | other
  | «unpaid-leave»
  deriving DecidableEq

instance : Encode Leave := ⟨fun
  | .sick => .str "sick"
  | .vacation => .str "vacation"
  | .other => .str "other"
  | .«unpaid-leave» => .str "unpaid-leave"⟩

def Leave.text__sick : String := "sick"

@[translation_simp] theorem Leave.encode__sick : Value.str Leave.text__sick = encode Leave.sick := rfl

def Leave.text__vacation : String := "vacation"

@[translation_simp] theorem Leave.encode__vacation : Value.str Leave.text__vacation = encode Leave.vacation := rfl

def Leave.text__other : String := "other"

@[translation_simp] theorem Leave.encode__other : Value.str Leave.text__other = encode Leave.other := rfl

def Leave.«text__unpaid-leave» : String := "unpaid-leave"

@[translation_simp] theorem Leave.«encode__unpaid-leave» : Value.str Leave.«text__unpaid-leave» = encode Leave.«unpaid-leave» := rfl

instance : EncodeNotNull Leave := ⟨fun a => by cases a <;> nofun⟩

instance : EqualsEncode Leave .scalar :=
  .ofValues [.sick, .vacation, .other, .«unpaid-leave»] fun a => by cases a <;> exact ⟨rfl, rfl⟩

inductive Rule where
  | sick (most : Int)
  | other (leave : Leave)
  deriving DecidableEq

instance : Encode Rule := ⟨fun
  | .sick most => .record [("kind", .str "sick"), ("most", encode most)]
  | .other leave => .record [("kind", .str "other"), ("leave", encode leave)]⟩

@[translation_simp] theorem Rule.encode__sick (most : Int) :
    encode (Rule.sick most) = .record [("kind", .str "sick"), ("most", encode most)] := rfl

@[translation_simp] theorem Rule.encode__other (leave : Leave) :
    encode (Rule.other leave) = .record [("kind", .str "other"), ("leave", encode leave)] := rfl

inductive Letter where
  | a
  | b
  | c
  | d
  | e
  | f
  | g
  | h
  | i
  | j
  | k
  | l
  | m
  | n
  | o
  | p
  | q
  | r
  | s
  | t
  | u
  | v
  | w
  deriving DecidableEq

instance : Encode Letter := ⟨fun
  | .a => .str "a"
  | .b => .str "b"
  | .c => .str "c"
  | .d => .str "d"
  | .e => .str "e"
  | .f => .str "f"
  | .g => .str "g"
  | .h => .str "h"
  | .i => .str "i"
  | .j => .str "j"
  | .k => .str "k"
  | .l => .str "l"
  | .m => .str "m"
  | .n => .str "n"
  | .o => .str "o"
  | .p => .str "p"
  | .q => .str "q"
  | .r => .str "r"
  | .s => .str "s"
  | .t => .str "t"
  | .u => .str "u"
  | .v => .str "v"
  | .w => .str "w"⟩

def Letter.text__a : String := "a"

@[translation_simp] theorem Letter.encode__a : Value.str Letter.text__a = encode Letter.a := rfl

def Letter.text__b : String := "b"

@[translation_simp] theorem Letter.encode__b : Value.str Letter.text__b = encode Letter.b := rfl

def Letter.text__c : String := "c"

@[translation_simp] theorem Letter.encode__c : Value.str Letter.text__c = encode Letter.c := rfl

def Letter.text__d : String := "d"

@[translation_simp] theorem Letter.encode__d : Value.str Letter.text__d = encode Letter.d := rfl

def Letter.text__e : String := "e"

@[translation_simp] theorem Letter.encode__e : Value.str Letter.text__e = encode Letter.e := rfl

def Letter.text__f : String := "f"

@[translation_simp] theorem Letter.encode__f : Value.str Letter.text__f = encode Letter.f := rfl

def Letter.text__g : String := "g"

@[translation_simp] theorem Letter.encode__g : Value.str Letter.text__g = encode Letter.g := rfl

def Letter.text__h : String := "h"

@[translation_simp] theorem Letter.encode__h : Value.str Letter.text__h = encode Letter.h := rfl

def Letter.text__i : String := "i"

@[translation_simp] theorem Letter.encode__i : Value.str Letter.text__i = encode Letter.i := rfl

def Letter.text__j : String := "j"

@[translation_simp] theorem Letter.encode__j : Value.str Letter.text__j = encode Letter.j := rfl

def Letter.text__k : String := "k"

@[translation_simp] theorem Letter.encode__k : Value.str Letter.text__k = encode Letter.k := rfl

def Letter.text__l : String := "l"

@[translation_simp] theorem Letter.encode__l : Value.str Letter.text__l = encode Letter.l := rfl

def Letter.text__m : String := "m"

@[translation_simp] theorem Letter.encode__m : Value.str Letter.text__m = encode Letter.m := rfl

def Letter.text__n : String := "n"

@[translation_simp] theorem Letter.encode__n : Value.str Letter.text__n = encode Letter.n := rfl

def Letter.text__o : String := "o"

@[translation_simp] theorem Letter.encode__o : Value.str Letter.text__o = encode Letter.o := rfl

def Letter.text__p : String := "p"

@[translation_simp] theorem Letter.encode__p : Value.str Letter.text__p = encode Letter.p := rfl

def Letter.text__q : String := "q"

@[translation_simp] theorem Letter.encode__q : Value.str Letter.text__q = encode Letter.q := rfl

def Letter.text__r : String := "r"

@[translation_simp] theorem Letter.encode__r : Value.str Letter.text__r = encode Letter.r := rfl

def Letter.text__s : String := "s"

@[translation_simp] theorem Letter.encode__s : Value.str Letter.text__s = encode Letter.s := rfl

def Letter.text__t : String := "t"

@[translation_simp] theorem Letter.encode__t : Value.str Letter.text__t = encode Letter.t := rfl

def Letter.text__u : String := "u"

@[translation_simp] theorem Letter.encode__u : Value.str Letter.text__u = encode Letter.u := rfl

def Letter.text__v : String := "v"

@[translation_simp] theorem Letter.encode__v : Value.str Letter.text__v = encode Letter.v := rfl

def Letter.text__w : String := "w"

@[translation_simp] theorem Letter.encode__w : Value.str Letter.text__w = encode Letter.w := rfl

instance : EncodeNotNull Letter := ⟨fun a => by cases a <;> nofun⟩

instance : EqualsEncode Letter .scalar :=
  .ofValues [.a, .b, .c, .d, .e, .f, .g, .h, .i, .j, .k, .l, .m, .n, .o, .p, .q, .r, .s, .t, .u, .v, .w] fun a => by cases a <;> exact ⟨rfl, rfl⟩

structure loopBoth__loop1 where
  days__loop1 : Int
  owner__loop1 : Option String
  deriving DecidableEq

instance : Encode loopBoth__loop1 := ⟨fun r => .record [("days__loop1", encode r.days__loop1), ("owner__loop1", encode r.owner__loop1)]⟩

theorem loopBoth__loop1.encode__mk (days__loop1 : Int) (owner__loop1 : Option String) :
    encode (loopBoth__loop1.mk days__loop1 owner__loop1) = .record [("days__loop1", encode days__loop1), ("owner__loop1", encode owner__loop1)] := rfl

@[translation_simp] theorem loopBoth__loop1.field__days__loop1 (r : loopBoth__loop1) : getField (encode r) "days__loop1" = .ok (encode r.days__loop1) := rfl

@[translation_simp] theorem loopBoth__loop1.field__owner__loop1 (r : loopBoth__loop1) : getField (encode r) "owner__loop1" = .ok (encode r.owner__loop1) := rfl

@[translation_def] def sameId (a : String) (b : String) : Bool :=
  a = b

@[translation_def] def otherWorker (a : WorkerId) (b : WorkerId) : Bool :=
  a ≠ b

@[translation_def] def keepWorker (a : WorkerId) : WorkerId :=
  a

@[translation_def] def ownerOf (h : Hold) : String :=
  h.owner

@[translation_def] def daysOf (h : Hold) (id : WorkerId) : Int :=
  if (h.worker = id) && (h.days > 0) then
    h.days
  else
    0

@[translation_def] def pickId (a : String) (b : String) (flag : Bool) : String :=
  let picked : String := (if flag then a else b)
  picked

@[translation_def] def idOrNull (h : Hold) (id : String) : Option String :=
  if h.owner ≠ id then
    none
  else
    some h.owner

@[translation_def] def firstOr (ids : List String) (fallback : String) : String :=
  let first : Option String := elementAt ids 0
  first.getD fallback

@[translation_def] def presentId (id : Option String) (other : String) : Bool :=
  match id with
  | none => false
  | some id =>
    if id = other then
      true
    else
      false

@[translation_def] def hasId (ids : List String) (id : String) : Bool :=
  ids.any (fun includes__item => includes__item = id)

@[translation_def] def hasWorker (ids : List WorkerId) (h : Hold) : Bool :=
  let includes__value : WorkerId := h.worker
  ids.any (fun includes__item => includes__item = includes__value)

@[translation_def] def keptOwner (h : Hold) (ids : List String) : Option String :=
  if (let includes__value : String := h.owner; ids.any (fun includes__item => includes__item = includes__value)) then
    some h.owner
  else
    none

@[translation_def] def hasDays (days : List Int) (n : Int) : Bool :=
  (let includes__value : Int := n + 1; days.any (fun includes__item => includes__item = includes__value)) || (days.any (fun includes__item => includes__item = 7))

@[translation_def] def hasFlag (flags : List Bool) (flag : Bool) : Bool :=
  (let includes__value : Bool := !flag; flags.any (fun includes__item => includes__item = includes__value)) || (flags.any (fun includes__item => includes__item = true))

@[translation_def] def isOpen (s : State) : Bool :=
  match s with
  | .«open» => true
  | _ => false

@[translation_def] def notProgress (s : State) (flag : Bool) : Bool :=
  (match s with | .«in-progress» => false | _ => true) && flag

@[translation_def] def eitherState (s : State) : Bool :=
  ((match s with | .«people:read» => true | _ => false) || (match s with | .«2xx» => true | _ => false)) || !(match s with | .«not "found"» => false | _ => true)

@[translation_def] def stateRank (s : State) : Int :=
  match s with
  | .«open» => 1
  | .«in-progress» => 2
  | .«people:read» => 3
  | .«2xx» => 4
  | .«not "found"» => 5
  | .done => 6

@[translation_def] def nextState (s : State) : State :=
  match s with
  | .«open» => .«in-progress»
  | .«in-progress» => .done
  | _ => s

@[translation_def] def chained (s : State) (n : Int) : Int :=
  match s with
  | .«open» => n
  | _ =>
    match s with
    | .«in-progress» => n + 1
    | _ =>
      match s with
      | .«people:read» => n + 2
      | _ =>
        match s with
        | .«2xx» => n + 3
        | _ => n + 4

@[translation_def] def sameState (a : State) (b : State) : Bool :=
  a = b

@[translation_def] def changed (h : Hold) (s : State) : Bool :=
  h.state ≠ s

@[translation_def] def fieldState (h : Hold) (n : Int) : Int :=
  if (let choice__read : State := h.state; (match choice__read with | .done => true | _ => false)) && (h.days > n) then
    h.days
  else
    let choice__read : State := h.state
    match choice__read with
    | .«open» => n
    | _ => 0

@[translation_def] def kindOrNull (h : Hold) : Option Kind :=
  if h.days > 3 then
    some .medical
  else
    let choice__read : State := h.state
    match choice__read with
    | .«open» => none
    | _ => h.kind

@[translation_def] def kindOr (h : Hold) : Kind :=
  h.kind.getD .payroll

@[translation_def] def nullKind (k : Option Kind) : Int :=
  match k with
  | none => 0
  | some k =>
    match k with
    | .medical => 0
    | _ =>
      match k with
      | .encode => 1
      | _ => 2

@[translation_def] def writtenOut (k : Option Kind) : Bool :=
  k = none

@[translation_def] def nullField (h : Hold) : Bool :=
  let kind : Option Kind := h.kind
  match kind with
  | none => false
  | some kind =>
    match kind with
    | .State => true
    | _ =>
      match kind with
      | .«🙂» => true
      | _ => false

@[translation_def] def close (h : Hold) : Hold :=
  { h with state := .done, kind := none }

@[translation_def] def newHold (owner : String) (worker : WorkerId) (days : Int) : Hold :=
  { owner := owner, worker := worker, state := .«open», kind := some .payroll, days := days }

@[translation_def] def ownerState (o : Owner) : State :=
  match o with
  | .«team-lead» _ => .«open»
  | .«end» state => state
  | .Hold hold => hold.state

@[translation_def] def lead (id : WorkerId) : Owner :=
  .«team-lead» id

@[translation_def] def ended (flag : Bool) : Owner :=
  .«end» (if flag then .done else .«2xx»)

@[translation_def] def isLead (o : Owner) (id : WorkerId) : Bool :=
  match o with
  | .«team-lead» o__id =>
    if o__id = id then
      true
    else
      false
  | .«end» _ => false
  | .Hold _ => false

@[translation_def] def countOpen (holds : List Hold) : Int :=
  ((holds.filter (fun h => (let choice__read : State := h.state; (match choice__read with | .«open» => true | _ => false)))).length : Int)

@[translation_def] def owners (holds : List Hold) : List String :=
  holds.map (fun h => h.owner)

@[translation_def] def allDone (holds : List Hold) : List State :=
  holds.map (fun h => ((if h.days > 0 then .done else .«open») : State))

@[translation_def] def doneOnly (holds : List Hold) : Int :=
  let states : List State := holds.map (fun h => ((if h.days > 0 then .done else .«open») : State))
  ((states.filter (fun s => (match s with | .done => true | _ => false))).length : Int)

@[translation_def] def anyMine (holds : List Hold) (id : String) : Bool :=
  holds.any (fun (h : Hold) => ((h.owner = id) && (let choice__read : State := h.state; (match choice__read with | .done => false | _ => true)) : Bool))

@[translation_def] def everyMine (holds : List Hold) (id : String) : Bool :=
  holds.all (fun h => h.owner = id)

@[translation_def] def daysOfWorker (holds : List Hold) (id : WorkerId) : Int :=
  holds.foldl (fun sum h => (if h.worker = id then sum + h.days else sum)) (0 : Int)

@[translation_def] def lastState (holds : List Hold) : State :=
  holds.foldl (fun last h => (if h.days > 0 then h.state else last)) (.«open» : State)

@[translation_def] def hasOpen (states : List State) (s : State) : Bool :=
  (states.any (fun includes__item => includes__item = .«open»)) || (states.any (fun includes__item => includes__item = s))

@[translation_def] def hasNext (states : List State) (s : State) : Bool :=
  let includes__value : State := nextState s
  states.any (fun includes__item => includes__item = includes__value)

@[translation_def] def addDone (states : List State) : List State :=
  states ++ [.done]

@[translation_def] def paidDays (holds : List Hold) : Int :=
  let paid : List State := [.«open», .«people:read»]
  (holds.filter (fun h => (let includes__value : State := h.state; paid.any (fun includes__item => includes__item = includes__value)))).foldl (fun sum h => sum + h.days) (0 : Int)

@[translation_def] def loopState (holds : List Hold) (id : String) : State :=
  let last : State := .«open»
  let last : State := holds.foldl (fun last h => (if h.owner = id then h.state else last)) last
  last

@[translation_def] def loopBoth (holds : List Hold) : Int :=
  let days : Int := 0
  let owner : Option String := none
  let loop1__state : loopBoth__loop1 := holds.foldl (fun loop1__state h => ((let loop1__join1 : loopBoth__loop1 := (let choice__read : State := h.state; (match choice__read with | .«in-progress» => { days__loop1 := loop1__state.days__loop1 + h.days, owner__loop1 := loop1__state.owner__loop1 } | _ => { days__loop1 := loop1__state.days__loop1, owner__loop1 := loop1__state.owner__loop1 })); (let days : Int := loop1__join1.days__loop1; (let owner : Option String := loop1__join1.owner__loop1; { days__loop1 := days, owner__loop1 := some h.owner }))) : loopBoth__loop1)) ({ days__loop1 := days, owner__loop1 := owner } : loopBoth__loop1)
  let days : Int := loop1__state.days__loop1
  let owner : Option String := loop1__state.owner__loop1
  match owner with
  | none => 0
  | some owner => days

@[translation_def] def countFrom (ids : List String) (id : String) : Int :=
  match ids with
  | [] => 0
  | head :: tail => (if head = id then 1 else 0) + (countFrom tail id)

@[translation_def] def countDown (n : Int) (s : State) : Int :=
  if n ≤ 0 then
    match s with
    | .«open» => 1
    | _ => 0
  else
    (countDown (n - 1) s) + (match s with | .done => 1 | _ => 2)
termination_by n.toNat
decreasing_by omega

@[translation_def] def pick {T : Type} (flag : Bool) (a : T) (b : T) : T :=
  if flag then
    a
  else
    b

@[translation_def] def pickOwner (flag : Bool) (h : Hold) (id : String) : String :=
  pick flag h.owner id

@[translation_def] def pickState (flag : Bool) (a : State) : State :=
  pick flag a .done

@[translation_def] def callsState (h : Hold) : Int :=
  (stateRank h.state) + (stateRank .«open») + (if isOpen (nextState h.state) then 1 else 0)

@[translation_def] def callsKind (h : Hold) : Int :=
  (nullKind h.kind) + (nullKind none) + (nullKind (some .payroll))

@[translation_def] def parse (h : Hold) (id : String) : Except Kind State :=
  if h.owner = id then
    .ok h.state
  else
    .error .payroll

@[translation_def] def parsed (h : Hold) (id : String) : State :=
  let r : Except Kind State := parse h id
  match r with
  | .ok value => value
  | .error _ => .done

@[translation_def] def equalHolds (a : Hold) (b : Hold) : Bool :=
  (Decidable.decide (a = b)) && (a.days > 0)

@[translation_def] def equalStates (a : List State) (s : State) : Bool :=
  Decidable.decide (a = [s, .done])

@[translation_def] def stateAt (states : IntMap State) (day : Int) : State :=
  let found : Option State := IntMap.get states day
  found.getD .«open»

@[translation_def] def setState (states : IntMap State) (day : Int) : IntMap State :=
  IntMap.set states day .done

@[translation_def] def firstState (s : State) : IntMap State :=
  let empty : IntMap State := IntMap.empty
  IntMap.set empty 1 s

@[translation_def] def paidOf (l : Leave) : Option Paid :=
  match l with
  | .sick => some .sick
  | .vacation => some .vacation
  | _ => none

@[translation_def] def leaveOf (p : Paid) : Leave :=
  match p with
  | .sick => .sick
  | _ => .vacation

@[translation_def] def rankOf (l : Leave) : Int :=
  match l with
  | .sick => 1
  | _ =>
    match l with
    | .«unpaid-leave» => 2
    | _ => 3

@[translation_def] def callsShared (p : Paid) (l : Leave) : Int :=
  (rankOf .sick) + (rankOf (leaveOf p)) + (match p with | .sick => rankOf l | _ => 0) + (rankOf (leaveOf .sick))

@[translation_def] def listShared (leaves : List Leave) (p : Paid) : List Leave :=
  match p with
  | .sick => leaves ++ [.sick]
  | _ => leaves

@[translation_def] def paidOr (l : Leave) (p : Option Paid) : Paid :=
  match l with
  | .sick => .sick
  | _ => p.getD .sick

@[translation_def] def allows (r : Rule) (l : Leave) (n : Int) : Bool :=
  match r with
  | .sick most => (match l with | .sick => true | _ => false) && (n ≤ most)
  | .other leave => leave = l

@[translation_def] def ruleFor (l : Leave) : Rule :=
  match l with
  | .sick => .sick 10
  | _ => .other .sick

@[translation_def] def countSick (rules : List Rule) (l : Leave) : Int :=
  ((rules.filter (fun (r : Rule) => ((match r with | .sick _ => true | .other _ => false) || (allows r l 1) : Bool))).length : Int)

@[translation_def] def letterRank (x : Letter) (y : Letter) (n : Int) : Int :=
  if ((match x with | .a => true | _ => false) && (match y with | .b => false | _ => true)) && (n > 0) then
    n
  else if (match y with | .c => true | _ => false) || (x = y) then
    n + 1
  else
    match x with
    | .w => n + 2
    | _ => 0

@[translation_def] def letterIn (letters : List Letter) (x : Letter) : Bool :=
  ((letters.any (fun includes__item => includes__item = .q)) || (letters.any (fun includes__item => includes__item = x))) || (match x with | .v => true | _ => false)

@[translation_def] def applyTo (f : State → Bool) (s : State) : Bool :=
  f s

@[translation_def] def appliesOpen__lambda1 (id : String) (other : String) (x : State) : Bool :=
  (match x with | .«open» => true | _ => false) || (id = other)

@[translation_def] def appliesOpen (s : State) (id : String) (other : String) : Bool :=
  applyTo (fun x => (match x with | .«open» => true | _ => false) || (id = other)) s

def sameId__ast : FunDecl where
  name := "sameId"
  params := ["a", "b"]
  body := .bin .eq (.var "a") (.var "b")

def otherWorker__ast : FunDecl where
  name := "otherWorker"
  params := ["a", "b"]
  body := .bin .ne (.var "a") (.var "b")

def keepWorker__ast : FunDecl where
  name := "keepWorker"
  params := ["a"]
  body := .var "a"

def ownerOf__ast : FunDecl where
  name := "ownerOf"
  params := ["h"]
  body := .field (.var "h") "owner"

def daysOf__ast : FunDecl where
  name := "daysOf"
  params := ["h", "id"]
  body := .ite (.and (.bin .eq (.field (.var "h") "worker") (.var "id")) (.bin .gt (.field (.var "h") "days") (.int 0))) (.field (.var "h") "days") (.int 0)

def pickId__ast : FunDecl where
  name := "pickId"
  params := ["a", "b", "flag"]
  body := .let_ "picked" (.ite (.var "flag") (.var "a") (.var "b")) (.var "picked")

def idOrNull__ast : FunDecl where
  name := "idOrNull"
  params := ["h", "id"]
  body := .ite (.bin .ne (.field (.var "h") "owner") (.var "id")) (.null) (.field (.var "h") "owner")

def firstOr__ast : FunDecl where
  name := "firstOr"
  params := ["ids", "fallback"]
  body := .let_ "first" (.elementAt (.var "ids") (.int 0)) (.ite (.bin .eq (.var "first") (.null)) (.var "fallback") (.var "first"))

def presentId__ast : FunDecl where
  name := "presentId"
  params := ["id", "other"]
  body := .ite (.bin .eq (.var "id") (.null)) (.bool false) (.ite (.bin .eq (.var "id") (.var "other")) (.bool true) (.bool false))

def hasId__ast : FunDecl where
  name := "hasId"
  params := ["ids", "id"]
  body := .any (.var "ids") "includes__item" (.bin .eq (.var "includes__item") (.var "id"))

def hasWorker__ast : FunDecl where
  name := "hasWorker"
  params := ["ids", "h"]
  body := .let_ "includes__value" (.field (.var "h") "worker") (.any (.var "ids") "includes__item" (.bin .eq (.var "includes__item") (.var "includes__value")))

def keptOwner__ast : FunDecl where
  name := "keptOwner"
  params := ["h", "ids"]
  body := .ite (.let_ "includes__value" (.field (.var "h") "owner") (.any (.var "ids") "includes__item" (.bin .eq (.var "includes__item") (.var "includes__value")))) (.field (.var "h") "owner") (.null)

def hasDays__ast : FunDecl where
  name := "hasDays"
  params := ["days", "n"]
  body := .or (.let_ "includes__value" (.bin .add (.var "n") (.int 1)) (.any (.var "days") "includes__item" (.bin .eq (.var "includes__item") (.var "includes__value")))) (.any (.var "days") "includes__item" (.bin .eq (.var "includes__item") (.int 7)))

def hasFlag__ast : FunDecl where
  name := "hasFlag"
  params := ["flags", "flag"]
  body := .or (.let_ "includes__value" (.not (.var "flag")) (.any (.var "flags") "includes__item" (.bin .eq (.var "includes__item") (.var "includes__value")))) (.any (.var "flags") "includes__item" (.bin .eq (.var "includes__item") (.bool true)))

def isOpen__ast : FunDecl where
  name := "isOpen"
  params := ["s"]
  body := .ite (.bin .eq (.var "s") (.str State.text__open)) (.bool true) (.bool false)

def notProgress__ast : FunDecl where
  name := "notProgress"
  params := ["s", "flag"]
  body := .and (.ite (.bin .eq (.var "s") (.str State.«text__in-progress»)) (.bool false) (.bool true)) (.var "flag")

def eitherState__ast : FunDecl where
  name := "eitherState"
  params := ["s"]
  body := .or (.or (.ite (.bin .eq (.var "s") (.str State.«text__people:read»)) (.bool true) (.bool false)) (.ite (.bin .eq (.var "s") (.str State.text__2xx)) (.bool true) (.bool false))) (.not (.ite (.bin .eq (.var "s") (.str State.«text__not "found"»)) (.bool false) (.bool true)))

def stateRank__ast : FunDecl where
  name := "stateRank"
  params := ["s"]
  body := .ite (.bin .eq (.var "s") (.str State.text__open)) (.int 1) (.ite (.bin .eq (.var "s") (.str State.«text__in-progress»)) (.int 2) (.ite (.bin .eq (.var "s") (.str State.«text__people:read»)) (.int 3) (.ite (.bin .eq (.var "s") (.str State.text__2xx)) (.int 4) (.ite (.bin .eq (.var "s") (.str State.«text__not "found"»)) (.int 5) (.int 6)))))

def nextState__ast : FunDecl where
  name := "nextState"
  params := ["s"]
  body := .ite (.bin .eq (.var "s") (.str State.text__open)) (.str State.«text__in-progress») (.ite (.bin .eq (.var "s") (.str State.«text__in-progress»)) (.str State.text__done) (.var "s"))

def chained__ast : FunDecl where
  name := "chained"
  params := ["s", "n"]
  body := .ite (.bin .eq (.var "s") (.str State.text__open)) (.var "n") (.ite (.bin .eq (.var "s") (.str State.«text__in-progress»)) (.bin .add (.var "n") (.int 1)) (.ite (.bin .eq (.var "s") (.str State.«text__people:read»)) (.bin .add (.var "n") (.int 2)) (.ite (.bin .eq (.var "s") (.str State.text__2xx)) (.bin .add (.var "n") (.int 3)) (.bin .add (.var "n") (.int 4)))))

def sameState__ast : FunDecl where
  name := "sameState"
  params := ["a", "b"]
  body := .bin .eq (.var "a") (.var "b")

def changed__ast : FunDecl where
  name := "changed"
  params := ["h", "s"]
  body := .bin .ne (.field (.var "h") "state") (.var "s")

def fieldState__ast : FunDecl where
  name := "fieldState"
  params := ["h", "n"]
  body := .ite (.and (.let_ "choice__read" (.field (.var "h") "state") (.ite (.bin .eq (.var "choice__read") (.str State.text__done)) (.bool true) (.bool false))) (.bin .gt (.field (.var "h") "days") (.var "n"))) (.field (.var "h") "days") (.let_ "choice__read" (.field (.var "h") "state") (.ite (.bin .eq (.var "choice__read") (.str State.text__open)) (.var "n") (.int 0)))

def kindOrNull__ast : FunDecl where
  name := "kindOrNull"
  params := ["h"]
  body := .ite (.bin .gt (.field (.var "h") "days") (.int 3)) (.str Kind.text__medical) (.let_ "choice__read" (.field (.var "h") "state") (.ite (.bin .eq (.var "choice__read") (.str State.text__open)) (.null) (.field (.var "h") "kind")))

def kindOr__ast : FunDecl where
  name := "kindOr"
  params := ["h"]
  body := .ite (.bin .eq (.field (.var "h") "kind") (.null)) (.str Kind.text__payroll) (.field (.var "h") "kind")

def nullKind__ast : FunDecl where
  name := "nullKind"
  params := ["k"]
  body := .ite (.bin .eq (.var "k") (.null)) (.int 0) (.ite (.bin .eq (.var "k") (.str Kind.text__medical)) (.int 0) (.ite (.bin .eq (.var "k") (.str Kind.text__encode)) (.int 1) (.int 2)))

def writtenOut__ast : FunDecl where
  name := "writtenOut"
  params := ["k"]
  body := .bin .eq (.var "k") (.null)

def nullField__ast : FunDecl where
  name := "nullField"
  params := ["h"]
  body := .let_ "kind" (.field (.var "h") "kind") (.ite (.bin .eq (.var "kind") (.null)) (.bool false) (.ite (.bin .eq (.var "kind") (.str Kind.text__State)) (.bool true) (.ite (.bin .eq (.var "kind") (.str Kind.«text__🙂»)) (.bool true) (.bool false))))

def close__ast : FunDecl where
  name := "close"
  params := ["h"]
  body := .record [("owner", .field (.var "h") "owner"), ("worker", .field (.var "h") "worker"), ("state", .str State.text__done), ("kind", .null), ("days", .field (.var "h") "days")]

def newHold__ast : FunDecl where
  name := "newHold"
  params := ["owner", "worker", "days"]
  body := .record [("owner", .var "owner"), ("worker", .var "worker"), ("state", .str State.text__open), ("kind", .str Kind.text__payroll), ("days", .var "days")]

def ownerState__ast : FunDecl where
  name := "ownerState"
  params := ["o"]
  body := .ite (.bin .eq (.field (.var "o") "kind") (.str "team-lead")) (.str State.text__open) (.ite (.bin .eq (.field (.var "o") "kind") (.str "end")) (.field (.var "o") "state") (.field (.field (.var "o") "hold") "state"))

def lead__ast : FunDecl where
  name := "lead"
  params := ["id"]
  body := .record [("kind", .str "team-lead"), ("id", .var "id")]

def ended__ast : FunDecl where
  name := "ended"
  params := ["flag"]
  body := .record [("kind", .str "end"), ("state", .ite (.var "flag") (.str State.text__done) (.str State.text__2xx))]

def isLead__ast : FunDecl where
  name := "isLead"
  params := ["o", "id"]
  body := .ite (.bin .eq (.field (.var "o") "kind") (.str "team-lead")) (.ite (.bin .eq (.field (.var "o") "id") (.var "id")) (.bool true) (.bool false)) (.bool false)

def countOpen__ast : FunDecl where
  name := "countOpen"
  params := ["holds"]
  body := .length (.filter (.var "holds") "h" (.let_ "choice__read" (.field (.var "h") "state") (.ite (.bin .eq (.var "choice__read") (.str State.text__open)) (.bool true) (.bool false))))

def owners__ast : FunDecl where
  name := "owners"
  params := ["holds"]
  body := .map (.var "holds") "h" (.field (.var "h") "owner")

def allDone__ast : FunDecl where
  name := "allDone"
  params := ["holds"]
  body := .map (.var "holds") "h" (.ite (.bin .gt (.field (.var "h") "days") (.int 0)) (.str State.text__done) (.str State.text__open))

def doneOnly__ast : FunDecl where
  name := "doneOnly"
  params := ["holds"]
  body := .let_ "states" (.map (.var "holds") "h" (.ite (.bin .gt (.field (.var "h") "days") (.int 0)) (.str State.text__done) (.str State.text__open))) (.length (.filter (.var "states") "s" (.ite (.bin .eq (.var "s") (.str State.text__done)) (.bool true) (.bool false))))

def anyMine__ast : FunDecl where
  name := "anyMine"
  params := ["holds", "id"]
  body := .any (.var "holds") "h" (.and (.bin .eq (.field (.var "h") "owner") (.var "id")) (.let_ "choice__read" (.field (.var "h") "state") (.ite (.bin .eq (.var "choice__read") (.str State.text__done)) (.bool false) (.bool true))))

def everyMine__ast : FunDecl where
  name := "everyMine"
  params := ["holds", "id"]
  body := .every (.var "holds") "h" (.bin .eq (.field (.var "h") "owner") (.var "id"))

def daysOfWorker__ast : FunDecl where
  name := "daysOfWorker"
  params := ["holds", "id"]
  body := .foldl (.var "holds") (.int 0) "sum" "h" (.ite (.bin .eq (.field (.var "h") "worker") (.var "id")) (.bin .add (.var "sum") (.field (.var "h") "days")) (.var "sum"))

def lastState__ast : FunDecl where
  name := "lastState"
  params := ["holds"]
  body := .foldl (.var "holds") (.str State.text__open) "last" "h" (.ite (.bin .gt (.field (.var "h") "days") (.int 0)) (.field (.var "h") "state") (.var "last"))

def hasOpen__ast : FunDecl where
  name := "hasOpen"
  params := ["states", "s"]
  body := .or (.any (.var "states") "includes__item" (.bin .eq (.var "includes__item") (.str State.text__open))) (.any (.var "states") "includes__item" (.bin .eq (.var "includes__item") (.var "s")))

def hasNext__ast : FunDecl where
  name := "hasNext"
  params := ["states", "s"]
  body := .let_ "includes__value" (.call "nextState" [.var "s"]) (.any (.var "states") "includes__item" (.bin .eq (.var "includes__item") (.var "includes__value")))

def addDone__ast : FunDecl where
  name := "addDone"
  params := ["states"]
  body := .concat (.var "states") (.array [.str State.text__done])

def paidDays__ast : FunDecl where
  name := "paidDays"
  params := ["holds"]
  body := .let_ "paid" (.concat (.array [.str State.text__open]) (.array [.str State.«text__people:read»])) (.foldl (.filter (.var "holds") "h" (.let_ "includes__value" (.field (.var "h") "state") (.any (.var "paid") "includes__item" (.bin .eq (.var "includes__item") (.var "includes__value"))))) (.int 0) "sum" "h" (.bin .add (.var "sum") (.field (.var "h") "days")))

def loopState__ast : FunDecl where
  name := "loopState"
  params := ["holds", "id"]
  body := .let_ "last" (.str State.text__open) (.let_ "last" (.foldl (.var "holds") (.var "last") "last" "h" (.ite (.bin .eq (.field (.var "h") "owner") (.var "id")) (.field (.var "h") "state") (.var "last"))) (.var "last"))

def loopBoth__ast : FunDecl where
  name := "loopBoth"
  params := ["holds"]
  body := .let_ "days" (.int 0) (.let_ "owner" (.null) (.let_ "loop1__state" (.foldl (.var "holds") (.record [("days__loop1", .var "days"), ("owner__loop1", .var "owner")]) "loop1__state" "h" (.let_ "loop1__join1" (.let_ "choice__read" (.field (.var "h") "state") (.ite (.bin .eq (.var "choice__read") (.str State.«text__in-progress»)) (.record [("days__loop1", .bin .add (.field (.var "loop1__state") "days__loop1") (.field (.var "h") "days")), ("owner__loop1", .field (.var "loop1__state") "owner__loop1")]) (.record [("days__loop1", .field (.var "loop1__state") "days__loop1"), ("owner__loop1", .field (.var "loop1__state") "owner__loop1")]))) (.let_ "days" (.field (.var "loop1__join1") "days__loop1") (.let_ "owner" (.field (.var "loop1__join1") "owner__loop1") (.record [("days__loop1", .var "days"), ("owner__loop1", .field (.var "h") "owner")]))))) (.let_ "days" (.field (.var "loop1__state") "days__loop1") (.let_ "owner" (.field (.var "loop1__state") "owner__loop1") (.ite (.bin .eq (.var "owner") (.null)) (.int 0) (.var "days"))))))

def countFrom__ast : FunDecl where
  name := "countFrom"
  params := ["ids", "id"]
  body := .let_ "next" (.uncons (.var "ids")) (.ite (.bin .eq (.var "next") (.null)) (.int 0) (.bin .add (.ite (.bin .eq (.field (.var "next") "head") (.var "id")) (.int 1) (.int 0)) (.call "countFrom" [.field (.var "next") "tail", .var "id"])))

def countDown__ast : FunDecl where
  name := "countDown"
  params := ["n", "s"]
  body := .ite (.bin .le (.var "n") (.int 0)) (.ite (.bin .eq (.var "s") (.str State.text__open)) (.int 1) (.int 0)) (.bin .add (.call "countDown" [.bin .sub (.var "n") (.int 1), .var "s"]) (.ite (.bin .eq (.var "s") (.str State.text__done)) (.int 1) (.int 2)))

def pick__ast : FunDecl where
  name := "pick"
  params := ["flag", "a", "b"]
  body := .ite (.var "flag") (.var "a") (.var "b")

def pickOwner__ast : FunDecl where
  name := "pickOwner"
  params := ["flag", "h", "id"]
  body := .call "pick" [.var "flag", .field (.var "h") "owner", .var "id"]

def pickState__ast : FunDecl where
  name := "pickState"
  params := ["flag", "a"]
  body := .call "pick" [.var "flag", .var "a", .str State.text__done]

def callsState__ast : FunDecl where
  name := "callsState"
  params := ["h"]
  body := .bin .add (.bin .add (.call "stateRank" [.field (.var "h") "state"]) (.call "stateRank" [.str State.text__open])) (.ite (.call "isOpen" [.call "nextState" [.field (.var "h") "state"]]) (.int 1) (.int 0))

def callsKind__ast : FunDecl where
  name := "callsKind"
  params := ["h"]
  body := .bin .add (.bin .add (.call "nullKind" [.field (.var "h") "kind"]) (.call "nullKind" [.null])) (.call "nullKind" [.str Kind.text__payroll])

def parse__ast : FunDecl where
  name := "parse"
  params := ["h", "id"]
  body := .ite (.bin .eq (.field (.var "h") "owner") (.var "id")) (.record [("ok", .bool true), ("value", .field (.var "h") "state")]) (.record [("ok", .bool false), ("error", .str Kind.text__payroll)])

def parsed__ast : FunDecl where
  name := "parsed"
  params := ["h", "id"]
  body := .let_ "r" (.call "parse" [.var "h", .var "id"]) (.ite (.field (.var "r") "ok") (.field (.var "r") "value") (.str State.text__done))

def equalHolds__ast : FunDecl where
  name := "equalHolds"
  params := ["a", "b"]
  body := .and (.equals (.record [("owner", .scalar), ("worker", .scalar), ("state", .scalar), ("kind", .nullable .scalar), ("days", .scalar)]) (.var "a") (.var "b")) (.bin .gt (.field (.var "a") "days") (.int 0))

def equalStates__ast : FunDecl where
  name := "equalStates"
  params := ["a", "s"]
  body := .equals (.array .scalar) (.var "a") (.concat (.array [.var "s"]) (.array [.str State.text__done]))

def stateAt__ast : FunDecl where
  name := "stateAt"
  params := ["states", "day"]
  body := .let_ "found" (.mapGet (.var "states") (.var "day")) (.ite (.bin .eq (.var "found") (.null)) (.str State.text__open) (.var "found"))

def setState__ast : FunDecl where
  name := "setState"
  params := ["states", "day"]
  body := .mapSet (.var "states") (.var "day") (.str State.text__done)

def firstState__ast : FunDecl where
  name := "firstState"
  params := ["s"]
  body := .let_ "empty" (.emptyMap) (.mapSet (.var "empty") (.int 1) (.var "s"))

def paidOf__ast : FunDecl where
  name := "paidOf"
  params := ["l"]
  body := .ite (.bin .eq (.var "l") (.str Leave.text__sick)) (.str Paid.text__sick) (.ite (.bin .eq (.var "l") (.str Leave.text__vacation)) (.str Paid.text__vacation) (.null))

def leaveOf__ast : FunDecl where
  name := "leaveOf"
  params := ["p"]
  body := .ite (.bin .eq (.var "p") (.str Paid.text__sick)) (.str Leave.text__sick) (.str Leave.text__vacation)

def rankOf__ast : FunDecl where
  name := "rankOf"
  params := ["l"]
  body := .ite (.bin .eq (.var "l") (.str Leave.text__sick)) (.int 1) (.ite (.bin .eq (.var "l") (.str Leave.«text__unpaid-leave»)) (.int 2) (.int 3))

def callsShared__ast : FunDecl where
  name := "callsShared"
  params := ["p", "l"]
  body := .bin .add (.bin .add (.bin .add (.call "rankOf" [.str Leave.text__sick]) (.call "rankOf" [.call "leaveOf" [.var "p"]])) (.ite (.bin .eq (.var "p") (.str Paid.text__sick)) (.call "rankOf" [.var "l"]) (.int 0))) (.call "rankOf" [.call "leaveOf" [.str Paid.text__sick]])

def listShared__ast : FunDecl where
  name := "listShared"
  params := ["leaves", "p"]
  body := .ite (.bin .eq (.var "p") (.str Paid.text__sick)) (.concat (.var "leaves") (.array [.str Leave.text__sick])) (.var "leaves")

def paidOr__ast : FunDecl where
  name := "paidOr"
  params := ["l", "p"]
  body := .ite (.bin .eq (.var "l") (.str Leave.text__sick)) (.str Paid.text__sick) (.ite (.bin .eq (.var "p") (.null)) (.str Paid.text__sick) (.var "p"))

def allows__ast : FunDecl where
  name := "allows"
  params := ["r", "l", "n"]
  body := .ite (.bin .eq (.field (.var "r") "kind") (.str "sick")) (.and (.ite (.bin .eq (.var "l") (.str Leave.text__sick)) (.bool true) (.bool false)) (.bin .le (.var "n") (.field (.var "r") "most"))) (.bin .eq (.field (.var "r") "leave") (.var "l"))

def ruleFor__ast : FunDecl where
  name := "ruleFor"
  params := ["l"]
  body := .ite (.bin .eq (.var "l") (.str Leave.text__sick)) (.record [("kind", .str "sick"), ("most", .int 10)]) (.record [("kind", .str "other"), ("leave", .str Leave.text__sick)])

def countSick__ast : FunDecl where
  name := "countSick"
  params := ["rules", "l"]
  body := .length (.filter (.var "rules") "r" (.or (.ite (.bin .eq (.field (.var "r") "kind") (.str "sick")) (.bool true) (.bool false)) (.call "allows" [.var "r", .var "l", .int 1])))

def letterRank__ast : FunDecl where
  name := "letterRank"
  params := ["x", "y", "n"]
  body := .ite (.and (.and (.ite (.bin .eq (.var "x") (.str Letter.text__a)) (.bool true) (.bool false)) (.ite (.bin .eq (.var "y") (.str Letter.text__b)) (.bool false) (.bool true))) (.bin .gt (.var "n") (.int 0))) (.var "n") (.ite (.or (.ite (.bin .eq (.var "y") (.str Letter.text__c)) (.bool true) (.bool false)) (.bin .eq (.var "x") (.var "y"))) (.bin .add (.var "n") (.int 1)) (.ite (.bin .eq (.var "x") (.str Letter.text__w)) (.bin .add (.var "n") (.int 2)) (.int 0)))

def letterIn__ast : FunDecl where
  name := "letterIn"
  params := ["letters", "x"]
  body := .or (.or (.any (.var "letters") "includes__item" (.bin .eq (.var "includes__item") (.str Letter.text__q))) (.any (.var "letters") "includes__item" (.bin .eq (.var "includes__item") (.var "x")))) (.ite (.bin .eq (.var "x") (.str Letter.text__v)) (.bool true) (.bool false))

def applyTo__ast : FunDecl where
  name := "applyTo"
  params := ["f", "s"]
  body := .apply (.var "f") [.var "s"]

def appliesOpen__lambda1__ast : FunDecl where
  name := "appliesOpen__lambda1"
  params := ["id", "other", "x"]
  body := .or (.ite (.bin .eq (.var "x") (.str State.text__open)) (.bool true) (.bool false)) (.bin .eq (.var "id") (.var "other"))

def appliesOpen__ast : FunDecl where
  name := "appliesOpen"
  params := ["s", "id", "other"]
  body := .call "applyTo" [.closure "appliesOpen__lambda1" ["id", "other"], .var "s"]

/-- Every function of this module. -/
def table : Table := [sameId__ast, otherWorker__ast, keepWorker__ast, ownerOf__ast, daysOf__ast, pickId__ast, idOrNull__ast, firstOr__ast, presentId__ast, hasId__ast, hasWorker__ast, keptOwner__ast, hasDays__ast, hasFlag__ast, isOpen__ast, notProgress__ast, eitherState__ast, stateRank__ast, nextState__ast, chained__ast, sameState__ast, changed__ast, fieldState__ast, kindOrNull__ast, kindOr__ast, nullKind__ast, writtenOut__ast, nullField__ast, close__ast, newHold__ast, ownerState__ast, lead__ast, ended__ast, isLead__ast, countOpen__ast, owners__ast, allDone__ast, doneOnly__ast, anyMine__ast, everyMine__ast, daysOfWorker__ast, lastState__ast, hasOpen__ast, hasNext__ast, addDone__ast, paidDays__ast, loopState__ast, loopBoth__ast, countFrom__ast, countDown__ast, pick__ast, pickOwner__ast, pickState__ast, callsState__ast, callsKind__ast, parse__ast, parsed__ast, equalHolds__ast, equalStates__ast, stateAt__ast, setState__ast, firstState__ast, paidOf__ast, leaveOf__ast, rankOf__ast, callsShared__ast, listShared__ast, paidOr__ast, allows__ast, ruleFor__ast, countSick__ast, letterRank__ast, letterIn__ast, applyTo__ast, appliesOpen__lambda1__ast, appliesOpen__ast]

end Acceptance.TextValues
