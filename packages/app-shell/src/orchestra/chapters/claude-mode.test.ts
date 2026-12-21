import { expect, test } from "bun:test"
import { CLAUDE_MODE_PATH, enableClaudeMode, setMaestroEngine } from "../claude-mode-entry"
import { ClientError, type ProvidersExecutionHostsOutput } from "@orchestra/client"
import { Provider } from "@orchestra/schema/provider"
import {
  hostChoices, mayChooseHost, readHostInventory, readAccount, sendCode, startSignIn,
  startHostSignIn, submitHostSignIn, canSignInHost, browserAttempt, type ClaudeProviders, type HostInventory, type HostProviders,
} from "./claude-mode-account"

const server = "http://127.0.0.1:4096" as Parameters<typeof enableClaudeMode>[0]["server"]

function providers(input: Partial<ClaudeProviders> = {}): ClaudeProviders {
  return {
    claudeCodeAccount: async () => ({ signedIn: false }),
    claudeCodeLogin: async () => ({ url: "https://claude.com/cai/oauth/authorize?state=s" }),
    claudeCodeLoginCode: async () => true,
    ...input,
  }
}

function fixture(input: { selected?: string; fails?: boolean; signedIn?: boolean; accountFails?: boolean } = {}) {
  const calls: unknown[] = []
  const options = {
    sync: {
      updateConfig: async (config: unknown) => {
        calls.push(["updateConfig", config])
        if (input.fails) throw new Error("write refused")
      },
    },
    providers: providers({
      claudeCodeAccount: async () => {
        if (input.accountFails) throw new Error("offline")
        return { signedIn: input.signedIn === true }
      },
    }),
    home: {
      selection: () => ({ server, directory: input.selected }),
      setSelection: (selection: unknown) => calls.push(["setSelection", selection]),
    },
    server,
    directory: "/repo/session",
    returnTo: "/repo/session/abc",
    close: () => calls.push(["close"]),
    navigate: (path: string, intent: unknown) => calls.push(["navigate", path, intent]),
  }
  return { calls, options }
}

const engineWrite = ["updateConfig", { agent: { maestro: { engine: "claude-code" } } }]

test("the engine select writes only agent.maestro.engine through sync.updateConfig", async () => {
  const { calls, options } = fixture()
  await setMaestroEngine(options.sync, "claude-code")
  await setMaestroEngine(options.sync, "orchestra")
  expect(calls).toEqual([
    ["updateConfig", { agent: { maestro: { engine: "claude-code" } } }],
    ["updateConfig", { agent: { maestro: { engine: "orchestra" } } }],
  ])
})

test("signed out: Claude mode leaves the engine alone and hands the switch to the Providers sign-in", async () => {
  const { calls, options } = fixture()
  expect(await enableClaudeMode(options)).toBe(false)
  expect(calls).toEqual([
    ["close"],
    ["setSelection", { server, directory: "/repo/session" }],
    ["navigate", CLAUDE_MODE_PATH, { returnTo: "/repo/session/abc", engine: true }],
  ])
  expect(calls.some((call) => JSON.stringify(call).includes("updateConfig"))).toBe(false)
})

test("an account that cannot be read counts as signed out, so the engine stays put", async () => {
  const { calls, options } = fixture({ accountFails: true })
  await enableClaudeMode(options)
  expect(calls.some((call) => JSON.stringify(call).includes("updateConfig"))).toBe(false)
  expect(calls.at(-1)).toEqual(["navigate", CLAUDE_MODE_PATH, { returnTo: "/repo/session/abc", engine: true }])
})

test("signed in: the engine switches at once, the dialog closes and the person stays on the task", async () => {
  const { calls, options } = fixture({ signedIn: true })
  expect(await enableClaudeMode(options)).toBe(true)
  expect(calls).toEqual([engineWrite, ["close"], ["setSelection", { server, directory: "/repo/session" }]])
})

