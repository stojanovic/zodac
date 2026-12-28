-- Generated from Acceptance/TextValues.ast.json by `lake exe translate`. Do not edit.
import Acceptance.TextValues

namespace Acceptance.TextValues

open Semantics

theorem sameId__limit (a : String) (b : String) :
    limit table "sameId" [encode a, encode b] = .ok (encode (sameId a b)) := by
  translation_call sameId__ast [sameId__ast, sameId]

theorem sameId__correct (a : String) (b : String) :
    Returns table "sameId" [encode a, encode b] (encode (sameId a b)) :=
  limit_ok.mp (sameId__limit a b)

theorem otherWorker__limit (a : WorkerId) (b : WorkerId) :
    limit table "otherWorker" [encode a, encode b] = .ok (encode (otherWorker a b)) := by
  translation_call otherWorker__ast [otherWorker__ast, otherWorker]

theorem otherWorker__correct (a : WorkerId) (b : WorkerId) :
    Returns table "otherWorker" [encode a, encode b] (encode (otherWorker a b)) :=
  limit_ok.mp (otherWorker__limit a b)

theorem keepWorker__limit (a : WorkerId) :
    limit table "keepWorker" [encode a] = .ok (encode (keepWorker a)) := by
  translation_call keepWorker__ast [keepWorker__ast, keepWorker]

theorem keepWorker__correct (a : WorkerId) :
    Returns table "keepWorker" [encode a] (encode (keepWorker a)) :=
  limit_ok.mp (keepWorker__limit a)

theorem ownerOf__limit (h : Hold) :
    limit table "ownerOf" [encode h] = .ok (encode (ownerOf h)) := by
  translation_call ownerOf__ast [ownerOf__ast, ownerOf]

theorem ownerOf__correct (h : Hold) :
    Returns table "ownerOf" [encode h] (encode (ownerOf h)) :=
  limit_ok.mp (ownerOf__limit h)

theorem daysOf__limit (h : Hold) (id : WorkerId) :
    limit table "daysOf" [encode h, encode id] = .ok (encode (daysOf h id)) := by
  translation_call daysOf__ast [daysOf__ast, daysOf]

theorem daysOf__correct (h : Hold) (id : WorkerId) :
    Returns table "daysOf" [encode h, encode id] (encode (daysOf h id)) :=
  limit_ok.mp (daysOf__limit h id)

theorem pickId__limit (a : String) (b : String) (flag : Bool) :
    limit table "pickId" [encode a, encode b, .bool flag] = .ok (encode (pickId a b flag)) := by
  translation_call pickId__ast [pickId__ast, pickId]

theorem pickId__correct (a : String) (b : String) (flag : Bool) :
    Returns table "pickId" [encode a, encode b, encode flag] (encode (pickId a b flag)) :=
  limit_ok.mp (pickId__limit a b flag)

theorem idOrNull__limit (h : Hold) (id : String) :
    limit table "idOrNull" [encode h, encode id] = .ok (encode (idOrNull h id)) := by
  translation_call idOrNull__ast [idOrNull__ast, idOrNull]

theorem idOrNull__correct (h : Hold) (id : String) :
    Returns table "idOrNull" [encode h, encode id] (encode (idOrNull h id)) :=
  limit_ok.mp (idOrNull__limit h id)

theorem firstOr__limit (ids : List String) (fallback : String) :
    limit table "firstOr" [encode ids, encode fallback] = .ok (encode (firstOr ids fallback)) := by
  translation_call firstOr__ast [firstOr__ast, firstOr]

theorem firstOr__correct (ids : List String) (fallback : String) :
    Returns table "firstOr" [encode ids, encode fallback] (encode (firstOr ids fallback)) :=
  limit_ok.mp (firstOr__limit ids fallback)

theorem presentId__limit (id : Option String) (other : String) :
    limit table "presentId" [encode id, encode other] = .ok (encode (presentId id other)) := by
  cases id <;> translation_call presentId__ast [presentId__ast, presentId]

theorem presentId__correct (id : Option String) (other : String) :
    Returns table "presentId" [encode id, encode other] (encode (presentId id other)) :=
  limit_ok.mp (presentId__limit id other)

theorem hasId__limit (ids : List String) (id : String) :
    limit table "hasId" [encode ids, encode id] = .ok (encode (hasId ids id)) := by
  translation_call hasId__ast [hasId__ast, hasId]

