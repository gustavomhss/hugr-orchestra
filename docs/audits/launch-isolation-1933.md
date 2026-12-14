# Launch isolation: maintainer responsibility map

Issue [#1933](https://github.com/gustavomhss/hugr-orchestra/issues/1933) owns SB-01 and SB-02. The initial inventory used `e0ae8ba0fe6eb7ee7e95889fb72691356c777b5e`. The follow-up below uses dev `d373b3b5c59b17fafa49c4cc55e25a967c633052`, which includes `a44848ac8c0c51b3e957e7c93dc26390d0c7d78f` and has the 0.3.12 release tree. The [launch integration record](launch-readiness-final-2026-12-08.md) leaves this chapter open. Changes and tests developed after that base require their own exact-tree receipts.

## Supported use and boundary

Orchestra's ordinary local use is a person operating projects, sessions and tools with the authority of their local account. A Session records a project and Location (directory plus optional workspace ID); omitted workspace ID is the supported implicit-local placement. It is not an authenticated tenant identity. Explicit workspace identity is reserved for future placement semantics. Sessions, Locations, permissions and project IDs organize work and govern the operations that use them; their existence alone does not establish OS or multi-tenant isolation. Callers with access to the local application/server and same-user processes belong to the local trust environment. Do not infer protection from arbitrary same-user filesystem mutation, hostile mounts, or an independently compromised host from these APIs.

The normal workflow includes reading project files, approving an external directory when needed, editing and running commands, starting Task children, transferring selected read evidence, and later resuming a Session. Those operations have different owners and cannot use a UI selection, a Session ID, a cached Location or a prior permission prompt as a substitute for the checks at the operation that actually consumes the resource. Read results and command output are data, not authority. This contract does not require users to enable a sandbox for ordinary local use.

## Ownership of normal operations

| Operation | Responsibility and source entry points |
| --- | --- |
| Tool reads | `packages/core/src/tool/read.ts` and `location-mutation.ts` resolve the requested path and apply external-directory and read permission decisions. Acquisition and format paths live in `tool/read-filesystem.ts`, `read-formats.ts` and `read-format-git.ts`; retained and derived content has its own paths in `read-references.ts` and `read-baselines.ts`. A permission decision and the object subsequently acquired must refer to the intended resource. Directory listing, media, structured formats, Git storage and continuation are part of this responsibility. `grep` and `glob` have their own Location and permission paths. |
| Explicit transfer | Task handoff is intentional sharing, not general access to another Session. `tool/task.ts`, `read-sharing.ts` and `read-references.ts` own the parent/child and placement checks and the scope of retained evidence. A recipient continuation must preserve the original owner and transfer context; a retained result is not a blanket filesystem grant. |
| Writes and commands | `write`, `edit`, `apply-patch` and `bash` resolve through `LocationMutation`, then use their relevant permission and mutation/execution paths. Patch can report partial application; it is not an atomic transaction. Bash's structured external workdir check is authoritative; best-effort scanning of command arguments is advisory. Tool safety, Git safety and output inspection retain their separate responsibilities. |
| Session execution | `session.ts` owns Session creation and movement; `session/execution.ts` routes by Session ID through `SessionStore` and `LocationServiceMap` to a Location-scoped runner. Child placement and same-project move rules are explicit operations. The runner, filesystem, tool registry and permission state are Location-scoped, while the store and execution coordinator are process-global. A location-scoped service is not itself a tenant boundary. |
| Hooks, background and resume | Lifecycle hooks use the Session's placement (`session.ts`, `relay-hook-*`). Hook receipt recovery selects implicit-local rows by project and directory and reports explicit workspace recovery unsupported (`relay-hook-recovery.ts`). Background tasks and later resume must retain the relevant Session/Location context; process-local drain coordination is not durable clustered ownership. Abandoned running tool work is settled as interrupted rather than silently replayed. |
| UI and API | UI selection supplies context; server handlers and the core operation own their checks. In particular, `packages/server/src/handlers/fs.ts` serves the filesystem API through its own `FileSystem` path, while `handlers/session.ts` handles Session operations. These are distinct surfaces from model tool permissions. File responses have `nosniff` and sandbox CSP; installed renderer behavior remains a separate qualification. |
| Shared resources | The process-global Session store and coordinator, database/event storage, application tool registrations and project-level configuration or approvals may be shared by design. Location registries overlay process registrations. Sharing a process or backing store does not authorize cross-Session transfers, and these shared resources must not be advertised as isolated tenants. |

## Integrated protections from the 0.3.11 work

- File reads compare the approved source with the opened file before consuming bytes. Directory and Git paths recheck the relevant identities. A path recheck cannot make a sequence of filesystem or Git operations atomic. Portable directory handling lacks the Linux descriptor path. The contract assumes a trusted local account and filesystem.
- A shared continuation keeps the original owner. Replaying bytes and baselines requires the live recipient and owner to retain the approved placement. A move must wait until readers have released that placement or return a busy result.
- `session/store.ts` compares durable placement, current project and the Location context before execution. `host/session-execution.ts` routes forced resumes and background work. `session/hooks.ts` uses the same check for installed hooks. Move coordination covers the durable commit and prevents overlapping execution. Coordination is process-local.
- Git initialization can change the project identity. The Session page confirms the change and offers a new draft. History stays bound to its original project. The browser fixture uses a simulated server. The Core placement cases exercise real temporary Git repositories.

## Follow-up after 0.3.12

The first reference lookup takes place before the recipient may wait for consent. A source continuation opens the source again and has no retained artifact on which to perform a late owner check. The follow-up binds that continuation, a retained replay and a baseline to the original content owner and recipient through the same process-local placement mechanism. After consent, `tool/read.ts` acquires both placements, rechecks the grant and revalidates the source. An additional approval of linked Git storage also requires rechecking the shared reference. A conflicting move fails busy. Interruption, denial or completion releases the placements through the read scope. An unrelated Session can still move.

The recipient owns its new navigation IDs. Derived source pages and further fragments of the same retained artifact keep the original placement owner and expiry. The sender receives no implicit access to those IDs. Newly captured artifacts belong to the capturing Session. A fresh path read starts an independent chain under that Session’s permissions. The ownership identifier in `tool/read-references.ts` stays inside Core.

### Acceptance map for the changed paths

Test filenames below are relative to `packages/core/test` except where indicated. These are expected outcomes for the new candidate. Record the actual CI source and run separately.

| Finding and owner | Positive control | Refusal or cancellation |
| --- | --- | --- |
| SB-01 · `tool/read.ts` and `location-mutation.ts` | `tool-read-source.test.ts` reads a canonical internal alias and an explicitly approved external page through the registry. | An out-of-project internal alias returns no content. Directory refusal stops before source permission. A file refusal leaves the overwrite guard empty. A later directory refusal blocks the next page. The fixture controls permission replies. |
| SB-01 / SB-02 · `permission.ts`, `tool/read-sharing.ts` | `permission-audit.test.ts` stores both Sessions in SQL and hands a real page reference to the child. The child reads the next page when authorized. | With the same tool materialization, separate recipient denies of external directory and file access both override saved project grants. Neither denial discloses the second page. |
| SB-02 · `tool/read-references.ts` and `tool/read.ts` | `tool-read-sharing.test.ts` follows a shared source through three pages, checks expiry and private navigation, and restores access after restoring placement. A third Session may move during a held replay. | Deterministic permission and load barriers cover a changed owner or recipient, a busy move and release after a partial acquisition. The fixture controls Session rows and permission timing. `tool-read-reference-store.test.ts` covers admission, expiry and original artifact ownership. |
| SB-02 · `session/store.ts` and `session.ts` | `session-parent-placement.test.ts` moves another Session in a temporary repository, interrupts the reader, then commits the original move once. | The busy move leaves the original SQL row and event history unchanged. This case uses recording-only execution. The separate runner case exercises forced resume and background wake with a changed project identity. |
| SB-02 · `control-plane/move-session.ts` and Server Session handler | `packages/server/test/session-move-http.test.ts` exercises both placement-only moves and transfer of changes over real HTTP. | Both modes must return HTTP 409 for held placement and HTTP 400 for another project. The original Session remains in place and the destination receives no file. |

The focused Core selection also includes `tool-read-format-output.test.ts` for linked Git storage and `move-session.test.ts` for the patch and durable receipt boundary. The broader regression set includes `permission-audit.test.ts`, `tool-write.test.ts`, `tool-edit.test.ts`, `tool-apply-patch.test.ts` and `tool-bash.test.ts`. Search authorization in `tool-search-ripgrep.test.ts` runs without a search binary and cannot establish native traversal behavior. Restart checks in `session-recovery-crash.test.ts` and `session-backup-recovery.test.ts` cover specific isolated recovery cases. Installed IPC, OS-specific filesystem behavior and native provider execution still require platform receipts.

### Session rules for writes, commands and native search

At base `7a32f2582a`, the additional cases in `packages/core/test/permission-audit.test.ts` use a temporary Location and two SQL-backed Sessions with the same project and agent. Each case starts with an ask rule and saves a project grant. The test schedules two calls concurrently through one registry materialization, then swaps which Session has a deny rule and exercises both again.

| Operation in `packages/core/src/tool` | Authorized Session | Denied Session |
| --- | --- | --- |
| `write.ts` with `edit` permission | Creates a file with the expected contents | Reports the edit rule and leaves its target absent |
| `bash.ts` in the foreground | Writes a marker and exits successfully | Reports the bash rule and leaves its marker absent |
| `grep.ts` and `glob.ts` via ripgrep | Returns the fixture content or filename | Returns an error without the sentinel. A separate denied call leaves both Omni process counters unchanged. |

This exercises tool authorization within one trusted local account. The concurrent calls have no enforced interleaving. The process counters cover the isolated search refusal only. Installed IPC, OS confinement, external search roots and background execution need separate evidence.

## Sandbox and evidence

`ToolSafetySandbox.wrap` prepares bash under the active profile. OS confinement depends on the requested profile and available backend; ordinary execution may be unconfined, and an eligible profile can allow unconfined fallback. Exact network capabilities have stricter fallback rules. This is the existing policy seam, not a second universal sandbox; permission checks, path handling and OS confinement are distinct controls. See [Session API](../specs/v2/session.md) and `packages/core/src/tool-safety-sandbox.ts`. Platform/backend behavior must be stated for the actual run.

The following are existing test entry points, not a claim that they cover every route or passed on this candidate:

| Area | Test entry points |
| --- | --- |
| Resolution and read acquisition | `packages/core/test/location-mutation.test.ts`, `tool-read.test.ts`, `tool-read-acquisition.test.ts`, `tool-read-source.test.ts`, `tool-read-formats.test.ts`, `tool-read-format-output.test.ts`, `tool-read-references.test.ts` |
| Transfer and Session placement | `packages/core/test/tool-read-sharing.test.ts`, `tool-task-read-evidence.test.ts`, `session-parent-placement.test.ts`, `move-session.test.ts`, `session-run-coordinator-exclusive.test.ts`, `session-runner-recovery.test.ts` |
| Hooks and API | `packages/core/test/relay-hook-session.test.ts`, `relay-hook-recovery.test.ts`; `packages/server/test/fs-read-http.test.ts`, `session-move-http.test.ts`, `session-background-http.test.ts` |
| Existing confinement | `packages/core/test/tool-safety-sandbox.test.ts`, `tool-safety-sandbox-repairs.test.ts`, `tool-safety-sandbox-runtime.test.ts`; the Linux witnesses and hosted-probe discovery limitations are described in [modularity contracts](../architecture/modularity-contracts.md). |

For closure, map the final changed paths to positive and negative real-implementation tests using isolated fixtures, then record exact source SHA, CI run and executed cases, guardrail result, review, and platform/backend limitations. Historical results support investigation only; skipped or unexecuted platform branches are not passes. Linux CI does not establish macOS or Windows behavior. Public installed-product claims require receipts for the exact installed candidate. No new PASS, multi-tenant guarantee, release authorization or #1933 closure is asserted by this record.
