type Entry = { id: string; parentId: string | null; kind: string; territoryIndex?: number | null }
type Link = { from: string; to: string; relation: string }
export type BoardGroup = {
  id: string
  name: string
  files: string[]
  owner?: string
  area?: string
  path?: string
  feature?: boolean
  parentFeature?: string
}

// Group ids are presentation-only. Only native ids may leave the board for a read or action.
export function projectBoard(
  catalog: { nodes: readonly Entry[]; edges: readonly Link[] },
  territories: readonly { name: string; owner: string }[],
) {
  const entries = new Map(catalog.nodes.map((node) => [node.id, node]))
  const groups = new Map<string, BoardGroup>()
  const membership = new Map<string, string>()
  const directories = new Map<string, string>()
  const features = new Set<string>()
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
    // Keep a feature's implementation, views and tests together across nested folders.
    // A declared territory already supplies a semantic boundary and takes precedence.
    const feature =
      !territory &&
      parents.find(
        (parent, i) =>
          parent.id !== unit &&
          ["features", "chapters", "domains"].includes(parents[i + 1]?.id.split("/").at(-1) ?? ""),
      )
    if (feature) features.add(feature.id)
    directories.set(file.id, feature ? feature.id : (parents[0]?.id ?? "."))
  }
  const ordered = [...groups.values()].sort((a, b) => b.files.length - a.files.length || a.name.localeCompare(b.name))
  const parts = new Map<string, BoardGroup[]>()
  const detail = new Map(membership)
  for (const area of ordered) {
    const buckets = new Map<string, BoardGroup>()
    for (const file of area.files) {
      const path = directories.get(file)!
      const part: BoardGroup = buckets.get(path) ?? {
        id: `part:${JSON.stringify([area.id, path])}`,
        name: path,
        area: area.id,
        path,
        files: [],
      }
      part.files.push(file)
      buckets.set(path, part)
    }
    if (buckets.size === 1 && !features.has(directories.get(area.files[0]!)!)) {
      area.path = directories.get(area.files[0]!)
      continue
    }
    const children = [...buckets.values()].sort(
      (a, b) => b.files.length - a.files.length || a.name.localeCompare(b.name),
    )
    parts.set(area.id, children)
    const prefix = children[0]!.name.split("/")
    for (const child of children) {
      while (prefix.length && !child.name.startsWith(prefix.join("/") + "/")) prefix.pop()
    }
    for (const child of children) {
      child.feature = features.has(child.name) && !area.id.startsWith("territory:")
      child.name = child.feature ? child.name.split("/").at(-1)! : child.name.split("/").slice(prefix.length).join("/")
      groups.set(child.id, child)
      for (const file of child.files) detail.set(file, child.id)
    }
  }
  // At the folder level, expose dependencies inside a feature without splitting
  // the same feature into multiple targets on the package map.
  const shortcuts = [...groups.values()].filter((g) => g.feature)
  const folders = new Map<string, string>()
  for (const feature of shortcuts) {
    const root = feature.path!
    const children = new Map<string, BoardGroup>()
    for (const file of feature.files) {
      const path = entries.get(file)?.parentId ?? root
      const folder: BoardGroup = children.get(path) ?? {
        id: `folder:${JSON.stringify([feature.id, path])}`,
        name: path === root ? "" : path.slice(root.length + 1),
        path,
        area: feature.area,
        parentFeature: feature.id,
        files: [],
      }
      folder.files.push(file)
      children.set(path, folder)
    }
    if (children.size < 2) continue
    const sorted = [...children.values()].sort(
      (a, b) => b.files.length - a.files.length || a.name.localeCompare(b.name),
    )
    parts.set(feature.id, sorted)
    for (const folder of sorted) {
      groups.set(folder.id, folder)
      for (const file of folder.files) folders.set(file, folder.id)
    }
  }
  const links = catalog.edges.filter(
    (e) => e.relation === "depends-on" && e.from !== e.to && membership.has(e.from) && membership.has(e.to),
  )
  function around(id: string, file: boolean) {
    const scope = groups.get(id)
    const level = scope?.area ? detail : membership
    const endpoint = (path: string) => {
      if (file) return path
      if (scope?.parentFeature && detail.get(path) === scope.parentFeature) return folders.get(path)!
      return level.get(path)!
    }
    const incoming = new Map<string, Link[]>()
    const outgoing = new Map<string, Link[]>()
    for (const link of links) {
      const from = endpoint(link.from)
      const to = endpoint(link.to)
      if (from === to || (from !== id && to !== id)) continue
      const side = from === id ? outgoing : incoming
      const key = from === id ? to : from
      const list = side.get(key)
      if (list) list.push(link)
      else side.set(key, [link])
    }
    return { incoming, outgoing }
  }
  return { groups, ordered, membership, detail, folders, parts, around, shortcuts }
}
