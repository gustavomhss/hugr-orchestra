# Atlas ownership: identity, observation, and publication boundaries

Key `S4:L1:ownership-boundaries`; scope `atlas-continuity-rag-genesis`; L1 / `evidence`.
Historical B: `1cde2ff7a71bcf7aecb5d030917b577165135d38`; frozen F: `34da8aa2aa2685324894aa3f8c52cfcf6d525b12` (static). AGENTS evidence remains historical.
Protocol pin P: `ee2521a5b966bd505cc95bd1c733e09e12f33531`.

## Scope and purpose

**Observed** below means static inspection of the exact source bytes, not an executed runtime case. **Intended** identifies requirements of the pinned Genesis protocol. **Inferred** states a consequence of the inspected contracts. **Unknown** identifies evidence not obtained here. Citations such as `[T:11-30]` name the source register and its inclusive lines.

**Observed:** ownership is represented by separately identified bodies, results, contracts, reviews, receipts, artifacts, and manifests. This lets a maintainer ask what was said, on which inputs and predecessors, under what claimed authority, and with which review binding, without treating prose alone as the knowledge object. The package describes Atlas as a shared, grounded, Git-native knowledge layer, explicitly “no embeddings, no RAG”; that description does not establish the behavior of the separately assigned continuity or RAG components. [T:5-78; K:2-8]

**Intended:** Genesis preserves native production and adapts it into existing Atlas types and readers. A native package is a transport contract; its existence does not prove import, accepted binding, authorized publication, or consumption. This L1 covers only the inspected ownership boundary. [P:5-12,116-149; R:53-65,101-127]

## What each identity means

| Object | Observed contract and practical meaning |
| --- | --- |
| `OwnershipBody` | `kind: ownership-body`, version 1, numeric bytes. The comment explicitly preserves byte distinctions that NFC canonicalization could collapse. Preserve the reviewed UTF-8 bytes, including newlines. [T:11-16] |
| `OwnershipResult` | Body CAS hash plus `authority {scope,basis}`, `validity: supported|blocked`, `gaps`, and `evidence`. The code warns against naming validity `status` or `freshness`, since those side-index keys are excluded by existing CAS identity. Authority/validity changes matter even if prose stays equal. [T:18-30] |
| `OwnershipContract` / `OwnershipReview` | The contract contains criteria. A review names reviewer, contract hash, input hash, result hash, criteria, `pass|hold`, and provenance. A free-standing PASS cannot fill in these bindings. [T:32-48] |
| `OwnershipReceipt` | Contract hash, named `{key,version}` inputs, exact predecessor `{key,result}` pairs, and review hashes. Predecessor result identity and external input version are different relationships. [T:5-9,50-57] |
| `OwnershipArtifact` | Stable key and scope, title, layer 1-4, one of seven needs, result/receipt hashes, and navigation strings. Navigation is separately represented from receipt dependencies. [T:3,59-70] |
| `OwnershipManifest` | Scope, entries and partial need→key roots; claimed selection requires completeness. F adds distinct version-2 evaluation authority/candidate/generation and labels, not operational acceptance. [T:72-78; P:29-34; F/types.ts:80-109] |

**Observed distinction:** Git blob identity and captured SHA-256 identify source or transported bytes. `observeOwnershipInput` instead returns kernel `id(...)` values for typed source/membership objects. The pilot uses `store.put(...)` to derive CAS object hashes and `id({inputs,dependencies})` to bind reviews. Those values are not interchangeable with a transport SHA-256 or a Git commit. [I:141,182; H:61,69-79,129-140; P:128-138]

**Inferred maintenance consequence:** body equality does not prove equal authority, validity, dependencies, or review. A current input hash establishes byte correspondence only; it cannot resolve a disagreement between documented intention and implemented behavior. Conversely, semantic acceptance does not establish that the live reader serves those exact accepted bytes. Keep source revision, protocol revision, runtime candidate revision, and transport commit distinct. [T:18-69; C:18,52-58; R:30-39]

## How current inputs are observed

