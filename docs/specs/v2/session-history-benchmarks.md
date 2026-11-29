# Session history performance evidence

ENG-11 compares the history reader and Claude delivery selection against commit
`7170738e0ac4dc1d43aca87961855e96f5fa4180`. The scripts run only in GitHub Actions.
They emit measurements, not a performance acceptance claim. Keep the JSON artifacts
and the Actions URL beside any result quoted in the engineering ledger.

## Comparison boundary

Both variants use exactly the same harness, Bun version, dependencies, current
database schema and generated code. The baseline imports the unmodified historical
`history.ts` or `host.ts`, extracted with `git show` into a temporary sibling file.
The candidate imports the current module. Each JSON record contains the source
commit, source tree, source blob, harness commit, harness tree and harness blob.
The script hashes the loaded source and refuses a mismatch with the recorded blob.

This is a controlled comparison of those modules under the same runtime. It is
not a comparison of complete historical application builds. In particular, the
baseline Claude host uses the same supporting modules as the candidate. The
measured path only reads delivery metadata, selects pending history and returns
the two no-work stream events. Its SDK seam throws if it attempts a query; tools,
questions and state writes are also refused. Provider latency, new prompt delivery,
tool execution and compaction recall are outside this measurement.

The candidate's legacy-to-cursor migration is timed separately before repeated
host turns. The baseline has no migration, so that field is `null`. Every active
Session owns distinct messages and metadata; the fixture does not reuse one
history object while claiming many active Sessions.

## Workload and output

The default matrix is 1,000, 10,000 and 50,000 messages per Session, with 1, 8 and
40 active Sessions. Core reads one cold pass and three warm passes. Claude reads
one cold pass and ten warm passes. Both variants must use the same dimensions and
pass counts. The defaults are not fixed acceptance thresholds. A declared balanced
plan may instead use 40, 5 and 1 warm passes for 1, 8 and 40 Sessions, respectively,
giving 40 warm samples per scenario for both variants. Keep all nine dimensions;
omitting dimensions leaves the full matrix unqualified. The legacy Claude selection
uses repeated array membership scans. First pilot 50,000 messages with one Session
in Actions, then choose the shared sampling plan from that evidence. Partition
dimensions into separate jobs rather than lengthening the normal CI job timeout.

Records include cold and warm median/p95, sample counts and the individual timings.
Cold means the first read of each Session in that process, not a cold operating
system cache. Small scenarios have few cold samples; their p95 is not a stable
population estimate. The Core cache exposes retained payload cost and decode
counters only in the candidate; baseline counters are `null`, not invented.

Memory fields are the process's reported heap and RSS before measurement, sampled
peaks after each operation, and retained values after explicit garbage collection.
They include the fixture and runtime, and sampled peaks can miss allocations
between samples. The Core cache's estimated retained payload bytes are a separate
metric and must not be described as measured heap use. Run a single dimension in a
fresh process when attributing memory changes to an individual case; a matrix in
one process may retain allocator pages from earlier cases.

## Adopted ENG-11 component objectives

On 2026-11-29 the audit integrator adopted the following objectives for ENG-11 A4,
using the historical baseline and the implemented 32 MiB cache budget. The original
audit acceptance wording remains unchanged in the engineering ledger. These are
engineering objectives for the measured component; the remediation does not assign
a numeric product or provider end-to-end latency objective.

| Objective | Measurement and eligibility | Acceptance |
| --- | --- | --- |
| Bounded retained cache cost | Core's `runnerCacheStats().retainedBytes`, after a cache update has completed | At most `32 * 1024 * 1024` estimated bytes. Histories exceeding the entire budget are returned without being retained. |
| Decode only the mutable boundary and new rows on a hit | Difference in `decodedRows` for a read whose window remains cached, with unchanged baseline and compaction identity | At most one previous boundary row plus the new rows returned after that boundary. |
| Claude no-work selection avoids a p95 regression | Warm p95 of `already-delivered-host-turn`, paired baseline/candidate on the same runner with the same harness and workload | Candidate p95 is at most its paired baseline in each of the nine matrix cells, with 40 warm samples per variant per cell. |

