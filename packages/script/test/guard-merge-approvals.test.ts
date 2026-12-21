import { expect, test } from "bun:test"
import { YAML } from "bun"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { resolveMergeApprovals, type GuardMergeContext } from "../src/guard-merge-approvals"

const source = "a".repeat(40)
const base = "b".repeat(40)
const head = "c".repeat(40)
const other = "d".repeat(40)
const repo = path.resolve(import.meta.dir, "../../..")
const helper = path.join(repo, "packages/script/src/guard-merge-approvals.ts")
const workflowPath = ".github/workflows/atlas-runtime-checks.yml"
const list = (route: string, page = 1) => route + "?per_page=100&page=" + page
const label = "guardrail-approved:protected-paths"
const token = "fixture-token"

function fixture() {
  const event: Record<string, unknown> = { repository: { full_name: "safety/fixture", id: 37 }, ref: "refs/heads/dev",
    before: base, after: source, forced: false, created: false, deleted: false }
  const context: GuardMergeContext = { eventName: "push", repository: "safety/fixture", ref: "refs/heads/dev",
    sha: source, head: source, base, parents: [base, head], event }
  const pr: Record<string, unknown> = { number: 41, state: "closed", merged: true, merged_at: "2026-01-01T01:00:00Z",
    merge_commit_sha: source, head: { sha: head }, base: { ref: "dev", sha: other, repo: { full_name: "safety/fixture", id: 37 } } }
  const current = [{ name: label }]
  const events: Record<string, unknown>[] = [{ id: 1, event: "labeled", label: { name: label }, created_at: "2026-01-01T00:00:00Z",
    actor: { login: "reviewer", id: 7 } }]
  const permission = { permission: "write", user: { login: "reviewer", id: 7 } }
  const routes = new Map<string, unknown>([
    [list("commits/" + source + "/pulls"), [pr]], ["pulls/41", pr], [list("issues/41/labels"), current],
    [list("issues/41/events"), events], ["collaborators/reviewer/permission", permission],
  ])
  const calls: string[] = []
  const request = async (url: string, init: RequestInit) => {
    expect(url.startsWith("https://api.github.com/repos/safety/fixture/")).toBe(true)
    expect(init.method).toBe("GET")
    expect(init.redirect).toBe("error")
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer " + token)
    expect(new Headers(init.headers).get("x-github-api-version")).toBe("2022-11-28")
    expect(init.signal).toBeInstanceOf(AbortSignal)
    const route = url.slice("https://api.github.com/repos/safety/fixture/".length)
    calls.push(route)
    expect(routes.has(route), route).toBe(true)
    const value = routes.get(route)
    return value instanceof Response ? value.clone() : Response.json(value)
  }
  return { context, event, pr, current, events, permission, routes, calls, request }
}

test("only the actual reviewed merge inherits exact labels from authorized reviewer identities", async () => {
  for (const permission of ["write", "maintain", "admin"]) {
    const f = fixture()
    f.permission.permission = permission
    f.current.push({ name: "guardrail-approved" }, { name: "guardrail-approved:test-file-deleted" })
    for (const [index, name] of ["guardrail-approved", "guardrail-approved:test-file-deleted"].entries())
      f.events.push({ ...f.events[0], id: index + 2, label: { name } })
    const result = await resolveMergeApprovals(f.context, token, f.request)
    expect(result.approved).toEqual(["protected-paths", "test-file-deleted"])
    expect(result.pr).toEqual({ number: 41, merge: source, head, repository: "safety/fixture", ref: "dev" })
    expect(result.source).toEqual({ repository: "safety/fixture", repositoryId: 37, ref: "refs/heads/dev", head: source, base, parents: [base, head] })
    expect(result.labels.every((entry) => entry.granted && entry.actorId === 7 && entry.permissionActorId === 7 && entry.permission === permission)).toBe(true)
    expect(f.calls.filter((route) => route === "collaborators/reviewer/permission")).toHaveLength(1)
  }
})

