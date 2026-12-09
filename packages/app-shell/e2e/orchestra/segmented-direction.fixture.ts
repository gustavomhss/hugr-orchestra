import { createComponent } from "solid-js"
import { render } from "solid-js/web"
import { SegmentedControlItemV2, SegmentedControlV2 } from "@orchestra/ui/v2/segmented-control-v2"

render(
  () =>
    createComponent(SegmentedControlV2, {
      "aria-label": "Reading mode",
      defaultValue: "list",
      get children() {
        return [
          createComponent(SegmentedControlItemV2, { value: "list", children: "List" }),
          createComponent(SegmentedControlItemV2, { value: "grid", disabled: true, children: "Grid" }),
          createComponent(SegmentedControlItemV2, { value: "board", children: "Board" }),
        ]
      },
    }),
  document.getElementById("root")!,
)
