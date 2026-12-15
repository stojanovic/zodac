import Ast.Json
import Codec.Value
import Drt.Check

/-! Answers one DRT request line by running `eval` through the call table the equivalence theorems use. -/

namespace Drt

open Lean (Json)

def table (m : Ast.Module) : Semantics.Calls :=
  m.functions.foldl (fun calls f => Semantics.extend calls f.toFunDecl) Semantics.noCalls

private def request (line : String) : Except String (String × List Json) := do
  let j ← Json.parse line
  let .obj kvs := j | throw "expected an object"
  let function ← (← j.getObjVal? "function").getStr?
  let args ← (← j.getObjVal? "args").getArr?
  unless kvs.toList.length == 2 do throw "expected only the keys function and args"
  return (function, args.toList)

private def reply (key : String) (value : Json) : String := (Json.mkObj [(key, value)]).compress

private def outcome : Except String Json → String
  | .ok value => reply "ok" value
  | .error message => reply "error" (.str message)

/-- An unknown function or a wrong argument count is left to the call table, which answers it as an error reply. -/
def checkArgs (m : Ast.Module) (function : String) (args : List Semantics.Value) : Except String Unit := do
  -- The call table lets the last function of a name shadow the others, so the check reads that one too.
  let some f := m.functions.reverse.find? (·.name == function) | pure ()
  unless f.params.length == args.length do return
  let scope : Scope := { types := m.types, calls := table m }
  for (p, a) in f.params.zip args do
    (conforms scope p.type a).mapError (s!"{function}: parameter {p.name}: {·}")

/-- `.ok` is the reply line. `.error` means an argument is not a value of its parameter's type: the Node side
generated it wrongly, so no reply is compared and the caller stops the run. -/
def answer (m : Ast.Module) (line : String) : Except String String :=
  let decoded : Except String (String × List Semantics.Value) := do
    let (function, args) ← (request line).mapError (s!"bad request: {·}")
    return (function, ← args.mapM Codec.fromJson)
  match decoded with
  | .error message => pure (outcome (.error message))
  | .ok (function, args) => do
    checkArgs m function args
    pure (outcome (table m function args >>= Codec.toJson))

/-- Answers each stdin line until end of input and returns the exit code: 0, or 3 on the first argument that
is not a value of its parameter's type. That one is reported on stderr, since Node fails the run on a non-zero
exit but would compare an error reply. -/
partial def serve (m : Ast.Module) (stdin stdout : IO.FS.Stream) : IO UInt32 := do
  let line ← stdin.getLine
  -- `getLine` returns "" only at end of input; an empty line still carries its newline.
  if line.isEmpty then return 0
  if line.toList.all Char.isWhitespace then return ← serve m stdin stdout
  match answer m line with
  | .ok reply =>
    stdout.putStrLn reply
    stdout.flush
    serve m stdin stdout
  | .error message =>
    IO.eprintln s!"drt-eval: {message}"
    return 3

end Drt
