import Semantics.Attr

/-!
The meaning of the subset: runtime values, the AST, and a total interpreter.

Every value in a proof stays in `encode x` form: the lemmas below are stated over `encode`, so
`simp` never has to unfold an encoded record before a callee's correctness theorem can match it.
-/

namespace Semantics

inductive Value where
  | int (n : Int)
  | bool (b : Bool)
  | record (fields : List (String × Value))
  | array (items : List Value)
  | str (s : String)
  | null
  deriving Repr, Inhabited

inductive BinOp where
  | add | sub | mul | div | mod | lt | le | gt | ge | eq | ne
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
  | str (s : String)
  | null
  | bool (b : Bool)
  | and (a b : Expr)
  | or (a b : Expr)
  | not (a : Expr)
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

/-- JavaScript's `===` on the values the subset compares: integers, booleans, tags, and anything against `null`.
Records and arrays are never compared, so they have no answer. -/
def same : Value → Value → Option Bool
  | .int a, .int b => some (decide (a = b))
  | .bool a, .bool b => some (a == b)
  | .str a, .str b => some (a == b)
  | .null, .null => some true
  | .null, _ => some false
  | _, .null => some false
  | _, _ => none

def binop : BinOp → Value → Value → Result
  | .add, .int a, .int b => .ok (.int (a + b))
  | .sub, .int a, .int b => .ok (.int (a - b))
  | .mul, .int a, .int b => .ok (.int (a * b))
  -- JavaScript truncates toward zero; Lean's `/` and `%` on `Int` do not.
  | .div, .int a, .int b => if b = 0 then .error "division by zero" else .ok (.int (a.tdiv b))
  | .mod, .int a, .int b => if b = 0 then .error "division by zero" else .ok (.int (a.tmod b))
  | .eq, a, b => match same a b with
    | some r => .ok (.bool r)
    | none => .error "type error in binop"
  | .ne, a, b => match same a b with
    | some r => .ok (.bool !r)
    | none => .error "type error in binop"
  | .lt, .int a, .int b => .ok (.bool (decide (a < b)))
  | .le, .int a, .int b => .ok (.bool (decide (a ≤ b)))
  | .gt, .int a, .int b => .ok (.bool (decide (a > b)))
  | .ge, .int a, .int b => .ok (.bool (decide (a ≥ b)))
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
  | .str s, _ => .ok (.str s)
  | .null, _ => .ok .null
  | .bool b, _ => .ok (.bool b)
  -- `&&`, `||` and `!` go through `choose`, so the right operand runs only when JavaScript would run it.
  | .and a b, env => do choose (← eval calls a env) (fun _ => eval calls b env) (fun _ => pure (.bool false))
  | .or a b, env => do choose (← eval calls a env) (fun _ => pure (.bool true)) (fun _ => eval calls b env)
  | .not a, env => do choose (← eval calls a env) (fun _ => pure (.bool false)) (fun _ => pure (.bool true))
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
/-- A `T | null` value: JavaScript holds the value itself, or `null`. -/
instance [Encode α] : Encode (Option α) := ⟨fun | none => .null | some a => encode a⟩
/-- A checked brand is its base value at run time. -/
instance [Encode α] {p : α → Prop} : Encode (Subtype p) := ⟨fun x => encode x.val⟩
/-- `Result<T, E>` as the standard library builds it: `{ ok: true, value }` or `{ ok: false, error }`. -/
instance [Encode ε] [Encode α] : Encode (Except ε α) :=
  ⟨fun | .ok a => .record [("ok", .bool true), ("value", encode a)] | .error e => .record [("ok", .bool false), ("error", encode e)]⟩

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
@[translation_simp] theorem binop_ne (a b : Int) : binop .ne (encode a) (encode b) = .ok (encode (decide (a ≠ b))) := by
  simp [binop, same, encode]
@[translation_simp] theorem binop_div (a b : Int) (h : b ≠ 0) : binop .div (encode a) (encode b) = .ok (encode (a.tdiv b)) := by
  simp [binop, encode, h]
@[translation_simp] theorem binop_mod (a b : Int) (h : b ≠ 0) : binop .mod (encode a) (encode b) = .ok (encode (a.tmod b)) := by
  simp [binop, encode, h]
@[translation_simp] theorem encode_none [Encode α] : encode (none : Option α) = .null := rfl
@[translation_simp] theorem encode_some [Encode α] (a : α) : encode (some a) = encode a := rfl
@[translation_simp] theorem encode_subtype [Encode α] {p : α → Prop} (x : Subtype p) : encode x = encode x.val := rfl
@[translation_simp] theorem encode_ok [Encode ε] [Encode α] (a : α) :
    encode (Except.ok a : Except ε α) = .record [("ok", .bool true), ("value", encode a)] := rfl
@[translation_simp] theorem encode_error [Encode ε] [Encode α] (e : ε) :
    encode (Except.error e : Except ε α) = .record [("ok", .bool false), ("error", encode e)] := rfl
@[translation_simp] theorem encode_strLit (s : String) : (Value.str s) = .str s := rfl
@[translation_simp] theorem binop_eq_null_int (n : Int) : binop .eq (encode n) .null = .ok (encode false) := rfl
@[translation_simp] theorem binop_eq_null_null : binop .eq .null .null = .ok (encode true) := rfl
@[translation_simp] theorem binop_eq_str (a b : String) : binop .eq (.str a) (.str b) = .ok (encode (a == b)) := rfl
@[translation_simp] theorem binop_ne_str (a b : String) : binop .ne (.str a) (.str b) = .ok (encode (!(a == b))) := rfl
@[translation_simp] theorem choose_bool (b : Bool) (t e : Unit → Result) :
    choose (.bool b) t e = if b = true then t () else e () := by
  cases b <;> rfl

@[translation_simp] theorem ite_valueBool (p : Prop) [Decidable p] (a b : Bool) :
    (if p then Value.bool a else Value.bool b) = Value.bool (if p then a else b) := by
  split <;> rfl

/-- The standard library's checked non-zero brand: the only divisor `/` and `%` accept. -/
abbrev NonZero := { n : Int // n ≠ 0 }

/-- The error the standard library's `divide` and `remainder` return. -/
inductive DivisionByZero where
  | divisionByZero
instance : Encode DivisionByZero := ⟨fun | .divisionByZero => .record [("kind", .str "divisionByZero")]⟩
@[translation_simp] theorem encode_divisionByZero :
    encode DivisionByZero.divisionByZero = .record [("kind", .str "divisionByZero")] := rfl

@[translation_simp] theorem binop_div_nonZero (a : Int) (b : NonZero) :
    binop .div (encode a) (encode b.val) = .ok (encode (a.tdiv b.val)) := by
  simp [binop, encode, b.property]
@[translation_simp] theorem binop_mod_nonZero (a : Int) (b : NonZero) :
    binop .mod (encode a) (encode b.val) = .ok (encode (a.tmod b.val)) := by
  simp [binop, encode, b.property]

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
