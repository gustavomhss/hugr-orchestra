import { Effect } from "effect"
import { Database } from "@orchestra/core/database/database"
import { DatabaseMigration } from "@orchestra/core/database/migration"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"

export default Runtime.handler(Commands.commands.db.commands["verify-backup"], (input) =>
  Effect.gen(function* () {
    yield* DatabaseMigration.verifyBackup(Database.path(), input.filename)
    console.log(`Verified migration backup ${input.filename}`)
  }),
)
