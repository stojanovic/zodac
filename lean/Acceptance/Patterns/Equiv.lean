-- Generated from Acceptance/Patterns.ast.json by `lake exe translate`. Do not edit.
import Acceptance.Patterns

namespace Acceptance.Patterns

open Semantics

theorem isDone__limit (stage : Stage) :
    limit table "isDone" [encode stage] = .ok (encode (isDone stage)) := by
  cases stage <;> translation_call isDone__ast [isDone__ast, isDone]

theorem isDone__correct (stage : Stage) :
    Returns table "isDone" [encode stage] (encode (isDone stage)) :=
  limit_ok.mp (isDone__limit stage)

theorem weigh__limit (box : Box) :
    limit table "weigh" [encode box] = .ok (encode (weigh box)) := by
  cases box <;> translation_call weigh__ast [weigh__ast, weigh]

theorem weigh__correct (box : Box) :
    Returns table "weigh" [encode box] (encode (weigh box)) :=
  limit_ok.mp (weigh__limit box)

theorem dayOf__limit (due : Due) :
    limit table "dayOf" [encode due] = .ok (encode (dayOf due)) := by
  cases due <;> translation_call dayOf__ast [dayOf__ast, dayOf]

theorem dayOf__correct (due : Due) :
    Returns table "dayOf" [encode due] (encode (dayOf due)) :=
  limit_ok.mp (dayOf__limit due)

theorem unionPassedWhole__limit (box : Box) (factor : Int) :
    limit table "unionPassedWhole" [encode box, encode factor] = .ok (encode (unionPassedWhole box factor)) := by
  translation_call unionPassedWhole__ast [unionPassedWhole__ast, unionPassedWhole, weigh__limit]

theorem unionPassedWhole__correct (box : Box) (factor : Int) :
    Returns table "unionPassedWhole" [encode box, encode factor] (encode (unionPassedWhole box factor)) :=
  limit_ok.mp (unionPassedWhole__limit box factor)

theorem unionPassedTwice__limit (box : Box) (factor : Int) :
    limit table "unionPassedTwice" [encode box, encode factor] = .ok (encode (unionPassedTwice box factor)) := by
  translation_call unionPassedTwice__ast [unionPassedTwice__ast, unionPassedTwice, weigh__limit]

theorem unionPassedTwice__correct (box : Box) (factor : Int) :
    Returns table "unionPassedTwice" [encode box, encode factor] (encode (unionPassedTwice box factor)) :=
  limit_ok.mp (unionPassedTwice__limit box factor)

theorem unionWithFieldPassed__limit (due : Due) (box : Box) :
    limit table "unionWithFieldPassed" [encode due, encode box] = .ok (encode (unionWithFieldPassed due box)) := by
  translation_call unionWithFieldPassed__ast [unionWithFieldPassed__ast, unionWithFieldPassed, dayOf__limit, weigh__limit]

theorem unionWithFieldPassed__correct (due : Due) (box : Box) :
    Returns table "unionWithFieldPassed" [encode due, encode box] (encode (unionWithFieldPassed due box)) :=
  limit_ok.mp (unionWithFieldPassed__limit due box)

theorem unionPassedAndSwitched__limit (due : Due) :
    limit table "unionPassedAndSwitched" [encode due] = .ok (encode (unionPassedAndSwitched due)) := by
  translation_call unionPassedAndSwitched__ast [unionPassedAndSwitched__ast, unionPassedAndSwitched, dayOf__limit]

theorem unionPassedAndSwitched__correct (due : Due) :
    Returns table "unionPassedAndSwitched" [encode due] (encode (unionPassedAndSwitched due)) :=
  limit_ok.mp (unionPassedAndSwitched__limit due)

theorem passedToPassed__limit (box : Box) :
    limit table "passedToPassed" [encode box] = .ok (encode (passedToPassed box)) := by
  translation_call passedToPassed__ast [passedToPassed__ast, passedToPassed, unionPassedWhole__limit]

theorem passedToPassed__correct (box : Box) :
    Returns table "passedToPassed" [encode box] (encode (passedToPassed box)) :=
  limit_ok.mp (passedToPassed__limit box)

theorem boolThenSwitch__limit (order : Order) :
    limit table "boolThenSwitch" [encode order] = .ok (encode (boolThenSwitch order)) := by
  translation_call boolThenSwitch__ast [boolThenSwitch__ast, boolThenSwitch, isDone__limit]

theorem boolThenSwitch__correct (order : Order) :
    Returns table "boolThenSwitch" [encode order] (encode (boolThenSwitch order)) :=
  limit_ok.mp (boolThenSwitch__limit order)

