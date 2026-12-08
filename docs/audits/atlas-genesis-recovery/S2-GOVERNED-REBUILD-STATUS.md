# Atlas Genesis S2 — Governed rebuild status

Status: **MECHANICALLY BOUND, PENDING INDEPENDENT REVIEW**

This document closes the historical recovery search for S2. It does not approve, publish, activate, promote or release the governed replacement candidate.

## Historical replay decision

The exact historical runtime, source archive, package transport, root path, approval custody and 13-entry shape were replayed deterministically.

| Identity | Value |
|---|---|
| Historical approved candidate | `e59490a968311b5ec8dbc4236e9b5f54d013b8f738ca9808f8daa667c001ff10` |
| Deterministic replay candidate | `a1f16226037ad4446b6f960fb022deb8113ce2a76f203396d7d443e58b95d3e5` |
| Historical prepared SHA-256 | `4043f34cef29c2480d6586c352470b1c8e740d0863dca035da7ef410e45373a3` |
| Replay prepared SHA-256 | `aadf898549a4153eeb55417b11ceb31e236f3d67a2998cf8c0ed9280fa072435` |
| Contract | `9f3829c9ebdd70aa303b9eb1f167bda77adf2f3b1988e98a973205d712ddfce2` |
| Runtime revision | `34da8aa2aa2685324894aa3f8c52cfcf6d525b12` |
| Historical replay verdict | `HOLD_NON_PORTABLE` |

The historical artifact search is closed. No further open-ended branch, ZIP or Actions artifact search is authorized for S2.

## Governed candidate disposition

The current candidate has 13 entries and 69 content-addressed objects. Its evidence was partitioned without laundering the historical approval:

| Evidence class | Entries | Treatment |
|---|---:|---|
| Exact historical input and result vector | 5 | Historical evidence may be cited; bind the new candidate identity |
| Identical result, changed input vector | 5 | Carry semantic evidence only; independently review the current binding |
| Changed input and changed result | 3 | Fresh semantic and current-binding review required |

The three changed results are exactly the three L2 entries. Ten result identities remain identical to the approved historical candidate; five complete input/result vectors remain identical.

## Mechanical qualification

Run [`48146089676`](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48146089676), job `147760337242`, succeeded on commit `596838954ba55fc9d19b7f9892c48913b54a4207`.

Result:

```text
PASS_MECHANICALLY_BOUND_PENDING_INDEPENDENT_REVIEW
```

Verified with the pinned Atlas kernel and native input observer:

- 69/69 CAS objects reproduce their content addresses;
- candidate and contract identities reproduce correctly;
- 13/13 artifacts, results and body objects are internally bound;
- 13/13 package bodies are byte-identical to their CAS bodies;
- 818/818 input references reproduce their recorded versions;
- 626 unique source files have one consistent identity each;
- 756 source references and 65 payload references match their declared SHA-256 digests;
- zero mechanical failures.

The governed packet contains 134 receipt-declared files plus the receipt itself. Local readback found zero missing files and zero digest mismatches. It intentionally contains no `J1-response.json` and no `J2-response.json`.

Artifact:

```text
ID       16206069481
Name     atlas-genesis-s2-governed-rebuild
Bytes    1812808
SHA-256  08854c015e387b1ac8e2774e4eec9502983329a047edad4fc76e91d221deb448
Expiry   2027-01-07T19:47:27Z
```

The canonical machine-readable closeout is [`s2-governed-rebuild-receipt.json`](s2-governed-rebuild-receipt.json).

## Remaining gate

S2 is no longer blocked by technical uncertainty. It is blocked by explicit governance:

1. J1 and J2 must independently bind candidate `a1f16226037ad4446b6f960fb022deb8113ce2a76f203396d7d443e58b95d3e5`.
2. Both must cover all 13 entries.
3. Eight changed input vectors require current-binding review.
4. The three L2 results require fresh semantic review.
5. Any blocking finding leaves publication held.

Until both current-candidate reviews pass, the packet remains non-authoritative and cannot be published, activated, promoted or included in a release bundle.

## Safety state

- no external model calls;
- no fabricated reviewer response;
- no historical approval reused as current approval;
- no publication, activation, promotion or release;
- no change to `dev`.
