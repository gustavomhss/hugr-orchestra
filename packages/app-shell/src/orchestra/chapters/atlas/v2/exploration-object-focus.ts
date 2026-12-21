type Bounds = { left: number; top: number; right: number; bottom: number }

function intersects(a: Bounds, b: Bounds) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

// Screen-space collision resolution, independent of world coordinates. The
// nearest feasible rectangle boundary is sufficient for an axis-aligned
// arrangement; testing combinations also handles two intersecting blockers.
export function minimumObjectPan(bounds: Bounds, clip: Bounds, obstacles: readonly Bounds[], gap = 4) {
  if (!obstacles.some((obstacle) => intersects(bounds, obstacle))) return
  const blocked = obstacles.map((box) => ({
    left: box.left - gap, top: box.top - gap, right: box.right + gap, bottom: box.bottom + gap,
  }))
  const xs = [0, clip.left - bounds.left, clip.right - bounds.right,
    ...blocked.flatMap((box) => [box.left - bounds.right, box.right - bounds.left])]
  const ys = [0, clip.top - bounds.top, clip.bottom - bounds.bottom,
    ...blocked.flatMap((box) => [box.top - bounds.bottom, box.bottom - bounds.top])]
  const candidates = xs.flatMap((x) => ys.map((y) => ({ x, y }))).filter(({ x, y }) => {
    const moved = { left: bounds.left + x, right: bounds.right + x, top: bounds.top + y, bottom: bounds.bottom + y }
    return moved.left >= clip.left && moved.right <= clip.right &&
      moved.top >= clip.top && moved.bottom <= clip.bottom &&
      !blocked.some((box) => intersects(moved, box))
  })
  return candidates.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y) ||
    Math.abs(a.x) - Math.abs(b.x) || a.x - b.x || a.y - b.y)[0]
}

export function objectButtonClip(element: HTMLElement, viewport: HTMLElement | undefined) {
  const clip = { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight }
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent)
    const box = parent.getBoundingClientRect()
    const sx = box.width / (parent.offsetWidth || box.width || 1)
    const sy = box.height / (parent.offsetHeight || box.height || 1)
    if (parent === viewport || /auto|scroll|hidden|clip/.test(style.overflowX)) {
      const left = box.left + parent.clientLeft * sx
      clip.left = Math.max(clip.left, left)
      clip.right = Math.min(clip.right, left + parent.clientWidth * sx)
    }
    if (parent === viewport || /auto|scroll|hidden|clip/.test(style.overflowY)) {
      const top = box.top + parent.clientTop * sy
      clip.top = Math.max(clip.top, top)
      clip.bottom = Math.min(clip.bottom, top + parent.clientHeight * sy)
    }
  }
  return clip
}

export function objectButtonObstacles(element: HTMLElement, root: HTMLElement | undefined) {
  const overlays = root?.querySelectorAll<HTMLElement>(".atv-explorer-bar, .atv-map-toolbar, .atv-map-pagination, .atv-map-controls, .atv-map-camera, .atv-map-footer, .atv-inspector, .atv-reader-entry:focus-visible, .atv-map-guide[open] .atv-map-guide-content") ?? []
  return Array.from(overlays).flatMap((overlay) => {
    if (overlay.contains(element)) return []
    const box = overlay.getBoundingClientRect()
    const style = getComputedStyle(overlay)
    return box.width && box.height && style.visibility !== "hidden" && Number(style.opacity) !== 0 ? [box] : []
  })
}

export function exposedObjectButton(element: HTMLElement, bounds: DOMRect, viewport: HTMLElement | undefined, root: HTMLElement | undefined) {
  const clip = objectButtonClip(element, viewport)
  if (bounds.left < clip.left - 1 || bounds.right > clip.right + 1 ||
    bounds.top < clip.top - 1 || bounds.bottom > clip.bottom + 1) return false
  if (objectButtonObstacles(element, root).some((box) => intersects(bounds, box))) return false
  const x = (bounds.left + bounds.right) / 2
  const y = (bounds.top + bounds.bottom) / 2
  const dx = Math.min(2, bounds.width / 2)
  const dy = Math.min(2, bounds.height / 2)
  return ([[x, y], [bounds.left + dx, y], [bounds.right - dx, y], [x, bounds.top + dy], [x, bounds.bottom - dy]] as const)
    .every(([x, y]) => element.contains(document.elementFromPoint(x, y)))
}