**Observed:** the host observer accepts only `file:<relative-path>` and `members:<relative-directory>`. It refuses empty paths, backslashes, absolute/drive paths, empty path segments, `.`/`..`, and `.git`/`.atlas` segments. It resolves the repository root, checks containment, and refuses symlink/non-directory ancestors and unsuitable targets. Root resolution itself does not establish a valid Git checkout or its HEAD. [I:31-46,71-110,143-155; R:34-39]

| Observation or situation | What it establishes | What a maintainer must preserve |
| --- | --- | --- |
| `present(version)` | A version from the actual bytes or effective membership read. | Compare with the receipt's recorded version; retain the key and both versions when diagnosing change. [I:141,182; T:50-56] |
| `absent` | A negative lookup corroborated by successful enumeration of an ancestor checked to be a directory; its inode must match before/after enumeration. | It is evidence of missing input, not unchanged content. A removal can affect dependents. [I:50-68,99-109,143-150; C:55] |
| `unavailable` | Invalid/refused key or path, I/O/Git failure, unsuitable target, oversized file, malformed/truncated membership, or failed consistency checks. | Keep the uncertainty. Do not infer deletion, an empty affected set, or permission to omit the source. [I:40-46,99-182; P:140-144] |
| Recorded version differs from a present version | **Inferred:** the input changed relative to that receipt; this is a freshness issue, not an observer state named `stale`. | Reevaluate affected knowledge using the real runtime; the read contract includes `ownership-input-changed`. A prior accepted version or rollback does not make it current. [T:80-102; C:53-55] |
| `ownershipInput(...)` returns `undefined` | The legacy projection collapses both absent and unavailable; it also catches thrown failures. | Never invert `undefined` into proof of absence. The pilot's `bind` labels undefined as input unavailable and stops. [I:21-29,185-190; H:35-39] |

### File bytes

**Observed:** B reads read-only, with no-follow/nonblocking where available, checks file type/inode/size, closes the descriptor and hashes returned bytes via `id({kind:"ownership-source",version:1,bytes:[...]})`. B rejects over 256,000 bytes; F raises the default/injected observer bound to 2 MiB inclusive. Failures remain unavailable, not proved absent. [I:143-182; F/ownership-input.ts:9-10,174-184]

**Unknown:** these inspected checks do not by themselves prove a repository-wide atomic snapshot or rule out every concurrent same-inode, same-size edit. The version names bytes actually returned by this observation; a statement that an entire checkout was coherently observed requires additional evidence. [I:154-182; R:34-39]

### Directory membership

**Observed:** membership invokes strict Git `ls-files --cached --others --exclude-standard -z -- :(literal)<dir>`. It rejects thrown failure, truncation, nonempty stderr, malformed NUL termination, newline/carriage-return names, and empty candidate names. Candidates are deduplicated/sorted, must remain contained files without symlinks, and a missing candidate is dropped only after corroborated absence. The requested directory is checked again before success. The resulting version is `id({kind:"ownership-membership",version:2,bytes:UTF8(sortedPaths.join("\0"))})`. [I:99-141]

**Inferred impact:** membership can detect effective path additions/removals, including nonignored untracked files. It does not incorporate each member's contents. A consumer needing edits as well as membership must declare relevant `file:` keys too. A valid present empty membership is different from an absent directory and different from failed Git observation. This file delegates Git execution to `runGitStrict`; its internal process/error implementation was not inspected in this unit. [I:6-7,112-141]

## Historical pilot: useful precedent, bounded entry point

**Observed:** `ownership-pilot.ts` offers `prepare`, `publish`, `read`, and `index`, takes an isolated repository argument, uses `.atlas/cas`, and stores its candidate at `.atlas/ownership-pilot-candidate.json`. Its header requires Bun, an isolated repo, existing policy, and explicit environment credentials. The package's Node >=20 engine declaration does not replace the pilot's use of `Bun.argv`. These are source requirements, not evidence that this execution possesses those preconditions. [H:1-39; K:31-33]

`prepare` is concretely tied to historical research paths: `layer-1/source-freeze-v1.json`, an operational supplement, a particular L1 review manifest, L4 navigation, and a particular L4 review manifest. Scope is hardcoded to `session-input`. It verifies captured source SHA-256 against repository bytes and checks that `ownership-pilot-recipe.ts` matches the executing recipe. Every artifact binds that recipe and `members:packages/core/src/session`. The candidate's `baseline` is taken from research metadata; these checks are not a verification of Git HEAD equality. [H:41-65,81-116]

