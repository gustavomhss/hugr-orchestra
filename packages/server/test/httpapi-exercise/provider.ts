import { ModelExecution } from "@orchestra/schema/model-execution"
import { Schema } from "effect"
import { check, locationData } from "./assertions"
import { http, route } from "./dsl"
import type { Scenario } from "./types"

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
]
