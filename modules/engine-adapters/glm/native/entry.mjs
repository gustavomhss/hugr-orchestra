// Orchestra composition of unchanged ZCode source modules. See NOTICE and README.md.
import { createDefaultProviderEndpointRoutingPort, createZCodeApp, startProcessProviderRegistryRuntime } from "@orchestra/zcode-native/bootstrap"
import { createConfig } from "@orchestra/zcode-native/config"
import { createNodeLoggerFactory } from "@orchestra/zcode-native/logging"
import { InMemoryWorkspaceHookPolicyProvider } from "@orchestra/zcode-native/core"
import { prepareCliProviderRuntimeEnv } from "@orchestra/zcode-native/provider-env"
import { ZCodeProtocolAgentServer } from "@orchestra/zcode-native/server"
import { ZCodeProtocolNdjsonConnection } from "@orchestra/zcode-native/transport"
import { openProtocolStartupStorage } from "@orchestra/zcode-native/storage-startup"
import { getSessionDbPath } from "@orchestra/zcode-native/session-store"
import { cleanupProtocolRuntime } from "@orchestra/zcode-native/cleanup"
import { isAbsolute, resolve } from "node:path"
import { CLI_VERSION, codingPlanRegistry, nativeFactoryOptions, observeNativeRegistry } from "./policy.mjs"

let phase = "arguments"
async function main() {
  const mode = process.argv[2]
  if (process.argv.length !== 3 || (mode !== "observe" && mode !== "app-server"))
    throw new Error("Expected observe or app-server")
  if (!process.env.ZCODE_DATA_BASE_DIR || !isAbsolute(process.env.ZCODE_DATA_BASE_DIR))
    throw new Error("An absolute native ZCODE_DATA_BASE_DIR is required")
  if (!process.env.HOME || !isAbsolute(process.env.HOME))
    throw new Error("An absolute owned runtime HOME is required")

  const controller = new AbortController()
  const stop = () => {
    process.exitCode = 1
    controller.abort(new Error("Native process owner cancelled"))
  }
  process.once("SIGINT", stop)
  process.once("SIGTERM", stop)
  const env = { ...process.env, ZCODE_MODEL_TELEMETRY_ENABLED: "0" }
  phase = "provider-environment"
  Object.assign(env, await prepareCliProviderRuntimeEnv({
    argv: ["app-server"], env, entrypoint: process.argv[1], appVersion: CLI_VERSION,
  }))
  controller.signal.throwIfAborted()

  let accountUnavailable = false
  const loggerFactory = createNodeLoggerFactory({ env })
  const logger = loggerFactory.createLogger("zcode").child({ module: "orchestra.native_composition" })
  let provider
  let server
  let sessionStore
  try {
    phase = "native-registry"
    provider = await startProcessProviderRegistryRuntime(env, {
      standalone: { onAccountInitializationError() { accountUnavailable = true } },
    })
    controller.signal.throwIfAborted()
    if (accountUnavailable) throw new Error("Native account observation is unavailable")
    if (!provider.providerRuntimeHeadersPort)
      throw new Error("Native standalone authentication is unavailable")
    if (mode === "observe") {
      phase = "native-observation"
      process.stdout.write(JSON.stringify(observeNativeRegistry(provider)) + "\n")
      return
    }

    const cwd = resolve(process.cwd())
    const registry = codingPlanRegistry(provider.runtime.registryService)
    phase = "endpoint-routing"
    const providerEndpointRoutingPort = createDefaultProviderEndpointRoutingPort({
      appVersion: CLI_VERSION, env, workingDirectory: cwd,
    })
    phase = "workspace-hook-policy"
    const hookPolicy = new InMemoryWorkspaceHookPolicyProvider({
      mode: "deny", reason: "Orchestra owns project effects through Core MCP",
      policyRevision: "orchestra:workspace-hooks-disabled:v1",
    })
    phase = "runtime-configuration"
    const config = createConfig({ env })
    phase = "session-storage"
    sessionStore = await openProtocolStartupStorage({
      dbPath: getSessionDbPath(config, cwd), output: process.stdout,
    })
    controller.signal.throwIfAborted()
    phase = "protocol-server"
    server = new ZCodeProtocolAgentServer({
      cwd, env, loggerFactory, sessionStore, version: CLI_VERSION,
      workspaceHookPolicyProvider: hookPolicy,
      createZCodeApp: (options = {}) => createZCodeApp(nativeFactoryOptions(options, {
        cwd, env, provider, registry, hookPolicy, providerEndpointRoutingPort,
      })),
      refreshProviderRegistry: (reason) => provider.runtime.registryService.refresh(reason),
    })
    // The original transport retains response ordering, post-response commits and native V4 receipts.
    phase = "protocol-transport"
    const connection = new ZCodeProtocolNdjsonConnection({
      signal: controller.signal,
      input: process.stdin,
      output: process.stdout,
      logger,
      handleMessage: (message) => server.handleMessage(message),
      clearPostResponseMessages: () => server.clearPostResponseMessages(),
      takePostResponseBatch: (requestId) => server.takePostResponseBatch(requestId),
      onTransportClosed: (error) => server.disconnectClient(error),
    })
    server.setNotificationSink((notification) => connection.send(notification))
    connection.start()
    phase = "protocol-running"
    await connection.waitForClose()
  } finally {
    await cleanupProtocolRuntime({ logger, server, sessionStore, providerRegistryRuntime: provider })
    process.removeListener("SIGINT", stop)
    process.removeListener("SIGTERM", stop)
  }
}

main().catch((error) => {
  // Fixed phase names and standard error classes reveal no paths, account/config objects or raw error messages.
  const errorClass = ["Error", "TypeError", "RangeError", "SyntaxError", "ZodError", "AbortError"].includes(error?.name)
    ? error.name : "UnknownError"
  process.stderr.write("Orchestra ZCode native launcher failed: " + JSON.stringify({ phase, errorClass }) + "\n")
  process.exitCode = 1
})
