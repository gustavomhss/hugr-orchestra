import { createServer } from "node:http"
import type { Socket } from "node:net"
import { join } from "node:path"
import type { IntegrationOAuthMethodRegistration } from "@orchestra/plugin/v2/effect/integration"
import { define } from "@orchestra/plugin/v2/effect/plugin"
import { Deferred, Effect } from "effect"
import type { Scope } from "effect"
import { Siwc } from "../../auth/siwc"
import { SiwcListener } from "../../auth/siwc-listener"
import { Credential } from "../../credential"
import { Global } from "../../global"
import { InstallationVersion } from "../../installation/version"
import { Integration } from "../../integration"
import { ModelV2 } from "../../model"
import { OauthCallbackPage } from "../../oauth/page"
import { ProviderV2 } from "../../provider"
import type { PluginInternal } from "../internal"

const clientID = "app_EMoamEEZ73f0CkXaXp7hrann"
const issuer = "https://auth.openai.com"
const callbackPort = 1455
const pollingSafetyMargin = 3000
const browserMethodID = Integration.MethodID.make("chatgpt-browser")
const headlessMethodID = Integration.MethodID.make("chatgpt-headless")

type Pkce = {
  verifier: string
  challenge: string
}

type TokenResponse = {
  id_token: string
  access_token: string
  refresh_token: string
  expires_in?: number
}

type Claims = {
  chatgpt_account_id?: string
  organizations?: Array<{ id: string }>
  "https://api.openai.com/auth"?: { chatgpt_account_id?: string }
}

const browser = {
  integrationID: Integration.ID.make("openai"),
  method: {
    id: browserMethodID,
    type: "oauth",
    label: "ChatGPT Pro/Plus (browser)",
  },
  authorize: () => authorizeBrowser(),
  refresh: (value) => refresh(browserMethodID, value),
} satisfies IntegrationOAuthMethodRegistration

// Internal port injection keeps isolated callback tests off the browser sign-in port.
export function authorizeBrowser(port = callbackPort) {
  return Effect.gen(function* () {
    const pkce = yield* Effect.promise(generatePKCE)
    const state = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)).buffer)
    const code = yield* Deferred.make<string, Error>()
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", `http://localhost:${port}`)
      if (url.pathname !== "/auth/callback") {
        response.writeHead(404).end("Not found")
        return
      }
      // Ignore unsolicited callbacks without consuming the pending authorization.
      if (url.searchParams.get("state") !== state) {
        response
          .writeHead(400, { "Content-Type": "text/html" })
          .end(OauthCallbackPage.error("Invalid OAuth state", { provider: "ChatGPT" }))
        return
      }
      const error = url.searchParams.get("error_description") ?? url.searchParams.get("error")
      const value = url.searchParams.get("code")
      if (error) {
        Effect.runFork(Deferred.fail(code, new Error(error)))
        response
          .writeHead(400, { "Content-Type": "text/html" })
          .end(OauthCallbackPage.error(error, { provider: "ChatGPT" }))
        return
      }
      if (!value) {
        response
          .writeHead(400, { "Content-Type": "text/html" })
          .end(OauthCallbackPage.error("Missing authorization code", { provider: "ChatGPT" }))
        return
      }
      Effect.runFork(Deferred.succeed(code, value))
      response.writeHead(200, { "Content-Type": "text/html" }).end(OauthCallbackPage.success({ provider: "ChatGPT" }))
    })
    const sockets = new Set<Socket>()
    server.on("connection", (socket) => {
      sockets.add(socket)
      socket.once("close", () => sockets.delete(socket))
    })
    const close = Effect.promise(() => new Promise<void>((resolve) => {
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
      server.listen(port, "localhost", () => resume(Effect.void))
    })
    const address = server.address()
    if (!address || typeof address === "string") return yield* Effect.die("Missing OAuth listener address")
    const redirect = `http://localhost:${address.port}/auth/callback`
    const callback = yield* Effect.cached(
      Deferred.await(code).pipe(
        Effect.flatMap((value) => exchange(value, redirect, pkce)),
        Effect.map((tokens) => credential(browserMethodID, tokens)),
        Effect.ensuring(close),
      ),
    )
    return {
      mode: "auto" as const,
      url: authorizeURL(redirect, pkce, state),
      instructions: "Complete authorization in your browser. This window will close automatically.",
      callback,
    }
  })
}

const headless = {
  integrationID: Integration.ID.make("openai"),
  method: {
    id: headlessMethodID,
    type: "oauth",
    label: "ChatGPT Pro/Plus (headless)",
  },
  authorize: () =>
    Effect.gen(function* () {
      const device = yield* request<{ device_auth_id: string; user_code: string; interval: string }>(
        `${issuer}/api/accounts/deviceauth/usercode`,
        {
          method: "POST",
          headers: headers("application/json"),
          body: JSON.stringify({ client_id: clientID }),
        },
      )
      const interval = Math.max(Number.parseInt(device.interval) || 5, 1) * 1000
      return {
        mode: "auto" as const,
        url: `${issuer}/codex/device`,
        instructions: `Enter code: ${device.user_code}`,
        callback: Effect.gen(function* () {
          while (true) {
            const response = yield* Effect.tryPromise({
              try: (signal) =>
                fetch(`${issuer}/api/accounts/deviceauth/token`, {
                  method: "POST",
                  headers: headers("application/json"),
                  body: JSON.stringify({ device_auth_id: device.device_auth_id, user_code: device.user_code }),
                  signal,
                }),
              catch: (cause) => cause,
            })
            if (response.ok) {
              const data = (yield* Effect.promise(() => response.json())) as {
                authorization_code: string
                code_verifier: string
              }
              return credential(
                headlessMethodID,
                yield* exchange(data.authorization_code, `${issuer}/deviceauth/callback`, {
                  verifier: data.code_verifier,
                  challenge: "",
                }),
              )
            }
            if (response.status !== 403 && response.status !== 404) {
              return yield* Effect.fail(new Error(`Device authorization failed: ${response.status}`))
            }
            yield* Effect.sleep(interval + pollingSafetyMargin)
          }
        }),
      }
    }),
  refresh: (value) => refresh(headlessMethodID, value),
} satisfies IntegrationOAuthMethodRegistration

