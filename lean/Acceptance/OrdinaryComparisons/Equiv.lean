-- Generated from Acceptance/OrdinaryComparisons.ast.json by `lake exe translate`. Do not edit.
import Acceptance.OrdinaryComparisons

namespace Acceptance.OrdinaryComparisons

open Semantics

theorem allows__limit (spot : Spot) (room : RoomId) :
    limit table "allows" [encode spot, encode room] = .ok (encode (allows spot room)) := by
  cases spot <;> translation_call allows__ast [allows__ast, allows]

theorem allows__correct (spot : Spot) (room : RoomId) :
    Returns table "allows" [encode spot, encode room] (encode (allows spot room)) :=
  limit_ok.mp (allows__limit spot room)

theorem allowsEither__limit (spot : Spot) (room : RoomId) :
    limit table "allowsEither" [encode spot, encode room] = .ok (encode (allowsEither spot room)) := by
  cases spot <;> translation_call allowsEither__ast [allowsEither__ast, allowsEither]

theorem allowsEither__correct (spot : Spot) (room : RoomId) :
    Returns table "allowsEither" [encode spot, encode room] (encode (allowsEither spot room)) :=
  limit_ok.mp (allowsEither__limit spot room)

theorem allowsMaybe__limit (spot : Option Spot) (room : RoomId) :
    limit table "allowsMaybe" [encode spot, encode room] = .ok (encode (allowsMaybe spot room)) := by
  cases spot <;> translation_call allowsMaybe__ast [allowsMaybe__ast, allowsMaybe]

theorem allowsMaybe__correct (spot : Option Spot) (room : RoomId) :
    Returns table "allowsMaybe" [encode spot, encode room] (encode (allowsMaybe spot room)) :=
  limit_ok.mp (allowsMaybe__limit spot room)

theorem bedsLeft__limit (place : Place) (taken : Int) :
    limit table "bedsLeft" [encode place, encode taken] = .ok (encode (bedsLeft place taken)) := by
  cases place <;> translation_call bedsLeft__ast [bedsLeft__ast, bedsLeft]

theorem bedsLeft__correct (place : Place) (taken : Int) :
    Returns table "bedsLeft" [encode place, encode taken] (encode (bedsLeft place taken)) :=
  limit_ok.mp (bedsLeft__limit place taken)

theorem plotsLeft__limit (place : Place) :
    limit table "plotsLeft" [encode place] = .ok (encode (plotsLeft place)) := by
  cases place <;> translation_call plotsLeft__ast [plotsLeft__ast, plotsLeft]

theorem plotsLeft__correct (place : Place) :
    Returns table "plotsLeft" [encode place] (encode (plotsLeft place)) :=
  limit_ok.mp (plotsLeft__limit place)

theorem isRoomy__limit (place : Place) (room : RoomId) (least : Int) :
    limit table "isRoomy" [encode place, encode room, encode least] = .ok (encode (isRoomy place room least)) := by
  cases place <;> translation_call isRoomy__ast [isRoomy__ast, isRoomy]

theorem isRoomy__correct (place : Place) (room : RoomId) (least : Int) :
    Returns table "isRoomy" [encode place, encode room, encode least] (encode (isRoomy place room least)) :=
  limit_ok.mp (isRoomy__limit place room least)

theorem accessRank__limit (access : Access) :
    limit table "accessRank" [encode access] = .ok (encode (accessRank access)) := by
  translation_call accessRank__ast [accessRank__ast, accessRank]

theorem accessRank__correct (access : Access) :
    Returns table "accessRank" [encode access] (encode (accessRank access)) :=
  limit_ok.mp (accessRank__limit access)

theorem chainLength__limit (chain : Chain) :
    limit table "chainLength" [encode chain] = .ok (encode (chainLength chain)) := by
  induction chain <;> translation_call chainLength__ast [chainLength__ast, chainLength]

theorem chainLength__correct (chain : Chain) :
    Returns table "chainLength" [encode chain] (encode (chainLength chain)) :=
  limit_ok.mp (chainLength__limit chain)

