# Restored links in archived protocol captures

The Atlas quality run on 2026-11-29 found 25 broken relative Markdown links in the L1A and L2B protocol captures. The original capture flattened selected reference files beside `SKILL.md`, while that file still linked to its `references/` directory. The selected files also linked to protocol documents that had not been copied.

The missing linked files are restored from `gustavomhss/hugr-orchestra` at the original protocol revision, `ee2521a5b966bd505cc95bd1c733e09e12f33531`. Each restored file contains the exact source bytes. The linked JSON criteria and partition are included as well. Existing captured files are unchanged, including the extra final newline already recorded for L2B's `transport-contract.md`.

[protocol-link-restoration.json](protocol-link-restoration.json) records the source path, Git blob, SHA-256 and byte count for each added file, plus the hashes of the six preserved captures. The copies retain each original relative path, so archived links resolve without rewriting their source bytes or adding exceptions to the integrity guard.

This repair restores navigation. It does not change the historical producer inputs, manifests, semantic evidence, judgments, acceptance or publication claims. The source acquisition and byte comparisons do not constitute a new semantic review or an Atlas test result; hosted quality must qualify the repaired tree.
