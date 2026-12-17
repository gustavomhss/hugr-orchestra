# `atlas repair`

Use this CLI command **after a merge** to open a repair pull request for stale Own units from a reviewed worklist. It
requires legitimate access to the live Atlas store and fresh facts. CI reports what needs repair; it does not have the
store or authorize new owners, facts, or territory assignments.

## Fix a blocked pull request before merge

Work on the exact committed SHA of the pull request branch that contains the source change. Do not use
`atlas repair` here: it requires an up-to-date `dev` checkout and opens a separate PR.

1. Review which units and dependents are affected. Resolve missing or stale evidence through the normal Atlas
   process. Refer to the structural report for additions, removals, and changes that need a human decision.
2. At the appropriate root, run [`atlas own-export`](./own-export.md) for the affected units. It takes its source
   revision from `HEAD`. Review the complete export, including the unchanged units it carries.
3. Run the materializer for the same root and SHA as described in [`own-export`](./own-export.md). Commit the
   regenerated snapshot and skills on the **same pull request branch**. The resulting commit keeps the source
   revision reachable without making the generated files their own input.
4. Have Linux CI re-run the Own guard on the updated pull request. A stale or structurally incomplete projection
   is not ready to merge.

## Repair after merge

Start with a clean checkout at the current `origin/dev` SHA and build the Atlas packages
(`npm run typecheck` from the module builds the compiled snapshot contract).

| Projection | Working directory | Artifact | Command |
| --- | --- | --- | --- |
| Orchestra host | Repository root | `host-repair.json` | `ATLAS_SOURCE_ROOT=. atlas repair --project <id> --worklist <path-to-host-repair.json>` |
| Atlas module | `modules/atlas`, or the root of a standalone Atlas checkout | `atlas-worklist.json` | `atlas repair --worklist <path-to-atlas-worklist.json>` |

Do not use the module worklist at the host root or the host worklist in the module. The host project ID must identify
the current Atlas project, not a seat, agent, or repository name guessed from the unit. The worklist contains rows
`{unit, stale: [path, ...]}` under `units`. When a worklist carries an exact `head` SHA, that SHA must match the
checkout. If it does not, obtain a new worklist; do not edit the SHA to make an old one pass.

Review `structural.json` separately. It identifies coverage gaps, removed units, and other structural changes that
need a human decision. The repair queue is for live units that can be rebuilt, not permission to drop an existing unit,
assign a new owner, or promote unreviewed facts. An absent artifact is not an empty worklist.

## What it does

1. Checks the worklist, working tree and current `origin/dev`. An empty valid worklist does not create a branch.
   A matching open repair PR for the same base and root is reported rather than created again.
2. Exports the requested units from the store. The export is a complete snapshot and keeps units outside the rebuild
   rather than treating the worklist as the scope of the entire replacement.
3. Materializes the reviewed snapshot in a temporary detached Git worktree. It commits only `OWN-SNAPSHOT.json`
   and `.orchestra/skills/own/` for the selected root, without switching the maintainer's checkout.
4. Rechecks `origin/dev` before pushing `atlas-repair-<12-character HEAD prefix>` (with `-host` for host mode).
   Checks the base again before opening the PR against `dev`. It never force-pushes, updates `dev`, or merges.
   If the base advanced after the branch was pushed, the branch may remain but the command does not open its PR.

A regular materializer failure rolls back the two outputs. The file and directory renames are **not crash-atomic**.
The command uses a disposable worktree so a failed isolated repair does not replace the maintainer's working copy.
If a crash or rollback error occurs, inspect the reported backups and temporary worktree; verify the restored
projection with the guard before using it. If PR creation fails after push, check for an existing open PR and
recheck the base before attempting publication again. A retry can reuse the pushed branch without pushing again
only if its sole parent and tree match the reviewed repair. A different branch is refused.

The normal Git push is preceded by a remote ref check and never uses force. Git rejects non-fast-forward updates;
the operation is not an atomic create: a branch appearing at a matching ancestor between the ref check and the
push can still be fast-forwarded. The command rechecks the branch tip and base before opening a PR.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | A repair PR is open or already exists, or the worklist is empty. |
| `1` | Invalid invocation or worklist, missing host project ID, or no composed runtime. |
| `2` | Repair refused: commit mismatch, uncommitted changes, rejected export or projection, or a failed Git/GitHub operation. |

## Authority

`atlas repair` binds `atlas-query`. It reads the store but does not write knowledge or change Genesis, its
generations, cursor, or permissions. It writes only the reviewed Own projection in the repair commit and opens a PR
for the normal review and CI process. It is not a `WRITE_PATHS` member.