theorem scaledBeds__limit (place : Place) (factors : List Int) :
    limit table "scaledBeds" [encode place, encode factors] = .ok (encode (scaledBeds place factors)) := by
  cases place <;> translation_call scaledBeds__ast [scaledBeds__ast, scaledBeds]

theorem scaledBeds__correct (place : Place) (factors : List Int) :
    Returns table "scaledBeds" [encode place, encode factors] (encode (scaledBeds place factors)) :=
  limit_ok.mp (scaledBeds__limit place factors)

theorem failure__limit (result : Except Int Int) :
    limit table "failure" [encode result] = .ok (encode (failure result)) := by
  cases result <;> translation_call failure__ast [failure__ast, failure]

theorem failure__correct (result : Except Int Int) :
    Returns table "failure" [encode result] (encode (failure result)) :=
  limit_ok.mp (failure__limit result)

theorem isFull__limit (access : Option Access) :
    limit table "isFull" [encode access] = .ok (encode (isFull access)) := by
  cases access <;> translation_call isFull__ast [isFull__ast, isFull]

theorem isFull__correct (access : Option Access) :
    Returns table "isFull" [encode access] (encode (isFull access)) :=
  limit_ok.mp (isFull__limit access)

theorem rankOrZero__limit (access : Option Access) :
    limit table "rankOrZero" [encode access] = .ok (encode (rankOrZero access)) := by
  translation_call rankOrZero__ast [rankOrZero__ast, rankOrZero, accessRank__limit]

theorem rankOrZero__correct (access : Option Access) :
    Returns table "rankOrZero" [encode access] (encode (rankOrZero access)) :=
  limit_ok.mp (rankOrZero__limit access)

theorem sameRoom__limit (first : Option RoomId) (second : Option RoomId) :
    limit table "sameRoom" [encode first, encode second] = .ok (encode (sameRoom first second)) := by
  cases first <;> cases second <;> translation_call sameRoom__ast [sameRoom__ast, sameRoom]

theorem sameRoom__correct (first : Option RoomId) (second : Option RoomId) :
    Returns table "sameRoom" [encode first, encode second] (encode (sameRoom first second)) :=
  limit_ok.mp (sameRoom__limit first second)

theorem nextNight__limit (night : Option Int) (wanted : Int) :
    limit table "nextNight" [encode night, encode wanted] = .ok (encode (nextNight night wanted)) := by
  cases night <;> translation_call nextNight__ast [nextNight__ast, nextNight]

theorem nextNight__correct (night : Option Int) (wanted : Int) :
    Returns table "nextNight" [encode night, encode wanted] (encode (nextNight night wanted)) :=
  limit_ok.mp (nextNight__limit night wanted)

theorem isHere__limit (stay : Stay) (room : RoomId) (isOpen : Option Bool) :
    limit table "isHere" [encode stay, encode room, encode isOpen] = .ok (encode (isHere stay room isOpen)) := by
  cases isOpen <;> translation_call isHere__ast [isHere__ast, isHere]

theorem isHere__correct (stay : Stay) (room : RoomId) (isOpen : Option Bool) :
    Returns table "isHere" [encode stay, encode room, encode isOpen] (encode (isHere stay room isOpen)) :=
  limit_ok.mp (isHere__limit stay room isOpen)

theorem dayPrice__limit (access : Option Access) (nights : Option Int) (amount : Int) :
    limit table "dayPrice" [encode access, encode nights, encode amount] = .ok (encode (dayPrice access nights amount)) := by
  cases access <;> cases nights <;> translation_call dayPrice__ast [dayPrice__ast, dayPrice]

theorem dayPrice__correct (access : Option Access) (nights : Option Int) (amount : Int) :
    Returns table "dayPrice" [encode access, encode nights, encode amount] (encode (dayPrice access nights amount)) :=
  limit_ok.mp (dayPrice__limit access nights amount)

theorem hasFull__limit (accesses : List (Option Access)) :
    limit table "hasFull" [encode accesses] = .ok (encode (hasFull accesses)) := by
  translation_call hasFull__ast [hasFull__ast, hasFull]

theorem hasFull__correct (accesses : List (Option Access)) :
    Returns table "hasFull" [encode accesses] (encode (hasFull accesses)) :=
  limit_ok.mp (hasFull__limit accesses)

