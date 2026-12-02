import { expect, test } from "bun:test"
import { markUnavailableMaestroReferences } from "@/pages/session/maestro-references"

test("retained references without a document base are text, while web links remain usable", () => {
  const root = document.createElement("div")
  root.innerHTML = [
    '<a href="src/main.ts"><code>Source file</code></a>',
    '<a href="#details">Details</a>',
    '<a href="file:///repo/README.md">Local file</a>',
    '<a href="mailto:review@example.com">Email</a>',
    '<a href="//example.com/path">Relative origin</a>',
    '<a>Stripped destination</a>',
    '<a href="https://example.com/result">Web result</a>',
    '<a href="http://example.com/result">HTTP result</a>',
  ].join("")
  expect(markUnavailableMaestroReferences(root)).toBe(true)
  expect(Array.from(root.querySelectorAll("a")).map((anchor) => anchor.getAttribute("href"))).toEqual([
    "https://example.com/result",
    "http://example.com/result",
  ])
  expect(root.querySelectorAll("[data-maestro-reference]")).toHaveLength(6)
  expect(root.querySelector('[data-maestro-reference="src/main.ts"]')?.innerHTML).toBe("<code>Source file</code>")
  expect(root.querySelector('[data-maestro-reference="#details"]')?.getAttribute("title")).toBe("#details")
  expect(root.querySelector("[tabindex]")).toBeNull()
  // Re-reading unchanged Markdown keeps the plain references and the warning.
  expect(markUnavailableMaestroReferences(root)).toBe(true)
})

test("the reference note can clear when a different retained result contains only web links", () => {
  const root = document.createElement("div")
  root.innerHTML = '<a href="#old">Old record</a>'
  expect(markUnavailableMaestroReferences(root)).toBe(true)
  root.innerHTML = '<a href="https://example.com/current">Current record</a>'
  expect(markUnavailableMaestroReferences(root)).toBe(false)
  expect(root.querySelector("a")?.textContent).toBe("Current record")
})