theorem hasId__correct (ids : List String) (id : String) :
    Returns table "hasId" [encode ids, encode id] (encode (hasId ids id)) :=
  limit_ok.mp (hasId__limit ids id)

theorem hasWorker__limit (ids : List WorkerId) (h : Hold) :
    limit table "hasWorker" [encode ids, encode h] = .ok (encode (hasWorker ids h)) := by
  translation_call hasWorker__ast [hasWorker__ast, hasWorker]

theorem hasWorker__correct (ids : List WorkerId) (h : Hold) :
    Returns table "hasWorker" [encode ids, encode h] (encode (hasWorker ids h)) :=
  limit_ok.mp (hasWorker__limit ids h)

theorem keptOwner__limit (h : Hold) (ids : List String) :
    limit table "keptOwner" [encode h, encode ids] = .ok (encode (keptOwner h ids)) := by
  translation_call keptOwner__ast [keptOwner__ast, keptOwner]

theorem keptOwner__correct (h : Hold) (ids : List String) :
    Returns table "keptOwner" [encode h, encode ids] (encode (keptOwner h ids)) :=
  limit_ok.mp (keptOwner__limit h ids)

theorem hasDays__limit (days : List Int) (n : Int) :
    limit table "hasDays" [encode days, encode n] = .ok (encode (hasDays days n)) := by
  translation_call hasDays__ast [hasDays__ast, hasDays]

theorem hasDays__correct (days : List Int) (n : Int) :
    Returns table "hasDays" [encode days, encode n] (encode (hasDays days n)) :=
  limit_ok.mp (hasDays__limit days n)

theorem hasFlag__limit (flags : List Bool) (flag : Bool) :
    limit table "hasFlag" [encode flags, .bool flag] = .ok (encode (hasFlag flags flag)) := by
  translation_call hasFlag__ast [hasFlag__ast, hasFlag]

theorem hasFlag__correct (flags : List Bool) (flag : Bool) :
    Returns table "hasFlag" [encode flags, encode flag] (encode (hasFlag flags flag)) :=
  limit_ok.mp (hasFlag__limit flags flag)

theorem isOpen__limit (s : State) :
    limit table "isOpen" [encode s] = .ok (encode (isOpen s)) := by
  translation_call isOpen__ast [isOpen__ast, isOpen]

theorem isOpen__correct (s : State) :
    Returns table "isOpen" [encode s] (encode (isOpen s)) :=
  limit_ok.mp (isOpen__limit s)

theorem notProgress__limit (s : State) (flag : Bool) :
    limit table "notProgress" [encode s, .bool flag] = .ok (encode (notProgress s flag)) := by
  translation_call notProgress__ast [notProgress__ast, notProgress]

theorem notProgress__correct (s : State) (flag : Bool) :
    Returns table "notProgress" [encode s, encode flag] (encode (notProgress s flag)) :=
  limit_ok.mp (notProgress__limit s flag)

theorem eitherState__limit (s : State) :
    limit table "eitherState" [encode s] = .ok (encode (eitherState s)) := by
  translation_call eitherState__ast [eitherState__ast, eitherState]

theorem eitherState__correct (s : State) :
    Returns table "eitherState" [encode s] (encode (eitherState s)) :=
  limit_ok.mp (eitherState__limit s)

theorem stateRank__limit (s : State) :
    limit table "stateRank" [encode s] = .ok (encode (stateRank s)) := by
  translation_call stateRank__ast [stateRank__ast, stateRank]

theorem stateRank__correct (s : State) :
    Returns table "stateRank" [encode s] (encode (stateRank s)) :=
  limit_ok.mp (stateRank__limit s)

theorem nextState__limit (s : State) :
    limit table "nextState" [encode s] = .ok (encode (nextState s)) := by
  translation_call nextState__ast [nextState__ast, nextState]

theorem nextState__correct (s : State) :
    Returns table "nextState" [encode s] (encode (nextState s)) :=
  limit_ok.mp (nextState__limit s)

theorem chained__limit (s : State) (n : Int) :
    limit table "chained" [encode s, encode n] = .ok (encode (chained s n)) := by
  translation_call chained__ast [chained__ast, chained]

theorem chained__correct (s : State) (n : Int) :
    Returns table "chained" [encode s, encode n] (encode (chained s n)) :=
  limit_ok.mp (chained__limit s n)

