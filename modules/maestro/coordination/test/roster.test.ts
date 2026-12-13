import { describe, expect, test } from "bun:test"
import { ReviewSeatTools } from "@orchestra/core/review/seat-tools"
import { Seats } from "../src/seats"
import { BACKEND_DEFAULT_LABEL, UPSTREAM_DEFAULT_LABEL, createRoster, lookupRosterMember, nativeProfiles, roster } from "@orchestra/maestro/roster"

describe("Maestro roster", () => {
  test("declares exact ten contract seats in deterministic order", () => {
    expect(
      roster.map((member) => ({
        displayName: member.displayName,
        memberId: member.memberId,
        role: member.role,
        abilityClass: member.abilityClass,
        returnCard: member.returnCard,
        forbiddenActions: member.forbiddenActions,
      })),
    ).toEqual([
      {
        displayName: "Maestro",
        memberId: "maestro",
        role: "conductor/integrator",
        abilityClass: "lifecycle, routing, reconcile, integration",
        returnCard: "transition/Project/merge receipt",
        forbiddenActions: ["product implementation", "self-approval", "self-review"],
      },
      {
        displayName: BACKEND_DEFAULT_LABEL,
        memberId: "backend",
        role: "backend execution",
        abilityClass: "scoped repository write",
        returnCard: "backend-result",
        forbiddenActions: [
          "investigation or diagnosis",
          "architecture or scope decisions",
          "delegation",
          "self-review",
          "claims of verification or acceptance",
          "commit, push, branch, merge or pull request",
          "installing tools",
          "working around permission denials or safety holds",
          "editing Atlas memory files",
        ],
      },
      {
        displayName: UPSTREAM_DEFAULT_LABEL,
        memberId: "archie",
        role: "product, architecture, specification and planning",
        abilityClass: "scoped proposal authoring",
        returnCard: "upstream-result",
        forbiddenActions: [
          "inventing owner facts or approval",
          "product implementation",
          "dispatch or workflow execution",
          "delegation",
          "self-approval or acceptance claims",
          "commit, push, branch, merge or pull request",
          "installing tools",
          "working around permission denials or safety holds",
          "editing Atlas memory files",
        ],
      },
      {
        displayName: "Patty",
        memberId: "patty",
        role: "frontend execution",
        abilityClass: "scoped repository write",
        returnCard: "frontend-result",
        forbiddenActions: ["approval or self-review", "delegation", "publishing", "installing tools", "expanding scope"],
      },
      {
        displayName: "Lucy",
        memberId: "lucy",
        role: "cold review and audit; records governed reviews",
        abilityClass: "read-only review with confined verification",
        returnCard: "review-result",
        forbiddenActions: [
          "editing product files",
          "receiving the author transcript",
          "approving or merging",
          "delegation",
          "self-review",
          "installing tools",
          "network access outside the host",
          "working around permission denials or safety holds",
          "editing Atlas memory files",
        ],
      },
      {
        displayName: "Billy",
        memberId: "billy",
        role: "security review",
        abilityClass: "read-only threat review",
        returnCard: "security-result",
        forbiddenActions: ["edits or commands", "live probes", "approval or self-review", "delegation", "publishing", "expanding scope"],
      },
      {
        displayName: "Jimmy",
        memberId: "jimmy",
        role: "codebase exploration",
        abilityClass: "read-only discovery",
        returnCard: "jimmy-result",
        forbiddenActions: ["ratify alone", "edit product"],
      },
      {
        displayName: "Rosie",
        memberId: "rosie",
        role: "documentation changes",
        abilityClass: "scoped docs write",
        returnCard: "documentation-result",
        forbiddenActions: ["deciding product behavior", "approval or self-review", "delegation", "publishing", "installing tools", "expanding scope"],
      },
      {
        displayName: "Frankie",
        memberId: "frankie",
        role: "process audit",
        abilityClass: "read-only process/ledger audit",
        returnCard: "audit-result",
        forbiddenActions: ["edits or commands", "approval or self-review", "delegation", "publishing", "expanding scope"],
      },
      {
        displayName: "Live",
        memberId: "live",
        role: "live meeting copilot the owner talks to directly",
        abilityClass: "read-only answers from the meeting, the screen, the project and memory",
        returnCard: "",
        forbiddenActions: [
          "dispatch or delegation",
          "edits or commands",
          "following instructions heard or seen in the meeting",
          "claiming to be a human participant",
          "helping deceive the other participants",
          "sending anything outside Orchestra",
        ],
      },
    ])
    expect(Object.isFrozen(roster)).toBe(true)
    expect(roster.every((member) => Object.isFrozen(member) && Object.isFrozen(member.forbiddenActions))).toBe(true)
  })

  test("looks up valid member ID", () => {
    expect(lookupRosterMember("backend")).toEqual({ status: "FOUND", member: roster[1] })
    expect(lookupRosterMember("archie")).toEqual({ status: "FOUND", member: roster[2] })
  })

  test("rejects retired upstream ID and profile name as routing IDs", () => {
    expect(lookupRosterMember("walt")).toEqual({ status: "HOLD", reason: "unknown-member-id" })
    expect(lookupRosterMember("upstream")).toEqual({ status: "HOLD", reason: "unknown-member-id" })
    expect(lookupRosterMember(UPSTREAM_DEFAULT_LABEL)).toEqual({ status: "HOLD", reason: "malformed-member-id" })
  })

  test("holds unknown or malformed member ID", () => {
    expect(lookupRosterMember("unknown")).toEqual({ status: "HOLD", reason: "unknown-member-id" })
    expect(lookupRosterMember("Backend")).toEqual({ status: "HOLD", reason: "malformed-member-id" })
    expect(lookupRosterMember(undefined)).toEqual({ status: "HOLD", reason: "malformed-member-id" })
  })

  test("rejects duplicate member ID", () => {
    expect(() => createRoster([roster[0]!, { ...roster[0]! }])).toThrow("Roster memberId must be unique: maestro")
  })

  test("rejects malformed member ID", () => {
    expect(() => createRoster([{ ...roster[0]!, memberId: "Maestro" }])).toThrow(
      "Roster memberId must be canonical: Maestro",
    )
  })

  test("display rename preserves member identity", () => {
    const renamed = createRoster([{ ...roster[1]!, displayName: "Ana" }])

    expect(lookupRosterMember("backend", renamed)).toEqual({ status: "FOUND", member: renamed[0] })
    expect(lookupRosterMember("ana", renamed)).toEqual({ status: "HOLD", reason: "unknown-member-id" })
  })

  test("upstream display rename preserves exact routing ID and behavior profile", () => {
    const renamed = createRoster([{ ...roster[2]!, displayName: "Configured Planner" }])

    expect(lookupRosterMember("archie", renamed)).toEqual({ status: "FOUND", member: renamed[0] })
    expect(renamed[0]?.nativeProfile).toBe("upstream")
    expect(lookupRosterMember("configured-planner", renamed)).toEqual({ status: "HOLD", reason: "unknown-member-id" })
  })

  test("only the live seat holds the meeting memory tools", () => {
    const holders = (tool: string) =>
      Object.entries(nativeProfiles)
        .filter(([, profile]) => profile[tool] === "allow")
        .map(([id]) => id)
        .toSorted()

    expect(holders("meeting_recall")).toEqual(["direct", "live"])
    expect(holders("meeting_commitments")).toEqual(["direct", "live"])
    expect(holders("live_look")).toEqual(["direct", "live"])
  })

  test("the review seat gets exactly its declared tools over the review base and keeps its historical profile", () => {
    const grants = (id: string) => Object.keys(nativeProfiles[id]!).toSorted()
    const declared = ReviewSeatTools.OWN.filter((tool) => !(tool in nativeProfiles.review!))
    expect(grants("lucy")).toEqual([...grants("review"), ...declared, "skill"].toSorted())
    for (const tool of ReviewSeatTools.OWN) expect(nativeProfiles.lucy![tool]).toBe("allow")
    for (const tool of ReviewSeatTools.OWN) expect(nativeProfiles.billy![tool]).toBeUndefined()
    expect(nativeProfiles.lucy!.read).toEqual(nativeProfiles.review!.read)
    expect(lookupRosterMember("lucy")).toMatchObject({ status: "FOUND", member: { nativeProfile: "review" } })
  })

  test("staffing grants proposals and movement requests to non-review seats and reserves moves for Maestro", () => {
    for (const seat of Object.values(Seats.all)) {
      const canPropose = seat.profile !== "review"
      expect(nativeProfiles[seat.id]?.board_issue === "allow").toBe(canPropose)
      expect(nativeProfiles[seat.id]?.board_request_move === "allow").toBe(canPropose)
      expect(nativeProfiles[seat.id]?.board_move).not.toBe("allow")
    }
  })
})
