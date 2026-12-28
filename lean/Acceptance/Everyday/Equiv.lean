-- Generated from Acceptance/Everyday.ast.json by `lake exe translate`. Do not edit.
import Acceptance.Everyday

namespace Acceptance.Everyday

open Semantics

theorem withValue__limit (stock : Stock) (value : Int) :
    limit table "withValue" [encode stock, encode value] = .ok (encode (withValue stock value)) := by
  cases stock <;> translation_call withValue__ast [withValue__ast, withValue]

theorem withValue__correct (stock : Stock) (value : Int) :
    Returns table "withValue" [encode stock, encode value] (encode (withValue stock value)) :=
  limit_ok.mp (withValue__limit stock value)

theorem pack__limit (packed : Packed) (crate : Crate) (order : Stock) :
    limit table "pack" [encode packed, encode crate, encode order] = .ok (encode (pack packed crate order)) := by
  cases order <;> translation_call pack__ast [pack__ast, pack, withValue__limit]

theorem pack__correct (packed : Packed) (crate : Crate) (order : Stock) :
    Returns table "pack" [encode packed, encode crate, encode order] (encode (pack packed crate order)) :=
  limit_ok.mp (pack__limit packed crate order)

theorem weight__limit (params : Crate) :
    limit table "weight" [encode params] = .ok (encode (weight params)) := by
  translation_call weight__ast [weight__ast, weight]

theorem weight__correct (params : Crate) :
    Returns table "weight" [encode params] (encode (weight params)) :=
  limit_ok.mp (weight__limit params)

theorem openWeights__limit (crates : List Crate) :
    limit table "openWeights" [encode crates] = .ok (encode (openWeights crates)) := by
  translation_call openWeights__ast [openWeights__ast, openWeights]

theorem openWeights__correct (crates : List Crate) :
    Returns table "openWeights" [encode crates] (encode (openWeights crates)) :=
  limit_ok.mp (openWeights__limit crates)

theorem counted__limit (crates : List Crate) :
    limit table "counted" [encode crates] = .ok (encode (counted crates)) := by
  translation_call counted__ast [counted__ast, counted, ← counted__loop1.encode__mk]

theorem counted__correct (crates : List Crate) :
    Returns table "counted" [encode crates] (encode (counted crates)) :=
  limit_ok.mp (counted__limit crates)

theorem largest__limit (ns : List Int) :
    limit table "largest" [encode ns] = .ok (encode (largest ns)) := by
  translation_call largest__ast [largest__ast, largest]

theorem largest__correct (ns : List Int) :
    Returns table "largest" [encode ns] (encode (largest ns)) :=
  limit_ok.mp (largest__limit ns)

theorem scaled__limit (n : Int) :
    limit table "scaled" [encode n] = .ok (encode (scaled n)) := by
  translation_call scaled__ast [scaled__ast, scaled]

theorem scaled__correct (n : Int) :
    Returns table "scaled" [encode n] (encode (scaled n)) :=
  limit_ok.mp (scaled__limit n)

theorem reopened__limit (crate : Crate) (states : List State) :
    limit table "reopened" [encode crate, encode states] = .ok (encode (reopened crate states)) := by
  translation_call reopened__ast [reopened__ast, reopened]

theorem reopened__correct (crate : Crate) (states : List State) :
    Returns table "reopened" [encode crate, encode states] (encode (reopened crate states)) :=
  limit_ok.mp (reopened__limit crate states)

end Acceptance.Everyday
