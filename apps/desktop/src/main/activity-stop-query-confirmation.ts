import type { ActivityStopQueryAuthority } from "@orchestra/core/activity-stop-query-authority"
import type { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import type { ActivityStopQuery } from "@orchestra/schema/activity-stop-query"
import type { BrowserWindow } from "electron"

export type ActivityStopQueryConfirmationSession = {
  isCurrent(): boolean
  isAvailable?(): Promise<boolean>
  readonly humanID: string
  readonly ownerID: string
  readonly sidecarSessionID: string
  preview(input: { readonly ownerID: string; readonly query: string }, signal?: AbortSignal): Promise<ActivityStopQuery.Preview | undefined>
  confirm(input: ActivityStopQuery.Confirmation, signal?: AbortSignal): Promise<ActivityStopQuery.Result | undefined>
  verifyProof(input: { readonly nonce: string; readonly body: string; readonly mac: string },
    endpoint: typeof ActivityPrivateChannel.stopQueryHumanPath | typeof ActivityPrivateChannel.stopConfirmPath): Promise<boolean>
  affirm(input: { readonly preview: ActivityStopQueryAuthority.Preview; readonly humanID: string }):
    Promise<ActivityStopQueryAuthority.Confirmation | undefined>
}

export async function confirmActivityStopQuery(input: {
  readonly window: BrowserWindow
  readonly dialog: Pick<typeof import("electron").dialog, "showMessageBox">
  readonly session: ActivityStopQueryConfirmationSession
  readonly preview: ActivityStopQueryAuthority.Preview
  readonly humanID: string
  readonly isCurrent: () => boolean
  readonly now?: () => number
}) {
  const preview = structuredClone(input.preview)
  const serializedPreview = JSON.stringify(preview)
  const now = input.now ?? Date.now
  const current = () => {
    const currentTime = now()
    return input.isCurrent() && input.session.isCurrent() && JSON.stringify(input.preview) === serializedPreview &&
      Number.isSafeInteger(preview.expiresAt) && Number.isFinite(currentTime) && preview.expiresAt > currentTime &&
      preview.expiresAt <= currentTime + 60_000
  }
  if (input.humanID !== input.session.humanID || !validHumanID(input.humanID) || !current() ||
    preview.ownerID !== input.session.ownerID || preview.instanceID !== input.session.sidecarSessionID ||
    [...preview.selected, ...preview.kept].some((entry) => entry.members.length !== entry.memberNames.length ||
      entry.members.some((member, index) => entry.memberNames[index]?.id !== member || !entry.memberNames[index]?.name.trim()))) return undefined
  const detail = renderPreview(preview)
  if (!detail || Buffer.byteLength(detail) > 48 * 1024) return undefined
  const response = await input.dialog.showMessageBox(input.window, {
    type: "warning",
    title: "Confirm activity Stop query",
    message: `Stop the selected members for “${literal(preview.query)}”?`,
    detail,
    buttons: ["Cancel", "Stop selected members"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  })
  if (response.response !== 1 || !current()) return undefined
  const confirmation = await input.session.affirm({ preview, humanID: input.humanID })
  if (!current() || !confirmation || confirmation.token !== preview.token || confirmation.humanID !== input.humanID ||
    confirmation.proof === undefined || confirmation.proof === null ||
    JSON.stringify(confirmation.selected) !== JSON.stringify(preview.selected) ||
    JSON.stringify(confirmation.kept) !== JSON.stringify(preview.kept)) return undefined
  return confirmation
}

function renderPreview(preview: ActivityStopQueryAuthority.Preview) {
  return [
    "Scope: owned isolated activity cohort",
    `Owner: ${literal(preview.ownerID)}`,
    `Sidecar session: ${literal(preview.instanceID)}`,
    `Challenge: ${literal(preview.token)}`,
    `Expires: ${new Date(preview.expiresAt).toISOString()}`,
    "",
    "ENTERING STOP:",
    ...preview.selected.flatMap((entry) => [
      `${literal(entry.executable)} — ${literal(entry.owner)}`,
      `Record: ${literal(entry.recordID)} | Tree: ${literal(entry.treeID)} | Generation: ${literal(entry.generation)}`,
      `Members: ${entry.memberNames.map((member) => `${literal(member.name)} (${literal(member.id)})`).join(", ")}`,
    ]),
    "",
    "KEPT OUT:",
    ...(preview.kept.length ? preview.kept.flatMap((entry) => [
      `${literal(entry.executable)} — ${literal(entry.owner)} | ${literal(entry.reason)}`,
      `Record: ${literal(entry.recordID)} | Tree: ${literal(entry.treeID)} | Generation: ${literal(entry.generation)}`,
      `Members: ${entry.memberNames.map((member) => `${literal(member.name)} (${literal(member.id)})`).join(", ")}`,
    ]) : ["None"]),
  ].join("\n")
}

function validHumanID(value: string) {
  return typeof value === "string" && value.length > 0 && value.length <= 160 && value.trim() === value
}

function literal(value: string) {
  return JSON.stringify(value).replace(/\p{Cf}/gu, (character) =>
    `\\u{${character.codePointAt(0)?.toString(16)}}`,
  )
}
