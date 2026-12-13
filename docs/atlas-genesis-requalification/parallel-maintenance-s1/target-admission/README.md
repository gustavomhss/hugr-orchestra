# Target admission and process reopen executor

Status: authored for review only. No local product, test, CI, admission or reader execution has occurred from this executor. ROOT supplies the final binding/config/ratification and is the only remote writer/operator.

## Fixed scope

The executor takes the real private target produced by run `49072942680`, candidate `e840992d0f6262721a20c49c26fed91414670422feb9c292f019fd837ea92912`, plan `ec3b9ed6c2452f653a5fed37ab028d8745ff4360645eab1e9e7a52bd31cfbe68`, allocated generation `0e26bac9173d59ae55c4ff7a1ad922bffe1ba91640853210f7f514e0d0783427` and runtime R2 `6bbb5dfb61d003b88ae5414a37605b442e95ece9`.

It downloads the fixed qualified runtime and prior artifacts, validates the actual controls/export metadata, and extracts **only the `target/` prefix** from the prior state tar. The complete target is restored to `/tmp/genesis-membership-v2-1324cbe454b9/target`; only CAS may exist in its native state. Source and baseline operational directories/ledgers are not restored. The original target inventory is 2,149 regular files and 51,849,163 bytes. Archives and opaque CAS payloads remain private.

The new wrapper imports generic helpers from the previous `membership-admission/ci-admit-controls.py` only after verifying SHA-256 `34ac19c0dc4afdfca03d8610ff9304f55fe9096b7522ac962a55491bcbd37681`. It uses file checks, constrained archive handling, artifact downloads, metadata helpers and the exact native-binding preflight. It does not call the previous executor, its baseline export, or its baseline ratification validator. The prior file is a required unchanged checkout dependency.

## Required final inputs

`config.template.json` contains known artifact/target/runtime/policy/query/request identities. Exactly eight scalar fields remain null: size/hash for the two real responses, the real binding, and ROOT's real ratification receipt. A template cannot execute: the wrapper rejects any unresolved field before restoring state. The final `config.json` and its SHA file are created by ROOT after the literal decisions exist. `executor_sha256` must equal the final frozen script.

The two request files are byte-exact copies of find_g1's target review requests. No requests were independently authored here. The final installed namespace is:

- `evaluation-admission-target-01/J1-request.md`
- `evaluation-admission-target-01/J1-response.md`
- `evaluation-admission-target-01/J2-request.md`
- `evaluation-admission-target-01/J2-response.md`
- `evaluation-admission-target-01/binding.json`

The native binding still requires two distinct real reviewers/responses and 80 PASS cells across the ten actual target entries and the four existing ADMIT criteria. It must bind every actual target contract/result/inputs ID and the installed request/response bytes. This executor neither manufactures nor interprets semantic votes.

`principal-ratification.template.json` is a control receipt template, not a runtime schema or an issued credential. ROOT must supply the exact target decision, ratifier and bounded-read authorization after the pair's decisions. The required decision is `RATIFY_THIS_EXACT_ISOLATED_TARGET_ADMISSION`, operation `admit-target`, with full composed T2 advisory scope. Its `exact_files` bind target prepared/update ZIP members by artifact/member/bytes/hash, the binding, policies, query, generation provenance, helper and executor. `restore` binds the fixed private ZIP/tar/inventory. `read_plan` binds the two requested reads.

The existing generation-allocation file remains byte-exact and still says that it did not authorize target admission. The new target-specific principal receipt supplies that authority separately; no historical grant is edited. `ATLAS_RATIFY_TOKEN` inherited from the environment is removed from every subprocess and added as `/root` only for the one `admit-target` subprocess. Known GitHub credentials are removed from all subprocesses; only the coordinator download code uses the workflow token.

## Native sequence and custody

1. Check fixed inputs and actual successful prior metadata; restore R2 and target only; compare the complete target inventory. Preserve the prepared/update outputs exactly as emitted, outside the native target root.
2. Install the five exact evidence files in their fresh namespace only after verifying they do not overlap a captured source selection. Validate the real binding and target principal receipt before initialization.
3. Execute native `init-store` once. Record the descriptor it creates with the actual root/device/inode. Install the byte-exact ordinary/admit-only policies.
4. Recheck the bound evidence and receipt, then execute native `admit-target` once. Require actual shape/truth/authz/ratify PASS and actual emitted=true; retain stdout/stderr/exit and the real manifest/generation.
5. With admission complete and its process exited, replace only the explicit evaluation policy with the reviewed read-only policy. No descriptor or ledger is replaced. `MAINT-TARGET` is the existing deep consumer with native limits 2 index / 3 reads / 100000 bytes; no new consumer or budget is introduced.
6. Execute the native Domains read CLI twice, sequentially, in separate processes. Both use the same root/descriptor/read policy/ledger. PIDs are captured from `Popen`, persisted before waiting, and compared with each other and the admission process. Each process exits before the next begins.

The query is `{"scope":"orchestra.s1","key":"s1.subslice04.domains","maxBytes":100000}`. Both future results must be READY, nonhistorical, carry the actual admitted target authority/manifest and preserve the exact result `3075381ee49660f8d306aed3f651aac1df5220d7f172103ca2301ab4f6a487b9`. The reviewed body expectation is 43,669 UTF-8 bytes, SHA `a44e914acf45e985405a8dbde74eddc62b39cd7f123d5445a4e3ff679fea10f4`. Expected cumulative usage is one read/43,669 bytes then two reads/87,338 bytes, with no index call. These are post-operation checks of the **native** ledger; the executor never writes those numbers to it.

Metadata snapshots record root/device/inode, descriptor/policy hashes and actual ledger bytes before/after each read, including when the CLI returns HOLD/nonzero. The next read is not attempted after a failure. No automatic retry, budget reset, repair, cleanup or private finalization runs. Runtime identity is checked again as final read-only diagnostics; this is not a retry of a failed native operation.

The state archive is written in the normal finally path and the workflow has a separate `always()` export step. Export does not invoke product code. It preserves the complete owned target, including partial state, into private `admitted-target-state.tar.gz`; the name is a custody filename and does not assert that admission succeeded. An unchanged archive can be reused by the always step; changed state is never silently overwritten. Raw native outputs, target prepared/update and complete CAS remain private. Public files contain explicit metadata/receipts and body hashes only.

## Workflow and operator boundary

`ci-workflow.template.yml` targets branch `genesis-target-1324` on `ubuntu-24.04`. `runner.temp` appears in the two execution steps' `env`, not the job-level `env`. Upload paths may use `runner.temp` as supported step inputs. The job has read-only contents/actions permissions, the qualified Node version, fixed action revisions and always-upload public/private artifacts.

The wrapper refuses `GITHUB_RUN_ATTEMPT` other than 1, an existing native unit or existing work results, and a repeated command label. This guards this invocation; ROOT remains responsible for not publishing a separate new run with the same first-admission allocation after any execution. No global cross-run exactly-once service is claimed.

Use only the reviewed workflow in CI after final inputs. Do not run the wrapper locally, import it for local checks, or use its importable helper to execute product commands here. Local verification for this handoff consists only of Python AST parsing and metadata/hash consistency.

## Interpretation of future evidence

Two successful reads can establish process exit/reopen persistence in one CI host. They do not establish host migration, power-loss recovery, concurrent readers/writers, D10 performance, all of AC07 or global campaign acceptance. A native failure/HOLD remains the actual result, with its debits and private state preserved. No prior control result, including the old M5, is reclassified by this wrapper.
