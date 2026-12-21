type TransportResponse = {
  ok: boolean
  redirected: boolean
  url: string
  headers: { get(name: string): string | null }
  json(): Promise<unknown>
}
type Transport = (url: string, init: RequestInit) => Promise<TransportResponse>
export type GuardMergeContext = {
  eventName: string
  repository: string
  ref: string
  sha: string
  head: string
  base: string
  parents: string[]
  event: unknown
}
type Pull = { number: number; state: string; merged: boolean; merge: string | null; head: string; repository: string; repositoryId: number; ref: string }
type Observation = { label: string; rule: string; event?: number; actor?: string; actorId?: number; permission?: string; permissionActor?: string; permissionActorId?: number; granted: boolean; reason: string }
type Decision = {
  status: "resolved"
  reason: string
  source: { repository: string; repositoryId: number; ref: string; head: string; base: string; parents: string[] }
  pr?: { number: number; merge: string; head: string; repository: string; ref: string }
  approved: string[]
  labels: Observation[]
}

const origin = "https://api.github.com"
const sha = /^[0-9a-f]{40}$/
const repository = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const rule = /^[a-z][a-z0-9-]*$/

export async function resolveMergeApprovals(
  context: GuardMergeContext,
  token: string,
  transport: Transport = (url, init) => fetch(url, init),
  deadlineMs = 30_000,
): Promise<Decision> {
  const event = object(context.event)
  requireValue(context.eventName === "push" && repository.test(context.repository) && context.repository.trim() === context.repository, "CONTEXT")
  const identity = object(event.repository)
  requireValue(identity.full_name === context.repository && Number.isSafeInteger(identity.id) && Number(identity.id) > 0 && event.ref === context.ref, "CONTEXT")
  const repositoryId = Number(identity.id)
  requireValue([context.sha, context.head, context.base].every(commit), "CONTEXT")
  requireValue(context.sha === context.head && event.after === context.head && typeof event.before === "string" && event.before.length === 40 && sha.test(event.before), "CONTEXT")
  requireValue(Array.isArray(context.parents) && context.parents.every(commit) && new Set(context.parents).size === context.parents.length &&
    !context.parents.includes(context.head), "PARENTS")
  requireValue(["forced", "created", "deleted"].every((key) => typeof event[key] === "boolean"), "CONTEXT")
  requireValue(["refs/heads/dev", "refs/heads/atlas-platform-delivery", "refs/heads/atlas-apple-signing"].includes(context.ref), "REF")
  const result: Decision = {
    status: "resolved", reason: "feature-branch",
    source: { repository: context.repository, repositoryId, ref: context.ref, head: context.head, base: context.base, parents: [...context.parents] },
    approved: [], labels: [],
  }
  if (context.ref !== "refs/heads/dev") return result
  requireValue(event.before === context.base, "BASE")
  if (event.forced || event.created || event.deleted) return { ...result, reason: "ineligible-push" }
  if (context.parents.length !== 2) return { ...result, reason: "non-merge-push" }
  requireValue(context.parents[0] === context.base, "PARENTS")
  requireValue(token.length > 0, "TOKEN")
  return bounded(async (signal) => {
    const api = github(context.repository, repositoryId, token, transport, signal)
    const associated = (await api.list("commits/" + context.head + "/pulls")).map((value) => pull(value, false))
    requireValue(new Set(associated.map((item) => item.number)).size === associated.length, "API_SHAPE")
    const matches = associated.filter((item) => matchesMerge(item, context, repositoryId))
    requireValue(matches.length <= 1, "AMBIGUOUS_PR")
    if (matches.length === 0) return { ...result, reason: "no-matching-pr" }
    const selected = pull(await api.read("pulls/" + matches[0]!.number), true)
    requireValue(selected.number === matches[0]!.number && matchesMerge(selected, context, repositoryId), "PR_CHANGED")
    result.pr = { number: selected.number, merge: context.head, head: selected.head, repository: selected.repository, ref: selected.ref }
    result.reason = "reviewed-merge"
    const path = "issues/" + selected.number
    const current = labels(await api.list(path + "/labels"))
    const candidates = current.flatMap((name) => {
      if (!name.startsWith("guardrail-approved")) return []
      const id = labelRule(name)
      if (id) return [{ label: name, rule: id }]
      result.labels.push({ label: name, rule: "", granted: false, reason: "invalid-label" })
      return []
    })
    if (candidates.length === 0) return result
    const applications = latestApplications(await api.list(path + "/events"))
    const permissions = new Map<string, { permission: string; login: string; id: number }>()
    for (const candidate of candidates) {
      const application = applications.get(candidate.label)
      if (!application?.actor) {
        result.labels.push({ ...candidate, granted: false, reason: "missing-actor-or-event" })
        continue
      }
      const actor = application.actor
      if (!permissions.has(actor.login)) {
        const response = object(await api.read("collaborators/" + encodeURIComponent(actor.login) + "/permission"))
        const user = object(response.user)
        requireValue(Number.isSafeInteger(user.id) && Number(user.id) > 0, "API_SHAPE")
        permissions.set(actor.login, { permission: text(response.permission), login: text(user.login), id: Number(user.id) })
      }
      const access = permissions.get(actor.login)!
      const sameActor = access.id === actor.id && access.login.toLowerCase() === actor.login.toLowerCase()
      const granted = sameActor && ["write", "maintain", "admin"].includes(access.permission)
      result.labels.push({ ...candidate, event: application.id, actor: actor.login, actorId: actor.id,
        permission: access.permission, permissionActor: access.login, permissionActorId: access.id, granted,
        reason: !sameActor ? "actor-identity-changed" : granted ? "authorized-reviewer" : "unauthorized-actor" })
    }
    // Recheck applications as well as presence: removal/reapplication cannot retain an earlier reviewer's grant.
    const latest = latestApplications(await api.list(path + "/events"))
    const retained = labels(await api.list(path + "/labels"))
    for (const observation of result.labels) {
      if (!observation.granted) continue
      const application = latest.get(observation.label)
      if (application?.id !== observation.event || application?.actor?.id !== observation.actorId || application?.actor?.login !== observation.actor) {
        observation.granted = false
        observation.reason = "changed-application"
      }
      if (!retained.includes(observation.label)) {
        observation.granted = false
        observation.reason = "removed-label"
      }
    }
    result.approved = [...new Set(result.labels.filter((entry) => entry.granted).map((entry) => entry.rule))].sort()
    return result
  }, deadlineMs)
}

