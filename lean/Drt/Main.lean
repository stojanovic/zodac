import Drt.Eval

/-!
`drt-eval <ast.json>`: reads one request per stdin line and writes one reply line per request,
`{"ok":<value>}` or `{"error":"<message>"}`. Exit 0 at end of input, 2 on a usage or load error,
3 when an argument is not a value of its parameter's type, with the function, parameter and reason on stderr.
-/

def main (args : List String) : IO UInt32 := do
  let [astPath] := args
    | IO.eprintln "usage: drt-eval <ast.json>"
      IO.eprintln "drt-eval: expected exactly one argument"
      return 2
  match ← (Ast.Module.load astPath).toBaseIO with
  | .error e =>
    IO.eprintln s!"drt-eval: {e}"
    return 2
  | .ok m => Drt.serve m (← IO.getStdin) (← IO.getStdout)
