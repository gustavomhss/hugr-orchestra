import { expect, type Page } from "@playwright/test"
import { auditAccessibility } from "./a11y"

export async function expectLabelInNameControls(page: Page) {
  const metadata = `<span data-slot="activity-meta"><span data-slot="activity-scope">Session</span><span aria-hidden="true" data-slot="activity-meta-separator"> · </span><span data-slot="activity-state">Running</span></span>`
  await page.setContent(`
    <section id="label-controls">
      <button data-slot="decorated" aria-label="Agent Background 63 Session · Running">Agent Background 63 ${metadata}</button>
      <button data-slot="undecorated" aria-label="Agent Background 63 Session Running">Agent Background 63 ${metadata}</button>
      <button data-slot="missing-word" aria-label="Agent Background 63 · Running">Agent Background 63 ${metadata}</button>
      <button data-slot="changed-number" aria-label="Agent Background 62 Session · Running">Agent Background 63 ${metadata}</button>
      <button data-slot="reordered-words" aria-label="Running Agent Background 63 · Session">Agent Background 63 ${metadata}</button>
      <button data-slot="interspersed-word" aria-label="Agent Background 63 Session extra Running">Agent Background 63 ${metadata}</button>
      <button data-slot="formula" aria-label="11 3=33">11×3=33</button>
      <button data-slot="comparison" aria-label="A B">A&gt;B</button>
      <button data-slot="decimal" aria-label="Price 15">Price 1.5</button>
      <button data-slot="formula-with-metadata" aria-label="Work 11 3=33 Session · Running">Work 11 · 3=33 ${metadata}</button>
    </section>
  `)
  const failures = await auditAccessibility(page, ["#label-controls"])
  expect(failures.map((failure) => failure.match(/^<button ([^>]+)>/)?.[1])).toEqual([
    "missing-word",
    "changed-number",
    "reordered-words",
    "interspersed-word",
    "formula",
    "comparison",
    "decimal",
    "formula-with-metadata",
  ])
}
