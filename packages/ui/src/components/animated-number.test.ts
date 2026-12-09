import { describe, expect, test } from "bun:test"
import { animatedDigitStep } from "./animated-number"

describe("animatedDigitStep", () => {
  test("preserves direction across a digit wrap", () => {
    expect(animatedDigitStep(19, 9, 0, 1, false)).toEqual({ step: 20, animating: true })
    expect(animatedDigitStep(10, 0, 9, -1, false)).toEqual({ step: 9, animating: true })
  })

  test("rapid updates without transitionend never leave the rendered track", () => {
    for (const direction of [1, -1] as const) {
      let value = 0
      let step = 10
      for (let index = 0; index < 100; index++) {
        const next = (value + direction + 10) % 10
        step = animatedDigitStep(step, value, next, direction, false).step
        expect(step).toBeGreaterThanOrEqual(0)
        expect(step).toBeLessThan(30)
        expect(step % 10).toBe(next)
        value = next
      }
    }
  })

  test("reduced motion snaps every update to its central digit", () => {
    let step = 10
    for (let value = 1; value <= 50; value++) {
      const next = value % 10
      const result = animatedDigitStep(step, (value - 1) % 10, next, 1, true)
      expect(result).toEqual({ step: next + 10, animating: false })
      step = result.step
    }
  })
})
