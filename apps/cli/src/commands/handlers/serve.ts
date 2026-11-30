import { Commands } from "../commands"
import { Runtime } from "../../framework/runtime"
import { serveForever } from "./serve-runtime"

export { serveForever, serveTransport, webRoot, withInstallation } from "./serve-runtime"
export type { ServeInput } from "./serve-runtime"

export default Runtime.handler(Commands.commands.serve, (input) =>
  serveForever({ ...input, activityApprovalStdin: input["activity-approval-stdin"], allowedHosts: input["allowed-host"] }),
)
