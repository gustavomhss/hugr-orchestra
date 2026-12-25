import { afterEach, describe, expect, test } from "bun:test"
import { NodeFileSystem } from "@effect/platform-node"
import { Effect, Layer, Logger } from "effect"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { fileLogger, Logging } from "../../src/observability/logging"
import { resource } from "../../src/observability/otlp"

const otelResourceAttributes = process.env.OTEL_RESOURCE_ATTRIBUTES
const orchestraClient = process.env.ORCHESTRA_CLIENT

afterEach(() => {
  if (otelResourceAttributes === undefined) delete process.env.OTEL_RESOURCE_ATTRIBUTES
  else process.env.OTEL_RESOURCE_ATTRIBUTES = otelResourceAttributes

  if (orchestraClient === undefined) delete process.env.ORCHESTRA_CLIENT
  else process.env.ORCHESTRA_CLIENT = orchestraClient
})

describe("resource", () => {
  test("parses and decodes OTEL resource attributes", () => {
    process.env.OTEL_RESOURCE_ATTRIBUTES =
      "service.namespace=hugr,team=platform%2Cobservability,label=hello%3Dworld,key%2Fname=value%20here"

    expect(resource().attributes).toMatchObject({
      "service.namespace": "hugr",
      team: "platform,observability",
      label: "hello=world",
      "key/name": "value here",
    })
  })

  test("drops OTEL resource attributes when any entry is invalid", () => {
    process.env.OTEL_RESOURCE_ATTRIBUTES = "service.namespace=hugr,broken"

    expect(resource().attributes["service.namespace"]).toBeUndefined()
    expect(resource().attributes["orchestra.client"]).toBeDefined()
  })

  test("keeps built-in attributes when env values conflict", () => {
    process.env.ORCHESTRA_CLIENT = "cli"
    process.env.OTEL_RESOURCE_ATTRIBUTES =
      "orchestra.client=web,service.instance.id=override,service.namespace=hugr"

    expect(resource().attributes).toMatchObject({
      "orchestra.client": "cli",
      "service.namespace": "hugr",
    })
    expect(resource().attributes["service.instance.id"]).not.toBe("override")
    expect(resource().attributes["orchestra.run"]).toMatch(/^[0-9a-f]{8}$/)
  })
})

test("file logger appends concurrent runs with a run on every line", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orchestra-log-test-"))
  await using _ = {
    async [Symbol.asyncDispose]() {
      await fs.rm(dir, { recursive: true, force: true })
    },
  }
  const file = path.join(dir, "orchestra.log")
  const write = (runID: string) =>
    Effect.forEach(
      Array.from({ length: 50 }, (_, index) => index),
      (index) => Effect.logInfo(`entry-${index}`),
    ).pipe(
      Effect.provide(Logger.layer([fileLogger(file, runID)]).pipe(Layer.provide(NodeFileSystem.layer), Layer.orDie)),
      Effect.scoped,
    )

  await Effect.runPromise(Effect.all([write("run-a"), write("run-b")], { concurrency: "unbounded" }))

  const lines = (await Bun.file(file).text()).trim().split("\n")
  expect(lines).toHaveLength(100)
  expect(lines.filter((line) => line.includes("run=run-a"))).toHaveLength(50)
  expect(lines.filter((line) => line.includes("run=run-b"))).toHaveLength(50)
  expect(lines.every((line) => line.startsWith("timestamp=") && line.includes(" level=INFO "))).toBe(true)
  expect(lines.every((line) => !line.includes(" fiber="))).toBe(true)
  expect(lines.every((line) => !line.startsWith("{"))).toBe(true)
})

test("file logger flattens nested objects", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orchestra-log-test-"))
  await using _ = {
    async [Symbol.asyncDispose]() {
      await fs.rm(dir, { recursive: true, force: true })
    },
  }
  const file = path.join(dir, "orchestra.log")

  await Effect.logInfo("request complete", {
    request: { method: "GET", timing: { duration: 42 } },
    tags: ["api", "test"],
  }).pipe(
    Effect.annotateLogs({ session: { id: "session-1" } }),
    Effect.provide(Logger.layer([fileLogger(file, "run-a")]).pipe(Layer.provide(NodeFileSystem.layer), Layer.orDie)),
    Effect.scoped,
    Effect.runPromise,
  )

  const line = (await Bun.file(file).text()).trim()
  expect(line).toContain('message="request complete"')
  expect(line).toContain("request.method=GET")
  expect(line).toContain("request.timing.duration=42")
  expect(line).toContain('tags="[\\\"api\\\",\\\"test\\\"]"')
  expect(line).toContain("session.id=session-1")
  expect(line).not.toContain("request={")
})

test("file logger creates an owner-only log and rotates one past the cap", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orchestra-log-test-"))
  await using _ = {
    async [Symbol.asyncDispose]() {
      await fs.rm(dir, { recursive: true, force: true })
    },
  }
  const file = path.join(dir, "orchestra.log")
  await Bun.write(file, Buffer.alloc(10 * 1024 * 1024 + 1))
  await fs.chmod(file, 0o644)

  fileLogger(file, "run-a")

  expect((await fs.stat(file)).size).toBe(0)
  expect((await fs.stat(file + ".1")).size).toBe(10 * 1024 * 1024 + 1)
  if (process.platform !== "win32") expect((await fs.stat(file)).mode & 0o777).toBe(0o600)
})

test("Rivet diagnostics reach configured local file only, without inherited metadata or remote fallback", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orchestra-local-only-log-"))
  try {
    const file = path.join(dir, "orchestra.log")
    const remote: unknown[] = []
    const external = Logger.make((entry) => { remote.push(entry.message) })
    const marker = "rivet: explicit context export skipped"
    await Effect.runPromise(Effect.gen(function* () {
      yield* Logging.localWarning("archive-limit")
      expect(remote).toEqual([])
      // Ordinary logging keeps the existing fan-out and context.
      yield* Effect.logWarning("ordinary host message")
    }).pipe(
      Effect.withLogSpan("PRIVATE_SPAN"),
      Effect.annotateLogs({ private: "SECRET_ANNOTATION" }),
      Effect.provide(Logger.layer([...Logging.loggers(file), external], { mergeWithExisting: false }).pipe(
        Layer.provide(NodeFileSystem.layer), Layer.orDie)),
      Effect.scoped,
    ))
    expect(remote).toHaveLength(1)
    expect(JSON.stringify(remote[0])).toContain("ordinary host message")
    const lines = (await fs.readFile(file, "utf8")).trim().split("\n")
    const local = lines.filter((line) => line.includes(marker))
    expect(local).toHaveLength(1)
    expect(local[0]).toContain("reason=archive-limit")
    expect(local[0]).not.toMatch(/SECRET_ANNOTATION|PRIVATE_SPAN/)
    const ordinary = lines.find((line) => line.includes("ordinary host message"))
    expect(ordinary).toContain("SECRET_ANNOTATION")
    expect(ordinary).toContain("PRIVATE_SPAN")
    await Effect.runPromise(Logging.localWarning("archive-invalid").pipe(
      Effect.provide(Logger.layer([external], { mergeWithExisting: false }))))
    expect(remote).toHaveLength(1)
  } finally { await fs.rm(dir, { recursive: true, force: true }) }
})