theorem sameState__limit (a : State) (b : State) :
    limit table "sameState" [encode a, encode b] = .ok (encode (sameState a b)) := by
  translation_call sameState__ast [sameState__ast, sameState]

theorem sameState__correct (a : State) (b : State) :
    Returns table "sameState" [encode a, encode b] (encode (sameState a b)) :=
  limit_ok.mp (sameState__limit a b)

theorem changed__limit (h : Hold) (s : State) :
    limit table "changed" [encode h, encode s] = .ok (encode (changed h s)) := by
  translation_call changed__ast [changed__ast, changed]

theorem changed__correct (h : Hold) (s : State) :
    Returns table "changed" [encode h, encode s] (encode (changed h s)) :=
  limit_ok.mp (changed__limit h s)

theorem fieldState__limit (h : Hold) (n : Int) :
    limit table "fieldState" [encode h, encode n] = .ok (encode (fieldState h n)) := by
  translation_call fieldState__ast [fieldState__ast, fieldState]

theorem fieldState__correct (h : Hold) (n : Int) :
    Returns table "fieldState" [encode h, encode n] (encode (fieldState h n)) :=
  limit_ok.mp (fieldState__limit h n)

theorem kindOrNull__limit (h : Hold) :
    limit table "kindOrNull" [encode h] = .ok (encode (kindOrNull h)) := by
  translation_call kindOrNull__ast [kindOrNull__ast, kindOrNull]

theorem kindOrNull__correct (h : Hold) :
    Returns table "kindOrNull" [encode h] (encode (kindOrNull h)) :=
  limit_ok.mp (kindOrNull__limit h)

theorem kindOr__limit (h : Hold) :
    limit table "kindOr" [encode h] = .ok (encode (kindOr h)) := by
  translation_call kindOr__ast [kindOr__ast, kindOr]

theorem kindOr__correct (h : Hold) :
    Returns table "kindOr" [encode h] (encode (kindOr h)) :=
  limit_ok.mp (kindOr__limit h)

theorem nullKind__limit (k : Option Kind) :
    limit table "nullKind" [encode k] = .ok (encode (nullKind k)) := by
  cases k <;> translation_call nullKind__ast [nullKind__ast, nullKind]

theorem nullKind__correct (k : Option Kind) :
    Returns table "nullKind" [encode k] (encode (nullKind k)) :=
  limit_ok.mp (nullKind__limit k)

theorem writtenOut__limit (k : Option Kind) :
    limit table "writtenOut" [encode k] = .ok (encode (writtenOut k)) := by
  cases k <;> translation_call writtenOut__ast [writtenOut__ast, writtenOut]

theorem writtenOut__correct (k : Option Kind) :
    Returns table "writtenOut" [encode k] (encode (writtenOut k)) :=
  limit_ok.mp (writtenOut__limit k)

theorem nullField__limit (h : Hold) :
    limit table "nullField" [encode h] = .ok (encode (nullField h)) := by
  translation_call nullField__ast [nullField__ast, nullField]

theorem nullField__correct (h : Hold) :
    Returns table "nullField" [encode h] (encode (nullField h)) :=
  limit_ok.mp (nullField__limit h)

theorem close__limit (h : Hold) :
    limit table "close" [encode h] = .ok (encode (close h)) := by
  translation_call close__ast [close__ast, close]

theorem close__correct (h : Hold) :
    Returns table "close" [encode h] (encode (close h)) :=
  limit_ok.mp (close__limit h)

theorem newHold__limit (owner : String) (worker : WorkerId) (days : Int) :
    limit table "newHold" [encode owner, encode worker, encode days] = .ok (encode (newHold owner worker days)) := by
  translation_call newHold__ast [newHold__ast, newHold]

theorem newHold__correct (owner : String) (worker : WorkerId) (days : Int) :
    Returns table "newHold" [encode owner, encode worker, encode days] (encode (newHold owner worker days)) :=
  limit_ok.mp (newHold__limit owner worker days)

theorem ownerState__limit (o : Owner) :
    limit table "ownerState" [encode o] = .ok (encode (ownerState o)) := by
  cases o <;> translation_call ownerState__ast [ownerState__ast, ownerState]

