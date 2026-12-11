import { ServiceUnavailableError } from "@orchestra/protocol/errors"
import { ModelExecution } from "@orchestra/schema/model-execution"
import { Schema } from "effect"
import { check, locationData } from "./assertions"
import { http, route } from "./dsl"
import type { Scenario } from "./types"

// A syntactically valid fixture identity exercises the handler, not just path validation.
const missingAttempt = {
  engine: "fixture-missing",
  attemptID: "22222222-2222-4222-8222-222222222222",
}

function unavailableAttempt(value: unknown) {
  const error = Schema.decodeUnknownSync(ServiceUnavailableError)(value)
  check(error.service === missingAttempt.engine, "attempt refusal identifies the selected engine")
  check(error.message === "Official harness sign-in is unavailable", "attempt refusal is sanitized")
}

export const providerScenarios: Scenario[] = [
  http.protected.get("/api/provider/execution-hosts/status", "v2.provider.executionHosts.list")
    .json(200, locationData((value) => {
      const decoded = Schema.decodeUnknownSync(ModelExecution.HostStatusList)(value)
      check(decoded !== null && decoded.length === 0, "isolated server has no registered execution hosts")
    })),
  http.protected.get("/api/provider/execution-hosts/{engine}/status", "v2.provider.executionHosts.status")
    .at((ctx) => ({
      path: route("/api/provider/execution-hosts/{engine}/status", { engine: "fixture-missing" }),
      headers: ctx.headers(),
    }))
    .probe({ path: "/api/provider/execution-hosts/fixture-missing/status" })
    .json(200, locationData((value) => {
      const decoded = Schema.decodeUnknownSync(ModelExecution.HostStatus)(value)
      check(decoded.id === "fixture-missing" && decoded.registration === "unregistered", "unknown identity stays unregistered")
    })),
  http.protected.post("/api/provider/execution-hosts/{engine}/login", "v2.provider.executionHosts.login")
    .at((ctx) => ({
      path: route("/api/provider/execution-hosts/{engine}/login", { engine: "fixture-missing" }),
      headers: ctx.headers(),
    }))
    .probe({ path: "/api/provider/execution-hosts/fixture-missing/login" })
    .status(503),
  http.protected.post("/api/provider/execution-hosts/{engine}/login/code", "v2.provider.executionHosts.loginCode")
    .at((ctx) => ({
      path: route("/api/provider/execution-hosts/{engine}/login/code", { engine: "fixture-missing" }),
      headers: ctx.headers(),
      body: { code: "fixture" },
    }))
    .probe({ path: "/api/provider/execution-hosts/fixture-missing/login/code", body: { code: "fixture" } })
    .status(503),
  http.protected.get("/api/provider/execution-hosts/{engine}/login/{attemptID}/status", "v2.provider.executionHosts.loginStatus")
    .at((ctx) => ({
      path: route("/api/provider/execution-hosts/{engine}/login/{attemptID}/status", missingAttempt),
      headers: ctx.headers(),
    }))
    .probe({ path: route("/api/provider/execution-hosts/{engine}/login/{attemptID}/status", missingAttempt) })
    .json(503, unavailableAttempt),
  http.protected.post("/api/provider/execution-hosts/{engine}/login/{attemptID}/cancel", "v2.provider.executionHosts.loginCancel")
    .at((ctx) => ({
      path: route("/api/provider/execution-hosts/{engine}/login/{attemptID}/cancel", missingAttempt),
      headers: ctx.headers(),
    }))
    .probe({ path: route("/api/provider/execution-hosts/{engine}/login/{attemptID}/cancel", missingAttempt) })
    .json(503, unavailableAttempt),
]
