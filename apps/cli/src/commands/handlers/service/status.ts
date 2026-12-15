import { EOL } from "os"
import { Effect } from "effect"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { Daemon } from "../../../services/daemon"

export default Runtime.handler(
  Commands.commands.service.commands.status,
  Effect.fn("cli.service.status")(function* (input) {
    const daemon = yield* Daemon.Service
    const database = input["same-database"] ? (yield* Effect.promise(async () => {
      const { Database } = await import("@orchestra/core/database/database")
      return Database.defaultFilename
    })) : undefined
    const url = yield* daemon.status(database)
    process.stdout.write((url ? `running ${url}` : "stopped") + EOL)
  }),
)
