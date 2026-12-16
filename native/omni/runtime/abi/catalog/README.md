# Fabric ABI catalog · 4A

The current increment covers the 44 mandatory function signatures, the separate negotiation symbol,
all 23 result kinds, the private run path and context options. The remaining records in `types.incomplete`
are opaque pointer targets. These declarations are internal review material. No provider, SDK support,
negotiated table or platform compatibility is implied.

## Review the contract

- `api.json` declares the fixed negotiation descriptor, 12 direct calls and 32 submissions.
  Slot numbers determine physical order. The single submission prefix and suffix expand the
  93 parameter declarations to 217 parameters. Negotiation contributes no slot.
- `types.json` declares nominal references, fixed records, extensible prefixes and relationships.
  Zero and absent remain distinct. Pointers borrowed from a result expire with its last release.
- `values.json` binds numeric domains to fields and each result kind to its body and claimable
  resource. A cursor requires a result even though it has no body.
- `slots.txt` is a hand transcription of the approved TAB signatures for independent comparison.
  The generator never writes this file. Changes to the reference require separate review.

## CI and maintainers

Run these commands from `native/omni` in an authorized CI environment. Use a fresh, untracked
output directory for inspection. The suite uses its own temporary directory.

```sh
node --test runtime/abi/catalog/catalog.test.mjs
node runtime/abi/catalog/generate.mjs --write new-review-directory
node runtime/abi/catalog/generate.mjs --check new-review-directory
```

The writer refuses existing directories. The checker regenerates in memory and rejects missing,
stale and extra files without modifying them. Output includes a C header, Rust declarations,
Rust constants and an expanded reference. Consumers never run this tool.

## Handoff to 4D

Validate the fixed descriptor and all 44 typed entries before opening a context. A missing entry
or incompatible major must stop negotiation before any process starts. Borrow the request only
during `run_start`. On acceptance keep the operation until `take` consumes it or the caller
abandons delivery. `wait` and `operation_cancel` do not consume it. After `result_view`, preserve
partial output and diagnostics together. Release the owning result exactly once after the final
borrow. Actual negotiation and execution with an installed consumer remain integration work.
