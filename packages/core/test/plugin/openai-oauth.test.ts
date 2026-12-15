import { generateKeyPairSync, sign } from "node:crypto"
import { renew } from "../../src/plugin/provider/chatgpt-plan"
import { get } from "node:http"
import { createConnection, createServer } from "node:net"
import { describe, expect, spyOn, test } from "bun:test"
import { Deferred, Effect, Exit, Fiber, Option, Scope } from "effect"
import { authorizeBrowser } from "@orchestra/core/plugin/provider/openai"

function callback(url: URL) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    get(url, { agent: false }, (response) => {
      const chunks: Buffer[] = []
      response.on("data", (chunk) => chunks.push(chunk))
      response.on("end", () => resolve({ status: response.statusCode!, body: Buffer.concat(chunks).toString() }))
    }).on("error", reject)
  })
}

async function attempt() {
  const scope = Scope.makeUnsafe()
  const flow = await Effect.runPromise(authorizeBrowser(0).pipe(Effect.provideService(Scope.Scope, scope)))
  const auth = new URL(flow.url)
  const url = new URL(auth.searchParams.get("redirect_uri")!)
  const state = auth.searchParams.get("state")!
  return { scope, flow, url, state, auth, close: () => Effect.runPromise(Scope.close(scope, Exit.void)) }
}

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 })
const registration = "oaiapp_test"
const grant = "chatgpt.tokens.use.direct"

function tokenExchange(auth: URL, fault = "") {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url")
  const header = encode({ alg: "RS256", kid: "test-key" })
  const claims = encode({ iss: "https://auth.openai.com", sub: "subject", aud: fault === "aud" ? "other" : registration,
    exp: Math.floor(Date.now() / 1000) + (fault === "expired" ? -10 : 300),
    nonce: fault === "nonce" ? "other" : auth.searchParams.get("nonce") })
  const unsigned = header + "." + claims
  const signature = sign("sha256", Buffer.from(unsigned), keys.privateKey).toString("base64url")
  return spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    if (String(url) === "https://auth.openai.com/.well-known/jwks.json")
      return Response.json({ keys: [{ ...keys.publicKey.export({ format: "jwk" }), kid: "test-key" }] })
    if (String(url) === "https://api.openai.com/v1/models") {
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer dummy-access")
      return Response.json({ models: [{ slug: "test-model", visibility: "list" }, { slug: "hidden", visibility: "hide" }] })
    }
    expect(String(url)).toBe("https://auth.openai.com/api/accounts/oauth/token")
    const body = new URLSearchParams(String(init?.body))
    expect(body.get("client_id")).toBe(registration)
    expect(body.get("resource")).toBe("https://api.openai.com/v1")
    if (body.get("grant_type") === "refresh_token") {
      expect(body.get("refresh_token")).toBe("dummy-refresh")
      return Response.json({ access_token: "dummy-access", ...(fault === "revoked" && { scope: "openid" }) })
    }
    expect(body.get("code")).toBe("dummy-code")
    expect(body.get("code_verifier")?.length).toBe(43)
    expect(body.get("redirect_uri")).toBe(auth.searchParams.get("redirect_uri"))
    return Response.json({ access_token: "dummy-access", refresh_token: "dummy-refresh",
      scope: fault === "permission" ? "openid profile" : "openid resource.invoke " + grant,
      id_token: unsigned + "." + (fault === "signature" ? "corrupt" : signature) })
  }, { preconnect: fetch.preconnect }))
}

async function heldRequest(url: URL) {
  const socket = createConnection({ port: Number(url.port), host: url.hostname })
  // Seeing the 404 proves the server accepted this request. Its declared body
  // remains incomplete while another connection delivers the real OAuth callback.
  await new Promise<void>((resolve, reject) => {
    socket.once("error", reject)
    socket.once("data", () => resolve())
    socket.once("connect", () => socket.write(
      "POST /favicon.ico HTTP/1.1\r\nHost: localhost\r\nContent-Length: 100\r\nConnection: keep-alive\r\n\r\nx",
    ))
  })
  expect(socket.destroyed).toBe(false)
  return { socket, closed: new Promise<void>((resolve) => socket.once("close", () => resolve())) }
}

