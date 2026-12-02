import { describe, expect, test } from "bun:test"
import {
  bounds,
  centerOn,
  contains,
  DRAWER,
  dropPosition,
  edgePath,
  fitView,
  groupRect,
  initialView,
  intersects,
  LABEL_WIDTH,
  minimapPoint,
  MIN_ZOOM,
  neighbour,
  NODE,
  nudge,
  popupAt,
  portY,
  rounded,
  snap,
  snapCanvas,
  stubLine,
  toCanvas,
  toDocument,
  toWorld,
  viewInset,
  wheelFactor,
  zoomAt,
} from "./geometry"

describe("document projection", () => {
  test("legacy workflow spacing leaves distinct labels and a forward wire between the larger tiles", () => {
    const first = toCanvas({ x: 240, y: 132 })
    const next = toCanvas({ x: 376, y: 132 })
    expect(next.x - first.x).toBeGreaterThan(LABEL_WIDTH)
    expect(edgePath({ from: first, to: next, port: 0, outputs: 1 }).back).toBe(false)
    expect(toDocument(first)).toEqual({ x: 240, y: 132 })
    expect(toDocument(next)).toEqual({ x: 376, y: 132 })
  })

  test("legacy hook branches leave room for the tile and its external name and subtitle", () => {
    const upper = toCanvas({ x: 420, y: 200 })
    const lower = toCanvas({ x: 420, y: 290 })
    expect(lower.y - upper.y).toBeGreaterThan(NODE + 12 + 40 + 3 + 18)
    expect(toDocument(toCanvas({ x: -144, y: -80 }))).toEqual({ x: -144, y: -80 })
  })

  test("dragging snaps in document space and round-trips to the same visible position", () => {
    const start = toCanvas({ x: 240, y: 240 })
    const moved = snapCanvas({ x: start.x + 93, y: start.y + 43 })
    expect(toDocument(moved)).toEqual({ x: 296, y: 264 })
    expect(toCanvas(toDocument(moved))).toEqual(moved)
  })

  test("catalog drop centres the tile under the pointer after zoom, pan and document-grid snapping", () => {
    const view = { k: 0.85, x: -127, y: 63 }
    const pointer = { x: 431, y: 339 }
    const placed = toCanvas(dropPosition(toWorld(view, pointer.x, pointer.y)))
    expect(Math.abs(view.x + (placed.x + NODE / 2) * view.k - pointer.x)).toBeLessThan(8)
    expect(Math.abs(view.y + (placed.y + NODE / 2) * view.k - pointer.y)).toBeLessThan(8)
    const document = toDocument(placed)
    expect(document.x % 8).toBe(0)
    expect(document.y % 8).toBe(0)
  })
})

describe("ports and groups", () => {
  test("ports sit on the vertical centre, or at one third and two thirds for two outputs", () => {
    expect(portY({ x: 0, y: 100 }, 0, 1)).toBe(100 + NODE / 2)
    expect(portY({ x: 0, y: 100 }, 0, 2)).toBe(100 + NODE / 3)
    expect(portY({ x: 0, y: 100 }, 1, 2)).toBe(100 + (NODE * 2) / 3)
  })

  test("a phase box leaves room for its header above and the labels below", () => {
    expect(groupRect([])).toBeUndefined()
    expect(
      groupRect([
        { x: 240, y: 132 },
        { x: 376, y: 132 },
      ]),
    ).toEqual({ x: 196, y: 44, w: 136 + NODE + 88, h: NODE + 172 })
  })

  test("a Context label above the tile clears the phase header and remains in Fit bounds", () => {
    const nodes = [{ x: 240, y: 132 }, { x: 240, y: 364 }]
    const group = groupRect(nodes, 132)!
    expect(group.y + 44 + 8).toBeLessThanOrEqual(nodes[0].y - 75)
    expect(contains(bounds(nodes, [group]), group)).toBe(true)
  })

  test("snaps to the 8px grid", () => {
    expect([snap(3), snap(4), snap(-5), snap(130)]).toEqual([0, 8, -8, 128])
  })
})

