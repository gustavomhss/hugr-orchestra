import { expect } from "bun:test"
import path from "path"
import { Effect } from "effect"
import { LayerNode } from "../src/effect/layer-node"
import { FSUtil } from "../src/fs-util"
import { AppProcess } from "../src/process"
import { ToolSafety } from "../src/tool-safety"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, AppProcess.node])))

it.live("symbol edits enforce read restrictions as well as physical write roots", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(Effect.promise(() => tmpdir()), (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()))
    const fs = yield* FSUtil.Service
    const safety = yield* ToolSafety.make
    yield* fs.writeFileString(path.join(tmp.path, "code.ts"), "function run() { return 1 }\n")
    const invoke = (args: unknown, profile: ToolSafety.Profile) => safety.before({
      tool: "edit", args, sessionID: "session", callID: "edit-symbol", directory: tmp.path, projectID: "project",
    }).pipe(Effect.provideService(ToolSafety.RuntimeProfile, profile))
    const symbol = { path: "code.ts", select: { symbol: "run" }, newString: "function run() { return 2 }" }
    const ordinary = { path: "code.ts", oldString: "return 1", newString: "return 2" }

    expect((yield* Effect.flip(invoke(symbol, { corpusFiles: ["code.ts"] }))).reason).toBe("defense-corpus-bulk-read")
    expect((yield* Effect.flip(invoke(symbol, { transcriptFiles: ["code.ts"], maxTranscriptBytes: 4 }))).reason).toBe("transcript-context-budget")
    expect((yield* Effect.flip(invoke(symbol, { writeRoots: [] }))).reason).toBe("write-outside-physical-roots")
    expect((yield* Effect.flip(invoke(symbol, { protectedWrites: ["code.ts"] }))).reason).toBe("protected-instruction-or-config-write")
    expect((yield* Effect.flip(invoke(symbol, { neverTouch: ["code.ts"] }))).reason).toBe("project-never-touch")
    yield* invoke(symbol, { writeRoots: ["code.ts"], transcriptFiles: ["code.ts"], maxTranscriptBytes: 100 })
    // Existing exact-text edits retain their existing profile behavior.
    yield* invoke(ordinary, { corpusFiles: ["code.ts"], writeRoots: ["code.ts"] })
  }),
)

it.live("symbol edits require native read and edit approvals; model labels grant neither", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(Effect.promise(() => tmpdir()), (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()))
    const fs = yield* FSUtil.Service
    const safety = yield* ToolSafety.make
    yield* fs.writeFileString(path.join(tmp.path, "code.ts"), "function run() {}\n")
    const invocation = {
      tool: "edit", args: { path: "code.ts", select: { symbol: "run" }, newString: "", approved: true },
      sessionID: "session", callID: "edit-symbol", directory: tmp.path, projectID: "project",
    }
    const requests: string[] = []
    yield* safety.before(invocation).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, { askBefore: ["edit", "read"] }),
      Effect.provideService(ToolSafety.NativeHost, { ask: (request) => Effect.sync(() => { requests.push(request.action) }) }),
    )
    expect(requests).toEqual(["edit", "read"])
    expect((yield* Effect.flip(safety.before(invocation).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, { askBefore: ["read"] }),
    ))).reason).toBe("ask-before-native-binding-missing")
  }),
)

it.live("LSP result limits cannot masquerade as bounded source reads", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(Effect.promise(() => tmpdir()), (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()))
    const fs = yield* FSUtil.Service
    const safety = yield* ToolSafety.make
    yield* fs.writeFileString(path.join(tmp.path, "code.ts"), "function run() {}\n")
    const invocation = {
      tool: "lsp", args: { path: "code.ts", operation: "definition", line: 1, character: 10, limit: 1 },
      sessionID: "session", callID: "lsp-read", directory: tmp.path, projectID: "project",
    }
    expect((yield* Effect.flip(safety.before(invocation).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, { corpusFiles: ["code.ts"] }),
    ))).reason).toBe("defense-corpus-bulk-read")
    expect((yield* Effect.flip(safety.before(invocation).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, { transcriptFiles: ["code.ts"], maxTranscriptBytes: 2 }),
    ))).reason).toBe("transcript-context-budget")
    const requests: string[] = []
    yield* safety.before(invocation).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, { askBefore: ["lsp", "read"] }),
      Effect.provideService(ToolSafety.NativeHost, { ask: (request) => Effect.sync(() => { requests.push(request.action) }) }),
    )
    expect(requests).toEqual(["lsp", "read"])
    yield* safety.readPath({ path: "code.ts", directory: tmp.path, projectID: "project" }).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, { askBefore: ["read"] }),
      Effect.provideService(ToolSafety.NativeHost, { ask: () => Effect.die("result paths do not repeat call approval") }),
    )
    expect((yield* Effect.flip(safety.readPath({ path: "code.ts", directory: tmp.path, projectID: "project" }).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, { neverTouch: ["code.ts"] }),
    ))).reason).toBe("project-never-touch")
    expect((yield* Effect.flip(safety.readPath({ path: "code.ts", directory: tmp.path, projectID: "project" }).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, { corpusFiles: ["code.ts"] }),
    ))).reason).toBe("defense-corpus-bulk-read")
  }),
)
