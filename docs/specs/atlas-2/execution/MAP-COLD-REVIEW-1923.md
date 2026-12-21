# Atlas map cold-review closure — Issue #1923

This follow-up closes the post-merge findings recorded after PR #1921.

## Correctness contract

- A dependency arrow points from the object that depends to its dependency.
- Long reciprocal relationships must not share the same geometric locus.
- Every rendered path must remain outside card interiors and retain its exact relation identity.
- Fan-in and fan-out ports are distributed on measured card boundaries instead of collapsing into one point.
- Object and relation ordering is a strict total order for distinct path identities, including canonically equivalent Unicode spellings.
- The selected relation has priority inside the finite rendering budget.

## Visual identity contract

- A projected source owns one color/pattern signature across its outgoing relationships.
- The allocator uses all twelve available signatures before reusing one.
- Reuse is an explicit finite-palette condition; object names, full paths and the relation inspector remain the identity contract.
- Selection and hover preserve the source signature. Focus isolation uses stroke weight and crossing underlays rather than reducing meaningful connector contrast.

## Completeness contract

The footer and map guide report drawn connections against eligible connections on the current object pages. Relationships omitted only by the drawing budget remain available by exact identity in the Relationships inspector.

## Qualification

The corrective branch must pass Linux unit geometry/projection tests, production Playwright map journeys, app and E2E typechecks, repository guards, Atlas guards and the native assistive matrix before merge. Validation is performed without independent agents in this session; no independent House or Leslie Lamport approval is claimed.
