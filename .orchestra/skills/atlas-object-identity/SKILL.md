---
name: atlas-object-identity
description: Explain Atlas object addresses, deduplication and why a kernel put may not survive a restart.
---

# Object identity

The kernel store deduplicates by content address in memory. A successful put alone gives no durability guarantee. Treat the stored value as immutable because the store retains the object supplied. For a question about restart behavior, stop here.

For a missing object, check the result of `put` in `modules/atlas/packages/kernel/src/store.ts` before tracing persistence. An empty address indicates that the object could not be addressed. For current kernel evidence use `atlas_context` with `{"action":"unit","unit":"modules/atlas/packages/kernel"}`. Report a hold as unverified. [Genesis kernel map](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-atlas-engine.md).
