# C6 navigation handoff — FINAL_FILES_READY

Two files changed in the working source, relative to frozen C5 `2ce994f4ef27cf4924e67df0c6d595f580ffa749`. No frozen file, CSS, selection handler, test case count, retry or delay changed. No product, test, build or typecheck was executed locally; no remote mutation was made.

## Cause and correction

C5 1440 light/dark trace snapshots show the same relation ID and URL before and after Enter, with no relation selected. Between focus and Enter, the queued scroll measurement replaces the SVG `<g>`: its Playwright target marker disappears while both path endpoints move up by exactly 111px, matching the existing lane scrollTop. The renderer uses keyed `<For>` item identity but `measure()` replaced every edge object. C6 uses Solid store `reconcile(..., { key: "id" })` for the path array, preserving each surviving edge object while updating geometry and selected state. Sorting, clipping, the64-path cap and genuine removal remain unchanged.

The source contract in both C4 and C5 opens a relationship with `atlas.setQuery({ relation: id, object: undefined })`. The capture now asserts that exact relation (including ordered endpoints), `object:null`, and unchanged scope/target/impact. It verifies focus before pressing Enter once. It retains the R09 name-visibility measurements before capture, all viewport assertions and complete journeys. The recorded JSON now states object null and the exact relation endpoints/impact.

## API check

The C5 root catalog pins `solid-js`1.9.10; app-shell uses that catalog. The official `solidjs/solid` v1.9.10 `packages/solid/store/src/modifiers.ts` exports `reconcile<T extends U,U>(value:T, options:ReconcileOptions): (state:U)=>T`, with `key?: string|null`. Array reconciliation matches existing entries by key and applies property updates to those entries. The repository's `patches/solid-js@1.9.10.patch` changes core transition/cleanup code only, not store/reconcile. Existing app-shell `proposal-workspace.tsx` already imports this store helper. No dependency change is needed.

Official Playwright1.59.1 Best Practices, Auto-waiting, Assertions and relevant Locators guidance were read through GitHub MCP. The added check is the awaited web-first `toBeFocused`, without repeated actions or synchronization sleeps.

## C5 evidence retained

`qualification/c5-ui/` retains the failed run47467879136, all logs, full verified artifact15910695748, original PNGs, error contexts, traces and decoded snapshots. Actual result:50 passed/57 executed,7 failed, zero skipped/flaky/retried. The failed C5 1024light screenshot already shows the consumer name `server`, relation-origin name `atlas.tsx`, both inspector endpoints and the continuity count `2 objetos acima`; no other visible unnamed card fragment is apparent in that state. The metric remains unchanged and must qualify all applicable variants remotely.

## Qualification boundary

This is a static, trace-supported repair pending C6 Linux UI/native/unit/types qualification coordinated by the parent. It does not claim a C6 pass or individual T1/T2 participant success/time. The two additional C6 test-only paths are owned by root (`memory-flow.spec.ts`) and language (`capture.impact-host.ts`). Their changes are outside this two-file patch.

## File identities

- `packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-map.ts`
  - SHA256 `a3b70ea13f2fd48a1440dc49d0f79bda5ab697e76a89016b7151872f442b8771`
  - Git blob `3963cd6e716a3276ce89ea2cc53aa9de3290a612`
- `packages/app-shell/e2e/orchestra/atlas-v2-capture.journeys.ts`
  - SHA256 `b5377468c20eca4bb993f1aaf696dab8cfac1d7ebea6f488d5be61b53e2d8861`
  - Git blob `5374ee769f79d01876376465a5e775c64aac53cc`

Patch SHA256: `1026134f2ed1e98b823476269af26eaf7ff7a57862743ec59478f4d8fa4a7b34`.
