import { createHash } from "node:crypto"
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test"

export async function captureAssistive(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(name + ".png")
  // Do not suppress motion to manufacture the evidence for the reduced-motion case.
  const bytes = await page.screenshot({ path, fullPage: false, animations: "allow", timeout: 30_000 })
  await info.attach(name, { path, contentType: "image/png" })
  return { name, sha256: createHash("sha256").update(bytes).digest("hex"), url: page.url(), animations: "allow" }
}

export async function tapMagnifiedControl(page: Page, control: Locator, name: string, receipts: Record<string, unknown>[]) {
  await expect(control).toBeEnabled({ timeout: 30_000 })
  await control.scrollIntoViewIfNeeded({ timeout: 30_000 })
  const observation = await control.evaluateHandle((element) => {
    const box = element.getBoundingClientRect()
    const viewport = { scale: visualViewport?.scale ?? 1, width: visualViewport?.width ?? innerWidth,
      height: visualViewport?.height ?? innerHeight, offsetLeft: visualViewport?.offsetLeft ?? 0,
      offsetTop: visualViewport?.offsetTop ?? 0, devicePixelRatio }
    const client = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
    const dispatch = { x: client.x - viewport.offsetLeft, y: client.y - viewport.offsetTop }
    const hit = document.elementFromPoint(client.x, client.y)
    const measurement = { control: { tag: element.tagName, name: element.getAttribute("aria-label"),
      selectedId: element.closest("[data-atlas-v2=inspector]")?.getAttribute("data-selected-id") },
      box: box.toJSON(), viewport, client, dispatch,
      screen: { x: dispatch.x * viewport.scale, y: dispatch.y * viewport.scale, origin: "visual viewport", unit: "CSS px" },
      centerInsideVisualViewport: dispatch.x > 0 && dispatch.x < viewport.width && dispatch.y > 0 && dispatch.y < viewport.height,
      hitMatchesControl: !!hit && element.contains(hit), hit: hit ? { tag: hit.tagName, class: hit.getAttribute("class") } : null }
    const events: { type: string; trusted: boolean; matchesControl: boolean; pointerType?: string;
      client: { x: number; y: number } | null; screen: { x: number; y: number } | null }[] = []
    const observe = (event: Event) => {
      const point = event instanceof TouchEvent ? event.touches[0] ?? event.changedTouches[0]
        : event instanceof MouseEvent ? event : undefined
      events.push({ type: event.type, trusted: event.isTrusted, matchesControl: event.target instanceof Node && element.contains(event.target),
        ...(event instanceof PointerEvent ? { pointerType: event.pointerType } : {}),
        client: point ? { x: point.clientX, y: point.clientY } : null,
        screen: point ? { x: point.screenX, y: point.screenY } : null })
    }
    const names = ["pointerdown", "pointerup", "pointercancel", "touchstart", "touchend", "touchcancel", "click"]
    names.forEach((event) => document.addEventListener(event, observe, { capture: true, passive: true }))
    return { measurement, events, stop() { names.forEach((event) => document.removeEventListener(event, observe, true)) } }
  })
  const receipt = { name, ...await observation.evaluate((value) => ({ ...value.measurement, events: value.events })),
    observationError: null as string | null }
  receipts.push(receipt)
  try {
    expect(receipt.viewport.scale, name + " retains native magnification").toBeGreaterThan(1)
    expect(receipt.centerInsideVisualViewport, name + " center is actually visible").toBe(true)
    expect(receipt.hitMatchesControl, name + " center hits this exact control").toBe(true)
    // Chromium dispatch coordinates are relative to the visual viewport. The
    // DOM hit-test above uses client CSS coordinates, including its offsets.
    await page.touchscreen.tap(receipt.dispatch.x, receipt.dispatch.y)
  } finally {
    if (!page.isClosed()) {
      try { receipt.events = await observation.evaluate((value) => { value.stop(); return value.events }) }
      catch (error) { receipt.observationError = String(error) }
      try { await observation.dispose() } catch (error) { receipt.observationError ??= String(error) }
    } else receipt.observationError = "Page closed before the final native-event snapshot; pre-action geometry is retained"
  }
  expect(receipt.observationError, name + " native-event receipt is available").toBeNull()
  for (const type of ["pointerdown", "touchstart", "click"]) {
    expect(receipt.events.some((event) => event.type === type && event.trusted && event.matchesControl),
      name + " receives a trusted " + type + " on the same control").toBe(true)
  }
  const contact = receipt.events.find((event) => event.type === "touchstart" && event.trusted && event.matchesControl)
  expect(contact?.client?.x, name + " native client x matches the measured target").toBeCloseTo(receipt.client.x, 1)
  expect(contact?.client?.y, name + " native client y matches the measured target").toBeCloseTo(receipt.client.y, 1)
}

