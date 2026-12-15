import Semantics.Attr

/-!
The meaning of the phase 1 subset: runtime values, the AST, and a total interpreter.

Every value in a proof stays in `encode x` form: the lemmas below are stated over `encode`, so
`simp` never has to unfold an encoded record before a callee's correctness theorem can match it.
-/

namespace Semantics

inductive Value where
  | int (n : Int)
  | bool (b : Bool)
  | record (fields : List (String × Value))
  | array (items : List Value)
  deriving Repr, Inhabited

inductive BinOp where
  | add | sub | mul | lt | le | gt | ge | eq | ne
  deriving Repr, DecidableEq

inductive Expr where
  | int (n : Int)
  | var (x : String)
  | bin (op : BinOp) (a b : Expr)
  | ite (c t e : Expr)
  | let_ (x : String) (v body : Expr)
  | record (fields : List (String × Expr))
  | field (r : Expr) (name : String)
  | call (f : String) (args : List Expr)
  | foldl (xs init : Expr) (acc item : String) (body : Expr)
  deriving Repr, Inhabited

abbrev Env := List (String × Value)
abbrev Result := Except String Value
abbrev Calls := String → List Value → Result

def lookup (env : List (String × Value)) (x : String) : Result :=
  match env.lookup x with
  | some v => .ok v
  | none => .error s!"unbound {x}"

def getField : Value → String → Result
  | .record fs, name => lookup fs name
  | _, _ => .error "type error in field access"

def binop : BinOp → Value → Value → Result
  | .add, .int a, .int b => .ok (.int (a + b))
  | .sub, .int a, .int b => .ok (.int (a - b))
  | .mul, .int a, .int b => .ok (.int (a * b))
  | .lt, .int a, .int b => .ok (.bool (decide (a < b)))
  | .le, .int a, .int b => .ok (.bool (decide (a ≤ b)))
  | .gt, .int a, .int b => .ok (.bool (decide (a > b)))
  | .ge, .int a, .int b => .ok (.bool (decide (a ≥ b)))
  | .eq, .int a, .int b => .ok (.bool (decide (a = b)))
  | .ne, .int a, .int b => .ok (.bool (decide (a ≠ b)))
  | _, _, _ => .error "type error in binop"

/-- The branch an `if` takes. Branches are thunks, so only the chosen one is evaluated. -/
def choose : Value → (Unit → Result) → (Unit → Result) → Result
  | .bool true, t, _ => t ()
  | .bool false, _, e => e ()
  | _, _, _ => .error "type error in if"

mutual
def eval (calls : Calls) : Expr → Env → Result
  | .int n, _ => .ok (.int n)
  | .var x, env => lookup env x
  | .bin op a b, env => do binop op (← eval calls a env) (← eval calls b env)
  | .ite c t e, env => do choose (← eval calls c env) (fun _ => eval calls t env) (fun _ => eval calls e env)
  | .let_ x v body, env => do eval calls body ((x, ← eval calls v env) :: env)
  | .record fs, env => do pure (.record (← evalFields calls fs env))
  | .field r name, env => do getField (← eval calls r env) name
  | .call f args, env => do calls f (← evalArgs calls args env)
  | .foldl xs init acc item body, env => do
      match ← eval calls xs env with
      | .array vs => vs.foldlM (fun a v => eval calls body ((item, v) :: (acc, a) :: env)) (← eval calls init env)
      | _ => throw "type error in fold"
def evalFields (calls : Calls) : List (String × Expr) → Env → Except String (List (String × Value))
  | [], _ => .ok []
  | (n, e) :: rest, env => do pure ((n, ← eval calls e env) :: (← evalFields calls rest env))
def evalArgs (calls : Calls) : List Expr → Env → Except String (List Value)
  | [], _ => .ok []
  | e :: rest, env => do pure ((← eval calls e env) :: (← evalArgs calls rest env))
end

structure FunDecl where
  name : String
  params : List String
  body : Expr

def noCalls : Calls := fun f _ => .error s!"unknown function {f}"

