import { createStore } from "solid-js/store"
import { batch } from "solid-js"
import type { AtlasMemberId } from "../atlas-model"
import type { AtlasOutput } from "../atlas-types"

// Every sheet (dialog) a view can open, by kind, with what it needs. One sheet shows at a time for the whole
// chapter, like the mock's single #dialog; AtlasSheetHost (host.tsx) renders it.
export type AtlasSheet =
  | { kind: "ratify"; key: string }
  | { kind: "edit"; key: string }
  | { kind: "classify"; key: string }
  | { kind: "link"; key: string }
  | { kind: "add-fact"; path: string }
  | { kind: "verify"; scope: string }
  | { kind: "promote-all" }
  | { kind: "promote-result" }
  | { kind: "reconcile" }
  | { kind: "mine" }
  | { kind: "producers" }
  | { kind: "hotset" }
  | { kind: "republish" }
  | { kind: "respawn"; member: AtlasMemberId; unit: string }
  | { kind: "rule"; member: AtlasMemberId; proposalId: string; rule: string; scope: string }
  | { kind: "territory"; unit: string }
  | { kind: "iv-delegate"; questionIds: string[] }
export type AtlasSheetKind = AtlasSheet["kind"]
export type AtlasSheetProps<K extends AtlasSheetKind> = {
  sheet: Extract<AtlasSheet, { kind: K }>
  onClose: () => void
  onReplace: (sheet: AtlasSheet) => void
}
export type AtlasPromoteResult = Exclude<AtlasOutput<"promote">, { state: "empty" }>
// The last `atlas promote` run (the mock's A.state.promote): Review shows its counts and each row's outcome.
// `staged` holds the keys that were staged candidates before the run.
export type AtlasPromoteRecord = { run: AtlasPromoteResult; staged: string[] }

const [state, setState] = createStore<{ sheet?: AtlasSheet; promote?: AtlasPromoteRecord; generation: number }>({
  generation: 0,
})

export const atlasSheetState = state
export const openAtlasSheet = (sheet: AtlasSheet) =>
  batch(() => {
    setState("sheet", undefined)
    setState({ sheet, generation: state.generation + 1 })
  })
// A completion owns the sheet it started in; it cannot dismiss or replace a later sheet.
export const closeAtlasSheet = (generation = state.generation) => {
  if (generation === state.generation) setState("sheet", undefined)
}
export const replaceAtlasSheet = (generation: number, sheet: AtlasSheet) => {
  if (generation === state.generation && state.sheet) openAtlasSheet(sheet)
}
export const keepPromoteRun = (record: AtlasPromoteRecord) => setState("promote", record)
export const resetAtlasSheets = () =>
  setState({ sheet: undefined, promote: undefined, generation: state.generation + 1 })
