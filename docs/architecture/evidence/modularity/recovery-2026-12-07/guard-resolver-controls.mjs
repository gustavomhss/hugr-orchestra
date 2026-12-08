import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { REPOSITORY, REPOSITORY_ID, FIXED_BASE, FINAL_BRANCH, FINAL_WORKFLOW,
  RESOLUTION_MILLISECONDS, resolveApprovals, assertResolvedDecision, assertGuardReceipt } from "./guard-approvals.mjs";

const context = Object.freeze({ repository: REPOSITORY, repositoryId: REPOSITORY_ID,
  source: "1".repeat(40), tree: "2".repeat(40), base: FIXED_BASE, branch: FINAL_BRANCH,
  ref: "refs/heads/" + FINAL_BRANCH, workflow: FINAL_WORKFLOW, workflowSha: "1".repeat(40),
  event: "push", runId: "990001", runAttempt: "1", jobKey: "instrument" });
const token = "injected-transport-control-token";
const clone = (value) => JSON.parse(JSON.stringify(value));
const job = { id: 880001, name: "Qualify installed instrument", key: "instrument" };
const repo = { full_name: REPOSITORY, id: REPOSITORY_ID };
const actor = { login: "reviewer-example", id: 770001 };
const approvedLabel = "guardrail-approved";
const examplePull = () => ({ number: 71, state: "open", draft: true, merged_at: null, merged: false,
  head: { sha: context.source, ref: "modular-toolkit-shared", repo: clone(repo) },
  base: { sha: context.base, ref: "dev", repo: clone(repo) } });
const labeled = (id = 7001, user = actor, label = approvedLabel) =>
  ({ id, event: "labeled", label: { name: label }, created_at: "2026-12-07T20:00:00Z", actor: clone(user) });