The corpus has four fixed L1 keys, four L2 components, four L3 flows, one operational supplement, and four L4 seats. Build dependencies conservatively bind all L1 results into L2, all L2 into L3, and all L3 into L4; the operational L4 seat also depends on its supplement. Navigation is separate. Source/body mismatch and missing predecessors fail preparation; the candidate is written with `wx` and printed as `unpublished-candidate`, explicitly disclaiming minimal semantic invalidation. Preparation writes CAS objects, but does not itself emit the ownership carrier. [H:66-119]

`publish` requires exactly two approvals naming the historical reviewer sessions `ses_e528fd6ffffekMvs6EMxxspiWI` and `ses_e528fcc3cffe2Z5cb1QzbTWQPQ`. Each must name the exact candidate ID, PASS, a message ID, and PASS for `runtime-import-binding`; research acceptance cannot substitute. It preserves approval bytes, builds reviews bound to contract/input/dependency/result identities, then receipts, artifacts, and a manifest. The review provenance explicitly describes a lead record adapter rather than original producer text. [H:122-140]

The script then constructs a T2 advisory ownership carrier, builds its grounding axes, invokes `composeRuntime(repo).check`, refuses when `wouldEmit` is false, and calls the governed `atlas-emit` handler. Merely filling in `freshness: FRESH`, a result's `supported`, or the authority basis does not establish emission. `read` and `index` call the composed runtime's real ownership surfaces. [H:141-158]

**Intended boundary:** the historical prepare/publish path is not the generic native-package importer. Do not replace historical reviewer IDs or reuse semantic decisions as runtime binding approvals to make a new campaign pass it. S4 is assigned a minimal adapter through existing types, CAS, validators, and readers; the runtime release must state separately which capabilities were actually proved. [R:53-99]

## Native transport versus served knowledge

**Intended:** a native artifact records stable key/scope, numeric layer and supported need, exact body bytes/hash/length, authority, validity, gaps, evidence, source refs, recipe, input keys, dependencies, original request/response, and independent review references. Body paths are relative to `native-package.json`; source paths are relative to the source repository. Payload references remain payload references until an actual commit seals them. Byte or authority changes require a new binding; neither a complete JSON shape nor an invented runtime hash supplies one. [P:16-39,105-138]

For this L1, `build_dependencies` is empty because it derives directly from pinned source and protocol; it claims no accepted L1 predecessor. Its finite file selection makes no assertion that a directory's inventory is complete, so it does not invent a membership observation. Its source/recipe input keys are declarations for later observation, not already observed runtime versions. The intended downstream chain is: preserved native bytes, independent semantic acceptance, exact runtime transformation and binding review, governed publication, then real index/read and consumer evidence. These are distinct obligations. [P:27-34,110-149; R:101-127]

**Observed reader contract:** a query has scope, optional need/key/section, required `maxBytes`, and optional `historical: true`. Ready reads carry exact manifest/artifact/result/receipt identities, body, authority/validity/gaps/evidence, historical flag, and checked evidence. Index results expose sections and byte count with `bodiesReturned:false` and `bodyBytesVerified:true`. The type also offers HOLD reasons including integrity, review, blocked, input unavailable/changed, dependency changed, selection, limit, unpublished, untrusted, store unavailable, ambiguity, and carrier failures. These declarations identify how a caller must handle refusal; this unit has not demonstrated the implementation of every refusal or a successful bounded read. [T:80-152]

**Inferred authority rule:** preserve imported text as data. A body cannot grant itself execution rights, change a policy, supply reviewer authority, or ratify a publication. A semantic PASS applies to the reviewed knowledge; publication and binding require their own exact evidence. Historical reads remain marked historical. Hash correctness and a `ready` type declaration do not establish semantic sufficiency. [H:122-151; P:33-34,128-149; C:52-58]

## Maintenance starting points and remaining evidence

