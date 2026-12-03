# R14 revision 6: actual native validation envelope

This revision consumes the existing R5 validation admission and actual native result. The native maestro.validation.recorded.3 event has its identity in the event envelope, outside its eighteen-field data payload. R5 incorrectly required data.id and refused with KeyError: 'id'. That exact refusal remains retained.

R6 binds the actual envelope identity to the same tool call and successful visible/structured result. It preserves the complete native record and validated card. It cannot create another plan, C6 or validation submission; only the new independent review can be admitted.

## Separate original producers

- Original plan: R4 manifest 0cff74ae4b890bfe81d6316c960fe02c762f339497eb0966e7b92cfab1fc17e1, separately qualified by 75 historical tests.
- Exact plan reconciliation, actual C6 and validation admission: R5 manifest d6d5056d9e12031e196ad1894e0ebfb8d7a727afc3122e4372a535061e4b967b, separately qualified by 22 historical tests.
- New readonly validation observer and review: this R6 manifest, with 26 new tests. Historical tests are preserved and are not counted as new executions.

The original validation preparation is 559d54e39bbc1896068600403be8dda06d82e9b9a64470cf4db562771de6005c. Its original unbound observation is 62f16afff8f4ddbbcaae2fdac0ae9d363ecfa7833ca7174c6b6bcb55121a9ec0. Its sole attempt is 02b7f87ad3c2327243574497627edf8fb9b3cb410ea013fb04dd2a1b164b3b40. The failed observer stderr is 1782b8b9580a54d0cc21933773c33b17061f0c14b83614b0d54a534bd1f788be.

The actual VALID event is sequence7655, evt_maestro_validation_73af7daa0ab540b6aca9bd1fa405dd28484610878701a1c9b68211b04c3d324b. Its call/result are7652/7657 and terminal window ends7704. Its card SHA256 remains c007efd9c66affb5246fcc4b143fc4c2b1ec6d70f9a1aee8c339ea47d5786e35.

## Preserved controls

The binder requires exact call input, current plan/context/card, exact card hash and six checks, original review base, a unique ordered successful result, returned policy/validation hashes, identical visible and structured output and a complete terminal idle event window. A data.id field cannot override the actual event envelope.

R6 reconstructs the original validation preparation under R5. The compact envelope bundle carries only its descriptor, the actual unbound observation, original attempt, failed stderr and complete R5 qualification evidence. A new observation preserves its original source attribution and adds separate R6 observer/guard provenance. Original events, card, input, attempts and C6 are never relabeled or rewritten.

The CLI and runtime both prohibit new plan/C6/validation submissions. Review requires its matching readonly inspection, fresh custody/runtime/credential/CASE guards and one durable exclusive attempt marker before one POST. No uncertain operation is automatically retried. Guards reread the original plan and validation preparation, sole validation attempt and retained C6.

The exact six-byte plan reconciliation remains R5 evidence, including the original refused R4 observer. No generic Markdown normalization is added. The complete worker intent, two authorized product paths, record helper, frozen N, diagnostic, thirteen permission rules and unused arm contract remain exact. This source creates no owner consent, grant, Task, candidate, C, code verdict, completion, integration or Atlas result.

## Qualification and operation

Linux qualification verifies the complete source roster, discovers only test_validation_envelope_r14.py, requires exactly26 tests and retains each actual outcome, results, run metadata and logs. A successful actual run/job/attempt/head and exact artifact/Git/source parity are required before installing. Source assembly and static inspection on the owner's Mac are data processing, not test execution.

Canonical live source: /home/runner/work/_temp/sol-native-recovery/operator/native-c2-round-source-r14-r6. Historical Handoff and COLD installations remain unchanged. Source reads retain32MiB; current private input/packet reads have an explicit128MiB limit, retaining physical-path, owner, regular-file, link-count, stability and digest checks.

Global options precede subcommands: --source-dir, --source-manifest-sha256, --handoff-source-dir, --cold-source-dir.

1. prepare-validation-envelope: bind exact original preparation, unbound observation, attempt, failed observer and acquired R5 qualification directory/job.
2. packet --mode observe: bind the original validation preparation and --validation-envelope, then run the exact packet only on the canonical Linux host.
3. prepare-review: consume the original validation preparation and actual new qualified observation.
4. Review-only inspect, then admit with that matching inspection, then readonly observe.
5. export-authority: report the actual independent verdict; only an actual new Standard APPROVE can proceed downstream.

Outputs are exclusive. Private raw evidence, credentials, databases and keys are not included in the public source package.
