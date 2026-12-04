# Windows x64 orphan injection clock control

The original Windows x64 QA at `2594e892d29aaae6db3f91cbd59d8e5da92dc871` passed full QA. Its negative
control logged five TypeScript orphan injections and counted two. QA-B, QA-C and QA-D each logged a real
injected PID and reported zero orphans. The diagnostic reused the original `omni-fixture.exe` from that
run. Its SHA-256 was `06b63f180af0cb9ee1410f3fbbfcec26b344e7e0ad45b01aefd9d4c15a0cb70b`.
[Original QA ZIP 15804156467](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47252753701/artifacts/15804156467)

The hosted control ran under workflow SHA `ae2c37e0e35699cc66016ea5b50ddc6e08f27711`. It made 16 direct
Node x64 `omni-fixture.exe hang` spawns with the same JavaScript time window used by the original check.
For each sample the job asserted that the CIM PID matched the returned spawn PID, the CIM parent PID was the
Node runner PID, the image name was `omni-fixture.exe` and the native creation time was positive. It terminated
each fixture and awaited exit. The retained receipt has 16 distinct PIDs and the timing fields for every sample.
[Diagnostic job 144800942775](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47261246968/job/144800942775)

Every sampled creation time was above the original inclusive upper bound. The excess was 103,240–130,640
100 ns FILETIME ticks, equivalent to 10.324–13.064 ms, with a median of 124,230 ticks (12.423 ms).
The old window rejected all 16 cases despite the confirmed direct-parent identities. The official 812-byte ZIP
has SHA-256 `2e6ad57a0ac661a5ec4ec2637d568b8a7ba0b5c3f70eb2cbe9bd89d5bad79286`. Its sole member,
`receipt.json`, has SHA-256 `bf3da7914825cf713cedb636238914f8b8ec3c3ce0224116d09949af598f3d6c`.
[Diagnostic ZIP 15806696469](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47261246968/artifacts/15806696469)

The QA correction at `57f94b8bc660c4e496a50e3e8f3b3b283719a98e` registers the injected Windows
TypeScript root at the time the Rust host receives the marker. The registration applies only to the next
check for a unique root with the original PID and lower bound, in the Omni arm with orphan injection enabled.
An unmatched or ambiguous check consumes the registration. The exact original QA job for this correction
was in progress when this note was recorded. The 16-sample control is diagnostic evidence.
[Exact QA run 47262049639](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262049639) · [x64 job 144803741817](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262049639/job/144803741817)

The original full and negative workloads passed on the correction. [Final QA and custody](windows-x64-qa.md)
