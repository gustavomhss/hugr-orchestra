import { EOL } from "os"
import { Option } from "effect"
import * as Effect from "effect/Effect"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { Daemon } from "../../../services/daemon"

export default Runtime.handler(
  Commands.commands.service.commands.password,
  Effect.fn("cli.service.password")(function* (input) {
    const daemon = yield* Daemon.Service
    const value = Option.getOrUndefined(input.value)
    const password = yield* (value === undefined ? daemon.password() : daemon.rotatePassword(value))
    process.stdout.write(password + EOL)
  }),
)
