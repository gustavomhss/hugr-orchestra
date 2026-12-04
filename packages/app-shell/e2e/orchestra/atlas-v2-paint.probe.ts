import { expect, type Page } from "@playwright/test"

type PaintTraceEvent = {
  name: string
  ts: number
  dur?: number
  pid: number
  tid: number
  args?: { data?: { frame?: string; clip?: number[] } }
}

type PaintRegion = { selector: string; left: number; top: number; right: number; bottom: number }

type PaintProbeInput = {
  name: string
  trigger?: string
  ready: string[]
  navigation?: boolean
}

// Readiness is an observable product state; browser trace Paint events supply the render clock.
// Neither Playwright round trips nor arbitrary waits/animation-frame counts define the measurement.
export async function measureAtlasPaint(page: Page, input: PaintProbeInput, action: () => Promise<void>) {
  const cdp = await page.context().newCDPSession(page)
  const frame = (await cdp.send("Page.getFrameTree")).frameTree.frame.id
  await cdp.send("Tracing.start", {
    categories: "devtools.timeline,blink.user_timing",
    transferMode: "ReturnAsStream",
  })
  const completion = new Promise<{ stream?: string }>((resolve) => cdp.once("Tracing.tracingComplete", resolve))
  let ended = false
  try {
    if (input.navigation) await page.addInitScript(installProbe, input)
    else await page.evaluate(installProbe, input)
    await action()
    await expect
      .poll(() => page.evaluate((name) => performance.getEntriesByName(`${name}:ready`).length, input.name))
      .toBe(1)
    const timing = await page.evaluate(
      (name) => ({
        start: performance.getEntriesByName(`${name}:start`)[0]?.startTime,
        ready: performance.getEntriesByName(`${name}:ready`)[0]?.startTime,
        regions: (performance.getEntriesByName(`${name}:ready`)[0] as PerformanceMark | undefined)?.detail as
          | PaintRegion[]
          | undefined,
      }),
      input.name,
    )
    // Capture confirms a rendered frame exists. Its transport/encoding time is excluded: the trace's
    // first Paint after the exact ready state determines the end, never screenshot completion.
    await page.screenshot()
    await cdp.send("Tracing.end")
    ended = true
    const { stream } = await completion
    if (!stream) throw new Error("The browser did not return its paint trace stream")
    const chunks: string[] = []
    for (;;) {
      const chunk = await cdp.send("IO.read", { handle: stream })
      chunks.push(chunk.base64Encoded ? Buffer.from(chunk.data, "base64").toString("utf8") : chunk.data)
      if (chunk.eof) break
    }
    await cdp.send("IO.close", { handle: stream })
    const trace = JSON.parse(chunks.join("")) as { traceEvents: PaintTraceEvent[] }
    const start = trace.traceEvents.find((event) => event.name === `${input.name}:start`)
    const ready = trace.traceEvents.find((event) => event.name === `${input.name}:ready`)
    if (!start || !ready || timing.ready === undefined) throw new Error(`Missing browser marks for ${input.name}`)
    const paints = trace.traceEvents
      .filter(
        (event) =>
          event.name === "Paint" &&
          event.pid === ready.pid &&
          event.tid === ready.tid &&
          event.ts >= ready.ts &&
          event.args?.data?.frame === frame,
      )
      .sort((a, b) => a.ts - b.ts)
    if (timing.regions?.length !== input.ready.length) throw new Error(`Missing visible regions for ${input.name}`)
    const regionPaints = timing.regions.map((region) => {
      const paint = paints.find((event) => {
        const clip = event.args?.data?.clip
        if (!clip || clip.length !== 8) return false
        const xs = clip.filter((_, index) => index % 2 === 0)
        const ys = clip.filter((_, index) => index % 2 === 1)
        return (
          Math.min(...xs) <= region.left + 1 &&
          Math.max(...xs) >= region.right - 1 &&
          Math.min(...ys) <= region.top + 1 &&
          Math.max(...ys) >= region.bottom - 1
        )
      })
      if (!paint) throw new Error(`No same-frame Paint covers ${input.name}'s visible ${region.selector}`)
      return { region, paint }
    })
    const paintedAt = Math.max(...regionPaints.map(({ paint }) => paint.ts + (paint.dur ?? 0)))
    return {
      name: input.name,
      milliseconds: input.navigation ? timing.ready + (paintedAt - ready.ts) / 1000 : (paintedAt - start.ts) / 1000,
      browserTiming: timing,
      trace: { frame, start, ready, regionPaints },
    }
  } finally {
    // A failed assertion may precede normal trace completion. Stop only this diagnostic trace.
    if (!ended) await cdp.send("Tracing.end").catch(() => undefined)
    // Closing a failed probe discards only its diagnostic CDP session, never the product or owner runtime.
    await cdp.detach()
  }
}

function installProbe(input: PaintProbeInput) {
  let started = false
  let done = false
  const visibleRegion = (selector: string, element: Element): PaintRegion | undefined => {
    if (!(element instanceof HTMLElement)) return
    const box = element.getBoundingClientRect()
    if (box.width <= 0 || box.height <= 0) return
    let left = Math.max(0, box.left)
    let top = Math.max(0, box.top)
    let right = Math.min(innerWidth, box.right)
    let bottom = Math.min(innerHeight, box.bottom)
    for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor)
      if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) return
      if (ancestor === element) continue
      const bounds = ancestor.getBoundingClientRect()
      if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
        left = Math.max(left, bounds.left + ancestor.clientLeft)
        right = Math.min(right, bounds.left + ancestor.clientLeft + ancestor.clientWidth)
      }
      if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
        top = Math.max(top, bounds.top + ancestor.clientTop)
        bottom = Math.min(bottom, bounds.top + ancestor.clientTop + ancestor.clientHeight)
      }
    }
    if (right - left < box.width - 2 || bottom - top < box.height - 2) return
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
    if (!hit || !element.contains(hit)) return
    return { selector, left, top, right, bottom }
  }
  const ready = () => {
    if (!started || done || document.fonts.status !== "loaded") return
    const regions = input.ready.map((selector) =>
      [...document.querySelectorAll(selector)]
        .map((element) => visibleRegion(selector, element))
        .find((value) => value !== undefined),
    )
    if (regions.some((value) => !value) || document.fonts.status !== "loaded") return
    done = true
    performance.mark(`${input.name}:ready`, { detail: regions })
    observer.disconnect()
    document.removeEventListener("scroll", ready, true)
  }
  const observer = new MutationObserver(ready)
  observer.observe(document, { attributes: true, childList: true, subtree: true, characterData: true })
  document.fonts.ready.then(ready)
  document.fonts.addEventListener("loadingdone", ready, { once: true })
  document.addEventListener("scroll", ready, true)
  const start = () => {
    started = true
    performance.mark(`${input.name}:start`)
    ready()
  }
  if (input.navigation) start()
  else
    document.addEventListener(
      "click",
      function click(event) {
        if (!(event.target instanceof Element) || !input.trigger || !event.target.closest(input.trigger)) return
        document.removeEventListener("click", click, true)
        start()
      },
      true,
    )
}
