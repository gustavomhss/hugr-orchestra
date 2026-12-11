# Factual canonical guard supplement for S1-121-E-ADMIT

This is later factual repository-hygiene evidence. It does not replace the frozen request, alter its candidate or add a requested verdict. Assess the four ADMIT criteria independently; missing support may still require evidence, HOLD or FIX_FIRST.

The original request remains at commit `985bce374003f93ce075f33bab5041df65602ead`, packet SHA-256 `e47e04b560b39af769165021c2af96b8fcbfc59e6f7de9f9784a0f64cdbef168`, Git blob `5dc25b6f1175611dd20b5c62263bf2715bf33176`. Its first guard run 48896058994 / job 150374747016 failed with three agent-scratch gates for raw .log files, three warnings and zero execution errors. That failure remains preserved.

The correction commit `d7100f44a098a9bf550cc157118376df1b65e8f2` removes only those three raw CI outputs and adds structured receipts, immutable original log locations, disclosure scan and documentation. It neither renames/re-encodes logs nor changes the guard rules. Removed log bytes remain accessible at the immutable 985bce archive. The nine bodies, evaluation candidate, source snapshots, request packet and past opinions remain unchanged. Root fetched the packet at d7100f and confirmed the same Git blob.

The actual second run 48896795149 / job 150377292697 succeeded on d7100f: full checkout, clean tree, Ubuntu 24.04, Bun 1.3.14, command `bun run check:guards --base origin/dev`; observed origin/dev `bc9ba965b0dd17a1da8505596c88dafafc54ec27`, merge base `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Result: 78 rules, 523 changed paths, 0 gates, 3 warnings, 0 errors. The warnings remain visible: two original large provenance JSON files and a double cast in a byte-exact preexisting runtime source snapshot. No suppression or policy relaxation was used.

Source run: https://github.com/gustavomhss/hugr-orchestra/actions/runs/48896795149
Failure run: https://github.com/gustavomhss/hugr-orchestra/actions/runs/48896058994

The runtime candidate remains `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04`. This repository guard does not confer any semantic or ADMIT vote, runtime admission, consumer result, production activation, or waiver of the 51 final obligations. At this supplement's assembly, literal delivery is in progress and no new admission decision is claimed.
