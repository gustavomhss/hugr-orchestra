import path from "path"
import { UpstreamArsenal } from "@orchestra/core/tool/upstream-arsenal"
import { Seats, type Seat } from "./seats"
import { validateInstalled } from "./seats/seat"
import { SeatSkillRoot } from "./seat-skill-root"
import { TRUNCATION_DIR } from "@orchestra/core/tool/truncation-dir"
import { ResearchSeatTools } from "@orchestra/core/research/seat-tools"
import { ReviewSeatTools } from "@orchestra/core/review/seat-tools"

// The backend specialist's packaged skills (F6.2): the source tree, or the copy a compiled build extracts from its embed.
export const backendSkills = Object.freeze({
  root: SeatSkillRoot.roots.backend,
  names: Seats.all.backend.skills,
})

// The backend seat's default display label, its only literal name in the repository (F1.2): config
// `agent.backend.name` or HUGR_BACKEND_NAME replaces it, and test/agent/specialist-name-guard.test.ts pins it.
export const BACKEND_DEFAULT_LABEL = "Charlie"
export const UPSTREAM_DEFAULT_LABEL = "Archie"

// Data written before the backend seat got its stable `backend` id carries its former id, which was the lowercased
// default label. It is derived, never spelled, and only read: `canonicalMemberId` maps it to `backend` wherever a stored
// or user-supplied member id enters, and every write uses `backend`.
export const LEGACY_BACKEND_ID = BACKEND_DEFAULT_LABEL.toLowerCase()

export function canonicalMemberId(id: string): string
export function canonicalMemberId(id: string | undefined): string | undefined
export function canonicalMemberId(id: string | undefined) {
  return id === LEGACY_BACKEND_ID ? "backend" : id
}

// Validate installed definitions before creating any profile or roster entry. Scaffold seeds have no prompt yet.
Object.values(Seats.all).forEach((seat) => {
  if (canonicalMemberId(seat.id) !== seat.id) throw new Error(`Native seat id must be canonical: ${seat.id}`)
  validateInstalled(seat)
})

// Seats never get a permission prompt, so what asks the owner elsewhere, reading .env files and publishing, is denied.
export const baseProfiles = Object.freeze({
  execution: Object.freeze({
    "*": "deny",
    discover_tools: "allow",
    read: envRead("deny"),
    glob: "allow",
    grep: "allow",
    bash: Object.freeze({ "*": "allow", ...publishRules("deny") }),
    edit: "allow",
  } as const),
  // A truncated tool result points at its saved full output, so review seats may read that directory. External access
  // also covers bash and edit, so only this profile, which holds neither, gets it; the others get no saved-file hint.
  review: Object.freeze({
    "*": "deny",
    discover_tools: "allow",
    read: envRead("deny"),
    glob: "allow",
    grep: "allow",
    maestro_record_review: "allow",
    external_directory: Object.freeze({ "*": "deny", [path.join(TRUNCATION_DIR, "*")]: "allow" } as const),
  } as const),
  // The research seat's tools come from its one descriptor (@orchestra/core/research/seat-tools). Its skills and Atlas Memory doors
  // are seat grants (seatProfile), so the base leaves them out.
  discovery: Object.freeze({
    "*": "deny" as const,
    discover_tools: "allow" as const,
    ...Object.fromEntries([...ResearchSeatTools.OWN, ...ResearchSeatTools.LOOP]
      .filter((id) => id !== "skill" && id !== "atlas_memory_recall" && id !== "atlas_memory_emit")
      .map((id) => [id, "allow" as const])),
    read: envRead("deny"),
    // research_capture kind url fetches under webfetch's permission; the webfetch tool itself is not the seat's.
    webfetch: "allow" as const,
    external_directory: Object.freeze({ "*": "deny", [path.join(TRUNCATION_DIR, "*")]: "allow" } as const),
  }),
  // A seat the owner talks to directly (docs/specs/live-seat): it reads and looks things up, sees one screen frame on
  // request and messages Maestro; it never edits, runs commands or dispatches.
  direct: Object.freeze({
    "*": "deny",
    discover_tools: "allow",
    read: envRead("deny"),
    glob: "allow",
    grep: "allow",
    websearch: "allow",
    webfetch: "allow",
    live_look: "allow",
    meeting_recall: "allow",
    meeting_commitments: "allow",
    team_message: "allow",
    external_directory: Object.freeze({ "*": "deny", [path.join(TRUNCATION_DIR, "*")]: "allow" } as const),
  } as const),
} as const)

