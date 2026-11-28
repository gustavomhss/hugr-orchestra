# R17 attestation ledger foundation

This module stores three separate, append-only receipts. Every receipt binds one target ID, the captured action-ledger generation, and the exact object identity. A receipt for one target or generation cannot authorize a neighbor or a later observation.

| Receipt kind | Exact phrase | Bound evidence |
|---|---|---|
| `landed-commits` | `I confirm these commits have landed.` | One object and an explicit non-empty list of commit SHAs. It records the human's statement; the ledger never infers landing from ancestry or a reverse ancestry test. |
| `regenerates-directory` | `I confirm this named directory can be regenerated.` | One object and one named relative directory. It does not include siblings, tracked dirty content, an active path, or a foreign object. |
| `accept-cost` | `I accept the cost: <the exact cost statement>.` | One non-cache object and the cost text embedded in the phrase. Cost acceptance never substitutes for either attestation. |

`ActivityAttestationLedger.make` requires two server-owned checks. `verifyApproval` validates the signed Native Desktop/IN-OUT approval against the exact request and live target, then returns authenticated human actor/approval metadata and a digest. Agents cannot supply or mint these claims. `verifyCurrent` returns current facts for the exact object identity, active/foreign/tracked-dirty state, cache and unique-copy classification, snapshot commit state, and (for regeneration) the exact path and whether it is a directory. Core refuses active, foreign, tracked-dirty, identity-mismatched, or unknown scopes. Cost acceptance also requires a non-cache unique-copy-free object whose source reports `no-commit`; unknown and already-committed snapshots refuse. A landed receipt requires a source report of `has-commits`, while the human's phrase remains the landing attestation; no ancestry or reverse-ancestry calculation is performed. Regeneration requires the exact requested path to be verified as a directory. Core also requires an object target, exact generation and identity, clean recorded state, eligible R17 action, and a unique approval ID. No receipt is written when either check is missing or refuses.

The HTTP request schema contains no authenticated actor claims. The native approval envelope is passed separately to the server verifier; renderer-supplied identity, typed metadata, or receipt data does not establish that a human approved. The verifier-produced claims and exact request are stored durably.

This is a receipt foundation only. It does not alter IN/OUT, mark an object Ready, choose deletion/move/quarantine, or make a receipt sufficient for any effect. R17 remains explicit and each receipt kind remains non-substitutable.
