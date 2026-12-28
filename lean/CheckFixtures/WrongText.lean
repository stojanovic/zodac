import Semantics

/-! Translations of text that Lean accepts and that differ from the TypeScript `'open' | 'in-progress' | 'done'` or
`Brand<string, 'WorkerId'>`. `zero` ignores its argument, so its theorem holds whatever the type and its encoding are. -/

namespace CheckFixtures.WrongText

open Semantics

set_option hygiene false in
/-- `zero`, its table and its theorems over the type `State` of the namespace it stands in. -/
local macro "zero_over_state" : command =>
  `(def zero (_ : State) : Int := 0
    def zero__ast : FunDecl := { name := "zero", params := ["s"], body := .int 0 }
    def table : Table := [zero__ast]
    theorem zero__limit (s : State) : limit table "zero" [encode s] = .ok (encode (zero s)) := by
      translation_call zero__ast [zero__ast, zero]
    theorem zero__correct (s : State) : Returns table "zero" [encode s] (encode (zero s)) :=
      limit_ok.mp (zero__limit s))

namespace Right
inductive State where
  | «open»
  | «in-progress»
  | done
instance : Encode State := ⟨fun | .«open» => .str "open" | .«in-progress» => .str "in-progress" | .done => .str "done"⟩
zero_over_state
end Right

-- The names are right, and two of them encode as each other.
namespace Swapped
inductive State where
  | «open»
  | «in-progress»
  | done
instance : Encode State := ⟨fun | .«open» => .str "done" | .«in-progress» => .str "in-progress" | .done => .str "open"⟩
zero_over_state
end Swapped

-- The encoding is the Lean name with its quotes, and not the text.
namespace QuotedText
inductive State where
  | «open»
  | «in-progress»
  | done
instance : Encode State := ⟨fun | .«open» => .str "open" | .«in-progress» => .str "«in-progress»" | .done => .str "done"⟩
zero_over_state
end QuotedText

namespace MissingValue
inductive State where
  | «open»
  | done
instance : Encode State := ⟨fun | .«open» => .str "open" | .done => .str "done"⟩
zero_over_state
end MissingValue

namespace ExtraValue
inductive State where
  | «open»
  | «in-progress»
  | done
  | closed
instance : Encode State :=
  ⟨fun | .«open» => .str "open" | .«in-progress» => .str "in-progress" | .done => .str "done" | .closed => .str "closed"⟩
zero_over_state
end ExtraValue

namespace OtherOrder
inductive State where
  | done
  | «in-progress»
  | «open»
instance : Encode State := ⟨fun | .«open» => .str "open" | .«in-progress» => .str "in-progress" | .done => .str "done"⟩
zero_over_state
end OtherOrder

-- `done` holds a number the encoding drops, so one text stands for many values.
namespace WithArgument
inductive State where
  | «open»
  | «in-progress»
  | done (n : Int)
instance : Encode State := ⟨fun | .«open» => .str "open" | .«in-progress» => .str "in-progress" | .done _ => .str "done"⟩
zero_over_state
end WithArgument

-- `done` can only be built from a proof of `False`, so no theorem says anything about it.
namespace Unreachable
inductive State where
  | «open»
  | «in-progress»
  | done (never : False)
instance : Encode State := ⟨fun | .«open» => .str "open" | .«in-progress» => .str "in-progress" | .done _ => .str "done"⟩
zero_over_state
end Unreachable

namespace PlainString
abbrev State := String
zero_over_state
end PlainString

-- The type and its encoding are right, and the constant the table compares with holds another text.
namespace WrongConstant
inductive State where
  | «open»
  | «in-progress»
  | done
  deriving DecidableEq
instance : Encode State := ⟨fun | .«open» => .str "open" | .«in-progress» => .str "in-progress" | .done => .str "done"⟩
def State.text__open : String := "done"
def isOpen (s : State) : Bool := s = .done
def isOpen__ast : FunDecl :=
  { name := "isOpen", params := ["s"], body := .ite (.bin .eq (.var "s") (.str State.text__open)) (.bool true) (.bool false) }
def table : Table := [isOpen__ast]
theorem isOpen__limit (s : State) : limit table "isOpen" [encode s] = .ok (encode (isOpen s)) := by
  cases s <;> exact limit_call isOpen__ast rfl rfl rfl
theorem isOpen__correct (s : State) : Returns table "isOpen" [encode s] (encode (isOpen s)) :=
  limit_ok.mp (isOpen__limit s)
end WrongConstant

-- A branded id as a number: `State` stands for the brand here.
namespace NumberId
abbrev State := Int
zero_over_state
end NumberId

-- A plain id whose theorem encodes it through an instance of its own.
namespace OtherInstance
abbrev State := String
local instance (priority := high) shouting : Encode String := ⟨fun s => .str (s ++ "!")⟩
zero_over_state
end OtherInstance

end CheckFixtures.WrongText
