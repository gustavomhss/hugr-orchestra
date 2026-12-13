# Native16 — prospective admission and D11/D12/D13 consumers

**Status: AUTHORED_NOT_RUN.** This is a concrete CI executor and finite workflow. No native product, test, preparation, admission or query was run by this author. The preparation below is the separate real CI result supplied by ROOT. The templates allocate no generation, vote, consumer identity or ratification.

## Fixed scope and real preparation

The consumers are S1-04-D11, S1-04-D12 and S1-04-D13, in that order. Each has a distinct native **routine** ledger with at most **2 index calls, 3 reads and 30,000 body bytes**. Every query, including the first, comes from its fresh consumer context. Finish is explicit and makes no native call.

| Identity | Exact value |
|---|---|
| Preparation run/job | 49124961305 / 151114524548 |
| Control commit | 0dd01ae25da759e78821c066042197ea3dd8ec1d |
| V1 | 3fc0dda8a72c47c062437f4d88d19562f40ef8f4d24eabf97d3dfbec9599c031 |
| V2 | 18ab46b7da9f805ad56bed36996b82e51436e40cb67530318b263034cd78e300 |
| Plan | 785faf7c71f6a7e46e5fc270097517cec40c22e73bbf8c1fed8f7ed17ca8335c |
| Obligations | 3ee3cc53a207a6e471179a33b27bd14b154b6090092d717f2a315ae33bc8bc4a |
| Source C | 96f273df8a5896e6aef0343b60d5a424ba5e2f66 |
| Runtime R2 | 6bbb5dfb61d003b88ae5414a37605b442e95ece9 |
| Runtime fingerprint | b2366ad143c38d6dddd87f4d8ef16ecc71f7674a006116c65bced9923ff914b9 |

Public preparation artifact: 16680402766. Private CAS-only custody artifact: 16680677717. Exact ZIP hashes, sizes, public metadata files and two private member identities are in config.template.json. The private tar member is native16-prepared-unit-state.tar.gz, with **no private/ prefix** inside the ZIP. ROOT supplied its metadata and that of unit-state-inventory.json; the author did not open private custody.

Only the baseline/ tar prefix is extracted, at /tmp/genesis-native16-1324cbe454b9/baseline. Source and target materializations remain absent. The original source path survives as original_root metadata. The initializer creates a new descriptor on this host; an initialized descriptor or prior ledger is never restored.

Inventories are sorted on both sides by the exact POSIX string row["path"]. Paths, types, byte counts and hashes must still match exactly; duplicate paths are rejected. This handles the diagnosed component-order versus string-order difference without relaxing inventory equality.

## Exact R2 policy semantics

R2 does not accept an arbitrary policy filename on the index/read CLI. It always reads .atlas/evaluation-policy.json. loadEvaluationAccess binds root, plan, obligations, candidate, generation and scope to the host descriptor, validates one consumer against the plan, then freezes the combined state/policy identity for that process. Policy drift during that capability's lifetime is refused.

The bridge keeps three immutable policy source files and installs their exact bytes between processes:

1. Admit once under the fixed admission-only policy.
2. After that CLI exits, install D11's fixed policy.
3. After D11 explicitly finishes and its process groups are absent, install D12's policy.
4. After D12 explicitly finishes and its process groups are absent, install D13's policy.

Replacement is atomic: exclusive .next file, flush/fsync, then os.replace. A pending file is preserved as uncertainty, never repaired or replayed. Each transition records the old hash, exact new reference, case, process-group absence and complete before/after authority and ledger snapshots. Descriptor, ordinary policy, actual admitted manifest, generation and every existing ledger remain unchanged.

Native ledgers are keyed by candidate, generation, consumer and mode. Consumer identity is not in the descriptor. The wrapper permits a ledger only for an opened case, permits a query to change only that case's ledger, and refuses disappearance, replacement, decrement, an inactive-case debit or pending state.

Decisive exact-R2 sources are ownership-evaluation-policy.ts, evaluation-read-budget.ts and evaluation-state-io.ts under modules/atlas/packages/adapter-io/src, plus modules/atlas/scripts/genesis-evaluation.ts. Source pins/hashes are in source-provenance.json.

ROOT authorized authorship of this explicit transition. Execution still requires the paired binding and principal ratification to cover it with the real generation and policy bytes. No R2 code is patched.

## Finite adaptive transport

The workflow has one Linux job, a 60-minute timeout and eighteen sequential envelope steps. Each case gets at most five query attempts plus finish. After five attempts only finish is accepted. Earlier finish is allowed; three early finishes skip unused workflow slots. There is no sixth query per case or nineteenth envelope.

The bridge deadline is 3,300 seconds from bootstrap, with ten-second polling. The remaining workflow time is for preservation. Host loss or cancellation can prevent GitHub from completing always() steps; incomplete export never becomes a completed trace or permission to resume on another host.

Execution branch: genesis-upper-1324. Read-only mailbox: genesis-upper-mailbox1324.

