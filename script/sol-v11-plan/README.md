# V11 native plan and review operator package

This directory contains operator sources and synthetic qualification tests. It contains no new native plan, context, C6 receipt, VALID, review verdict, owner decision, grant or dispatch. Source preparation used reads, file edits, hashing and AST parsing only. Actual qualification must run in GitHub Actions Linux; do not run these tests or C6 locally.

## Fixed scope and placement

The authorized current host is run `46870857460`, job `143434617692`, attempt `2`, workflow source `646d10c2def2a1df74e8d4ca8f839abcd464b8e2`, branch `sol-v10-transport`. Runtime is `541ca9da4779a96a11eb6e0df36ec3c9aaf14127`. The original Session is `ses_ddcdd167effe1eV28PIu3oGtEJ`, project `6d2de99a197af9c167f4291bc31321b4dd341c0c`. Case HEAD remains `3c199f8ba92a808da542b387ef869dacf73cf9a2`, tree `e31ac27d009ee9112a62ebce499f7f0b12225614`; only the two original ordered product write paths remain authorized.

The exact V11 intent has 23,842 UTF-8 bytes and SHA-256 `d3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80`. Its 5,681-byte V10 prefix is unchanged. The V11 delivery addendum includes the retained B/N evidence and frozen N input. Native plan/card/review/presentation bind the full new intent. Actual future IDs are obtained from native records and never inserted into the frozen intent. Existing explicit owner delegation remains available after the new verified native presentation.

The permission package must qualify and apply the exact three approved rules first. This builder accepts either its confirmed operation receipt or a separate exact-update-observed reconciliation receipt. A reconciliation remains a read-only observation and does not claim a new POST. Both require the actual permission event at 7494 and original plan as the postcondition.

## Dependencies and preserved history

The remote guard loads these byte-verified files:

- `ROOT/operator/continuation_r11.py`, the unchanged qualified historical transport module.
- `ROOT/operator/continuation-preparation-r11.json`, the historical private bundle.
- `ROOT/operator/permissions_v11.py`, the newly Linux-qualified permission/guard source including `active_review=None` support.
- `ROOT/operator/permissions-v11-preparation.json`, the new actual private permission boundary.

Here `ROOT` is `/home/runner/work/_temp/sol-native-recovery`. The V11 builder obtains the permission source/preparation hashes from the actual confirmed receipt; it does not guess them.

The historical runtime-delta stage remains byte-exact at SHA-256 `7dea30390473b4cb59604c7ddada186c8283ba4c6082962d08fcba77cec7ce0c`, with its original host `46811122274/143221740085`, attempt 1. `checked_delta` calls the unchanged historical checker using the original pinned binding. Its rendered historical supplement is prefaced with explicit source attribution and separate current placement. The old stage is never used as new C6 authority.

The previously qualified `adapt_delta` bridge is reused without changing its six scoped replacements. Two exact historical map copies are staged privately under `ROOT/operator/native-v11-historical/` for that historical checker. They are distinct from the actual current transport map. All historical 251 files and old arms remain guarded, with one explicit exception in placement: after new VALID, the old 410-byte `active-review.json` is preserved byte-exact at `ROOT/operator/active-review-v10-before-v11.json`, mode 0400. The new pointer at the original pathname must match the actual current native VALID, context, plan and full work card. No other inventory member is exempted.

## Linux qualification

Publish only the files in this source directory and the separately reviewed permission source directory. Do not publish private intent, plan input, bindings, event snapshots, C6 data or owner receipts. In the Actions Linux job, from this directory:

```sh
python3 test_v11_plan.py
```

The synthetic tests cover historical/current host separation, unchanged-prefix and whole-intent checks, confirmed/reconciled permission composition, actual event ordering and full plan input binding, CURRENT context, failed catalog rejection, exact review pointer scope, and the actual CAS remote program against a synthetic SQLite database. That database is opened read-only by the tested operation. CAS tests verify backup preservation, final mode, refusal of repetition, stale VALID and wrong old bytes. Source composition and C6 wrapper hashes are also checked. Tests do not claim native runtime qualification or a new C6 receipt.

## Private preparation and native sequence

Use absolute existing private paths. The forms below intentionally contain no invented future IDs. Only root operates the live host. Keep the original V10 source/data directories unchanged.

1. **After the real permission update**, run the pure private builder:

```sh
python3 prepare-plan-v11.py \
  --v10-directory "$V10_DIRECTORY" \
  --intent "$EXACT_V11_INTENT" \
  --permission-result "$ACTUAL_PERMISSION_RESULT" \
  --mapping "$ACTUAL_CURRENT_MAP" \
  --raw-bootstrap "$ACTUAL_RAW_BOOTSTRAP" \
  --restoration-binding "$ACTUAL_RESTORATION_BINDING" \
  --restore-helper "$ACTUAL_RESTORE_HELPER" \
  --out "$NEW_V11_REVISION_DIRECTORY"
```

