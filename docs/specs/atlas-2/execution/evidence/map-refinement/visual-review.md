# Atlas Map: final focal visual review

Reviewed original, unedited PNGs from the verified GitHub Actions artifacts. This is an independent review of the concrete Map regressions below, not owner visual acceptance, a production Desktop check, or performance qualification.

## Sources and scope

| Evidence group | Product source | Run | Qualification |
| --- | --- | --- | --- |
| V6 Map | `48d6e325d01eee0708061049aa24c161a3fdc1b0` | [47493447733](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47493447733) | All 10 Map scenarios passed. Reviewed dense scope return, desktop relation, and mobile inspection/return. |
| V5 complementary UI | `95691fc0c89f370867216d4e6385aa28cb69f7e5` | [47492823103](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47492823103) | All 12 complementary scenarios passed. The complete V5 run was 21/22: its remaining dense Map return failure is superseded by V6 evidence, not relabeled as a V5 pass. |

V5 images retain their V5 attribution. They are not represented as screenshots of the V6 source. Numeric readings below come from the matching JSON attachments in each run's `test-ci-evidence/playwright-runtime.json`.

## Observations

| Previous issue | Original PNGs inspected | Observed result |
| --- | --- | --- |
| Dense scope loses its reading location after drill and return | V6 `atlas-v2-map-refinement-dense-before-drill-1440-light.png` and `atlas-v2-map-refinement-dense-after-return-1440-light.png` | `zz-map-reading-67` is fully visible before and after return. Its top changes from 563.875px to 563.90625px: a 0.03125px difference despite the map widening after the inspector closes and the grid changing columns. The detail selector remains on Details. |
| Selected relation leaves anonymous card tails at 1024px | V5 `atlas-v2-synthetic-map-relation-1024-light.png` and `atlas-v2-synthetic-map-relation-1024-dark.png` | Both endpoint names, `atlas-route.ts` and `atlas.tsx`, and the external `server` card are fully readable. The earlier unnamed `v2` tail is absent in both themes. The relation inspector and Close control remain visible. |
| Short desktop inspector collapses its body or hides its target action | V5 `atlas-v2-inspector-before-pin.png`, `atlas-v2-inspector-selected.png`, and `atlas-v2-inspector-responsive-1024.png` | The title, file kind, Full path disclosure, Use as context target action, tabs, and bottom actions are visible together. The body has 69px before pinning and 187px after selection and at 1024px. Before pinning it shows the section heading and beginning of the paragraph; the body scroll provides the rest. No zero-height body or hidden target action was observed. |
| External consumer is clipped after native object selection | V5 `atlas-v2-explorer-1440-light.png` | The complete `agents.tsx` card and selected `atlas-route.ts` card are visible beside the inspector. The consumer's previous top-edge clipping is absent. |
| Desktop relation composition | V6 `atlas-v2-map-refinement-relation-selected-1440-light.png` | The two selected endpoints, third internal object, external consumer, and relation inspector have readable names. The highlighted connection is visually separable from the surrounding cards. |
| Mobile inspection and return lose the useful viewport | V6 `atlas-v2-map-refinement-mobile-keyboard-inspect-390-light.png` and `atlas-v2-map-refinement-mobile-keyboard-return-390-light.png` | The inspector heading, Close control, context-target action, and reading body are visible on inspection. Return shows a complete focused `atlas-route.ts` card in the map. |

## Limits and conclusion

No new blocking defect was observed in these final focal captures. The earlier dense-return, 1024px relation-tail, short-inspector, native-consumer, and mobile-focus failures are addressed in their specifically attributed evidence groups.

The phone Map is wider than its viewport and supports horizontal panning; part of an external side card can appear at the edge while the selected internal object remains readable. Dense maps also continue beyond the vertical viewport. These captures do not establish that every card fits on screen simultaneously or that arbitrary manually scrolled positions contain no partial cards. The compact inspector before pinning retains a small reading area and requires scrolling for the rest of the body. Visual preference and final owner acceptance remain with the user.