test("enabling Claude mode keeps an existing Home profile selection", async () => {
  const { calls, options } = fixture({ selected: "/repo/home" })
  await enableClaudeMode(options)
  expect(calls.map((call) => (call as unknown[])[0])).toEqual(["close", "navigate"])
})

test("a refused engine write while signed in leaves the dialog open and does not close it", async () => {
  const { calls, options } = fixture({ fails: true, signedIn: true })
  await expect(enableClaudeMode(options)).rejects.toThrow("write refused")
  expect(calls).toEqual([engineWrite])
})

test("the account reads the server's sign-in status and treats an unreachable server as unknown", async () => {
  expect(
    await readAccount(
      providers({ claudeCodeAccount: async () => ({ signedIn: true, email: "owner@example.com", subscription: "max" }) }),
    ),
  ).toEqual({ signedIn: true, email: "owner@example.com", subscription: "max" })
  expect(
    await readAccount(
      providers({
        claudeCodeAccount: async () => {
          throw new Error("offline")
        },
      }),
    ),
  ).toBeUndefined()
})

test("starting a sign-in returns the fallback URL, or the server's own failure", async () => {
  expect(await startSignIn(providers())).toEqual({ url: "https://claude.com/cai/oauth/authorize?state=s" })
  const refusal = { name: "ServiceUnavailableError", message: "Claude Code is not available on this server" }
  expect(
    await startSignIn(
      providers({
        claudeCodeLogin: async () => {
          throw refusal
        },
      }),
    ),
  ).toEqual({ error: refusal })
})

test("a pasted code reaches the running sign-in, and a refused one is a failure", async () => {
  const sent: unknown[] = []
  expect(
    await sendCode(
      providers({
        claudeCodeLoginCode: async (input) => {
          sent.push(input)
          return true
        },
      }),
      "good#state",
    ),
  ).toEqual({ delivered: true })
  expect(sent).toEqual([{ code: "good#state" }])
  // No sign-in is running on the server: the code went nowhere, so the form must not clear as if it had.
  expect(await sendCode(providers({ claudeCodeLoginCode: async () => false }), "good#state")).toEqual({
    error: undefined,
  })
  expect(
    await sendCode(
      providers({
        claudeCodeLoginCode: async () => {
          throw new Error("offline")
        },
      }),
      "x",
    ),
  ).toMatchObject({ error: expect.any(Error) })
})


test("host discovery preserves registration and selection, including two harnesses of the same provider", async () => {
  const data: ProvidersExecutionHostsOutput["data"] = [
    { id: "fixture-ready", registration: "registered", providerID: "anthropic", qualification: "qualified",
      account: { installation: "installed", authentication: "signed-in" }, login: "supported" },
    { id: "fixture-unqualified", registration: "registered", providerID: "anthropic", qualification: "unqualified",
      account: { installation: "installed", authentication: "signed-in" }, login: "supported" },
    { id: "claude-code", registration: "registered", providerID: "anthropic", qualification: "qualified",
      account: { installation: "unknown", authentication: "unknown" }, login: "supported" },
  ]
  const calls: unknown[] = []
  const inventory = await readHostInventory({ executionHosts: async (input) => {
    calls.push(input)
    return { location: { directory: "/repo", project: { id: "project", directory: "/repo" } }, data }
  } }, "/repo")
  expect(calls).toEqual([{ location: { directory: "/repo" } }])
  expect(hostChoices(inventory, "missing-engine", true)).toEqual([
    { id: "fixture-ready", reason: undefined },
    { id: "fixture-unqualified", reason: "unqualified" },
    { id: "claude-code", reason: "unknown" },
    { id: "missing-engine", reason: "unregistered" },
  ])
  expect(mayChooseHost(inventory, "fixture-ready")).toBe(true)
  expect(mayChooseHost(inventory, "fixture-unqualified")).toBe(false)
  expect(mayChooseHost(inventory, "claude-code", true)).toBe(false)
  expect(mayChooseHost(inventory, "missing-engine")).toBe(false)
  expect(mayChooseHost(inventory, "orchestra")).toBe(true)
})

