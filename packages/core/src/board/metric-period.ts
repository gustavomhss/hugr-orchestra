export * as BoardMetricPeriod from "./metric-period"
import { DateTime, Option } from "effect"

export type Period = "day" | "week" | "month" | "quarter" | "semester" | "year" | "custom"
export type Query = { period: Period; timezone: string; fromDate?: string; toDate?: string }

const DAY = 86_400_000
const wall = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d)
const parse = (date: string | undefined) => {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error("Exact local date required")
  const [y, m, d] = date.split("-").map(Number)
  const x = wall(y!, m!, d!)
  if (y! < 1900 || y! > 9999 || !Number.isFinite(x) || new Date(x).toISOString().slice(0, 10) !== date)
    throw Error("Invalid local date")
  return x
}

export function bounds(now: number, q: Query) {
  if (!Number.isSafeInteger(now) || now < 0 || Option.isNone(DateTime.zoneMakeNamed(q.timezone)))
    throw Error("Invalid reporting clock or timezone")
  const toInstant = (x: number) => DateTime.toEpochMillis(DateTime.makeZonedUnsafe(x, {
    timeZone: q.timezone, adjustForTimeZone: true, disambiguation: "compatible",
  }))
  const p = DateTime.toParts(DateTime.makeZonedUnsafe(now, { timeZone: q.timezone }))
  const today = wall(p.year, p.month, p.day)
  let start: number, end: number
  if (q.period === "custom") {
    start = parse(q.fromDate)
    end = parse(q.toDate) + DAY
    if (end <= start) throw Error("Reversed reporting dates")
  } else {
    if (q.fromDate !== undefined || q.toDate !== undefined) throw Error("Dates apply only to custom periods")
    switch (q.period) {
      case "day": start = today; end = today + DAY; break
      case "week": start = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY; end = start + 7 * DAY; break
      case "month": start = wall(p.year, p.month, 1); end = wall(p.year, p.month + 1, 1); break
      case "quarter": {
        const m = 1 + 3 * Math.floor((p.month - 1) / 3)
        start = wall(p.year, m, 1); end = wall(p.year, m + 3, 1); break
      }
      case "semester": {
        const m = p.month <= 6 ? 1 : 7
        start = wall(p.year, m, 1); end = wall(p.year, m + 6, 1); break
      }
      case "year": start = wall(p.year, 1, 1); end = wall(p.year + 1, 1, 1); break
      default: throw Error("Invalid reporting period")
    }
  }
  const from = toInstant(start), to = toInstant(end)
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || to <= from) throw Error("Invalid period bounds")
  return { from, to, asOf: now, timezone: q.timezone, period: q.period }
}

export function includes(b: ReturnType<typeof bounds>, at: number) {
  return Number.isSafeInteger(at) && at >= b.from && at < b.to && at <= b.asOf
}
