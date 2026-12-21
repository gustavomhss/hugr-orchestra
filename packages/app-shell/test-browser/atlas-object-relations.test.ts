import { afterEach, expect, test } from "bun:test"
import type { ExplorerNativeRelation } from "@/orchestra/chapters/atlas/v2/exploration"
import type { AtlasExplorerNode } from "@/orchestra/chapters/atlas/v2/types"
import { solidDom } from "./solid-dom"

const { createComponent, createStore, render } = await import("./lean-dom.test-helper")
const { ExplorerObjectRelations, ExplorerRelations }: typeof import(
  "@/orchestra/chapters/atlas/v2/exploration-relations"
) = await import(solidDom("@/orchestra/chapters/atlas/v2/exploration-relations", import.meta.dir))
const { LanguageProvider }: typeof import("@/context/language") = await import(
  solidDom("@/context/language", import.meta.dir)
)
const { PlatformProvider }: typeof import("@/context/platform") = await import(
  solidDom("@/context/platform", import.meta.dir)
)

const mounted: (() => void)[] = []
afterEach(() => mounted.splice(0).forEach((dispose) => dispose()))

const edge = (from: string, to: string, source: ExplorerNativeRelation["source"] = "code-index") => ({
  from,
  to,
  relation: "depends-on" as const,
  source,
})
const node = (id: string, title = id): AtlasExplorerNode => ({ id, path: id, title, kind: "file" })

function only<T extends HTMLElement>(root: HTMLElement, selector: string) {
  const elements = root.querySelectorAll<T>(selector)
  expect(elements).toHaveLength(1)
  return elements[0]!
}

function mount(id: string, edges?: readonly ExplorerNativeRelation[], nodes: AtlasExplorerNode[] = []) {
  const [state, setState] = createStore({
    id,
    reading: { edges },
    nodes: new Map(nodes.map((entry) => [entry.id, entry])),
    relation: undefined as string | undefined,
  })
  const host = document.createElement("div")
  document.body.append(host)
  const dispose = render(
    () =>
      createComponent(PlatformProvider, {
        value: { platform: "web", openExternal() {}, async restart() {}, async notify() {} },
        get children() {
          return createComponent(LanguageProvider, {
            locale: "en",
            get children() {
              return [
                createComponent(ExplorerObjectRelations, {
                  coverage: { classification: "partial", details: [] },
                  get node() {
                    return node(state.id)
                  },
                  get nativeEdges() {
                    return state.reading.edges
                  },
                  get nodes() {
                    return state.nodes
                  },
                  onSelectRelation: (id) => setState("relation", id),
                }),
                createComponent(ExplorerRelations, {
                  relations: [],
                  get selectedId() {
                    return state.relation
                  },
                  get nativeEdges() {
                    return state.reading.edges
                  },
                  get nodes() {
                    return state.nodes
                  },
                  read: {
                    manifestId: "test-reading",
                    revision: "test-revision",
                    consistency: "mixed",
                    coverage: { classification: "partial", details: [] },
                    sources: [],
                  },
                  onSelectRelation: (id) => setState("relation", id),
                  onSelectObject() {},
                  onOpenSource() {},
                  onClose() {},
                  registerHeading() {},
                }),
              ]
            },
          })
        },
      }),
    host,
  )
  mounted.push(() => {
    dispose()
    host.remove()
  })
  const section = only<HTMLElement>(host, ".atv-object-relations")
  const rows = () => [...section.querySelectorAll<HTMLButtonElement>("button.atv-relation-row")]
  const values = () =>
    rows().map((row) => ({
      direction: only<HTMLElement>(row, "small").textContent,
      label: only<HTMLElement>(row, "strong").textContent,
      path: only<HTMLElement>(row, "code").textContent,
    }))
  return {
    state,
    setState,
    host,
    section,
    rows,
    values,
    count: () => only<HTMLElement>(section, "summary > span").textContent,
    details: () => only<HTMLDetailsElement>(section, "details"),
    page: () => only<HTMLElement>(section, 'nav [aria-live="polite"]').textContent,
  }
}

function nativeEdges() {
  const outgoing = edge("area/child/a.ts", "dep/z.ts")
  return Object.freeze([
    outgoing,
    edge("consumer/one.ts", "area/child/b.ts"),
    edge("area/child/a.ts", "area/child/b.ts"),
    outgoing,
    { ...outgoing, source: "git-index" as const },
    edge("area-extra/x.ts", "area/child/c.ts"),
    edge("area/child/c.ts", "area-extra/y.ts"),
    edge("area/child/d.ts", "dep/final.ts"),
    edge("other/last.ts", "area/child/e.ts"),
    edge("area/child/e.ts", "area/child/e.ts"),
    { from: "area/child", to: "area/child/f.ts", relation: "contains" as const, source: "git-index" as const },
    edge("outside/x.ts", "outside/y.ts"),
  ])
}

