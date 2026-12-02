import assert from "node:assert/strict"

type Target = { type: string; url: string; webSocketDebuggerUrl?: string }
type Reply = { id?: number; result?: unknown; error?: { message: string } }
type Evaluation<T> = { result: { value?: T }; exceptionDetails?: { text: string } }
type DialogAction = "stop" | "move" | "restore" | "attestation"
type DialogMode = "cancel" | "confirm"

const chapter = '[data-component="orchestra-chapter"][data-chapter="activity"]'
const panel = `${chapter} #activity-panel[role="tabpanel"]`
const moveSection = `${panel} [data-testid="activity-move-section"]`
const moveFeedback = `${moveSection} :is([role="status"], [role="alert"])`
const attestationSection = `${panel} section[aria-label="Attest landed commits"]`

const tabs = [
  { label: "Trees", marker: "Source: orchestra.omni.ledger" },
  { label: "Worktrees", marker: "registered Git worktrees" },
  { label: "Cache", marker: "External caches" },
  { label: "Docker", marker: "Container source" },
  { label: "Temporary", marker: "Read disk usage" },
  { label: "Logs", marker: "Read disk usage" },
  { label: "IN/OUT", marker: "Move files" },
  { label: "Quarantine", marker: "registered quarantine entries" },
]

const moveCancelled = "The operation was cancelled or could not be confirmed. Refresh the state before retrying."
const attestationCancelled = "The claim could not be recorded or verified, or confirmation was cancelled. Refresh and try again."
const stopControl = "Stop matching isolated trees…"
const stopCancelled = "Stop query was cancelled, refused, or unavailable."
const stopSubmitted = "Stop request submitted. Read members to confirm exit."