describe("wires", () => {
  test("a forward wire is one S-curve from the output port to the input port", () => {
    const path = edgePath({ from: { x: 0, y: 0 }, to: { x: 200, y: 40 }, port: 0, outputs: 1 })
    expect(path.back).toBe(false)
    expect(path.d).toBe(`M${NODE} 52 C152 52 152 92 200 92`)
    expect([path.mx, path.my]).toEqual([(NODE + 200) / 2, 72])
  })

  test("a wire into the next row runs through the gap between the two phase boxes", () => {
    const fromGroup = groupRect([{ x: 1100, y: 132 }])!
    const toGroup = groupRect([{ x: 240, y: 612 }])!
    const path = edgePath({
      from: { x: 1100, y: 132 },
      to: { x: 240, y: 612 },
      port: 0,
      outputs: 1,
      fromGroup,
      toGroup,
    })
    expect(path.back).toBe(true)
    expect(path.my).toBe((fromGroup.y + fromGroup.h + toGroup.y) / 2)
    expect(path.d.startsWith(`M${1100 + NODE} ${132 + NODE / 2} L`)).toBe(true)
    expect(path.d.endsWith(`L240 ${612 + NODE / 2}`)).toBe(true)
    // The return route leaves right of the source box and enters left of the target box.
    expect(path.d).toContain(`${fromGroup.x + fromGroup.w + 12}`)
    expect(path.d).toContain(`${toGroup.x - 12}`)
  })

  test("midpoint arrows follow forward curves and keep their direction on a return route", () => {
    const level = edgePath({ from: { x: 0, y: 0 }, to: { x: 320, y: 0 }, port: 0, outputs: 1 })
    const lower = edgePath({ from: { x: 0, y: 0 }, to: { x: 320, y: 180 }, port: 0, outputs: 1 })
    const upper = edgePath({ from: { x: 0, y: 180 }, to: { x: 320, y: 0 }, port: 0, outputs: 1 })
    const back = edgePath({ from: { x: 320, y: 0 }, to: { x: 0, y: 320 }, port: 0, outputs: 1 })
    expect(level.angle).toBe(0)
    expect(lower.angle).toBeGreaterThan(0)
    expect(lower.angle).toBeLessThan(90)
    expect(upper.angle).toBe(-lower.angle)
    expect(back.angle).toBe(180)
  })

  test("a Context above its receiver keeps a real vertical connection between the bottom and top ports", () => {
    const path = edgePath({
      from: { x: 200, y: 0 },
      to: { x: 200, y: 240 },
      port: 0,
      outputs: 1,
      vertical: true,
      fromBottom: true,
    })
    expect(path.d).toBe(`M252 ${NODE} C252 172 252 172 252 240`)
    expect([path.mx, path.my, path.angle, path.back]).toEqual([252, 172, 90, false])
  })

  test("a Context outside its receiving phase reaches the left input without crossing the phase header", () => {
    const from = toCanvas({ x: 240, y: 132 })
    const to = toCanvas({ x: 240, y: 248 })
    const group = groupRect([to, toCanvas({ x: 408, y: 248 })])!
    const path = edgePath({ from, to, port: 0, outputs: 1, fromBottom: true, toGroup: group })
    // The upper bend is above the header; the long vertical section is outside the phase's left border.
    expect(path.d).toBe(
      "M472 368 L472 380 Q472 392 460 392 L380 392 Q364 392 364 408 L364 532 Q364 548 380 548 L420 548",
    )
    expect(path.mx).toBeLessThan(group.x)
    expect([path.my, path.angle]).toEqual([470, 90])
    expect(contains(bounds([from, to], [group]), { x: path.mx, y: path.my })).toBe(true)
  })

  test("moving an external Context near the header keeps its output and the target port attached", () => {
    const from = { x: 420, y: 288 }
    const to = { x: 434, y: 496 }
    const group = groupRect([to])!
    const path = edgePath({ from, to, port: 0, outputs: 1, fromBottom: true, toGroup: group })
    // With only 16px above the header, the connection turns immediately and continues through the side corridor.
    expect(path.d.startsWith("M472 392 L472 392 Q472 392 472 392")).toBe(true)
    expect(path.d.endsWith("L434 548")).toBe(true)
    expect(path.mx).toBeLessThan(group.x)
    expect(path.angle).toBe(90)
  })

  test("rounded corners never exceed half of either adjacent segment", () => {
    expect(
      rounded(
        [
          [0, 0],
          [4, 0],
          [4, 10],
        ],
        10,
      ),
    ).toBe("M0 0 L2 0 Q4 0 4 2 L4 10")
  })
})