test("empty inventory, explicit legacy support and failed discovery never collapse to one state", async () => {
  const location = { directory: "/repo", project: { id: "project", directory: "/repo" } }
  const empty = await readHostInventory({ executionHosts: async () => ({ location, data: [] }) })
  expect(hostChoices(empty, "orchestra", true)).toEqual([])
  expect(mayChooseHost(empty, "claude-code", true)).toBe(false)
  const legacy = await readHostInventory({ executionHosts: async () => ({ location, data: null }) })
  expect(mayChooseHost(legacy, "claude-code", true)).toBe(true)
  expect(mayChooseHost(legacy, "fixture-ready", true)).toBe(false)
  const missingRoute = await readHostInventory({ executionHosts: async () => {
    throw new ClientError("UnexpectedStatus", { cause: { status: 404 } })
  } })
  expect(missingRoute).toEqual({ kind: "legacy" })
  const offline = await readHostInventory({ executionHosts: async () => { throw new Error("offline") } })
  expect(offline).toEqual({ kind: "unavailable" })
  expect(mayChooseHost(offline, "claude-code", true)).toBe(false)
  expect(hostChoices(offline, "fixture-existing")).toEqual([{ id: "fixture-existing", reason: "unknown" }])
})

test("installed qualified Gemini can attempt managed setup while its account status remains unknown or signed out", () => {
  for (const authentication of ["unknown", "signed-out"] as const) {
    const inventory = { kind: "known", hosts: [{
      id: "gemini", registration: "registered", providerID: Provider.ID.google, qualification: "qualified",
      account: { installation: "installed", authentication }, login: "unsupported",
    }] } satisfies HostInventory
    expect(hostChoices(inventory, "gemini")).toEqual([{
      id: "gemini", reason: authentication === "unknown" ? "unknown" : "signedOut", canAttemptSetup: true,
    }])
    expect(mayChooseHost(inventory, "gemini")).toBe(true)
    expect(inventory.hosts[0]).toMatchObject({ account: { installation: "installed", authentication }, login: "unsupported" })
    expect(canSignInHost(inventory, "gemini")).toBe(false)
  }
})

test("managed Gemini setup does not make an absent, uninstalled or unqualified host selectable", () => {
  for (const state of [
    { qualification: "unqualified", installation: "installed" },
    { qualification: "qualified", installation: "uninstalled" },
    { qualification: "qualified", installation: "unknown" },
  ] as const) {
    const inventory = { kind: "known", hosts: [{
      id: "gemini", registration: "registered", providerID: Provider.ID.google, qualification: state.qualification,
      account: { installation: state.installation, authentication: "unknown" }, login: "unsupported",
    }] } satisfies HostInventory
    expect(mayChooseHost(inventory, "gemini")).toBe(false)
    expect(hostChoices(inventory, "gemini")[0]).not.toHaveProperty("canAttemptSetup")
  }
  expect(mayChooseHost({ kind: "known", hosts: [] }, "gemini")).toBe(false)
  expect(mayChooseHost({ kind: "legacy" }, "gemini", true)).toBe(false)
  expect(mayChooseHost({ kind: "unavailable" }, "gemini", true)).toBe(false)
})

test("Gemini session-based account discovery leaves Claude and every other host's account gate unchanged", () => {
  for (const id of ["claude-code", "glm", "fixture-other"]) {
    for (const authentication of ["unknown", "signed-out"] as const) {
      const inventory: HostInventory = { kind: "known", hosts: [{
        id, registration: "registered", qualification: "qualified",
        account: { installation: "installed", authentication }, login: "supported",
      }] }
      expect(mayChooseHost(inventory, id, true)).toBe(false)
      expect(hostChoices(inventory, id)).toEqual([{ id, reason: authentication === "unknown" ? "unknown" : "signedOut" }])
    }
  }
})