export async function exercisePackagedMonitor(input: {
  endpoint: string
  artifactHash: string
  pairID: string
  commitSHAs: readonly string[]
  statement: string
  prepareStop?: () => Promise<string>
  demo?: boolean
  capture: (name: string) => Promise<boolean>
  nativeDialog: (action: DialogAction, mode: DialogMode, trigger: () => Promise<void>) => Promise<void>
}) {
  const endpoint = new URL(input.endpoint)
  assert.equal(endpoint.protocol, "http:")
  assert.ok(loopback(endpoint.hostname), "CDP discovery must be on loopback")
  const target = await waitFor("packaged Electron renderer", async () => {
    const response = await fetch(new URL("/json/list", endpoint), {
      redirect: "error",
      signal: AbortSignal.timeout(2_000),
    }).catch(() => undefined)
    if (!response?.ok) return undefined
    const targets = (await response.json()) as Target[]
    return targets.find((entry) => entry.type === "page" && packagedRenderer(entry.url) && entry.webSocketDebuggerUrl)
  }, 90_000)
  assert.ok(target.webSocketDebuggerUrl)
  const socketURL = new URL(target.webSocketDebuggerUrl)
  assert.ok(socketURL.protocol === "ws:" && loopback(socketURL.hostname) && socketURL.port === endpoint.port,
    "renderer CDP socket must belong to the isolated discovery port")
  const cdp = await connect(socketURL)

  function evaluate<T>(expression: string) {
    return cdp.send<Evaluation<T>>("Runtime.evaluate", { expression, returnByValue: true })
      .then((reply) => {
        assert.ok(!reply.exceptionDetails, `Packaged renderer evaluation failed: ${reply.exceptionDetails?.text}`)
        return reply.result.value
      })
  }

  async function click(description: string, expression: string) {
    const position = await waitFor(description, () => evaluate<{ x: number; y: number }>(`(() => {
      const button = ${expression}
      if (!(button instanceof HTMLButtonElement) || button.disabled || !button.getClientRects().length) return
      button.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
      const bounds = button.getBoundingClientRect()
      const x = bounds.left + bounds.width / 2
      const y = bounds.top + bounds.height / 2
      if (!button.contains(document.elementFromPoint(x, y))) return
      return { x, y }
    })()`))
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...position, button: "left", buttons: 1, clickCount: 1 })
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...position, button: "left", buttons: 0, clickCount: 1 })
  }

  async function openNativeConfirmation(description: string, expression: string) {
    await waitFor(description, () => evaluate<boolean>('(() => { const button = ' + expression +
      '; if (!(button instanceof HTMLButtonElement) || button.disabled) return; button.click(); return true })()'))
  }

  async function screenshot(name: string, focus: string) {
    await evaluate(`(() => {
      const section = ${focus}
      section?.scrollIntoView({ block: "center", behavior: "instant" })
    })()`)
    await Bun.sleep(150)
    return input.capture(name).then((captured) => captured ? name : undefined, (error: unknown) => {
      console.warn(`Packaged screenshot ${name} unavailable`, error)
      return undefined
    })
  }

  const select = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`
  const button = (selector: string, label: string) => `[...document.querySelectorAll(${JSON.stringify(`${selector} button`)})]
    .find((button) => button.textContent.trim() === ${JSON.stringify(label)})`
  const status = (selector: string, text: string) => `[...document.querySelectorAll(${JSON.stringify(`${selector} [role="status"]`)})]
    .map((node) => node.textContent.trim()).find((text) => ${text})`
  const artifactRow = `[...document.querySelectorAll(${JSON.stringify(`${moveSection} [data-testid="activity-move-row"]`)})]
    .find((row) => row.querySelector("code")?.title === ${JSON.stringify(input.artifactHash)})`

  async function dwell() {
    if (input.demo) await Bun.sleep(1_000)
  }

  async function setFilter(value: string) {
    const field = select(`${chapter} input[type="search"][aria-label="Filter"]`)
    await waitFor("focus the Monitor filter", () => evaluate<boolean>(`(() => {
      const field = ${field}
      if (!(field instanceof HTMLInputElement) || field.disabled || !field.getClientRects().length) return
      field.scrollIntoView({ block: "nearest", behavior: "instant" })
      field.focus()
      field.select()
      if (document.activeElement === field) return true
    })()`))
    if (value) await cdp.send("Input.insertText", { text: value })
    if (!value) {
      const key = { key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 }
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...key })
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...key })
    }
    assert.equal(await evaluate<string>(`${field}?.value`), value)
  }

  async function stopTrees(query: string) {
    assert.ok(query.trim() && !/^\d+$/.test(query.trim()), "Stop requires a non-numeric filter query")
    await click("return to Trees for Stop", select(`${chapter} #activity-tab-0`))
    await setFilter(query)
    await dwell()
    const trigger = () => openNativeConfirmation(stopControl, button(panel, stopControl))
    await input.nativeDialog("stop", "cancel", trigger)
    const cancelled = await waitFor("cancelled Stop renderer result", () =>
      evaluate<string>(status(panel, `text === ${JSON.stringify(stopCancelled)}`)))
    await dwell()
    await input.nativeDialog("stop", "confirm", trigger)
    const submitted = await waitFor("submitted Stop renderer result", () =>
      evaluate<string>(status(panel, `text === ${JSON.stringify(stopSubmitted)}`)))
    return { query, cancelled, submitted }
  }

  async function move(direction: "move" | "restore", mode: DialogMode, expectedState: string) {
    const action = direction === "move" ? "activity-move" : "activity-move-restore"
    await input.nativeDialog(direction, mode, () => openNativeConfirmation(`${direction} control for the exact workbook`,
      `(${artifactRow})?.querySelector('[data-testid="${action}"]')`))
    const feedback = mode === "cancel"
      ? `text === ${JSON.stringify(moveCancelled)}`
      : String.raw`/^File .+ updated\. Reclaimed: 0 bytes\.$/.test(text)`
    return waitFor(`${direction} ${mode} renderer result (${expectedState})`, () => evaluate<{ state: string; status: string }>(`(() => {
      const state = (${artifactRow})?.cells[1]?.textContent.trim()
      const status = ${status(moveSection, feedback)}
      if (state === ${JSON.stringify(expectedState)} && status) return { state, status }
    })()`))
  }

  async function attestationClaim() {
    await click("Check claim", button(attestationSection, "Check claim"))
    return waitFor("claim bound to the exact commit IDs", () => evaluate<string>(`(() => {
      const confirmation = ${button(attestationSection, "Open native confirmation")}
      const phrase = ${select(`${attestationSection} code`)}?.textContent.trim()
      if (confirmation && !confirmation.disabled && phrase === ${JSON.stringify(input.statement)}) return phrase
    })()`))
  }

  try {
    const extensionToggle = 'nav#orchestra-navigation button[aria-controls="orchestra-advanced-navigation"]'
    const monitorButton = '#orchestra-advanced-navigation button[aria-label="Monitor"]'
    const navigationToggle = 'button[aria-controls="orchestra-navigation"][aria-expanded="false"]'
    const navigation = await waitFor("normal desktop sidebar", () => evaluate<"visible" | "hidden" | "failed">(`(() => {
      if (document.body.innerText.includes("An error occurred while starting the local server.")) return "failed"
      if (!${select(extensionToggle)}) return
      return ${select(extensionToggle)}.getClientRects().length ? "visible" : "hidden"
    })()`), 120_000)
    if (navigation === "failed") throw new Error("Packaged Desktop reported a local server startup failure")
    if (navigation === "hidden") await click("reveal desktop navigation", select(navigationToggle))
    if (await evaluate<boolean>(`${select(extensionToggle)}.getAttribute("aria-expanded") === "false"`)) {
      await click("open Extensions navigation group", select(extensionToggle))
    }
    await click("open Monitor from the desktop sidebar", select(monitorButton))
    const labels = await waitFor("Monitor category tabs", () => evaluate<string[]>(`(() => {
      const labels = [...document.querySelectorAll(${JSON.stringify(`${chapter} [role="tablist"] [role="tab"]`)})]
        .map((tab) => tab.textContent.trim())
      if (labels.length) return labels
    })()`))
    assert.deepEqual(labels, tabs.map((tab) => tab.label))
    const rendererURL = await evaluate<string>("location.href")
    assert.ok(rendererURL && packagedRenderer(rendererURL), "Monitor must be rendered in the installed application page")

    const panels = []
    const screenshots = []
    for (const [index, tab] of tabs.entries()) {
      const tabSelector = `${chapter} #activity-tab-${index}`
      await click(`select ${tab.label}`, select(tabSelector))
      panels.push(await waitFor(`${tab.label} production panel`, () => evaluate<{ label: string; marker: string }>(`(() => {
        const selected = [...document.querySelectorAll(${JSON.stringify(`${chapter} [role="tab"][aria-selected="true"]`)})]
        const tab = ${select(tabSelector)}
        const panel = ${select(panel)}
        const marker = ${JSON.stringify(tab.marker)}
        if (selected.length === 1 && selected[0] === tab && panel?.getAttribute("aria-labelledby") === tab.id &&
            panel.innerText.includes(marker)) return { label: tab.textContent.trim(), marker }
      })()`)))
      console.log(`Packaged Monitor displayed ${tab.label}`)
      if (index === 0) screenshots.push(await screenshot("monitor-tabs.png", select(`${chapter} [role="tablist"]`)))
      await dwell()
    }

    const stop = input.prepareStop === undefined ? undefined : await stopTrees(await input.prepareStop())
    if (stop) {
      const captured = await screenshot("monitor-stop-submitted.png", button(panel, stopControl))
      assert.ok(captured, "Expected the packaged Monitor Stop submission screenshot")
      screenshots.push(captured)
      await dwell()
      await setFilter("")
    }

    await click("return to IN/OUT", select(`${chapter} #activity-tab-6`))
    const original = await waitFor("registered XLSX row in its Original state", () => evaluate<{ hash: string; size: string; state: string }>(`(() => {
      const row = ${artifactRow}
      const hash = row?.querySelector("code")?.title
      const size = row?.cells[0]?.querySelector("span")?.textContent.trim()
      const state = row?.cells[1]?.textContent.trim()
      const move = row?.querySelector('[data-testid="activity-move"]')
      if (hash && size && state === "Original" && move && !move.disabled) return { hash, size, state }
    })()`))
    await dwell()
    const cancelledMove = await move("move", "cancel", "Original")
    const confirmedMove = await move("move", "confirm", "Moved")
    screenshots.push(await screenshot("monitor-xlsx-moved.png", artifactRow))
    await dwell()
    const cancelledRestore = await move("restore", "cancel", "Moved")
    const confirmedRestore = await move("restore", "confirm", "Restored")
    screenshots.push(await screenshot("monitor-xlsx-restored.png", artifactRow))
    await dwell()

    await click("return to Worktrees", select(`${chapter} #activity-tab-1`))
    await click("Read checkout pairs", button(attestationSection, "Read checkout pairs"))
    const pair = await waitFor("select the exact checkout pair and enter the commit IDs", () => evaluate<{ id: string; label: string }>(`(() => {
      const pair = ${select(`${attestationSection} select`)}
      const commits = ${select(`${attestationSection} textarea`)}
      const option = [...(pair?.options ?? [])].find((option) => option.value === ${JSON.stringify(input.pairID)})
      if (!option || pair.disabled || !commits || commits.disabled) return
      pair.value = option.value
      pair.dispatchEvent(new Event("change", { bubbles: true }))
      commits.value = ${JSON.stringify(input.commitSHAs.join(" "))}
      commits.dispatchEvent(new Event("input", { bubbles: true }))
      return { id: pair.value, label: option.textContent.trim() }
    })()`))
    assert.equal(pair.id, input.pairID)
    const statement = await attestationClaim()
    const confirm = () => openNativeConfirmation("Open native confirmation", button(attestationSection, "Open native confirmation"))
    await dwell()
    await input.nativeDialog("attestation", "cancel", confirm)
    const cancelledAttestation = await waitFor("cancelled attestation renderer result", () =>
      evaluate<string>(status(attestationSection, `text === ${JSON.stringify(attestationCancelled)}`)))
    assert.equal(await attestationClaim(), statement, "retry must present the same bound statement")
    await input.nativeDialog("attestation", "confirm", confirm)
    const recorded = await waitFor("recorded attestation renderer result", () =>
      evaluate<string>(status(attestationSection, 'text === "Attestation recorded."')))
    screenshots.push(await screenshot("monitor-attestation-recorded.png", select(`${attestationSection} [role="status"]`)))
    await dwell()

    return {
      rendererURL, tabLabels: labels, panels, screenshots: screenshots.filter((name) => name !== undefined),
      ...(stop ? { stop } : {}),
      artifact: { original, cancelledMove, confirmedMove, cancelledRestore, confirmedRestore, reclaimedBytes: 0 },
      attestation: { pair, commitSHAs: input.commitSHAs, statement, cancelled: cancelledAttestation, recorded },
    }
  } catch (error) {
    const startup = await evaluate(`({ url: location.href, width: innerWidth,
      heads: [...document.querySelectorAll("h1,h2,[role=alert]")].map((item) => item.innerText).slice(0, 8),
      statuses: [...document.querySelectorAll('section[aria-label="Attest landed commits"] [role="status"]')].map((item) => item.innerText),
      moveState: (${artifactRow})?.cells[1]?.innerText,
      moveFeedback: [...document.querySelectorAll(${JSON.stringify(moveFeedback)})].map((item) => item.innerText).slice(0, 4),
      text: document.body.innerText.slice(0, 900) })`).catch(() => undefined)
    console.error("Packaged Monitor renderer at failure", JSON.stringify(startup))
    await screenshot("monitor-at-failure.png", `${select(moveFeedback)} ?? (${artifactRow}) ?? document.body`).catch(() => undefined)
    throw error
  } finally {
    cdp.close()
  }
}