test("inconsistent event, checkout, repository, ref and merge parents fail resolution", async () => {
  const mutations: ((f: ReturnType<typeof fixture>) => void)[] = [
    (f) => { f.context.sha = other }, (f) => { f.context.head = other }, (f) => { f.event.after = other },
    (f) => { f.event.before = other }, (f) => { f.context.base = other }, (f) => { f.context.parents[0] = other },
    (f) => { f.context.parents = [base, base] }, (f) => { f.context.parents = [base, source] },
    (f) => { f.event.repository = { full_name: "another/fixture", id: 37 } },
    (f) => { f.event.repository = { full_name: "safety/fixture", id: 0 } },
    (f) => { f.context.ref = "refs/heads/other" }, (f) => { f.context.eventName = "pull_request" },
    (f) => { f.context.head = "0".repeat(40) }, (f) => { f.context.parents[1] = "short" },
    (f) => { f.context.parents[1] = head + "\n" }, (f) => { f.event.before = base + "\n" },
  ]
  for (const mutate of mutations) {
    const f = fixture()
    mutate(f)
    await expect(resolveMergeApprovals(f.context, token, f.request)).rejects.toThrow("GUARD_APPROVAL_")
    expect(f.calls).toEqual([])
  }
})

test("every feature branch in Atlas runtime checks receives zero approvals without consulting GitHub", async () => {
  const workflow = YAML.parse(await Bun.file(path.join(repo, workflowPath)).text()) as { on: { push: { branches: string[] } } }
  const branches = workflow.on.push.branches.filter((branch) => branch !== "dev")
  expect(branches.sort()).toEqual(["atlas-apple-signing", "atlas-platform-delivery"])
  for (const branch of branches) {
    const f = fixture()
    f.context.ref = "refs/heads/" + branch
    f.event.ref = f.context.ref
    expect(await resolveMergeApprovals(f.context, token, f.request)).toMatchObject({
      status: "resolved", reason: "feature-branch", approved: [], labels: [], source: { ref: f.context.ref },
    })
    expect(f.calls).toEqual([])
  }
  const f = fixture()
  f.context.ref = "refs/heads/atlas-apple-signing-extra"
  f.event.ref = f.context.ref
  await expect(resolveMergeApprovals(f.context, token, f.request)).rejects.toThrow("GUARD_APPROVAL_REF")
  expect(f.calls).toEqual([])
})

test("valid direct and forced pushes grant nothing without consulting PR authorization", async () => {
  for (const mutate of [
    (f: ReturnType<typeof fixture>) => { f.context.parents = [base] },
    (f: ReturnType<typeof fixture>) => { f.context.parents = [base, head, other] },
    (f: ReturnType<typeof fixture>) => { f.event.forced = true },
  ]) {
    const f = fixture()
    mutate(f)
    expect((await resolveMergeApprovals(f.context, "", f.request)).approved).toEqual([])
    expect(f.calls).toEqual([])
  }
})

test("unrelated PRs grant nothing and ambiguous or changed merged records fail", async () => {
  const mutations: ((pr: Record<string, unknown>) => void)[] = [
    (pr) => { pr.state = "open" }, (pr) => { pr.merged_at = null }, (pr) => { pr.merge_commit_sha = other },
    (pr) => { pr.head = { sha: other } },
    (pr) => { pr.base = { ref: "main", repo: { full_name: "safety/fixture", id: 37 } } },
    (pr) => { pr.base = { ref: "dev", repo: { full_name: "another/fixture", id: 37 } } },
    (pr) => { pr.base = { ref: "dev", repo: { full_name: "safety/fixture", id: 38 } } },
  ]
  for (const mutate of mutations) {
    const f = fixture()
    mutate(f.pr)
    expect((await resolveMergeApprovals(f.context, token, f.request)).approved).toEqual([])
    expect(f.calls).toHaveLength(1)
  }
  const empty = fixture()
  empty.routes.set(list("commits/" + source + "/pulls"), [])
  expect((await resolveMergeApprovals(empty.context, token, empty.request)).reason).toBe("no-matching-pr")
  const ambiguous = fixture()
  ambiguous.routes.set(list("commits/" + source + "/pulls"), [ambiguous.pr, { ...ambiguous.pr, number: 42 }])
  await expect(resolveMergeApprovals(ambiguous.context, token, ambiguous.request)).rejects.toThrow("AMBIGUOUS_PR")
  const changed = fixture()
  changed.routes.set("pulls/41", { ...changed.pr, merged: false })
  await expect(resolveMergeApprovals(changed.context, token, changed.request)).rejects.toThrow("PR_CHANGED")
})

