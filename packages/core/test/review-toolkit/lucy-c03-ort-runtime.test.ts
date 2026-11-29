import { expect } from "bun:test"
import { Effect } from "effect"
import { LayerNode } from "../../src/effect/layer-node"
import { AppProcess } from "../../src/process"
import { ReviewOrtEval } from "../../src/review-toolkit/ort-eval"
import { ReviewOrtProjection } from "../../src/review-toolkit/ort-projection"
import { expectSpawn } from "../fixture/omni-expect"
import { testEffect } from "../lib/effect"

const it = testEffect(LayerNode.compile(LayerNode.group([AppProcess.node])))
const document = (licenses: string[], config: Record<string, unknown> = {}) => Buffer.from(JSON.stringify({
  repository: { config }, analyzer: { result: { packages: [{ id: "NPM::example:1.0.0", declared_licenses: licenses }] } },
}))

it.live("ORT projection rejects repository configuration and freezes only supported facts", () => Effect.sync(() => {
  expect(ReviewOrtProjection.project(document(["MIT"], { excludes: {} }))).toBeUndefined()
  const projected = ReviewOrtProjection.project(document(["MIT"]))
  expect(projected).toBeDefined()
  expect(projected?.toString("utf8")).toContain('"declared_licenses":["MIT"]')
}))

it.live("ORT refuses evaluation before explicit preparation", () => Effect.gen(function* () {
  expect((yield* ReviewOrtEval.run({ document: document(["MIT"]) })).status).toBe("not-run")
}))

it.live.skipIf(process.env.ORCHESTRA_TEST_C03_ORT_RUNTIME !== "true")(
  "ORT installed closure evaluates real license facts in the sandbox", () => Effect.gen(function* () {
    if (process.platform !== "linux" || process.arch !== "x64") {
      expect(yield* ReviewOrtEval.prepare()).toEqual({ status: "not-run", reason: "ort-platform-unsupported" })
      return
    }
    expectSpawn(import.meta.path)
    const { jail } = yield* Effect.promise(() => import("../lib/sandbox-host"))
    expect(jail).toBeTruthy()
    const ready = yield* ReviewOrtEval.prepare()
    expect(ready.status).toBe("ready")
    const clean = yield* ReviewOrtEval.run({ document: document(["MIT"]) })
    const missing = yield* ReviewOrtEval.run({ document: document([]) })
    expect(clean.status, JSON.stringify(clean)).toBe("pass")
    expect(missing.status, JSON.stringify(missing)).toBe("fail")
    if (clean.status === "pass" && missing.status === "fail") {
      expect(missing.messages).toContain("Dependency has no concluded or declared license.")
      expect(ReviewOrtEval.replay(document([]), clean.raw).status).toBe("acquisition-error")
      expect(ReviewOrtEval.replay(document(["MIT"]), missing.raw).status).toBe("acquisition-error")
    }
  }), 900_000)