theorem ownerState__correct (o : Owner) :
    Returns table "ownerState" [encode o] (encode (ownerState o)) :=
  limit_ok.mp (ownerState__limit o)

theorem lead__limit (id : WorkerId) :
    limit table "lead" [encode id] = .ok (encode (lead id)) := by
  translation_call lead__ast [lead__ast, lead]

theorem lead__correct (id : WorkerId) :
    Returns table "lead" [encode id] (encode (lead id)) :=
  limit_ok.mp (lead__limit id)

theorem ended__limit (flag : Bool) :
    limit table "ended" [.bool flag] = .ok (encode (ended flag)) := by
  translation_call ended__ast [ended__ast, ended]

theorem ended__correct (flag : Bool) :
    Returns table "ended" [encode flag] (encode (ended flag)) :=
  limit_ok.mp (ended__limit flag)

theorem isLead__limit (o : Owner) (id : WorkerId) :
    limit table "isLead" [encode o, encode id] = .ok (encode (isLead o id)) := by
  cases o <;> translation_call isLead__ast [isLead__ast, isLead]

theorem isLead__correct (o : Owner) (id : WorkerId) :
    Returns table "isLead" [encode o, encode id] (encode (isLead o id)) :=
  limit_ok.mp (isLead__limit o id)

theorem countOpen__limit (holds : List Hold) :
    limit table "countOpen" [encode holds] = .ok (encode (countOpen holds)) := by
  translation_call countOpen__ast [countOpen__ast, countOpen]
    steps [(fun (h : Hold) => ((let choice__read : State := h.state; (match choice__read with | .«open» => true | _ => false)) : Bool))]

theorem countOpen__correct (holds : List Hold) :
    Returns table "countOpen" [encode holds] (encode (countOpen holds)) :=
  limit_ok.mp (countOpen__limit holds)

theorem owners__limit (holds : List Hold) :
    limit table "owners" [encode holds] = .ok (encode (owners holds)) := by
  translation_call owners__ast [owners__ast, owners]

theorem owners__correct (holds : List Hold) :
    Returns table "owners" [encode holds] (encode (owners holds)) :=
  limit_ok.mp (owners__limit holds)

theorem allDone__limit (holds : List Hold) :
    limit table "allDone" [encode holds] = .ok (encode (allDone holds)) := by
  translation_call allDone__ast [allDone__ast, allDone]

theorem allDone__correct (holds : List Hold) :
    Returns table "allDone" [encode holds] (encode (allDone holds)) :=
  limit_ok.mp (allDone__limit holds)

theorem doneOnly__limit (holds : List Hold) :
    limit table "doneOnly" [encode holds] = .ok (encode (doneOnly holds)) := by
  translation_call doneOnly__ast [doneOnly__ast, doneOnly]
    steps [(fun (h : Hold) => (((if h.days > 0 then .done else .«open») : State) : State)), (fun (s : State) => ((match s with | .done => true | _ => false) : Bool))]

theorem doneOnly__correct (holds : List Hold) :
    Returns table "doneOnly" [encode holds] (encode (doneOnly holds)) :=
  limit_ok.mp (doneOnly__limit holds)

theorem anyMine__limit (holds : List Hold) (id : String) :
    limit table "anyMine" [encode holds, encode id] = .ok (encode (anyMine holds id)) := by
  translation_call anyMine__ast [anyMine__ast, anyMine]

theorem anyMine__correct (holds : List Hold) (id : String) :
    Returns table "anyMine" [encode holds, encode id] (encode (anyMine holds id)) :=
  limit_ok.mp (anyMine__limit holds id)

theorem everyMine__limit (holds : List Hold) (id : String) :
    limit table "everyMine" [encode holds, encode id] = .ok (encode (everyMine holds id)) := by
  translation_call everyMine__ast [everyMine__ast, everyMine]

theorem everyMine__correct (holds : List Hold) (id : String) :
    Returns table "everyMine" [encode holds, encode id] (encode (everyMine holds id)) :=
  limit_ok.mp (everyMine__limit holds id)

theorem daysOfWorker__limit (holds : List Hold) (id : WorkerId) :
    limit table "daysOfWorker" [encode holds, encode id] = .ok (encode (daysOfWorker holds id)) := by
  translation_call daysOfWorker__ast [daysOfWorker__ast, daysOfWorker]

