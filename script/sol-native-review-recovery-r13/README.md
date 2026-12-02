# Native V11 review recovery on a distinct r13 host

This package prepares one normal parent prompt to recover the interrupted V11 Standard plan review. It does not edit the native database, create a review verdict, repeat the owner approval, create an execution grant, or dispatch a task.

## Preserved boundary and attribution

The original parent is ses_ddcdd167effe1eV28PIu3oGtEJ. The source host is Actions 46870857460 / job 143434617692 / attempt 2. Its native loop reached its lifetime limit with the parent at event 7574. The call at event 7572 had no success, failure, or review receipt in the final decrypted checkpoint c4221d44f7fd45a3b5ee14e44f1acdb2.

The existing plan, context, VALID, work card, intent, frozen N, permission policy, review pointer, reviewer scopes, completed entry and hunt history remain source evidence. An empty process-local active-session map does not make the original history terminal. The earlier Step.Ended at 7563 predates this interrupted turn.

Three provenances remain explicit:

- Runtime-delta qualification: original host 46811122274 / 143221740085 / attempt 1.
- V11 preparation, C6, validation and interrupted review: source host 46870857460 / 143434617692 / attempt 2.
- Execution after restoration: the actual distinct host from the r13 map. Its IDs and workflow source are observed, not guessed.

The qualified V11 evidence reader is composed from its original buffers. The exact adapt_delta function receives the actual r13 execution host, while source-stage payloads and native preparation retain their original hosts. There is no blanket replacement of host IDs.

## Required order

1. Restore the paired verified databases and all source files on a distinct Actions Linux host.
2. Establish the first watcher while credential rows are still placeholders, and receive its first durable acknowledgment.
3. Complete separately qualified COLD inspection, native same-ID credential update, fresh readback and completion gate.
4. Start the native server and wait for readiness.
5. Use inspect to compare the complete post-COLD database and filesystem baseline.
6. Use admit once to send the prepared recovery prompt through the normal session prompt endpoint.
7. Use observe to read actual progress and the eventual native review receipt.

Watcher and host limits are not reset or extended. This package launches neither.

## Admission and observation guards

Before admission, the original call is correlated by event ID, provider call ID and assistantMessageID. The guard requires source head 7574, no outcome for that call, no V11 review receipt, no pending input, no lowercase native task call and no approval presentation. It then checks the entire COLD baseline, mandatory actual Actions identity, source files, original policy and prefixes, and fresh durable custody. The old terminal step is not used as a substitute for this boundary.

The request has exactly prompt.text, delivery=queue and resume=true. Its technical instruction preserves the original maestro_request_review JSON input. The runtime records interrupted tools through normal new-turn semantics and lets the native review orchestrator rebuild its internal state. Entry reuse and hunt reexecution are left to that orchestrator.

An exclusive durable marker precedes the sole POST. A timeout or malformed response is uncertain and never authorizes an automatic retry. Reconcile the marker and actual events with observe.

After new events appear, observation no longer requires the whole database to equal the earlier baseline. It checks original event prefixes, the three unchanged historical dispatch children, original parent policy, transport and COLD provenance, preserved files and hosted evidence. It then runs the unchanged qualified V11 review observer. An old-call Tool.Failed is recovery evidence, not a review verdict.

## Usage

Run only after actual Actions Linux qualification of this and the separate credential and transport packages. Paths must be absolute and each output directory new. The ratified SSH helper must have SHA-256 6afad101f34cbe593e6b15f5a447b6cbd59cdfa1f75404e1bcb6979d48eccad2 and argv helper, actual run ID, command.

CLI phases: prepare, inspect, admit, observe. Required options:

- --native-inputs: unchanged original V11 native-input directory.
- --qualified-v11: 24 qualified V11 files plus manifest.json with SHA-256 a01a188427629cff3599b773d08123b5a412f18cb31de0c8f1cea469b0ee5c71.
- --native-manifest and --native-manifest-sha256: this acquired qualified package.
- --credential-manifest and --credential-manifest-sha256: the acquired exact package that produced the COLD gate.
- --transport-directory: actual local r13 binding.json, map.json and restoration-readback.json.
- --output-directory: distinct private operation directory.
- --ssh-helper: qualified ratified SSH file.

Remote source files retain their original paths. The active review pointer is operator/active-review.json; no alias under native-inputs-v11 is assumed.

Every source module is verified against its manifest and loaded from those same buffers. The remote bootstrap independently checks both source packages. Native inputs, event snapshots and operation responses remain private and are excluded from public publications and fixtures.

## Qualification scope

The 30 synthetic tests cover request boundaries, three-host attribution, exact original-call correlation, pending input and task refusals, historical prefixes and policy, unchanged historical children, verified-buffer loading, one-POST uncertainty handling, inspection without admission, and observation after legitimate new events.

Tests run only in GitHub Actions Linux. Static parsing, source hashing and private data preparation are not native qualification. Passing tests qualifies this operator software. Review APPROVE, owner decision, task execution, H3, code approval, integration, Atlas proof and final campaign completion require their actual downstream evidence.