test("object adjacency preserves boundary order, duplicate records, direction, labels and link provenance", () => {
  const native = nativeEdges()
  const before = JSON.stringify(native)
  const view = mount("area/child", native, [node("dep/z.ts", "Partner label")])
  expect(view.details().open).toBe(false)
  expect(view.count()).toBe("8")
  expect(view.values()).toEqual([
    { direction: "Dependencies", label: "Partner label", path: "dep/z.ts" },
    { direction: "Consumers", label: "consumer/one.ts", path: "consumer/one.ts" },
    { direction: "Dependencies", label: "Partner label", path: "dep/z.ts" },
    { direction: "Dependencies", label: "Partner label", path: "dep/z.ts" },
    { direction: "Consumers", label: "area-extra/x.ts", path: "area-extra/x.ts" },
    { direction: "Dependencies", label: "area-extra/y.ts", path: "area-extra/y.ts" },
  ])
  view.details().open = true
  view.details().dispatchEvent(new Event("toggle"))
  const duplicateRows = view.rows().filter((row) => only<HTMLElement>(row, "code").textContent === "dep/z.ts")
  expect(duplicateRows).toHaveLength(3)
  for (const row of duplicateRows) {
    row.click()
    expect(view.state.relation).toBe('["depends-on","area/child/a.ts","dep/z.ts"]')
  }
  expect(
    [...view.host.querySelectorAll(".atv-relation-witnesses li small")].map((element) => element.textContent),
  ).toEqual(["Extracted from the code index", "Extracted from the code index", "Tracked in the Git index"])
  expect(view.page()).toBe("1–6 of 8")
  only<HTMLButtonElement>(view.section, 'button[aria-label="Next page"]').click()
  expect(view.page()).toBe("7–8 of 8")
  expect(view.values()).toEqual([
    { direction: "Dependencies", label: "dep/final.ts", path: "dep/final.ts" },
    { direction: "Consumers", label: "other/last.ts", path: "other/last.ts" },
  ])
  expect(JSON.stringify(native)).toBe(before)
})

test("arbitrary scopes keep ancestor XOR semantics and reset page/details when selection changes", async () => {
  const view = mount("area/child", nativeEdges())
  view.details().open = true
  view.details().dispatchEvent(new Event("toggle"))
  only<HTMLButtonElement>(view.section, 'button[aria-label="Next page"]').click()
  view.setState("id", "area/child/a.ts")
  await Promise.resolve()
  expect(view.details().open).toBe(false)
  expect(view.count()).toBe("4")
  expect(view.values().map((row) => row.path)).toEqual([
    "dep/z.ts",
    "area/child/b.ts",
    "dep/z.ts",
    "dep/z.ts",
  ])
  view.setState("id", ".")
  expect(view.count()).toBe("0")
  expect(view.rows()).toHaveLength(0)
  view.setState("id", "area/child/a")
  expect(view.count()).toBe("0")
  view.setState("id", "unrelated/scope")
  expect(view.count()).toBe("0")
  view.setState("id", "area")
  await Promise.resolve()
  expect(view.count()).toBe("8")
  expect(view.page()).toBe("1–6 of 8")
  expect(view.values().map((row) => row.direction)).toEqual([
    "Dependencies", "Consumers", "Dependencies", "Dependencies", "Consumers", "Dependencies",
  ])
})

test("a replacement reading updates the same selected ID and keeps empty distinct from unavailable", () => {
  const first = [edge("scope/item.ts", "dep/old.ts")]
  const view = mount("scope/item.ts", first)
  expect(view.count()).toBe("1")
  const incoming = edge("consumer/new.ts", "scope/item.ts")
  const outgoing = edge("scope/item.ts", "dep/new.ts")
  view.setState({
    reading: { edges: [incoming, outgoing, incoming] },
    nodes: new Map([["dep/new.ts", node("dep/new.ts", "Fresh label")]]),
  })
  expect(view.count()).toBe("3")
  expect(view.values()).toEqual([
    { direction: "Consumers", label: "consumer/new.ts", path: "consumer/new.ts" },
    { direction: "Dependencies", label: "Fresh label", path: "dep/new.ts" },
    { direction: "Consumers", label: "consumer/new.ts", path: "consumer/new.ts" },
  ])
  view.setState({ reading: { edges: [] } })
  expect(view.count()).toBe("0")
  expect(view.section.textContent).toContain("No relationships were returned in this projection.")
  view.setState({ reading: { edges: undefined } })
  expect(view.count()).toBe("0")
  expect(view.section.textContent).toContain("The original links are unavailable for this projection.")
  expect(view.section.textContent).not.toContain("No relationships were returned in this projection.")
  view.setState({ reading: { edges: first } })
  expect(view.count()).toBe("1")
  expect(view.values()).toEqual([
    { direction: "Dependencies", label: "dep/old.ts", path: "dep/old.ts" },
  ])
})