theorem daysOfWorker__correct (holds : List Hold) (id : WorkerId) :
    Returns table "daysOfWorker" [encode holds, encode id] (encode (daysOfWorker holds id)) :=
  limit_ok.mp (daysOfWorker__limit holds id)

theorem lastState__limit (holds : List Hold) :
    limit table "lastState" [encode holds] = .ok (encode (lastState holds)) := by
  translation_call lastState__ast [lastState__ast, lastState]

theorem lastState__correct (holds : List Hold) :
    Returns table "lastState" [encode holds] (encode (lastState holds)) :=
  limit_ok.mp (lastState__limit holds)

theorem hasOpen__limit (states : List State) (s : State) :
    limit table "hasOpen" [encode states, encode s] = .ok (encode (hasOpen states s)) := by
  translation_call hasOpen__ast [hasOpen__ast, hasOpen]

theorem hasOpen__correct (states : List State) (s : State) :
    Returns table "hasOpen" [encode states, encode s] (encode (hasOpen states s)) :=
  limit_ok.mp (hasOpen__limit states s)

theorem hasNext__limit (states : List State) (s : State) :
    limit table "hasNext" [encode states, encode s] = .ok (encode (hasNext states s)) := by
  translation_call hasNext__ast [hasNext__ast, hasNext, nextState__limit]

theorem hasNext__correct (states : List State) (s : State) :
    Returns table "hasNext" [encode states, encode s] (encode (hasNext states s)) :=
  limit_ok.mp (hasNext__limit states s)

theorem addDone__limit (states : List State) :
    limit table "addDone" [encode states] = .ok (encode (addDone states)) := by
  translation_call addDone__ast [addDone__ast, addDone]

theorem addDone__correct (states : List State) :
    Returns table "addDone" [encode states] (encode (addDone states)) :=
  limit_ok.mp (addDone__limit states)

theorem paidDays__limit (holds : List Hold) :
    limit table "paidDays" [encode holds] = .ok (encode (paidDays holds)) := by
  translation_call paidDays__ast [paidDays__ast, paidDays]

theorem paidDays__correct (holds : List Hold) :
    Returns table "paidDays" [encode holds] (encode (paidDays holds)) :=
  limit_ok.mp (paidDays__limit holds)

theorem loopState__limit (holds : List Hold) (id : String) :
    limit table "loopState" [encode holds, encode id] = .ok (encode (loopState holds id)) := by
  translation_call loopState__ast [loopState__ast, loopState]

theorem loopState__correct (holds : List Hold) (id : String) :
    Returns table "loopState" [encode holds, encode id] (encode (loopState holds id)) :=
  limit_ok.mp (loopState__limit holds id)

theorem loopBoth__limit (holds : List Hold) :
    limit table "loopBoth" [encode holds] = .ok (encode (loopBoth holds)) := by
  translation_call loopBoth__ast [loopBoth__ast, loopBoth, ← loopBoth__loop1.encode__mk]
    steps [(fun (loop1__state : loopBoth__loop1) (h : Hold) => (((let loop1__join1 : loopBoth__loop1 := (let choice__read : State := h.state; (match choice__read with | .«in-progress» => { days__loop1 := loop1__state.days__loop1 + h.days, owner__loop1 := loop1__state.owner__loop1 } | _ => { days__loop1 := loop1__state.days__loop1, owner__loop1 := loop1__state.owner__loop1 })); (let days : Int := loop1__join1.days__loop1; (let owner : Option String := loop1__join1.owner__loop1; { days__loop1 := days, owner__loop1 := some h.owner }))) : loopBoth__loop1) : loopBoth__loop1))]

theorem loopBoth__correct (holds : List Hold) :
    Returns table "loopBoth" [encode holds] (encode (loopBoth holds)) :=
  limit_ok.mp (loopBoth__limit holds)

theorem countFrom__limit (ids : List String) (id : String) :
    limit table "countFrom" [encode ids, encode id] = .ok (encode (countFrom ids id)) := by
  induction ids <;> translation_call countFrom__ast [countFrom__ast, countFrom]

theorem countFrom__correct (ids : List String) (id : String) :
    Returns table "countFrom" [encode ids, encode id] (encode (countFrom ids id)) :=
  limit_ok.mp (countFrom__limit ids id)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem countDown__limit (n : Int) (s : State) :
    limit table "countDown" [encode n, encode s] = .ok (encode (countDown n s)) := by
  fun_induction countDown n s <;> (try simp +zetaDelta only at *) <;>
    translation_call countDown__ast [countDown__ast]