function matchesMerge(pull: Pull, context: GuardMergeContext, repositoryId: number) {
  return pull.state === "closed" && pull.merged && pull.merge === context.head && pull.head === context.parents[1] &&
    pull.repository === context.repository && pull.repositoryId === repositoryId && pull.ref === "dev"
}

function pull(value: unknown, individual: boolean): Pull {
  const item = object(value)
  const base = object(item.base)
  requireValue(Number.isSafeInteger(item.number) && Number(item.number) > 0 && ["open", "closed"].includes(String(item.state)), "API_SHAPE")
  requireValue(item.merge_commit_sha === null || commit(item.merge_commit_sha), "API_SHAPE")
  requireValue(item.merged_at === null || (typeof item.merged_at === "string" && Number.isFinite(Date.parse(item.merged_at))), "API_SHAPE")
  requireValue(!individual || typeof item.merged === "boolean", "API_SHAPE")
  const head = object(item.head).sha
  const destination = object(base.repo)
  const name = destination.full_name
  requireValue(Number.isSafeInteger(destination.id) && Number(destination.id) > 0, "API_SHAPE")
  requireValue(commit(head) && typeof name === "string" && repository.test(name) && name.trim() === name && typeof base.ref === "string", "API_SHAPE")
  return { number: Number(item.number), state: String(item.state), merged: item.merged_at !== null && (!individual || item.merged === true),
    merge: item.merge_commit_sha === null ? null : String(item.merge_commit_sha), head: String(head), repository: String(name), repositoryId: Number(destination.id), ref: String(base.ref) }
}

function labelRule(label: string) {
  if (label === "guardrail-approved") return "protected-paths"
  const prefix = "guardrail-approved:"
  const suffix = label.startsWith(prefix) ? label.slice(prefix.length) : ""
  return rule.test(suffix) && suffix.trim() === suffix ? suffix : undefined
}

function labels(value: unknown[]) {
  const names = value.map((item) => text(object(item).name))
  requireValue(new Set(names).size === names.length, "API_SHAPE")
  return names
}

function latestApplications(values: unknown[]) {
  const applications = new Map<string, { id: number; time: number; actor: { login: string; id: number } | null }>()
  for (const value of values) {
    const event = object(value)
    requireValue(Number.isSafeInteger(event.id) && Number(event.id) > 0 && typeof event.event === "string", "API_SHAPE")
    if (event.event !== "labeled") continue
    const name = text(object(event.label).name)
    const time = Date.parse(text(event.created_at))
    requireValue(Number.isFinite(time), "API_SHAPE")
    const actor = event.actor === null ? null : object(event.actor)
    if (actor) requireValue(typeof actor.login === "string" && actor.login.trim() === actor.login && /^[A-Za-z0-9][A-Za-z0-9-]*(?:\[bot\])?$/.test(actor.login) &&
      Number.isSafeInteger(actor.id) && Number(actor.id) > 0, "API_SHAPE")
    const previous = applications.get(name)
    if (!previous || time > previous.time || (time === previous.time && Number(event.id) > previous.id))
      applications.set(name, { id: Number(event.id), time, actor: actor ? { login: String(actor.login), id: Number(actor.id) } : null })
  }
  return applications
}