test("removed labels, missing applications, invalid syntax and unauthorized reapplication grant nothing", async () => {
  const removed = fixture()
  removed.current.length = 0
  expect((await resolveMergeApprovals(removed.context, token, removed.request)).approved).toEqual([])
  const missing = fixture()
  missing.events.length = 0
  expect((await resolveMergeApprovals(missing.context, token, missing.request)).labels[0]?.reason).toBe("missing-actor-or-event")
  const invalid = fixture()
  invalid.current.splice(0, 1, ...["guardrail-approved:", "guardrail-approvedx", "guardrail-approved::protected-paths",
    "guardrail-approved:protected-paths,test-file-deleted", "guardrail-approved:Protected-paths", "guardrail-approved:protected-paths\n"].map((name) => ({ name })))
  expect((await resolveMergeApprovals(invalid.context, token, invalid.request)).approved).toEqual([])
  expect(invalid.calls.some((route) => route.includes("/permission"))).toBe(false)
  const reapplied = fixture()
  reapplied.events.push({ ...reapplied.events[0], id: 2, created_at: "2026-01-02T00:00:00Z", actor: { login: "reader", id: 8 } })
  reapplied.routes.set("collaborators/reader/permission", { permission: "read", user: { login: "reader", id: 8 } })
  const result = await resolveMergeApprovals(reapplied.context, token, reapplied.request)
  expect(result.approved).toEqual([])
  expect(result.labels[0]).toMatchObject({ event: 2, actor: "reader", permission: "read", reason: "unauthorized-actor" })
})

test("permission identity is checked for every label including a cached login", async () => {
  const recycled = fixture()
  recycled.permission.user.id = 8
  expect((await resolveMergeApprovals(recycled.context, token, recycled.request)).labels[0]?.reason).toBe("actor-identity-changed")
  const cached = fixture()
  cached.current.push({ name: "guardrail-approved:test-file-deleted" })
  cached.events.push({ ...cached.events[0], id: 2, label: { name: "guardrail-approved:test-file-deleted" }, actor: { login: "reviewer", id: 8 } })
  const result = await resolveMergeApprovals(cached.context, token, cached.request)
  expect(result.approved).toEqual(["protected-paths"])
  expect(result.labels[1]).toMatchObject({ granted: false, actorId: 8, permissionActorId: 7, reason: "actor-identity-changed" })
  expect(cached.calls.filter((route) => route === "collaborators/reviewer/permission")).toHaveLength(1)
})

test("removal or reapplication during permission lookup revokes the earlier grant", async () => {
  for (const reapply of [false, true]) {
    const f = fixture()
    const result = await resolveMergeApprovals(f.context, token, async (url, init) => {
      if (url.endsWith("/permission")) {
        if (reapply) f.events.push({ ...f.events[0], id: 2, created_at: "2026-01-02T00:00:00Z", actor: { login: "reader", id: 8 } })
        if (!reapply) f.current.length = 0
      }
      return f.request(url, init)
    })
    expect(result.approved).toEqual([])
    expect(result.labels[0]?.reason).toBe(reapply ? "changed-application" : "removed-label")
  }
})

