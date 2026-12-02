import { describe, expect, test } from "bun:test"
import {
  bounds,
  canvasPoint,
  CARD_HEIGHT,
  CARD_WIDTH,
  centerOn,
  contains,
  detailsView,
  documentPoint,
  DRAWER,
  edgePath,
  fitView,
  groupRect,
  initialView,
  intersects,
  minimapPoint,
  neighbour,
  nudge,
  popupAt,
  portY,
  rounded,
  snap,
  snapCanvas,
  toWorld,
  viewInset,
  wheelFactor,
  zoomAt,
} from "./geometry"

describe("ports and groups", () => {
  test("ports sit on the card centre, with separated targets for two outputs", () => {
    expect(portY({ x: 0, y: 100 }, 0, 1)).toBe(156)
    expect(portY({ x: 0, y: 100 }, 0, 2)).toBe(132)
    expect(portY({ x: 0, y: 100 }, 1, 2)).toBe(180)
  })

  test("a phase box leaves room for its header and cards with internal labels", () => {
    expect(groupRect([])).toBeUndefined()
    expect(
      groupRect([
        { x: 540, y: 165 },
        { x: 846, y: 165 },
      ]),
    ).toEqual({ x: 512, y: 101, w: 586, h: 204 })
  })

  test("snaps to the 8px grid", () => {
    expect([snap(3), snap(4), snap(-5), snap(130)]).toEqual([0, 8, -8, 128])
  })
})

describe("document coordinates", () => {
  test("existing 136px layouts leave a visible connection between cards without changing stored positions", () => {
    const logical = [
      { x: 240, y: 132 },
      { x: 376, y: 132 },
    ]
    const shown = logical.map(canvasPoint)
    expect(shown).toEqual([
      { x: 540, y: 198 },
      { x: 846, y: 198 },
    ])
    expect(shown[1].x - shown[0].x - CARD_WIDTH).toBe(82)
    expect(shown.map(documentPoint)).toEqual(logical)
    expect(logical).toEqual([
      { x: 240, y: 132 },
      { x: 376, y: 132 },
    ])
  })

  test("projected dragging snaps in the persisted grid and does not accumulate drift", () => {
    const moved = snapCanvas({ x: -49, y: 205 })
    expect(documentPoint(moved)).toEqual({ x: -24, y: 136 })
    expect(snapCanvas(canvasPoint(documentPoint(moved)))).toEqual(moved)
  })

  test("the existing 90-unit hook branch offset leaves space between rectangular cards", () => {
    const upper = canvasPoint({ x: 320, y: 200 })
    const lower = canvasPoint({ x: 320, y: 290 })
    expect(lower.y - upper.y - CARD_HEIGHT).toBe(23)
  })

  test("dropping by the centre maps a rectangular card back to the same document position", () => {
    const point = canvasPoint({ x: -80, y: 64 })
    const cursor = { x: point.x + CARD_WIDTH / 2, y: point.y + CARD_HEIGHT / 2 }
    expect(documentPoint({ x: cursor.x - CARD_WIDTH / 2, y: cursor.y - CARD_HEIGHT / 2 })).toEqual({ x: -80, y: 64 })
  })
})

