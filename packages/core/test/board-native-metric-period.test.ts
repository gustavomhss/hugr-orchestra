import { describe, expect, test } from "bun:test"
import { BoardMetricPeriod } from "../src/board/metric-period"

describe("native reporting clock", () => {
  const zone = "America/Sao_Paulo"
  const now = Date.parse("2027-01-01T03:00:00Z")
  const period = (p: BoardMetricPeriod.Period, at = now) => BoardMetricPeriod.bounds(at, { period: p, timezone: zone })
  test("half-open local day and actual observation cutoff", () => {
    const b = period("day")
    expect(b.from).toBe(now)
    expect(b.to).toBe(now + 86_400_000)
    expect(BoardMetricPeriod.includes(b, now)).toBe(true)
    expect(BoardMetricPeriod.includes(b, now - 1)).toBe(false)
    expect(BoardMetricPeriod.includes(b, now + 1)).toBe(false)
    expect(BoardMetricPeriod.includes(b, b.to)).toBe(false)
    expect(period("day", now - 1).from).toBe(Date.parse("2026-12-31T03:00:00Z"))
  })
  test("calendar report rollups, not scheduling", () => {
    expect(period("week").from).toBe(Date.parse("2026-12-28T03:00:00Z"))
    for (const p of ["month", "quarter", "semester", "year"] as const) expect(period(p).from).toBe(now)
    const august = Date.parse("2027-08-19T12:00:00Z")
    expect(period("quarter", august).from).toBe(Date.parse("2027-07-01T03:00:00Z"))
    expect(period("semester", august).from).toBe(Date.parse("2027-07-01T03:00:00Z"))
    expect(period("year", august).to).toBe(Date.parse("2028-01-01T03:00:00Z"))
  })
  test("DST local days and inclusive custom dates", () => {
    const time = Date.parse("2027-03-14T14:00:00Z")
    const timezone = "America/New_York"
    const b = BoardMetricPeriod.bounds(time, { period: "day", timezone })
    expect(b.to - b.from).toBe(23 * 3600_000)
    const c = BoardMetricPeriod.bounds(time, { period: "custom", timezone, fromDate: "2027-03-14", toDate: "2027-03-15" })
    expect(c.to - c.from).toBe(47 * 3600_000)
    expect(BoardMetricPeriod.includes(c, time)).toBe(true)
  })
  test("invalid queries fail closed", () => {
    expect(() => BoardMetricPeriod.bounds(now, { period: "day", timezone: "bad-zone" })).toThrow()
    for (const fromDate of ["2027-02-29", "2027-13-01", "2027-1-01", "2027-03-01"]) {
      expect(() => BoardMetricPeriod.bounds(now, { period: "custom", timezone: zone, fromDate, toDate: "2027-01-01" })).toThrow()
    }
    expect(() => BoardMetricPeriod.bounds(now, { period: "year", timezone: zone, fromDate: "2027-01-01" })).toThrow()
  })
})
