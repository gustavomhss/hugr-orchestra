---
name: maestro-tool-routing
description: Who can anchor Atlas units to a work proposal, assignment or work package? Check seat permissions, missing tools and held Atlas reads.
---

# Maestro routing and Atlas evidence

Use the stable seat ID in `modules/maestro/coordination/src/roster.ts`. A display name can change. Check the seat's grant and the tool's runtime checks before changing a prompt.

For Atlas reads, follow `modules/maestro/coordination/src/v2/tools/atlas.ts` and `modules/maestro/coordination/src/v2/atlas-source.ts`. Maestro can read; only `archie` can anchor selected units to proposed work. An anchor does not approve the work.

For orientation, stop here. For current Atlas evidence use `atlas_context` with `{"action":"unit","unit":"modules/maestro/coordination"}`. A catalog lists metadata. A held read leaves the claim unverified. If the response offers a retry, check the suggested unit matches the task and submit that exact request separately. Cite the successful unit and revision only if its content supports the claim.

See the [Genesis Maestro source map](../../../modules/atlas/docs/genesis-maintenance/documents/s3/s3-l1-maestro.md) for the division between coordination and Core execution.