Mailbox paths are requests/{run}/{case}/{seq:04d}.json. A case starts at sequence 1. Each envelope binds actual run, case, candidate, generation and that case's previous stdout SHA256. The first previousResponseSha256 is null. Query envelopes contain only index/read data; finish contains no query or code.

The reader pins the file to an observed Git commit, verifies its Git blob and size, rejects duplicate JSON keys/non-finite numbers, and preserves original bytes before interpretation. Accepted commits must descend from ROOT's configured mailbox lease and the preceding accepted commit. The reader cannot write to GitHub; ROOT publishes chosen envelopes.

Each global slot produces either:

- results/responses/slot-NNN/stdout.json and receipt.json for a native query.
- results/responses/slot-NNN/finish-receipt.json for finish.

Each directory is uploaded immediately with the existing pinned upload-artifact v4 action before the next wait. Stdout is copied byte for byte, including refusal or incomplete output. Successful output must match the actual admitted manifest and evaluation context. Debits are checked against returned UTF-8 body bytes.

ROOT delivers only the two exact files for the current consumer's query. consumer-file-transport.md permits complete sequential reads of those paths as transport. Each consumer receipt contains only its own ledger view and a hash of the fuller coordinator snapshot. All previous ledger hashes remain in coordinator artifacts. No operating-system sandbox is asserted.

The semantic answer goes to ROOT outside the mailbox. Finish only records the decision to stop. It does not claim correctness or campaign acceptance.

## Binding and unresolved inputs

The binding covers all sixteen prepared entries, four criteria per entry, and two distinct reviewers: **64 cells per reviewer, 128 total**. The historical generic helper's ten-entry validator is not called. The wrapper checks the same native schema for sixteen entries and then uses the real R2 admission CLI.

The five destinations are J1-request.md, J1-response.md, J2-request.md, J2-response.md and binding.json under evaluation-admission-native16-01/. No judge request or response is authored here. The binding template contains actual entry metadata and **null decisions/cells**; it cannot pass validation.

ROOT must still supply:

- A real unique generation allocation and provenance, asserting first admission of that generation and first execution of these cases.
- Three actual fresh consumer handles and a verified initial mailbox commit.
- Admission-only policy and three read policies with the allocated generation and frozen byte hashes.
- Two real request/response pairs and binding explicitly covering the sequential policy installation and unchanged limits.
- Principal ratification covering those exact bytes, restore custody and protocol.
- Final config.json and config.sha256, with every dependency resolved and final executor/workflow hashes.

**config.template.json is deliberately inexecutável because it still contains nulls.** config() rejects it before the first subprocess. Policy templates retain a null generation. No executable config.json/digest, actual binding, generation allocation or ratification is delivered.

ATLAS_RATIFY_TOKEN=/root reaches only the single admission subprocess after ratification checks. Product subprocesses use an environment allowlist. The GitHub read token stays in the Python transport outside the native root and never becomes a product argument or environment variable.

## Preservation and reuse

The bridge derives from the public D10 wrapper at commit 6516843f0e53c18f2eef169c2317c95e597aedb4, SHA256 c910d95403ef1be6dba67945555852d38732ad235e18b7229f4d782fbb31a902.

Generic helper definitions are imported in CI only after verifying SHA256 ba2235d9e7b978db709fa7a97e2ebeb1e63cea301d4d8df64870e5050c21d8d5 at the existing membership-admission path. This is the later prospective helper revision with explicit cleanup observations; it is not claimed to be the historical D10 helper hash. Its execute/export/binding/ratification specializations are not called.

Commands have unique labels and preserve PID, argv, exit status, complete stdout/stderr hashes and timing. Attempts are committed before Popen. Only completed delivery/finish phases can continue. An uncertain attempt is never retried; pending coordinator .next files and native lock/.next entries block continuation and remain preserved.

Final preservation archives the complete owned baseline before further verification, including opaque CAS, host descriptor, policies, ledgers, partial files and lock directories. This custody archive is not a rehosting authorization. Raw native operations and mailbox bytes remain private; public output is coordinator metadata and selected native responses.

The final receipt distinguishes collection from acceptance. Failure, timeout, missing finish, drift, changed ledger, incomplete output or incomplete export prevents a complete trace.

## Publication and validation

Suggested remote directory: docs/atlas-genesis-requalification/parallel-maintenance-s1/resume-1324/native16-consumers/.

Install the workflow as .github/workflows/genesis-native16-consumers.yml. runner.temp appears only in step env/with expressions. The delivery manifest lists the exact upload set. The local reference/ and authoring/ folders are excluded.

Validation was AST parsing, JSON/YAML structure, source comparison, hashes, metadata/path coverage and finite-slot analysis only. No executor, helper or runtime was imported/executed; no product tests ran. CI guards and real execution remain ROOT work. Applicable root AGENTS and guardrail instructions were retained; no waiver was requested. Additional AGENTS paths for the new resume directory were checked and absent.
