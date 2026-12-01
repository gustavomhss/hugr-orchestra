export type JanitorReportEvent = {
  report: string
  notify: boolean
  source: string
}

const janitorReportListeners = new Set<(event: JanitorReportEvent) => void>()

export function onJanitorReport(listener: (event: JanitorReportEvent) => void) {
  janitorReportListeners.add(listener)
  return () => janitorReportListeners.delete(listener)
}

export function forwardJanitorReport(properties: unknown, source: string) {
  const inner =
    properties && typeof properties === "object" && "report" in properties
      ? (properties as { report?: unknown }).report
      : properties
  if (!inner || typeof inner !== "object") return
  const notify =
    properties && typeof properties === "object" && "notify" in properties
      ? (properties as { notify?: unknown }).notify !== false
      : true
  const event = { report: JSON.stringify(inner), notify, source }
  for (const listener of janitorReportListeners) listener(event)
  const api = window.api?.janitor
  // Local listeners already received the report; the Desktop bridge is a best-effort mirror.
  if (api) void api.publish(event.report, notify, source).catch(() => undefined)
}
