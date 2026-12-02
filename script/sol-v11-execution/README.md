# V11 delegated owner reply and first native dispatch

This package prepares one delegated owner reply after the real V11 presentation, observes the native decision/grant/arm/Task chain, and provides a first-dispatch continuation only when the current V11 grant remains unused. It creates no native approval, authorization, reservation, worker result, review or qualification record itself.

Source preparation used file reads, edits, hashes and AST parsing only. The twenty synthetic tests have not been run locally or on the Mac. Revision 1 actually ran in Actions Linux run `46917086209`, job `143587963987`, commit `a99161876158606db81357660d0e2d964686bc3f`: nineteen passed and one rejection-fixture test failed. The first expected exception rolled back the fixture setup because its shared SQLite connection had uncommitted writes; the second subcase then saw an empty database. Revision 2 commits each synthetic state before observing it and after restoring it, and checks that the complete event fixture remains present. All operational sources and the qualified owner source remain byte-exact. The original failed qualification and revision 1 are preserved. These exact revision 2 bytes still require a new real Actions Linux qualification before operation. The root remains the only live operator. The frozen permission and plan packages are unchanged.

## Scope and dependencies

The actual host remains Actions run `46870857460`, job `143434617692`, attempt `2`, workflow source `646d10c2def2a1df74e8d4ca8f839abcd464b8e2`, branch `sol-v10-transport`. Runtime remains `541ca9da4779a96a11eb6e0df36ec3c9aaf14127`. The session is `ses_ddcdd167effe1eV28PIu3oGtEJ`; the project is `6d2de99a197af9c167f4291bc31321b4dd341c0c`. These operators do not restart or replace the runtime.

The new intent has 23,842 bytes, SHA-256 `d3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80`, and native intent hash `ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26`. The hash binds `backend`, a NUL, the exact prompt, and a trailing NUL. The authorized token is `arm-8c5fdaa34bd75d22f966839ebe46f64e`. The two ordered write paths remain `packages/tui/src/util/error.ts` and `packages/tui/test/util/error.test.ts`.

The package loads the frozen V11 plan helpers only after verifying their manifest SHA-256 `a01a188427629cff3599b773d08123b5a412f18cb31de0c8f1cea469b0ee5c71` and every member's bytes/hash. Its `native_v11_common.py` supplies the qualified transport, native readback and C6 checks. Its V11 guard loads the exact installed permission operator and historical qualified primitives using the hashes already carried by the real V11 preparation state. Neither dependency is copied or modified here.

The retained owner helper is included at `qualified/delegated_owner_reply_v10.py`, 28,833 bytes, SHA-256 `788ada2ccf4f26dc009c1bcaa2439dc7ce9bea1bba4872a0fc4365a0b89a8be5`. This is the separately qualified correction that only added the missing `import re`. The new owner operation preserves its handoff boundary, file reader, custody checks, durable attempt/result handling and single prompt POST. Its old fixed host/history checks are replaced by the qualified V11 guard and current active-review binding. The tests compare the retained functions byte for byte. No old helper main is executed.

Private inputs, real event snapshots, actual C6 data, the owner authorization file and API request snapshots are not included in this public source package. Test fixtures are explicitly synthetic and use only an in-memory database or temporary test files. No actual credential is read or written by the tests.

## Native contract and authority

The current owner scope file must have SHA-256 `fe2d5ed2515612e6be9e4c225d7742b90017b20670f8412f171a146b268d07c6`. It records the user's authorization for this V11 scope and the three permission additions. It is not a native decision or grant. The retained explicit delegation permits the assistant to submit the ordinary word `aprovo` after the verified presentation; the receipt expressly says that the assistant submitted it under delegation rather than claiming physical user typing.

The operator sends the unchanged normal prompt request `{prompt:{text:"aprovo"},delivery:"queue",resume:true}` through the supported `/api/session/:sessionID/prompt` route. The native runtime must then create its own records. The read-only observer verifies their actual schema and chronology:

