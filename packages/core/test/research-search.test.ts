import { describe, expect, test } from "bun:test"
import fs from "fs/promises"
import path from "path"
import { Effect } from "effect"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { AppProcess } from "@orchestra/core/process"
import { RipgrepBinary } from "@orchestra/core/ripgrep/binary"
import { CodeSearch } from "@orchestra/core/research-toolkit/search"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(LayerNode.group([AppProcess.node, RipgrepBinary.node])))

const files = (root: string, tree: Record<string, string>) =>
  Effect.promise(async () => {
    for (const [name, text] of Object.entries(tree)) {
      await fs.mkdir(path.dirname(path.join(root, name)), { recursive: true })
      await Bun.write(path.join(root, name), text)
    }
  })

const withTree = <A, E, R>(tree: Record<string, string>, use: (root: string) => Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => files(tmp.path, tree).pipe(Effect.andThen(use(tmp.path))),
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )

describe("CodeSearch", () => {
  it.live("reads a pattern that starts with a dash as a pattern, literally", () =>
    withTree({ "a.ts": "const flag = '--force'\nother\n" }, (cwd) =>
      Effect.gen(function* () {
        const result = yield* CodeSearch.run({ pattern: "--force" }, { cwd })
        expect(result.matches.map((m) => `${m.path}:${m.line}`)).toEqual(["a.ts:1"])
        expect(result.basis.coverage.complete).toBe(true)
      }),
    ),
  )

  it.live("identifier mode bounds the match; literal does not", () =>
    withTree({ "a.ts": "parse(x)\nparseJson(x)\nreparse\n" }, (cwd) =>
      Effect.gen(function* () {
        const id = yield* CodeSearch.run({ pattern: "parse", mode: "identifier" }, { cwd })
        expect(id.matches.map((m) => m.line)).toEqual([1])
        const lit = yield* CodeSearch.run({ pattern: "parse" }, { cwd })
        expect(lit.matches.map((m) => m.line)).toEqual([1, 2, 3])
      }),
    ),
  )

  it.live("respects .gitignore without a git repository and declares it", () =>
    withTree({ ".gitignore": "gen/\n", "gen/x.ts": "needle\n", "src/y.ts": "needle\n" }, (cwd) =>
      Effect.gen(function* () {
        const result = yield* CodeSearch.run({ pattern: "needle" }, { cwd })
        expect(result.matches.map((m) => m.path)).toEqual(["src/y.ts"])
        expect(result.basis.coverage.ignoreRespected).toBe(true)
        expect(result.basis.coverage.documents).toBeGreaterThan(0)
      }),
    ),
  )

  it.live("narrows by paths globs and ignores case only when asked", () =>
    withTree({ "src/a.ts": "Needle\n", "test/b.ts": "Needle\n" }, (cwd) =>
      Effect.gen(function* () {
        const scoped = yield* CodeSearch.run({ pattern: "Needle", paths: ["src/**"] }, { cwd })
        expect(scoped.matches.map((m) => m.path)).toEqual(["src/a.ts"])
        expect((yield* CodeSearch.run({ pattern: "needle" }, { cwd })).matches).toEqual([])
        const loose = yield* CodeSearch.run({ pattern: "needle", caseSensitive: false }, { cwd })
        expect(loose.matches).toHaveLength(2)
      }),
    ),
  )

  it.live("pages deterministically and marks a cut page incomplete", () =>
    withTree(Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`f${n}.ts`, "hit\nhit\n"])), (cwd) =>
      Effect.gen(function* () {
        const first = yield* CodeSearch.run({ pattern: "hit", limit: 4 }, { cwd })
        expect(first.matches).toHaveLength(4)
        expect(first.next).toBe(4)
        expect(first.basis.bounds.truncated).toBe(true)
        expect(first.basis.coverage.complete).toBe(false)
        const second = yield* CodeSearch.run({ pattern: "hit", limit: 4, offset: first.next }, { cwd })
        expect(second.matches.map((m) => `${m.path}:${m.line}`)).toEqual(["f3.ts:1", "f3.ts:2", "f4.ts:1", "f4.ts:2"])
        const last = yield* CodeSearch.run({ pattern: "hit", limit: 4, offset: 8 }, { cwd })
        expect(last.matches).toHaveLength(2)
        expect(last.next).toBeUndefined()
        expect(last.basis.coverage.complete).toBe(true)
      }),
    ),
  )

  it.live("attaches context lines to the hit they surround", () =>
    withTree({ "a.ts": "one\ntwo\nhit\nfour\nfive\n" }, (cwd) =>
      Effect.gen(function* () {
        const [match] = (yield* CodeSearch.run({ pattern: "hit", context: 2 }, { cwd })).matches
        expect(match?.text).toBe("hit")
        expect(match?.before).toEqual(["one", "two"])
        expect(match?.after).toEqual(["four", "five"])
      }),
    ),
  )

  it.live("a clean zero is complete; an invalid regex fails by name", () =>
    withTree({ "a.ts": "x\n" }, (cwd) =>
      Effect.gen(function* () {
        const zero = yield* CodeSearch.run({ pattern: "absent" }, { cwd })
        expect(zero.matches).toEqual([])
        expect(zero.basis.coverage.complete).toBe(true)
        const bad = yield* CodeSearch.run({ pattern: "(", mode: "regex" }, { cwd }).pipe(Effect.flip)
        expect(bad.reason).toBe("pattern_invalid")
      }),
    ),
  )

  it.live("counts binaries it skipped and truncates long lines", () =>
    withTree({ "bin.dat": "needle\u0000\u0001", "long.ts": `needle ${"x".repeat(2000)}\n` }, (cwd) =>
      Effect.gen(function* () {
        const result = yield* CodeSearch.run({ pattern: "needle" }, { cwd })
        expect(result.matches.map((m) => m.path)).toEqual(["long.ts"])
        expect(result.matches[0]?.text.length).toBeLessThanOrEqual(303)
        expect(result.basis.coverage.binariesSkipped).toBe(1)
      }),
    ),
  )

  it.live("shows the actual regex match after a long line prefix", () =>
    withTree({ "long.ts": `${"prefix ".repeat(80)}MATCH-42${" suffix".repeat(80)}\n` }, (cwd) =>
      Effect.gen(function* () {
        const [match] = (yield* CodeSearch.run({ pattern: "MATCH-[0-9]+", mode: "regex" }, { cwd })).matches
        expect(match?.text).toContain("MATCH-42")
        expect(match?.text.startsWith("…")).toBe(true)
        expect(match?.text.endsWith("…")).toBe(true)
        expect(match?.text.length).toBeLessThanOrEqual(303)
      }),
    ),
  )

  it.live("converts UTF-8 match offsets and keeps clipped surrogate pairs intact", () =>
    withTree({ "utf8.ts": `${"😀".repeat(160)}éND界!${"🙂".repeat(160)}\n` }, (cwd) =>
      Effect.gen(function* () {
        const [match] = (yield* CodeSearch.run({ pattern: "énd界!", caseSensitive: false }, { cwd })).matches
        expect(match?.text).toContain("éND界!")
        expect(match?.text.startsWith("…")).toBe(true)
        expect(match?.text.endsWith("…")).toBe(true)
        expect(match?.text.length).toBeLessThanOrEqual(303)
        expect(Buffer.from(match!.text, "utf8").toString("utf8")).toBe(match!.text)
      }),
    ),
  )

  it.live("uses original byte offsets for a base64 encoded non-UTF-8 line", () =>
    withTree({ "raw.txt": "" }, (cwd) =>
      Effect.gen(function* () {
        yield* Effect.promise(() => Bun.write(path.join(cwd, "raw.txt"), Buffer.concat([
          Buffer.alloc(400, 0xff),
          Buffer.from(`${"😀".repeat(160)}needle${"🙂".repeat(160)}\n`, "utf8"),
        ])))
        const [match] = (yield* CodeSearch.run({ pattern: "needle" }, { cwd })).matches
        expect(match?.text).toContain("needle")
        expect(match?.text.length).toBeLessThanOrEqual(303)
        expect(Buffer.from(match!.text, "utf8").toString("utf8")).toBe(match!.text)
      }),
    ),
  )

  it.live("keeps a match at EOF when the trailing window starts inside a surrogate pair", () =>
    withTree({ "end.ts": `${"😀".repeat(400)}aneedle😺\n` }, (cwd) =>
      Effect.gen(function* () {
        const [match] = (yield* CodeSearch.run({ pattern: "needle😺" }, { cwd })).matches
        expect(match?.text.startsWith("…")).toBe(true)
        expect(match?.text.endsWith("needle😺")).toBe(true)
        expect(match?.text.length).toBeLessThanOrEqual(303)
        expect(Buffer.from(match!.text, "utf8").toString("utf8")).toBe(match!.text)
      }),
    ),
  )

  it.live("marks a match longer than the snippet as a clipped beginning", () =>
    withTree({ "long.ts": `${"prefix ".repeat(80)}${"m".repeat(350)} suffix\n` }, (cwd) =>
      Effect.gen(function* () {
        const [match] = (yield* CodeSearch.run({ pattern: "m".repeat(350) }, { cwd })).matches
        expect(match?.text).toBe(`…${"m".repeat(300)}…`)
      }),
    ),
  )

  test("builds the argv from the host: -e carries the pattern, globs come only from paths", () => {
    const args = CodeSearch.argv({ pattern: "-x", paths: ["src/**"] })
    expect(args.slice(args.indexOf("-e"))).toEqual(["-e", "-x", "--", "."])
    expect(args.filter((arg) => arg.startsWith("--glob="))).toEqual(["--glob=!**/.git/**", "--glob=src/**"])
  })
})
