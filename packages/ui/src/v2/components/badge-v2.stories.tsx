// @ts-nocheck
import { Tag } from "./badge-v2"
import { Tag as LegacyTag } from "../../components/tag"
import "../../components/tag.css"

const docs = `### Overview
Small label tag for metadata and status chips.

Use alongside headings or lists for quick metadata.

### API
- Accepts standard span props.
- Optional: \`variant\` is \`neutral\` (default) or \`accent\`.
- Optional: \`data-high-contrast\` attribute for stronger border contrast.

### Variants and states
- Neutral and accent variants.
- Optional high-contrast border style.

### Behavior
- Inline element with minimum 16px height and tabular numeric text.

### Accessibility
- Ensure text conveys meaning; avoid color-only distinction.

### Theming/tokens
- Uses \`data-component="tag"\`.

`

export default {
  title: "UI V2/Badge",
  id: "components-badge-v2",
  component: Tag,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component: docs,
      },
    },
  },
  args: {
    children: "Label",
  },
}

export const Basic = {}

export const HighContrast = {
  render: () => (
    <div style={{ display: "flex", gap: "8px", "align-items": "center" }}>
      <Tag>Label</Tag>
      <Tag data-high-contrast>Label</Tag>
    </div>
  ),
}

export const Accent = {
  render: () => <Tag variant="accent">New</Tag>,
}

// Both generations deliberately keep the same data-component name.
export const MixedGenerations = {
  render: () => (
    <div style={{ display: "flex", "flex-wrap": "wrap", gap: "8px", "align-items": "center" }}>
      <LegacyTag size="normal">Legacy</LegacyTag>
      <LegacyTag size="large">Legacy large</LegacyTag>
      <Tag>Neutral</Tag>
      <Tag variant="accent">Accent</Tag>
    </div>
  ),
}

export const NarrowWidth = {
  render: () => (
    <div style={{ width: "104px", display: "grid", gap: "8px" }}>
      <Tag>Workflow approval pending</Tag>
      <Tag variant="accent">Ready for validation</Tag>
    </div>
  ),
}