theorem countDown__correct (n : Int) (s : State) :
    Returns table "countDown" [encode n, encode s] (encode (countDown n s)) :=
  limit_ok.mp (countDown__limit n s)

theorem pick__limit {T : Type} [Encode T] (flag : Bool) (a : T) (b : T) :
    limit table "pick" [.bool flag, encode a, encode b] = .ok (encode (pick flag a b)) := by
  translation_call pick__ast [pick__ast, pick]

theorem pick__correct {T : Type} [Encode T] (flag : Bool) (a : T) (b : T) :
    Returns table "pick" [encode flag, encode a, encode b] (encode (pick flag a b)) :=
  limit_ok.mp (pick__limit flag a b)

theorem pickOwner__limit (flag : Bool) (h : Hold) (id : String) :
    limit table "pickOwner" [.bool flag, encode h, encode id] = .ok (encode (pickOwner flag h id)) := by
  translation_call pickOwner__ast [pickOwner__ast, pickOwner, pick__limit]

theorem pickOwner__correct (flag : Bool) (h : Hold) (id : String) :
    Returns table "pickOwner" [encode flag, encode h, encode id] (encode (pickOwner flag h id)) :=
  limit_ok.mp (pickOwner__limit flag h id)

theorem pickState__limit (flag : Bool) (a : State) :
    limit table "pickState" [.bool flag, encode a] = .ok (encode (pickState flag a)) := by
  translation_call pickState__ast [pickState__ast, pickState, pick__limit]

theorem pickState__correct (flag : Bool) (a : State) :
    Returns table "pickState" [encode flag, encode a] (encode (pickState flag a)) :=
  limit_ok.mp (pickState__limit flag a)

theorem callsState__limit (h : Hold) :
    limit table "callsState" [encode h] = .ok (encode (callsState h)) := by
  translation_call callsState__ast [callsState__ast, callsState, stateRank__limit, isOpen__limit, nextState__limit]

theorem callsState__correct (h : Hold) :
    Returns table "callsState" [encode h] (encode (callsState h)) :=
  limit_ok.mp (callsState__limit h)

theorem callsKind__limit (h : Hold) :
    limit table "callsKind" [encode h] = .ok (encode (callsKind h)) := by
  translation_call callsKind__ast [callsKind__ast, callsKind, nullKind__limit]

theorem callsKind__correct (h : Hold) :
    Returns table "callsKind" [encode h] (encode (callsKind h)) :=
  limit_ok.mp (callsKind__limit h)

theorem parse__limit (h : Hold) (id : String) :
    limit table "parse" [encode h, encode id] = .ok (encode (parse h id)) := by
  translation_call parse__ast [parse__ast, parse]

theorem parse__correct (h : Hold) (id : String) :
    Returns table "parse" [encode h, encode id] (encode (parse h id)) :=
  limit_ok.mp (parse__limit h id)

theorem parsed__limit (h : Hold) (id : String) :
    limit table "parsed" [encode h, encode id] = .ok (encode (parsed h id)) := by
  translation_call parsed__ast [parsed__ast, parsed, parse__limit]

theorem parsed__correct (h : Hold) (id : String) :
    Returns table "parsed" [encode h, encode id] (encode (parsed h id)) :=
  limit_ok.mp (parsed__limit h id)

theorem equalHolds__limit (a : Hold) (b : Hold) :
    limit table "equalHolds" [encode a, encode b] = .ok (encode (equalHolds a b)) := by
  translation_call equalHolds__ast [equalHolds__ast, equalHolds]

theorem equalHolds__correct (a : Hold) (b : Hold) :
    Returns table "equalHolds" [encode a, encode b] (encode (equalHolds a b)) :=
  limit_ok.mp (equalHolds__limit a b)

theorem equalStates__limit (a : List State) (s : State) :
    limit table "equalStates" [encode a, encode s] = .ok (encode (equalStates a s)) := by
  translation_call equalStates__ast [equalStates__ast, equalStates]

theorem equalStates__correct (a : List State) (s : State) :
    Returns table "equalStates" [encode a, encode s] (encode (equalStates a s)) :=
  limit_ok.mp (equalStates__limit a s)