const fixtureKind = "ISOLATED_INJECTED_GET_ONLY_NO_REAL_PRODUCT_APPROVAL";
const cases = [];
function fixture(options = {}) {
  const seen = new Map(), requests = [];
  const associated = options.associated ?? [examplePull()];
  const labels = options.labels ?? [{ name: approvedLabel }];
  const events = options.events ?? [labeled()];
  const transport = async (url, init) => {
    assert.equal(init.method, "GET"); assert.equal(init.redirect, "error");
    assert.equal(init.headers.Authorization, "Bearer " + token);
    assert.ok(init.signal instanceof AbortSignal);
    const parsed = new URL(url), root = "/repos/" + REPOSITORY + "/";
    assert.equal(parsed.origin, "https://api.github.com"); assert.ok(parsed.pathname.startsWith(root));
    const endpoint = parsed.pathname.slice(root.length), page = Number(parsed.searchParams.get("page") ?? 1);
    const occurrence = (seen.get(endpoint) ?? 0) + 1; seen.set(endpoint, occurrence);
    requests.push({ endpoint, page });
    if (options.hang === endpoint) return new Promise((_, reject) => {
      init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    });
    let value, link = null;
    const collection = (pages) => {
      const rows = pages[page - 1] ?? [];
      const make = (number, relation) => "<https://api.github.com" + parsed.pathname + "?per_page=100&page=" + number + '>; rel="' + relation + '"';
      const links = [];
      if (page > 1) links.push(make(1, "first"), make(page - 1, "prev"));
      if (page < pages.length) links.push(make(page + 1, "next"));
      if (pages.length > 1) links.push(make(pages.length, "last"));
      link = links.length ? links.join(", ") : null;
      return clone(rows);
    };
    if (endpoint === "git/ref/heads/" + FINAL_BRANCH)
      value = { ref: context.ref, object: { type: "commit", sha: options.refDrift && occurrence > 1 ? "3".repeat(40) : context.source } };
    else if (endpoint === "git/ref/heads/dev")
      value = { ref: "refs/heads/dev", object: { type: "commit", sha: options.baseDrift ? "4".repeat(40) : context.base } };
    else if (endpoint === "git/commits/" + context.source)
      value = { sha: context.source, tree: { sha: options.treeDrift ? "5".repeat(40) : context.tree } };
    else if (endpoint === "actions/runs/" + context.runId + "/attempts/" + context.runAttempt)
      value = { id: Number(context.runId), run_attempt: 1, head_sha: options.runDrift ? "6".repeat(40) : context.source,
        head_branch: FINAL_BRANCH, path: FINAL_WORKFLOW, event: "push", head_repository: clone(repo) };
    else if (endpoint === "actions/runs/" + context.runId + "/attempts/" + context.runAttempt + "/jobs")
      value = { total_count: options.jobCount ?? 1, jobs: [{ id: job.id, name: job.name, run_id: Number(context.runId),
        run_attempt: 1, head_sha: context.source, status: "in_progress" }] };
    else if (endpoint === "commits/" + context.source + "/pulls")
      value = collection(options.associatedPages ?? [associated]);
    else if (endpoint.startsWith("pulls/")) {
      value = clone(associated.find((item) => item.number === Number(endpoint.slice(6))) ?? examplePull());
      if (options.individual) options.individual(value, occurrence);
    } else if (/^issues\/[0-9]+\/labels$/.test(endpoint))
      value = collection(options.labelsPages ?? [occurrence > 1 && options.labelsAfter ? options.labelsAfter : labels]);
    else if (/^issues\/[0-9]+\/events$/.test(endpoint))
      value = collection(options.eventsPages ?? [occurrence > 1 && options.eventsAfter ? options.eventsAfter : events]);
    else if (endpoint.startsWith("collaborators/")) {
      const login = decodeURIComponent(endpoint.split("/")[1]);
      value = { permission: options.permission ?? "write", user: { login, id: actor.id } };
      if (options.access) options.access(value, login);
    } else throw new Error("Unexpected fixture endpoint");
    if (options.mutateResponse) options.mutateResponse({ endpoint, page, occurrence, value });
    if (options.link && endpoint.includes(options.link.path)) link = options.link.value;
    const body = options.invalidJson && endpoint.includes("/pulls") ? "{" : JSON.stringify(value);
    const headers = new Headers({ "content-type": "application/json", "content-length": String(Buffer.byteLength(body)) });
    if (link !== null) headers.set("link", link);
    if (options.lengthMismatch && endpoint.includes("/pulls")) headers.set("content-length", "1");
    if (options.largeBody && endpoint.includes("/pulls")) headers.set("content-length", String(8 * 1024 * 1024));
    return { status: options.httpError && endpoint.startsWith("collaborators/") ? 403 : 200,
      redirected: options.redirected === true, url: options.foreignUrl ? "https://example.invalid/" : url,
      headers, body: new Response(body).body };
  };
  return { transport, requests };
}
async function resolveFixture(options = {}, suppliedContext = context) {
  const mock = fixture(options);
  const result = await resolveApprovals(suppliedContext, token, mock.transport);
  assertResolvedDecision(result, suppliedContext, job);
  return { result, requests: mock.requests };
}
function proof(name, run, timeout = 10000) {
  test(name, { timeout, concurrency: false }, async () => {
    await run(); cases.push({ name, status: "PASS", kind: fixtureKind });
  });
}
for (const permission of ["write", "maintain", "admin"])
  proof("grants only a current real-shape " + permission + " actor", async () => {
    const { result } = await resolveFixture({ permission });
    assert.deepEqual(result.approved, ["protected-paths"]); assert.equal(result.pr.head.ref, "modular-toolkit-shared");
  });
