import Lean.Data.Json
import Codec.Value

/-! What a compiled property check calls at run time: readers from the codec's JSON to typed Lean values, and the
result of one input. `PropertyRun.Compile` builds a check from these for each theorem. -/

namespace PropertyRun

open Lean (Json)

abbrev Read (α : Type) := Json → Except String α

def readInt : Read Int := fun j =>
  match j with
  | .obj kvs => match kvs.toList with
    | [("$bigint", .str s)] => Ast.parseInt s
    | _ => throw s!"expected an int, got {j.compress}"
  | _ => throw s!"expected an int, got {j.compress}"

def readNat : Read Nat := fun j => do
  let n ← readInt j
  if n < 0 then throw s!"expected a natural number, got {n}" else pure n.toNat

def readBool : Read Bool := fun j => j.getBool?.mapError fun _ => s!"expected a boolean, got {j.compress}"

def readString : Read String := fun j => j.getStr?.mapError fun _ => s!"expected a string, got {j.compress}"

def readList {α : Type} (read : Read α) : Read (List α) := fun j =>
  match j with
  | .arr items => items.toList.mapM read
  | _ => throw s!"expected an array, got {j.compress}"

def readOption {α : Type} (read : Read α) : Read (Option α) := fun j =>
  match j with
  | .null => pure none
  | _ => some <$> read j

def readSubtype {α : Type} (p : α → Prop) [DecidablePred p] (read : Read α) : Read (Subtype p) := fun j => do
  let x ← read j
  if h : p x then pure ⟨x, h⟩ else throw s!"{j.compress} fails its brand's check"

def readField {α : Type} (read : Read α) (name : String) : Read α := fun j => do
  match j with
  | .obj _ => match j.getObjVal? name with
    | .ok x => (read x).mapError (s!"field {name}: {·}")
    | .error _ => throw s!"missing field {name}"
  | _ => throw s!"expected a record, got {j.compress}"

/-- `bind` with fixed types, so a reader is built without elaborating a monad instance. -/
def andThen {α β : Type} (x : Except String α) (k : α → Except String β) : Except String β :=
  match x with
  | .ok a => k a
  | .error e => .error e

/-- Fails on a key the type does not have, so a misspelled generator field is an error and not ignored. -/
def withKeys {α : Type} (names : List String) (read : Read α) : Read α := fun j =>
  match j with
  | .obj kvs => match kvs.toList.find? (fun (k, _) => !names.contains k) with
    | some (k, _) => throw s!"extra field {k}"
    | none => read j
  | _ => read j

/-- One variant of a union, or the next one when the tag differs. -/
def readVariant {α : Type} (key : String) (tag : Json) (read next : Read α) : Read α := fun j =>
  match j.getObjVal? key with
  | .ok found => if found == tag then read j else next j
  | .error _ => throw s!"missing tag field {key}"

def noVariant {α : Type} : Read α := fun j => throw s!"no variant has this tag: {j.compress}"

/-- One value of a fixed text type, or the next one when the text differs. -/
def readChoice {α : Type} (text : String) (value : α) (next : Read α) : Read α := fun j =>
  if j == .str text then .ok value else next j

def readExcept {ε α : Type} (error : Read ε) (value : Read α) : Read (Except ε α) :=
  readVariant "ok" (.bool true) (withKeys ["ok", "value"] fun j => .ok <$> readField value "value" j) <|
  readVariant "ok" (.bool false) (withKeys ["ok", "error"] fun j => .error <$> readField error "error" j) noVariant

def readEntry {α : Type} (value : Read α) : Read (Int × α) := withKeys ["key", "value"] fun j =>
  return (← readField readInt "key" j, ← readField value "value" j)

def readMap {α : Type} (value : Read α) : Read (List (Int × α)) := fun j => do
  let entries ← readList (readEntry value) j
  if (entries.zip entries.tail).all fun (a, b) => a.1 < b.1 then pure entries
  else throw "an ordered map's keys must increase"

def readArg {α : Type} (read : Read α) (args : Array Json) (index : Nat) : Except String α :=
  match args[index]? with
  | some j => (read j).mapError (s!"argument {index}: {·}")
  | none => throw s!"missing argument {index}"

/-- One conjunct of a conclusion that an input reached. Its two sides are rendered only when they are shown. -/
structure Leaf where
  index : Nat
  held : Bool
  sides : Unit → String

inductive Outcome where
  /-- The index of the first hypothesis the input does not meet. -/
  | notMet (hypothesis : Nat)
  /-- The conjuncts reached: none when a premise inside the conclusion guards every one and the input meets no premise. -/
  | checked (leaves : List Leaf)

abbrev Check := Array Json → Except String Outcome

def leaf (index : Nat) (held : Bool) (sides : Unit → String) : List Leaf :=
  [⟨index, held, sides⟩]

def showSides {α : Type} [Semantics.Encode α] (a b : α) : String :=
  let text (x : α) := match Codec.render (Semantics.encode x) with
    | .ok s => s
    | .error e => s!"<{e}>"
  s!"left {text a}, right {text b}"

end PropertyRun