export async function readableText(locator: Locator, name: string, receipts: Record<string, unknown>[]) {
  await expect(locator).toBeVisible()
  await locator.scrollIntoViewIfNeeded()
  const measurement = await locator.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const clip = { left: Math.max(0, box.left), right: Math.min(innerWidth, box.right),
      top: Math.max(0, box.top), bottom: Math.min(innerHeight, box.bottom) }
    const ancestors: Record<string, unknown>[] = []
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const rect = parent.getBoundingClientRect()
      const css = getComputedStyle(parent)
      if (/auto|scroll|hidden|clip/.test(css.overflowX)) {
        clip.left = Math.max(clip.left, rect.left)
        clip.right = Math.min(clip.right, rect.right)
      }
      if (/auto|scroll|hidden|clip/.test(css.overflowY)) {
        clip.top = Math.max(clip.top, rect.top)
        clip.bottom = Math.min(clip.bottom, rect.bottom)
      }
      ancestors.push({ tag: parent.tagName, class: parent.className,
        overflowX: css.overflowX, overflowY: css.overflowY, scrollTop: parent.scrollTop })
    }
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    const fragments: { text: string; left: number; top: number; right: number; bottom: number; uncovered: boolean }[] = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const rect of range.getClientRects()) {
        if (!rect.width || !rect.height) continue
        const hit = document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2)
        fragments.push({ text: node.textContent, left: rect.left, top: rect.top,
          right: rect.right, bottom: rect.bottom, uncovered: !!hit && element.contains(hit) })
      }
    }
    return {
      text: element.textContent, box: box.toJSON(), clip, ancestors, fragments,
      maxClippedCssPx: Math.max(0, ...fragments.flatMap((rect) => [
        clip.left - rect.left, rect.right - clip.right, clip.top - rect.top, rect.bottom - clip.bottom,
      ])),
      internalOverflowX: Math.max(0, element.scrollWidth - element.clientWidth),
      internalOverflowY: Math.max(0, element.scrollHeight - element.clientHeight),
      typography: { fontSize: parseFloat(style.fontSize), lineHeight: parseFloat(style.lineHeight),
        letterSpacing: parseFloat(style.letterSpacing), wordSpacing: parseFloat(style.wordSpacing),
        marginBlockEnd: parseFloat(style.marginBlockEnd) },
    }
  })
  receipts.push({ name, ...measurement })
  expect(measurement.fragments.length, name + " exposes rendered text").toBeGreaterThan(0)
  expect(measurement.maxClippedCssPx, name + " text fits its own box and ancestor clips").toBeLessThanOrEqual(1)
  expect(measurement.internalOverflowX, name + " has no hidden horizontal content").toBeLessThanOrEqual(1)
  expect(measurement.internalOverflowY, name + " has no hidden vertical content").toBeLessThanOrEqual(1)
  expect(measurement.fragments.every((fragment) => fragment.uncovered), name + " text is not covered by another surface").toBe(true)
  return measurement
}

export function cameraState(canvas: Locator) {
  return canvas.evaluate((element) => {
    const canvas = element as HTMLElement
    return { camera: { x: Number(canvas.dataset.cameraX), y: Number(canvas.dataset.cameraY), k: Number(canvas.dataset.cameraK) },
      pageScale: visualViewport?.scale ?? 1, touchAction: getComputedStyle(canvas).touchAction,
      maxTouchPoints: navigator.maxTouchPoints, coarse: matchMedia("(pointer: coarse)").matches,
      viewport: { width: innerWidth, height: innerHeight, visualWidth: visualViewport?.width,
        visualHeight: visualViewport?.height, offsetLeft: visualViewport?.offsetLeft, offsetTop: visualViewport?.offsetTop } }
  })
}

