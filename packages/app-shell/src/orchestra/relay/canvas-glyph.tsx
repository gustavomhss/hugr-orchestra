import type { Glyph } from "./catalog"

// Solid silhouettes for the canvas. The immutable paths keep the same node meanings as the catalog's small
// control marks; cutouts remain transparent so every glyph takes the tile's material without another surface.
const GLYPHS = {
  start: '<path d="M3.4 2.6a.9.9 0 0 1 1-.2l17 7.3a.9.9 0 0 1-.1 1.7l-7.5 2.5-2.5 7.5a.9.9 0 0 1-1.7.1l-7.3-17a.9.9 0 0 1 .2-1z"/>',
  execute:
    '<path d="M5 3.5h14A3 3 0 0 1 22 6.5v11a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3zm1.6 4.4L5.2 9.4 8 12l-2.8 2.6 1.4 1.5L11 12zm5.9 6.1v2H18v-2z"/>',
  gate: '<path d="M12 1.8 3.5 5.3v6.2c0 5 3.4 9 8.5 10.7 5.1-1.7 8.5-5.7 8.5-10.7V5.3zM7.7 10.9l-1.5 1.6 4.2 4.2 7.4-7.4-1.6-1.6-5.8 5.9z"/>',
  review:
    '<path d="M6 2H3a1 1 0 0 0-1 1v3h2V4h2zm12 0h3a1 1 0 0 1 1 1v3h-2V4h-2zM4 18H2v3a1 1 0 0 0 1 1h3v-2H4zm16 0h2v3a1 1 0 0 1-1 1h-3v-2h2zM2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6S2 12 2 12zm10-4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/><circle cx="12" cy="12" r="2"/>',
  inject:
    '<path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm8 1.8V8h4.2zM8 11v2h8v-2zm0 4v2h8v-2z"/>',
  human:
    '<circle cx="9" cy="7.5" r="4"/><path d="M1.5 21v-2.5a7.5 7.5 0 0 1 11.8-6.1l-1.5 1.5 3.2 3.2V21zm13.8-6.1-1.5 1.6 3.5 3.5 5.6-5.6-1.6-1.6-4 4z"/>',
  edit: '<path d="m14.3 3.2 6.5 6.5-11.5 11.5-6.8 1.1 1.1-6.8zm1.5-1.5a2.2 2.2 0 0 1 3.1 0l3.4 3.4a2.2 2.2 0 0 1 0 3.1z"/>',
  read: '<path d="M1 12s4.2-7 11-7 11 7 11 7-4.2 7-11 7S1 12 1 12zm11-4.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z"/><circle cx="12" cy="12" r="2.3"/>',
  write:
    '<path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm8 1.8V8h4.2zM11 10v3H8v2h3v3h2v-3h3v-2h-3v-3z"/>',
  command: '<path d="m4.1 4.2-2 2.2L7.8 12l-5.7 5.6 2 2.2L12 12zM13 17h9v3h-9z"/>',
  stop: '<rect x="4" y="4" width="16" height="16" rx="3"/>',
  prompt:
    '<path d="M4 3h16a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-9l-5.2 3.5a.6.6 0 0 1-.9-.5v-3H4a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zm2 5v2h12V8zm0 4v2h8v-2z"/>',
  condition:
    '<path d="M2 10.5h6.3l4.2-5H18V3l4 4-4 4V8.5h-4.1L11 12l2.9 3.5H18V13l4 4-4 4v-2.5h-5.5l-4.2-5H2z"/>',
  block: '<path d="M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9zM7 10.5v3h10v-3z"/>',
  ask: '<path d="M4 2.5h16a3 3 0 0 1 3 3V16a3 3 0 0 1-3 3h-8.8l-5.3 3.5a.6.6 0 0 1-.9-.5v-3H4a3 3 0 0 1-3-3V5.5a3 3 0 0 1 3-3zm7.9 2.8c-2.5 0-4.1 1.5-4.2 3.6h2.2c.1-1 .8-1.6 1.9-1.6 1 0 1.7.5 1.7 1.3 0 .7-.4 1.1-1.3 1.7-1.3.8-1.6 1.6-1.6 3h2.1c0-.9.3-1.3 1.3-2 1.2-.8 1.8-1.6 1.8-2.9 0-1.9-1.6-3.1-3.9-3.1zm.8 10.3a1.2 1.2 0 1 0-2.4 0 1.2 1.2 0 0 0 2.4 0z"/>',
  allow: '<path d="m13.8 2.8-2.1 2.1 5.6 5.6H2v3h15.3l-5.6 5.6 2.1 2.1L23 12z"/>',
  remind:
    '<path d="M12 1a1.5 1.5 0 0 1 1.5 1.5v.7A7 7 0 0 1 19 10v5.8l2 2.7V20H3v-1.5l2-2.7V10a7 7 0 0 1 5.5-6.8v-.7A1.5 1.5 0 0 1 12 1zm-3 20h6a3 3 0 0 1-6 0z"/>',
  verify:
    '<path d="M12 1.8 3.5 5.3v6.2c0 5 3.4 9 8.5 10.7 5.1-1.7 8.5-5.7 8.5-10.7V5.3zM7.7 10.9l-1.5 1.6 4.2 4.2 7.4-7.4-1.6-1.6-5.8 5.9z"/>',
  repair:
    '<path d="M15.7 2a6 6 0 0 0-5.4 8.6l-7.7 7.7a2.5 2.5 0 0 0 3.5 3.5l7.7-7.7A6 6 0 0 0 22 7.3l-3.7 3.7-3.2-.9-.9-3.2L18 3.1A6 6 0 0 0 15.7 2zM4.5 18.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/>',
  record:
    '<path d="M5 2h14a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm2 5v2h10V7zm0 4v2h10v-2zm0 4v2h7v-2z"/>',
  phase: '<path d="M3 3h7l2 2h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1 7v8h16v-8z"/>',
} satisfies Record<Glyph, string>

export function CanvasGlyph(props: { name: Glyph }) {
  return (
    <svg
      class="wf-node-glyph"
      data-glyph={props.name}
      viewBox="0 0 24 24"
      fill-rule="evenodd"
      clip-rule="evenodd"
      aria-hidden="true"
      focusable="false"
      innerHTML={GLYPHS[props.name]}
    />
  )
}