proof("qualified rule and plain alias deduplicate by rule", async () => {
  const label = "guardrail-approved:protected-paths";
  const { result } = await resolveFixture({ labels: [{ name: approvedLabel }, { name: label }], events: [labeled(), labeled(7002, actor, label)] });
  assert.deepEqual(result.approved, ["protected-paths"]); assert.equal(result.labels.filter((item) => item.granted).length, 2);
});
proof("later associated-PR page is fully consumed", async () => {
  const earlier = Array.from({ length: 100 }, (_, index) => ({ ...examplePull(), number: 100 + index, state: "closed" }));
  const { result, requests } = await resolveFixture({ associatedPages: [earlier, [examplePull()]] });
  assert.deepEqual(result.approved, ["protected-paths"]); assert.ok(requests.some((item) => item.endpoint.endsWith("/pulls") && item.page === 2));
});
proof("later event page supplies the actual latest application", async () => {
  const filler = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, event: "assigned" }));
  const { result, requests } = await resolveFixture({ eventsPages: [filler, [labeled()]] });
  assert.deepEqual(result.approved, ["protected-paths"]); assert.ok(requests.some((item) => item.endpoint.endsWith("/events") && item.page === 2));
});
proof("no matching PR grants nothing", async () => assert.deepEqual((await resolveFixture({ associated: [] })).result.approved, []));
proof("no current approval label grants nothing", async () => assert.deepEqual((await resolveFixture({ labels: [] })).result.approved, []));
for (const [name, change] of [
  ["closed PR", (pr) => { pr.state = "closed"; }],
  ["merged PR", (pr) => { pr.state = "closed"; pr.merged = true; pr.merged_at = "2026-12-07T19:00:00Z"; }],
  ["fork head", (pr) => { pr.head.repo = { full_name: "example/fork", id: 42 }; }],
  ["foreign base", (pr) => { pr.base.repo.id = 42; }],
  ["wrong head", (pr) => { pr.head.sha = "7".repeat(40); }],
  ["wrong base", (pr) => { pr.base.sha = "8".repeat(40); }],
  ["wrong base branch", (pr) => { pr.base.ref = "main"; }],
  ["removed head repository", (pr) => { pr.head.repo = null; }]
]) proof(name + " cannot grant authority", async () => {
  const pr = examplePull(); change(pr); assert.deepEqual((await resolveFixture({ associated: [pr] })).result.approved, []);
});
proof("ambiguous matching PRs fail resolution", async () => {
  const second = examplePull(); second.number++;
  await assert.rejects(resolveFixture({ associated: [examplePull(), second] }), /FINAL_GUARD_AMBIGUOUS_PR/);
});
proof("contradictory initial individual PR fails", async () => {
  await assert.rejects(resolveFixture({ individual: (pr) => { pr.head.ref = "changed-ref"; } }), /FINAL_GUARD_PR_CHANGED/);
});
proof("changed final PR identity fails", async () => {
  await assert.rejects(resolveFixture({ individual: (pr, count) => { if (count > 1) pr.head.sha = "9".repeat(40); } }), /FINAL_GUARD_PR_CHANGED/);
});
proof("latest unauthorized reapplication defeats older authorization", async () => {
  const later = labeled(7002, { login: "read-only-example", id: 770002 });
  const { result } = await resolveFixture({ events: [labeled(), later], access: (response, login) => {
    if (login === "read-only-example") { response.permission = "read"; response.user.id = 770002; }
  } });
  assert.deepEqual(result.approved, []); assert.equal(result.labels[0].event, 7002);
});
proof("removed label revokes a tentative grant", async () => assert.deepEqual((await resolveFixture({ labelsAfter: [] })).result.approved, []));
proof("new application during the recheck revokes a tentative grant", async () =>
  assert.deepEqual((await resolveFixture({ eventsAfter: [labeled(7002)] })).result.approved, []));
proof("missing application actor grants nothing", async () => {
  const event = labeled(); event.actor = null;
  assert.deepEqual((await resolveFixture({ events: [event] })).result.approved, []);
});
proof("permission actor ID mismatch grants nothing", async () =>
  assert.deepEqual((await resolveFixture({ access: (value) => { value.user.id++; } })).result.approved, []));
proof("permission actor login mismatch grants nothing", async () =>
  assert.deepEqual((await resolveFixture({ access: (value) => { value.user.login = "different-example"; } })).result.approved, []));
proof("read permission grants nothing", async () => assert.deepEqual((await resolveFixture({ permission: "read" })).result.approved, []));
proof("malformed lookalike and comma labels cannot inject rules", async () => {
  const labels = ["guardrail-approved:", "guardrail-approved:protected-paths,another", "guardrail-approved-else",
    "guardrail-approved:UPPER", "guardrail-approved: a", "guardrail-approved::x"];
  const { result } = await resolveFixture({ labels: labels.map((name) => ({ name })), events: labels.map((name, i) => labeled(8000 + i, actor, name)) });
  assert.deepEqual(result.approved, []); assert.ok(result.labels.every((item) => !item.granted));
});
for (const [name, options, code] of [
  ["permission HTTP failure", { httpError: true }, "HTTP"],
  ["redirect", { redirected: true }, "HTTP"],
  ["foreign response origin", { foreignUrl: true }, "HTTP"],
  ["invalid JSON", { invalidJson: true }, "API_JSON"],
  ["body length mismatch", { lengthMismatch: true }, "BODY_LENGTH"],
  ["oversized declared body", { largeBody: true }, "BODY_LIMIT"],
  ["source tree drift", { treeDrift: true }, "SOURCE_CHANGED"],
  ["run source drift", { runDrift: true }, "RUN_CHANGED"],
  ["live base drift", { baseDrift: true }, "BASE_CHANGED"],
  ["final source ref drift", { refDrift: true }, "REF_CHANGED"],
  ["incomplete jobs collection", { jobCount: 2 }, "PAGINATION"],
  ["foreign pagination origin", { link: { path: "/pulls", value: '<https://example.invalid/x?per_page=100&page=2>; rel="next"' } }, "PAGINATION"],
  ["duplicate pagination relation", { link: { path: "/pulls", value: "<https://api.github.com/repos/" + REPOSITORY + "/commits/" + context.source + '/pulls?per_page=100&page=2>; rel="next", <https://api.github.com/repos/' + REPOSITORY + "/commits/" + context.source + '/pulls?per_page=100&page=2>; rel="next"' } }, "PAGINATION"]
]) proof(name + " fails closed", async () => await assert.rejects(resolveFixture(options), new RegExp("FINAL_GUARD_" + code)));
proof("duplicate event IDs fail instead of selecting an authority", async () =>
  await assert.rejects(resolveFixture({ events: [labeled(), labeled()] }), /FINAL_GUARD_API_SHAPE/));
