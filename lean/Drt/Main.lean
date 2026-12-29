import Drt.Eval

/-!
`drt-eval <import.ast.json>... <module.ast.json>`: the module's AST file last, the AST files of the modules it
imports before it in dependency order; their functions make one call table. Reads one request per stdin line and
writes one reply line per request, `{"ok":<value>}` or `{"error":"<message>"}`. A request
`{"function", "args", "then": [[args]…]}` applies the function value the call returns to each argument list and
replies with the list of results. Exit 0 at end of input, 2 on a usage or load error, 3 when an argument is not a
value of its parameter's type, with the function, parameter and reason on stderr.
-/

def Drt.main (args : List String) : IO UInt32 := do
  if args.isEmpty then
    IO.eprintln "usage: drt-eval <import.ast.json>... <module.ast.json>"
    IO.eprintln "drt-eval: expected at least one argument"
    return 2
  match ← (args.mapM fun (path : String) => Ast.Module.load path).toBaseIO with
  | .error e =>
    IO.eprintln s!"drt-eval: {e}"
    return 2
  | .ok modules => Drt.serve modules (← IO.getStdin) (← IO.getStdout)
