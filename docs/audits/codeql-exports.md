# Export wildcard review

The 7 December CodeQL scan reported [95](https://github.com/gustavomhss/hugr-orchestra/security/code-scanning/95) and [96](https://github.com/gustavomhss/hugr-orchestra/security/code-scanning/96) in the former script entry point. At reviewed commit d373b3b5c5, [the entry point](../../script/module-architecture.ts) re-exports [the package implementation](../../packages/script/src/module-architecture.ts).

Both expressions substitute a single NUL marker for the one allowed wildcard to find the prefix and suffix of an export target. The marker belongs to an internal lookup. No sanitized path is emitted from either replacement.

- In fullSourceExports, a code pattern must contain exactly one star and no NUL. The target after matching must contain exactly one marker. A violation throws EXPORTS_FULL_SOURCE_INVALID before generating any exports. The temporary lookup at line 135 cannot admit a multi-star key. The matching logic in resolveExport independently excludes such patterns.
- The private inverse call at line 150 is reached only after every code key has passed that validation. Both stages operate on the same map and key set. Replacing additional stars would change no accepted mapping.

The [R17 regression](../../packages/script/test/module-boundaries.test.ts) covers multiple stars in the key and in the target separately. Each must report an invalid full-source mapping and fail the boundary gate. The adjacent valid case covers exact-match precedence and the longest wildcard prefix.

Assessment for both alerts is inapplicable under these invariants. No scan was suppressed or dismissed. Reassess if the grammar admits multiple wildcards, the inverse helper gains a new caller, or the source map can change between validation and inversion. Hosted regression results and rescanning remain separate evidence.
