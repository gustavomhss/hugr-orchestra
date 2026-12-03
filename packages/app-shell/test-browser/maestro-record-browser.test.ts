import { beforeAll, expect, test } from "bun:test"
import { createComponent, createRenderEffect, type Accessor } from "solid-js"
import { createStore } from "solid-js/store"
import { render } from "solid-js/web"
import { solidDom } from "./solid-dom"

type Row = { key: string; title: string }
let Browser: typeof import("@/pages/session/maestro-record-browser").MaestroRecordBrowser
beforeAll(async () => {
  Browser = (await import(solidDom("@/pages/session/maestro-record-browser", import.meta.dir))).MaestroRecordBrowser
})

function fixture(initial: Row[]) {
  const host = document.body.appendChild(document.createElement("div"))
  const [state, setState] = createStore({ records: initial })
  const dispose = render(
    () =>
      createComponent(Browser<Row>, {
        get records() {
          return state.records
        },
        label: "Work in this conversation",
        backLabel: "Back to list",
        title: (record) => record.title,
        meta: () => "Running",
        children: (record: Accessor<Row>) => {
          const article = document.createElement("article")
          const heading = article.appendChild(document.createElement("h2"))
          const details = article.appendChild(document.createElement("details"))
          details.appendChild(document.createElement("summary")).textContent = "Record details"
          details.appendChild(document.createElement("p")).textContent = "Retained output"
          createRenderEffect(() => {
            heading.textContent = record().title
          })
          return article
        },
      }),
    host,
  )
  return {
    host,
    rows: (rows: Row[]) => setState("records", rows),
    button: (title: string) => {
      const button = Array.from(host.querySelectorAll<HTMLButtonElement>("nav button")).find((node) =>
        node.textContent?.startsWith(title),
      )
      if (!button) throw new Error(`Missing row: ${title}`)
      return button
    },
    dispose: () => {
      dispose()
      host.remove()
    },
  }
}

// Canonical task keys contain NUL separators; retaining selection must not depend on a DOM-serialized key.
const review = { key: "server\0session\0agent\0review", title: "Review the change" }
const plan = { key: "server\0session\0agent\0plan", title: "Prepare the plan" }
const latest = { key: "server\0session\0agent\0new", title: "New task" }

test("new and reordered work keeps the initial reader, row focus and open provenance", async () => {
  const view = fixture([review, plan])
  try {
    const reader = view.host.querySelector("article")
    const details = view.host.querySelector("details")!
    const button = view.button(review.title)
    expect(button.getAttribute("aria-pressed")).toBe("true")
    details.open = true
    button.focus()
    view.rows([latest, plan, { ...review, title: "Review completed" }])
    await Promise.resolve()
    expect(view.host.querySelector("article")).toBe(reader)
    expect(view.host.querySelector("h2")?.textContent).toBe("Review completed")
    expect(details.open).toBe(true)
    expect(document.activeElement).toBe(button)
    expect(button.getAttribute("aria-pressed")).toBe("true")
    expect(view.host.querySelectorAll('nav [aria-pressed="true"]')).toHaveLength(1)
  } finally {
    view.dispose()
  }
})

test("reordering work never takes focus from another control", async () => {
  const view = fixture([review, plan])
  const input = document.body.appendChild(document.createElement("input"))
  try {
    view.button(review.title).focus()
    view.rows([plan, review])
    input.focus()
    await Promise.resolve()
    expect(document.activeElement).toBe(input)
    view.rows([latest, review, plan])
    await Promise.resolve()
    expect(document.activeElement).toBe(input)
  } finally {
    view.dispose()
    input.remove()
  }
})

test("explicit selection owns the reader until its record is removed", () => {
  const view = fixture([review, plan])
  try {
    view.button(plan.title).click()
    const reader = view.host.querySelector("article")
    expect(view.button(plan.title).getAttribute("aria-pressed")).toBe("true")
    view.rows([latest, review, plan])
    expect(view.host.querySelector("article")).toBe(reader)
    expect(view.host.querySelector("h2")?.textContent).toBe(plan.title)
    view.rows([latest, review])
    expect(view.host.querySelector("article")).not.toBe(reader)
    expect(view.host.querySelector("h2")?.textContent).toBe(latest.title)
    expect(view.button(latest.title).getAttribute("aria-pressed")).toBe("true")
    view.button(review.title).click()
    expect(view.host.querySelector("h2")?.textContent).toBe(review.title)
    expect(view.button(review.title).getAttribute("aria-pressed")).toBe("true")
  } finally {
    view.dispose()
  }
})

test("Back retains the selected reader and disclosures and restores focus to its row", async () => {
  const view = fixture([review, plan])
  try {
    view.button(plan.title).click()
    const reader = view.host.querySelector("article")!
    const scroll = reader.parentElement!
    const details = reader.querySelector("details")!
    details.open = true
    scroll.scrollTop = 120
    const back = Array.from(view.host.querySelectorAll<HTMLButtonElement>("button")).find(
      (button) => button.textContent?.trim() === "Back to list",
    )!
    back.click()
    await Promise.resolve()
    expect(document.activeElement).toBe(view.button(plan.title))
    expect(view.button(plan.title).getAttribute("aria-pressed")).toBe("true")
    expect(view.host.querySelector("article")).toBe(reader)
    expect(details.open).toBe(true)
    view.button(plan.title).click()
    expect(view.host.querySelector("article")).toBe(reader)
    expect(scroll.scrollTop).toBe(120)
    expect(details.open).toBe(true)
  } finally {
    view.dispose()
  }
})
