import { expect, test } from "bun:test"
import { formatRecordTime } from "./maestro-record-time"

test("invalid and out-of-range task timestamps remain unknown", () => {
  for (const time of [
    undefined,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    8.64e15 + 1,
    -8.64e15 - 1,
  ]) {
    expect(formatRecordTime(time, "en-US")).toBeUndefined()
  }
})

test("valid task times keep an exact source timestamp and localized display", () => {
  const time = Date.UTC(2026, 11, 2, 16, 30)
  expect(formatRecordTime(time, "en-US")?.iso).toBe("2026-12-02T16:30:00.000Z")
  expect(formatRecordTime(time, "pt-BR")?.label).not.toBe(formatRecordTime(time, "en-US")?.label)
  expect(formatRecordTime(0, "en-US")?.iso).toBe("1970-01-01T00:00:00.000Z")
  expect(formatRecordTime(8.64e15, "en-US")?.iso).toBe("+275760-09-13T00:00:00.000Z")
})
