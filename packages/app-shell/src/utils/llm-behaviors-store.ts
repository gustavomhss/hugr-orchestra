import { createRoot } from "solid-js"
import { createStore } from "solid-js/store"
import type { Platform } from "@/context/platform"
import { pathKey } from "./path-key"
import { Persist } from "./persist"
import type { ServerScope } from "./server-scope"
import {
  defaultBehaviorState,
  sanitizeBehaviorState,
  type LlmBehavior,
} from "./llm-behaviors"

// The Plugins page reads one store per profile (server + repository). Stores live for the app session.
const profiles = new Map<string, ReturnType<typeof open>>()

export function llmBehaviors(platform: Platform, scope: ServerScope, directory: string) {
  const key = `${scope}\0${pathKey(directory)}`
  const existing = profiles.get(key)
  if (existing) return existing
  const next = createRoot(() => open(platform, scope, directory))
  profiles.set(key, next)
  return next
}

function open(platform: Platform, scope: ServerScope, directory: string) {
  const target = Persist.serverWorkspace(scope, directory, "orchestra-llm-behaviors")
  const [state, setState] = createStore({ ...defaultBehaviorState(), loading: true, failed: false, pending: false })
  // Editing this catalog requires an acknowledged read and write. General preference persistence can fall
  // back to memory when browser storage is unavailable; that is not a saved plugin catalog.
  const storage = (name = target.storage) => {
    if (platform.platform === "desktop" && platform.storage) return platform.storage(name)
    const key = (item: string) => (name ? `${name}:${item}` : item)
    return {
      getItem: (item: string) => localStorage.getItem(key(item)),
      setItem: (item: string, value: string) => localStorage.setItem(key(item), value),
      removeItem: (item: string) => localStorage.removeItem(key(item)),
    }
  }
  const current = storage()
  const parse = (raw: string) => {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== "object" || !("behaviors" in value) || !Array.isArray(value.behaviors)) {
      throw new Error("Invalid saved plugin catalog")
    }
    const next = sanitizeBehaviorState(value)
    if (next.behaviors.length !== value.behaviors.length) throw new Error("Invalid saved plugin behavior")
    return next
  }
  const read = async () => {
    const raw = await current.getItem(target.key)
    if (raw != null) return parse(raw)
    // Keep path normalization migration, but only after a successful current read. Preserve the original
    // if reading, validating or saving the migrated catalog fails.
    for (const name of target.legacyStorageNames ?? []) {
      const legacy = storage(name)
      const saved = await legacy.getItem(target.key)
      if (saved == null) continue
      const next = parse(saved)
      await current.setItem(target.key, JSON.stringify(next))
      await legacy.removeItem(target.key)
      return next
    }
    return defaultBehaviorState()
  }
  const load = async () => {
    setState({ loading: true, failed: false })
    try {
      const next = await read()
      setState("behaviors", next.behaviors)
    } catch (error) {
      console.error("failed to read plugin catalog", error)
      setState("failed", true)
    } finally {
      setState("loading", false)
    }
  }
  void load()
  return {
    loading: () => state.loading,
    failed: () => state.failed,
    pending: () => state.pending,
    behaviors: () => state.behaviors,
    retry: () => {
      if (state.loading || state.pending) return
      return load()
    },
    update: async (next: LlmBehavior[]) => {
      if (state.loading || state.failed || state.pending) throw new Error("Plugin catalog is not ready to save")
      setState("pending", true)
      try {
        await current.setItem(target.key, JSON.stringify({ behaviors: next }))
        // The server sync sees only acknowledged values, never a change that failed to save.
        setState("behaviors", next)
      } finally {
        setState("pending", false)
      }
    },
  }
}