theorem countUnknown__limit (accesses : List (Option Access)) (access : Option Access) :
    limit table "countUnknown" [encode accesses, encode access] = .ok (encode (countUnknown accesses access)) := by
  cases access <;> translation_call countUnknown__ast [countUnknown__ast, countUnknown]

theorem countUnknown__correct (accesses : List (Option Access)) (access : Option Access) :
    Returns table "countUnknown" [encode accesses, encode access] (encode (countUnknown accesses access)) :=
  limit_ok.mp (countUnknown__limit accesses access)

theorem isMissing__limit (nights : List (Option Int)) (night : Option Int) (last : Int) :
    limit table "isMissing" [encode nights, encode night, encode last] = .ok (encode (isMissing nights night last)) := by
  cases night <;> translation_call isMissing__ast [isMissing__ast, isMissing]

theorem isMissing__correct (nights : List (Option Int)) (night : Option Int) (last : Int) :
    Returns table "isMissing" [encode nights, encode night, encode last] (encode (isMissing nights night last)) :=
  limit_ok.mp (isMissing__limit nights night last)

theorem untilOrNull__limit (stay : Stay) :
    limit table "untilOrNull" [encode stay] = .ok (encode (untilOrNull stay)) := by
  translation_call untilOrNull__ast [untilOrNull__ast, untilOrNull]

theorem untilOrNull__correct (stay : Stay) :
    Returns table "untilOrNull" [encode stay] (encode (untilOrNull stay)) :=
  limit_ok.mp (untilOrNull__limit stay)

theorem total__limit (stay : Stay) (nights : Int) :
    limit table "total" [encode stay, encode nights] = .ok (encode (total stay nights)) := by
  translation_call total__ast [total__ast, total]

theorem total__correct (stay : Stay) (nights : Int) :
    Returns table "total" [encode stay, encode nights] (encode (total stay nights)) :=
  limit_ok.mp (total__limit stay nights)

theorem share__limit (amount : Int) (basisPoints : Int) :
    limit table "share" [encode amount, encode basisPoints] = .ok (encode (share amount basisPoints)) := by
  translation_call share__ast [share__ast, share]

theorem share__correct (amount : Int) (basisPoints : Int) :
    Returns table "share" [encode amount, encode basisPoints] (encode (share amount basisPoints)) :=
  limit_ok.mp (share__limit amount basisPoints)

theorem minutes__limit (seconds : Int) :
    limit table "minutes" [encode seconds] = .ok (encode (minutes seconds)) := by
  translation_call minutes__ast [minutes__ast, minutes]

theorem minutes__correct (seconds : Int) :
    Returns table "minutes" [encode seconds] (encode (minutes seconds)) :=
  limit_ok.mp (minutes__limit seconds)

theorem extended__limit (stay : Stay) (nights : Int) :
    limit table "extended" [encode stay, encode nights] = .ok (encode (extended stay nights)) := by
  translation_call extended__ast [extended__ast, extended]

theorem extended__correct (stay : Stay) (nights : Int) :
    Returns table "extended" [encode stay, encode nights] (encode (extended stay nights)) :=
  limit_ok.mp (extended__limit stay nights)

theorem closedFor__limit (notice : Notice) (now : Int) :
    limit table "closedFor" [encode notice, encode now] = .ok (encode (closedFor notice now)) := by
  cases notice <;> translation_call closedFor__ast [closedFor__ast, closedFor]

theorem closedFor__correct (notice : Notice) (now : Int) :
    Returns table "closedFor" [encode notice, encode now] (encode (closedFor notice now)) :=
  limit_ok.mp (closedFor__limit notice now)

theorem closing__limit (start : Int) (days : Int) :
    limit table "closing" [encode start, encode days] = .ok (encode (closing start days)) := by
  translation_call closing__ast [closing__ast, closing]

theorem closing__correct (start : Int) (days : Int) :
    Returns table "closing" [encode start, encode days] (encode (closing start days)) :=
  limit_ok.mp (closing__limit start days)

end Acceptance.OrdinaryComparisons
