import { createHash } from "node:crypto"
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test"

export async function captureAssistive(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(name + ".png")
  // Do not suppress motion to manufacture the evidence for the reduced-motion case.
  const bytes = await page.screenshot({ path, fullPage: false, animations: "allow" })
  await info.attach(name, { path, contentType: "image/png" })
  return { name, sha256: createHash("sha256").update(bytes).digest("hex"), url: page.url(), animations: "allow" }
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
      viewport: { width: innerWidth, height: innerHeight, visualWidth: visualViewport?.width,
        visualHeight: visualViewport?.height, offsetLeft: visualViewport?.offsetLeft, offsetTop: visualViewport?.offsetTop } }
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
