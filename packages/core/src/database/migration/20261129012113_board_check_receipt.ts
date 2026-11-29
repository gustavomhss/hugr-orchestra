import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261129012113_board_check_receipt",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`ALTER TABLE \`board_check\` ADD \`receipt\` text;`)
    })
  },
} satisfies DatabaseMigration.Migration
