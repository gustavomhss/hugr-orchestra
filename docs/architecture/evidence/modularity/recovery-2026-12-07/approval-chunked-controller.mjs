const CONFIG = {
  "repository": "gustavomhss/hugr-orchestra",
  "repositoryId": 1405035578,
  "product": "eca1bba46b40bc604d8fe72b945ed6786e9ef19c",
  "productTree": "1dc5c900434ac323953ee962bd647aa8ba6ce779",
  "base": "df35be4d8466db9eca2dec566b91456891145d2f",
  "freeze": "28dd5c6330b53f7310c72318cfd1bd0b635505ef",
  "freezeTree": "b03dc9cab4a1ee919f92545fc2fb325b0a3758d3",
  "branch": "modular-approval-check",
  "workflow": ".github/workflows/modular-final-approval-check.yml",
  "productWorkflow": ".github/workflows/modular-final-installed-linux.yml",
  "productWorkflowBlob": "c6ff356664607e0db3f1eee35ebe74d55b555bf7",
  "productWorkflowSha256": "5ebab3353cf210eaec6843027ce1312661ef7ae1953526d6acf75128db01e46e",
  "centralBlob": "246132c7d5db8d307e54598241c50885c322a5f0",
  "companionBlob": "fe79605837a1f8f085c605aeff6ec30c969b8644",
  "lockBlob": "b334a7d94326f1b4308fd42d1ddf7f80b1a75aa9",
  "helpers": {
    "resolver": {
      "bytes": 22318,
      "sha256": "d0eefb0743a4f70a13d746222de878f2d14b04f05e6ae46f310d3850ded98212",
      "blob": "cd527a9381420ac0361db6b5bc3b55788565aa9a"
    },
    "runner": {
      "bytes": 12124,
      "sha256": "3ed426761180a7eaaafd98fecbe5b944517b58a84e4eac49c1855a73924b060f",
      "blob": "5588f0d2b058e4af59959c370e8c0969e1bde381"
    },
    "controls": {
      "bytes": 16993,
      "sha256": "011dd14c257f951c79f9b0032614c8a62cae745811884ba0d94a884f6de991ad",
      "blob": "ea7ff02ec3e1bc015cd98a86be50f41c8f71022e"
    }
  },
  "protectedPaths": [
    "script/check-module-admission.ts",
    "script/check-module-boundaries.ts",
    "script/check-module-dependencies.ts",
    "script/godfile.ts",
    "script/guards/rules/local-tests-escape.toml",
    "script/guards/rules/protected-paths.toml",
    "script/spawn-allowlist.json"
  ],
  "budgets": {
    "wholeMilliseconds": 600000,
    "metadataMilliseconds": 30000,
    "commandMilliseconds": 30000,
    "cloneMilliseconds": 60000,
    "controlsMilliseconds": 90000,
    "engineMilliseconds": 300000,
    "cleanupCommandMilliseconds": 10000
  },
  "expectedControlCases": 44
};
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const hash = (value) => createHash("sha256").update(value).digest("hex");
const blob = (bytes) => createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
const fail = (code) => { throw new Error("APPROVAL_CHECK_" + code); };
const need = (value, code) => { if (!value) fail(code); return value; };
const safeError = (error) => /^APPROVAL_CHECK_[A-Z0-9_]+$/.test(error?.message ?? "") ? error.message : "APPROVAL_CHECK_FAILED";
const cleanEnv = { ...process.env };
for (const key of ["GH_TOKEN", "GITHUB_TOKEN", "QUAL_GITHUB_TOKEN", "GUARDRAIL_APPROVED"]) delete cleanEnv[key];
const started = Date.now(), deadline = started + CONFIG.budgets.wholeMilliseconds, commands = [];
let root, temporary, sourceDirectory, work, product, controls, baseDirectory, evidence, before, productBefore;
const receipt = { format: 1, kind: "scoped-final-guard-approval-controls", status: "FAIL",
  source: null, runtime: { name: process.release.name, node: process.versions.node, platform: process.platform, arch: process.arch },
  helpers: CONFIG.helpers, isolatedControls: { status: "NOT_RUN", realGateApprovalProvided: false },
  actualBaseEngine: { status: "NOT_RUN", realGateApproved: false, approved: [], fullGuardPass: false },
  cleanup: { temporaryWorkRemoved: false, helperSourcesRemoved: false, qualificationCheckoutUnchanged: false, productCheckoutUnchanged: false, errors: [] },
  firstFailure: null, commands, actualProtectedApproval: "REQUIRED_SEPARATELY_FROM_REAL_REVIEWER",
  finalQualificationClaim: false, rawControlLogsExportedInPublicFrames: false };
