import type { SessionEvent } from "@orchestra/schema/session-event"
import type { AtlasWorkspaceImpactResponse } from "@orchestra/protocol/groups/atlas"
import type { Schema } from "effect"

export type SessionEventEncoded = Schema.Codec.Encoded<typeof SessionEvent.Durable>

// HttpApi's Json wrapper widens Encoded to Schema.Json. Use the same pre-transport
// schema as the endpoint so the generated Client retains precise wire fields.
export type AtlasWorkspaceImpactEncoded = Schema.Codec.Encoded<typeof AtlasWorkspaceImpactResponse>
