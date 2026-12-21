# Evidence — Atlas navigation study, 2026-12-05

Product source: `4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`.

Start with [the study](../../UX-NAVIGATION-STUDY.md) and [implementation plan](../../UX-NAVIGATION-PLAN.md). This directory preserves the fresh collection receipts, observations, findings, journey and five expert-agent reviews. Product files were not changed by this documentation round.

## Reading the evidence

- `manifest.json` distinguishes study completion, proposed implementation, CI results and open visual acceptance.
- `gallery.json` maps E01–E24 to original PNGs, hashes, dimensions, capture runs and provenance. The separately delivered offline HTML embeds these original image bytes, with full study and plan.
- `observations-1024.json` and `observations-390.json` are the unmodified observation manifests from the fresh supplemental artifact. Their filesystem paths identify entries inside that CI artifact, not files promised at these repository-relative locations.
- `observation.spec.ts.txt` preserves the exact supplemental observation source for reproduction. It is not a product test added to the active suite and its successful completion does not certify UX.
- `source-index.json` consolidates exact source URLs and Git blob hashes; duplicate files across reviewers were required to agree.
- `profiles/` preserves the individual reports and evidence records. Original scratch/artifact locators remain as provenance. Resolve screenshots through the gallery and CI run receipts; sources have canonical GitHub URLs. The consensus decisions and revisions are in the study and plan, including contextual return to Map/List/results on narrow screens.

No human session, task time, accessibility conformance, Desktop acceptance or new performance certificate is claimed. The five-agent method follows the user's standing preference and does not create a human-recruitment gate.

The report can be regenerated with `build_report.py` after placing the study/plan and extracted fresh/observed artifact trees at the locations it expects. The generator performs artifact assembly, not product runtime or tests.