proof("invalid source context is rejected before GET", async () => {
  const mock = fixture();
  await assert.rejects(resolveApprovals({ ...context, repositoryId: 42 }, token, mock.transport), /FINAL_GUARD_CONTEXT/);
  assert.equal(mock.requests.length, 0);
});
proof("the fixed whole-operation deadline aborts a stalled transport", async () => {
  assert.equal(RESOLUTION_MILLISECONDS, 30000);
  const started = Date.now();
  await assert.rejects(resolveFixture({ hang: "git/ref/heads/dev" }), /FINAL_GUARD_TIMEOUT/);
  assert.ok(Date.now() - started >= 29500);
}, 45000);
const digest = (file) => createHash("sha256").update(fs.readFileSync(new URL(file, import.meta.url))).digest("hex");
function receipt(decision) {
  return { schemaVersion: 1, kind: "final-real-pr-guard-approval", status: "PASS", source: clone(context),
    runtime: { release: "node", node: "24.15.0", platform: "linux", arch: "x64" },
    resolver: { exitCode: 0, error: null, decision: clone(decision) },
    engine: { exitCode: 0, signal: null, error: null, base: FIXED_BASE, completeBaseDirectory: true,
      runner: "script/guards/run.ts", args: ["run", "script/guards/run.ts", "--cwd", ".", "--base", FIXED_BASE, "--json"],
      inputs: ["run.ts", "config.toml", "engine.ts", "rule.ts", "diff.ts", "rules/protected-paths.toml"].map((path) =>
        ({ path: "script/guards/" + path, mode: "100644", blob: "a".repeat(40) })),
      report: { base: FIXED_BASE, bootstrap: false, rules: 12, files: 7, approved: decision.approved, findings: [], errors: [] } },
    cleanup: { baseDirectoryRemoved: true, trackedCheckoutUnchanged: true, failures: [] }, firstFailure: null,
    selfAuthorization: false, suppliedApprovalOverride: false, durationMs: 10,
    helper: { resolverSha256: digest("./guard-approvals.mjs"), runnerSha256: digest("./guard-runner.mjs") },
    commands: [{ executable: "bun", args: ["run", "/example/script/guards/run.ts", "--cwd", "/example", "--base", FIXED_BASE, "--json"],
      exitCode: 0, signal: null, error: null }] };
}
proof("receipt admission rejects copied fixture inconsistencies", async () => {
  const { result } = await resolveFixture(), original = receipt(result);
  const expected = { identity: { ...context, repositoryId: String(REPOSITORY_ID) }, job,
    resolverSha256: original.helper.resolverSha256, runnerSha256: original.helper.runnerSha256 };
  assertGuardReceipt(original, expected);
  for (const change of [
    (row) => { row.source.source = "b".repeat(40); }, (row) => { row.resolver.exitCode = 1; },
    (row) => { row.engine.exitCode = 1; }, (row) => { row.engine.completeBaseDirectory = false; },
    (row) => { row.cleanup.trackedCheckoutUnchanged = false; }, (row) => { row.engine.report.bootstrap = true; },
    (row) => { row.resolver.decision.approved.push("invented"); }, (row) => { row.resolver.decision.labels[0].permission = "read"; },
    (row) => { row.engine.report.findings.push({ severity: "gate" }); }, (row) => { row.helper.runnerSha256 = "c".repeat(64); }
  ]) { const changed = clone(original); change(changed); assert.throws(() => assertGuardReceipt(changed, expected)); }
});
after(() => {
  fs.writeFileSync(new URL("./guard-resolver-controls.json", import.meta.url), JSON.stringify({
    format: 1, kind: fixtureKind, cases, completeCases: cases.length, realGateApprovalProvided: false
  }, null, 2) + "\n", { flag: "wx" });
});
