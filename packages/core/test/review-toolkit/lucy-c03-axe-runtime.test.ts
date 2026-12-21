import { expect } from "bun:test"
import { Effect } from "effect"
import { LayerNode } from "../../src/effect/layer-node"
import { FSUtil } from "../../src/fs-util"
import { AppProcess } from "../../src/process"
import { ReviewAxeRuntime } from "../../src/review-toolkit/axe-runtime"
import { ToolSafetySandboxRuntime } from "../../src/tool-safety-sandbox-runtime"
import { expectSpawn } from "../fixture/omni-expect"
import { testEffect } from "../lib/effect"

const it = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, AppProcess.node])))

it.live("axe runtime rejects source markup rather than treating it as a document", () => Effect.gen(function* () {
  const document = Buffer.from('<img src=x onerror=alert(1)>')
  expect(ReviewAxeRuntime.images(document)).toBeUndefined()
  const outcome = yield* ReviewAxeRuntime.run({ document })
  expect(outcome.status).toBe("not-run")
  if (outcome.status === "not-run") expect(outcome.reason).toBe(
    process.platform === "linux" && process.arch === "x64" ? "invalid-image-metadata" : "unsupported-host",
  )
}))

it.live("axe runtime explicitly refuses a valid document on unsupported hosts", () => Effect.gen(function* () {
  const document = Buffer.from(JSON.stringify({ images: [{ alt: "Blue square" }] }))
  expect(ReviewAxeRuntime.images(document)).toEqual([{ alt: "Blue square" }])
  if (process.platform === "linux" && process.arch === "x64") return
  const outcome = yield* ReviewAxeRuntime.run({ document })
  expect(outcome.status).toBe("not-run")
  if (outcome.status === "not-run") expect(outcome.reason).toBe("unsupported-host")
}))

it.live.skipIf(process.env.ORCHESTRA_TEST_C03_NATIVE !== "true" || process.platform !== "linux" || process.arch !== "x64")("axe browser product sandbox detects missing alt in rendered fixed metadata", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  yield* ToolSafetySandboxRuntime.ready()
  const prepared = yield* ReviewAxeRuntime.prepare()
  expect(prepared.status, JSON.stringify(prepared)).toBe("prepared")
  const pass = yield* ReviewAxeRuntime.run({
    document: Buffer.from(JSON.stringify({ images: [{ alt: "Blue square" }, { alt: 'Céu azul & "mar" <paisagem>' }] })),
  })
  const fail = yield* ReviewAxeRuntime.run({ document: Buffer.from(JSON.stringify({ images: [{}] })) })
  expect(pass.status, JSON.stringify(pass)).toBe("pass")
  expect(fail.status, JSON.stringify(fail)).toBe("fail")
}), 600_000)
