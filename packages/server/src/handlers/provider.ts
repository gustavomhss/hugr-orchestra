import { Catalog } from "@orchestra/core/catalog"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { Api } from "../api"
import { ProviderNotFoundError, ServiceUnavailableError } from "@orchestra/protocol/errors"
import { response } from "../location"
import { CatalogAvailability } from "@orchestra/core/host/catalog-availability"

export const ProviderHandler = HttpApiBuilder.group(Api, "server.provider", (handlers) =>
  Effect.gen(function* () {
    return handlers
      .handle(
        "provider.list",
        Effect.fn(function* () {
          const catalog = yield* Catalog.Service
          const additional = yield* CatalogAvailability.AdditionalProviders
          return yield* response(Effect.gen(function* () {
            const available = yield* catalog.provider.available()
            const extra = yield* additional(catalog)
            return [...available, ...extra.filter((provider) => !available.some((item) => item.id === provider.id))]
          }))
        }),
      )
      .handle(
        "provider.executionHosts.list",
        Effect.fn(function* () {
          const hosts = yield* ExecutionHost.Service
          return yield* response(ExecutionHost.statuses(hosts).pipe(Effect.map((value) => value ?? null)))
        }),
      )
      .handle(
        "provider.executionHosts.status",
        Effect.fn(function* (ctx) {
          const hosts = yield* ExecutionHost.Service
          return yield* response(ExecutionHost.status(hosts, ctx.params.engine))
        }),
      )
      .handle(
        "provider.executionHosts.login",
        Effect.fn(function* (ctx) {
          const hosts = yield* ExecutionHost.Service
          return yield* response(ExecutionHost.startLogin(hosts, ctx.params.engine).pipe(
            Effect.catchTag("ExecutionHost.LoginError", (error) =>
              Effect.fail(new ServiceUnavailableError({ message: error.message, service: ctx.params.engine })),
            ),
          ))
        }),
      )
      .handle(
        "provider.executionHosts.loginCode",
        Effect.fn(function* (ctx) {
          const hosts = yield* ExecutionHost.Service
          return yield* response(ExecutionHost.submitLoginCode(hosts, ctx.params.engine, ctx.payload.code).pipe(
            Effect.catchTag("ExecutionHost.LoginError", (error) =>
              Effect.fail(new ServiceUnavailableError({ message: error.message, service: ctx.params.engine })),
            ),
          ))
        }),
      )
      .handle(
        "provider.executionHosts.loginStatus",
        Effect.fn(function* (ctx) {
          const hosts = yield* ExecutionHost.Service
          return yield* response(ExecutionHost.loginAttempt(hosts, ctx.params.engine, ctx.params.attemptID, "status").pipe(
            Effect.catchTag("ExecutionHost.LoginError", (error) =>
              Effect.fail(new ServiceUnavailableError({ message: error.message, service: ctx.params.engine })),
            ),
          ))
        }),
      )
      .handle(
        "provider.executionHosts.loginCancel",
        Effect.fn(function* (ctx) {
          const hosts = yield* ExecutionHost.Service
          return yield* response(ExecutionHost.loginAttempt(hosts, ctx.params.engine, ctx.params.attemptID, "cancel").pipe(
            Effect.catchTag("ExecutionHost.LoginError", (error) =>
              Effect.fail(new ServiceUnavailableError({ message: error.message, service: ctx.params.engine })),
            ),
          ))
        }),
      )
      .handle(
        "provider.claudeCode.account",
        Effect.fn(function* () {
          const account = yield* ClaudeCodeAccount.Service
          return yield* account.account
        }),
      )
      .handle(
        "provider.claudeCode.login",
        Effect.fn(function* () {
          const account = yield* ClaudeCodeAccount.Service
          return yield* account.startLogin.pipe(
            Effect.catchTag("ClaudeCodeAccount.LoginError", (error) =>
              Effect.fail(new ServiceUnavailableError({ message: error.message, service: "claude-code" })),
            ),
          )
        }),
      )
      .handle(
        "provider.claudeCode.loginCode",
        Effect.fn(function* (ctx) {
          const account = yield* ClaudeCodeAccount.Service
          return yield* account.sendCode(ctx.payload.code)
        }),
      )
      .handle(
        "provider.get",
        Effect.fn(function* (ctx) {
          const catalog = yield* Catalog.Service
          const provider = yield* catalog.provider.get(ctx.params.providerID)
          if (!provider)
            return yield* new ProviderNotFoundError({
              providerID: ctx.params.providerID,
              message: `Provider not found: ${ctx.params.providerID}`,
            })
          return yield* response(Effect.succeed(provider))
        }),
      )
  }),
)