theorem boolThenCompare__limit (order : Order) (most : Int) :
    limit table "boolThenCompare" [encode order, encode most] = .ok (encode (boolThenCompare order most)) := by
  translation_call boolThenCompare__ast [boolThenCompare__ast, boolThenCompare, isDone__limit]

theorem boolThenCompare__correct (order : Order) (most : Int) :
    Returns table "boolThenCompare" [encode order, encode most] (encode (boolThenCompare order most)) :=
  limit_ok.mp (boolThenCompare__limit order most)

theorem choiceOnPayload__limit (order : Order) (most : Int) :
    limit table "choiceOnPayload" [encode order, encode most] = .ok (encode (choiceOnPayload order most)) := by
  translation_call choiceOnPayload__ast [choiceOnPayload__ast, choiceOnPayload]

theorem choiceOnPayload__correct (order : Order) (most : Int) :
    Returns table "choiceOnPayload" [encode order, encode most] (encode (choiceOnPayload order most)) :=
  limit_ok.mp (choiceOnPayload__limit order most)

theorem tagThenTag__limit (order : Order) :
    limit table "tagThenTag" [encode order] = .ok (encode (tagThenTag order)) := by
  translation_call tagThenTag__ast [tagThenTag__ast, tagThenTag]

theorem tagThenTag__correct (order : Order) :
    Returns table "tagThenTag" [encode order] (encode (tagThenTag order)) :=
  limit_ok.mp (tagThenTag__limit order)

theorem tagThenSwitch__limit (order : Order) (most : Int) :
    limit table "tagThenSwitch" [encode order, encode most] = .ok (encode (tagThenSwitch order most)) := by
  translation_call tagThenSwitch__ast [tagThenSwitch__ast, tagThenSwitch]

theorem tagThenSwitch__correct (order : Order) (most : Int) :
    Returns table "tagThenSwitch" [encode order, encode most] (encode (tagThenSwitch order most)) :=
  limit_ok.mp (tagThenSwitch__limit order most)

theorem payloadInTag__limit (order : Order) (now : Int) :
    limit table "payloadInTag" [encode order, encode now] = .ok (encode (payloadInTag order now)) := by
  translation_call payloadInTag__ast [payloadInTag__ast, payloadInTag]

theorem payloadInTag__correct (order : Order) (now : Int) :
    Returns table "payloadInTag" [encode order, encode now] (encode (payloadInTag order now)) :=
  limit_ok.mp (payloadInTag__limit order now)

theorem findOrder__limit (order : Order) (least : Int) :
    limit table "findOrder" [encode order, encode least] = .ok (encode (findOrder order least)) := by
  translation_call findOrder__ast [findOrder__ast, findOrder]

theorem findOrder__correct (order : Order) (least : Int) :
    Returns table "findOrder" [encode order, encode least] (encode (findOrder order least)) :=
  limit_ok.mp (findOrder__limit order least)

theorem noOrder__limit (order : Order) (least : Int) :
    limit table "noOrder" [encode order, encode least] = .ok (encode (noOrder order least)) := by
  translation_call noOrder__ast [noOrder__ast, noOrder, findOrder__limit]

theorem noOrder__correct (order : Order) (least : Int) :
    Returns table "noOrder" [encode order, encode least] (encode (noOrder order least)) :=
  limit_ok.mp (noOrder__limit order least)

theorem hasOrder__limit (order : Order) (least : Int) :
    limit table "hasOrder" [encode order, encode least] = .ok (encode (hasOrder order least)) := by
  translation_call hasOrder__ast [hasOrder__ast, hasOrder, findOrder__limit]

theorem hasOrder__correct (order : Order) (least : Int) :
    Returns table "hasOrder" [encode order, encode least] (encode (hasOrder order least)) :=
  limit_ok.mp (hasOrder__limit order least)

theorem noOrderAnd__limit (order : Order) (least : Int) (other : Bool) :
    limit table "noOrderAnd" [encode order, encode least, encode other] = .ok (encode (noOrderAnd order least other)) := by
  translation_call noOrderAnd__ast [noOrderAnd__ast, noOrderAnd, findOrder__limit]

theorem noOrderAnd__correct (order : Order) (least : Int) (other : Bool) :
    Returns table "noOrderAnd" [encode order, encode least, encode other] (encode (noOrderAnd order least other)) :=
  limit_ok.mp (noOrderAnd__limit order least other)

theorem addRank__limit (ranks : List Int) (order : Order) :
    limit table "addRank" [encode ranks, encode order] = .ok (encode (addRank ranks order)) := by
  translation_call addRank__ast [addRank__ast, addRank]

theorem addRank__correct (ranks : List Int) (order : Order) :
    Returns table "addRank" [encode ranks, encode order] (encode (addRank ranks order)) :=
  limit_ok.mp (addRank__limit ranks order)

