import { expect, test } from "bun:test"
import { resourceLinks } from "../src/atlas-resource-links"

test("extracts local TypeScript config dependencies with UTF-16 offsets and tracked resolution", () => {
  const text = `{
    // 😀 extends: "./comment.json"
    "extends": ["../../base", "@vendor/config", "./missing"],
    "references": [{ "path": "../library" }, { "path": "./missing-project" }],
    "compilerOptions": { "paths": { "x": ["./not-an-import"] } },
  }`
  const files = new Set(["base.json", "packages/library/tsconfig.json"])
  expect(resourceLinks("packages/app/tsconfig.json", text, files)).toEqual([
    { offset: text.indexOf("../../base"), specifier: "../../base", target: "base.json" },
    { offset: text.indexOf('./missing"'), specifier: "./missing" },
    { offset: text.indexOf("../library"), specifier: "../library", target: "packages/library/tsconfig.json" },
    { offset: text.indexOf("./missing-project"), specifier: "./missing-project" },
  ])
})

test("ignores invalid or ambiguous config and config-like text in other JSON", () => {
  const files = new Set(["base.json"])
  expect(resourceLinks("tsconfig.json", '{ "extends": "./base", "extends": "./other" }', files)).toEqual([])
  expect(resourceLinks("tsconfig.json", '{ "extends": "./base",', files)).toEqual([])
  expect(resourceLinks("package.json", '{ "extends": "./base" }', files)).toEqual([])
  expect(resourceLinks("tsconfig.json", '{ "references": [{ "path": "./base", "path": "./other" }] }', files)).toEqual(
    [],
  )
})

test("extracts CSS imports without matching comments, strings or declaration URLs", () => {
  const text = `/* url(fake.png) */
    @import "./theme.css" screen;
    @import url(../shared/base.css);
    .example { content: "url(fake.png)"; background: url('./icon.svg'); mask: url(missing.svg); }
    .external { background: url(https://example.com/x.png); mask: url(#clip); }
    .custom { --example: "@import 'fake.css';"; }
  `
  const files = new Set(["ui/theme.css", "shared/base.css", "ui/icon.svg"])
  expect(resourceLinks("ui/site.css", text, files)).toEqual([
    { offset: text.indexOf("./theme.css"), specifier: "./theme.css", target: "ui/theme.css" },
    { offset: text.indexOf("../shared/base.css"), specifier: "../shared/base.css", target: "shared/base.css" },
  ])
})
