# Cold restoration revision 12

This revision changes one full-diff subprocess in verify_case. It does not change native authority, the historical V10 source host, checkpoint, binding, composed archive, source map, index pin, vendor, other Git calls, or deadlines. The earlier restore-source package remains immutable.

## Exact production change

The existing call git(CASE, "diff", "HEAD", "--") becomes git(CASE, "-c", "diff.autoRefreshIndex=false", "diff", "HEAD", "--"). The existing qualified B.git puts these arguments after -C and before the subcommand. Git receives the option for that subprocess only. Python os.environ and repository/global configuration are never modified, including on a subprocess error.

This fixes the actual failure observed on host 46860061545 / 143386940244 / attempt 1. Root's private-index experiment showed that the default full diff returned empty output and status 0 while rewriting captured raw index 5a2de6ab3569b885513bfabdf3d3b27549c155b4dc000979861b5af51c15e98c to f33dd833aa5b4f4c9ef0f1dab773ed1e3922d83893d88f83bb4cd99fc950b937. The command-scoped false option preserved the captured bytes with the same empty full diff. The raw-index guard remains exact and unchanged.

The observed later custody ACK missed that host's first-ACK deadline; the runtime step was skipped. This source package does not reuse that failed host, retry its install, or relabel its operational receipts.

## Scope and callers

verify_case is called by state(binding, False) during install's final filesystem readback and by state(binding, True) during the controller verify phase. Imported read-only state(binding, False) callers receive this same narrow correction. verify_cohort_files remains the exact four-field r11 alias. stage and inspect do not call the full diff. The vendor and B.git are unchanged. Native context, name-only diff, H3 private-index reading, candidate qualification and Task guards receive no configuration override from this revision.

The existing 20 tests remain. Three additional Linux Actions tests exercise stale-stat clean content against real Git, unchanged parent environment/config/raw-index bytes and metadata, a private-copy reproduction of the original refresh, rejection of modified content, and subprocess-error isolation. Tests are source only until the root obtains actual Linux Actions results.

## Integration checklist before dispatch

1. Copy this helper, the unchanged qualified vendor and the expanded test file to their existing workflow-relative locations. Update only the helper SHA in the workflow and in new owner/cold-source package revisions that explicitly pin it. Preserve the previous workflow, packages and preparation descriptor.
2. Keep the original approved native binding bytes and composed archive bytes when restoring that verified boundary. The binding pins source host 46811122274, checkpoint 8a91c4c0c4984ef091f68817d5600e35, parent head 7447, old child 38 and current historical child 125; it contains no requirement that the selected checkpoint be the latest transport failure artifact. Preserve and compare the actual failed r11 final artifact separately, without relabeling it as this historical source.
3. Create an immutable preparation descriptor in a new integration/preparation directory with the actual final workflow/helper/vendor SHA values, unchanged binding SHA fd29f4a2befd194a398821366110e6bf5743215fffc27846a6826da3d3dcdf09, preparation time and not-yet-dispatched facts. Keep it separate from descriptors for host 46860061545.
4. Complete source review, source manifest checks and Linux Actions tests before allocating another timed host. Preserve the mandatory original controller suite. The new restoration suite command is python3 script/test-sol-native-transport-recovery-r11.py -v when installed at the original workflow path.
5. Validate the already-prepared custody r12 package and an early-launch operator before dispatch. Bind each new real host tuple and its new route files after attachment; do not reuse the stopped host's mapping or custody binding. Optional runner@host known_hosts comments remain protected by the exact raw route SHA.
6. Cold stage the real tuple/public keys, install the composed archive once, verify all current guards, upload the original paired checkpoint and emit upload-complete only after private installation and checkpoint hashes pass. No temporary Git config or manual index reconciliation should be needed with this helper.
7. Produce new raw bootstrap proof and map using the real host and new helper SHA; preserve raw bootstrap bytes. First/posthold/qualification/code-continuation packages consume the actual descriptors and must not retain the stopped host's mapping or first bundle.
8. Start custody immediately when the baseline and required map/readback are available. The operator must already be running and ready before the host enters its first-ACK wait. Use the existing 900-second freshness and first-ACK gates without extension. Ensure first capture, local verified retention and ACK happen with enough margin before the fixed deadline. Only a successful live gate permits runtime and subsequent authorized native operations.

## Unchanged source facts

- Qualified vendor: 2935e9a7fb2c4cbfa6c446c133a08c0ef2b57b69e4a553074d5f3a34cf566823.
- Previous helper: 2ef0da4e956a0529c453fedc9d50562758b0237f91d8bccd008c45939aa2b14f.
- Previous source manifest: ea0fde39d5045848cc11b963154689ea99cb224ca38f59ce1063a7c654e4ee9f.
- Source map: a1c5a1bcedbaad062e5c267a7dc546e4a93cee189c5c47989f62a7a3d3de9fb2.
- Helper filename, CLI arguments, host/binding/proof schemas and proof path names remain r11 for compatibility; revision 12 is carried by this source manifest and provenance.

No SSH, GitHub dispatch, native API call, credential update, native permission change, test execution or runtime launch was performed while preparing this source revision.
