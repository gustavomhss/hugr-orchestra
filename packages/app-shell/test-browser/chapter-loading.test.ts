import { afterEach, expect, test } from "bun:test"
import { createComponent, Suspense } from "solid-js"
import { render } from "solid-js/web"
import { solidDom } from "./solid-dom"

const { chapterPage, ChapterLoading }: typeof import("@/orchestra/chapter-route") = await import(
  solidDom("@/orchestra/chapter-route", import.meta.dir)
)
const { LanguageProvider }: typeof import("@/context/language") = await import(
  solidDom("@/context/language", import.meta.dir)
)
const { PlatformProvider }: typeof import("@/context/platform") = await import(
  solidDom("@/context/platform", import.meta.dir)
)
const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()))

function mount(load: Parameters<typeof chapterPage>[0]) {
  const host = document.createElement("div")
  document.body.append(host)
  const Page = chapterPage(load)
  const dispose = render(
    () =>
      createComponent(PlatformProvider, {
        value: { platform: "web", openExternal() {}, restart: async () => {}, notify: async () => {} },
        get children() {
          return createComponent(LanguageProvider, {
            locale: "en",
            get children() {
              return createComponent(Suspense, {
                get fallback() {
                  return createComponent(ChapterLoading, { chapter: "fixture" })
                },
                get children() {
                  return createComponent(Page, {
                    directory: "/project",
                    server: { type: "http", http: { url: "http://localhost" } },
                  })
                },
              })
            },
          })
        },
      }),
    host,
  )
  cleanup.push(() => {
    dispose()
    host.remove()
  })
  return host
}

test("a fast lazy page resolves without flashing a loading message", async () => {
  const host = mount(async () => ({ default: () => "Page ready" }))
  expect(host.textContent).not.toContain("Loading this page")
  await until(() => host.textContent === "Page ready")
  expect(host.querySelector('[data-slot="orchestra-chapter-loading"]')).toBeNull()
})

test("a held lazy page announces the wait and removes the status when it resolves", async () => {
  const pending = Promise.withResolvers<{ default: () => string }>()
  const host = mount(() => pending.promise)
  expect(host.textContent).not.toContain("Loading this page")
  await until(() => host.querySelector('[role="status"]')?.textContent === "Loading this page…")
  pending.resolve({ default: () => "Page ready" })
  await until(() => host.textContent === "Page ready")
})

test("a failed lazy page stays inside its boundary and can retry in the same owner", async () => {
  const calls: string[] = []
  const host = mount(async () => {
    calls.push("load")
    if (calls.length === 1) throw new Error("chunk unavailable")
    return { default: (props) => `Recovered ${props.directory}` }
  })
  await until(() => !!host.querySelector('[data-slot="orchestra-chapter-error"]'))
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("Could not open this page")
  host.querySelector<HTMLButtonElement>("button")!.click()
  await until(() => host.textContent === "Recovered /project")
  expect(calls).toEqual(["load", "load"])
})

async function until(check: () => boolean) {
  const end = Date.now() + 2000
  while (!check() && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 10))
  expect(check()).toBe(true)
}
