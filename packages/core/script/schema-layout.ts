export namespace SchemaLayout {
  export type Phase = "tables" | "indexes"
  export type Part = { phase?: Phase; statements: string[] }

  // Keep Drizzle's statement order: each Board phase replaces one contiguous range, never a reordered batch.
  export function plan(sql: string): Part[] {
    const statements = sql.split("--> statement-breakpoint").map((statement) => statement.trim()).filter(Boolean)
    const project = statements.filter((statement) => statement.startsWith("CREATE TABLE `board_project` ("))
    if (project.length !== 1) throw new Error(`Expected one board_project table statement, found ${project.length}`)
    const groups = [
      group("tables", /^CREATE TABLE `board_[^`]+` \(/),
      // Index ownership follows its target table, even when the index name does not carry the Board prefix.
      group("indexes", /^CREATE (?:UNIQUE )?INDEX `[^`]+` ON `board_[^`]+` /),
    ]
    return statements.flatMap<Part>((statement, index) => {
      const owner = groups.find((group) => index >= group.start && index <= group.end)
      if (!owner) return [{ statements: [statement] }]
      if (index !== owner.start) return []
      return [{ phase: owner.phase, statements: statements.slice(owner.start, owner.end + 1) }]
    })

    function group(phase: Phase, pattern: RegExp) {
      const indices = statements.flatMap((statement, index) => pattern.test(statement) ? [index] : [])
      const start = indices[0]
      const end = indices.at(-1)
      if (start === undefined || end === undefined) throw new Error(`Expected Board ${phase} statements`)
      if (end - start + 1 !== indices.length) throw new Error(`Board ${phase} statements are not contiguous`)
      return { phase, start, end }
    }
  }
}
