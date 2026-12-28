/-! Types as the translator writes them, with fields that are words Lean keeps for itself. `FieldsByHand` states properties
about them. -/

namespace PropertyFixtures.Fields

structure Span where
  «from» : Int
  «until» : Option Int

inductive Rule where
  | always
  | timed («until» : Int)

inductive Cover where
  | «in-progress»
  | done

structure Row where
  «until» : Int
  cover : Cover

inductive Window where
  | always
  | between («until» «end» : Int)

/-- The fields of a window in another order. -/
structure Slot where
  «end» : Int
  «until» : Int

inductive Plan where
  | weekly («repeat» : Int)

def length : Window → Int
  | .always => 0
  | .between a b => b - a

/-- A fixed value of the same name as a field. -/
inductive Mark where
  | «until»
  | other

/-- A field no TypeScript name gives. -/
structure Grants where
  «from:all» : Bool

end PropertyFixtures.Fields
