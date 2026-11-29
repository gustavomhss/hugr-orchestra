export * as ActivityStopQueryComposition from "./activity-stop-query-composition"

import type { Database } from "./database/database"
import { ActivityStopQueryAuthority } from "./activity-stop-query-authority"
import { ActivityStopQuerySource } from "./activity-stop-query-source"
import { ActivityStopReservation } from "./activity-stop-reservation"

/** Internal composition only. No production source, human verifier or native effect is installed.
 * The injected effect must fence and revalidate the entire batch at the native dispatch boundary.
 */
export function make(database: Database.Interface, dependencies: {
  readonly source: Omit<Parameters<typeof ActivityStopQuerySource.make>[0], "database">
  readonly authorizeHuman: Parameters<typeof ActivityStopQueryAuthority.make>[0]["authorizeHuman"]
  readonly stopBatch: Parameters<typeof ActivityStopQueryAuthority.make>[0]["stopBatch"]
  readonly now?: () => number
}) {
  return ActivityStopQueryAuthority.make({
    read: ActivityStopQuerySource.make({ ...dependencies.source, database }),
    authorizeHuman: dependencies.authorizeHuman,
    stopBatch: dependencies.stopBatch,
    ...ActivityStopReservation.make(database),
    now: dependencies.now,
  })
}