test("later-page applications and canonical repository-id links are followed completely", async () => {
  for (const alias of ["repos/safety/fixture", "repositories/37"]) {
    const f = fixture()
    const first = Array.from({ length: 100 }, (_, index) => ({ id: index + 1, event: "closed" }))
    f.routes.set(list("issues/41/events"), Response.json(first, { headers: {
      link: "<https://api.github.com/" + alias + "/issues/41/events?page=2&per_page=100>; rel=\"next\"",
    } }))
    f.routes.set(list("issues/41/events", 2), [{ ...f.events[0], id: 101 }])
    const result = await resolveMergeApprovals(f.context, token, f.request)
    expect(result.approved).toEqual(["protected-paths"])
    expect(result.labels[0]?.event).toBe(101)
    expect(f.calls.filter((route) => route === list("issues/41/events", 2))).toHaveLength(2)
  }
})

test("a final page of exactly 100 events is complete with or without a last link", async () => {
  for (const withLast of [false, true]) {
    const f = fixture()
    const events = [...f.events, ...Array.from({ length: 99 }, (_, index) => ({ id: index + 2, event: "closed" }))]
    f.routes.set(list("issues/41/events"), Response.json(events, { headers: withLast
      ? { link: "<https://api.github.com/repos/safety/fixture/issues/41/events?per_page=100&page=1>; rel=\"last\"" }
      : {} }))
    expect((await resolveMergeApprovals(f.context, token, f.request)).approved).toEqual(["protected-paths"])
    expect(f.calls.filter((route) => route.startsWith("issues/41/events"))).toEqual([list("issues/41/events"), list("issues/41/events")])
  }
})

test("wrong-origin, wrong-repository, incomplete, malformed and unbounded pagination fail", async () => {
  for (const link of [
    "<https://elsewhere.invalid/repos/safety/fixture/issues/41/events?per_page=100&page=2>; rel=\"next\"",
    "<https://api.github.com/repositories/38/issues/41/events?per_page=100&page=2>; rel=\"next\"",
    "<https://api.github.com/repos/safety/fixture/issues/42/events?per_page=100&page=2>; rel=\"next\"",
    "<https://api.github.com/repos/safety/fixture/issues/41/events?per_page=100&page=3>; rel=\"next\"",
    "<https://api.github.com/repos/safety/fixture/issues/41/events?per_page=100&page=2>; rel=\"last\"",
    "<https://api.github.com/repos/safety/fixture/issues/41/events?per_page=100&page=2&extra=1>; rel=\"next\"",
    "not a link",
  ]) {
    const f = fixture()
    f.routes.set(list("issues/41/events"), Response.json(f.events, { headers: { link } }))
    await expect(resolveMergeApprovals(f.context, token, f.request)).rejects.toThrow("GUARD_APPROVAL_")
  }
  for (const secondLast of [undefined, 2]) {
    const incomplete = fixture()
    const prefix = "<https://api.github.com/repos/safety/fixture/issues/41/events?per_page=100&page="
    incomplete.routes.set(list("issues/41/events"), Response.json(incomplete.events, { headers: {
      link: prefix + '2>; rel="next", ' + prefix + '3>; rel="last"',
    } }))
    incomplete.routes.set(list("issues/41/events", 2), Response.json([{ id: 2, event: "closed" }], { headers:
      secondLast === undefined ? {} : { link: prefix + secondLast + '>; rel="last"' } }))
    await expect(resolveMergeApprovals(incomplete.context, token, incomplete.request)).rejects.toThrow("PAGINATION")
  }
  const contradictory = fixture()
  contradictory.routes.set(list("issues/41/events"), Response.json(contradictory.events, { headers: {
    link: '<https://api.github.com/repos/safety/fixture/issues/41/events?per_page=100&page=2>; rel="next", <https://api.github.com/repos/safety/fixture/issues/41/events?per_page=100&page=1>; rel="last"',
  } }))
  await expect(resolveMergeApprovals(contradictory.context, token, contradictory.request)).rejects.toThrow("PAGINATION")
  const f = fixture()
  const pages: number[] = []
  await expect(resolveMergeApprovals(f.context, token, async (url, init) => {
    if (!url.includes("/events?")) return f.request(url, init)
    const page = Number(new URL(url).searchParams.get("page"))
    pages.push(page)
    return Response.json([{ id: page, event: "closed" }], { headers: {
      link: "<https://api.github.com/repos/safety/fixture/issues/41/events?per_page=100&page=" + (page + 1) + ">; rel=\"next\"",
    } })
  })).rejects.toThrow("PAGINATION_LIMIT")
  expect(pages).toEqual(Array.from({ length: 20 }, (_, index) => index + 1))
})

