import { afterEach, expect, test } from "bun:test"
import { Show } from "solid-js"
import { solidDom } from "./solid-dom"

const { createComponent, createStore, render } = await import("./lean-dom.test-helper")

const { AtDialog, AtDialogFoot }: typeof import("@/orchestra/chapters/atlas/kit/dialog") = await import(
  solidDom("@/orchestra/chapters/atlas/kit/dialog", import.meta.dir)
)
const { LanguageProvider }: typeof import("@/context/language") = await import(
  solidDom("@/context/language", import.meta.dir)
)
const { PlatformProvider }: typeof import("@/context/platform") = await import(
  solidDom("@/context/platform", import.meta.dir)
)

const mounted: (() => void)[] = []
afterEach(() => mounted.splice(0).forEach((dispose) => dispose()))

function mount(input: { dirty?: boolean; busy?: boolean; trackEdits?: boolean } = {}) {
  const [state, setState] = createStore({ open: true, dirty: input.dirty, busy: input.busy, closed: 0 })
  const opener = document.createElement("button")
  opener.textContent = "Open decision"
  const host = document.createElement("div")
  document.body.append(opener, host)
  opener.focus()
  const field = document.createElement("textarea")
  field.value = "A decision that must not disappear"
  const close = () => setState({ open: false, closed: state.closed + 1 })
  const dispose = render(
    () =>
      createComponent(PlatformProvider, {
        value: { platform: "web", openExternal() {}, async restart() {}, async notify() {} },
        get children() {
          return createComponent(LanguageProvider, {
            locale: "en",
            get children() {
              return createComponent(Show, {
                get when() {
                  return state.open
                },
                get children() {
                  return createComponent(AtDialog, {
                    title: "Review decision",
                    trackEdits: input.trackEdits,
                    get dirty() {
                      return state.dirty
                    },
                    get busy() {
                      return state.busy
                    },
                    onClose: close,
                    children: field,
                    get footer() {
                      return createComponent(AtDialogFoot, { label: "Save", onConfirm() {}, onCancel: close })
                    },
                  })
                },
              })
            },
          })
        },
      }),
    host,
  )
  mounted.push(() => {
    dispose()
    host.remove()
    opener.remove()
  })
  const button = (label: string) => {
    const found = [...host.querySelectorAll<HTMLButtonElement>("button")].find(
      (element) => element.textContent?.trim() === label,
    )
    if (!found) throw new Error("Missing dialog action: " + label)
    return found
  }
  const escape = () =>
    host
      .querySelector("dialog")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
  return { state, setState, host, field, opener, button, escape }
}

test("dirty Escape and Cancel preserve the draft until an explicit discard, then restore focus", async () => {
  const view = mount({ dirty: true })
  view.field.focus()
  view.escape()
  await Promise.resolve()
  expect(view.state.closed).toBe(0)
  expect(view.field.value).toBe("A decision that must not disappear")
  view.escape()
  view.button("Keep editing").click()
  expect(document.activeElement).toBe(view.field)
  view.button("Cancel").click()
  expect(view.state.closed).toBe(0)
  view.button("Discard draft").click()
  expect(view.state.closed).toBe(1)
  expect(view.host.querySelector("dialog")).toBeNull()
  expect(document.activeElement).toBe(view.opener)
})

test("adopted sheet fields protect a changed draft without requiring a duplicate form state", () => {
  const view = mount({ trackEdits: true })
  view.field.value = "Changed governance declaration"
  view.field.dispatchEvent(new Event("input", { bubbles: true }))
  view.button("Cancel").click()
  expect(view.state.closed).toBe(0)
  view.button("Keep editing").click()
  expect(view.field.value).toBe("Changed governance declaration")
  view.escape()
  view.button("Discard draft").click()
  expect(view.state.closed).toBe(1)
})

test("an operation in progress cannot be dismissed, while legacy callers retain immediate Cancel", () => {
  const pending = mount({ busy: true })
  pending.escape()
  pending.button("Cancel").click()
  expect(pending.state.closed).toBe(0)
  expect(pending.host.querySelector('[role="status"]')).not.toBeNull()
  pending.setState("busy", false)
  pending.button("Cancel").click()
  expect(pending.state.closed).toBe(1)
  const legacy = mount()
  legacy.button("Cancel").click()
  expect(legacy.state.closed).toBe(1)
})
