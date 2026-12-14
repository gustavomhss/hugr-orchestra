export function refundRows(events) {
  return events.map(({ account, receipt, amount, rate }) => ({
    account,
    receipt,
    cents: Math.round((amount * rate) / 10000),
  }))
}

export function legacyCsv(events) {
  const rows = refundRows(events)
  return "account,receipt,cents\n" + rows.map((row) => [row.account, row.receipt, row.cents].join(",") + "\n").join("")
}
