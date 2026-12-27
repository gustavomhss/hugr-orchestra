export * as DurableEventManifest from "./durable-event-manifest"

import { Event } from "./event"
import { Board } from "./board"
import { MaestroEvent } from "./maestro-event"
import { RelayHook } from "./relay-hook"
import { ResearchEvent } from "./research-event"
import { SessionEvent } from "./session-event"
import { ReviewPrecisionEvent } from "./review-precision-event"

const sessionDefinitions = [...SessionEvent.HistoricalDurableDefinitions, ...SessionEvent.DurableDefinitions] as const

export const SessionDurable = {
  definitions: Event.durable(sessionDefinitions),
  latest: Event.latest(SessionEvent.DurableDefinitions),
  schema: SessionEvent.Durable,
} as const

export const Durable = Event.durable([
  ...sessionDefinitions,
  ...MaestroEvent.Definitions,
  ...MaestroEvent.DurableOnlyDefinitions,
  ...RelayHook.Definitions,
  ...ResearchEvent.Definitions,
  ...ReviewPrecisionEvent.Definitions,
  ...Board.Event.DurableOnlyDefinitions,
])
