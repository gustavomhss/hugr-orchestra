import { expect, test } from "bun:test"
import { pathKey, trimTrailingSlashes } from "./path-key"

test("preload paths trim only the final run of slashes", () => {
  expect(trimTrailingSlashes("")).toBe("")
  expect(trimTrailingSlashes("///")).toBe("")
  expect(trimTrailingSlashes("/new-session///")).toBe("/new-session")
  expect(trimTrailingSlashes("/server//session/id")).toBe("/server//session/id")
  expect(trimTrailingSlashes("/dir" + "/".repeat(16_384) + "file/")).toBe("/dir" + "/".repeat(16_384) + "file")
  expect<string>(pathKey("/")).toBe("/")
  expect<string>(pathKey("C:\\")).toBe("C:/")
})
