export function refundRows(events) {
  const seen = new Map()
  for (const item of events) {
    // Neither identifier can contain a colon.
    const key = item.account + ":" + item.event
    const first = seen.get(key)
    if (!first) {
      seen.set(key, item)
      continue
    }
    if (first.receipt !== item.receipt || first.amount !== item.amount || first.rate !== item.rate) {
      throw new Error("REFUND_CONFLICT")
    }
  }

  return Array.from(seen.values(), (item) => {
    // The maximum product is 10^14, within the safe integer range.
    const product = item.amount * item.rate
    const remainder = product % 10000
    const lower = (product - remainder) / 10000
    const up = remainder > 5000 || (remainder === 5000 && lower % 2 === 1)
    return { account: item.account, receipt: item.receipt, cents: lower + (up ? 1 : 0) }
  })
}

export function legacyCsv(events) {
  const rows = refundRows(events)
  return "account,receipt,cents\n" + rows.map((row) => [row.account, row.receipt, row.cents].join(",") + "\n").join("")
}