function github(repo: string, repositoryId: number, token: string, transport: Transport, signal: AbortSignal) {
  const root = origin + "/repos/" + repo + "/"
  const get = async (path: string) => {
    const url = root + path
    let response: TransportResponse
    try {
      response = await transport(url, { method: "GET", redirect: "error", signal,
        headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: "Bearer " + token } })
    } catch { return fail(signal.aborted ? "TIMEOUT" : "HTTP") }
    requireValue(response.ok && !response.redirected && (!response.url || response.url === url), "HTTP")
    const value: unknown = await response.json().catch(() => fail(signal.aborted ? "TIMEOUT" : "API_JSON"))
    return { value, link: response.headers.get("link") }
  }
  return {
    read: async (path: string) => (await get(path)).value,
    list: async (path: string) => {
      const found: unknown[] = []
      let declaredLast: number | undefined
      for (let page = 1; page <= 20; page++) {
        const response = await get(path + "?per_page=100&page=" + page)
        requireValue(Array.isArray(response.value) && response.value.length <= 100, "API_SHAPE")
        const items = response.value as unknown[]
        found.push(...items)
        const links = response.link === null ? [] : response.link.split(",").map((part) => {
          const match = part.match(/^\s*<([^>]+)>;\s*rel="([^"]+)"\s*$/)
          requireValue(match && ["first", "prev", "next", "last"].includes(match[2]!), "PAGINATION")
          const target = new URL(match![1]!)
          requireValue(target.origin === origin && [new URL(root + path).pathname, "/repositories/" + repositoryId + "/" + path].includes(target.pathname) && !target.hash &&
            !target.username && !target.password && [...target.searchParams].length === 2 &&
            target.searchParams.get("per_page") === "100" && /^[1-9][0-9]*$/.test(target.searchParams.get("page") ?? ""), "PAGINATION")
          return { page: Number(target.searchParams.get("page")), relation: match![2]! }
        })
        requireValue(new Set(links.map((link) => link.relation)).size === links.length, "PAGINATION")
        const next = links.find((link) => link.relation === "next")
        const last = links.find((link) => link.relation === "last")
        if (last) {
          requireValue(Number.isSafeInteger(last.page) && last.page >= page && (declaredLast === undefined || declaredLast === last.page), "PAGINATION")
          declaredLast = last.page
        }
        if (next) requireValue(next.page === page + 1 && items.length > 0 && (declaredLast === undefined || next.page <= declaredLast), "PAGINATION")
        if (!next) {
          requireValue(declaredLast === undefined || declaredLast === page, "PAGINATION")
          return found
        }
      }
      return fail("PAGINATION_LIMIT")
    },
  }
}

async function bounded<T>(work: (signal: AbortSignal) => Promise<T>, milliseconds: number): Promise<T> {
  requireValue(Number.isSafeInteger(milliseconds) && milliseconds > 0 && milliseconds <= 30_000, "DEADLINE")
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(new Error("GUARD_APPROVAL_TIMEOUT")) }, milliseconds)
  })
  try { return await Promise.race([work(controller.signal), expired]) }
  finally { clearTimeout(timer); controller.abort() }
}

function object(value: unknown): Record<string, unknown> {
  requireValue(value !== null && typeof value === "object" && !Array.isArray(value), "API_SHAPE")
  return value as Record<string, unknown>
}

function text(value: unknown) {
  requireValue(typeof value === "string" && value.length > 0 && value.length <= 200, "API_SHAPE")
  return String(value)
}

function commit(value: unknown): value is string {
  return typeof value === "string" && value.length === 40 && sha.test(value) && value !== "0".repeat(40)
}

function requireValue(value: unknown, code: string): asserts value {
  if (!value) fail(code)
}

function fail(code: string): never {
  throw new Error("GUARD_APPROVAL_" + code)
}

if (import.meta.main) {
  try {
    requireValue(Bun.argv.length === 5, "CLI_CONTEXT")
    const result = await resolveMergeApprovals({
      eventName: process.env.GITHUB_EVENT_NAME ?? "", repository: process.env.GITHUB_REPOSITORY ?? "",
      ref: process.env.GITHUB_REF ?? "", sha: process.env.GITHUB_SHA ?? "", head: Bun.argv[2]!,
      parents: Bun.argv[3]!.split(" ").filter(Boolean), base: Bun.argv[4]!,
      event: await Bun.file(process.env.GITHUB_EVENT_PATH ?? "").json(),
    }, process.env.GH_TOKEN ?? "")
    process.stdout.write(JSON.stringify(result, null, 2) + "\n")
  } catch (error) {
    process.stdout.write(JSON.stringify({ status: "error", approved: [],
      error: error instanceof Error && /^GUARD_APPROVAL_[A-Z_]+$/.test(error.message) ? error.message : "GUARD_APPROVAL_FAILED" }) + "\n")
    process.exitCode = 1
  }
}
