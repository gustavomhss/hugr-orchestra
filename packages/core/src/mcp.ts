export * as Mcp from "./mcp"

import type { ReadResourceResult } from "@modelcontextprotocol/sdk/types.js"
import type { ConfigMCP } from "@orchestra/schema/config-mcp"
import type { Mcp } from "@orchestra/schema/mcp"
import { Context, Effect, Layer, Schema } from "effect"
import { Config } from "./config"
import { makeLocationNode } from "./effect/app-node"
import { FSUtil } from "./fs-util"
import { Global } from "./global"
import { Location } from "./location"
import { McpAuth } from "./mcp/auth"
import type { McpCatalog } from "./mcp/catalog"
import { McpProvided } from "./mcp/provided"
import { PermissionV2 } from "./permission"
import { ToolRegistry } from "./tool/registry"

export class NotFoundError extends Schema.TaggedErrorClass<NotFoundError>()("Mcp.NotFoundError", {
  name: Schema.String,
}) {}

export class ConfigError extends Schema.TaggedErrorClass<ConfigError>()("Mcp.ConfigError", {
  message: Schema.String,
}) {}

export class AuthError extends Schema.TaggedErrorClass<AuthError>()("Mcp.AuthError", {
  message: Schema.String,
}) {}

export class RequestError extends Schema.TaggedErrorClass<RequestError>()("Mcp.RequestError", {
  message: Schema.String,
}) {}

/** One prompt a connected server offers, with the server that offers it. */
export type Prompt = Awaited<ReturnType<typeof McpCatalog.prompts>>[number] & { server: string }

export interface Interface {
  /**
   * Starts the configured servers on first use and waits until each one connected or failed. Servers start lazily, so
   * a process that opens Locations without running turns never spawns them. Each later call re-asks the provided
   * servers and connects or drops them before it returns.
   */
  readonly ready: () => Effect.Effect<void>
  /**
   * Re-applies project trust after an approval or revoke: servers that trust blocked start, and running local servers
   * of a project that is no longer approved stop. Each server re-reads trust when it connects.
   */
  readonly applyTrust: () => Effect.Effect<void>
  readonly list: () => Effect.Effect<Mcp.Server[]>
  readonly connect: (name: string) => Effect.Effect<void, NotFoundError>
  readonly disconnect: (name: string) => Effect.Effect<void, NotFoundError>
  /** Writes the server into the profile's own config file, then connects it. */
  readonly add: (name: string, config: ConfigMCP.Local | ConfigMCP.Remote) => Effect.Effect<void, ConfigError>
  /** Removes the server from every profile file that defines it, then disconnects it. */
  readonly remove: (name: string) => Effect.Effect<void, NotFoundError | ConfigError>
  /** Each configured server's resolved transport and endpoint; headers, environment and OAuth never leave core. */
  readonly config: () => Effect.Effect<Record<string, Mcp.Entry>>
  /** Each server of the profile's own config files exactly as written, so `{env:...}` references stay unresolved. */
  readonly entries: () => Effect.Effect<Record<string, Mcp.Entry>, ConfigError>
  /** The tool names of each connected server that lists tools. */
  readonly tools: () => Effect.Effect<Record<string, string[]>>
  /** Effective registered IDs for internal workflow narrowing; tools() retains human-readable raw names. */
  readonly toolIds: () => Effect.Effect<Record<string, string[]>>
  /** The resources and resource templates of the connected servers. */
  readonly resources: () => Effect.Effect<Mcp.ResourceCatalog>
  /** Reads a resource by URI from the connected server that lists it; undefined when no connected server lists it. */
  readonly readResource: (uri: string) => Effect.Effect<ReadResourceResult["contents"] | undefined, RequestError>
  /** The available prompts, skipping servers that cannot list them. */
  readonly prompts: (server?: string) => Effect.Effect<Prompt[]>
  /** Finds a prompt for a command prefix without starting or reconnecting servers. */
  readonly findConnectedPrompt: (server: string, accept: (prompt: Prompt) => boolean) => Effect.Effect<Prompt | undefined, RequestError>
  /** Renders a server's prompt with its arguments and returns the text of its messages. */
  readonly getPrompt: (
    server: string,
    name: string,
    args: Record<string, string>,
  ) => Effect.Effect<string, NotFoundError | RequestError>
  /**
   * Starts an OAuth sign-in for a remote server and returns the URL the owner opens. The local callback server
   * completes the sign-in in the background and reconnects the server; an already authorized server reconnects at once
   * and returns an empty URL.
   */
  readonly startAuth: (name: string) => Effect.Effect<Mcp.AuthStart, NotFoundError | AuthError>
  /** Completes a started sign-in with an authorization code the caller received, then reconnects the server. */
  readonly finishAuth: (name: string, code: string) => Effect.Effect<Mcp.Status, NotFoundError | AuthError>
  /** Forgets the server's stored OAuth credentials and cancels a sign-in in progress. */
  readonly removeAuth: (name: string) => Effect.Effect<void, NotFoundError>
  /** Probes a remote server with an unauthenticated initialize request and reports what it answered; secrets are masked. */
  readonly debug: (name: string) => Effect.Effect<Mcp.Debug, NotFoundError | ConfigError>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/Mcp") {}

export const node = makeLocationNode({
  service: Service,
  layer: Layer.unwrap(Effect.promise(async () => {
    const runtime = await import("./mcp/runtime")
    return runtime.layer
  })),
  deps: [
    Config.node,
    Global.node,
    Location.node,
    ToolRegistry.toolsNode,
    PermissionV2.node,
    FSUtil.node,
    McpAuth.node,
    McpProvided.node,
  ],
})

