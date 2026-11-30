import { DEFAULT_PALETTE_KEYBIND, parseKeybind } from "@/context/command"

// The list, defaults and conflict rules of the one shortcut editor (shortcuts-editor.tsx). It writes the
// keybind store in `settings.v3`, which the command context reads to fire bindings.
export const PALETTE_ID = "command.palette"
export const SHORTCUT_GROUPS = ["general", "session", "navigation", "modelAndMcp", "terminal", "prompt"] as const
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number]

export type ShortcutRow = {
  id: string
  title: string
  group: ShortcutGroup
  // Effective binding: the stored override, else the registered default. "none" means unassigned.
  config?: string
  preset?: string
}

type Command = { id: string; title: string; keybind?: string; hidden?: boolean }

export function shortcutRows(input: {
  paletteTitle: string
  catalog: Command[]
  options: Command[]
  overrides: Record<string, string | undefined>
}) {
  const titles = new Map([[PALETTE_ID, input.paletteTitle]])
  const defaults = new Map([[PALETTE_ID, DEFAULT_PALETTE_KEYBIND]])
  input.catalog
    .filter((item) => !item.id.startsWith("suggested.") && !item.hidden)
    .forEach((item) => {
      titles.set(item.id, item.title)
      if (item.keybind) defaults.set(item.id, item.keybind)
    })
  input.options
    .filter((item) => !item.id.startsWith("suggested.") && !item.hidden)
    .forEach((item) => {
      titles.set(item.id, item.title)
      // Live options carry the resolved binding; the catalog keeps the registered default.
      if (item.keybind && !defaults.has(item.id) && input.overrides[item.id] === undefined)
        defaults.set(item.id, item.keybind)
    })
  Object.entries(input.overrides)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string" && !titles.has(entry[0]))
    .forEach(([id]) => titles.set(id, id))

  return [...titles.entries()]
    .map(([id, title]) => ({
      id,
      title,
      group: shortcutGroup(id),
      config: input.overrides[id] ?? defaults.get(id),
      preset: defaults.get(id),
    }))
    .sort(
      (a, b) => SHORTCUT_GROUPS.indexOf(a.group) - SHORTCUT_GROUPS.indexOf(b.group) || a.title.localeCompare(b.title),
    ) satisfies ShortcutRow[]
}

export function shortcutGroup(id: string): ShortcutGroup {
  if (id === PALETTE_ID) return "general"
  if (id.startsWith("terminal.")) return "terminal"
  if (id.startsWith("model.") || id.startsWith("mcp.")) return "modelAndMcp"
  if (id.startsWith("file.") || id.startsWith("fileTree.")) return "navigation"
  if (id.startsWith("prompt.")) return "prompt"
  if (["session.", "message.", "permissions.", "steps.", "review."].some((prefix) => id.startsWith(prefix)))
    return "session"
  return "general"
}

// Every text field owns these; a binding would take select-all, copy, paste, cut or undo away from it.
const TEXT_EDITING = new Set(["mod+a", "mod+c", "mod+v", "mod+x", "mod+z", "mod+shift+z"])

// Turns a key press in the capture field into a binding config. Bare modifiers, Escape, focus
// moves, Enter, Space and the text-editing combinations are not bindable; a bare Backspace or
// Delete clears the binding.
export function captureKeybind(
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">,
  mac: boolean,
) {
  if (["Shift", "Control", "Alt", "Meta", "Escape", "Dead", "Unidentified", "Process"].includes(event.key)) return
  const modified = event.ctrlKey || event.metaKey || event.altKey
  if (["Tab", "Enter", " "].includes(event.key) && !modified) return
  if ((event.key === "Backspace" || event.key === "Delete") && !modified && !event.shiftKey) return "none"
  const key = normalizeKey(event.key)
  if (!key) return
  const combo = [
    (mac ? event.metaKey : event.ctrlKey) && "mod",
    mac && event.ctrlKey && "ctrl",
    !mac && event.metaKey && "meta",
    event.altKey && "alt",
    event.shiftKey && "shift",
    key,
  ]
    .filter((part) => typeof part === "string")
    .join("+")
  if (TEXT_EDITING.has(combo)) return
  return combo
}

export function keybindSignatures(config: string | undefined) {
  if (!config) return []
  return parseKeybind(config)
    .filter((item) => item.key)
    .map((item) =>
      [item.ctrl && "ctrl", item.alt && "alt", item.shift && "shift", item.meta && "meta", item.key]
        .filter((part) => typeof part === "string")
        .join("+"),
    )
}

export function shortcutConflicts(input: {
  rows: ShortcutRow[]
  options: (Command & { disabled?: boolean })[]
  title: (id: string) => string
}) {
  const live = input.options.filter((option) => !option.disabled && !option.id.startsWith("suggested."))
  const ids = new Set(live.map((option) => option.id))
  return [
    ...input.rows.filter((row) => !ids.has(row.id)),
    ...live.map((option) => ({ id: option.id, title: option.title || input.title(option.id), config: option.keybind })),
  ]
}

export function findConflict(rows: Pick<ShortcutRow, "id" | "title" | "config">[], id: string, config: string) {
  const next = new Set(keybindSignatures(config))
  if (!next.size) return
  return rows.find((row) => row.id !== id && keybindSignatures(row.config).some((item) => next.has(item)))
}

// Saving the registered default again, or unassigning a command that has no default, drops the
// override instead of storing a copy of the default.
export function resetsOverride(row: Pick<ShortcutRow, "preset">, config: string) {
  return config === (row.preset ?? "none")
}

export function keybindCombos(config: string | undefined) {
  if (!config || config === "none") return []
  return config
    .split(",")
    .map((combo) => combo.trim())
    .filter(Boolean)
}

// What a row shows, as search text: title, kind, then its key labels or the unassigned label.
export function shortcutText(input: { title: string; kind: string; keys: string[]; unassigned: string }) {
  return [input.title, input.kind, ...(input.keys.length ? input.keys : [input.unassigned])].join(" ")
}

export function filterShortcuts<T>(rows: T[], query: string, text: (row: T) => string) {
  const value = query.trim().toLowerCase()
  if (!value) return rows
  return rows.filter((row) => text(row).toLowerCase().includes(value))
}

function normalizeKey(key: string) {
  if (key === ",") return "comma"
  if (key === "+") return "plus"
  if (key === " ") return "space"
  return key.toLowerCase()
}
