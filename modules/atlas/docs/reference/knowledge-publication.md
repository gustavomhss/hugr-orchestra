# Knowledge publication and concurrent replay

The local projection and portable knowledge logs have separate consumers. A governed result is locally
committed when its projection generation is published. It is exported when its verified blob and content-keyed
event have been published. Neither state authenticates a portable claim: a clone still applies the existing
scope, row binding and independent reproof checks.

## Publication protocol

`withKnowledgeLog` captures the host-bound actor, source and timestamp before its first commit attempt.
Inside each attempt it compares the actual snapshot with the governed decision and creates an exact kernel
event for each changed row. That event includes the identity of the incumbent it replaced.

The projection wire format has an optional `knowledgeExports` array of those events. The projection row and
its export intention are serialized into **one generation**, published by the existing sidecar CAS. Every
raw projection writer carries pending events forward unless it explicitly acknowledges them. Staging cannot
create export intentions. The knowledge model and its governed write decisions remain independent of this
adapter-owned transport ledger.

After the commit, `recoverKnowledgeExports` reads a finite snapshot of pending events through the raw store:

1. Publish each blob through the same complete, hash-checked CAS primitive used locally. A partial existing
   portable blob is repaired; existence alone is not accepted.
2. Append the exact retained event and sync the log file. A leading line separator isolates an interrupted
   trailing append. Existing invalid bytes remain visible in the rejected-line count.
3. Acknowledge the successfully published event IDs through a fresh projection CAS. Every retry subtracts
   those IDs from the then-current pending ledger, preserving failed events and events appended by other
   writers. One damaged object does not prevent independent pending objects from being exported.

On a trusted startup, composition drains pending exports before replay. An export error identifies the local
commit as already present and leaves the intention available for recovery. Startup reports pending or
unavailable export state without making already-held knowledge depend on a writable portable log; existing
store provenance, identity and read rules still apply. A new process does not choose a
replacement actor, time, source, or event ID. The exporter always uses the raw store; an acknowledgement is
metadata maintenance and is not a new governed row or a newly logged outcome.

| Interruption | State retained | Recovery |
| --- | --- | --- |
| Before the projection CAS | No confirmed row or export event | The original governed operation may be retried |
| After projection, before blob | Row and exact pending event | Publish the referenced local CAS object |
| During blob publication | Pending event; no completed portable event | Atomically replace invalid bytes with the complete verified object |
| After blob, during log append | Pending event and complete blob | Append the same event on a fresh line; report the old rejected prefix |
| After log sync, before acknowledgement | Pending event and portable event | Re-append the same ID if necessary; the fold deduplicates it |
| During acknowledgement contention | Other writers' events remain in the newer generation | Recompute the subtraction against that generation |

The process-interruption contract relies on the existing local-filesystem CAS and append semantics. File bytes
are synced; directory synchronization and power-loss durability retain the platform limits of the underlying
sidecar/CAS implementation. This protocol does not claim distributed-filesystem transactional publication.

## Replay concurrency

Reproof binds candidates against a captured projection and staging snapshot. The candidate's intended
destination row is checked again inside every commit callback, including a CAS retry. Both the governed
projection and the independent staging sidecar preserve their respective incumbent. A different incumbent
means the plan is stale: replay preserves the live row instead of applying its earlier plan. This check does not depend on a successor
already appearing in the portable log. An unchanged incumbent on an unrelated key does not block the replay.

## Compatibility and identity

Older projection generations without `knowledgeExports` have no recorded pending events. No export receipt
or original actor is inferred for them. The explicit `migrate-layout` operation can schedule legacy rows with
its existing `migrated` provenance; it drains known pending events first. Repairing a blob for an already logged
row retains that original event, and freshness watermarks do not create a spurious migration outcome.

Layout migration may still export readable old-schema rows as candidate claims without rewriting or
restamping their local projection. Such legacy exports use verified blob-first publication but cannot record
a new outbox in a store whose write gate refuses the current identity schema. An old-schema store that already
contains pending events is refused instead of replacing their provenance with a migration identity.

An invalid pending event invalidates its containing generation just like an invalid projection shape. It is
never silently discarded on read. The existing previous-generation fallback and write refusal rules apply.
The metadata remains inside the ignored projection files, so no new tracked path, authority or policy
exception is introduced.

## Upgrade and rollback

Every process writing one local store must use the export-aware version. Older binaries ignore the additive
`knowledgeExports` field and can drop it when publishing a later generation. Stop older writers before the
upgrade; mixed-version writers against that store are unsupported. This does not change the meaning of the
hash/identity schema or pretend that an older reader implements a protocol it never knew.

Before rolling back, quiesce all writers, drain exports with the current version and verify the returned
publication status is `exported` with `pending: 0`. A pending or unavailable result blocks rollback until
recovery succeeds. Keep the local projection and CAS intact throughout that procedure. A fresh clone receives
portable events and re-proves them; it does not copy another checkout's pending ledger.

Acceptance cases are in `packages/adapter-io/test/knowledge-publication.test.ts` and
`packages/adapter-io/test/knowledge-log.test.ts`. They use the actual disk store, publisher and replay, including
competing commits at the planning and CAS boundaries. The Linux process cases in
`packages/e2e-blackbox/test/knowledge-publication-crash.test.ts` require an actual `SIGKILL` at five boundaries:
CAS-only, committed-before-export, blob-before-log, log-before-acknowledgement and fully acknowledged. A fresh
process inspects the ledger, recovers it and rebuilds a clean clone. These probes exercise compiled adapter
code with controlled reproof; they are not a substitute for the independent production-oracle acceptance.
Execute them through the hosted Atlas quality request; do not run the repository's test suite locally.
