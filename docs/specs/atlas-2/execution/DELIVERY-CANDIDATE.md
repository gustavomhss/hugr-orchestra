# Atlas — isolated delivery candidate

## Authorized scope and fixed contract

The owner authorized the next delivery step on 6 December 2026 after PR #1891: prepare an identifiable evaluation build, exercise a real project through Atlas, close/reopen, and deliver the resulting candidate. The accepted redesign, T1/T2, K1 and assistive campaign remain closed.

Baseline: `8e4b0cd98dd894dac5f1130387b5b2dfaf216bd2`, tree `bb3e4c3a6c76f8121888e17e171e164571c7a9df`. Work branch: `atlas-delivery`.

The current execution constraint is GitHub Actions Linux; repository mutations use GitHub MCP. The installed owner application and its data are outside this execution. Official stable publication and updater-feed promotion are separate from an isolated candidate.

## Acceptance

| ID | Required observation |
| --- | --- |
| D1 — exact packaged source | Build the actual Electron beta application with the existing packaging and resource checks. Record source/tree, build inputs, executable, app.asar, bundled CLI and native resource hashes. Archive the candidate, extract it separately and verify the delivered bytes before running the journey. |
| D2 — isolation | Use a fresh Electron profile and independent data/config/cache/state/database locations. Keep a disk-backed database; `ORCHESTRA_TEST_ONBOARDING` must be absent. Inherit no owner credentials. Retain beta identity, no update feed, existing security fuses and resource validation. Do not install a system protocol handler or replace an installed application. |
| D3 — real project | Use a disposable checkout/copy of tracked source from an identified real repository revision. Record corpus paths and byte hashes. Use the packaged application's actual backend and filesystem; no fabricated HTTP responses, route fulfillment or browser fixture backend. |
| D4 — preparation and exploration | Exercise the supported production preparation/index path and identify whether each action is UI-driven or a native preparation prerequisite. Prove the resulting native manifest/catalog in the packaged UI, the selected project and object, Map/List navigation and current source bytes. Never claim an index was created by a UI action that does not create one. |
| D5 — facts and source | Exercise a genuine persisted fact and its recorded source/current-file distinction through the UI. If a declared evidence import is needed to give the project knowledge, record the real import/admission path and its provenance; do not describe supplied knowledge as automatic inference from code. |
| D6 — close and reopen | Gracefully close the isolated packaged application, observe the old application/backend terminate, reopen the same extracted candidate with the same isolated profile/store, and prove the same project/catalog/fact/source identities without rebuilding or reseeding. |
| D7 — evidence and review | Retain original logs, screenshots and structured results for each attempt, with zero automatic test retries. Run change-scoped types and repository guards in Linux CI. Independent review decides whether the actual observations meet D1–D6. Failed attempts remain failed. |

## Delivery boundary

The first runnable candidate is Linux x64 beta, an isolated unpacked application archive. Its qualification does not certify a macOS or Windows binary. A Mac Intel installer requires its own compatible native build and execution evidence; the Linux result cannot be relabeled as that evidence. The official release workflows currently include macOS/Windows runners and prod-channel metadata, so they are not used to produce this isolated Linux candidate.

The candidate is an evaluation artifact, not an approved stable release. The official release process in `docs/guides/releases.md`, including installed-artifact and distribution qualification, remains intact for a later stable promotion. No existing feed, release, tag, credential policy, lockfile or safety gate is relaxed by this work.

## Current state

Contract fixed before implementation and independently reviewed with no implementation blocker. Packaging and the real-project journey are not yet executed.
