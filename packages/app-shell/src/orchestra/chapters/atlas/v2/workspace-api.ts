import { ClientError, type Orchestra } from "@orchestra/client"
import { AtlasQueryResult } from "@orchestra/schema/atlas-query"
import { Schema } from "effect"
import type { DirectorySDK } from "@/context/sdk"
import { AtlasAPIError } from "../atlas-api"

type Client = Pick<ReturnType<typeof Orchestra.make>, "atlas">
type Method =
  | "workspaceList"
  | "workspaceRead"
  | "workspaceSave"
  | "workspaceLabel"
  | "workspaceQueryPlan"
  | "workspaceQuery"
  | "workspacePrepare"
  | "workspaceExecute"
  | "workspaceActivity"
  | "workspaceImpact"
  | "workspaceOperation"
type Input<K extends Method> = Omit<NonNullable<Parameters<Client["atlas"][K]>[0]>, "location">

// This separate transport keeps workspace reads cancellable without cancelling legacy writes or another query.
export function createAtlasWorkspaceAPI(sdk: Pick<DirectorySDK, "directory">, orchestra?: Client) {
  async function call<T>(
    name: Method,
    invoke: (client: Client) => Promise<{ data?: T }>,
    signal?: AbortSignal,
  ): Promise<T> {
    signal?.throwIfAborted()
    if (!orchestra || typeof orchestra.atlas[name] !== "function") throw new AtlasAPIError("unsupported")
    const response = await invoke(orchestra).catch((error: unknown) => {
      if (
        error instanceof ClientError &&
        typeof error.cause === "object" &&
        error.cause &&
        "status" in error.cause &&
        [404, 405, 501].includes(Number(error.cause.status))
      )
        throw new AtlasAPIError("unsupported", error)
      throw error
    })
    if (response.data === undefined) throw new AtlasAPIError("invalid")
    return response.data
  }
  return {
    list: (signal?: AbortSignal) =>
      call(
        "workspaceList",
        (client) => client.atlas.workspaceList({ location: { directory: sdk.directory } }, { signal }),
        signal,
      ),
    read: (id: string, signal?: AbortSignal) =>
      call(
        "workspaceRead",
        (client) => client.atlas.workspaceRead({ id, location: { directory: sdk.directory } }, { signal }),
        signal,
      ),
    save: (input: Input<"workspaceSave">, signal?: AbortSignal) =>
      call(
        "workspaceSave",
        (client) => client.atlas.workspaceSave({ ...input, location: { directory: sdk.directory } }, { signal }),
        signal,
      ),
    label: (input: Input<"workspaceLabel">, signal?: AbortSignal) =>
      call(
        "workspaceLabel",
        (client) => client.atlas.workspaceLabel({ ...input, location: { directory: sdk.directory } }, { signal }),
        signal,
      ),
    plan: (input: Input<"workspaceQueryPlan">, signal?: AbortSignal) =>
      call(
        "workspaceQueryPlan",
        (client) => client.atlas.workspaceQueryPlan({ ...input, location: { directory: sdk.directory } }, { signal }),
        signal,
      ),
    query: async (input: Input<"workspaceQuery">, signal?: AbortSignal) =>
      Schema.decodeUnknownSync(AtlasQueryResult)(
        await call(
          "workspaceQuery",
          (client) => client.atlas.workspaceQuery({ ...input, location: { directory: sdk.directory } }, { signal }),
          signal,
        ),
      ),
    prepare: (input: Input<"workspacePrepare">["request"], signal?: AbortSignal) =>
      call(
        "workspacePrepare",
        (client) =>
          client.atlas.workspacePrepare({ request: input, location: { directory: sdk.directory } }, { signal }),
        signal,
      ),
    execute: (input: Input<"workspaceExecute">) =>
      call("workspaceExecute", (client) =>
        client.atlas.workspaceExecute({ ...input, location: { directory: sdk.directory } }),
      ),
    activity: (signal?: AbortSignal) =>
      call(
        "workspaceActivity",
        (client) => client.atlas.workspaceActivity({ location: { directory: sdk.directory } }, { signal }),
        signal,
      ),
    impact: (input: Input<"workspaceImpact">, signal?: AbortSignal) =>
      call(
        "workspaceImpact",
        (client) => client.atlas.workspaceImpact({ ...input, location: { directory: sdk.directory } }, { signal }),
        signal,
      ),
    operation: (id: string, signal?: AbortSignal) =>
      call(
        "workspaceOperation",
        (client) => client.atlas.workspaceOperation({ id, location: { directory: sdk.directory } }, { signal }),
        signal,
      ),
  }
}
export type AtlasWorkspaceAPI = ReturnType<typeof createAtlasWorkspaceAPI>