test("entrypoint must not switch to Claude on a legacy signed-in boolean when the modern registry excludes it", async () => {
  const { options, calls } = fixture({ signedIn: true })
  const location = { directory: "/repo/session", project: { id: "project", directory: "/repo/session" } }
  expect(await enableClaudeMode({ ...options, providers: { ...options.providers, executionHosts: async () => ({ location, data: [] }) } })).toBe(false)
  expect(calls.some((call) => JSON.stringify(call).includes("updateConfig"))).toBe(false)
})


const loginLocation = { directory: "/repo/login", project: { id: "project", directory: "/repo/login" } }
const loginURL = "https://login.example.test/authorize"
const loginInventory: HostInventory = { kind: "known", hosts: [
  { id: "claude-code", registration: "registered", qualification: "qualified",
    account: { installation: "unknown", authentication: "unknown" }, login: "supported" },
  { id: "fixture-other", registration: "registered", qualification: "unqualified",
    account: { installation: "installed", authentication: "signed-out" }, login: "supported" },
  { id: "fixture-blocked", registration: "registered", qualification: "unqualified",
    account: { installation: "uninstalled", authentication: "unknown" }, login: "supported" },
] }

test("generic login and code use the selected registered host and captured Location, even before execution qualification", async () => {
  const calls: unknown[] = []
  const client: ClaudeProviders & HostProviders = {
    ...providers(),
    executionHostLogin: async (input) => {
      calls.push(["start", input])
      return { location: loginLocation, data: { kind: "browser-code", url: loginURL } }
    },
    executionHostLoginCode: async (input) => {
      calls.push(["code", input])
      return { location: loginLocation, data: true }
    },
  }
  expect(canSignInHost(loginInventory, "fixture-other")).toBe(true)
  const result = await startHostSignIn(client, loginInventory, "fixture-other", "/repo/login")
  expect(result).toEqual({ attempt: { engine: "fixture-other", directory: "/repo/login", route: "host", kind: "browser-code", url: loginURL } })
  if (!("attempt" in result)) throw new Error("Login did not start")
  expect(await submitHostSignIn(client, result.attempt, " fixture#state ")).toEqual({ delivered: true })
  for (const id of ["fixture-blocked", "missing", "orchestra"])
    expect(await startHostSignIn(client, loginInventory, id)).toEqual({ error: undefined })
  expect(calls).toEqual([
    ["start", { engine: "fixture-other", location: { directory: "/repo/login" } }],
    ["code", { engine: "fixture-other", location: { directory: "/repo/login" }, code: "fixture#state" }],
  ])
})

test("only an explicitly missing modern Claude start can fall back; code remains on the route that opened the flow", async () => {
  const missing = new ClientError("UnexpectedStatus", { cause: { status: 404 } })
  const legacyCalls: string[] = []
  const client: ClaudeProviders & HostProviders = {
    ...providers({
      claudeCodeLogin: async () => { legacyCalls.push("start"); return { url: loginURL } },
      claudeCodeLoginCode: async () => { legacyCalls.push("code"); return true },
    }),
    executionHostLogin: async () => { throw missing },
    executionHostLoginCode: async () => { throw missing },
  }
  const result = await startHostSignIn(client, loginInventory, "claude-code", "/repo/login")
  if (!("attempt" in result)) throw new Error("Legacy login did not start")
  expect(result.attempt.route).toBe("legacy")
  expect(await submitHostSignIn(client, result.attempt, "fixture")).toEqual({ delivered: true })
  expect(await startHostSignIn(client, loginInventory, "fixture-other")).toEqual({ error: missing })
  const failure = new ClientError("UnexpectedStatus", { cause: { status: 503 } })
  expect(await startHostSignIn({ ...client, executionHostLogin: async () => { throw failure } }, loginInventory, "claude-code"))
    .toEqual({ error: failure })
  const invalid = await startHostSignIn({ ...client, executionHostLogin: async () => ({
    location: loginLocation, data: { kind: "browser-code", url: "javascript:alert(1)" },
  }) }, loginInventory, "claude-code")
  expect("error" in invalid).toBe(true)
  const code = await submitHostSignIn(client, { ...result.attempt, route: "host" }, "fixture")
  expect(code).toEqual({ error: missing })
  expect(await startHostSignIn(client, { kind: "unavailable" }, "claude-code")).toEqual({ error: undefined })
  expect(legacyCalls).toEqual(["start", "code"])
})