test("HTTP, redirect, shape, JSON and timeout errors cannot become an empty success", async () => {
  for (const response of [new Response("private body", { status: 403 }), new Response("", { status: 302 }),
    new Response("{"), Response.json({ not: "an array" })]) {
    const f = fixture()
    await expect(resolveMergeApprovals(f.context, token, async () => response.clone())).rejects.toThrow("GUARD_APPROVAL_")
  }
  const f = fixture()
  f.routes.set("collaborators/reviewer/permission", { permission: "admin", user: { login: "reviewer" } })
  await expect(resolveMergeApprovals(f.context, token, f.request)).rejects.toThrow("API_SHAPE")
  await expect(resolveMergeApprovals(f.context, token, async () => { throw new Error("arbitrary remote error") })).rejects.toThrow("GUARD_APPROVAL_HTTP")
  await expect(resolveMergeApprovals(f.context, token, async () => new Promise<Response>(() => {}), 10)).rejects.toThrow("GUARD_APPROVAL_TIMEOUT")
})

test("the real CLI emits an empty feature decision and fails with a sanitized receipt on inconsistent input", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "guard-approvals-"))
  try {
    const f = fixture()
    f.event.ref = "refs/heads/atlas-platform-delivery"
    const eventFile = path.join(directory, "event.json")
    await Bun.write(eventFile, JSON.stringify(f.event))
    const env = { ...process.env, GH_TOKEN: "", GITHUB_EVENT_NAME: "push", GITHUB_REPOSITORY: f.context.repository,
      GITHUB_REF: String(f.event.ref), GITHUB_SHA: source, GITHUB_EVENT_PATH: eventFile }
    const run = (checkout: string) => Bun.spawnSync([process.execPath, "--no-install", helper, checkout, base + " " + head, base],
      { cwd: repo, env, stdout: "pipe", stderr: "pipe" })
    const valid = run(source)
    expect(valid.exitCode).toBe(0)
    expect(JSON.parse(valid.stdout.toString())).toMatchObject({ status: "resolved", reason: "feature-branch", approved: [] })
    const invalid = run(other)
    expect(invalid.exitCode).not.toBe(0)
    expect(JSON.parse(invalid.stdout.toString())).toEqual({ status: "error", approved: [], error: "GUARD_APPROVAL_CONTEXT" })
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

type Workflow = { permissions: Record<string, string>; jobs: { runtime: { steps: { name?: string; run?: string; env?: Record<string, string>; if?: string; "continue-on-error"?: boolean }[] } } }
function wiring(workflow: Workflow) {
  expect(workflow.permissions).toEqual({ contents: "read", issues: "read", "pull-requests": "read" })
  const steps = workflow.jobs.runtime.steps.filter((step) => step.name === "Check repository guards")
  expect(steps).toHaveLength(1)
  const step = steps[0]!
  expect(step.if).toBe("always() && runner.os == 'Linux' && steps.dependencies.outcome == 'success'")
  expect(step["continue-on-error"]).toBeUndefined()
  expect(step.env).toEqual({ GH_TOKEN: "${{ github.token }}" })
  const run = step.run!
  for (const required of [
    "set -euo pipefail", 'guard_head=$(git rev-parse HEAD)', 'guard_parents=$(git show -s --format=%P HEAD)',
    'guard_base=$(git rev-parse "$ATLAS_GUARD_BASE^{commit}")', 'test "$guard_head" = "$GITHUB_SHA"',
    'bun packages/script/src/guard-merge-approvals.ts "$guard_head" "$guard_parents" "$guard_base"',
    '|| approval_status=$?', 'approved=""', 'git archive "$guard_base" script/guards | tar -x -C "$guard_runner"',
    'GUARDRAIL_APPROVED="$approved" bun run "$guard_runner/script/guards/run.ts" --cwd "$GITHUB_WORKSPACE" --base "$guard_base"',
    'tee "$ATLAS_RUNTIME_EVIDENCE/guards.log" || guard_status=$?',
    'if [ "$guard_status" -ne 0 ]; then exit "$guard_status"; fi', 'exit "$approval_status"',
  ]) expect(run).toContain(required)
  expect(run.indexOf("guard-merge-approvals.ts")).toBeLessThan(run.indexOf('git archive "$guard_base"'))
  expect(run.indexOf('git archive "$guard_base"')).toBeLessThan(run.indexOf('GUARDRAIL_APPROVED="$approved"'))
  expect(run.match(/\|\| approval_status=\$\?/g)).toHaveLength(2)
  expect(run).toContain('if [ "$approval_status" -ne 0 ]; then approved=""; fi')
  expect(run).not.toMatch(/--warn|--scope|--paths|GUARDRAIL_APPROVED=["']protected/)
}

test("the actual workflow binds approvals to Git, archives the base engine and preserves both failures", async () => {
  const workflow = YAML.parse(await Bun.file(path.join(repo, workflowPath)).text()) as Workflow
  wiring(workflow)
  const mutations: [string, string][] = [
    ["set -euo pipefail", "set -eu"],
    ['test "$guard_head" = "$GITHUB_SHA"', "true"],
    ['git archive "$guard_base" script/guards', "git archive HEAD script/guards"],
    ['|| approval_status=$?', "|| true"],
    ['|| guard_status=$?', "|| true"],
    ['--base "$guard_base"', '--base "origin/dev"'],
    ['--cwd "$GITHUB_WORKSPACE"', '--cwd "$guard_runner"'],
    ['exit "$approval_status"', "exit 0"],
    ['if [ "$approval_status" -ne 0 ]; then approved=""; fi', "true"],
  ]
  for (const [before, after] of mutations) {
    const copy = structuredClone(workflow)
    const step = copy.jobs.runtime.steps.find((entry) => entry.name === "Check repository guards")!
    expect(step.run).toContain(before)
    step.run = step.run!.replace(before, after)
    expect(() => wiring(copy)).toThrow()
  }
})

test("the real Script task hashes the approval workflow and the private helper and test", () => {
  const turbo = path.join(path.dirname(Bun.resolveSync("turbo/package.json", repo)), "bin/turbo")
  const result = Bun.spawnSync([process.execPath, turbo, "run", "test", "--dry=json", "--no-daemon", "--filter=@orchestra/script"],
    { cwd: repo, env: { ...process.env, TURBO_TELEMETRY_DISABLED: "1", DO_NOT_TRACK: "1" }, stdout: "pipe", stderr: "pipe" })
  expect(result.exitCode).toBe(0)
  const task = (JSON.parse(result.stdout.toString()).tasks as { taskId: string; hash: string; inputs: Record<string, string> }[])
    .find((entry) => entry.taskId === "@orchestra/script#test")
  expect(task).toBeDefined()
  const found = Object.keys(task!.inputs)
  for (const file of [workflowPath, "packages/script/src/guard-merge-approvals.ts", "packages/script/test/guard-merge-approvals.test.ts"])
    expect(found.some((key) => path.resolve(repo, "packages/script", key) === path.join(repo, file)), file).toBe(true)
  process.stdout.write("GUARD_APPROVAL_CACHE_INPUTS " + JSON.stringify({ task: task!.taskId, hash: task!.hash,
    inputs: Object.fromEntries(Object.entries(task!.inputs).filter(([key]) => key.includes("guard-merge-approvals") || key.includes("atlas-runtime-checks"))) }) + "\n")
}, 30_000)
