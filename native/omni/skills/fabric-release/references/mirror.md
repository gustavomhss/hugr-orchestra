# The GitHub mirror

The source of truth is HuGR Orchestra at **`native/omni`**. `github.com/gustavomhss/hugr-fabric` is its read-only
mirror. The [integration plan](../../../docs/orchestra-integration.md) records the original owner decision from
2026-10-06, when the canonical path was `packages/omni`; that historical path is still valid when replaying old
commits. New work belongs in `native/omni`.

## How the mirror is made

- Up to `415038b` the mirror's `main` is fabric's own history: the commit the subtree import recorded
  (`git-subtree-split`). After it, `script/omni-mirror.sh` replays Orchestra's `dev`: each first-parent commit of `dev`
  that changes the Fabric tree becomes one mirror commit with that tree, the original author, committer, dates and
  message, and an `Orchestra-Commit: <sha>` trailer. For each source commit, the replay independently resolves
  `packages/omni` or `native/omni` and rejects a commit containing both. The commits are fully determined by their
  source, so a re-run makes the same SHAs. (`git subtree split` was used first; on `dev`'s history it overflows dash's
  recursion limit and runs past an hour, so the replay replaced it.)
- Orchestra's `.github/workflows/omni-mirror.yml` runs on pushes to `dev` that touch `native/omni/**`, the mirror
  workflow or `script/omni-mirror.sh`, and by hand. Branch runs share `concurrency: omni-mirror`; running jobs are
  never cancelled half-way:
  1. it fetches the mirror's `main` and checks that it is exactly what an earlier run pushed: the tree of the
     Orchestra commit named in its newest trailer, or `415038b` itself. A mismatch stops it with an error naming
     the source path and stating that the mirror has a commit Orchestra does not;
  2. it replays the new `dev` commits and pushes them to the mirror's `refs/heads/main`, **fast-forward only**. It never
     forces. This replay does not run a product gate. A successful mirror job proves synchronization, not product
     qualification. Orchestra's `omni.yml` native suite is opt-in for epic-labeled PRs or manual dispatch; ordinary
     pushes and unlabeled PRs do not run that three-OS suite.
- It authenticates with an SSH deploy key with write access, in the Orchestra secret `OMNI_MIRROR_DEPLOY_KEY`, and pins
  github.com's host key.
- Owner decision O4 requires protection for the mirror's `main`, with the deploy key as the only bypass. That
  recorded decision is not a live read of the repository's current protection settings.
- The mirror's own CI (`.github/workflows/ci.yml`) runs only on `v*` tags and by hand. Product qualification is
  performed in Orchestra. Its `omni-artifacts.yml` calls `scripts/build-artifacts.mjs`, as the mirror's
  `release.yml` does. Both artifact workflows have eight-target matrices. The candidate Linux-only lane being
  added is Orchestra `.github/workflows/omni-release-linux.yml`; see [RELEASING.md](../../../RELEASING.md).

For a candidate receipt, record the canonical source SHA, its `native/omni` tree SHA, the mirror commit and tree
SHAs, the mirror's `Orchestra-Commit` trailer and the synchronization run. Compare the trees and source identity
explicitly. A newer mirror commit or a green replay alone does not prove it contains the reviewed candidate.

## Release tags

A release is tagged in Orchestra, never on the mirror: tag the release commit on `dev` as `omni-v<version>`
(`omni-v0.2.0`) and push the tag. The same workflow points the mirror's tag `v<version>` at the mirror commit made
from the tagged commit, which starts the mirror's release-check CI. That commit must be on the mirror's `main` already.
If the tag arrived before the `dev` run that mirrors its commit had finished, the job is red: re-run it once that run is
green. An existing mirror tag is never moved; a refused tag push turns the job red.

Do not push a release tag during candidate preparation. The tag starts the mirror's multi-OS release checks,
which are outside the current Linux-only execution scope. The owner publication gate applies to the concrete
release, including its tag route.

## Rules

- **Never commit, push, merge or open a pull request on the mirror.** Every change goes into Orchestra's
  `native/omni` and reaches the mirror through the replay. A commit made on the mirror makes the next push a
  non-fast-forward. The mirror job turns red, and someone has to untangle it by hand.
- Issues and pull requests that arrive on the mirror are ported into Orchestra by a maintainer, credited, and then
  closed on the mirror with a link.
- Relative links inside Fabric's docs and skills stay inside `native/omni`. The mirror holds nothing else, and
  `scripts/skill-check` refuses a skill link that leaves the package.
- Release tags are made on the source of truth, as `omni-v*` in Orchestra (above). Never tag a commit that exists only
  on the mirror.

## When the mirror job is red

The job names the reason in its error line.

1. A non-fast-forward means someone wrote on the mirror. Find the stray commit (`git log mirror/main` against the
   split) and port its content into Orchestra if it is wanted. Restoring the mirror is a force push, which needs the
   owner's yes.
2. A qualification failure after extracting the standalone tree may reveal an outside path, script or workspace
   dependency. Inspect the failure; the mirror replay itself does not run `ci.mjs`. Fix source dependencies in
   Orchestra's `native/omni`, then qualify again. Never patch the mirror.
3. "the OMNI_MIRROR_DEPLOY_KEY secret is not set", or a refused SSH login: the deploy key is missing or was rotated.
   Recreate it (below).
4. A tag job red because its split is not on the mirror's `main` yet: wait for the `dev` run, then re-run the tag job.

## Setting up the deploy key (once, by the lead)

```text
ssh-keygen -t ed25519 -N "" -C "orchestra omni-mirror" -f omni-mirror-key
gh repo deploy-key add omni-mirror-key.pub --repo gustavomhss/hugr-fabric --title "orchestra omni-mirror" --allow-write
gh secret set OMNI_MIRROR_DEPLOY_KEY --repo gustavomhss/hugr-orchestra < omni-mirror-key
rm omni-mirror-key omni-mirror-key.pub
```

Then the owner adds the deploy key as the only bypass of the ruleset on the mirror's `main`.
