# S4 frozen runtime — shared-source delta review 01

Product baseline: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`.
Frozen source revision: `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`.
Input overlay: `frozen-runtime-source-overlay.json` at `260f261ca96d673d2bd22c28891bb8b8e5bfa2df`.
This is a static source-delta review for candidate preparation. It is not a new accepted document, execution receipt, or independent semantic judgment.

## Population and anchors

All 11 changed groups from the 20-group overlay were compared using complete historical and frozen file contents. The returned Git blob identities matched the overlay for every pair. The historical source revision is `1cde2ff7a71bcf7aecb5d030917b577165135d38` except SRC-0480, SRC-0489 and SRC-0503, whose historical revision is `e3a8ab8cf56dbff1ee91272df51ffa398d882aa1`. The 11 groups have 18 consumer edges across five S4 documents; the other nine groups have 11 edges and exact Git blob identity, not necessarily a manifest-bound implementation digest.

| Source | Historical blob | Frozen blob | Scope |
|---|---|---|---|
| SRC-0008 | `faa85f4d265a85fa0ace743fb86433a1e8730318` | `e4a3036ffecd684d52c70a4c8cd346be9601e5c3` | Atlas pilot workflow |
| SRC-0480 | `18eee085d4afc46e0c2179a5cc60a1e8f90b5127` | `c9939b8b2755fda6bfc2493fe0cfb8382f94a34d` | Native runtime design |
| SRC-0489 | `f89413ad102fba2d2d56fbf65da14c4d7e5b6c90` | `187610f59758e185a8889412b9058b75eb6e62ca` | Native adapter |
| SRC-0495 | `90c2f289b15916acf4764b67fa4c3903ec440c4e` | `d1fbb41a7c009f9a0709ba29af601d6424c2c008` | Ownership access |
| SRC-0496 | `c6afd6a35071a2487a1168cea5ed1ad26379c376` | `ef317aab980f42601ce78269fcfba10649f06735` | Ownership input |
| SRC-0497 | `233c007b97aa32a7714712a6ddcf05bf9d04b029` | `fb443280dddb74d4d0b5df307449179e022a781a` | Ownership rebuild |
| SRC-0503 | `6d23739f9e83abf47bef3f3bd9b4932085d84e18` | `fcb6b787dce85bb275d1b8772e7afd34718b0d5c` | Native tests |
| SRC-0509 | `952593d8371224614bfac7c1bca7c3f3808ddcb3` | `1d5fcd0fa67fe4532c9531b3184750144914b523` | Ownership read |
| SRC-0510 | `5be28ef3965192347e07deccbc79e7d7b1d1f24a` | `33c5f414ac4264a42b013cc51dca6f07c56e57bb` | Ownership shapes |
| SRC-0511 | `05cb2ae05d296764ce2e786d07b28b36d7428cb7` | `75e76c32c51e88cced872308e6e183fd05792bc5` | Ownership types |
| SRC-0512 | `a0aeefe85adf859ac7dbcaddbacf33b8e99878d7` | `57ce1df66cf335a68b40d30aea497488d6f8215c` | Ownership update plan |

## Three shared semantic delta groups

### A. File observation ceiling (SRC-0480, SRC-0489, SRC-0496, SRC-0503)

- Native design (lines 141–160) now distinguishes the historical 256,000-byte bound from the inclusive 2 MiB file-observation bound. The documented transport/reference/body bound remains 8 MiB. The historical bound remains true of the earlier revision.
- Native adapter (lines 10, 57, 67) has only the shared-limit import and two literal-to-constant substitutions. Ownership input (lines 9–10, 174–175, 184) defines the shared 2 MiB constant and applies it to observation limits; its chunk accumulation is guarded by the bound.
- Native tests (lines 114–148, 207–212) add exact-ceiling complete-byte and last-byte-drift assertions, and over-ceiling refusals for references and inputs. These are test declarations, not new test results.
- Carry the existing append-only native-runtime candidate forward; no need to repeat a full-body review for the same ceiling change. Add scoped claims to other consumers only after matching their original text and acceptance scope. Do not claim all files are now eligible or that this changes the underlying historical corpus.

### B. Evaluation authority and operational separation (SRC-0495, SRC-0497, SRC-0509, SRC-0510, SRC-0511, SRC-0512)

- Ownership types (lines 80–109, 113, 133, 141, 170) introduce version-2 evaluation authority, candidate and generation identities, output labeling and an ownership-phase refusal. The types distinguish evaluation from operational acceptance.
- Shapes (lines 80–111) add evaluation object validators, reuse existing payload validation, require the evaluation criteria population and two receipt reviews. The temporary validation projection is not a persisted downgrade.
- Read (lines 25–46, 54, 62–92, 114–116, 161–171) selects validation according to evaluation context, checks expected evaluation identity, includes all required entries in evaluation traversal, and propagates evaluation labeling through reads and indexes. This describes the pinned source; it does not establish an executed evaluation or operational acceptance.
- Access (lines 15–18, 24–34, 39–72) introduces evaluation-specific selection and policy/composition, manifest binding and budget checks. The delegated policy and binding implementations must be reviewed before asserting their complete guarantees. No broad claim of isolation or runtime enforcement is made here.
- Update plan (lines 40–78, 117) adds evaluation context, version and identity checking, passes context to historical reads and carries the evaluation label. Planning is not publication.
- Rebuild (lines 107–109, 308–349) refuses the ordinary rebuild path for version-2 evaluation manifests and exports existing shared helper functions. This refusal does not establish the correctness of any separate evaluation rebuild path.

### C. Historical pilot workflow coverage (SRC-0008)

- Frozen workflow lines 7–12, 31–53, 171–180 and 189 add an S4 branch trigger, a scoped maintenance-operation syntax check, additional evaluation/native/recovery/provenance test selections and a guard step that records its exit code and candidate. Typecheck uses Bun.
- These are changes to a frozen workflow definition, not current dev configuration, actual test counts or a new green CI receipt. Do not reuse the historical execution result as a claim of current coverage.

## Consumer routing

| Consumer | Changed source groups | Candidate preparation |
|---|---|---|
| S4:L1:coverage-governance | SRC-0008, SRC-0496 | Distinguish frozen workflow declarations from test receipts; scoped file ceiling delta |
| S4:L1:native-runtime-delta | SRC-0480, SRC-0489, SRC-0496, SRC-0503, SRC-0509, SRC-0511 | Preserve historical section and existing append-only proposal; separately verify affected evaluation claims |
| S4:L1:atlas-engine | SRC-0495, SRC-0509, SRC-0510, SRC-0512 | Distinguish evaluation types/read/plan from operational ownership |
| S4:L1:atlas-host-genesis | SRC-0495, SRC-0496, SRC-0497, SRC-0509 | Shared evaluation boundary and file ceiling deltas |
| S4:L1:ownership-boundaries | SRC-0496, SRC-0511 | File limit and evaluation/operational authority distinction |

18 edges, 11 distinct changed sources, five affected documents. These are routing counts, not newly accepted claims. The shared review is deduplicated across consumers. The nine exact-source groups retain their recorded scope only.

## Admission gates

- Original bodies and historical receipts remain immutable. Match the affected claim spans and original review scope before materializing any further body candidate. The existing native-runtime append candidate remains unjudged.
- For group B, review the delegated evaluation policy, manifest binding and evaluation-specific rebuild dependencies before issuing stronger claims. The reviewed pinned source is not proof that every object is included in the Desktop executable.
- Independent J1/J2 judgments, exact runtime bindings, consumer qualification and production activation are pending. No models were called, no production source was modified, and no CI was launched for these documentation notes. No original receipt, body, or acceptance was overwritten.
