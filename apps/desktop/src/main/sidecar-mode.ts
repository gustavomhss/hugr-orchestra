/** Select the desktop-owned child unless the shared daemon is explicitly requested. */
export function sidecarMode(value: string | undefined) {
  if (value === "shared") return "shared" as const
  return "owned" as const
}
