export type WorktreeProvider = {
  readonly registrations?: () => Promise<readonly { registrationID: string; projectID: string; directory: string; repository: string }[]>
  readonly authorize?: (input: { registrationID: string; projectID: string; directory: string }) => Promise<boolean>
  readonly publish: (input: { registrationID: string; hash: string; data: Uint8Array }) => Promise<"published" | "existing">
  readonly read: (input: { registrationID: string; hash: string; bytes: number }) => Promise<Uint8Array>
}