export function observeObjectFocusReturn(canvas: Locator, objectId: string, label: string) {
  return canvas.evaluateHandle((element, { id, label }) => {
    const explorer = element.closest<HTMLElement>('[data-atlas-v2="explorer"]')
    const describe = (target: Element | null) => {
      if (!target) return null
      const style = getComputedStyle(target)
      return { tag: target.tagName, class: target.getAttribute("class"), name: target.getAttribute("aria-label"),
        nodeId: target.closest("[data-node-id]")?.getAttribute("data-node-id"), connected: target.isConnected,
        inert: !!target.closest("[inert]"), box: target.getBoundingClientRect().toJSON(),
        clientWidth: target.clientWidth, clientHeight: target.clientHeight,
        clientLeft: target.clientLeft, clientTop: target.clientTop,
        scrollTop: target.scrollTop, scrollLeft: target.scrollLeft,
        overflowX: style.overflowX, overflowY: style.overflowY,
        display: style.display, visibility: style.visibility }
    }
    const snapshot = (phase: string, event?: Event) => {
      const viewport = explorer?.querySelector<HTMLElement>(".atv-canvas-scroll") ?? null
      const button = viewport?.querySelector<HTMLElement>(`article[data-node-id="${CSS.escape(id)}"] button.atv-node-select`) ?? null
      const box = button?.getBoundingClientRect()
      const title = button?.querySelector(".atv-node-title strong")
      const titleRange = document.createRange()
      if (title) titleRange.selectNodeContents(title)
      const titleRects = title ? Array.from(titleRange.getClientRects(), (rect) => rect.toJSON()) : []
      const clippingAncestors: ReturnType<typeof describe>[] = []
      for (let parent = button?.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent)
        if (parent === viewport || parent.hasAttribute("inert") || /auto|scroll|hidden|clip/.test(style.overflowX + " " + style.overflowY))
          clippingAncestors.push(describe(parent))
      }
      const visual = { left: visualViewport?.offsetLeft ?? 0, top: visualViewport?.offsetTop ?? 0,
        width: visualViewport?.width ?? innerWidth, height: visualViewport?.height ?? innerHeight }
      const hits = box?.width && box.height ? [
        { name: "center", x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 },
        { name: "left", x: box.left + Math.min(2, box.width / 2), y: (box.top + box.bottom) / 2 },
        { name: "right", x: box.right - Math.min(2, box.width / 2), y: (box.top + box.bottom) / 2 },
        { name: "top", x: (box.left + box.right) / 2, y: box.top + Math.min(2, box.height / 2) },
        { name: "bottom", x: (box.left + box.right) / 2, y: box.bottom - Math.min(2, box.height / 2) },
      ].map((point) => {
        const hit = document.elementFromPoint(point.x, point.y)
        return { ...point, hit: describe(hit), matchesDesired: !!hit && !!button?.contains(hit),
          insideVisualViewport: point.x >= visual.left && point.x <= visual.left + visual.width
            && point.y >= visual.top && point.y <= visual.top + visual.height }
      }) : []
      const overlays = Array.from(explorer?.querySelectorAll<HTMLElement>(
        ".atv-explorer-bar, .atv-map-toolbar, .atv-map-pagination, .atv-map-controls, .atv-map-camera, .atv-map-footer, .atv-inspector, .atv-reader-entry:focus-visible, .atv-map-guide[open] .atv-map-guide-content",
      ) ?? [], (overlay) => {
        const rect = overlay.getBoundingClientRect()
        return { ...describe(overlay), containsDesired: !!button && overlay.contains(button),
          overlapsDesired: !!box && rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top }
      })
      return { phase, observedAt: performance.now(), eventTimeStamp: event?.timeStamp, trusted: event?.isTrusted,
        target: describe(event?.target instanceof Element ? event.target : null), active: describe(document.activeElement),
        desired: describe(button), title: title?.textContent, titleRects,
        viewport: describe(viewport), clippingAncestors, hits, overlays,
        presentation: explorer?.dataset.presentation, readingLayout: explorer?.dataset.readingLayout,
        ready: viewport?.dataset.ready, inspectorPresent: !!explorer?.querySelector('[data-atlas-v2="inspector"]'),
        window: { width: innerWidth, height: innerHeight, scale: visualViewport?.scale, visual } }
    }
    const samples = [snapshot("before " + label + " reader close")]
    const observe = (event: Event) => samples.push(snapshot("focusin", event))
    // Record the destination after the product selects it. This listener only
    // reads geometry; it does not focus, scroll, cancel events or wait for layout.
    document.addEventListener("focusin", observe, { capture: true, passive: true })
    return { stop() {
      document.removeEventListener("focusin", observe, true)
      samples.push(snapshot("after " + label + " return assertion"))
      return samples
    } }
  }, { id: objectId, label })
}