- The first admitted prompt after the verified terminal boundary contains exactly the delegated word and queue delivery. Its `messageID` identifies the first real `user` message after the presentation. Synthetic messages count in the order check and cannot serve as the reply. The actual user text is read from the message's `text` field.
- `maestro.approval.decided.1` binds the presentation's `apr_…` ID, its assistant message, the real owner message, current plan/VALID and all presentation hashes, including the presentation's own `taskHash`. Its outcome is `APPROVED` and its method is `owner-execution-sol-native-scope-v1`. Admission precedes the actual user message, which precedes the native decision.
- `maestro.authorization.granted.1` binds that same owner message, current VALID/card, `backend`, reviewer `lucy`, intent hash `ac88…`, and method `authorization-v1`. Its ID is recomputed from the actual session, VALID and approval message. V10 authorization is rejected. Neither decision nor grant is assumed to contain a `data.id`; the grant does not contain a presentation ID.
- A first-dispatch receipt requires one exact successful native arm call and fact for the authorized token, followed by one Task and one V2 reservation for the new grant-derived child. The Task must contain exactly six fields. The five substantive values are exact; `description` must be a nonempty native string because the actual presentation does not prescribe a literal description and the native task intent hash excludes it. The receipt retains the whole observed Task, its canonical JSON hash, and the original raw event-data hash.

Primary contracts were reviewed at runtime commit `541ca9da4779a96a11eb6e0df36ec3c9aaf14127`: `packages/schema/src/maestro-event.ts`, `packages/schema/src/session-event.ts`, `packages/schema/src/session-message.ts`, `packages/core/src/session/input.ts`, and `v2/tools/approval.ts`. The qualified `continuation_r11.py` supplies the existing native arm-fact interpretation and supported first-Task shape.

## Preparation and owner reply

All paths below are absolute. `PLAN_HELPERS` is the exact acquired, Linux-qualified V11 plan source directory. `NATIVE_INPUTS` is the actual private output of the V11 generator and observations. `OWNER_OUT` is a new dedicated private directory. Use the actual current run/job/attempt and existing qualified SSH helper. The root handles transport; tests and native operations never run locally.

The common host flags are:

```sh
--run 46870857460 --job 143434617692 --attempt 2 \
--host-root /home/runner/work/_temp/sol-native-recovery \
--case-directory /home/runner/work/hugr-orchestra/hugr-orchestra \
--ssh-helper "$QUALIFIED_SSH_HELPER" --after-seq "$ACTUAL_CATALOG_BOUNDARY"
```

`ACTUAL_CATALOG_BOUNDARY` comes from `preparation-state.json.catalogAfterSeq`. `ACTUAL_PRESENTATION_HEAD` comes from the real successful `verify-native-handoff-v11.py` result. Do not substitute a forecast sequence. The source requires matching actual plan/context/VALID/Standard APPROVE/presentation, rendered bytes, full intent, current pointer and expected terminal head.

```sh
python3 owner_reply_v11.py --helper-dir "$PLAN_HELPERS" prepare \
  <common-host-flags> --native-dir "$NATIVE_INPUTS" --out "$OWNER_OUT" \
  --owner-approval "$ACTUAL_OWNER_SCOPE_FILE" --expected-seq "$ACTUAL_PRESENTATION_HEAD"
```

Preparation creates only local private data. Repeat with `inspect`, preserving the same arguments and prepared files. It verifies the actual Linux boundary without a POST. After reviewing the exact inspection, invoke `apply` with its `--inspection-sha256`. Apply writes an exclusive durable local attempt before transport and an exclusive durable remote attempt before the sole POST. It rechecks the complete boundary after the remote marker. Existing markers prevent resubmission.

The native API has no atomic compare-and-swap. The ordering is an optimistic read/check under the root's exclusive operation, followed by one normal POST. A transport error is uncertain: the operator preserves the original result and observes native history. It never automatically replays the word. The remote owner marker/result are `ROOT/operator/tutubom-delegated-owner-v11-attempt.json` and `…-result.json`.