theorem loopFromEmpty__limit (orders : List Order) :
    limit table "loopFromEmpty" [encode orders] = .ok (encode (loopFromEmpty orders)) := by
  translation_call loopFromEmpty__ast [loopFromEmpty__ast, loopFromEmpty, addRank__limit]

theorem loopFromEmpty__correct (orders : List Order) :
    Returns table "loopFromEmpty" [encode orders] (encode (loopFromEmpty orders)) :=
  limit_ok.mp (loopFromEmpty__limit orders)

theorem higher__limit (best : Option Int) (order : Order) :
    limit table "higher" [encode best, encode order] = .ok (encode (higher best order)) := by
  cases best <;> translation_call higher__ast [higher__ast, higher]

theorem higher__correct (best : Option Int) (order : Order) :
    Returns table "higher" [encode best, encode order] (encode (higher best order)) :=
  limit_ok.mp (higher__limit best order)

theorem loopFromNull__limit (orders : List Order) :
    limit table "loopFromNull" [encode orders] = .ok (encode (loopFromNull orders)) := by
  translation_call loopFromNull__ast [loopFromNull__ast, loopFromNull, higher__limit]

theorem loopFromNull__correct (orders : List Order) :
    Returns table "loopFromNull" [encode orders] (encode (loopFromNull orders)) :=
  limit_ok.mp (loopFromNull__limit orders)

theorem addOrder__limit (kept : List Order) (order : Order) :
    limit table "addOrder" [encode kept, encode order] = .ok (encode (addOrder kept order)) := by
  translation_call addOrder__ast [addOrder__ast, addOrder]

theorem addOrder__correct (kept : List Order) (order : Order) :
    Returns table "addOrder" [encode kept, encode order] (encode (addOrder kept order)) :=
  limit_ok.mp (addOrder__limit kept order)

theorem loopThenLength__limit (orders : List Order) :
    limit table "loopThenLength" [encode orders] = .ok (encode (loopThenLength orders)) := by
  translation_call loopThenLength__ast [loopThenLength__ast, loopThenLength, addOrder__limit]

theorem loopThenLength__correct (orders : List Order) :
    Returns table "loopThenLength" [encode orders] (encode (loopThenLength orders)) :=
  limit_ok.mp (loopThenLength__limit orders)

theorem reduceFromEmpty__limit (orders : List Order) :
    limit table "reduceFromEmpty" [encode orders] = .ok (encode (reduceFromEmpty orders)) := by
  translation_call reduceFromEmpty__ast [reduceFromEmpty__ast, reduceFromEmpty, addRank__limit]

theorem reduceFromEmpty__correct (orders : List Order) :
    Returns table "reduceFromEmpty" [encode orders] (encode (reduceFromEmpty orders)) :=
  limit_ok.mp (reduceFromEmpty__limit orders)

theorem twoLoops__limit (orders : List Order) :
    limit table "twoLoops" [encode orders] = .ok (encode (twoLoops orders)) := by
  translation_call twoLoops__ast [twoLoops__ast, twoLoops, addRank__limit, higher__limit, ← twoLoops__loop1.encode__mk]

theorem twoLoops__correct (orders : List Order) :
    Returns table "twoLoops" [encode orders] (encode (twoLoops orders)) :=
  limit_ok.mp (twoLoops__limit orders)

theorem countFrom__limit (first : Order) (others : List Order) :
    limit table "countFrom" [encode first, encode others] = .ok (encode (countFrom first others)) := by
  translation_call countFrom__ast [countFrom__ast, countFrom]

theorem countFrom__correct (first : Order) (others : List Order) :
    Returns table "countFrom" [encode first, encode others] (encode (countFrom first others)) :=
  limit_ok.mp (countFrom__limit first others)

theorem headAndTail__limit (orders : List Order) :
    limit table "headAndTail" [encode orders] = .ok (encode (headAndTail orders)) := by
  translation_call headAndTail__ast [headAndTail__ast, headAndTail, countFrom__limit]

theorem headAndTail__correct (orders : List Order) :
    Returns table "headAndTail" [encode orders] (encode (headAndTail orders)) :=
  limit_ok.mp (headAndTail__limit orders)

theorem headAndTailPlus__limit (orders : List Order) (extra : Int) :
    limit table "headAndTailPlus" [encode orders, encode extra] = .ok (encode (headAndTailPlus orders extra)) := by
  translation_call headAndTailPlus__ast [headAndTailPlus__ast, headAndTailPlus, countFrom__limit]

theorem headAndTailPlus__correct (orders : List Order) (extra : Int) :
    Returns table "headAndTailPlus" [encode orders, encode extra] (encode (headAndTailPlus orders extra)) :=
  limit_ok.mp (headAndTailPlus__limit orders extra)

end Acceptance.Patterns