export function observeTouchInput(page: Page) {
  return page.evaluateHandle(() => {
    const describe = (target: EventTarget | null | undefined) => {
      if (target === window) return { tag: "WINDOW" }
      if (target === document) return { tag: "DOCUMENT" }
      if (!(target instanceof Element)) return { tag: target instanceof Node ? target.nodeName : null }
      return { tag: target.tagName, id: target.id, class: target.getAttribute("class"),
        name: target.getAttribute("aria-label"), nodeId: target.getAttribute("data-node-id") }
    }
    const records = new Map<Event, { id: number; target: ReturnType<typeof describe>;
      closestButton: ReturnType<typeof describe> & { text?: string }; composedPath: ReturnType<typeof describe>[];
      targetElement: Element | null; pathElements: Element[] }>()
    const pointers = new Set<number>()
    const snapshot = (event: Event, stage: string) => {
      let record = records.get(event)
      if (!record) {
        const target = event.target instanceof Element ? event.target : null
        const button = target?.closest("button,[role=button]") ?? null
        const path = event.composedPath()
        record = { id: records.size + 1, target: describe(event.target),
          closestButton: { ...describe(button), ...(button ? { text: button.textContent?.trim().slice(0, 180) } : {}) },
          composedPath: path.map(describe), targetElement: target, pathElements: path.filter((item): item is Element => item instanceof Element) }
        records.set(event, record)
      }
      const details = record
      if (event instanceof PointerEvent) pointers.add(event.pointerId)
      const viewport = document.querySelector(".atv-canvas-scroll")
      const contact = event instanceof TouchEvent ? event.touches[0] ?? event.changedTouches[0]
        : event instanceof MouseEvent ? event : undefined
      return { eventId: details.id, stage, type: event.type, trusted: event.isTrusted, timeStamp: event.timeStamp,
        observedAt: performance.now(), timeOrigin: performance.timeOrigin, eventPhase: event.eventPhase,
        defaultPrevented: event.defaultPrevented, cancelBubble: event.cancelBubble, cancelable: event.cancelable,
        target: details.target, closestButton: details.closestButton, composedPath: details.composedPath,
        client: contact ? { x: contact.clientX, y: contact.clientY } : null,
        screen: contact ? { x: contact.screenX, y: contact.screenY } : null,
        ...(event instanceof PointerEvent ? { pointerType: event.pointerType, pointerId: event.pointerId, isPrimary: event.isPrimary } : {}),
        ...(event instanceof TouchEvent ? { touches: Array.from(event.touches, (touch) => ({ id: touch.identifier, x: touch.clientX, y: touch.clientY })),
          changedTouches: Array.from(event.changedTouches, (touch) => ({ id: touch.identifier, x: touch.clientX, y: touch.clientY })) } : {}),
        pointerCapture: [...pointers].map((pointerId) => ({ pointerId,
          viewport: viewport?.hasPointerCapture(pointerId) ?? false,
          target: details.targetElement?.hasPointerCapture(pointerId) ?? false,
          pathHolders: details.pathElements.filter((element) => element.hasPointerCapture(pointerId)).map(describe) })) }
    }
    const events: ReturnType<typeof snapshot>[] = []
    const microtaskScheduled = new WeakSet<Event>()
    const names = ["pointerdown", "pointermove", "pointerup", "pointercancel", "gotpointercapture", "lostpointercapture",
      "touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mouseup", "click", "focusin"]
    const listeners = [
      { target: window, capture: true, stage: "window-capture" },
      { target: document, capture: true, stage: "document-capture" },
      { target: document, capture: false, stage: "document-bubble" },
      { target: window, capture: false, stage: "window-bubble" },
    ].map((entry) => ({ ...entry, observe(event: Event) {
      events.push(snapshot(event, entry.stage))
      if (microtaskScheduled.has(event)) return
      microtaskScheduled.add(event)
      queueMicrotask(() => events.push(snapshot(event, "microtask")))
    } }))
    for (const listener of listeners) for (const name of names)
      listener.target.addEventListener(name, listener.observe, { capture: listener.capture, passive: true })
    return { events,
      // Reading after an action also preserves the final flags if Chromium ran
      // the microtask between listeners. No layout measurement or state mutation.
      read() { return [...events, ...[...records.keys()].map((event) => snapshot(event, "checkpoint-final"))] },
      stop() { for (const listener of listeners) for (const name of names)
        listener.target.removeEventListener(name, listener.observe, listener.capture) },
    }
  })
}

