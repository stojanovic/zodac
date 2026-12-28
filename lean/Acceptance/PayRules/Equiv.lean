-- Generated from Acceptance/PayRules.ast.json by `lake exe translate`. Do not edit.
import Acceptance.PayRules

namespace Acceptance.PayRules

open Semantics

theorem perPeriod__limit (params : Contract) :
    limit table "perPeriod" [encode params] = .ok (encode (perPeriod params)) := by
  translation_call perPeriod__ast [perPeriod__ast, perPeriod]

theorem perPeriod__correct (params : Contract) :
    Returns table "perPeriod" [encode params] (encode (perPeriod params)) :=
  limit_ok.mp (perPeriod__limit params)

theorem firstPayment__limit (contract : Contract) :
    limit table "firstPayment" [encode contract] = .ok (encode (firstPayment contract)) := by
  translation_call firstPayment__ast [firstPayment__ast, firstPayment, perPeriod__limit]

theorem firstPayment__correct (contract : Contract) :
    Returns table "firstPayment" [encode contract] (encode (firstPayment contract)) :=
  limit_ok.mp (firstPayment__limit contract)

end Acceptance.PayRules
