import { expect, test } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"

const renderer = resolve(import.meta.dirname, "../../../../apps/desktop/src/renderer/live/index.tsx")
const rendererURL = "/@fs/" + renderer.replaceAll("\\", "/").replace(/^\//, "")
const longText = "MeetingReferenceWithoutBreaks".repeat(10)

test.use({ viewport: { width: 648, height: 900 } })

for (const scheme of ["light", "dark"] as const) {
  for (const stage of ["answer", "stop-ready"] as const) {
    test(`${scheme}: live overlay contains long ${stage} content`, { tag: "@source-fixture" }, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" })
      await page.addInitScript(
        ({ stage, longText }) => {
          const state = {
            startedAt: Date.now() - 60_000,
            contentProtection: true,
            suggestions: false,
            moving: false,
            view:
              stage === "answer"
                ? { kind: "answer" }
                : {
                    kind: "stop-ready",
                    title: longText,
                    durationMs: 60_000,
                    decisions: [longText],
                    openItems: [{ text: longText, owner: longText }],
                    followUp: longText,
                    saved: true,
                  },
            answers: [{ question: longText, lead: longText, points: [{ text: longText, source: "heard" }], latencyMs: 500 }],
            answerIndex: 0,
            accelerators: {
              ask: "CommandOrControl+Enter",
              look: "CommandOrControl+Shift+Enter",
              toggle: "CommandOrControl+Alt+L",
              stop: "CommandOrControl+Shift+Escape",
              previous: "CommandOrControl+Left",
              next: "CommandOrControl+Right",
            },
            failedHotkeys: [],
            error:
              stage === "answer"
                ? { kind: "stt", attempt: 1, retryInSeconds: 5, closeCode: 1006, reason: longText, watermarkMs: 1000 }
                : undefined,
          }
          // Exercise the real desktop renderer; replace only its Electron boundary.
          Object.assign(window, {
            live: {
              state: async () => state,
              onState: () => () => undefined,
              resize: () => undefined,
              releaseFocus: () => undefined,
              requestFocus: () => undefined,
              interactive: () => undefined,
              act: () => undefined,
              moveBegin: () => undefined,
              moveEnd: () => undefined,
            },
          })
        },
        { stage, longText },
      )
      await page.route("**/live-overlay-layout", async (route) => {
        await route.fulfill({
          contentType: "text/html",
          body: (await readFile(resolve(renderer, "../index.html"), "utf8")).replace(
            'src="./index.tsx"',
            'src="' + rendererURL + '"',
          ),
        })
      })
      await page.goto("/live-overlay-layout")
      const overlay = page.locator(".ov")
      await expect(overlay).toBeVisible()
      await expect(overlay).toHaveCSS("width", "600px")
      const header = overlay.locator(stage === "answer" ? ".bar" : ".head")
      await expect(header).toHaveCSS("height", "52px")
      const action = header.locator(stage === "answer" ? "button.stop" : "button.ib")
      await expect(action).toBeVisible()
      await expect(action).toHaveCSS("width", "30px")
      const content = overlay.locator(stage === "answer" ? ".q, .lead, .pts li, .reason" : ".sum li, .own, .draft")
      expect(await content.count()).toBeGreaterThanOrEqual(3)
      const overflow = await content.evaluateAll((elements) =>
        elements.filter((element) => element.scrollWidth > element.clientWidth + 1).map((element) => element.className),
      )
      expect(overflow).toEqual([])
      const bounds = await overlay.boundingBox()
      const actionBounds = await action.boundingBox()
      expect(bounds).not.toBeNull()
      expect(actionBounds).not.toBeNull()
      expect(actionBounds!.x + actionBounds!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width)
    })
  }
}