The retained-byte budget is a stable payload-cost estimate. It does not cap process
RSS, measured heap, temporary arrays, or history held by a caller. Functional tests
exercise growth, shrinkage, eviction and an oversized history; benchmark snapshots
also record the observed retained cost. Keep actual RSS and heap beside these values.

The decode objective applies to cache hits. A cache miss, eviction, baseline change
or compaction change can require the full window. Report these cases and their
latency rather than treating every repeated read as a hit. In the fixed-size fixture,
if all active windows fit and remain retained, total decoded rows after the cold pass
must increase by at most the number of warm reads because no rows are appended.
`slice`/`concat` still copy prefix references, so the whole warm read has an O(H)
array-copy cost even when decode and byte accounting follow only the delta.

The final Core matrix uses the balanced 40/5/1-pass plan for 1/8/40 active Sessions,
giving 40 warm samples in every cell. Preserve the first Core matrix, including its
three-pass plan and any slower results; do not compare its separate runners as though
they were a paired before/after experiment. The final Core report lists every warm
p95 regression against its own paired historical baseline. Core latency is a reported
tradeoff of bounded caching and cost accounting, without a newly invented latency gate.

The Claude objective is a fixture-level non-regression gate. The initial cursor
migration remains a separate reported cost. Reusing earlier Claude evidence requires
identical host, delivery and harness blobs and retains the earlier source/run identity.
The nine-cell p95 measurements do not estimate a production latency distribution.
A product latency SLO would additionally need an adopted real workload, measurement
window, population, service boundary and latency budget.

## Actions invocation

Use a checkout with the baseline commit available, frozen dependencies installed,
and the candidate scripts present. The following is an Actions shell step, not a
local test command. Upload `benchmark-results/` even when a later scenario fails.

```bash
set -euo pipefail
benchmark_base=7170738e0ac4dc1d43aca87961855e96f5fa4180
benchmark_candidate="$GITHUB_SHA"
git show "$benchmark_base:packages/core/src/session/history.ts" > packages/core/src/session/history.benchmark-baseline.ts
git show "$benchmark_base:modules/engine-adapters/claude-code/src/v2/host.ts" > modules/engine-adapters/claude-code/src/v2/host.benchmark-baseline.ts
trap 'rm -f packages/core/src/session/history.benchmark-baseline.ts modules/engine-adapters/claude-code/src/v2/host.benchmark-baseline.ts' EXIT
mkdir -p benchmark-results
export BENCHMARK_HARNESS_TREE="$(git rev-parse "$benchmark_candidate^{tree}")"
export HISTORY_ROWS=1000,10000,50000
export HISTORY_SESSIONS=1,8,40
export HISTORY_PASSES=3
export DELIVERY_PASSES=10
for benchmark_variant in baseline candidate; do
  benchmark_source="$benchmark_candidate"
  if [ "$benchmark_variant" = baseline ]; then benchmark_source="$benchmark_base"; fi
  export BENCHMARK_VARIANT="$benchmark_variant"
  export BENCHMARK_SOURCE_SHA="$benchmark_source"
  export BENCHMARK_SOURCE_TREE="$(git rev-parse "$benchmark_source^{tree}")"
  export BENCHMARK_SOURCE_BLOB="$(git rev-parse "$benchmark_source:packages/core/src/session/history.ts")"
  bun packages/core/script/benchmark-session-history.ts | tee "benchmark-results/core-$benchmark_variant.jsonl"
  export BENCHMARK_SOURCE_BLOB="$(git rev-parse "$benchmark_source:modules/engine-adapters/claude-code/src/v2/host.ts")"
  bun modules/engine-adapters/claude-code/script/benchmark-delivery.ts | tee "benchmark-results/claude-$benchmark_variant.jsonl"
done
```

Compare only matching benchmark, scenario, row count, active Sessions, pass count
and harness blob. A useful report shows both absolute timings and candidate/baseline
ratios, with slower or higher-memory cases retained. Do not turn one no-work Claude
path into a claim about end-to-end turn latency. Missing cases, failed runs or a
source mismatch leave the corresponding performance acceptance open.
