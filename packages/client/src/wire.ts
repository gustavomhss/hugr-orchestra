import type { SessionEvent } from "@orchestra/schema/session-event"
import type { AtlasGroup } from "@orchestra/protocol/groups/atlas"
import type { Schema } from "effect"
import type { HttpApiEndpoint } from "effect/unstable/httpapi"

export type SessionEventEncoded = Schema.Codec.Encoded<typeof SessionEvent.Durable>

// Keep the large revision/receipt union attached to its actual HttpApi success schema.
// The generator can partition the Atlas group without duplicating this contract inline.
export type AtlasWorkspaceImpactEncoded = Schema.Codec.Encoded<
  HttpApiEndpoint.Success<HttpApiEndpoint.WithName<(typeof AtlasGroup.endpoints)[string], "atlas.workspaceImpact">>
>
