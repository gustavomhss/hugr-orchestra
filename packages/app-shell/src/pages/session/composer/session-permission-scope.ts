// `always` holds the resources "Allow always" saves for this project. "*" covers every request of the tool,
// anything else covers only those exact resources. No entries means the request cannot be remembered.
export function alwaysScope(always: readonly string[]) {
  if (!always.length) return
  if (always.every((resource) => resource.startsWith("literal:"))) return "exact" as const
  const resources = always.flatMap((resource) => (resource.startsWith("literal:") ? [] : [resource]))
  if (resources.includes("*")) return "any" as const
  if (resources.some((resource) => resource.includes("*") || resource.includes("?"))) return "pattern" as const
  return "exact" as const
}
