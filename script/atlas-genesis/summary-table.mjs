export function armRow(row) {
  const cells = [row.arm, row.code, row.planned, row.visited, row.seeded, row.quarantine, row.partial]
  // A literal backslash immediately before a pipe must not cancel the table escape.
  return `| ${cells.map((cell) => String(cell).replace(/[\\|]/g, "\\$&").replace(/[\r\n]+/g, " ")).join(" | ")} |`
}