test("browser-only authorization requires no code transport and never submits a code or selects an engine", async () => {
  const calls: unknown[] = []
  const client: ClaudeProviders & HostProviders = {
    ...providers({
      claudeCodeLogin: async () => { calls.push("legacy-start"); return { url: loginURL } },
      claudeCodeLoginCode: async () => { calls.push("legacy-code"); return true },
    }),
    executionHostLogin: async (input) => {
      calls.push(["start", input])
      return { location: loginLocation, data: { kind: "browser-only", url: loginURL } }
    },
  }
  const result = await startHostSignIn(client, loginInventory, "fixture-other", "/repo/login")
  expect(result).toEqual({ attempt: { engine: "fixture-other", directory: "/repo/login", route: "host",
    kind: "browser-only", url: loginURL } })
  if (!("attempt" in result)) throw new Error("Browser authorization did not start")
  expect(await submitHostSignIn({ ...client, executionHostLoginCode: async () => {
    calls.push("modern-code"); return { location: loginLocation, data: true }
  } }, result.attempt, "fixture#state")).toEqual({ error: undefined })
  expect(await submitHostSignIn(client, { ...result.attempt, engine: "claude-code", route: "legacy" }, "fixture"))
    .toEqual({ error: undefined })
  expect(mayChooseHost(loginInventory, "fixture-other")).toBe(false)
  expect(calls).toEqual([["start", { engine: "fixture-other", location: { directory: "/repo/login" } }]])
})



test("managed browser lifecycle keeps exact engine, Location and attempt ID without fallback", async () => {
  const attemptID = "11111111-1111-4111-8111-111111111111"
  const calls: unknown[] = []
  const client: ClaudeProviders & HostProviders = {
    ...providers(),
    executionHostLogin: async () => ({ location: loginLocation, data: { kind: "browser-only", url: loginURL, attemptID } }),
    executionHostLoginStatus: async (input) => { calls.push(["status", input]); return { location: loginLocation, data: "pending" } },
    executionHostLoginCancel: async (input) => { calls.push(["cancel", input]); return { location: loginLocation, data: "cancelled" } },
  }
  const result = await startHostSignIn(client, loginInventory, "fixture-other", "/repo/login")
  if (!("attempt" in result)) throw new Error("Browser authorization did not start")
  expect(result.attempt.attemptID).toBe(attemptID)
  expect(await browserAttempt(client, result.attempt, "status")).toEqual({ status: "pending" })
  expect(await browserAttempt(client, result.attempt, "cancel")).toEqual({ status: "cancelled" })
  const input = { engine: "fixture-other", attemptID, location: { directory: "/repo/login" } }
  expect(calls).toEqual([["status", input], ["cancel", input]])
  expect(await browserAttempt(client, { ...result.attempt, attemptID: "invalid" }, "cancel")).toEqual({ error: undefined })
  expect(await browserAttempt(client, { ...result.attempt, route: "legacy" }, "cancel")).toEqual({ error: undefined })
  expect(await browserAttempt(client, { ...result.attempt, kind: "browser-code" }, "status")).toEqual({ error: undefined })
  expect(calls).toHaveLength(2)
  expect(await browserAttempt({ ...client, executionHostLoginCancel: async () => ({ location: loginLocation, data: "pending" }) },
    result.attempt, "cancel")).toEqual({ error: undefined })
  expect(await browserAttempt({ ...client, executionHostLoginStatus: async () => ({ location: loginLocation, data: null }) },
    result.attempt, "status")).toEqual({ status: null })
  const failure = new Error("offline")
  expect(await browserAttempt({ ...client, executionHostLoginCancel: async () => { throw failure } },
    result.attempt, "cancel")).toEqual({ error: failure })
})

