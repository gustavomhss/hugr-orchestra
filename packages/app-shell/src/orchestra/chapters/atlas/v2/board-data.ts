type Entry = { id: string; parentId: string | null; kind: string; territoryIndex?: number | null }
type Link = { from: string; to: string; relation: string }
export type BoardGroup = { id: string; name: string; files: string[]; owner?: string }

// Group ids are presentation-only. Only native ids may leave the board for a read or action.
export function projectBoard(
  catalog: { nodes: readonly Entry[]; edges: readonly Link[] },
  territories: readonly { name: string; owner: string }[],
) {
  const entries = new Map(catalog.nodes.map((node) => [node.id, node]))
  const groups = new Map<string, BoardGroup>()
  const membership = new Map<string, string>()
  for (const file of catalog.nodes) {
    if (file.kind !== "file") continue
    const parents: Entry[] = []
    const seen = new Set([file.id])
    for (let id = file.parentId; id !== null && !seen.has(id); ) {
      seen.add(id)
      const parent = entries.get(id)
      if (!parent || parent.kind === "repo") break
      parents.push(parent)
      id = parent.parentId
    }
    const index = [file, ...parents].find(
      (n) => n.territoryIndex != null && territories[n.territoryIndex],
    )?.territoryIndex
    const territory = index == null ? undefined : territories[index]
    const root = parents.at(-1)?.id
    const unit =
      parents.find((p) => p.kind === "unit")?.id ??
      (root && ["packages", "modules", "apps"].includes(root) ? parents.at(-2)?.id : undefined) ??
      root ??
      "."
    const key = territory ? `territory:${territory.name}` : `unit:${unit}`
    const group: BoardGroup = groups.get(key) ?? {
      id: key,
      name: territory?.name ?? unit,
      owner: territory?.owner,
      files: [],
    }
    group.files.push(file.id)
    groups.set(key, group)
    membership.set(file.id, key)
  }
  const links = catalog.edges.filter(
    (e) => e.relation === "depends-on" && e.from !== e.to && membership.has(e.from) && membership.has(e.to),
  )
  function around(id: string, file: boolean) {
    const incoming = new Map<string, Link[]>()
    const outgoing = new Map<string, Link[]>()
    for (const link of links) {
      const from = file ? link.from : membership.get(link.from)!
      const to = file ? link.to : membership.get(link.to)!
      if (from === to || (from !== id && to !== id)) continue
      const side = from === id ? outgoing : incoming
      const key = from === id ? to : from
      const list = side.get(key)
      if (list) list.push(link)
      else side.set(key, [link])
    }
    return { incoming, outgoing }
  }
  const ordered = [...groups.values()].sort((a, b) => b.files.length - a.files.length || a.name.localeCompare(b.name))
  return { groups, ordered, membership, around }
}
