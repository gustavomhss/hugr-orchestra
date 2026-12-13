import { createHash } from "node:crypto"
import { readFile, stat } from "node:fs/promises"
import { expect, test, type Locator } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({ locale: "en-US", viewport: { width: 1440, height: 900 } })

test("Atlas source journey is announced by Orca through native keyboard input @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run assistive qualification only in the isolated Linux GitHub Actions session")
  expect(process.platform).toBe("linux")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(testInfo.project.use.headless).toBe(false)
  const logPath = process.env.ATLAS_ORCA_DEBUG_FILE
  const inputUrl = process.env.ATLAS_ASSISTIVE_INPUT_URL
  if (!logPath || !inputUrl) throw new Error("Real Orca and the native AT-SPI keyboard adapter are required")
  expect(new URL(inputUrl).hostname).toBe("127.0.0.1")
  const fixture = await setupSyntheticAtlas(page, "light", { locale: "en" })
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light", locale: "en" })
  const input: Record<string, unknown>[] = []
  const checkpoints: Record<string, unknown>[] = []
  const traversals: Record<string, unknown>[] = []
  let closeObservation: Record<string, unknown> | undefined
  const closeObservationErrors: string[] = []
  const readLog = () => readFile(logPath, "utf8")
  const speech = async (offset: number) => {
    const bytes = await readFile(logPath)
    const text = bytes.subarray(offset).toString("utf8")
    const output = text.split("\n").filter((line) => line.includes("SPEECH OUTPUT:")).join("\n")
    const dispatched = text.split("\n").filter((line) => line.includes("SPEECH DISPATCHER: Speaking")).join("\n")
    // Parse speech markup once, in an inert XML document. Keep the raw lines as evidence.
    const utterances = await page.evaluate((logs) => {
      const parser = new DOMParser()
      const read = (value: string, prefix: string) => value.split("\n").flatMap((line) => {
        const start = line.indexOf(prefix)
        if (start < 0) return []
        const spoken = line.slice(start + prefix.length)
        const voice = spoken.indexOf("' {")
        const end = voice < 0 ? spoken.lastIndexOf("'") : voice
        if (end < 0) return []
        const text = spoken.slice(0, end)
        const document = parser.parseFromString("<speech>" + text + "</speech>", "application/xml")
        return document.querySelector("parsererror") ? text : document.documentElement.textContent
      }).join(" ").replace(/\s+/g, " ").trim()
      return {
        spokenText: read(logs.output, "SPEECH OUTPUT: '"),
        dispatchedText: read(logs.dispatched, "SPEECH DISPATCHER: Speaking '"),
      }
    }, { output, dispatched })
    return {
      byteStart: offset,
      byteEnd: bytes.byteLength,
      output, dispatched,
      ...utterances,
      keyboard: text.split("\n").filter((line) => /KEYBOARDEVENT|KEYBOARD EVENT|KeyboardEvent/.test(line)).join("\n"),
    }
  }
  const key = async (value: string) => {
    const offset = (await stat(logPath)).size
    const response = await fetch(new URL("/key", inputUrl), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: value }),
    })
    expect(response.status).toBe(200)
    const receipt = await response.json() as { ok: boolean; key: string; sequence: number; backend: string }
    expect(receipt.ok).toBe(true)
    expect(receipt.key).toBe(value)
    expect(receipt.backend).toBe("AT-SPI2 native keyboard synthesis")
    input.push({ ...receipt, logByteStart: offset })
    return offset
  }
  const spoken = async (phase: string, offset: number, expected: readonly string[], role?: RegExp) => {
    await expect.poll(async () => {
      const observed = await speech(offset)
      return expected.every((value) => observed.spokenText.includes(value) && observed.dispatchedText.includes(value)) &&
        (!role || role.test(observed.output))
    }, { message: `Real Orca speech after ${phase}: ${expected.join(" / ")}` }).toBe(true)
    checkpoints.push({ phase, expected, role: role?.source, url: page.url(), ...(await speech(offset)) })
  }
  const tabTo = async (target: Locator, name: string, direction = "Tab") => {
    await expect(target).toBeVisible()
    for (let tabs = 0; tabs < 100; tabs++) {
      if (await target.evaluate((element) => document.activeElement === element)) {
        await expect(target).toBeFocused()
        await expect(target).toBeInViewport()
        const offset = Number(input.at(-1)?.logByteStart ?? 0)
        traversals.push({ target: name, direction, tabs, logByteStart: offset })
        return offset
      }
      const offset = await key(direction)
      // Key echo is disabled in the recorded Orca profile. A dispatched utterance
      // acknowledges a processed focus change rather than merely the word "Tab".
      await expect.poll(async () => (await speech(offset)).dispatched.length, {
        message: `Orca presents the next native ${direction} stop while seeking ${name}`,
      }).toBeGreaterThan(0)
    }
    throw new Error(`Native keyboard traversal did not reach ${name} in 100 ${direction} presses`)
  }
  let completed = false
  let start = 0
  try {
    const health = await fetch(new URL("/health", inputUrl))
    expect(health.status).toBe(200)
    expect(await health.json()).toMatchObject({ ok: true, backend: "AT-SPI2 native keyboard synthesis" })
    await expect.poll(readLog, { message: "The actual Orca process has initialized" }).toContain("ORCA: Initialized.")
    await expect.poll(readLog, { message: "Orca has a real Speech Dispatcher connection" })
      .toMatch(/SPEECH: Using speech server factory:.*speechdispatcherfactory/)
    await expect.poll(readLog, { message: "Orca has sent speech to its backend" }).toContain("SPEECH DISPATCHER: Speaking")
    start = (await stat(logPath)).size
    await h.go("facts")
    await page.bringToFront()
    const facts = h.surface("knowledge-library")
    await expect(facts.getByRole("heading", { level: 1, name: "Facts", exact: true })).toBeVisible()
    const claim = "A navegação preserva escopo, seleção e leitura como identidades independentes."
    const readFact = facts.getByRole("button", { name: `Read fact: ${claim}`, exact: true })
    const factStop = await tabTo(readFact, "read the named fact")
    await spoken("fact control name and role", factStop, ["Read fact:", claim], /\bbutton\b/)
    const openFact = await key("Return")
    const detail = h.workspace.locator(`[data-fact-detail="${SYNTHETIC.fact}"]`)
    await expect(detail.getByRole("heading", { level: 2 })).toHaveText(claim)
    await expect(h.workspace.locator(".atw-panel-head strong")).toBeFocused()
    await spoken("fact panel context", openFact, ["Fact"])
    h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null })
    const factUrl = page.url()

    // This is Orca's structural-navigation command, delivered to the native
    // desktop. No locator.focus(), DOM text-to-speech, or AX snapshot supplies it.
    const heading = await key("h")
    await spoken("fact heading and reading order", heading, [claim], /heading.*2|level 2/i)
    await h.capture("assistive-reader-fact", detail, { preserveViewport: true })
    const sourceOpener = detail.getByRole("button", { name: `Open source: ${SYNTHETIC.anchor}`, exact: true })
    const sourceStop = await tabTo(sourceOpener, "open the fact's recorded source")
    await spoken("source control name and role", sourceStop, ["Open source:", SYNTHETIC.anchor], /\bbutton\b/)
    const openSource = await key("Return")
    const sourceReader = h.surface("source-reader")
    await expect(sourceReader.getByRole("heading", { level: 2, name: "atlas-route.ts", exact: true })).toBeVisible()
    await expect(h.workspace.locator(".atw-panel-head strong")).toBeFocused()
    await spoken("source panel context", openSource, ["Source"])
    h.identities({ fact: null, factRead: SYNTHETIC.manifest, source: SYNTHETIC.fact,
      sourcePath: SYNTHETIC.anchor, sourceRead: SYNTHETIC.manifest, sourceRevision: SYNTHETIC.head })
    const sourceHeading = await key("h")
    await spoken("source file heading", sourceHeading, ["atlas-route.ts"], /heading.*2|level 2/i)
    const current = sourceReader.getByRole("button", { name: "Read current file", exact: true })
    const currentStop = await tabTo(current, "read the current file")
    await spoken("current file control name and role", currentStop, ["Read current file"], /\bbutton\b/)
    const openCurrent = await key("Return")
    await expect(sourceReader.getByRole("heading", { level: 3, name: "Current project file", exact: true })).toBeFocused()
    await expect(sourceReader.locator("pre.atw-code")).toContainText("CURRENT SYNTHETIC WORKING-TREE CONTENT")
    await expect(sourceReader.locator("pre.atw-code")).toContainText(SYNTHETIC.anchor)
    await spoken("current file heading receives focus", openCurrent, ["Current project file"], /heading.*3|level 3/i)
    const noteStart = (await stat(logPath)).size
    for (let lines = 0; lines < 8; lines++) {
      if ((await speech(noteStart)).spokenText.includes("Current contents do not attest the recorded revision.")) break
      const offset = await key("Down")
      await expect.poll(async () => (await speech(offset)).dispatched.length).toBeGreaterThan(0)
    }
    await spoken("current versus recorded content warning", noteStart, ["Current contents do not attest the recorded revision."])
    await h.capture("assistive-reader-current", sourceReader, { preserveViewport: true })

    const back = h.workspace.locator(".atw-panel-head").getByRole("button", { name: "Back to the fact", exact: true })
    const backStop = await tabTo(back, "return to the original fact", "Shift+Tab")
    await spoken("return control name and role", backStop, ["Back to the fact"], /\bbutton\b/)
    const returnFact = await key("Return")
    await expect(sourceReader).toHaveCount(0)
    await expect(page).toHaveURL(factUrl)
    await expect(sourceOpener).toBeFocused()
    await expect(detail.getByRole("heading", { level: 2 })).toHaveText(claim)
    h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null, sourcePath: null, sourceRead: null })
    await spoken("same fact and opener restored", returnFact, ["Open source:", SYNTHETIC.anchor], /\bbutton\b/)
    await h.capture("assistive-reader-returned", detail, { preserveViewport: true })
    const close = h.workspace.locator(".atw-panel-head").getByRole("button", { name: "Close", exact: true })
    const closeStop = await tabTo(close, "close the fact reader", "Shift+Tab")
    await spoken("close control name and role", closeStop, ["Close"], /\bbutton\b/)
    // Observe the existing native close action without changing its input,
    // focus behavior or speech requirements. DOM order distinguishes a skipped
    // early focus from an accessibility event batch after panel removal.
    await readFact.evaluate((opener) => {
      const workspace = opener.closest<HTMLElement>(".atw-workspace")
      const panel = workspace?.querySelector<HTMLElement>(".atw-inspector")
      if (!workspace || !panel) throw new Error("The native close observation requires the retained workspace and open panel")
      const events: Record<string, unknown>[] = []
      const geometry: Record<string, unknown>[] = []
      const errors: string[] = []
      const describe = (element: EventTarget | null) => {
        if (!(element instanceof Element)) return null
        const labels = element.getAttribute("aria-labelledby")?.split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? "").join(" ")
        return { tag: element.tagName, role: element.getAttribute("role"),
          name: element.getAttribute("aria-label") ?? labels ?? element.textContent?.trim().slice(0, 300),
          connected: element.isConnected, class: element.getAttribute("class") }
      }
      const rect = (element: Element) => {
        const value = element.getBoundingClientRect()
        return { x: value.x, y: value.y, width: value.width, height: value.height,
          top: value.top, right: value.right, bottom: value.bottom, left: value.left }
      }
      const record = (phase: string, event?: Event) => {
        try {
          events.push({ phase, monotonicTime: performance.now(), wallTime: Date.now(),
            active: describe(document.activeElement), target: describe(event?.target ?? null),
            relatedTarget: event instanceof FocusEvent ? describe(event.relatedTarget) : undefined,
            trusted: event?.isTrusted, eventTime: event?.timeStamp,
            panelPresent: panel.isConnected, opener: { ...describe(opener), inert: !!opener.closest("[inert]") },
          })
        } catch (error) {
          errors.push(`${phase}: ${String(error)}`)
        }
      }
      // Event listeners never read layout. Only the separate pre-input evaluate
      // and final collection sample geometry, outside the native close action.
      const sample = (phase: string) => {
        record(phase)
        try {
          const bounds = opener.getBoundingClientRect()
          geometry.push({ phase, monotonicTime: performance.now(), wallTime: Date.now(),
            active: describe(document.activeElement),
            panelPresent: panel.isConnected, opener: { ...describe(opener), rect: rect(opener),
              clientRects: opener.getClientRects().length, inert: !!opener.closest("[inert]"),
              display: getComputedStyle(opener).display, visibility: getComputedStyle(opener).visibility,
              centerHit: describe(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)) },
            scrolls: [workspace.closest<HTMLElement>(".atw-main"), document.scrollingElement]
              .filter((element): element is Element => !!element)
              .map((element) => ({ element: describe(element), top: element.scrollTop, left: element.scrollLeft, rect: rect(element) })),
          })
        } catch (error) {
          errors.push(`${phase} geometry: ${String(error)}`)
        }
      }
      const focus = (event: Event) => {
        if (event.target instanceof Node && workspace.contains(event.target)) record(event.type, event)
      }
      const captureClick = (event: Event) => {
        if (event.target instanceof Node && panel.contains(event.target)) record("click-capture", event)
      }
      const bubbleClick = (event: Event) => {
        if (event.target instanceof Node && panel.contains(event.target)) record("click-bubble", event)
      }
      const observer = new MutationObserver((records) => {
        if (records.some((entry) => [...entry.removedNodes].some((node) => node === panel || node.contains(panel))))
          record("panel-removal-observed")
      })
      document.addEventListener("focusin", focus, true)
      document.addEventListener("focusout", focus, true)
      document.addEventListener("click", captureClick, true)
      document.addEventListener("click", bubbleClick)
      observer.observe(workspace, { childList: true, subtree: true })
      const state = window as typeof window & { __atlasAssistiveCloseObservation?: {
        sample: (phase: string) => void
        stop: () => Record<string, unknown>
      } }
      state.__atlasAssistiveCloseObservation = { sample, stop: () => {
        sample("finally")
        document.removeEventListener("focusin", focus, true)
        document.removeEventListener("focusout", focus, true)
        document.removeEventListener("click", captureClick, true)
        document.removeEventListener("click", bubbleClick)
        observer.disconnect()
        return { method: "Passive DOM identity events; geometry sampled only before native input and after speech observation", events, geometry, errors }
      } }
    }).catch((error) => closeObservationErrors.push(String(error)))
    await page.evaluate(() => {
      const state = window as typeof window & { __atlasAssistiveCloseObservation?: { sample: (phase: string) => void } }
      state.__atlasAssistiveCloseObservation?.sample("before-native-close")
    }).catch((error) => closeObservationErrors.push(String(error)))
    const returnList = await key("Return")
    await expect(h.workspace.locator(".atw-inspector")).toHaveCount(0)
    await expect(readFact).toBeFocused()
    await spoken("original fact control restored", returnList, ["Read fact:", claim], /\bbutton\b/)
    expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
    h.journeys.push("native-atspi-keyboard-orca-fact-source-current-warning-return-original-control")
    h.healthy(["assistive-reader-fact", "assistive-reader-current", "assistive-reader-returned"])
    completed = true
  } finally {
    try {
      try {
        closeObservation = await page.evaluate(() => {
          const state = window as typeof window & { __atlasAssistiveCloseObservation?: { stop: () => Record<string, unknown> } }
          const observation = state.__atlasAssistiveCloseObservation?.stop()
          delete state.__atlasAssistiveCloseObservation
          return observation
        })
      } catch (error) {
        closeObservationErrors.push(String(error))
      }
      const raw = await readFile(logPath)
      await testInfo.attach("orca-native-session.log", { body: raw.subarray(start), contentType: "text/plain" })
      await testInfo.attach("atlas-assistive-reader.json", {
        contentType: "application/json",
        body: JSON.stringify({ schemaVersion: 1, completed,
          revision: process.env.ATLAS_ASSISTIVE_SOURCE ?? process.env.GITHUB_SHA, workflowRevision: process.env.GITHUB_SHA,
          method: "Headed Chromium accessibility API to Orca through AT-SPI; native keyboard synthesis; unmodified reader speech logs",
          readerConfiguration: "Default desktop layout and speech verbosity; key echo disabled; debug stream line buffering only, with no speech/event/navigation hooks replaced",
          runtime: { platform: process.platform, browser: page.context().browser()?.version(), locale: "en", viewport: page.viewportSize() },
          provenance: fixture.provenance, input, traversals, checkpoints, closeObservation, closeObservationErrors,
          orcaDebug: { startByte: start, endByte: raw.byteLength, sessionSha256: createHash("sha256").update(raw.subarray(start)).digest("hex") },
          limits: ["One declared synthetic-data source journey in Chromium on Linux", "Orca-generated speech and backend dispatch, not a human listening or pronunciation assessment",
            "No NVDA, JAWS, VoiceOver, braille, installed Desktop or whole-product accessibility certification"],
        }, null, 2),
      })
      await h.finish(completed)
    } finally {
      await page.close()
      await fixture.dispose()
    }
  }
})