/-- Adds one function to the functions it may call. Calls reach only functions added earlier,
so recursion cannot be expressed and every evaluation terminates. -/
def extend (rest : Calls) (d : FunDecl) : Calls := fun f args =>
  if f == d.name then
    if args.length == d.params.length then eval rest d.body (d.params.zip args) else .error "arity"
  else rest f args

class Encode (α : Type) where
  encode : α → Value
export Encode (encode)

instance : Encode Int := ⟨.int⟩
instance : Encode Bool := ⟨.bool⟩
instance [Encode α] : Encode (List α) := ⟨fun xs => .array (xs.map encode)⟩

attribute [translation_simp] eval evalFields evalArgs lookup List.lookup bind Except.bind pure Except.pure

@[translation_simp] theorem encode_bool (b : Bool) : encode b = .bool b := rfl
@[translation_simp] theorem encode_list [Encode α] (xs : List α) : encode xs = .array (xs.map encode) := rfl
@[translation_simp] theorem encode_intLit (n : Int) : (Value.int n) = encode n := rfl
@[translation_simp] theorem binop_add (a b : Int) : binop .add (encode a) (encode b) = .ok (encode (a + b)) := rfl
@[translation_simp] theorem binop_sub (a b : Int) : binop .sub (encode a) (encode b) = .ok (encode (a - b)) := rfl
@[translation_simp] theorem binop_mul (a b : Int) : binop .mul (encode a) (encode b) = .ok (encode (a * b)) := rfl
@[translation_simp] theorem binop_lt (a b : Int) : binop .lt (encode a) (encode b) = .ok (encode (decide (a < b))) := rfl
@[translation_simp] theorem binop_le (a b : Int) : binop .le (encode a) (encode b) = .ok (encode (decide (a ≤ b))) := rfl
@[translation_simp] theorem binop_gt (a b : Int) : binop .gt (encode a) (encode b) = .ok (encode (decide (a > b))) := rfl
@[translation_simp] theorem binop_ge (a b : Int) : binop .ge (encode a) (encode b) = .ok (encode (decide (a ≥ b))) := rfl
@[translation_simp] theorem binop_eq (a b : Int) : binop .eq (encode a) (encode b) = .ok (encode (decide (a = b))) := rfl
@[translation_simp] theorem binop_ne (a b : Int) : binop .ne (encode a) (encode b) = .ok (encode (decide (a ≠ b))) := rfl

@[translation_simp] theorem choose_decide (p : Prop) [Decidable p] (t e : Unit → Result) :
    choose (.bool (decide p)) t e = if p then t () else e () := by
  by_cases h : p <;> simp [choose, h]

@[translation_simp] theorem choose_true (t e : Unit → Result) : choose (.bool true) t e = t () := rfl
@[translation_simp] theorem choose_false (t e : Unit → Result) : choose (.bool false) t e = e () := rfl
@[translation_simp] theorem getField_record (fs : List (String × Value)) (n : String) :
    getField (.record fs) n = lookup fs n := rfl
@[translation_simp] theorem ite_encode {α : Type} [Encode α] (p : Prop) [Decidable p] (a b : α) :
    (if p then encode a else encode b) = encode (if p then a else b) := by
  split <;> rfl
@[translation_simp] theorem ite_ok (p : Prop) [Decidable p] (a b : Value) :
    (if p then (Except.ok a : Result) else Except.ok b) = Except.ok (if p then a else b) := by
  split <;> rfl

/-- A fold over encoded values agrees with `List.foldl` when its step agrees on every pair. -/
theorem foldlM_encode {α β : Type} [Encode α] [Encode β] (f : Value → Value → Result) (g : β → α → β)
    (h : ∀ b a, f (encode b) (encode a) = .ok (encode (g b a))) :
    ∀ (xs : List α) (b : β), (xs.map encode).foldlM f (encode b) = .ok (encode (xs.foldl g b)) := by
  intro xs
  induction xs with
  | nil => intro b; rfl
  | cons x xs ih => intro b; simp only [List.map, List.foldlM, h, bind, Except.bind, List.foldl]; exact ih _

end Semantics