describe("view", () => {
  test("fit centres the content inside the free area and never zooms past 100%", () => {
    const view = fitView(
      { x: 0, y: 0, w: 200, h: 100 },
      { w: 1000, h: 800 },
      { left: 30, top: 64, right: 30, bottom: 126 },
    )
    expect(view.k).toBe(1)
    expect(view.x).toBe(30 + (940 - 200) / 2)
    expect(view.y).toBe(64 + (610 - 100) / 2)
    const tight = fitView(
      { x: 100, y: 0, w: 4000, h: 1000 },
      { w: 1000, h: 800 },
      { left: 0, top: 0, right: 0, bottom: 0 },
    )
    expect(tight.k).toBe(0.25)
    expect(tight.x + 100 * tight.k).toBeGreaterThanOrEqual(0)
    expect(tight.x + 4100 * tight.k).toBeLessThanOrEqual(1000)
  })

  test("a wide six-node document opens at a readable scale instead of forcing an overview", () => {
    const nodes = [16, 240, 464, 688, 912, 1136].map((x) => toCanvas({ x, y: 240 }))
    const content = bounds(nodes)
    const viewport = { w: 1100, h: 750 }
    const inset = viewInset(false, false)
    const view = initialView(content, nodes[0], viewport, inset)
    expect(view.k).toBe(0.85)
    expect(view.k).toBeGreaterThan(fitView(content, viewport, inset).k)
  })

  test("a compact document keeps the complete overview when it fits at a readable scale", () => {
    const content = { x: 0, y: 0, w: 1000, h: 280 }
    const viewport = { w: 1000, h: 750 }
    const inset = viewInset(false, false)
    const view = initialView(content, { x: 64, y: 96 }, viewport, inset)
    expect(view).toEqual(fitView(content, viewport, inset))
    expect(view.k).toBeGreaterThanOrEqual(0.85)
  })

  test("an extensive graph opens at its entry without shrinking every tile to overview size", () => {
    const entry = { x: 300, y: 480 }
    const content = { x: 236, y: 384, w: 4000, h: 1800 }
    const viewport = { w: 1100, h: 750 }
    const inset = viewInset(false, false)
    const view = initialView(content, entry, viewport, inset)
    expect(view.k).toBe(0.85)
    expect(view.k).toBeGreaterThan(fitView(content, viewport, inset).k)
    expect(view.x + entry.x * view.k).toBeGreaterThanOrEqual(inset.left)
    expect(view.y + (entry.y + NODE) * view.k).toBeLessThanOrEqual(viewport.h - inset.bottom)
    // The entry and its external label share the vertical centre of the unobscured area.
    expect(view.y + (entry.y + (NODE + 88) / 2) * view.k).toBeCloseTo(
      inset.top + (viewport.h - inset.top - inset.bottom) / 2,
    )
  })

  test("the entry remains fully visible when the viewport is too short for the normal initial scale", () => {
    const entry = { x: 300, y: 480 }
    const viewport = { w: 1280, h: 220 }
    const inset = viewInset(false, false)
    const view = initialView({ x: 236, y: 384, w: 4000, h: 1800 }, entry, viewport, inset)
    expect(view.k).toBeLessThan(0.85)
    expect(view.y + entry.y * view.k).toBeGreaterThanOrEqual(inset.top)
    expect(view.y + (entry.y + NODE) * view.k).toBeLessThanOrEqual(viewport.h - inset.bottom)
  })

  test("the minimum zoom remains 10% when the reserved overlays leave less room than one tile", () => {
    const entry = { x: 300, y: 480 }
    const viewport = { w: 1280, h: 200 }
    const inset = viewInset(false, false)
    const view = initialView({ x: 236, y: 384, w: 4000, h: 1800 }, entry, viewport, inset)
    expect(viewport.h - inset.top - inset.bottom).toBeLessThan(NODE * MIN_ZOOM)
    expect(view.k).toBe(MIN_ZOOM)
    // The tile remains in the canvas, but a 10px reserved region cannot contain a 104px tile at the minimum zoom.
    expect(view.y + entry.y * view.k).toBe(inset.top)
    expect(view.y + (entry.y + NODE) * view.k).toBeGreaterThan(viewport.h - inset.bottom)
    expect(view.y + (entry.y + NODE) * view.k).toBeLessThan(viewport.h)
  })

  test("zoom keeps the point under the cursor fixed and clamps between 10% and 200%", () => {
    const view = { k: 1, x: 10, y: 20 }
    const zoomed = zoomAt(view, 2, 110, 120)
    expect(zoomed.k).toBe(2)
    expect(toWorld(zoomed, 110, 120)).toEqual(toWorld(view, 110, 120))
    expect(zoomAt(view, 100, 0, 0).k).toBe(2)
    expect(zoomAt(view, 0.01, 0, 0).k).toBe(0.1)
  })

  test("centring puts the node's middle in the middle of the viewport", () => {
    const view = centerOn({ k: 0.5, x: 0, y: 0 }, { x: 100, y: 200 }, { w: 800, h: 600 })
    expect(view.x + (100 + NODE / 2) * 0.5).toBe(400)
    expect(view.y + (200 + NODE / 2) * 0.5).toBe(300)
  })

  test("content bounds cover labels below and headers above", () => {
    expect(bounds([])).toEqual({ x: 0, y: 0, w: 400, h: 300 })
    expect(bounds([{ x: 100, y: 100 }])).toEqual({ x: 36, y: 4, w: 64 + NODE + 88, h: 96 + NODE + 88 })
  })

  test("Fit includes phase boxes, external labels and the final add-step stub", () => {
    const nodes = [
      { x: 300, y: 480 },
      { x: 580, y: 480 },
    ]
    const content = bounds(nodes)
    const group = groupRect(nodes)!
    expect(contains(content, group)).toBe(true)
    expect(contains(content, { x: group.x + group.w, y: group.y + group.h })).toBe(true)
    for (const outputs of [1, 2]) {
      expect(
        contains(content, { x: nodes[1].x + NODE + 6 + stubLine(outputs) + 28, y: portY(nodes[1], 0, outputs) }),
      ).toBe(true)
    }
    expect(contains(content, { x: nodes[1].x + NODE / 2 + LABEL_WIDTH / 2, y: nodes[1].y + 169 })).toBe(true)
  })

  test("a minimap click maps back to the world point under it", () => {
    const box = { x: 0, y: 0, w: 1000, h: 500 }
    expect(minimapPoint(box, { w: 200, h: 100 }, { x: 100, y: 50 })).toEqual({ x: 500, y: 250 })
    // Letterboxed: a taller minimap centres the content vertically.
    expect(minimapPoint(box, { w: 200, h: 200 }, { x: 0, y: 50 })).toEqual({ x: 0, y: 0 })
  })

  test("box selection includes nodes that touch the box", () => {
    expect(intersects({ x: 0, y: 0 }, { x: 50, y: 50, w: 10, h: 10 })).toBe(true)
    expect(intersects({ x: 0, y: 0 }, { x: NODE, y: 0, w: 10, h: 10 })).toBe(false)
  })

  test("the add drawer's room is reserved on the side where the drawer is", () => {
    expect(viewInset(false, false)).toEqual({ left: 30, top: 64, right: 30, bottom: 126 })
    expect(viewInset(true, false)).toEqual({ left: 30, top: 64, right: 30 + DRAWER, bottom: 126 })
    // In a right-to-left UI the drawer is on the left, and so is the reserve.
    expect(viewInset(true, true)).toEqual({ left: 30 + DRAWER, top: 64, right: 30, bottom: 126 })
  })

  test("centring in what a left-hand drawer leaves free starts after the drawer", () => {
    const view = centerOn({ k: 1, x: 0, y: 0 }, { x: 100, y: 200 }, { x: DRAWER, w: 800 - DRAWER, h: 600 })
    expect(view.x + 100 + NODE / 2).toBe(DRAWER + (800 - DRAWER) / 2)
  })

  test("one wheel event zooms by at most 10%, however far the wheel turned", () => {
    expect(wheelFactor(100)).toBe(0.9)
    expect(wheelFactor(-100)).toBe(1.1)
    expect(wheelFactor(0)).toBe(1)
    expect(wheelFactor(4)).toBeCloseTo(Math.exp(-0.04), 10)
    expect(zoomAt({ k: 1, x: 0, y: 0 }, wheelFactor(-1000), 0, 0).k).toBeCloseTo(1.1, 10)
  })

  test("a span moves just far enough to sit inside the room, or lines up its start when it is wider", () => {
    expect(nudge(10, 50, 0, 100)).toBe(0)
    expect(nudge(-20, 20, 0, 100)).toBe(20)
    expect(nudge(80, 130, 0, 100)).toBe(-30)
    expect(nudge(-50, 300, 0, 100)).toBe(50)
    expect(contains({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 5 })).toBe(true)
    expect(contains({ x: 0, y: 0, w: 10, h: 10 }, { x: 11, y: 5 })).toBe(false)
  })
})