const remember = (error, stage) => { receipt.firstFailure ??= { stage, code: safeError(error) }; };
function command(cwd, executable, args, options = {}) {
  const { input, timeout = CONFIG.budgets.commandMilliseconds, allowFailure = false, cleanup = false } = options;
  if (!cleanup) need(Date.now() < deadline, "DEADLINE");
  const now = Date.now();
  const budget = cleanup ? CONFIG.budgets.cleanupCommandMilliseconds : Math.max(1, Math.min(timeout, deadline - now));
  const result = spawnSync(executable, args, { cwd, env: cleanEnv, input, timeout: budget,
    killSignal: "SIGKILL", encoding: null, maxBuffer: 32 * 1024 * 1024 });
  commands.push({ executable, args, exitCode: result.status, signal: result.signal, error: result.error ? "PROCESS_ERROR" : null,
    durationMs: Date.now() - now, stdoutBytes: result.stdout?.length ?? 0, stderrBytes: result.stderr?.length ?? 0, cleanup });
  if (!allowFailure) {
    need(result.status === 0 && !result.error && !result.signal, "COMMAND");
    if (!cleanup) need(Date.now() < deadline, "DEADLINE");
  }
  return result;
}
const git = (cwd, ...args) => command(cwd, "git", ["--no-optional-locks", "--no-replace-objects", ...args]).stdout.toString("utf8").trim();
const below = (parent, file) => { const relative = path.relative(parent, file); return relative !== "" && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative); };
function snapshot(cwd, cleanup = false) {
  const run = (...args) => command(cwd, "git", ["--no-optional-locks", "--no-replace-objects", ...args], { cleanup }).stdout;
  return { head: run("rev-parse", "HEAD").toString("utf8").trim(), tree: run("rev-parse", "HEAD^{tree}").toString("utf8").trim(),
    refsSha256: hash(run("for-each-ref", "--format=%(refname) %(objectname) %(symref)")),
    indexEntriesSha256: hash(run("ls-files", "--stage", "-z")), statusSha256: hash(run("status", "--porcelain", "-z", "--untracked-files=all")) };
}
function write(name, content) {
  need(evidence && /^[a-z0-9.-]+$/.test(name), "EVIDENCE_PATH");
  fs.writeFileSync(path.join(evidence, name), content, { flag: "wx", mode: 0o600 });
}
function json(name, value) { write(name, JSON.stringify(value, null, 2) + "\n"); }
function checkedBody(content, expected) {
  const bytes = Buffer.from(content);
  need(bytes.length === expected.bytes && hash(bytes) === expected.sha256 && blob(bytes) === expected.blob, "HELPER_BYTES");
  return bytes;
}
function extract(steps, name, tag, chunks) {
  need(Array.isArray(steps) && Number.isSafeInteger(chunks) && chunks >= 1 && chunks <= 2, "HELPER_EXTRACTION");
  const prefix = "Materialize reviewed " + name + " ";
  const selected = steps.map((step, index) => ({ step, index }))
    .filter(({ step }) => typeof step?.name === "string" && step.name.startsWith(prefix));
  need(selected.length === chunks, "HELPER_EXTRACTION");
  let result = "";
  for (let part = 1; part <= chunks; part++) {
    const item = selected[part - 1];
    need(item.step.name === prefix + part + "/" + chunks && typeof item.step.run === "string" &&
      (part === 1 || item.index === selected[part - 2].index + 1), "HELPER_EXTRACTION");
    const marker = "cat " + (part === 1 ? ">" : ">>") + ' "$RUNNER_TEMP/modular-final-helpers/' + name + '" <<' + "'" + tag + "_" + part + "'\n";
    const pieces = item.step.run.split(marker); need(pieces.length === 2, "HELPER_EXTRACTION");
    const end = "\n" + tag + "_" + part + "\n", endings = pieces[1].split(end);
    need(endings.length === 2, "HELPER_EXTRACTION");
    result += endings[0] + "\n";
  }
  return result;
}
async function actualMetadata(q, tree) {
  const token = need(process.env.GH_TOKEN, "TOKEN"), controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONFIG.budgets.metadataMilliseconds), began = Date.now(), requests = [];
  const api = "https://api.github.com/repos/" + CONFIG.repository + "/";
  async function get(endpoint) {
    need(!controller.signal.aborted, "METADATA_DEADLINE");
    const url = api + endpoint;
    let response; try { response = await fetch(url, { method: "GET", redirect: "error", signal: controller.signal,
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Accept-Encoding": "identity", Authorization: "Bearer " + token } }); }
    catch { return fail("METADATA_HTTP"); }
    need(response.status === 200 && response.redirected === false && response.url === url, "METADATA_HTTP");
    const reader = need(response.body, "METADATA_BODY").getReader(), chunks = []; let size = 0;
    try { for (;;) { need(!controller.signal.aborted, "METADATA_DEADLINE"); const next = await reader.read(); if (next.done) break;
      size += next.value.length; need(size <= 4 * 1024 * 1024, "METADATA_BODY"); chunks.push(next.value); } }
    finally { try { await reader.cancel(); } catch {} reader.releaseLock(); }
    requests.push({ endpoint, bytes: size, status: response.status });
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  }
  try {
    const runId = process.env.GITHUB_RUN_ID, attempt = process.env.GITHUB_RUN_ATTEMPT;
    const [branch, dev, run, page] = await Promise.all([
      get("git/ref/heads/" + CONFIG.branch), get("git/ref/heads/dev"),
      get("actions/runs/" + runId + "/attempts/" + attempt),
      get("actions/runs/" + runId + "/attempts/" + attempt + "/jobs?per_page=100")
    ]);
    need(branch.ref === "refs/heads/" + CONFIG.branch && branch.object?.sha === q && branch.object.type === "commit", "LIVE_BRANCH");
    need(dev.ref === "refs/heads/dev" && dev.object?.sha === CONFIG.base && dev.object.type === "commit", "LIVE_BASE");
    need(run.id === Number(runId) && run.run_attempt === Number(attempt) && run.event === "push" &&
      run.head_sha === q && run.head_branch === CONFIG.branch && run.path === CONFIG.workflow &&
      run.repository?.id === CONFIG.repositoryId && run.repository.full_name === CONFIG.repository &&
      run.head_commit?.tree_id === tree && run.status === "in_progress", "ACTUAL_RUN");
    need(Array.isArray(page.jobs) && page.total_count === page.jobs.length && page.jobs.length <= 100, "ACTUAL_JOBS");
    const jobs = page.jobs.filter(item => item.name === "Qualify approval controls");
    need(jobs.length === 1 && jobs[0].run_id === run.id && jobs[0].run_attempt === run.run_attempt &&
      jobs[0].head_sha === q && jobs[0].status === "in_progress" && jobs[0].conclusion === null &&
      Number.isSafeInteger(jobs[0].id) && jobs[0].id > 0, "ACTUAL_JOB");
    need(Date.now() - began < CONFIG.budgets.metadataMilliseconds && !controller.signal.aborted, "METADATA_DEADLINE");
    return { runId: run.id, attempt: run.run_attempt, jobId: jobs[0].id, branch: branch.ref, liveBase: dev.object.sha, requests };
  } finally { clearTimeout(timer); controller.abort(); }
}
function projection(report) {
  need(report && report.base === CONFIG.base && report.bootstrap === false && Number.isSafeInteger(report.rules) &&
    report.rules > 0 && Number.isSafeInteger(report.files) && report.files >= 0 && Array.isArray(report.findings) &&
    Array.isArray(report.errors) && Array.isArray(report.approved), "ENGINE_REPORT");
  return { base: report.base, bootstrap: report.bootstrap, rules: report.rules, files: report.files,
    approved: report.approved, touchesGuards: report.touchesGuards,
    findings: report.findings.map(item => { need(typeof item.rule === "string" && typeof item.path === "string" &&
      ["gate", "warn"].includes(item.severity), "ENGINE_REPORT"); return { rule: item.rule, severity: item.severity, path: item.path, line: item.line ?? null }; }),
    errors: report.errors.map(item => ({ kind: typeof item?.kind === "string" ? item.kind : "invalid" })) };
}
function publicFrames() {
  const names = ["guard-approval-check.json", "guard-resolver-controls.json", "guard-negative.json"].filter(name => fs.existsSync(path.join(evidence, name)));
  const files = names.map((name, ordinal) => { const bytes = fs.readFileSync(path.join(evidence, name));
    return { ordinal, path: name, bytes: bytes.length, sha256: hash(bytes), blob: blob(bytes), chunks: Math.ceil(bytes.toString("base64").length / 4096) }; });
  const envelope = { format: 1, kind: receipt.kind, status: receipt.status, source: receipt.source, files,
    actualProductGuardPassed: false, realApprovalProvided: false };
  console.log("FRANGONILDO_APPROVAL_BEGIN " + JSON.stringify(envelope));
  for (const item of files) {
    const encoded = fs.readFileSync(path.join(evidence, item.path)).toString("base64");
    for (let index = 0; index < item.chunks; index++) console.log("FRANGONILDO_APPROVAL_CHUNK " + JSON.stringify({
      file: item.ordinal, index, total: item.chunks, data: encoded.slice(index * 4096, (index + 1) * 4096) }));
    console.log("FRANGONILDO_APPROVAL_FILE_END " + JSON.stringify({ file: item.ordinal, bytes: item.bytes, sha256: item.sha256, blob: item.blob }));
  }
  console.log("FRANGONILDO_APPROVAL_END " + JSON.stringify({ files: files.length, manifestSha256: hash(Buffer.from(JSON.stringify(envelope) + "\n")), status: receipt.status }));
}
try {
  need(process.platform === "linux" && process.arch === "x64" && process.release.name === "node" && process.versions.node === "24.15.0", "RUNTIME");
  need(process.env.CI === "true" && process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_REPOSITORY === CONFIG.repository &&
    process.env.GITHUB_REPOSITORY_ID === String(CONFIG.repositoryId) && process.env.GITHUB_SERVER_URL === "https://github.com" &&
    process.env.GITHUB_API_URL === "https://api.github.com" && process.env.GITHUB_EVENT_NAME === "push" &&
    process.env.GITHUB_JOB === "qualification" && process.env.GITHUB_REF === "refs/heads/" + CONFIG.branch, "CONTEXT");
  need(/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA ?? "") &&
    process.env.GITHUB_WORKFLOW_SHA === process.env.GITHUB_SHA &&
    process.env.GITHUB_WORKFLOW_REF === CONFIG.repository + "/" + CONFIG.workflow + "@refs/heads/" + CONFIG.branch &&
    /^[1-9][0-9]*$/.test(process.env.GITHUB_RUN_ID ?? "") && /^[1-9][0-9]*$/.test(process.env.GITHUB_RUN_ATTEMPT ?? ""), "WORKFLOW");
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) need(process.env[key] === undefined, "GIT_OVERRIDE");
  root = fs.realpathSync(need(process.env.GITHUB_WORKSPACE, "CONTEXT"));
  temporary = fs.realpathSync(need(process.env.RUNNER_TEMP, "CONTEXT"));
  need(!below(root, temporary) && root !== temporary, "TEMPORARY_PATH");
  sourceDirectory = path.join(temporary, "modular-approval-source");
  need(fs.realpathSync(sourceDirectory) === sourceDirectory && !fs.lstatSync(sourceDirectory).isSymbolicLink() &&
    fileURLToPath(import.meta.url) === path.join(sourceDirectory, "controller.mjs"), "SOURCE_DIRECTORY");
  const evidencePath = path.join(temporary, "modular-approval-evidence");
  need(!fs.existsSync(evidencePath), "EVIDENCE_EXISTS"); fs.mkdirSync(evidencePath, { mode: 0o700 }); evidence = evidencePath;
  before = snapshot(root); const q = process.env.GITHUB_SHA;
  need(before.head === q && git(root, "status", "--porcelain", "--untracked-files=all") === "" &&
    !git(root, "for-each-ref", "--format=%(refname)").split("\n").some(ref => ref.startsWith("refs/replace/")), "CHECKOUT");
  assert.deepEqual(git(root, "rev-list", "--parents", "-n", "1", q).split(" "), [q, CONFIG.product]);
  need(git(root, "rev-parse", CONFIG.product + "^{tree}") === CONFIG.productTree &&
    git(root, "rev-parse", CONFIG.freeze + "^{tree}") === CONFIG.freezeTree, "PRODUCT_TREE");
  git(root, "merge-base", "--is-ancestor", CONFIG.freeze, CONFIG.product);
  git(root, "merge-base", "--is-ancestor", CONFIG.base, CONFIG.product);
  need(git(root, "diff", "--no-renames", "--name-status", CONFIG.product, q) === "A\t" + CONFIG.workflow, "QUALIFICATION_DELTA");
  need(git(root, "rev-parse", CONFIG.product + ":" + CONFIG.productWorkflow) === CONFIG.productWorkflowBlob &&
    git(root, "rev-parse", CONFIG.product + ":docs/architecture/modularity-contracts.md") === CONFIG.centralBlob &&
    git(root, "rev-parse", CONFIG.product + ":docs/architecture/evidence/modularity/recovery-2026-12-07/proposal-final-guard-approvals.json") === CONFIG.companionBlob &&
    git(root, "rev-parse", CONFIG.product + ":bun.lock") === CONFIG.lockBlob, "FROZEN_SOURCE");
  const event = JSON.parse(fs.readFileSync(need(process.env.GITHUB_EVENT_PATH, "CONTEXT"), "utf8"));
  need(event.after === q && event.ref === process.env.GITHUB_REF && event.deleted === false &&
    event.repository?.full_name === CONFIG.repository && event.repository?.id === CONFIG.repositoryId, "EVENT");
  const metadata = await actualMetadata(q, before.tree);
  receipt.source = { repository: CONFIG.repository, repositoryId: CONFIG.repositoryId, qualification: q, qualificationTree: before.tree,
    product: CONFIG.product, productTree: CONFIG.productTree, base: CONFIG.base, freeze: CONFIG.freeze,
    workflow: CONFIG.workflow, productWorkflowBlob: CONFIG.productWorkflowBlob, ...metadata };
  work = fs.mkdtempSync(path.join(temporary, "modular-approval-check-")); fs.chmodSync(work, 0o700);
  fs.writeFileSync(path.join(sourceDirectory, "work-owner.json"), JSON.stringify({ path: work, runId: process.env.GITHUB_RUN_ID,
    attempt: process.env.GITHUB_RUN_ATTEMPT, qualification: q }) + "\n", { flag: "wx", mode: 0o600 });
  product = path.join(work, "product"); controls = path.join(work, "controls"); baseDirectory = path.join(work, "base");
  fs.mkdirSync(controls, { mode: 0o700 }); fs.mkdirSync(baseDirectory, { mode: 0o700 });
  command(root, "git", ["--no-optional-locks", "--no-replace-objects", "clone", "--no-hardlinks", "--no-checkout", "--quiet", root, product], { timeout: CONFIG.budgets.cloneMilliseconds });
  git(product, "checkout", "--detach", CONFIG.product); productBefore = snapshot(product);
  need(productBefore.head === CONFIG.product && productBefore.tree === CONFIG.productTree &&
    git(product, "status", "--porcelain", "--untracked-files=all") === "", "PRODUCT_CHECKOUT");
  const workflowBytes = command(root, "git", ["--no-optional-locks", "--no-replace-objects", "show", CONFIG.product + ":" + CONFIG.productWorkflow]).stdout;
  need(blob(workflowBytes) === CONFIG.productWorkflowBlob && hash(workflowBytes) === CONFIG.productWorkflowSha256, "PRODUCT_WORKFLOW_BYTES");
  const workflow = JSON.parse(workflowBytes.toString("utf8"));
  const materializations = workflow.jobs.instrument.steps;
  const resolver = extract(materializations, "guard-approvals.mjs", "MODULAR_FINAL_GUARD_RESOLVER", 2);
  const runner = extract(materializations, "guard-runner.mjs", "MODULAR_FINAL_GUARD_RUNNER", 1);
  fs.writeFileSync(path.join(controls, "guard-approvals.mjs"), checkedBody(resolver, CONFIG.helpers.resolver), { flag: "wx", mode: 0o600 });
  fs.writeFileSync(path.join(controls, "guard-runner.mjs"), checkedBody(runner, CONFIG.helpers.runner), { flag: "wx", mode: 0o600 });
  const controlSource = fs.readFileSync(path.join(temporary, "modular-approval-source", "guard-resolver-controls.mjs"));
  checkedBody(controlSource, CONFIG.helpers.controls); fs.writeFileSync(path.join(controls, "guard-resolver-controls.mjs"), controlSource, { flag: "wx", mode: 0o600 });
  try {
    const outcome = command(controls, process.execPath, ["--test", "--test-reporter=tap", "--test-concurrency=1", path.join(controls, "guard-resolver-controls.mjs")],
      { timeout: CONFIG.budgets.controlsMilliseconds, allowFailure: true });
    write("isolated-controls.log", Buffer.concat([Buffer.from("STDOUT\n"), outcome.stdout ?? Buffer.alloc(0), Buffer.from("\nSTDERR\n"), outcome.stderr ?? Buffer.alloc(0)]));
    receipt.isolatedControls = { status: "FAIL", exitCode: outcome.status, signal: outcome.signal, error: outcome.error ? "PROCESS_ERROR" : null,
      productionResolverDeadlineMilliseconds: 30000, realGateApprovalProvided: false };
    need(outcome.status === 0 && !outcome.signal && !outcome.error && Date.now() < deadline, "ISOLATED_CONTROLS");
    const controlBytes = fs.readFileSync(path.join(controls, "guard-resolver-controls.json"));
    const report = JSON.parse(controlBytes.toString("utf8"));
    need(report.kind === "ISOLATED_INJECTED_GET_ONLY_NO_REAL_PRODUCT_APPROVAL" && report.realGateApprovalProvided === false &&
      report.completeCases === CONFIG.expectedControlCases && Array.isArray(report.cases) && report.cases.length === CONFIG.expectedControlCases &&
      new Set(report.cases.map(item => item.name)).size === CONFIG.expectedControlCases &&
      report.cases.every(item => item.status === "PASS" && item.kind === report.kind), "ISOLATED_RECEIPT");
    write("guard-resolver-controls.json", controlBytes);
    receipt.isolatedControls.status = "PASS"; receipt.isolatedControls.cases = report.cases;
  } catch (error) { remember(error, "isolated-controls"); }
  // The real guard is independent of fixture results and receives no approval values.
  try {
    const rows = command(product, "git", ["--no-optional-locks", "--no-replace-objects", "ls-tree", "-r", "-z", CONFIG.base, "--", "script/guards"]).stdout.toString("utf8").split("\0").filter(Boolean);
    const inputs = rows.map(row => { const match = row.match(/^(100644|100755) blob ([a-f0-9]{40})\t(script\/guards\/[^\0-\x1f\x7f]+)$/);
      need(match && !match[3].split("/").some(part => part === "" || part === "." || part === ".."), "BASE_TREE");
      return { path: match[3], mode: match[1], blob: match[2] }; });
    need(inputs.length > 5 && inputs.some(item => item.path === "script/guards/run.ts") && inputs.some(item => item.path === "script/guards/config.toml"), "BASE_TREE");
    const archive = command(product, "git", ["--no-optional-locks", "--no-replace-objects", "archive", "--format=tar", CONFIG.base, "script/guards"]).stdout;
    command(product, "tar", ["-x", "-C", baseDirectory], { input: archive });
    for (const item of inputs) {
      const file = path.join(baseDirectory, item.path), stat = fs.lstatSync(file);
      need(stat.isFile() && !stat.isSymbolicLink() && Boolean(stat.mode & 0o111) === (item.mode === "100755") &&
        blob(fs.readFileSync(file)) === item.blob, "BASE_BYTES");
    }
    const baseRunner = path.join(baseDirectory, "script/guards/run.ts"); need(fs.readFileSync(baseRunner, "utf8").includes("--cwd"), "BASE_CWD");
    const outcome = command(product, "bun", ["run", baseRunner, "--cwd", product, "--base", CONFIG.base, "--json"],
      { timeout: CONFIG.budgets.engineMilliseconds, allowFailure: true });
    write("guards-original.log", Buffer.concat([Buffer.from("STDOUT\n"), outcome.stdout ?? Buffer.alloc(0), Buffer.from("\nSTDERR\n"), outcome.stderr ?? Buffer.alloc(0)]));
    receipt.actualBaseEngine = { status: "FAIL", exitCode: outcome.status, signal: outcome.signal, error: outcome.error ? "PROCESS_ERROR" : null,
      product: CONFIG.product, productTree: CONFIG.productTree, base: CONFIG.base, completeImmutableBaseDirectory: true,
      inputs, approved: [], actualProductGuardPassed: false, fullGuardPass: false, realGateApproved: false, suppliedFixtureApprovals: false };
    need(outcome.status !== null && !outcome.signal && !outcome.error && Date.now() < deadline, "ENGINE_PROCESS");
    const report = projection(JSON.parse(outcome.stdout.toString("utf8"))); receipt.actualBaseEngine.report = report;
    assert.deepEqual(report.approved, []);
    const protectedPaths = [...new Set(report.findings.filter(item => item.rule === "protected-paths" && item.severity === "gate").map(item => item.path))].sort();
    assert.deepEqual(protectedPaths, CONFIG.protectedPaths);
    need(report.errors.length === 0 && report.findings.some(item => item.severity === "gate") && outcome.status === 1, "EXPECTED_PROTECTED_FAILURE");
    receipt.actualBaseEngine.status = "EXPECTED_FAILURE_OBSERVED_GUARD_REMAINS_FAILED";
    receipt.actualBaseEngine.protectedPaths = protectedPaths; receipt.actualBaseEngine.negativeControlPassed = true;
    json("guard-negative.json", receipt.actualBaseEngine);
  } catch (error) { remember(error, "actual-base-engine"); }
} catch (error) { remember(error, "admission-or-materialization"); }
finally {
  if (product && productBefore) {
    try { assert.deepEqual(snapshot(product, true), productBefore); receipt.cleanup.productCheckoutUnchanged = true; }
    catch (error) { receipt.cleanup.errors.push(safeError(error)); remember(error, "product-preservation"); }
  }
  if (work) {
    try { need(below(temporary, work) && fs.realpathSync(work) === work, "CLEANUP_PATH");
      fs.rmSync(work, { recursive: true, force: false }); receipt.cleanup.temporaryWorkRemoved = !fs.existsSync(work); }
    catch (error) { receipt.cleanup.errors.push(safeError(error)); remember(error, "work-cleanup"); }
  }
  if (sourceDirectory && (!work || receipt.cleanup.temporaryWorkRemoved)) {
    try { need(below(temporary, sourceDirectory) && fs.realpathSync(sourceDirectory) === sourceDirectory, "SOURCE_CLEANUP_PATH");
      fs.rmSync(sourceDirectory, { recursive: true, force: false }); receipt.cleanup.helperSourcesRemoved = !fs.existsSync(sourceDirectory); }
    catch (error) { receipt.cleanup.errors.push(safeError(error)); remember(error, "helper-cleanup"); }
  }
  if (root && before) {
    try { assert.deepEqual(snapshot(root, true), before); receipt.cleanup.qualificationCheckoutUnchanged = true; }
    catch (error) { receipt.cleanup.errors.push(safeError(error)); remember(error, "qualification-preservation"); }
  }
  if (Date.now() >= deadline) remember(new Error("APPROVAL_CHECK_DEADLINE"), "whole-deadline");
  receipt.durationMs = Date.now() - started;
  if (!receipt.firstFailure && receipt.isolatedControls.status === "PASS" &&
    receipt.actualBaseEngine.negativeControlPassed === true && receipt.cleanup.temporaryWorkRemoved && receipt.cleanup.helperSourcesRemoved &&
    receipt.cleanup.productCheckoutUnchanged && receipt.cleanup.qualificationCheckoutUnchanged && !receipt.cleanup.errors.length)
    receipt.status = "PASS_SCOPED_CONTROLS_ACTUAL_GUARD_REMAINS_FAILED";
  if (evidence) { json("guard-approval-check.json", receipt); publicFrames(); }
}
if (receipt.status !== "PASS_SCOPED_CONTROLS_ACTUAL_GUARD_REMAINS_FAILED") process.exitCode = 1;
