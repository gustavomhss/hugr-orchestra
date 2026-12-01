import { afterEach, expect, test } from "bun:test"
import { atlasSheetState, closeAtlasSheet, openAtlasSheet, replaceAtlasSheet, resetAtlasSheets } from "./state"

afterEach(resetAtlasSheets)

test("a late sheet completion cannot close or replace a newer opening", () => {
  openAtlasSheet({ kind: "edit", key: "first" })
  const first = atlasSheetState.generation
  openAtlasSheet({ kind: "edit", key: "second" })
  const second = atlasSheetState.generation
  expect(second).toBeGreaterThan(first)
  closeAtlasSheet(first)
  replaceAtlasSheet(first, { kind: "promote-result" })
  expect(atlasSheetState.sheet).toEqual({ kind: "edit", key: "second" })
  replaceAtlasSheet(second, { kind: "promote-result" })
  expect(atlasSheetState.sheet).toEqual({ kind: "promote-result" })
  closeAtlasSheet(second)
  expect(atlasSheetState.sheet?.kind).toBe("promote-result")
  closeAtlasSheet(atlasSheetState.generation)
  expect(atlasSheetState.sheet).toBeUndefined()
})

test("leaving Atlas invalidates pending callbacks even after returning", () => {
  openAtlasSheet({ kind: "mine" })
  const previous = atlasSheetState.generation
  resetAtlasSheets()
  openAtlasSheet({ kind: "add-fact", path: "src" })
  closeAtlasSheet(previous)
  replaceAtlasSheet(previous, { kind: "promote-result" })
  expect(atlasSheetState.sheet).toEqual({ kind: "add-fact", path: "src" })
})
