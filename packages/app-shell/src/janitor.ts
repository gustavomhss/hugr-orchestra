export type JanitorAPI = {
  getReport: () => Promise<{ report: string; source: string | null } | null>
  publish: (report: string, notify?: boolean, source?: string | null) => Promise<boolean>
  snooze: (minutes: number, source?: string | null) => Promise<boolean>
  dismiss: (source?: string | null) => Promise<boolean>
  onReport: (cb: (event: { report: string; notify: boolean; source: string | null }) => void) => () => void
}
