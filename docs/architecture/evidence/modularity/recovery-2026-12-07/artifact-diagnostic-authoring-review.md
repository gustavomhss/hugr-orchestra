# Existing artifact diagnostic — source review packet

This packet prepares one diagnostic workflow on the exact documentation authority **b2745326292d45cf580437a5ea0cbd964cc7d7d7**. The historical product remains **35797b320201efbb64230f08e948b61a736e0a21**. The qualification commit is **c3a710eb8f9a723d66b24314b15f24670656cbf7** and adds only **.github/workflows/modular-predecessor-diagnostic.yml**.

## What changed after the first controller review

| Finding | Source correction |
| --- | --- |
| A continuously readable HTTP stream or a long ZIP/JSON operation could pass a cooperative deadline before the next check. | Each metadata/request/download and complete ZIP/JSON/projection phase now has an absolute SIGALRM deadline bounded by the shared clock. Previous alarms resume with their remaining absolute time. |
| Source verification and finalization could continue outside the claimed total budget. | A300-second ownership clock starts before materialization. Work reserves30seconds for a fresh finalizer; source verification, bounded owned cleanup and final projection have explicit remaining deadlines. |
| Missing or partially written controller state could prevent cleanup after ownership was established. | The finalizer uses the independent ownership clock, records unavailable state without inventing the original first failure, and attempts conservative cleanup. Unadmitted public outputs can be discarded without reading or hashing them. |
| Publishing the raw CRC of an operational member exceeded the public field list. | The CRC is checked internally; only the validation boolean is public. No new raw-member SHA256/Git hash is computed. |

The complete inverse contains35 exact source hunks. Applying them in either direction reproduces the complete prior/current controller bytes. The public schema projectors and ZIP coherence implementation remain byte-identical to the first complete controller; the runtime configuration is unchanged.

## Materialization and execution boundary

The workflow has14 run steps and9 literal parts for two reviewed payload files. Its largest run is16,235 characters, below17,000. The complete materializer validates the actual event/commit/parent/tree, the sole100644 workflow addition, three authority bodies, the actual workflow plan and all literal chunks, the exact two reconstructed files, UTF-8, hashes and modes before setting ready.

The only execution is the reviewed standard-library diagnostic in Linux GitHub Actions. It reads exactly the two existing ZIPs and does not reacquire the original assets, execute their contents, run product tests, run package scripts or call canonical control functions. The standard Actions token is scoped to the one read step. The independent finalizer receives no token from that step.

## Honest cleanup limits

Partial materialization is cleaned only after proving the namespace owner, plan, actual workflow source, allowed paths and exact prefixes. If owner.json is absent or incomplete, cleanup reports failure and refuses unauthenticated deletion. No positive cleanup guarantee is made for that case.

The ready finalizer separately handles absent or invalid controller state. Unknown paths, invalid modes or changed identities block deletion. A deadline or cleanup failure remains a failed diagnostic; no original preflight, operational, B11 or90B failure is converted to success.

## Evidence

Only closed projections are retained. Operational members are bound by the authenticated full ZIP plus fixed member path, coherent headers, exact size and internal CRC validation. Missing members, oversized members and rejected schemas remain distinct. Only new closed projections receive new hashes; the already-public preflight receipt and complete ZIP identities remain unchanged.

The packet contains58 author checks, all static text/hash or Git API metadata checks. Runtime remains **NOT RUN**. No ref was created and no workflow was dispatched by the author.
