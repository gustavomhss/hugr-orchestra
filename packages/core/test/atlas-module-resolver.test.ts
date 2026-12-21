import { expect, test } from "bun:test"
import { moduleResolver } from "../src/atlas-module-resolver"

function fixture(files: Record<string, string>) {
  return moduleResolver(new Set(Object.keys(files)), (path) => files[path])
}

test("resolves tracked relative sources and configured aliases", () => {
  const resolve = fixture({
    "packages/app/tsconfig.json": '{"extends":"./base.json","compilerOptions":{"strict":true,}}',
    "packages/app/base.json": '{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}',
    "packages/app/src/index.ts": "",
    "packages/app/src/pages/view.tsx": "",
    "packages/app/src/svg/shape.svg": "",
    "packages/app/src/worker.mts": "",
  })
  expect(resolve("packages/app/src/index.ts", "@/pages/view")).toEqual({
    kind: "file",
    target: "packages/app/src/pages/view.tsx",
  })
  expect(resolve("packages/app/src/index.ts", "./svg/shape.svg?url")).toEqual({
    kind: "file",
    target: "packages/app/src/svg/shape.svg",
  })
  expect(resolve("packages/app/src/index.ts", "./worker.mjs")).toEqual({
    kind: "file",
    target: "packages/app/src/worker.mts",
  })
  expect(resolve("packages/app/src/index.ts", "./missing")).toBeUndefined()
  expect(resolve("packages/app/src/index.ts", "../../../../outside")).toBeUndefined()
  expect(resolve("packages/app/src/index.ts", "@/missing")).toBeUndefined()
})

test("uses declared workspace exports and the configured compiler output layout", () => {
  const resolve = fixture({
    "modules/lib/package.json": JSON.stringify({
      name: "@team/lib",
      exports: {
        ".": { types: "./dist/src/index.d.ts", default: "./dist/src/index.js" },
        "./fixtures/*": "./src/fixtures/*.ts",
      },
      imports: { "#self/*": "./src/*.ts" },
    }),
    "modules/lib/tsconfig.json": '{"compilerOptions":{"composite":true,"outDir":"dist"}}',
    "modules/lib/src/index.ts": "",
    "modules/lib/src/fixtures/demo.ts": "",
    "modules/lib/src/private.ts": "",
    "modules/lib/dist/src/index.js": "",
    "app/index.ts": "",
  })
  expect(resolve("app/index.ts", "@team/lib")).toEqual({ kind: "file", target: "modules/lib/src/index.ts" })
  expect(resolve("app/index.ts", "@team/lib/fixtures/demo")).toEqual({
    kind: "file",
    target: "modules/lib/src/fixtures/demo.ts",
  })
  expect(resolve("modules/lib/src/index.ts", "#self/private")).toEqual({
    kind: "file",
    target: "modules/lib/src/private.ts",
  })
  expect(resolve("app/index.ts", "@team/lib/private")).toBeUndefined()
  expect(resolve("app/index.ts", "@team/lib/fixtures/nope")).toBeUndefined()
})

test("keeps runtime and pinned package targets distinct from file edges", () => {
  const resolve = fixture({
    "package.json": '{"packageManager":"bun@1.3.14"}',
    "bun.lock": '{"packages":{"effect":["effect@4.0.0-beta.83",],},}',
    "modules/sub/package-lock.json": '{"packages":{"node_modules/effect":{"version":"3.1.0"}}}',
    "modules/sub/index.ts": "",
    "index.ts": "",
  })
  expect(resolve("index.ts", "fs/promises")).toEqual({
    kind: "external",
    target: "node:fs/promises",
    evidence: "node:module.isBuiltin",
  })
  expect(resolve("index.ts", "bun:test")).toEqual({
    kind: "external",
    target: "bun:test",
    evidence: "package.json#packageManager bun@1.3.14",
  })
  expect(resolve("index.ts", "effect/unstable/http")).toEqual({
    kind: "external",
    target: "npm:effect@4.0.0-beta.83/unstable/http",
    evidence: "bun.lock#packages/effect",
  })
  expect(resolve("modules/sub/index.ts", "effect")).toEqual({
    kind: "external",
    target: "npm:effect@3.1.0",
    evidence: "modules/sub/package-lock.json#packages/node_modules/effect",
  })
  expect(resolve("index.ts", "node:unknown")).toBeUndefined()
  expect(resolve("index.ts", "untracked-package")).toBeUndefined()
})
