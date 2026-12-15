import { createServer } from "node:http"
import type { Socket } from "node:net"
import type { IntegrationOAuthMethodRegistration } from "@orchestra/plugin/v2/effect/integration"
import { define } from "@orchestra/plugin/v2/effect/plugin"
import { Deferred, Effect } from "effect"
import type { Scope } from "effect"
import { Credential } from "../../credential"
import { Global } from "../../global"
import * as Plan from "./chatgpt-plan"
import { Integration } from "../../integration"
import { ModelV2 } from "../../model"
import { OauthCallbackPage } from "../../oauth/page"
import { ProviderV2 } from "../../provider"
import type { PluginInternal } from "../internal"

const callbackPort = 1455
const browserMethodID = Integration.MethodID.make("chatgpt-browser")
const headlessMethodID = Integration.MethodID.make("chatgpt-headless")

function method(id: Integration.MethodID, label: string): IntegrationOAuthMethodRegistration {
  return {
    integrationID: Integration.ID.make("openai"),
    method: { id, type: "oauth", label },
    authorize: () => authorizeBrowser(id === browserMethodID ? 0 : callbackPort, id),
    refresh: (value) => Effect.tryPromise({
      try: (signal) => Plan.renew(value, signal),
      catch: (cause) => cause,
    }).pipe(Effect.map((next) => Credential.OAuth.make({ ...next, type: "oauth", methodID: id }))),
  }
}

const browser = method(browserMethodID, "Continue with ChatGPT")
const headless = method(headlessMethodID, "Continue with ChatGPT (forward port 1455)")

export function authorizeBrowser(port = 0, methodID = browserMethodID) {
  return Effect.gen(function* () {
    const host = yield* Effect.tryPromise(() => Plan.hostID(Global.Path.data))
    const pkce = yield* Effect.promise(generatePKCE)
    const state = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)).buffer)
    const nonce = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)).buffer)
    const code = yield* Deferred.make<Credential.OAuth, Error>()
    const controller = new AbortController()
    let pending = true
    const server = createServer(async (request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1")
      response.setHeader("Cache-Control", "no-store")
      response.setHeader("Referrer-Policy", "no-referrer")
      if (request.method !== "GET" || url.pathname !== "/auth/callback") {
        response.writeHead(404).end("Not found")
        return
      }
      function fail(message: string) {
        response.writeHead(400, { "Content-Type": "text/html" }).end(OauthCallbackPage.error(message, { provider: "ChatGPT" }))
      }
      if (!pending || url.searchParams.get("state") !== state || url.searchParams.getAll("state").length !== 1)
        return fail("Invalid or expired OAuth state")
      const value = url.searchParams.get("code")
      if (!value && !url.searchParams.has("error") && !url.searchParams.has("error_description"))
        return fail("Missing authorization code")
      pending = false
      try {
        if (!value || url.searchParams.has("error") || url.searchParams.has("error_description"))
          throw new Error("access_denied")
        const result = await Plan.exchange({
          code: value, clientID: url.searchParams.get("client_id") ?? undefined,
          redirect, verifier: pkce.verifier, nonce,
        }, controller.signal)
        const credential = Credential.OAuth.make({ type: "oauth", methodID, ...result })
        response.writeHead(200, { "Content-Type": "text/html" }).end(OauthCallbackPage.success({ provider: "ChatGPT" }))
        Effect.runFork(Deferred.succeed(code, credential))
      } catch (error) {
        const message = error instanceof Error && error.message === "access_denied" ? "access_denied" : Plan.reconnect
        fail(message)
        Effect.runFork(Deferred.fail(code, new Error(message)))
      }
    })
    const sockets = new Set<Socket>()
    server.on("connection", (socket) => {
      sockets.add(socket)
      socket.once("close", () => sockets.delete(socket))
    })
    const close = Effect.promise(() => new Promise<void>((resolve) => {
      controller.abort()
      // Stop accepting immediately; bound drainage so unrelated partial requests
      // cannot withhold credentials or scope closure. Give callback HTML a flush turn.
      const timer = setTimeout(() => {
        for (const socket of sockets) socket.destroy()
        resolve()
      }, 100)
      server.close(() => {
        clearTimeout(timer)
        resolve()
      })
    }))
    yield* Effect.addFinalizer(() => close)
    yield* Effect.callback<void, Error>((resume) => {
      server.once("error", (error: NodeJS.ErrnoException) =>
        resume(
          Effect.fail(
            error.code === "EADDRINUSE"
              ? new Error(
                  `Port ${port} is already in use, likely by another ChatGPT or Codex sign-in. Finish or close it, then try again.`,
                )
              : error,
          ),
        ),
      )
      server.listen(port, "127.0.0.1", () => resume(Effect.void))
    })
    const address = server.address()
    if (!address || typeof address === "string") return yield* Effect.die("Missing OAuth listener address")
    const redirect = `http://127.0.0.1:${address.port}/auth/callback`
    const callback = yield* Effect.cached(Deferred.await(code).pipe(Effect.ensuring(close)))
    return {
      mode: "auto" as const,
      url: Plan.authorization(redirect, state, nonce, pkce.challenge, host),
      instructions: methodID === headlessMethodID
        ? "Forward 127.0.0.1:1455 to port 1455 on this host before opening the sign-in link."
        : "Approve ChatGPT plan usage for HuGR Orchestra in your browser.",
      callback,
    }
  })
}

export const OpenAIPlugin = define({
  id: "openai",
  effect: Effect.fn(function* (ctx) {
    yield* ctx.integration.transform((draft) => {
      draft.method.update(browser)
      draft.method.update(headless)
    })
    yield* ctx.catalog.transform(
      Effect.fn(function* (evt) {
        for (const item of evt.provider.list()) {
          if (item.provider.api.type !== "aisdk") continue
          if (item.provider.api.package !== "@ai-sdk/openai") continue
          if (!item.models.has(ModelV2.ID.make("gpt-5-chat-latest"))) continue
          evt.model.update(item.provider.id, ModelV2.ID.make("gpt-5-chat-latest"), (model) => {
            // OpenAIPlugin sends OpenAI models through Responses; this alias is a
            // chat-completions-only model, so hide it only from OpenAI's catalog.
            model.enabled = false
          })
        }
      }),
    )
    yield* ctx.aisdk.sdk(
      Effect.fn(function* (evt) {
        if (evt.package !== "@ai-sdk/openai") return
        const mod = yield* Effect.promise(() => import("@ai-sdk/openai"))
        evt.sdk = mod.createOpenAI(evt.options)
      }),
    )
    yield* ctx.aisdk.language(
      Effect.fn(function* (evt) {
        if (evt.model.providerID !== ProviderV2.ID.openai) return
        evt.language = evt.sdk.responses(evt.model.api.id)
      }),
    )
  }),
} satisfies PluginInternal.Plugin<PluginInternal.Requirements | Scope.Scope>)

async function generatePKCE(): Promise<{ verifier: string; challenge: string }> {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
  const verifier = Array.from(crypto.getRandomValues(new Uint8Array(43)), (byte) => chars[byte % chars.length]).join("")
  const challenge = base64UrlEncode(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)))
  return { verifier, challenge }
}

function base64UrlEncode(buffer: ArrayBuffer) {
  return Buffer.from(buffer).toString("base64url")
}
