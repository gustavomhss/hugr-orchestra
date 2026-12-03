export * as ReadSharing from "./read-sharing"

import { Effect } from "effect"
import type { Location } from "../location"
import type { SessionSchema } from "../session/schema"
import type { SessionStore } from "../session/store"
import { ReadReferences } from "./read-references"

export const MAX_HANDOFF_REFERENCES = 32
const referenceID = /\b(?:readref|readbase)_[a-f0-9]{32}\b/

export const mentionsReference = (text: string) => referenceID.test(text)

/** A grant is bound to a deliberate Task prompt/reply, never to all agents or all sessions in a project. */
export const transfer = Effect.fn("ReadSharing.transfer")(function* (input: {
  references: ReadReferences.Interface
  sessions: Pick<SessionStore.Interface, "get">
  location: Pick<Location.Interface, "directory" | "workspaceID">
  from: SessionSchema.ID
  to: SessionSchema.ID
  text: string
}) {
  const found = new Set<string>()
  for (const match of input.text.matchAll(new RegExp(referenceID, "g"))) {
    found.add(match[0])
    if (found.size > MAX_HANDOFF_REFERENCES) break
  }
  const mentioned = [...found]
  if (!mentioned.length) return { shared: [], unavailable: [], contextPresence: "unverified" as const }
  const source = yield* input.sessions.get(input.from)
  const target = yield* input.sessions.get(input.to)
  if (!source || !target || (target.parentID !== source.id && source.parentID !== target.id) ||
    source.projectID !== target.projectID || source.time.archived || target.time.archived ||
    source.location.directory !== input.location.directory || target.location.directory !== input.location.directory ||
    source.location.workspaceID !== input.location.workspaceID || target.location.workspaceID !== input.location.workspaceID)
    return { shared: [], unavailable: mentioned, contextPresence: "unverified" as const }

  const result = yield* Effect.forEach(mentioned.slice(0, MAX_HANDOFF_REFERENCES), (ref) =>
    input.references.share(ref, source.id, target.id).pipe(
      Effect.as({ ref, shared: true }),
      // An expired/evicted reference cannot make a valid delegation fail; the recipient can restart its path read.
      Effect.catchTag("ReadTool.ReferenceError", () => Effect.succeed({ ref, shared: false })),
    ))
  return {
    shared: result.filter((item) => item.shared).map((item) => item.ref),
    unavailable: [...result.filter((item) => !item.shared).map((item) => item.ref), ...mentioned.slice(MAX_HANDOFF_REFERENCES)],
    // Dispatching an identifier is not proof that its bytes reached any model request.
    contextPresence: "unverified" as const,
  }
})