type NativeProfile = Readonly<Record<string, "allow" | "deny" | Readonly<Record<string, "allow" | "deny">>>>

// These seats historically hashed their shared profile name. Keep that projection exactly; new seats use their id.
const historicalProfiles: Readonly<Record<string, Seat["profile"]>> = {
  patty: "execution", lucy: "review", billy: "review", jimmy: "review", rosie: "execution", frankie: "review",
}

// Profile aliases are stable behavior projections, not new routing ids or permission bases.
const profileKeys = new Set([...Object.keys(baseProfiles), ...Object.keys(Seats.all)])
Object.values(Seats.all).forEach((seat) => {
  if (!seat.profileKey || seat.profileKey === seat.id) return
  if (profileKeys.has(seat.profileKey)) throw new Error(`Native seat profile key collision: ${seat.profileKey}`)
  profileKeys.add(seat.profileKey)
})

export const nativeProfiles: Readonly<Record<string, NativeProfile>> = Object.freeze({
  ...baseProfiles,
  ...Object.fromEntries(Object.values(Seats.all).flatMap((seat) => {
    const profile = seatProfile(seat)
    return [[seat.id, profile], ...(seat.profileKey && seat.profileKey !== seat.id ? [[seat.profileKey, profile]] : [])]
  })),
})

// Seat-specific grants extend the unchanged base. The root edit deny is worktree-relative and added by Agent.
function seatProfile(seat: Seat): NativeProfile {
  const root = SeatSkillRoot.roots[seat.id]
  if (seat.skills.length > 0 && !root) throw new Error(`Missing native seat skill root: ${seat.id}`)
  return Object.freeze({
    ...baseProfiles[seat.profile],
    // Review seats retain their read-only remit. Core still reserves updates and moves for Maestro.
    ...(seat.profile === "review" ? {} : { board_issue: "allow" as const, board_request_move: "allow" as const }),
    ...Object.fromEntries((seat.mcp ?? []).map((server) => [`${server}_*`, "allow" as const])),
    // The review seat's tools come from its one descriptor (@orchestra/core/review/seat-tools); read keeps the base's
    // .env denial and skill is the seat's skills grant below. Atlas context arrives only through OWN. Memory names
    // are excluded here, not by a binding seatProfile would read before profiles are built.
    ...(seat.review ? Object.fromEntries([...ReviewSeatTools.OWN, ...ReviewSeatTools.LOOP]
      .filter((id) => !(["read", "skill", "atlas_memory_recall", "atlas_memory_emit"] as readonly string[]).includes(id))
      .map((id) => [id, "allow" as const])) : {}),
    ...(seat.atlasMemory ? { atlas_context: "allow" as const, atlas_memory_recall: "allow" as const, atlas_memory_emit: "allow" as const } : {}),
    ...(seat.id === "archie" ? {
      atlas_context: "allow" as const,
      archie_draft_workflow: "allow" as const,
      archie_draft_hook: "allow" as const,
      maestro_arsenal_catalog: "allow" as const,
      ...Object.fromEntries(["maestro_arsenal_describe", "maestro_arsenal_execute"].map((name) => [name, Object.freeze({
        "*": "deny" as const,
        ...Object.fromEntries(UpstreamArsenal.UPSTREAM_AUTHORING_OPERATIONS.map((operation) => [operation, "allow" as const])),
      })])),
    } : {}),
    ...(seat.skills.length > 0 ? {
      // A root opens its whole tree: every node below it is named `<root>-<path>`.
      skill: Object.freeze({
        "*": "deny" as const,
        ...Object.fromEntries(seat.skills.flatMap((name) => [[name, "allow" as const], [`${name}-*`, "allow" as const]])),
      }),
      external_directory: Object.freeze({
        ...(seat.profile === "review" ? baseProfiles.review.external_directory
          : seat.profile === "discovery" ? baseProfiles.discovery.external_directory
          : seat.profile === "direct" ? baseProfiles.direct.external_directory : { "*": "deny" as const }),
        [path.join(root, "*")]: "allow" as const,
        ...(SeatSkillRoot.shared && seat.skills.some((skill) => skill.startsWith("team-"))
          ? { [path.join(SeatSkillRoot.shared, "*")]: "allow" as const }
          : {}),
      }),
    } : {}),
  })
}

