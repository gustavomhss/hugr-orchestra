import { expect, mock, test } from "bun:test"
import { createComponent, type ComponentProps } from "solid-js"
import { createStore } from "solid-js/store"
import { render } from "solid-js/web"
import { isolatedSolid } from "./orchestra/integrations-solid.fixture"

const load = isolatedSolid("dock-mode-keys")
mock.module(Bun.resolveSync("@/context/language", import.meta.dir) + "?dock-mode-keys", () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}))
mock.module(Bun.resolveSync("@orchestra/ui/icon", import.meta.dir) + "?dock-mode-keys", () => ({
  Icon: () => undefined,
}))
const { DockModes }: typeof import("@/pages/session/apps-panel-linux") = await load("@/pages/session/apps-panel-linux")

for (const direction of ["ltr", "rtl"] as const) {
  test(`Dock mode tabs activate by keyboard and skip unavailable Linux in ${direction}`, () => {
    const [state, setState] = createStore({ mode: "browser", blocked: false })
    const host = document.body.appendChild(document.createElement("div"))
    host.dir = direction
    const calls: string[] = []
    const props = {
      dock: {
        state,
        api: { appDockLinuxOpen: async () => undefined },
        showBrowser: () => {
          calls.push("browser")
          setState("mode", "browser")
        },
      },
      menu: {
        blocked: () => state.blocked,
        run: async () => {
          calls.push("linux")
          setState("mode", "linux")
        },
      },
    } as unknown as ComponentProps<typeof DockModes>
    const dispose = render(() => createComponent(DockModes, props), host)
    try {
      const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      expect(tabs).toHaveLength(2)
      const [browser, linux] = tabs as [HTMLButtonElement, HTMLButtonElement]
      const press = (button: HTMLButtonElement, key: string) =>
        button.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
      browser.focus()
      expect([browser.tabIndex, linux.tabIndex]).toEqual([0, -1])
      press(browser, direction === "ltr" ? "ArrowRight" : "ArrowLeft")
      expect(document.activeElement).toBe(linux)
      expect(linux.getAttribute("aria-selected")).toBe("true")
      expect([browser.tabIndex, linux.tabIndex]).toEqual([-1, 0])
      press(linux, "Home")
      expect(document.activeElement).toBe(browser)
      press(browser, "End")
      expect(document.activeElement).toBe(linux)
      press(linux, direction === "ltr" ? "ArrowRight" : "ArrowLeft")
      expect(document.activeElement).toBe(browser)
      expect(calls).toEqual(["linux", "browser", "linux", "browser"])
      setState("blocked", true)
      press(browser, "End")
      expect(document.activeElement).toBe(browser)
      expect(linux.disabled).toBe(true)
      expect(calls).toEqual(["linux", "browser", "linux", "browser", "browser"])
    } finally {
      dispose()
      host.remove()
    }
  })
}
