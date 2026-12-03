import { createServer } from "node:net"
import { DesktopExpectedCLIVersionEnv } from "@orchestra/core/installation/version"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { clearActivityCustodyEnvironment } from "./activity-custody"
import { DesktopOmni } from "./omni-process"

export const HOSTNAME = "127.0.0.1"
// The server needs time to stop the shells and tools it owns before the tree is forced down.
const TREE_GRACE = 5_000

export function ownedServeEnv(
  source: Record<string, string | undefined>, password: string, version?: string,
): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {
    ...source,
    ORCHESTRA_CLIENT: "desktop",
    ORCHESTRA_SERVER_USERNAME: "orchestra",
    ORCHESTRA_SERVER_PASSWORD: password,
  }
  clearActivityCustodyEnvironment(env)
  delete env.ORCHESTRA_ACTIVITY_STOP_QUERY
  delete env[DesktopExpectedCLIVersionEnv]
  if (version !== undefined) env[DesktopExpectedCLIVersionEnv] = version
  return env
}

export function spawnOwnedServeChild(input: {
  command: [string, ...string[]]
  port: number
  env: Record<string, string | undefined>
  cwd: string
  privateActivityApproval?: boolean
}) {
  const args = [...input.command.slice(1), "serve", "--hostname", HOSTNAME, "--port", String(input.port)]
  if (input.privateActivityApproval) args.push(`--${ActivityPrivateChannel.option}`)
  return DesktopOmni.spawn(input.command[0], args, {
    env: input.env, cwd: input.cwd, stdin: input.privateActivityApproval ? "pipe" : "closed", graceMs: TREE_GRACE,
  })
}

export function freePort() {
  return new Promise<number>((resolve, reject) => {
    const socket = createServer()
    socket.on("error", reject)
    socket.listen(0, HOSTNAME, () => {
      const address = socket.address()
      socket.close(() =>
        typeof address === "object" && address ? resolve(address.port) : reject(new Error("Failed to get port")),
      )
    })
  })
}