export function packagedRenderer(value: string) {
  const url = URL.parse(value)
  return url?.protocol === "oc:" && url.hostname === "renderer" && url.pathname === "/index.html" &&
    (url.search === "" || url.search === "?splash")
}

function loopback(hostname: string) {
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]"
}

export async function waitFor<T>(description: string, read: () => Promise<T | undefined>, timeout = 30_000) {
  const deadline = Date.now() + timeout
  do {
    const result = await read()
    if (result !== undefined) return result
    await Bun.sleep(100)
  } while (Date.now() < deadline)
  throw new Error(`Timed out waiting for ${description}`)
}

export async function connect(url: URL) {
  const socket = new WebSocket(url)
  const pending = new Map<number, ReturnType<typeof Promise.withResolvers<unknown>>>()
  let sequence = 0
  socket.addEventListener("message", (event) => {
    const reply = JSON.parse(String(event.data)) as Reply
    if (reply.id === undefined) return
    const request = pending.get(reply.id)
    if (reply.error) request?.reject(new Error(reply.error.message))
    if (!reply.error) request?.resolve(reply.result)
  })
  socket.addEventListener("close", () => {
    for (const request of pending.values()) request.reject(new Error("Packaged renderer CDP socket closed"))
  })
  const opened = Promise.withResolvers<void>()
  const timeout = setTimeout(() => opened.reject(new Error("Timed out connecting to the packaged renderer CDP socket")), 10_000)
  socket.addEventListener("open", () => opened.resolve(), { once: true })
  socket.addEventListener("error", () => opened.reject(new Error("Packaged renderer CDP socket connection failed")), { once: true })
  await opened.promise.catch((error) => {
    socket.close()
    throw error
  }).finally(() => clearTimeout(timeout))
  return {
    close: () => socket.close(),
    async send<T>(method: string, params: Record<string, unknown>) {
      const id = ++sequence
      const request = Promise.withResolvers<unknown>()
      const timeout = setTimeout(() => request.reject(new Error(`Timed out waiting for CDP ${method}`)), 12_000)
      pending.set(id, request)
      try {
        socket.send(JSON.stringify({ id, method, params }))
        return await request.promise as T
      } finally {
        pending.delete(id)
        clearTimeout(timeout)
      }
    },
  }
}