describe("popups", () => {
  const area = { w: 1000, h: 600 }
  const size = { w: 200, h: 150 }

  test("a popup opens below its button, or above it when there is no room below", () => {
    expect(popupAt({ x: 100, top: 20, bottom: 50 }, size, area)).toEqual({ x: 100, y: 56 })
    expect(popupAt({ x: 100, top: 540, bottom: 570 }, size, area)).toEqual({ x: 100, y: 384 })
  })

  test("a popup that fits neither way is pinned inside the window, and never leaves it sideways", () => {
    expect(popupAt({ x: 100, top: 200, bottom: 230 }, { w: 200, h: 560 }, area)).toEqual({ x: 100, y: 32 })
    expect(popupAt({ x: 950, top: 20, bottom: 50 }, size, area).x).toBe(792)
    expect(popupAt({ x: -40, top: 20, bottom: 50 }, size, area).x).toBe(8)
  })
})

describe("arrow keys between steps", () => {
  const nodes = [
    { id: "a", x: 0, y: 0 },
    { id: "b", x: 136, y: 0 },
    { id: "c", x: 136, y: 140 },
    { id: "loose", x: 400, y: 4 },
  ]
  const edges = [
    { from: "a", to: "b", port: 0 },
    { from: "a", to: "c", port: 1 },
  ]

  test("they follow the wires first, and Down takes the lower output", () => {
    expect(neighbour(nodes, edges, "a", "right")).toBe("b")
    expect(neighbour(nodes, edges, "a", "down")).toBe("c")
    expect(neighbour(nodes, edges, "b", "left")).toBe("a")
  })

  test("without a wire that way they go to the closest step lying that way", () => {
    expect(neighbour(nodes, edges, "b", "right")).toBe("loose")
    // A step with no wires is reached by position, preferring the one most in line with it.
    expect(neighbour(nodes, edges, "loose", "left")).toBe("b")
    expect(neighbour(nodes, edges, "a", "left")).toBeUndefined()
    expect(neighbour(nodes, edges, "missing", "right")).toBeUndefined()
  })
})
