import { expect, test } from "bun:test"
import { Effect } from "effect"
import { SessionMessage } from "../src/session/message"
import { SessionSchema } from "../src/session/schema"
import { make } from "../src/session/runner/verification-p1b-compose"
import { disabled } from "../src/session/runner/verification-custody-runtime"
import type { PrivateStore, EvidenceReader, ReservationResult } from "../src/session/runner/verification-p1b-contract"
const no = () => Effect.die("Unexpected authority/effect")
const reader: EvidenceReader = { retainTest: no, retainRead: no, verifyRetained: no, read: no }

for (const mode of ["absent", "held", "ambiguous"] as const) test("only explicit absence releases D1 denial: " + mode, async () => {
  const store: PrivateStore = {
    reserve: () => mode === "ambiguous" ? Effect.die("Unconfirmed private reserve") :
      Effect.succeed({ kind: mode } satisfies ReservationResult),
    admit: no, current: no, executionCurrent: no, recordD1: no, lookupD1: no, append: no, lookupCommittedEvidence: no, revoke: no, confirmPublication: no, cancelAdmission: no, authorizePromotion: no, settlementCurrent: no,
  }
  const port = make({ custody: disabled, privateStore: store, reader, image: no, inspect: no })
  const request = { sessionID: SessionSchema.ID.make("ses_fixture"), inputID: SessionMessage.ID.make("msg_fixture"),
    parentAttemptID: "attempt", seatID: "maestro", worktree: "/candidate", workspaceID: "workspace", registration: {} }
  await Effect.runPromise(port.preAdmitted(request).pipe(Effect.exit))
  expect(port.reserved?.(request.parentAttemptID)).toBe(mode !== "absent")
  port.closeAttempt?.(request.parentAttemptID)
  expect(port.reserved?.(request.parentAttemptID)).toBe(false)
})
