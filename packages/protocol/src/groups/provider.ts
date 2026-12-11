import { Provider } from "@orchestra/schema/provider"
import { Agent } from "@orchestra/schema/agent"
import { ModelExecution } from "@orchestra/schema/model-execution"
import { Location } from "@orchestra/schema/location"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/unstable/httpapi"
import { ProviderNotFoundError, ServiceUnavailableError } from "../errors"
import { LocationQuery, locationQueryOpenApi } from "./location"

const ClaudeCodeAccount = Schema.Struct({
  signedIn: Schema.Boolean,
  email: Schema.String.pipe(Schema.optional),
  subscription: Schema.String.pipe(Schema.optional),
}).annotate({ identifier: "ClaudeCodeAccount" })

export const ProviderGroup = HttpApiGroup.make("server.provider")
  .add(
    HttpApiEndpoint.get("provider.list", "/api/provider", {
      query: LocationQuery,
      success: Location.response(Schema.Array(Provider.Info)),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "v2.provider.list",
          summary: "List providers",
          description: "Retrieve active AI providers so clients can show provider availability and configuration.",
        }),
      ),
  )
  .add(
    HttpApiEndpoint.get("provider.get", "/api/provider/:providerID", {
      params: { providerID: Provider.ID },
      query: LocationQuery,
      success: Location.response(Provider.Info),
      error: [ProviderNotFoundError, ServiceUnavailableError],
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "v2.provider.get",
          summary: "Get provider",
          description: "Retrieve a single AI provider so clients can inspect its availability and endpoint settings.",
        }),
      ),
  )
  .add(
    HttpApiEndpoint.get("provider.executionHosts.list", "/api/provider/execution-hosts/status", {
      query: LocationQuery,
      success: Location.response(ModelExecution.HostStatusList),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(OpenApi.annotations({
        identifier: "v2.provider.executionHosts.list",
        summary: "List execution host status",
        description: "Read registered harness observations in this Location. Null means a legacy registry cannot enumerate hosts.",
      })),
  )
  .add(
    HttpApiEndpoint.get("provider.executionHosts.status", "/api/provider/execution-hosts/:engine/status", {
      params: { engine: Agent.EngineID },
      query: LocationQuery,
      success: Location.response(ModelExecution.HostStatus),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(OpenApi.annotations({
        identifier: "v2.provider.executionHosts.status",
        summary: "Get execution host status",
        description: "Observe one engine by its registered identity, without exposing credentials or asserting model readiness.",
      })),
  )
  .add(
    HttpApiEndpoint.post("provider.executionHosts.login", "/api/provider/execution-hosts/:engine/login", {
      params: { engine: Agent.EngineID },
      query: LocationQuery,
      success: Location.response(ModelExecution.HostLoginStart),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(OpenApi.annotations({
        identifier: "v2.provider.executionHosts.login",
        summary: "Start the registered harness's official sign-in",
        description: "Start an implemented adapter-owned browser-code or browser-only flow. No credential or model prompt is returned.",
      })),
  )
  .add(
    HttpApiEndpoint.post("provider.executionHosts.loginCode", "/api/provider/execution-hosts/:engine/login/code", {
      params: { engine: Agent.EngineID },
      query: LocationQuery,
      payload: Schema.Struct({ code: Schema.String }),
      success: Location.response(Schema.Boolean),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(OpenApi.annotations({
        identifier: "v2.provider.executionHosts.loginCode",
        summary: "Submit an official harness sign-in code",
        description: "Pass the owner's code only to a registered browser-code flow. Browser-only flows refuse code submission. Never echo the code.",
      })),
  )
  .add(
    HttpApiEndpoint.get("provider.executionHosts.loginStatus", "/api/provider/execution-hosts/:engine/login/:attemptID/status", {
      params: { engine: Agent.EngineID, attemptID: ModelExecution.HostLoginAttemptID },
      query: LocationQuery,
      success: Location.response(Schema.NullOr(ModelExecution.HostLoginAttemptStatus)),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(OpenApi.annotations({
        identifier: "v2.provider.executionHosts.loginStatus",
        summary: "Observe an official browser authorization attempt",
        description: "Read only the exact adapter-owned attempt. Null means missing or superseded. Completion is not account or model readiness.",
      })),
  )
  .add(
    HttpApiEndpoint.post("provider.executionHosts.loginCancel", "/api/provider/execution-hosts/:engine/login/:attemptID/cancel", {
      params: { engine: Agent.EngineID, attemptID: ModelExecution.HostLoginAttemptID },
      query: LocationQuery,
      success: Location.response(Schema.NullOr(ModelExecution.HostLoginAttemptStatus)),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(OpenApi.annotations({
        identifier: "v2.provider.executionHosts.loginCancel",
        summary: "Cancel an official browser authorization attempt",
        description: "Cancel only the exact owned attempt and return its joined terminal outcome. Null means missing or superseded.",
      })),
  )
  .add(
    HttpApiEndpoint.get("provider.claudeCode.account", "/api/provider/claude-code/account", {
      success: ClaudeCodeAccount,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "v2.provider.claudeCode.account",
        summary: "Get Claude Code account",
        description:
          "Whether the Claude Code binary Claude mode runs is signed in, with the account email and subscription. No credential is returned.",
      }),
    ),
  )
  .add(
    HttpApiEndpoint.post("provider.claudeCode.login", "/api/provider/claude-code/login", {
      success: Schema.Struct({ url: Schema.String }).annotate({ identifier: "ClaudeCodeLogin" }),
      error: ServiceUnavailableError,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "v2.provider.claudeCode.login",
        summary: "Start Claude Code sign-in",
        description:
          "Run `claude auth login --claudeai` with the binary Claude mode runs. Claude Code opens the browser itself; the returned URL is its manual fallback, whose page shows a code to send to the login code route. Sign-in continues in the background; the account route reports the result.",
      }),
    ),
  )
  .add(
    HttpApiEndpoint.post("provider.claudeCode.loginCode", "/api/provider/claude-code/login/code", {
      payload: Schema.Struct({ code: Schema.String }),
      success: Schema.Boolean,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "v2.provider.claudeCode.loginCode",
        summary: "Send Claude Code sign-in code",
        description: "Hand the code shown by the fallback sign-in page to the running Claude Code sign-in.",
      }),
    ),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "providers",
      description: "Experimental provider routes.",
    }),
  )
