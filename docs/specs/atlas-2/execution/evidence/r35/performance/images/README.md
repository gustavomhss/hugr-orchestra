# R35 bitmap inventory — visual review pending

Run **47133493251**, product source `b96c055f5f416b246773cc05c07f6239d888f9e0`, execution snapshot `0bcf20c15fb5211da09fd0643662943881ab6c22`.

**Integrity PASS:** 306 canonical PNGs bind to 306 sample receipts; 34 samples occur in each of the 9 operation/repeat cells. Every PNG matches its receipt SHA256 and byte length, passes structure/decode checks, and matches the 1440 × 900 profile. All are opaque RGB. Original PNG and receipt hashes were verified unchanged after the read-only analysis; their original review/qualification fields remain untouched.

The 100,374,465 bytes of original PNGs form **11 complete-byte classes and 11 decoded RGB classes**. Class membership was verified by complete byte-array equality and complete decoded RGB-array equality, beyond the hashes used to partition the files.

`representative-plan.json` provides 13 absolute full-resolution paths: 11 class representatives and 2 additional members of an already represented class, added solely to cover first-map operation/repeat cells. The planned files cover all 9 cells and all expected-state variants. This is a proposed queue; it records **zero directly viewed files**. The root reviewer will record actual inspections separately. The other 293 images must not be described as independently viewed when this queue has been completed.

`image-inventory.json` contains every receipt, image and grouping. `provenance.json` binds the run/source/snapshot, original archive identity supplied by the coordinator and executed script hash. The prior R33 review and the separate two-image focal E2E review are references only and do not confer visual acceptance on these images.

Integrity and pixel identity do not establish visual correctness, timing, transient frame ordering, off-screen content, accessibility or human findability. The bitmap-review result remains **PENDING**.
