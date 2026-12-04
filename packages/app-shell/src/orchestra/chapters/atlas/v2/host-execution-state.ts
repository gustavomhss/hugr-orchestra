import { createSignal } from "solid-js"
import type {
  AtlasHostExecuteInput,
  AtlasHostPrepareInput,
  AtlasHostPreview,
  AtlasHostReceipt,
} from "@orchestra/schema/atlas-host"

export type AtlasHostDraft = {
  input: AtlasHostPrepareInput
  preview: AtlasHostPreview
  operationId: string
  receipt?: AtlasHostReceipt
  intent?: AtlasHostExecuteInput
  // A first admission can be refused before the host persists an operation or receipt.
  rejection?: { reason: string; details: readonly string[] }
}

// Execution belongs to the retained workspace, so closing its preview does not release an in-flight intent.
export function createAtlasHostExecutionState() {
  const pending = new Set<string>()
  const [version, setVersion] = createSignal(0)
  const changed = () => setVersion((value) => value + 1)
  return {
    version,
    pending: (id: string) => pending.has(id),
    start(id: string) {
      pending.add(id)
      changed()
    },
    finish(id: string) {
      pending.delete(id)
      changed()
    },
    changed,
  }
}

export type AtlasHostExecutionState = ReturnType<typeof createAtlasHostExecutionState>

export function createAtlasHostState() {
  return { drafts: new Map<string, AtlasHostDraft>(), executions: createAtlasHostExecutionState() }
}

export type AtlasHostState = ReturnType<typeof createAtlasHostState>