export function blankGestureArea(canvas: Locator) {
  return canvas.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const left = Math.max(0, box.left)
    const right = Math.min(innerWidth, box.right)
    const top = Math.max(0, box.top)
    const bottom = Math.min(innerHeight, box.bottom)
    const excluded = "button,a,input,textarea,select,summary,[role=button],.atv-node,.atv-inspector,.atv-explorer-bar,.atv-map-pagination,.atv-map-controls,.atv-map-footer"
    for (const fy of [0.95, 0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25, 0.15, 0.05]) {
      for (const fx of [0.5, 0.4, 0.6]) {
        const point = { x: left + (right - left) * fx, y: top + (bottom - top) * fy }
        if (point.x - 85 < left || point.x + 85 > right || point.y - 10 < top || point.y + 10 > bottom) continue
        // The initial contact starts on background; subsequent contact travel is
        // allowed to cross content, just as a real pan/pinch does after capture.
        const blank = [-24, 0, 24].every((dx) => {
          const hit = document.elementFromPoint(point.x + dx, point.y)
          return hit && element.contains(hit) && !hit.closest(excluded)
        })
        if (blank) return { ...point, area: { left, right, top, bottom } }
      }
    }
    throw new Error("No unobscured blank map area can receive the declared touch gesture")
  })
}

export function observeMotion(workspace: Locator) {
  return workspace.evaluateHandle((root) => {
    const events: Record<string, unknown>[] = []
    const samples: Record<string, unknown>[] = []
    const violations: Record<string, unknown>[] = []
    const geometric = /^(transform|translate|rotate|scale|width|height|top|left|right|bottom|inset.*|margin.*|padding.*|.*[Hh]eight|.*[Ww]idth|flex-[Bb]asis|grid-[Tt]emplate.*)$/
    const animations = () => root.getAnimations({ subtree: true }).map((animation) => {
      const effect = animation.effect
      const frames = effect instanceof KeyframeEffect ? effect.getKeyframes() : []
      const properties = [...new Set(frames.flatMap((frame) => Object.keys(frame)))].filter((key) =>
        geometric.test(key) && new Set(frames.map((frame) => frame[key])).size > 1,
      )
      return { id: animation.id, playState: animation.playState, properties,
        timing: effect?.getComputedTiming(), frames,
        target: effect instanceof KeyframeEffect && effect.target instanceof Element
          ? { tag: effect.target.tagName, class: effect.target.className } : null }
    })
    const observe = (event: Event) => {
      if (!(event.target instanceof Element)) return
      const css = getComputedStyle(event.target)
      const property = event instanceof TransitionEvent ? event.propertyName : null
      const duration = Math.max(...css.transitionDuration.split(",").map((value) =>
        parseFloat(value) * (value.trim().endsWith("ms") ? 1 : 1000)), 0)
      const active = animations()
      const entry = { type: event.type, trusted: event.isTrusted, property,
        animationName: event instanceof AnimationEvent ? event.animationName : null,
        geometricTransition: !!property && geometric.test(property) && duration > 1,
        transitionProperty: css.transitionProperty, transitionDuration: css.transitionDuration,
        animationDuration: css.animationDuration, tag: event.target.tagName, class: event.target.className,
        animations: active }
      events.push(entry)
      if (entry.geometricTransition) violations.push(entry)
      violations.push(...active.filter((animation) => animation.properties.length > 0 &&
        typeof animation.timing?.duration === "number" && animation.timing.duration > 1))
    }
    root.addEventListener("transitionrun", observe, true)
    root.addEventListener("animationstart", observe, true)
    return { events, samples, violations,
      sample(phase: string) {
        const active = animations()
        samples.push({ phase, reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          animations: active, scrollBehavior: getComputedStyle(root).scrollBehavior })
        violations.push(...active.filter((animation) => animation.properties.length > 0 &&
          typeof animation.timing?.duration === "number" && animation.timing.duration > 1))
      },
      stop() { root.removeEventListener("transitionrun", observe, true); root.removeEventListener("animationstart", observe, true) } }
  })
}
