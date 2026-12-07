export const EXPLORER_WIRE_RENDER_LIMIT = 64

function compareIdentity(a: string, b: string) {
  const locale = a.localeCompare(b)
  return locale || (a < b ? -1 : a > b ? 1 : 0)
}

export function selectExplorerWirePaths<T>(
  paths: readonly T[],
  selected: (path: T) => boolean,
  identity: (path: T) => string,
  limit = EXPLORER_WIRE_RENDER_LIMIT,
) {
  const eligible = paths.length
  const rendered = [...paths]
    .sort((a, b) => Number(selected(b)) - Number(selected(a)) || compareIdentity(identity(a), identity(b)))
    .slice(0, Math.max(0, limit))
  return { rendered, eligible, omitted: Math.max(0, eligible - rendered.length) }
}