The builder pins the old source plan and original delta binding, retains all thirteen historical constraints verbatim, preserves every other existing plan field, and appends the V11 adoption constraint. It writes `plan-input.json`, `actual-bindings-before-plan.json`, the exact native plan/context request and preserved evidence bindings. It creates no native event.

2. Admit **plan** once using `admit-native-phase-v11.py plan`, with `--run 46870857460 --job 143434617692 --attempt 2 --after-seq 7494 --expected-seq 7494 --out "$NEW_V11_REVISION_DIRECTORY"`. Standard common flags also accept the known absolute SSH helper and watcher log. The prompt requests only fresh real catalog discovery, exact plan revision and matching CURRENT context. The guard independently rereads runtime, actual host, retained files/arms/events, case/index, thirteen rules, idle state, pending inputs and fresh checkpoint custody immediately before the exclusive attempt and sole POST.

3. Use `observe-native-v11.py` with the same host/boundary and `--plan-input` to retain the real idle `observation.json` and native records. Then run the pure binder:

```sh
python3 bind-plan-v11.py \
  --before "$NEW_V11_REVISION_DIRECTORY/actual-bindings-before-plan.json" \
  --plan-input "$NEW_V11_REVISION_DIRECTORY/plan-input.json" \
  --observation "$ACTUAL_NATIVE_OBSERVATION" \
  --out "$NEW_ACTUAL_PLAN_BINDINGS"
```

The binder compares the complete native plan tool input, real recorded plan fields, normalized upstream attribution, fourteen Own units, workflow binding, CURRENT grounded context and ordered successful catalog window. It refuses partial or competing records and derives IDs only from the actual snapshot. Use its observed actual idle head for the next phase; never keep requiring 7494 after admissions.

4. Run `run-c6-v11.py --bindings "$NEW_ACTUAL_PLAN_BINDINGS" --expected-seq "$ACTUAL_IDLE_HEAD" --source-directory "$QUALIFIED_SOURCE_DIRECTORY" --out "$NEW_C6_DIRECTORY"`. The transport executes C6 only on the actual Actions Linux host, using the unchanged four source-pinned controls and isolated authoring snapshot. An exclusive `ROOT/operator/c6-v11-attempt.json` prevents automatic replay. Its new readback must bind the new plan and catalog to the current host. A timeout requires observation/reconciliation, never an automatic rerun.

5. Stage that exact C6 using `stage-c6-evidence-v11.py` with actual C6 bindings, readback, result, current case HEAD/tree, actual unchanged idle `--expected-head`, remote attempt file `ROOT/operator/c6-v11-attempt.json`, actual SSH helper and a new output directory. This retains the actual seven-file raw evidence delivery and complete readable derivatives, with `sol-c6-v11-` names. Consume its `actual-bindings-with-c6-delivery.json` and two stage readbacks.

6. Run `generate_native_finish_v11.py prepare` with `--bindings` from step 5, `--execution-intent-file` pointing at the exact frozen V11 file, original source-validation text, original Sprint JSON, new plan input, fresh C6 readback and stage/readable-stage files, retained historical runtime-authority/readable/runtime-delta stage files, and original qualification directory. Optional analyzer preflight must be a genuine matching current observation. Use a new private `--out` and the default remote artifact directory `ROOT/operator/native-inputs-v11`. The generator retains original card/test/Sprint/C6 source guards, independently reconstructs and checks the immutable 5,681-byte prefix, and supplies the full V11 intent. Admit **validation** once using the actual current idle head. Observe its actual VALID and real tool bindings.

7. Run `generate_native_finish_v11.py review` with the actual VALID record and tool bindings. Before admitting review, run `stage-active-review-v11.py` with common host/boundary flags, the same prepared output directory and actual post-VALID idle `--expected-seq`. It checks native VALID/card/plan/context and delivered C6, preserves the old exact pointer as a separate 0400 backup, and atomically installs only the new pointer. It writes an exclusive attempt marker and never retries. An interrupted result must be reconciled by reading the marker and both files. It performs no API POST and no database writes. Admit **review** once; the permission guard now checks the new pointer and preserved old backup explicitly. A real independent Standard plan APPROVE is required.

8. Observe review through `observe-review-v11.py`. Run `generate_native_finish_v11.py present` from the matching actual review receipt, actual VALID record and actual tool bindings. Admit **presentation** once. Require the exact returned rendered text as the same-turn final; use `verify-native-handoff-v11.py` to verify the real handoff, pending first direct owner reply, absent execution authority and exact V11 intent. The later delegated owner reply/grant/arm/Task are handled by the separately qualified operator; this package fabricates none of them and does not reuse V10 authority.

## Failure and preservation rules

An existing attempt marker, changed native head, stale custody, active runtime, missing event, different card, non-CURRENT context, failed catalog, failed C6, non-APPROVE review or uncertain transport stops the affected operation. Preserve all original results and inspect the actual state before deciding any next action. Never rewrite a refusal into success, change the frozen intent after approval, reset an old arm, restore the bootstrap index, or treat a historical receipt as a current one. Subsequent diagnostic, hosted C, code review, judge, Relay completion, integration and Atlas closure remain separate required phases.
