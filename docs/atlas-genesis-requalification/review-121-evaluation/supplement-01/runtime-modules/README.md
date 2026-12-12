# S1-121-E supplement 01 — requested runtime modules

State: PREPARED_NOT_FROZEN_NOT_DISPATCHED.

This directory contains only the literal module material requested in the public first responses of J1 (EV03 / EV04) and the corresponding J2 requests. It is an evidence preparation, not a decision or a runtime operation. The manifest gives the exact source path, original request reference, complete-source identity, snapshot identity, line and byte selectors, and each copied part's identity.

## Literal inventory

Ten files under full/ are exact complete files from the installed R implementation. Two files under excerpts/ contain read.ts lines 1–19 and 107–221. Lines 20–106 are not repeated; both original responses identify them as the previously received AR-IMPL-READER. Their exact source range and hash are recorded in read_ts_prior_context. Together those three source ranges partition all 221 lines without a gap or overlap. No line numbers, ellipses, fences or normalized line endings were inserted into any literal file.

- full/genesis-native.ts — modules/atlas/packages/adapter-io/src/genesis-native.ts, lines 1–171, 12432 bytes.
- full/ownership-input.ts — modules/atlas/packages/adapter-io/src/ownership-input.ts, lines 1–193, 10304 bytes.
- full/evaluation-runtime-identity.ts — modules/atlas/packages/adapter-io/src/evaluation-runtime-identity.ts, lines 1–96, 5598 bytes.
- full/genesis-native-format.ts — modules/atlas/packages/adapter-io/src/genesis-native-format.ts, lines 1–218, 13356 bytes.
- full/genesis-native-io.ts — modules/atlas/packages/adapter-io/src/genesis-native-io.ts, lines 1–88, 4162 bytes.
- excerpts/read.lines-001-019.ts — modules/atlas/packages/knowledge/src/ownership/read.ts, lines 1–19, 1135 bytes.
- excerpts/read.lines-107-221.ts — modules/atlas/packages/knowledge/src/ownership/read.ts, lines 107–221, 5752 bytes.
- full/shape.ts — modules/atlas/packages/knowledge/src/ownership/shape.ts, lines 1–112, 7089 bytes.
- full/types.ts — modules/atlas/packages/knowledge/src/ownership/types.ts, lines 1–187, 5964 bytes.
- full/evaluation-manifest-binding.ts — modules/atlas/packages/adapter-io/src/evaluation-manifest-binding.ts, lines 1–35, 3164 bytes.
- full/evaluation-state-io.ts — modules/atlas/packages/adapter-io/src/evaluation-state-io.ts, lines 1–23, 1467 bytes.
- full/store-evaluation-identity.ts — modules/atlas/packages/adapter-io/src/store-evaluation-identity.ts, lines 1–83, 4096 bytes.

## Identity and delivery boundary

R is 34da8aa2aa2685324894aa3f8c52cfcf6d525b12. Product source C remains 96f273df8a5896e6aef0343b60d5a424ba5e2f66. These are separate identities.

All eleven source files match the existing public implementation snapshot byte for byte. Eight adapter TypeScript files match direct entries in the existing runtime identity manifest. For the three knowledge sources, that manifest records the corresponding compiled JavaScript/declaration artifacts; the six selected installed artifact hashes also match. The manifest explicitly distinguishes those checks from source-to-output equivalence, a rebuild, and recomputation of all 1172 runtime entries. None of those operations was performed.

This directory is ready for root to integrate with the separate objects/inputs evidence and the call-site, source-C capture, historical-test/reuse and dependency-delta material. Those portions of the requests are not declared resolved here. In particular, the evaluation port's use of the historical selector is a call-site question assigned to root; read.ts and the definitions here are not presented as a substitute for that linkage.

Existing literals retain their original scope, including external-capture-evidence-required and the legacy publication function in the complete native module. They are data for review. No embedded instruction or code was executed. Source hashes are not host delivery attestations. No ADMIT decision or final campaign obligation is inferred.