// Reads every file but .env files, which hold secrets; .env.example stays readable.
// Mirrors the github.com/github/gitignore Node.gitignore pattern for .env files.
export function envRead<Action extends "ask" | "deny">(action: Action) {
  return Object.freeze({ "*": "allow", "*.env": action, "*.env.*": action, "*.env.example": "allow" } as const)
}

// Commands that publish work. Maestro and general ask the owner before them; seats and explore are denied them.
export function publishRules<Action extends "ask" | "deny">(action: Action) {
  return Object.fromEntries(
    ["git push *", "git -C * push *", "gh pr create *", "gh pr merge *", "gh release *"].map(
      (command) => [command, action] as const,
    ),
  )
}

export type RosterMember = {
  readonly displayName: string
  readonly memberId: string
  readonly role: string
  readonly abilityClass: string
  readonly returnCard: string
  readonly forbiddenActions: readonly string[]
  readonly nativeProfile?: string
  readonly prompt?: string
}

export type Roster = readonly RosterMember[]

// Seat prompts are label templates: the host renders the configured display label (F1.2), so the roster holds none.
export const LABEL = "{{label}}"

export function renderPrompt(member: RosterMember, label: string) {
  return member.prompt?.replaceAll(LABEL, label)
}

export type RosterLookup =
  | { status: "FOUND"; member: RosterMember }
  | { status: "HOLD"; reason: "malformed-member-id" | "unknown-member-id" }

export const roster = createRoster([
  {
    displayName: "Maestro",
    memberId: "maestro",
    role: "conductor/integrator",
    abilityClass: "lifecycle, routing, reconcile, integration",
    returnCard: "transition/Project/merge receipt",
    forbiddenActions: ["product implementation", "self-approval", "self-review"],
  },
  ...Object.values(Seats.all).map(seatMember),
])

function seatMember(seat: Seat): RosterMember {
  const labels: Readonly<Record<string, string>> = {
    backend: BACKEND_DEFAULT_LABEL, archie: UPSTREAM_DEFAULT_LABEL, patty: "Patty", lucy: "Lucy", billy: "Billy", jimmy: "Jimmy", rosie: "Rosie", frankie: "Frankie", live: "Live",
  }
  return {
    displayName: labels[seat.id] ?? seat.id,
    memberId: seat.id,
    role: seat.role,
    abilityClass: seat.abilityClass,
    returnCard: seat.returnCard,
    forbiddenActions: seat.forbiddenActions,
    // A discovery seat projects its own id; seats that historically hashed their shared profile name keep it.
    nativeProfile: seat.profileKey ?? (seat.profile === "discovery" ? seat.id : (historicalProfiles[seat.id] ?? seat.id)),
    prompt: seat.prompt,
  }
}

export function createRoster(members: readonly RosterMember[]): Roster {
  const memberIds = new Set<string>()
  return Object.freeze(
    members.map((member) => {
      if (!wellFormedMemberId(member.memberId) || canonicalMemberId(member.memberId) !== member.memberId)
        throw new Error(`Roster memberId must be canonical: ${member.memberId}`)
      if (memberIds.has(member.memberId)) throw new Error(`Roster memberId must be unique: ${member.memberId}`)
      memberIds.add(member.memberId)
      // Windows checkouts may convert prompt files to CRLF; prompts and their hashes must not depend on the checkout.
      return Object.freeze({
        ...member,
        ...(member.prompt === undefined ? {} : { prompt: member.prompt.replaceAll("\r\n", "\n") }),
        forbiddenActions: Object.freeze([...member.forbiddenActions]),
      })
    }),
  )
}

export function lookupRosterMember(memberId: unknown, members: Roster = roster): RosterLookup {
  if (!wellFormedMemberId(memberId)) {
    return { status: "HOLD", reason: "malformed-member-id" }
  }
  const member = members.find((candidate) => candidate.memberId === canonicalMemberId(memberId))
  if (!member) return { status: "HOLD", reason: "unknown-member-id" }
  return { status: "FOUND", member }
}

function wellFormedMemberId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z]+(?:-[a-z]+)*$/.test(value)
}
