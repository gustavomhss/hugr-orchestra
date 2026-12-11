# Mechanical isolated evaluation plan builder

`build_plan.py` assembles public files only beneath its own work directory. It does not run Bun or Atlas, invoke a test, read referenced oracle/private/CAS contents, create an evaluation store, write either carrier, change Git, dispatch a consumer, or create an ADMIT decision.

Run only after the custodian has produced the **new genuine original R3 native package and prepared record**, passing their actual paths and a new sibling evaluation root:

```bash
python /workspace/scratch/c9b200e3f6e3/evaluation-plan-work/build_plan.py \
  --original-package /absolute/path/to/new-original-package.json \
  --original-prepared /absolute/path/to/new-original-prepared.json \
  --evaluation-root /absolute/path/to/separate-sibling-evaluation-root \
  --name r3-evaluation
```

The placeholders must be replaced. The evaluation root must share the original root's parent and be a distinct canonical path. The builder does not create it. A used output name is refused rather than overwritten.

## Output and custody

The new output contains `payload/evaluation-plan-payload/plan.json`, `obligations.json`, the original prepared bytes, the three exact public R3 records, the two exact public admission normatives, and selected installed implementation source files. `materialization.json` inventories every payload file with bytes and SHA256, the exact original package path/hash, semantic reference mappings and opaque original reference/observation metadata. The custodian must copy the generated payload to identical relative paths in the isolated root and separately supply the original package, all original referenced material, bodies, file inputs and exact directory membership. The assembler does not dereference these metadata references.

The original package must remain byte-exact because `prepareEvaluation` re-prepares it and compares its transport hash and source revision with the original prepared candidate. Preserve its original relative path so body-relative paths remain correct. The payload prefix must not collide with an original file or alter any captured membership set. Do not import active operational `.atlas` state or create symlink/hardlink aliases of mutable state.

The original oracle ref is retained verbatim without opening its file or CAS body. Actual evaluation preparation captures that ref, so its exact materialization is a custody prerequisite. The script does not compute the original kernel candidate ID; real preparation remains the authority for that validation.

## Preserved boundaries

The obligation set retains all **51 ordered original IDs**, the original candidate/contract, protocol and oracle refs, and `PENDING_FINAL_EVIDENCE`. It adds the exact public evaluation protocol and its four-ADMIT definition as normative refs, plus the exact public finite task inventory. Those files do not replace the 51 final obligations or declare them satisfied.

All nine original API entries retain all supplied semantic refs; every ref must already be enumerated in the actual prepared record. At least two distinct refs with distinct content digests are required for each entry. The assembler neither reads those opinion contents nor decides reviewer independence or applicability. The three R3 body digests must match the public R3 result; the six previous entries remain their inherited metadata, without new votes. Original validity, gaps, authority basis and limitations remain visible; any original `blocked` entries are reported and never upgraded. Exactly nine targets must match the direct consumer cases; the larger 69-body campaign scope does not change.

The 14 case IDs are preserved literally: `S1-04-D01` through `S1-04-D09`, `S1-04-P1`, `S1-04-V1`, **`S1-O3`**, `S1-04-F1`, `S1-04-A1`. Direct cases use routine budgets of 2 index calls, 3 read calls and 30,000 delivered body bytes. The five other cases use deep budgets of 2 index calls, 6 read calls and 80,000 bytes. The public field `body_bytes` maps mechanically to the runtime policy field `body_bytes_total`. No consumer is dispatched, and the public questions do not authorize product mutation or failure injection.

Maintenance remains explicitly unexecuted. No maintenance operation, silent budget reset, source mutation, rebuild, recovery, activation or automatic promotion is authorized by this payload. Omitted original cases, dependent artifacts, higher layers, maintenance controls and campaign obligations retain their own work. Later evaluation admission needs two new exact decisions covering the four ADMIT criteria for each of nine entries, plus explicit initialization, generation and strict actor-bound policy. Consumer contexts must receive only the public questions and permitted reader access.

## Implementation evidence and remaining checks

The assembler reads selected actual installed source files at the runtime reported by the parent as source revision `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`. It records their real SHA256 digests and supplies exact copies for the plan's `implementation` map. These selected pins are additional observable public files; they do not replace the execution runtime identity computed by `evaluationRuntimeIdentity()` over the actual installed adapter, Atlas packages, dependencies and engine. The builder makes no new CI or runtime-success claim.

The schema was derived from the installed `packages/adapter-io/src/genesis-evaluation.ts`, `genesis-native-format.ts`, `genesis-native.ts`, `ownership-evaluation-policy.ts`, `evaluation-read-budget.ts`, and the public evaluation protocol. The builder is an assembler, not a reimplementation of the product's validation or a semantic review. Real preparation and subsequent exact admission remain necessary before bounded readers can serve the evaluation subset.