describe("wires", () => {
  test("a forward wire is one S-curve from the output port to the input port", () => {
    const path = edgePath({ from: { x: 0, y: 0 }, to: { x: 400, y: 40 }, port: 0, outputs: 1 })
    expect(path.back).toBe(false)
    expect(path.d).toBe("M224 56 C312 56 312 96 400 96")
    expect([path.mx, path.my]).toEqual([312, 76])
  })

  test("a wire into the next row runs through the gap between the two phase boxes", () => {
    const fromGroup = { x: 1000, y: 60, w: 380, h: 204 }
    const toGroup = { x: 200, y: 360, w: 400, h: 204 }
    const path = edgePath({
      from: { x: 1100, y: 132 },
      to: { x: 240, y: 424 },
      port: 0,
      outputs: 1,
      fromGroup,
      toGroup,
    })
    expect(path.back).toBe(true)
    expect(path.my).toBe(312)
    expect(path.d.startsWith("M1324 188 L")).toBe(true)
    expect(path.d.endsWith("L240 480")).toBe(true)
    // The return route leaves right of the source box and enters left of the target box.
    expect(path.d).toContain("1392")
    expect(path.d).toContain(`${200 - 12}`)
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
  })

  test("large documents open at a readable scale while Fit remains a full overview", () => {
    const content = { x: 0, y: 0, w: 3600, h: 1200 }
    const viewport = { w: 1000, h: 700 }
    const inset = viewInset(false, false)
    const entry = { x: 216, y: 165 }
    const view = initialView(content, viewport, inset, entry)
    expect(view.k).toBe(0.85)
    expect(view.x + entry.x * view.k).toBe(inset.left + 12)
    expect(view.y + entry.y * view.k).toBe(inset.top + 64)
    expect(fitView(content, viewport, inset).k).toBeLessThan(view.k)
    expect(initialView({ x: 0, y: 0, w: 500, h: 300 }, viewport, inset, entry).k).toBe(1)
  })

  test("a short canvas keeps the whole entry above its controls, retaining reading scale when it fits", () => {
    const content = { x: 0, y: 0, w: 3600, h: 1200 }
    const inset = viewInset(false, false)
    const entry = { x: 216, y: 165 }
    for (const h of [200, 300]) {
      const viewport = { w: 1280, h }
      const view = initialView(content, viewport, inset, entry)
      const top = view.y + entry.y * view.k
      expect(top).toBeGreaterThanOrEqual(inset.top)
      expect(top + CARD_HEIGHT * view.k).toBeLessThanOrEqual(h - inset.bottom)
      expect(view.k).toBeCloseTo(h === 200 ? 10 / CARD_HEIGHT : 0.85)
    }
  })

  test("zoom keeps the point under the cursor fixed and permits a distant overview", () => {
    const view = { k: 1, x: 10, y: 20 }
    const zoomed = zoomAt(view, 2, 110, 120)
    expect(zoomed.k).toBe(2)
    expect(toWorld(zoomed, 110, 120)).toEqual(toWorld(view, 110, 120))
    expect(zoomAt(view, 100, 0, 0).k).toBe(2)
    expect(zoomAt(view, 0.01, 0, 0).k).toBe(0.05)
  })

  test("centring puts the node's middle in the middle of the viewport", () => {
    const view = centerOn({ k: 0.5, x: 0, y: 0 }, { x: 100, y: 200 }, { w: 800, h: 600 })
    expect(view.x + (100 + CARD_WIDTH / 2) * 0.5).toBe(400)
    expect(view.y + (200 + CARD_HEIGHT / 2) * 0.5).toBe(300)
  })

  test("opening details keeps the card beside the panel in either reading direction", () => {
    const view = { k: 0.85, x: 0, y: 0 }
    const point = { x: 720, y: 240 }
    const canvas = { x: 255, y: 173, w: 1005, h: 607 }
    const shown = detailsView(view, point, canvas, 1280, false)
    const left = canvas.x + shown.x + point.x * shown.k
    expect(left).toBeGreaterThanOrEqual(canvas.x + 24)
    expect(left + CARD_WIDTH * shown.k).toBeLessThanOrEqual(1280 - 600 - 14 - 24)
    expect(shown.k).toBe(view.k)

    const mirrored = { ...canvas, x: 20 }
    const rtl = detailsView(view, point, mirrored, 1280, true)
    const rtlLeft = mirrored.x + rtl.x + point.x * rtl.k
    expect(rtlLeft).toBeGreaterThanOrEqual(600 + 14 + 24)
    expect(rtlLeft + CARD_WIDTH * rtl.k).toBeLessThanOrEqual(mirrored.x + mirrored.w - 24)
  })

  test("opening details leaves the view unchanged when the uncovered canvas cannot fit the card", () => {
    const view = { k: 0.85, x: 42, y: 128 }
    const point = { x: 720, y: 240 }
    expect(detailsView(view, point, { x: 9, y: 213, w: 372, h: 578 }, 390, false)).toBe(view)
    expect(detailsView(view, point, { x: 255, y: 173, w: 749, h: 607 }, 1024, false)).toBe(view)
  })

  test("content bounds cover cards, stubs and phase headers", () => {
    expect(bounds([])).toEqual({ x: 0, y: 0, w: 400, h: 300 })
    expect(bounds([{ x: 100, y: 100 }])).toEqual({ x: 60, y: 28, w: 328, h: 220 })
  })

  test("a minimap click maps back to the world point under it", () => {
    const box = { x: 0, y: 0, w: 1000, h: 500 }
    expect(minimapPoint(box, { w: 200, h: 100 }, { x: 100, y: 50 })).toEqual({ x: 500, y: 250 })
    // Letterboxed: a taller minimap centres the content vertically.
    expect(minimapPoint(box, { w: 200, h: 200 }, { x: 0, y: 50 })).toEqual({ x: 0, y: 0 })
  })

  test("box selection uses the rectangular card instead of its old square tile", () => {
    expect(intersects({ x: 0, y: 0 }, { x: 220, y: 108, w: 10, h: 10 })).toBe(true)
    expect(intersects({ x: 0, y: 0 }, { x: 224, y: 0, w: 10, h: 10 })).toBe(false)
    expect(intersects({ x: 0, y: 0 }, { x: 100, y: 112, w: 10, h: 10 })).toBe(false)
  })

  test("the add drawer's room is reserved on the side where the drawer is", () => {
    expect(viewInset(false, false)).toEqual({ left: 30, top: 64, right: 30, bottom: 126 })
    expect(viewInset(true, false)).toEqual({ left: 30, top: 64, right: 30 + DRAWER, bottom: 126 })
    // In a right-to-left UI the drawer is on the left, and so is the reserve.
    expect(viewInset(true, true)).toEqual({ left: 30 + DRAWER, top: 64, right: 30, bottom: 126 })
  })

  test("centring in what a left-hand drawer leaves free starts after the drawer", () => {
    const view = centerOn({ k: 1, x: 0, y: 0 }, { x: 100, y: 200 }, { x: DRAWER, w: 800 - DRAWER, h: 600 })
    expect(view.x + 100 + CARD_WIDTH / 2).toBe(DRAWER + (800 - DRAWER) / 2)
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
