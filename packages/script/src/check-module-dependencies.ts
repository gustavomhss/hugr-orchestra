// Private dependency directions from the existing architecture descriptor. Direct edges honor type/value mode;
// transitive returns follow only static value imports/reexports. Type cycles and lazy loaders are not a runtime DAG proof.
import { SOURCE, type DependencyTarget, type IndeterminateModule, type Member, type Workspace } from "./module-architecture"

export type DependencyEdge = { file: string; specifier: string; syntax: string; typeOnly: boolean; from: Member; to?: Member; target?: string }
type Finding = { rule: string; file: string; specifier: string; message: string }
type Target = { mode: DependencyTarget["mode"]; label: string; path?: string; prefix?: boolean; specifier?: string }
type Unknown = { file: string; request: IndeterminateModule }
const matches = (pattern: string, file: string) => pattern.endsWith("/") ? file.startsWith(pattern) : file === pattern
const safe = (value: string) => !!value && !/[\\\x00-\x20\x7f]/.test(value) && !value.startsWith("/") &&
  value.split("/").every((part, index, parts) => part !== "." && part !== ".." && (part !== "" || index === parts.length - 1))
const modeMatches = (mode: Target["mode"], edge: DependencyEdge) => mode === "all" || (mode === "type") === edge.typeOnly
const hits = (target: Target, edge: DependencyEdge) => modeMatches(target.mode, edge) && (target.path === undefined
  ? edge.target === undefined && edge.to === undefined && target.specifier === edge.specifier
  : edge.target !== undefined && (target.prefix ? edge.target.startsWith(target.path) : edge.target === target.path))
const eager = (edge: DependencyEdge) => !edge.typeOnly && ["import", "export", "import-equals"].includes(edge.syntax)

export function dependencyDirections(
  workspace: Workspace,
  edges: DependencyEdge[],
  unknown: Unknown[],
  inScope: (file: string) => boolean,
  resolve: (member: Member, specifier: string) => string | undefined,
  reachable: (entry: string, next: (file: string) => string[]) => string[],
) {
  const violations: Finding[] = []
  const limits = new Set<string>()
  const byFile = new Map<string, DependencyEdge[]>()
  for (const edge of edges) byFile.set(edge.file, [...(byFile.get(edge.file) ?? []), edge])
  const issue = (file: string, specifier: string, message: string) => violations.push({ rule: "R18", file, specifier, message })
  for (const member of workspace.members) {
    const owned = workspace.files.filter((file) => workspace.memberOf(file) === member && SOURCE.test(file))
    const relative = (file: string) => file.slice(member.path.length + 1)
    for (const [index, rule] of (member.spec.dependencyRules ?? []).entries()) {
      const label = `${member.alias}.dependencyRules.${index}`
      const invalid = (message: string) => issue("script/module-architecture.json", label, message)
      const invalidFrom = rule.from.filter((pattern) => !safe(pattern) || !owned.some((file) => matches(pattern, relative(file))))
      if (invalidFrom.length > 0) { invalid(`unsafe or unmatched from paths: ${invalidFrom.join(", ")}`); continue }
      let broken = false
      const compile = (input: DependencyTarget): Target | undefined => {
        const reject = (message: string) => { invalid(message); broken = true; return undefined }
        if (input.path !== undefined) {
          if (!safe(input.path) || !owned.some((file) => matches(input.path!, relative(file)))) return reject(`unsafe or unmatched target path: ${input.path}`)
          return { mode: input.mode, label: input.path, path: `${member.path}/${input.path}`, prefix: input.path.endsWith("/") }
        }
        const specifier = input.specifier
        if (typeof specifier !== "string" || !safe(specifier) || specifier.startsWith(".") || specifier.startsWith("#")) return reject(`unsafe target specifier: ${specifier}`)
        const owner = workspace.members.find((candidate) => specifier === candidate.name || specifier.startsWith(`${candidate.name}/`))
        if (!owner) return { mode: input.mode, label: specifier, specifier }
        const target = resolve(member, specifier)
        if (target === undefined || !workspace.files.includes(target) || workspace.memberOf(target) !== owner) return reject(`public target does not resolve in its owner: ${specifier}`)
        return { mode: input.mode, label: specifier, path: target }
      }
      const allow = rule.allow?.map(compile).filter((target): target is Target => target !== undefined)
      const forbid = rule.forbid?.map(compile).filter((target): target is Target => target !== undefined) ?? []
      if (broken) continue
      const sources = owned.filter((file) => inScope(file) && rule.from.some((pattern) => matches(pattern, relative(file))))
      for (const source of sources) {
        for (const edge of byFile.get(source) ?? []) {
          if (edge.target === source) continue // namespace self-export, not a dependency on another module
          if (allow && !allow.some((target) => hits(target, edge))) issue(source, edge.specifier, `${label}: dependency is outside the closed allow list`)
          const denied = forbid.find((target) => hits(target, edge))
          if (denied) issue(source, edge.specifier, `${label}: direct ${edge.typeOnly ? "type" : "value"} dependency on ${denied.label} is forbidden`)
        }
        for (const item of unknown.filter((item) => item.file === source)) {
          const message = `${source}:${item.request.start} ${item.request.kind} ${item.request.text}`
          if (allow) issue(source, `indeterminate:${item.request.start}`, `${label}: closed allow list cannot resolve ${item.request.kind} target`)
          else limits.add(`LIMIT R18 ${message}: consumer rule cannot prove this target; dynamic cycles are not qualified`)
        }
        if (forbid.every((target) => target.mode === "type")) continue
        const reached = reachable(source, (file) => (byFile.get(file) ?? []).filter(eager).flatMap((edge) => edge.target === undefined ? [] : [edge.target]))
        for (const bridge of reached) {
          if (bridge === source) continue
          for (const edge of (byFile.get(bridge) ?? []).filter(eager)) {
            if (edge.target === edge.file) continue
            const denied = forbid.find((target) => hits(target, edge))
            if (denied) issue(source, `static:${denied.label}`, `${label}: static value path reaches ${denied.label} through ${bridge} (${edge.specifier})`)
          }
        }
      }
    }
  }
  return { violations, limits: [...limits].sort() }
}