export const OpenAIPlugin = define({
  id: "openai",
  effect: Effect.fn(function* (ctx) {
    const chatGPTPlan = {
      integrationID: Integration.ID.make("openai"),
      method: {
        id: Siwc.methodID,
        type: "oauth",
        label: "ChatGPT plan (Orchestra)",
        prompts: [{
          type: "select",
          key: "account",
          message: "ChatGPT account",
          options: [
            { label: "Connect a new account or workspace", value: "new" },
            { label: "Reconnect the active ChatGPT plan account", value: "saved" },
          ],
        }],
      },
      authorize: (inputs) => Effect.gen(function* () {
        const hostFile = join(Global.Path.state, "siwc", "host-id")
        if (inputs.account !== "saved") return yield* SiwcListener.authorize({ hostFile, methodID: Siwc.methodID })
        const connection = yield* ctx.integration.connection.active("openai")
        const credential = connection ? yield* ctx.integration.connection.resolve(connection) : undefined
        if (credential?.type !== "oauth" || credential.methodID !== Siwc.methodID)
          return yield* Effect.fail(new Error("Connect a new ChatGPT plan account first"))
        const registration = yield* Effect.try({
          try: () => Siwc.registration(credential.metadata),
          catch: (cause) => cause,
        })
        return yield* SiwcListener.authorize({ hostFile, methodID: Siwc.methodID, registration })
      }),
      refresh: (value) => Effect.tryPromise(() => Siwc.refresh(value)),
    } satisfies IntegrationOAuthMethodRegistration
    yield* ctx.integration.transform((draft) => {
      draft.method.update(chatGPTPlan)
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

function headers(contentType: string) {
  return { "Content-Type": contentType, "User-Agent": `orchestra/${InstallationVersion}` }
}

function exchange(code: string, redirect: string, pkce: Pkce) {
  return request<TokenResponse>(`${issuer}/oauth/token`, {
    method: "POST",
    headers: headers("application/x-www-form-urlencoded"),
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirect,
      client_id: clientID,
      code_verifier: pkce.verifier,
    }).toString(),
  })
}

function refresh(methodID: Integration.MethodID, value: Pick<Credential.OAuth, "refresh" | "metadata">) {
  return request<TokenResponse>(`${issuer}/oauth/token`, {
    method: "POST",
    headers: headers("application/x-www-form-urlencoded"),
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: value.refresh,
      client_id: clientID,
    }).toString(),
  }).pipe(
    Effect.map((tokens) => {
      const next = credential(methodID, tokens)
      return Credential.OAuth.make({ ...next, metadata: next.metadata ?? value.metadata })
    }),
  )
}

function request<A>(url: string, init: RequestInit) {
  return Effect.tryPromise({
    try: async (signal) => {
      const response = await fetch(url, { ...init, signal })
      if (!response.ok) throw new Error(`Request failed: ${response.status}`)
      return response.json() as Promise<A>
    },
    catch: (cause) => cause,
  })
}

function credential(methodID: Integration.MethodID, tokens: TokenResponse) {
  const accountID = extractAccountID(tokens)
  return Credential.OAuth.make({
    type: "oauth",
    methodID,
    refresh: tokens.refresh_token,
    access: tokens.access_token,
    expires: Date.now() + (tokens.expires_in ?? 3600) * 1000,
    metadata: accountID ? { accountID } : undefined,
  })
}

async function generatePKCE(): Promise<Pkce> {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
  const verifier = Array.from(crypto.getRandomValues(new Uint8Array(43)), (byte) => chars[byte % chars.length]).join("")
  const challenge = base64UrlEncode(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)))
  return { verifier, challenge }
}

function base64UrlEncode(buffer: ArrayBuffer) {
  return Buffer.from(buffer).toString("base64url")
}

function authorizeURL(redirect: string, pkce: Pkce, state: string) {
  return `${issuer}/oauth/authorize?${new URLSearchParams({
    response_type: "code",
    client_id: clientID,
    redirect_uri: redirect,
    scope: "openid profile email offline_access",
    code_challenge: pkce.challenge,
    code_challenge_method: "S256",
    id_token_add_organizations: "true",
    codex_cli_simplified_flow: "true",
    state,
    originator: "orchestra",
  })}`
}

function extractAccountID(tokens: TokenResponse) {
  return claim(tokens.id_token) ?? claim(tokens.access_token)
}

function claim(token: string) {
  const part = token.split(".")[1]
  if (!part) return
  try {
    const claims = JSON.parse(Buffer.from(part, "base64url").toString()) as Claims
    return (
      claims.chatgpt_account_id ??
      claims["https://api.openai.com/auth"]?.chatgpt_account_id ??
      claims.organizations?.[0]?.id
    )
  } catch {
    return
  }
}
