import assert from "node:assert/strict";

export const REPOSITORY = "gustavomhss/hugr-orchestra";
export const REPOSITORY_ID = 1405035578;
export const FIXED_BASE = "df35be4d8466db9eca2dec566b91456891145d2f";
export const FINAL_BRANCH = "qualification-installed-linux";
export const FINAL_WORKFLOW = ".github/workflows/modular-final-installed-linux.yml";
export const RESOLUTION_MILLISECONDS = 30000;
const ORIGIN = "https://api.github.com";
const SHA = /^[a-f0-9]{40}$/;
const RULE = /^[a-z][a-z0-9-]*$/;
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]*(?:\[bot\])?$/;
const MAX_PAGES = 20;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const allowedPermissions = new Set(["write", "maintain", "admin"]);
const fail = (code) => { throw new Error("FINAL_GUARD_" + code); };
const requireValue = (value, code) => { if (!value) fail(code); };
const object = (value) => { requireValue(value !== null && typeof value === "object" && !Array.isArray(value), "API_SHAPE"); return value; };
const text = (value) => { requireValue(typeof value === "string" && value.length > 0 && value.trim() === value, "API_SHAPE"); return value; };
const positiveId = (value) => { requireValue(Number.isSafeInteger(value) && value > 0, "API_SHAPE"); return value; };
const exact = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function normalizedError(error) {
  const value = typeof error?.message === "string" ? error.message : "";
  return /^FINAL_GUARD_[A-Z0-9_]+$/.test(value) ? value : "FINAL_GUARD_UNEXPECTED";
}
export function validateContext(context) {
  requireValue(context && typeof context === "object", "CONTEXT");
  requireValue(context.repository === REPOSITORY && context.repositoryId === REPOSITORY_ID, "CONTEXT");
  requireValue(SHA.test(context.source) && SHA.test(context.tree) && context.base === FIXED_BASE, "CONTEXT");
  requireValue(context.branch === FINAL_BRANCH && context.ref === "refs/heads/" + FINAL_BRANCH, "CONTEXT");
  requireValue(context.workflow === FINAL_WORKFLOW && context.workflowSha === context.source, "CONTEXT");
  requireValue(["push", "workflow_dispatch"].includes(context.event), "CONTEXT");
  requireValue(/^[1-9][0-9]*$/.test(context.runId) && /^[1-9][0-9]*$/.test(context.runAttempt), "CONTEXT");
  requireValue(context.jobKey === "instrument", "CONTEXT");
  return context;
}
function repositoryIdentity(value) {
  if (value === null) return null;
  const item = object(value);
  return { fullName: text(item.full_name), id: positiveId(item.id) };
}
function pull(value, individual) {
  const item = object(value), head = object(item.head), base = object(item.base);
  requireValue(["open", "closed"].includes(item.state) && typeof item.draft === "boolean", "API_SHAPE");
  requireValue(SHA.test(head.sha) && SHA.test(base.sha), "API_SHAPE");
  requireValue(item.merged_at === null || (typeof item.merged_at === "string" && Number.isFinite(Date.parse(item.merged_at))), "API_SHAPE");
  if (individual) requireValue(typeof item.merged === "boolean" && item.merged === (item.merged_at !== null), "API_SHAPE");
  return {
    number: positiveId(item.number), state: item.state, merged: item.merged_at !== null,
    head: { sha: head.sha, ref: text(head.ref), repository: repositoryIdentity(head.repo) },
    base: { sha: base.sha, ref: text(base.ref), repository: repositoryIdentity(base.repo) }
  };
}
function eligible(pr, context) {
  return pr.state === "open" && !pr.merged && pr.head.sha === context.source &&
    pr.base.ref === "dev" && pr.base.sha === context.base &&
    [pr.head.repository, pr.base.repository].every((repo) => repo?.fullName === REPOSITORY && repo?.id === REPOSITORY_ID);
}
function labelRule(name) {
  if (name === "guardrail-approved") return "protected-paths";
  const prefix = "guardrail-approved:";
  const value = name.startsWith(prefix) ? name.slice(prefix.length) : "";
  return RULE.test(value) ? value : null;
}
function labelNames(values) {
  const names = values.map((item) => text(object(item).name));
  requireValue(new Set(names).size === names.length, "API_SHAPE");
  return names;
}
function applications(values) {
  const found = new Map(), ids = new Set();
  for (const value of values) {
    const event = object(value), id = positiveId(event.id);
    requireValue(!ids.has(id) && typeof event.event === "string", "API_SHAPE"); ids.add(id);
    if (event.event !== "labeled") continue;
    const name = text(object(event.label).name), time = Date.parse(text(event.created_at));
    requireValue(Number.isFinite(time), "API_SHAPE");
    let actor = null;
    if (event.actor !== null) {
      const user = object(event.actor), login = text(user.login);
      requireValue(LOGIN.test(login), "API_SHAPE");
      actor = { login, id: positiveId(user.id) };
    }
    const previous = found.get(name);
    if (!previous || time > previous.time || (time === previous.time && id > previous.id))
      found.set(name, { id, time, actor });
  }
  return found;
}
function client(token, transport, signal, requests) {
  const root = ORIGIN + "/repos/" + REPOSITORY + "/";
  let requestsStarted = 0;
  const get = async (endpoint) => {
    requireValue(/^(?:commits\/[a-f0-9]{40}\/pulls|pulls\/[1-9][0-9]*|issues\/[1-9][0-9]*\/(?:labels|events)|collaborators\/[A-Za-z0-9%_.-]+\/permission|git\/(?:ref\/heads\/(?:dev|qualification-installed-linux)|commits\/[a-f0-9]{40})|actions\/runs\/[1-9][0-9]*\/attempts\/[1-9][0-9]*(?:\/jobs)?)(?:\?per_page=100&page=[1-9][0-9]*)?$/.test(endpoint), "API_PATH");
    requireValue(!signal.aborted && requestsStarted < 128, "REQUEST_LIMIT");
    requestsStarted += 1;
    const url = root + endpoint;
    let response;
    try {
      response = await transport(url, { method: "GET", redirect: "error", signal,
        headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Accept-Encoding": "identity", Authorization: "Bearer " + token } });
    } catch { return fail(signal.aborted ? "TIMEOUT" : "HTTP"); }
    requireValue(response && response.status === 200 && response.redirected === false && response.url === url, "HTTP");
    const length = response.headers.get("content-length");
    requireValue(length === null || (/^[0-9]+$/.test(length) && Number(length) <= MAX_RESPONSE_BYTES), "BODY_LIMIT");
    requireValue(response.body && typeof response.body.getReader === "function", "API_SHAPE");
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    try {
      for (;;) {
        requireValue(!signal.aborted, "TIMEOUT");
        const row = await reader.read();
        if (row.done) break;
        requireValue(row.value instanceof Uint8Array, "API_SHAPE");
        size += row.value.length; requireValue(size <= MAX_RESPONSE_BYTES, "BODY_LIMIT"); chunks.push(row.value);
      }
    } catch (error) {
      try { await reader.cancel(); } catch {}
      if (signal.aborted) fail("TIMEOUT");
      if (normalizedError(error) !== "FINAL_GUARD_UNEXPECTED") throw error;
      fail("HTTP");
    } finally { reader.releaseLock(); }
    const encoding = response.headers.get("content-encoding");
    requireValue(encoding === null || ["identity", "gzip", "deflate", "br"].includes(encoding), "CONTENT_ENCODING");
    if (length !== null && (encoding === null || encoding === "identity")) requireValue(Number(length) === size, "BODY_LENGTH");
    let value;
    try { value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))); }
    catch { return fail("API_JSON"); }
    requests.push({ endpoint, status: 200, bytes: size });
    return { value, link: response.headers.get("link") };
  };
  const linksOf = (link, endpoint, page) => {
    if (link === null) return [];
    requireValue(typeof link === "string" && link.length <= 8192, "PAGINATION");
    const links = link.split(",").map((part) => {
      const match = part.match(/^\s*<([^>]+)>;\s*rel="(first|prev|next|last)"\s*$/);
      requireValue(match, "PAGINATION");
      let url; try { url = new URL(match[1]); } catch { return fail("PAGINATION"); }
      requireValue(url.origin === ORIGIN && !url.username && !url.password && !url.hash &&
        [new URL(root + endpoint).pathname, "/repositories/" + REPOSITORY_ID + "/" + endpoint].includes(url.pathname) &&
        [...url.searchParams].length === 2 && url.searchParams.get("per_page") === "100" &&
        /^[1-9][0-9]*$/.test(url.searchParams.get("page") ?? ""), "PAGINATION");
      const number = Number(url.searchParams.get("page"));
      requireValue(Number.isSafeInteger(number) && number <= MAX_PAGES, "PAGINATION_LIMIT");
      if (match[2] === "first") requireValue(number === 1, "PAGINATION");
      if (match[2] === "prev") requireValue(number === page - 1, "PAGINATION");
      return { relation: match[2], page: number };
    });
    requireValue(new Set(links.map((item) => item.relation)).size === links.length, "PAGINATION");
    return links;
  };
  const list = async (endpoint, field = null) => {
    const found = []; let lastPage, total;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const response = await get(endpoint + "?per_page=100&page=" + page);
      const value = field === null ? response.value : object(response.value)[field];
      requireValue(Array.isArray(value) && value.length <= 100, "API_SHAPE");
      if (field !== null) {
        const count = response.value.total_count;
        requireValue(Number.isSafeInteger(count) && count >= 0 && count <= MAX_PAGES * 100, "API_SHAPE");
        if (total === undefined) total = count;
        requireValue(total === count, "PAGINATION_CHANGED");
      }
      found.push(...value);
      const links = linksOf(response.link, endpoint, page);
      const next = links.find((item) => item.relation === "next"), last = links.find((item) => item.relation === "last");
      if (last) {
        requireValue(last.page >= page && (lastPage === undefined || lastPage === last.page), "PAGINATION_CHANGED");
        lastPage = last.page;
      }
      if (next) {
        requireValue(next.page === page + 1 && value.length > 0 && (lastPage === undefined || next.page <= lastPage), "PAGINATION");
        if (total !== undefined) requireValue(found.length < total, "PAGINATION");
        continue;
      }
      requireValue(lastPage === undefined || lastPage === page, "PAGINATION");
      if (total !== undefined) requireValue(found.length === total, "PAGINATION");
      return found;
    }
    return fail("PAGINATION_LIMIT");
  };
  return { read: async (endpoint) => (await get(endpoint)).value, list };
}
async function bounded(work) {
  const controller = new AbortController(); let timer;
  const expiry = new Promise((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(new Error("FINAL_GUARD_TIMEOUT")); }, RESOLUTION_MILLISECONDS);
  });
  try { return await Promise.race([work(controller.signal), expiry]); }
  finally { clearTimeout(timer); controller.abort(); }
}
async function actualSource(api, context) {
  const [ref, dev, commit, run, jobs] = await Promise.all([
    api.read("git/ref/heads/" + FINAL_BRANCH), api.read("git/ref/heads/dev"),
    api.read("git/commits/" + context.source),
    api.read("actions/runs/" + context.runId + "/attempts/" + context.runAttempt),
    api.list("actions/runs/" + context.runId + "/attempts/" + context.runAttempt + "/jobs", "jobs")
  ]);
  requireValue(ref.ref === context.ref && ref.object?.type === "commit" && ref.object?.sha === context.source, "REF_CHANGED");
  requireValue(dev.ref === "refs/heads/dev" && dev.object?.type === "commit" && dev.object?.sha === context.base, "BASE_CHANGED");
  requireValue(commit.sha === context.source && commit.tree?.sha === context.tree, "SOURCE_CHANGED");
  requireValue(String(run.id) === context.runId && String(run.run_attempt) === context.runAttempt &&
    run.head_sha === context.source && run.head_branch === context.branch && run.path === context.workflow &&
    run.event === context.event && run.head_repository?.full_name === REPOSITORY && run.head_repository?.id === REPOSITORY_ID, "RUN_CHANGED");
  requireValue(new Set(jobs.map((item) => positiveId(object(item).id))).size === jobs.length, "API_SHAPE");
  const selected = jobs.filter((item) => item.name === "Qualify installed instrument");
  requireValue(selected.length === 1, "JOB_IDENTITY");
  const job = selected[0];
  requireValue(String(job.run_id) === context.runId && String(job.run_attempt) === context.runAttempt &&
    job.head_sha === context.source && job.status === "in_progress", "JOB_IDENTITY");
  return { id: job.id, name: job.name, key: context.jobKey };
}
export async function resolveApprovals(context, token, transport = (url, init) => fetch(url, init)) {
  validateContext(context);
  requireValue(typeof token === "string" && token.length > 0 && typeof transport === "function", "TOKEN");
  const started = Date.now(), requests = [];
  return bounded(async (signal) => {
    const api = client(token, transport, signal, requests);
    const job = await actualSource(api, context);
    const result = { status: "resolved", reason: "no-matching-pr", source: { ...context }, job,
      pr: null, approved: [], labels: [], requests, durationMs: 0 };
    const associated = (await api.list("commits/" + context.source + "/pulls")).map((item) => pull(item, false));
    requireValue(new Set(associated.map((item) => item.number)).size === associated.length, "API_SHAPE");
    const candidates = associated.filter((item) => eligible(item, context));
    requireValue(candidates.length <= 1, "AMBIGUOUS_PR");
    if (candidates.length === 0) { result.durationMs = Date.now() - started; requireValue(result.durationMs < RESOLUTION_MILLISECONDS && !signal.aborted, "TIMEOUT"); return result; }
    const selected = pull(await api.read("pulls/" + candidates[0].number), true);
    requireValue(exact(selected, candidates[0]) && eligible(selected, context), "PR_CHANGED");
    result.pr = selected; result.reason = "current-open-pr";
    const issue = "issues/" + selected.number;
    const names = labelNames(await api.list(issue + "/labels"));
    const initial = applications(await api.list(issue + "/events")), permissions = new Map();
    for (const name of names.filter((item) => item.startsWith("guardrail-approved"))) {
      const rule = labelRule(name);
      if (!rule) { result.labels.push({ label: name, rule: null, granted: false, reason: "invalid-label" }); continue; }
      const application = initial.get(name);
      if (!application?.actor) { result.labels.push({ label: name, rule, granted: false, reason: "missing-actor-or-event" }); continue; }
      const actor = application.actor;
      if (!permissions.has(actor.login)) {
        const response = object(await api.read("collaborators/" + encodeURIComponent(actor.login) + "/permission")), user = object(response.user);
        permissions.set(actor.login, { permission: text(response.permission), login: text(user.login), id: positiveId(user.id) });
      }
      const permission = permissions.get(actor.login);
      const sameActor = permission.id === actor.id && permission.login.toLowerCase() === actor.login.toLowerCase();
      const granted = sameActor && allowedPermissions.has(permission.permission);
      result.labels.push({ label: name, rule, event: application.id, eventTime: application.time,
        actor: actor.login, actorId: actor.id, permission: permission.permission, permissionActor: permission.login,
        permissionActorId: permission.id, granted, reason: !sameActor ? "actor-identity-changed" : granted ? "authorized-reviewer" : "unauthorized-actor" });
    }
    const reread = pull(await api.read("pulls/" + selected.number), true);
    requireValue(exact(reread, selected) && eligible(reread, context), "PR_CHANGED");
    const latest = applications(await api.list(issue + "/events"));
    const retained = labelNames(await api.list(issue + "/labels"));
    for (const observation of result.labels) {
      if (!observation.granted) continue;
      const application = latest.get(observation.label);
      if (application?.id !== observation.event || application?.time !== observation.eventTime ||
        application?.actor?.id !== observation.actorId || application?.actor?.login !== observation.actor) {
        observation.granted = false; observation.reason = "changed-application";
      }
      if (!retained.includes(observation.label)) { observation.granted = false; observation.reason = "removed-label"; }
    }
    // Re-read the source refs as well as the selected PR before any grant leaves this resolution.
    const [ref, dev] = await Promise.all([api.read("git/ref/heads/" + FINAL_BRANCH), api.read("git/ref/heads/dev")]);
    requireValue(ref.object?.sha === context.source && ref.ref === context.ref, "REF_CHANGED");
    requireValue(dev.object?.sha === context.base && dev.ref === "refs/heads/dev", "BASE_CHANGED");
    result.approved = [...new Set(result.labels.filter((item) => item.granted).map((item) => item.rule))].sort();
    result.durationMs = Date.now() - started;
    requireValue(result.durationMs < RESOLUTION_MILLISECONDS && !signal.aborted, "TIMEOUT");
    return result;
  });
}
export function assertResolvedDecision(decision, context, job) {
  validateContext(context);
  assert.equal(decision.status, "resolved");
  assert.deepEqual(decision.source, context);
  assert.deepEqual(decision.job, job);
  assert.ok(Number.isSafeInteger(decision.durationMs) && decision.durationMs >= 0 && decision.durationMs < RESOLUTION_MILLISECONDS);
  assert.ok(Array.isArray(decision.requests) && decision.requests.length > 0 && decision.requests.length <= 128);
  assert.ok(decision.requests.every((item) => item.status === 200 && Number.isSafeInteger(item.bytes) && item.bytes >= 0 && item.bytes <= MAX_RESPONSE_BYTES));
  assert.ok(Array.isArray(decision.labels) && Array.isArray(decision.approved));
  const grants = [];
  for (const item of decision.labels) {
    assert.equal(typeof item.granted, "boolean");
    if (!item.granted) continue;
    assert.equal(item.reason, "authorized-reviewer");
    assert.equal(labelRule(item.label), item.rule);
    assert.match(item.rule, RULE);
    assert.ok(Number.isSafeInteger(item.event) && item.event > 0 && Number.isFinite(item.eventTime));
    assert.match(item.actor, LOGIN);
    assert.ok(Number.isSafeInteger(item.actorId) && item.actorId > 0);
    assert.equal(item.permissionActorId, item.actorId);
    assert.equal(item.permissionActor.toLowerCase(), item.actor.toLowerCase());
    assert.ok(allowedPermissions.has(item.permission));
    grants.push(item.rule);
  }
  assert.deepEqual(decision.approved, [...new Set(grants)].sort());
  if (decision.pr === null) {
    assert.equal(decision.reason, "no-matching-pr"); assert.deepEqual(decision.approved, []); assert.deepEqual(decision.labels, []);
  } else {
    assert.equal(decision.reason, "current-open-pr"); assert.ok(eligible(decision.pr, context));
  }
  return true;
}

