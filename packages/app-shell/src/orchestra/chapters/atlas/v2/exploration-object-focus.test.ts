import { describe, expect, test } from "bun:test"
import { minimumObjectPan } from "./exploration-object-focus"

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom })

describe("Atlas map focus occlusion", () => {
  const clip = box(0, 0, 600, 400)
  test("preserves an unobstructed camera even beside the dock", () => {
    expect(minimumObjectPan(box(300, 200, 500, 300), clip, [box(0, 275, 220, 390)])).toBeUndefined()
  })

  test("makes the shortest pan above actual wrapped dock chrome", () => {
    expect(minimumObjectPan(box(20, 160, 260, 300), clip, [box(10, 290, 300, 350)])).toEqual({ x: 0, y: -14 })
  })

  test("considers a lateral escape when vertical space is occupied", () => {
    expect(minimumObjectPan(box(20, 130, 220, 300), clip, [box(0, 0, 600, 120), box(0, 280, 230, 400)])).toEqual({ x: 214, y: 0 })
  })

  test("does not force a pan when the full card cannot fit", () => {
    expect(minimumObjectPan(box(0, 0, 240, 390), clip, [box(0, 350, 600, 400)])).toBeUndefined()
  })
})