## Observe before considering a first-Task continuation

The owner reply can cause Maestro to perform the entire decision/grant/arm/Task sequence immediately. Observation is therefore the next step, never an unconditional first-Task admission.

```sh
python3 first_task_v11.py --helper-dir "$PLAN_HELPERS" observe \
  <common-host-flags> --out "$NEW_OBSERVATION_DIRECTORY" \
  --owner-preparation "$OWNER_OUT/prepared-reply.json" \
  --owner-preparation-sha256 "$ACTUAL_OWNER_PREPARATION_SHA256" \
  --result-name execution-observation.json
```

This observer preserves the historical files/events, V10 stopped arm/child, actual host, current pointer/VALID, thirteen rules and fresh custody. It intentionally does not require the new V11 arm to be absent, an empty product overlay, or pre-dispatch index `8172…`. The native Task may legitimately change them. It also omits the `state` transport key, so the pre-dispatch C6/runtime-delta prelude is not evaluated after Task; the current binding is carried as `executionState` and `v11Bindings`. The H3 operator owns the later actual native Task index and held candidate checks.

An actual complete first dispatch produces schema `sol-v11-first-dispatch-observation`. Its agreed handoff fields are executionHost, sessionID, planRevisionID, contextRecordID, validationRecordID, workCardHash, intentSHA256, taskIntentHash, authorizationID, executionSessionID, token, parentHead, taskCallEventID, reservationID, preparationSHA256, operatorSourceSHA256 and actual raw event-data descriptors in `evidence`. The new H3 package consumes that receipt and its exact hash. This receipt is an observation, not a completed worker/H3 verdict.

Intermediate observations use `sol-v11-execution-progress-observation`. A new arm call that failed before emitting a fact still counts as an attempt and blocks a first-dispatch continuation. Partial chains, a changed head, duplicate calls or differing scope require observation/reconciliation, never another arm or Task request.

## Only if the actual new grant remains unused

The fallback is admissible only for a stable `grant-idle-no-dispatch-observed` receipt: no active session/input, no arm call or fact, no Task, no reservation or child, and the original owner reply is still the sole reply. A fresh full pre-dispatch guard must also establish absent V11 paths, empty approved case overlay and exact index `8172…` before any POST.

Use `first_task_v11.py prepare` with the common flags, original owner preparation/hash, exact `--observation` and `--observation-sha256`, actual `--expected-seq`, and a new dedicated output directory. It derives the six-field Task and expected child from the actual new grant and current plan. It never reuses V10 authority or inserts invented future IDs. The continuation request asks the unchanged runtime to describe and arm once, require the exact native token, and invoke Task once. It adds no model override or extra Task field.

Repeat with `inspect`; after the exact inspection, use `apply --inspection-sha256 ...`. Before its single prompt POST it repeats the current guard, actual authority/unused checks and C6 evidence check, writes an exclusive durable attempt, then repeats the live boundary once more. A refusal consumes that attempt. The remote first-Task files use `ROOT/operator/tutubom-first-task-v11-*`. The original uncertain result remains unchanged; use the read-only observer for any reconciliation. A successful prompt admission still requires actual native arm/Task observations.

## Linux qualification

From this source directory in actual GitHub Actions Linux:

```sh
python3 -m unittest discover -s . -p 'test_execution_v11.py' -v
```

The twenty methods cover real schema links without invented data IDs, first user/synthetic ordering, presentation versus intent hash separation, fresh grants, exact Task fields, native description preservation, automatic dispatch observation without pre-dispatch guards, failed arm attempts without facts, actual arm success, frozen qualified owner primitives, one POST after a durable marker, uncertain timeouts without retry, final-boundary drift and inspect-only behavior. Test execution and its actual run/job/artifact evidence remain required before operation.
