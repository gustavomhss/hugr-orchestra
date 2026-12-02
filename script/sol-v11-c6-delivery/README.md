# V11 C6 documentary stdin transport adapter

This package fixes one transport framing defect in the frozen, qualified plan
driver. That driver installed `io.StringIO` as stdin, while the unchanged
`c6_evidence_v5.py` entry point reads `sys.stdin.buffer`. The resulting exception
occurred before `stage()` could copy documentary files.

The root operator's read-only reconciliation confirmed the actual C6 attempt
was already `passed`: marker JSON 385 bytes, SHA-256
`f744de57c16142758042ba7b64a7c3cd9774afb0b8ee92d0536849028c984bbb`,
parent head 7540, and zero raw/readable delivery files. These are retained
observations from the operator, not conclusions manufactured by this adapter.

The adapter verifies every source member in plan manifest
`a01a188427629cff3599b773d08123b5a412f18cb31de0c8f1cea469b0ee5c71`,
checks the original documentary driver SHA-256
`09c5cf58f1b96143d167c4e806974c91e6c9bcab5c450be467999dc298671ece`,
and replaces exactly one stdin expression in memory with
`io.TextIOWrapper(io.BytesIO(...), encoding='utf-8')`. Payload JSON and the remote
program remain unchanged. The original helper directory supplies the full
qualified dependency chain; the original driver path remains `__file__`.
No source file is replaced or installed by this adapter.

## Operation after successful real Linux CI

Use `python3 stage_c6_transport_v11.py --helper-dir ABSOLUTE_FROZEN_PLAN_DIR`
followed by exactly the same documentary-delivery arguments accepted by
`stage-c6-evidence-v11.py`: `--bindings`, `--c6-readback`, `--c6-result`,
`--case-head`, `--case-tree`, `--expected-head`, `--remote-attempt-file`,
`--ssh-helper`, and `--out`. Bind these to the actual retained C6 PASS and
reconciled current boundary. A new invocation record should retain this adapter's
source manifest and the prior failed documentary invocation.

This driver performs documentary copy/readback only. It does not rerun C6,
admit a native event, grant permission, alter SQL, or change the source worktree.
The existing remote C6 checks, guarded paths/modes/hashes and local collision
checks remain byte-exact. If the copy reports uncertainty, reconcile the actual
files before another attempt.

Seven focused synthetic tests cover the exact one-expression change, rejection
of modified sources/dependencies/symlinks, the original `.buffer` failure, and
the corrected bootstrap with Unicode/newline payloads. Tests execute only in
GitHub Actions Linux. A CI PASS qualifies this adapter's framing; it is not
native C6 evidence and cannot supply a missing C6 PASS.
