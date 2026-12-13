# CI preparation handoff

This is authored control code, not a completed preparation. Local validation is limited to Python AST parsing and metadata/hash checks. No Atlas product, observer, native prepare, test, build or consumer has been run locally. ROOT is the sole remote writer and must review this executor before dispatch.

## Repository placement and invocation

Upload this complete `ci/` directory under:

`docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-next/ci/`

The config references that exact repository prefix. If the prefix or any input changes, update the references and freeze a new config SHA-256 before execution. Do not alter the frozen overlay to add controls: the main control plan is a separately hashed document copied into the fresh baseline and appended to its normative references.

Use Linux GitHub Actions, Python 3.12 or later, a real checkout of the control commit, and Node `v24.22.3`. The runtime's exact Bun binary is restored from its qualified artifact. The workflow needs only `contents: read` and `actions: read`; its `GITHUB_TOKEN` is used for artifact downloads, removed from all subprocesses and never sent to storage redirects. Also remove any parent shell ratifier; the executor independently strips it from every child.

```yaml
- name: Prepare new native candidate only
  env:
    GITHUB_TOKEN: ${{ github.token }}
    GENESIS_WORK: ${{ runner.temp }}/genesis-membership-prepare-1324
  run: |
    python3 docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-next/ci/prepare-only.py \
      --config docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-next/ci/config.json \
      --config-sha-file docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-next/ci/config.sha256
```

Always export the results directory even if the command fails. Use the task's existing artifact-custody workflow. `results/public/` is the reviewable preparation packet. `results/private/prepared-unit-state.tar.gz` contains the new source and baseline, including existing opaque CAS/oracle custody data; do not send that archive to the independent reviewers. Its identity and the export state are recorded publicly. The runtime is independently restorable from its pinned artifact and is not rebuilt by this executor.

The executor refuses a GitHub rerun attempt, a pre-existing preparation/results root or a changed input. There is no retry loop, directory reset, delete, fixture substitution or fallback runtime. A timeout kills the subprocess group and records the incomplete operation. ROOT must reconcile an actual failed attempt before deciding on a new explicit execution.

## Exact inputs and transformations

| Input | Fixed role |
|---|---|
| Source artifact 16653908874, run 49061440384 | Restore only `source/`, whose native state is CAS-only. Read three original baseline metadata files by exact name/size/hash; do not restore the old admitted baseline or any ledger. |
| Runtime artifact 16655876232, run 49065186221 | Restore the qualified 6bbb runtime, verify all four release files, metadata, Bun/Node versions and full runtime identity. No build or test rerun. |
| Four overlay base64 parts | Reassemble the unchanged `92cfc767…` overlay and verify all 29 file records. No replacement of different existing source bytes. |
| `controls-prospective.json` | Exact principal-supplied main plan `d2b47fd2…`; separate normative document, not an edit of the overlay. |
| `compatibility-decision.md` | Explicit proposed interpretation/change scope, with old failures and all outstanding obligations retained. No vote or automatic approval. |
| `expected-inputs.json` | Original exact metadata, old/new transport identities, 51 final criteria, three direct README readers, 21 implementation snapshot paths and the historical run's budget contribution. |

There are exactly two native CLI preparation commands. First, V1 is prepared under `/tmp/genesis-membership-v2-1324cbe454b9/source`. Its actual candidate ID and contract feed the obligation/plan transformation. Second, V2 is prepared under the distinct `baseline` root. The `target` root must remain absent.

The native plan retains its original eleven fields and the obligation set its original seven fields. Entry semantic refs, applicability and limits remain exact. All original criteria/oracle refs and `PENDING_FINAL_EVIDENCE` remain intact. The wrapper appends the frozen membership proposal, a separate instantiated case, compatibility record, qualified runtime metadata and main controls as normative refs. It copies 21 actual qualified-runtime source files into a separate implementation namespace.

The eight previous consumers remain in order with unchanged modes and limits. Only `MAINT-SHARED` and `MAINT-MANIFEST` are appended, each in deep mode with the same 2 index / 3 reads / 100,000 bytes ceiling. The exact nine operation names come from the main public control plan. These future cases receive no authority from preparation and do not reset any historical ledger.

Every entry's complete result identity must equal its predecessor in both preparations. The 1,595 new per-entry bindings are explicit additions to the source contract. Any unexpected result, schema, input, runtime or identity change stops the executor and preserves actual outputs. V1/V2/evaluation-plan/obligation IDs are read only from native CI results; no generated identifier is invented in config.

## Outputs and next gate

On success, `public/preparation-result.json` has status `PREPARED_CAS_ONLY_NOT_ADMITTED` and contains actual IDs, roots, transport and operation scope. Inspect it together with `public/state.json`, command receipts/stdout/stderr, native V1/V2 files, the exact plan/obligations, normative documents, source inventory and before/after runtime identities. A final integrity/export failure changes status to `PREPARATION_NOT_REVIEW_READY` and retains the failure details.

Preparation creates no descriptor, policy, serving projection, generation, binding, ratification, admission or read/index consumption. New independent exact binding decisions, scoped principal ratification and native admission are separate subsequent actions. The exact control invoker/config must be presented to the pair before control execution. The 96-test runtime qualification does not discharge actual maintenance, target recovery, remaining S1 work or final acceptance.

## Authorship and instruction provenance

The root `AGENTS.md` was read. The relevant `docs/`, `docs/atlas-genesis-requalification/`, `parallel-maintenance-s1/` and new `membership-next/` ancestor instruction lookups returned 404 at the qualified 6bbb pin. Product/test changes were handled separately under their applicable instructions; this directory does not alter the runtime.

While checking available agent slots, `list_agents` incidentally returned J2's L4 status text. It was not requested as evidence, no review file was opened, and that text was not used for this executor, the compatibility record or any judgment. This author is not a judge of L4 or of the candidate.