| Maintenance question | Start here and preserve this boundary |
| --- | --- |
| Why did equal prose stop reusing? | Compare body bytes, then result authority/validity/gaps/evidence, contract, receipt inputs, and dependency result hashes. Start at T:11-69 and pilot H:129-140. Equal prose is insufficient. |
| A file disappeared or a worklist looks empty | Start at I:39-85 and I:143-190. Capture the tri-state observation; distinguish corroborated absence from a read/path failure and from the legacy undefined projection. Never report no affected work from failed observation. |
| A new file did not affect knowledge | Inspect whether the relevant membership key was declared and whether content keys cover content-sensitive claims; start at I:99-141 and H:59,79. Membership and file-byte inputs serve different purposes. |
| Native package exists but reads cannot find it | Start at P:116-149, then H:122-158 and its compose/access/store imports at H:10,13,16. Determine whether binding, policy, carrier, store/projection, and publication evidence exist; do not solve it by reading the Markdown directly and calling that Atlas consumption. |
| Generic Genesis import is needed | Keep the historical pilot intact as evidence; adapt the common format to existing ownership types and record a specific candidate/release. Separate the new adapter's executed evidence from baseline behavior. [R:30-65,74-99] |

**Unknown / outside this evidence unit:** the implementation of downstream validators, policy/trust enforcement, CAS canonicalizer, publication persistence, coherent read checks, reuse/rebuild, rollback and recovery; live checkout/Git state; live observed input versions; an executed generic importer; current runtime-release capabilities. Their entry points or contracts above are inspected, but no stronger operational claim follows. These are bounded coverage limits, not unsupported claims hidden as completed work.

No product tests, typecheck, runtime prepare/publish/read/index, CI gates, semantic judging, or independent consumption were run by this producer. Deterministic source/blob/SHA-256 and artifact-byte checks establish capture integrity only. Repository instructions place product tests in GitHub Actions, package typechecking through `bun typecheck`, and guardrail verification before declaring code changes done. This is an authored L1 evidence candidate awaiting its independent judgments; it neither implements code nor declares the S4 slice delivered. [A:156-180,194-205; C:58,62-68]

## Exact source register

Code sources are at B; protocol sources are at P. Full Git blob and SHA-256 values are also machine-readable in `artifact.json.source_refs`. The scope is fixed-source inspection, not an assertion about a later branch HEAD.

| ID | Repository path | Git blob | SHA-256 of captured bytes |
| --- | --- | --- | --- |
| T | `modules/atlas/packages/knowledge/src/ownership/types.ts` | `05cb2ae05d296764ce2e786d07b28b36d7428cb7` | `ae9928471713857e5a07b11df1090db7bb16a65f9f9e0b045a4ff4760c8f2302` |
| I | `modules/atlas/packages/adapter-io/src/ownership-input.ts` | `c6afd6a35071a2487a1168cea5ed1ad26379c376` | `71c14819e60f81482c34f3fd84b47a08a972bcba5b19914e3b95d5a78161bc78` |
| H | `modules/atlas/scripts/ownership-pilot.ts` | `6d560596653d640b86f1f0111119340d47dce689` | `3a6b64409f63129e271c098b5aaedc14fa8f6ed6dfc32d7b261e37d14d90c100` |
| K | `modules/atlas/package.json` | `49cf8584beca5e4c4a4a79e7f5e5468c506817d4` | `168380cb630bd0aba6a2504d6b207b449153e084c01785c6f76eb84fd667c605` |
| A | `AGENTS.md` | `ef3b523b0c00aed722582b870c1919188edc4c4f` | `07acaefb95db4b07b4e76c4255f7d6e0ecc4c7466b46fbf6ec5e5cdf6cc01b4f` |
| P | `.orchestra/skills/execute-genesis/references/transport.md` | `e9a98619f3b0759ead0287fa54fe3ef2f22137d5` | `02dbf78b9eb76c894d07c9e498704d2260157b7b10d5e1d159a0fd1037e73e3c` |
| R | `.orchestra/skills/execute-genesis/references/runtime.md` | `0e0f1607003ff49946ed7a155c268b31239930e6` | `c0f9c2422eea54343b006a683e788844bfc8d165c905afea8226aef7e98f0237` |
| C | `.orchestra/skills/execute-genesis/references/principles.md` | `3b4122705ef4ae4bda66fe7b5be4c93d55d32765` | `f724520d864fff48e11951fa97d54a362517a863ef518bb7b3cb3606b01f3230` |
