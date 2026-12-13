import { ServerConnection } from "@/context/server"
import type { ServerSDK } from "@/context/server-sdk"
import { trustedDirectory } from "../mcp-model"
import { createAtlasAPI } from "./atlas-api"
import type { AtlasOutput } from "./atlas-types"

export const GENESIS_READ_FRESH_MS = 60_000

type GenesisKnowledge = AtlasOutput<"genesisKnowledge">
type GenesisRead = {
  server: ServerSDK
  directory: string
  abort: AbortController
  speculative: boolean
  result: Promise<GenesisKnowledge>
  value?: Extract<GenesisKnowledge, { kind: "knowledge" }>
  readAt?: number
}

// A single in-memory reading for the built-in sidecar's selected project.
let recent: GenesisRead | undefined

export function retainAtlasGenesisProject(server?: ServerSDK, directory?: string) {
  if (!recent || (recent.server === server && recent.directory === directory)) return
  recent.abort.abort()
  recent = undefined
}

function reusableAtlasGenesisRead(server: ServerSDK, directory: string, now = Date.now()) {
  if (recent?.server !== server || recent.directory !== directory || recent.abort.signal.aborted) return
  if (recent.readAt === undefined || (now >= recent.readAt && now - recent.readAt < GENESIS_READ_FRESH_MS)) return recent
}

export async function prefetchAtlasGenesis(server: ServerSDK, directory: string, signal: AbortSignal) {
  if (signal.aborted || !ServerConnection.builtin(server.server) || reusableAtlasGenesisRead(server, directory)) return
  const trusted = await server.orchestra["server.trust"].list()
  if (signal.aborted || !trustedDirectory(trusted, directory)) return
  await readAtlasGenesis(server, directory, { speculative: true }).result
}

export function readAtlasGenesis(
  server: ServerSDK,
  directory: string,
  options: { refresh?: boolean; speculative?: boolean } = {},
) {
  retainAtlasGenesisProject(server, directory)
  const local = ServerConnection.builtin(server.server)
  if (local) {
    const held = reusableAtlasGenesisRead(server, directory)
    if (held && !options.refresh) return held
    recent?.abort.abort()
    recent = undefined
  }
  const abort = new AbortController()
  const signal = options.speculative ? AbortSignal.any([abort.signal, AbortSignal.timeout(15_000)]) : abort.signal
  const read: GenesisRead = {
    server,
    directory,
    abort,
    speculative: options.speculative ?? false,
    result: createAtlasAPI({ directory }, server.orchestra).genesisKnowledge(signal),
  }
  if (local) {
    recent = read
    void read.result.then((value) => {
      if (recent !== read) return
      if (signal.aborted || value.kind !== "knowledge") {
        recent = undefined
        return
      }
      read.value = value
      read.readAt = Date.now()
    }, () => {
      if (recent === read) recent = undefined
    })
  }
  return read
}

export function releaseAtlasGenesisRead(read: GenesisRead | undefined) {
  // A Home prefetch may still be waiting for its consumer while the Atlas code loads.
  if (!read || read.speculative || read.value) return
  if (recent === read) recent = undefined
  read.abort.abort()
}
