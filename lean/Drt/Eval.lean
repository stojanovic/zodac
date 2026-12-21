import Ast.Json
import Codec.Value
import Drt.Check

/-! Answers one DRT request line by running `eval` through the call table the equivalence theorems use. -/

namespace Drt

open Lean (Json)
open Semantics (Value)

/-- The call depth DRT allows: a call this many frames deep fails as Node's `RangeError` does. -/
def callDepth : Nat := 10000

/-- The functions of `modules`, concatenated in order, as the generated `table` lists them: the module last, its
imports before it in dependency order. -/
def table (modules : List Ast.Module) : Semantics.Table := modules.flatMap (·.functions.map (·.toFunDecl))

def calls (modules : List Ast.Module) : Semantics.Calls := Semantics.run callDepth (table modules)

/-- The modules a drt-eval run answers from, with their call table built once for every request. -/
structure Program where
  modules : List Ast.Module
  functions : Semantics.Table
  calls : Semantics.Calls

def Program.of (modules : List Ast.Module) : Program :=
  let functions := table modules
  { modules, functions, calls := Semantics.run callDepth functions }

/-- A request: call `function` with `args`, then, with `applyTo`, apply the function value it returns to each
argument list in order. -/
private structure Request (α : Type) where
  function : String
  args : List α
  applyTo : Option (List (List α))

private def request (line : String) : Except String (Request Json) := do
  let j ← Json.parse line
  let .obj kvs := j | throw "expected an object"
  let function ← (← j.getObjVal? "function").getStr?
  let args ← (← j.getObjVal? "args").getArr?
  let applyTo ← match j.getObjVal? "then" with
    | .ok lists => do pure (some (← (← lists.getArr?).toList.mapM fun l => do pure (← l.getArr?).toList))
    | .error _ => pure none
  unless kvs.toList.length == if applyTo.isSome then 3 else 2 do
    throw "expected only the keys function, args and then"
  return { function, args := args.toList, applyTo }

private def decodeRequest (r : Request Json) : Except String (Request Value) := do
  return { function := r.function, args := ← r.args.mapM Codec.fromJson,
           applyTo := ← r.applyTo.mapM (·.mapM (·.mapM Codec.fromJson)) }

private def reply (key : String) (value : Json) : String := (Json.mkObj [(key, value)]).compress

private def outcome : Except String Json → String
  | .ok value => reply "ok" value
  | .error message => reply "error" (.str message)

/-- An unknown function or a wrong argument count is left to the call table, which answers it as an error reply. -/
def checkArgs (p : Program) (function : String) (args : List Value) : Except String Unit := do
  -- The table answers a name with its first function, so the check reads that one too, in the types its module sees.
  let some (m, f) := p.modules.findSome? fun m => (m.functions.find? (·.name == function)).map (m, ·) | pure ()
  unless f.params.length == args.length do return
  let scope : Scope :=
    { types := m.imports.flatMap (·.types) ++ m.types, calls := p.calls, functions := p.functions }
  for (p, a) in f.params.zip args do
    (conforms scope p.type a).mapError (s!"{function}: parameter {p.name}: {·}")

/-- Each application of the returned function value starts with the full call depth, as each call Node makes
from the top level starts with an empty stack. -/
private def evalRequest (calls : Semantics.Calls) (r : Request Value) : Semantics.Result := do
  let v ← calls r.function r.args
  let some lists := r.applyTo | pure v
  let .closure .. := v | throw "type error in apply"
  return .array (← lists.mapM (Semantics.applyValue calls v))

/-- `.ok` is the reply line. `.error` means an argument is not a value of its parameter's type: the Node side
generated it wrongly, so no reply is compared and the caller stops the run. -/
def answer (p : Program) (line : String) : Except String String :=
  match (request line).mapError (s!"bad request: {·}") >>= decodeRequest with
  | .error message => pure (outcome (.error message))
  | .ok r => do
    checkArgs p r.function r.args
    pure (outcome (evalRequest p.calls r >>= Codec.toJson))

/-- Answers each stdin line until end of input and returns the exit code: 0, or 3 on the first argument that
is not a value of its parameter's type. That one is reported on stderr, since Node fails the run on a non-zero
exit but would compare an error reply. -/
partial def serve (modules : List Ast.Module) (stdin stdout : IO.FS.Stream) : IO UInt32 :=
  loop (Program.of modules)
where
  loop (p : Program) : IO UInt32 := do
    let line ← stdin.getLine
    -- `getLine` returns "" only at end of input; an empty line still carries its newline.
    if line.isEmpty then return 0
    if line.toList.all Char.isWhitespace then return ← loop p
    match answer p line with
    | .ok reply =>
      stdout.putStrLn reply
      stdout.flush
      loop p
    | .error message =>
      IO.eprintln s!"drt-eval: {message}"
      return 3

end Drt