function bounded<T>(promise: Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("OAuth cleanup waited for an unrelated request")), 2000)
    promise.then((value) => { clearTimeout(timer); resolve(value) }, (error) => { clearTimeout(timer); reject(error) })
  })
}

describe("ChatGPT OAuth loopback callback", () => {
  test("registers the actual app, validates the plan and refreshes with the issued client", async () => {
    const login = await attempt()
    const exchange = tokenExchange(login.auth)
    try {
      const params = login.auth.searchParams
      expect(login.auth.pathname).toBe("/api/accounts/authorize")
      expect(params.get("client_id")).toBe("dynamic_agent_client")
      expect(params.get("agent_name_hint")).toBe("HuGR Orchestra")
      expect(params.get("scope")?.split(" ")).toEqual(expect.arrayContaining(["resource.invoke", grant]))
      expect(params.get("ext_agent_host_id")).toMatch(/^urn:uuid:/)
      expect(login.url.hostname).toBe("127.0.0.1")
      login.url.search = new URLSearchParams({ code: "dummy-code", state: login.state, client_id: registration }).toString()
      expect((await callback(login.url)).status).toBe(200)
      const result = await Effect.runPromise(login.flow.callback)
      const next = await renew(result, new AbortController().signal)
      expect(next.refresh).toBe("dummy-refresh")
      const expected = { clientID: registration, subject: "subject", grant, models: ["test-model"] }
      expect(result.metadata).toEqual(expected)
      expect(next.metadata).toEqual(expected)
    } finally {
      await login.close()
      exchange.mockRestore()
    }
  })

  test("never refreshes a legacy registration or accepts a downgraded grant", async () => {
    const login = await attempt()
    const exchange = tokenExchange(login.auth, "revoked")
    try {
      const signal = new AbortController().signal
      const legacy = { refresh: "dummy-refresh", metadata: { accountID: "old" } }
      await expect(renew(legacy, signal)).rejects.toThrow("Reconnect OpenAI")
      expect(exchange).not.toHaveBeenCalled()
      const metadata = { clientID: registration, subject: "subject", grant }
      await expect(renew({ ...legacy, metadata }, signal)).rejects.toThrow("Reconnect OpenAI")
      expect(exchange).toHaveBeenCalledTimes(1)
    } finally {
      await login.close()
      exchange.mockRestore()
    }
  })

  for (const fault of ["permission", "signature", "expired", "aud", "nonce", "missing-client"]) {
    test("rejects an incomplete grant: " + fault, async () => {
      const login = await attempt()
      const exchange = tokenExchange(login.auth, fault)
      try {
        login.url.search = new URLSearchParams({ code: "dummy-code", state: login.state,
          ...(fault === "missing-client" ? {} : { client_id: registration }) }).toString()
        const page = await callback(login.url)
        expect(page.status).toBe(400)
        expect(page.body).not.toContain("dummy-access")
        expect(Exit.isFailure(await Effect.runPromise(Effect.exit(login.flow.callback)))).toBe(true)
        if (fault === "missing-client") expect(exchange).not.toHaveBeenCalled()
      } finally {
        await login.close()
        exchange.mockRestore()
      }
    })
  }

  test("unknown state and unrelated requests leave the real login pending before a valid callback", async () => {
    const login = await attempt()
    const exchange = tokenExchange(login.auth)
    const settled = Effect.runSync(Deferred.make<Exit.Exit<unknown, unknown>>())
    const waiting = Effect.runFork(login.flow.callback.pipe(Effect.exit, Effect.flatMap((exit) => Deferred.succeed(settled, exit))))
    try {
      for (const query of [
        "error=denied",
        "error=denied&state=wrong",
        "error_description=denied&state=wrong",
        "code=dummy-code",
        "code=dummy-code&state=wrong",
        "",
        `state=${login.state}`,
      ]) {
        const url = new URL(login.url)
        url.search = query
        expect((await callback(url)).status).toBe(400)
        await Effect.runPromise(Effect.yieldNow)
        expect(Option.isNone(Effect.runSync(Deferred.poll(settled)))).toBe(true)
        expect(exchange).not.toHaveBeenCalled()
      }
      const unrelated = new URL("/favicon.ico", login.url)
      expect((await callback(unrelated)).status).toBe(404)
      expect(Option.isNone(Effect.runSync(Deferred.poll(settled)))).toBe(true)
      login.url.search = new URLSearchParams({ code: "dummy-code", state: login.state, client_id: registration }).toString()
      expect((await callback(login.url)).status).toBe(200)
      const result = await Effect.runPromise(Deferred.await(settled))
      expect(Exit.isSuccess(result)).toBe(true)
      expect(exchange).toHaveBeenCalledTimes(3)
      await Effect.runPromise(login.flow.callback)
      expect(exchange).toHaveBeenCalledTimes(3)
      await expect(callback(login.url)).rejects.toBeDefined()
    } finally {
      await Effect.runPromise(Fiber.interrupt(waiting))
      await login.close()
      exchange.mockRestore()
    }
  })

  test("only an error bound to the expected state fails the login and closes the listener", async () => {
    const login = await attempt()
    const exchange = tokenExchange(login.auth)
    try {
      login.url.search = new URLSearchParams({ error: "access_denied", state: login.state }).toString()
      expect((await callback(login.url)).status).toBe(400)
      login.url.search = new URLSearchParams({ code: "dummy-code", state: login.state, client_id: registration }).toString()
      expect((await callback(login.url)).status).toBe(400)
      const result = await Effect.runPromise(Effect.exit(login.flow.callback))
      expect(Exit.isFailure(result)).toBe(true)
      expect(String(result)).toContain("access_denied")
      expect(exchange).not.toHaveBeenCalled()
      await expect(callback(login.url)).rejects.toBeDefined()
    } finally {
      await login.close()
      exchange.mockRestore()
    }
  })

  test("closing the authorization scope releases an unused listener", async () => {
    const login = await attempt()
    await login.close()
    await expect(callback(login.url)).rejects.toBeDefined()
  })

  test("a held incomplete request cannot withhold credentials or listener cleanup", async () => {
    const login = await attempt()
    const exchange = tokenExchange(login.auth)
    const held = await heldRequest(login.url)
    try {
      login.url.search = new URLSearchParams({ code: "dummy-code", state: login.state, client_id: registration }).toString()
      const page = await callback(login.url)
      expect(page.status).toBe(200)
      expect(page.body).toContain("</html>")
      const credential = await bounded(Effect.runPromise(login.flow.callback))
      expect(credential.access).toBe("dummy-access")
      expect(credential.metadata).toMatchObject({ clientID: registration, subject: "subject", models: ["test-model"] })
      expect(exchange).toHaveBeenCalledTimes(3)
      await bounded(held.closed)
      await expect(callback(login.url)).rejects.toBeDefined()
    } finally {
      held.socket.destroy()
      await login.close()
      exchange.mockRestore()
    }
  })

  test("scope shutdown closes a held incomplete request and the listener", async () => {
    const login = await attempt()
    const held = await heldRequest(login.url)
    try {
      await bounded(login.close())
      await bounded(held.closed)
      await expect(callback(login.url)).rejects.toBeDefined()
    } finally {
      held.socket.destroy()
      await login.close()
    }
  })

  test("an occupied port retains the actionable sign-in conflict error", async () => {
    const listener = createServer()
    // Reserve both IPv6 and IPv4 loopback bindings: Bun HTTP and net can
    // resolve localhost to different families, so a single-family bind is insufficient.
    await new Promise<void>((resolve, reject) => {
      listener.once("error", reject)
      listener.listen({ port: 0, host: "::", ipv6Only: false, exclusive: true }, resolve)
    })
    const address = listener.address()
    if (!address || typeof address === "string") throw new Error("Missing test listener address")
    const scope = Scope.makeUnsafe()
    try {
      const result = await Effect.runPromise(
        authorizeBrowser(address.port).pipe(Effect.provideService(Scope.Scope, scope), Effect.exit),
      )
      expect(Exit.isFailure(result)).toBe(true)
      expect(String(result)).toContain("already in use, likely by another ChatGPT or Codex sign-in")
    } finally {
      await Effect.runPromise(Scope.close(scope, Exit.void))
      await new Promise<void>((resolve) => listener.close(() => resolve()))
    }
  })
})
