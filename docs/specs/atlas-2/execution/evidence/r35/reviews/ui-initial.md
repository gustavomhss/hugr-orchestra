# Atlas first-map UI review

Source: `3cacd3d8c31f15797de957a522f9f14e84f7e30d`, based on R34 `1dd9750e2698020ba2c7b4c49f14a02303f8d4a0`.

The root reviewed the three-file change before starting Linux qualification. The initial-read shortcut compares absence directly and preserves full serialized content comparison whenever both readings exist. The first later comparison may serialize both readings because the previous text is now lazy. No HEAD/manifest-only equality was introduced; the production-page regression still changes label and relations while those identifiers remain constant.

The glyph change caches only the finite static Atlas icon vocabulary, separately for each Document. Detached SVG templates are never inserted; every instance receives cloned children. The name remains read by a reactive child expression and the class remains a reactive SVG attribute. The server branch uses the former markup path without consulting document. The extended existing production-page regression checks complete SVG markup, namespaces, separate repeated instances, and warning-to-info replacement across refresh.

The source profile proves repeated SVG parsing, but its CPU samples are not elapsed milliseconds. The exact generated Icon assignment has 240 ParseHTML events per diagnostic repeat, totaling approximately 31 ms; no large latency gain is asserted from those sample counts. The three instrumented navigations are not the representative benchmark population.

No concrete correctness defect was found in this static review. Runtime, rendering and type qualification remain tied to the Linux run receipts, and latency remains unqualified until measured. No product, test, build, typecheck or generator was run locally.