theorem stateAt__limit (states : IntMap State) (day : Int) :
    limit table "stateAt" [encode states, encode day] = .ok (encode (stateAt states day)) := by
  translation_call stateAt__ast [stateAt__ast, stateAt]

theorem stateAt__correct (states : IntMap State) (day : Int) :
    Returns table "stateAt" [encode states, encode day] (encode (stateAt states day)) :=
  limit_ok.mp (stateAt__limit states day)

theorem setState__limit (states : IntMap State) (day : Int) :
    limit table "setState" [encode states, encode day] = .ok (encode (setState states day)) := by
  translation_call setState__ast [setState__ast, setState]

theorem setState__correct (states : IntMap State) (day : Int) :
    Returns table "setState" [encode states, encode day] (encode (setState states day)) :=
  limit_ok.mp (setState__limit states day)

theorem firstState__limit (s : State) :
    limit table "firstState" [encode s] = .ok (encode (firstState s)) := by
  translation_call firstState__ast [firstState__ast, firstState, Semantics.encode_emptyMap (V := State)]

theorem firstState__correct (s : State) :
    Returns table "firstState" [encode s] (encode (firstState s)) :=
  limit_ok.mp (firstState__limit s)

theorem paidOf__limit (l : Leave) :
    limit table "paidOf" [encode l] = .ok (encode (paidOf l)) := by
  translation_call paidOf__ast [paidOf__ast, paidOf]

theorem paidOf__correct (l : Leave) :
    Returns table "paidOf" [encode l] (encode (paidOf l)) :=
  limit_ok.mp (paidOf__limit l)

theorem leaveOf__limit (p : Paid) :
    limit table "leaveOf" [encode p] = .ok (encode (leaveOf p)) := by
  translation_call leaveOf__ast [leaveOf__ast, leaveOf]

theorem leaveOf__correct (p : Paid) :
    Returns table "leaveOf" [encode p] (encode (leaveOf p)) :=
  limit_ok.mp (leaveOf__limit p)

theorem rankOf__limit (l : Leave) :
    limit table "rankOf" [encode l] = .ok (encode (rankOf l)) := by
  translation_call rankOf__ast [rankOf__ast, rankOf]

theorem rankOf__correct (l : Leave) :
    Returns table "rankOf" [encode l] (encode (rankOf l)) :=
  limit_ok.mp (rankOf__limit l)

theorem callsShared__limit (p : Paid) (l : Leave) :
    limit table "callsShared" [encode p, encode l] = .ok (encode (callsShared p l)) := by
  translation_call callsShared__ast [callsShared__ast, callsShared, rankOf__limit, leaveOf__limit]

theorem callsShared__correct (p : Paid) (l : Leave) :
    Returns table "callsShared" [encode p, encode l] (encode (callsShared p l)) :=
  limit_ok.mp (callsShared__limit p l)

theorem listShared__limit (leaves : List Leave) (p : Paid) :
    limit table "listShared" [encode leaves, encode p] = .ok (encode (listShared leaves p)) := by
  translation_call listShared__ast [listShared__ast, listShared]

theorem listShared__correct (leaves : List Leave) (p : Paid) :
    Returns table "listShared" [encode leaves, encode p] (encode (listShared leaves p)) :=
  limit_ok.mp (listShared__limit leaves p)

theorem paidOr__limit (l : Leave) (p : Option Paid) :
    limit table "paidOr" [encode l, encode p] = .ok (encode (paidOr l p)) := by
  cases p <;> translation_call paidOr__ast [paidOr__ast, paidOr]

theorem paidOr__correct (l : Leave) (p : Option Paid) :
    Returns table "paidOr" [encode l, encode p] (encode (paidOr l p)) :=
  limit_ok.mp (paidOr__limit l p)

theorem allows__limit (r : Rule) (l : Leave) (n : Int) :
    limit table "allows" [encode r, encode l, encode n] = .ok (encode (allows r l n)) := by
  cases r <;> translation_call allows__ast [allows__ast, allows]

theorem allows__correct (r : Rule) (l : Leave) (n : Int) :
    Returns table "allows" [encode r, encode l, encode n] (encode (allows r l n)) :=
  limit_ok.mp (allows__limit r l n)

theorem ruleFor__limit (l : Leave) :
    limit table "ruleFor" [encode l] = .ok (encode (ruleFor l)) := by
  translation_call ruleFor__ast [ruleFor__ast, ruleFor]