export function assertGuardReceipt(receipt, { identity, job, resolverSha256, runnerSha256 }) {
  const context = { repository: identity.repository, repositoryId: Number(identity.repositoryId),
    source: identity.source, tree: identity.tree, base: identity.base, branch: identity.branch,
    ref: "refs/heads/" + identity.branch, event: identity.event, workflow: identity.workflow,
    workflowSha: identity.workflowSha, runId: identity.runId, runAttempt: identity.runAttempt, jobKey: "instrument" };
  assert.equal(receipt.schemaVersion, 1); assert.equal(receipt.kind, "final-real-pr-guard-approval");
  assert.equal(receipt.status, "PASS"); assert.deepEqual(receipt.source, context);
  assert.deepEqual(receipt.runtime, { release: "node", node: "24.15.0", platform: "linux", arch: "x64" });
  assert.equal(receipt.resolver.exitCode, 0); assert.equal(receipt.resolver.error, null);
  assertResolvedDecision(receipt.resolver.decision, context, { id: job.id, name: job.name, key: "instrument" });
  assert.equal(receipt.engine.exitCode, 0); assert.equal(receipt.engine.signal, null); assert.equal(receipt.engine.error, null);
  assert.equal(receipt.engine.base, context.base); assert.equal(receipt.engine.completeBaseDirectory, true);
  assert.equal(receipt.engine.runner, "script/guards/run.ts");
  assert.deepEqual(receipt.engine.args, ["run", "script/guards/run.ts", "--cwd", ".", "--base", context.base, "--json"]);
  assert.ok(Array.isArray(receipt.engine.inputs) && receipt.engine.inputs.length > 5);
  assert.equal(new Set(receipt.engine.inputs.map((item) => item.path)).size, receipt.engine.inputs.length);
  for (const item of receipt.engine.inputs) {
    assert.match(item.path, /^script\/guards\/[^\0-\x1f\x7f]+$/);
    assert.ok(!item.path.split("/").some((part) => part === "." || part === ".." || part === ""));
    assert.match(item.blob, SHA); assert.ok(["100644", "100755"].includes(item.mode));
  }
  assert.ok(receipt.engine.inputs.some((item) => item.path === "script/guards/run.ts"));
  assert.ok(receipt.engine.inputs.some((item) => item.path === "script/guards/config.toml"));
  const report = receipt.engine.report;
  assert.equal(report.base, context.base); assert.equal(report.bootstrap, false);
  assert.ok(Number.isSafeInteger(report.rules) && report.rules > 0 && Number.isSafeInteger(report.files) && report.files >= 0);
  assert.deepEqual(report.approved, receipt.resolver.decision.approved); assert.deepEqual(report.errors, []);
  assert.ok(Array.isArray(report.findings) && report.findings.every((item) => item.severity === "warn"));
  assert.deepEqual(receipt.cleanup, { baseDirectoryRemoved: true, trackedCheckoutUnchanged: true, failures: [] });
  assert.equal(receipt.firstFailure, null); assert.equal(receipt.selfAuthorization, false); assert.equal(receipt.suppliedApprovalOverride, false);
  assert.ok(Number.isSafeInteger(receipt.durationMs) && receipt.durationMs >= 0 && receipt.durationMs < 10 * 60 * 1000);
  assert.deepEqual(receipt.helper, { resolverSha256, runnerSha256 });
  assert.ok(Array.isArray(receipt.commands) && receipt.commands.some((item) =>
    item.executable === "bun" && item.exitCode === 0 && item.signal === null && item.error === null &&
    item.args.length === 7 && item.args[0] === "run" && item.args[2] === "--cwd" &&
    item.args[4] === "--base" && item.args[5] === context.base && item.args[6] === "--json"));
  return true;
}
