# Manual app performance suite

The app's high-volume performance diagnostics live under `packages/app-shell/e2e/performance` and are excluded from normal local and CI Playwright discovery. The benchmark config builds the web app from `apps/web` and serves the production bundle before running scenarios serially.

Run the suite explicitly from `packages/app-shell`:

```sh
bun run test:bench
```

PowerShell:

```powershell
$env:PLAYWRIGHT_WORKERS = "1"
bun run test:bench
```

The suite contains:

- cold and hot session-tab timing
- home-session click timing split between content and titlebar-tab paint
- single-session tab close timing through stable home restoration
- cached session repaint and mutation tracing
- streaming timeline throughput, RAF-gap, long-task, geometry, and remount diagnostics

All benchmarks import the shared `benchmark` fixture. Pages created through Playwright's `page` fixture automatically capture main-frame navigation history and emit a Chrome trace when `ORCHESTRA_PERFORMANCE_TRACE_DIR` is set. Benchmarks that need isolated browser contexts use `withBenchmarkPage`, which owns the context and the same diagnostics lifecycle.

New benchmarks should look like normal Playwright tests:

```ts
import { benchmark, expect } from "../benchmark"

benchmark("measures one interaction", async ({ page, report }) => {
  // Only scenario-specific setup and interaction belong here.
  report({ durationMs: 42 })
})
```

The fixture requires every benchmark to call `report()`, automatically names and closes traces, captures navigation history, attaches that history when a test fails, and emits metrics as a consistent `BENCHMARK` JSON line.

```text
BENCHMARK {"name":"...","context":{"project":"chromium","platform":"darwin"},"metrics":{...}}
```

Every observed page also emits `BENCHMARK_PAGE` with the same run ID, navigation history, and optional trace path before the final status-bearing `BENCHMARK` record. Chrome traces are browser-wide page-lifetime diagnostics; scenario metrics use narrower explicitly named observation windows.

This follows the stack's own guidance: [Electron recommends repeated Chrome DevTools and Chrome Tracing measurement](https://www.electronjs.org/docs/latest/tutorial/performance), [Chrome DevTools recommends Performance recordings for runtime work](https://developer.chrome.com/docs/devtools/performance), and [Playwright uses traces for test debugging rather than renderer profiling](https://playwright.dev/docs/trace-viewer).

These Playwright benchmarks profile the shared app renderer in Chromium. A future packaged Electron benchmark that needs main-process and multi-process attribution should use Electron's official [`contentTracing`](https://www.electronjs.org/docs/latest/api/content-tracing/) API rather than extending this renderer harness with bespoke process instrumentation.

CPU and high-volume visual profiling are disabled by default. Set `TIMELINE_CPU_PROFILE=1` to enable both, or additionally set `TIMELINE_VISUAL_PROFILE=0` for CPU-only profiling.

The streaming scenario's 30x CPU throttle is a deterministic stress profile, not a simulated end-user device.

Benchmarks do not assert machine-dependent performance budgets. Streaming processes 160 deltas by default and reports renderer-observed completion time, throughput, RAF callback-gap distributions, frame-budget equivalents, and long tasks through final geometry settlement. Delta count and delivery batch are included in result context when overridden. These are main-thread callback diagnostics, not compositor presentation or dropped-frame measurements. Visual-only and geometry metrics are `null` when their probes are disabled. Tab metrics describe sampled DOM observations. Assertions verify scenario and metric collection completion. Repeated repaint states are run-length grouped, but every original observation timestamp is retained alongside raw mutation batches and layout shifts.

Committed smoke and regression tests continue to own correctness coverage for pagination, tab paint, context resize, collapse state, and composer spacing.

## Streaming fixture qualification

The shared timeline fixture serves native V2 snapshots and a persistent HTTP SSE connection. Preserve the same part/call IDs across both, and update snapshots from `onDeliver` batches only. Enqueued future events must not appear in HTTP history. The producer cadence models the input workload; wait for rendered outcomes, never for that timer. Teardown owns the connection, producer, sockets and heartbeats; a closed stream must not deliver through `releaseAll()`.

For changes to this fixture or its event contract, qualify both publishing consumers from the repository root:

```sh
bun run test:ci app \
  e2e/performance/timeline/session-timeline-benchmark.spec.ts \
  e2e/performance/timeline/session-research-benchmark.spec.ts \
  --runner playwright --config e2e/performance/playwright.config.ts \
  --benchmark-renderer current --os linux
```

The timeline suite exercises streaming and the review pane; research adds the retained-result tool publication and result interactions. The CI contract pins one worker, zero retries and three repetitions. Keep the default workload for fixture qualification; reducing history, deltas or diff payloads invalidates comparison. If the transport helper changes, also run `e2e/performance/unit/persistent-event-stream.test.ts` through the Bun CI runner.

`script/test-ci-request.ts` and `test-ci.yml` derive these benchmark variables; do not pass them with `--env`:

| Variable | CI value |
| --- | --- |
| `RESEARCH_BENCH_RENDERER` | The explicit `--benchmark-renderer` value; use `current` for this qualification. |
| `RESEARCH_BENCH_REVISION` | The actual snapshot checkout's lowercase 40-hex `GITHUB_SHA`. |

These variables are recorded in `test-ci-evidence/benchmark-runtime.json`. Only a passing run with complete metrics establishes qualification; a setup failure before metric collection does not establish a performance baseline. Compare runtime changes with the same fixture and workload on both revisions, and retain the raw diagnostics.

## Chrome traces

Set `ORCHESTRA_PERFORMANCE_TRACE_DIR` to emit a standard Chrome DevTools trace for every benchmark page automatically:

```sh
ORCHESTRA_PERFORMANCE_TRACE_DIR=/tmp/orchestra-performance-traces \
bunx playwright test --config e2e/performance/playwright.config.ts \
  timeline/session-tab-switch-benchmark.spec.ts
```

The emitted JSON is a standard Chrome trace and can be loaded directly into the Chrome DevTools Performance panel. `devtools-tracing` can optionally inspect it from the command line without adding package scripts or dependencies:

Trace capture mirrors [Puppeteer's official tracing defaults and lifecycle](https://pptr.dev/api/puppeteer.tracing), using Chrome's `ReturnAsStream` transfer mode and failing when Chromium reports trace data loss.

```sh
bunx devtools-tracing stats <trace-path-from-BENCHMARK_PAGE>
```

INP analysis requires a trace with a supported navigation/interaction insight. Selector statistics require a trace captured with `ORCHESTRA_PERFORMANCE_SELECTOR_TRACE=1`.

`e2e/performance/playwright.uncapped.config.ts` disables Chromium frame-rate limiting for explicit uncapped diagnostics. Native product benchmarks should use the default Playwright configuration.