theorem ruleFor__correct (l : Leave) :
    Returns table "ruleFor" [encode l] (encode (ruleFor l)) :=
  limit_ok.mp (ruleFor__limit l)

theorem countSick__limit (rules : List Rule) (l : Leave) :
    limit table "countSick" [encode rules, encode l] = .ok (encode (countSick rules l)) := by
  translation_call countSick__ast [countSick__ast, countSick, allows__limit]
    steps [(fun (r : Rule) => ((match r with | .sick _ => true | .other _ => false) || (allows r l 1) : Bool))]

theorem countSick__correct (rules : List Rule) (l : Leave) :
    Returns table "countSick" [encode rules, encode l] (encode (countSick rules l)) :=
  limit_ok.mp (countSick__limit rules l)

theorem letterRank__limit (x : Letter) (y : Letter) (n : Int) :
    limit table "letterRank" [encode x, encode y, encode n] = .ok (encode (letterRank x y n)) := by
  translation_call letterRank__ast [letterRank__ast, letterRank]

theorem letterRank__correct (x : Letter) (y : Letter) (n : Int) :
    Returns table "letterRank" [encode x, encode y, encode n] (encode (letterRank x y n)) :=
  limit_ok.mp (letterRank__limit x y n)

theorem letterIn__limit (letters : List Letter) (x : Letter) :
    limit table "letterIn" [encode letters, encode x] = .ok (encode (letterIn letters x)) := by
  translation_call letterIn__ast [letterIn__ast, letterIn]

theorem letterIn__correct (letters : List Letter) (x : Letter) :
    Returns table "letterIn" [encode letters, encode x] (encode (letterIn letters x)) :=
  limit_ok.mp (letterIn__limit letters x)

/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem applyTo__within (t : Table) (ht : table.Extends t) (fv : Value) (s : State)
    (f : State → Bool) (hf : ∀ x : State, applyValue (limit t) fv [encode x] = .ok (encode (f x))) :
    limit t "applyTo" [fv, encode s] = .ok (encode (applyTo f s)) := by
  apply limit_call applyTo__ast (ht _ _ rfl) rfl
  translation_equiv [applyTo__ast, applyTo]

theorem applyTo__limit (fv : Value) (s : State) (f : State → Bool)
    (hf : ∀ x : State, applyValue (limit table) fv [encode x] = .ok (encode (f x))) :
    limit table "applyTo" [fv, encode s] = .ok (encode (applyTo f s)) :=
  applyTo__within table (fun _ _ h => h) fv s f hf

theorem applyTo__correct (fv : Value) (f : State → Bool)
    (hf : ∀ x : State, Applies table fv [encode x] (encode (f x))) (s : State) :
    Returns table "applyTo" [fv, encode s] (encode (applyTo f s)) :=
  limit_ok.mp (applyTo__limit fv s f fun x => limit_apply.mpr (hf x))

theorem appliesOpen__lambda1__limit (id : String) (other : String) (x : State) :
    limit table "appliesOpen__lambda1" [encode id, encode other, encode x] = .ok (encode (appliesOpen__lambda1 id other x)) := by
  translation_call appliesOpen__lambda1__ast [appliesOpen__lambda1__ast, appliesOpen__lambda1]

theorem appliesOpen__lambda1__correct (id : String) (other : String) (x : State) :
    Returns table "appliesOpen__lambda1" [encode id, encode other, encode x] (encode (appliesOpen__lambda1 id other x)) :=
  limit_ok.mp (appliesOpen__lambda1__limit id other x)

theorem appliesOpen__limit (s : State) (id : String) (other : String) :
    limit table "appliesOpen" [encode s, encode id, encode other] = .ok (encode (appliesOpen s id other)) := by
  translation_call appliesOpen__ast [appliesOpen__ast, appliesOpen, appliesOpen__lambda1__limit]
    calls [applyTo__within table (fun _ _ h => h) _ _ (fun x => (match x with | .«open» => true | _ => false) || (id = other))]

theorem appliesOpen__correct (s : State) (id : String) (other : String) :
    Returns table "appliesOpen" [encode s, encode id, encode other] (encode (appliesOpen s id other)) :=
  limit_ok.mp (appliesOpen__limit s id other)

end Acceptance.TextValues
