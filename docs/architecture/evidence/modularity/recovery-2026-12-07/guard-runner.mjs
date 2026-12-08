import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { REPOSITORY, REPOSITORY_ID, FIXED_BASE, FINAL_BRANCH, FINAL_WORKFLOW,
  resolveApprovals, validateContext, assertResolvedDecision, normalizedError } from "./guard-approvals.mjs";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fail = (code) => { throw new Error("FINAL_GUARD_" + code); };
const need = (value, code) => { if (!value) fail(code); return value; };
const environment = { ...process.env };
for (const key of ["GH_TOKEN", "GITHUB_TOKEN", "QUAL_GITHUB_TOKEN", "GUARDRAIL_APPROVED"]) delete environment[key];
const started = Date.now(), deadline = started + 10 * 60 * 1000;
const commands = [];
function command(root, executable, args, { input, allowFailure = false, timeout = 30000, env = environment } = {}) {
  need(Date.now() < deadline, "WRAPPER_TIMEOUT");
  const now = Date.now();
  const result = spawnSync(executable, args, { cwd: root, env, input, timeout: Math.max(1, Math.min(timeout, deadline - now)),
    killSignal: "SIGKILL", maxBuffer: 16 * 1024 * 1024, encoding: null });
  commands.push({ executable, args, exitCode: result.status, signal: result.signal,
    error: result.error ? "PROCESS_ERROR" : null, durationMs: Date.now() - now,
    stdoutBytes: result.stdout?.length ?? 0, stderrBytes: result.stderr?.length ?? 0 });
  if (!allowFailure) need(Date.now() < deadline, "WRAPPER_TIMEOUT");
  if (!allowFailure) need(result.status === 0 && !result.error && !result.signal, "COMMAND");
  return result;
}
const git = (root, ...args) => command(root, "git", ["--no-optional-locks", "--no-replace-objects", ...args]).stdout.toString("utf8").trim();
const inside = (parent, file) => { const relative = path.relative(parent, file); return relative.length > 0 && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative); };
function snapshot(root) {
  return { head: git(root, "rev-parse", "HEAD"), tree: git(root, "rev-parse", "HEAD^{tree}"),
    refs: git(root, "for-each-ref", "--format=%(refname) %(objectname) %(symref)"),
    indexEntriesSha256: sha(command(root, "git", ["--no-optional-locks", "--no-replace-objects", "ls-files", "--stage", "-z"]).stdout),
    trackedStatus: git(root, "status", "--porcelain", "--untracked-files=no") };
}
function reportProjection(report) {
  need(report && typeof report === "object" && !Array.isArray(report), "REPORT");
  need(report.base === FIXED_BASE && report.bootstrap === false && Number.isSafeInteger(report.rules) && report.rules > 0 &&
    Number.isSafeInteger(report.files) && report.files >= 0 && Array.isArray(report.findings) &&
    Array.isArray(report.errors) && Array.isArray(report.approved), "REPORT");
  return { base: report.base, bootstrap: report.bootstrap, rules: report.rules, files: report.files,
    approved: report.approved, touchesGuards: report.touchesGuards,
    findings: report.findings.map((row) => {
      need(row && typeof row.rule === "string" && ["gate", "warn"].includes(row.severity) && typeof row.path === "string", "REPORT");
      return { rule: row.rule, severity: row.severity, path: row.path, line: row.line ?? null };
    }), errors: report.errors.map((row) => ({ kind: typeof row?.kind === "string" ? row.kind : "invalid" })) };
}
const result = { schemaVersion: 1, kind: "final-real-pr-guard-approval", status: "FAIL",
  source: null, runtime: { release: process.release.name, node: process.versions.node, platform: process.platform, arch: process.arch },
  resolver: { exitCode: null, error: null, decision: null },
  engine: { exitCode: null, signal: null, error: null, base: FIXED_BASE, completeBaseDirectory: false,
    runner: "script/guards/run.ts", args: [], inputs: [], report: null },
  cleanup: { baseDirectoryRemoved: false, trackedCheckoutUnchanged: false, failures: [] },
  commands, firstFailure: null, selfAuthorization: false, suppliedApprovalOverride: false };
let root, temporary, evidence, baseDirectory, initial;
function remember(error) { result.firstFailure ??= normalizedError(error); }
try {
  need(process.platform === "linux" && process.arch === "x64" && process.release.name === "node" && process.versions.node === "24.15.0", "RUNTIME");
  need(process.env.CI === "true" && process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_REPOSITORY === REPOSITORY &&
    process.env.GITHUB_REPOSITORY_ID === String(REPOSITORY_ID) && process.env.GITHUB_SERVER_URL === "https://github.com" &&
    process.env.GITHUB_API_URL === "https://api.github.com", "CONTEXT");
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) need(process.env[key] === undefined, "GIT_OVERRIDE");
  root = fs.realpathSync(need(process.env.GITHUB_WORKSPACE, "CONTEXT"));
  temporary = fs.realpathSync(need(process.env.RUNNER_TEMP, "CONTEXT"));
  const evidencePath = path.join(temporary, "atlas-native-instrument");
  const evidenceStat = fs.lstatSync(evidencePath);
  need(evidenceStat.isDirectory() && !evidenceStat.isSymbolicLink() && fs.realpathSync(evidencePath) === evidencePath && !inside(root, evidencePath) && evidencePath !== root, "EVIDENCE_PATH");
  evidence = evidencePath;
  need(!fs.existsSync(path.join(evidence, "guard-approval.json")), "EVIDENCE_EXISTS");
  initial = snapshot(root);
  need(initial.trackedStatus === "" && !initial.refs.split("\n").some((line) => line.startsWith("refs/replace/")), "CHECKOUT_CHANGED");
  const context = validateContext({ repository: REPOSITORY, repositoryId: REPOSITORY_ID,
    source: process.env.GITHUB_SHA, tree: initial.tree, base: FIXED_BASE,
    branch: FINAL_BRANCH, ref: process.env.GITHUB_REF, event: process.env.GITHUB_EVENT_NAME,
    workflow: FINAL_WORKFLOW, workflowSha: process.env.GITHUB_WORKFLOW_SHA,
    runId: process.env.GITHUB_RUN_ID, runAttempt: process.env.GITHUB_RUN_ATTEMPT, jobKey: process.env.GITHUB_JOB });
  result.source = context;
  need(initial.head === context.source && process.env.QUAL_ADMITTED_SOURCE === context.source &&
    process.env.QUAL_ADMITTED_TREE === context.tree, "ADMITTED_SOURCE");
  need(process.env.GITHUB_WORKFLOW_REF === REPOSITORY + "/" + FINAL_WORKFLOW + "@refs/heads/" + FINAL_BRANCH, "WORKFLOW");
  const event = JSON.parse(fs.readFileSync(need(process.env.GITHUB_EVENT_PATH, "CONTEXT"), "utf8"));
  need(event.repository?.full_name === REPOSITORY && event.repository?.id === REPOSITORY_ID, "EVENT");
  if (context.event === "push") need(event.after === context.source && event.ref === context.ref && event.deleted === false, "EVENT");
  else need(event.inputs?.expected_source === context.source && event.inputs?.expected_tree === context.tree, "EVENT");
  git(root, "merge-base", "--is-ancestor", FIXED_BASE, context.source);
  need(git(root, "rev-parse", FIXED_BASE + "^{commit}") === FIXED_BASE, "BASE");
  fs.writeFileSync(path.join(evidence, "guard-base.txt"), FIXED_BASE + "\n", { flag: "wx" });
  const rows = command(root, "git", ["--no-optional-locks", "--no-replace-objects", "ls-tree", "-r", "-z", FIXED_BASE, "--", "script/guards"]).stdout.toString("utf8").split("\0").filter(Boolean);
  const inputs = rows.map((row) => {
    const match = row.match(/^(100644|100755) blob ([a-f0-9]{40})\t(script\/guards\/[^\0-\x1f\x7f]+)$/);
    need(match && !match[3].split("/").some((part) => part === "." || part === ".." || part === ""), "BASE_TREE");
    return { path: match[3], mode: match[1], blob: match[2] };
  });
  need(inputs.length > 5 && inputs.some((item) => item.path === "script/guards/run.ts") &&
    inputs.some((item) => item.path === "script/guards/config.toml"), "BASE_TREE");
  result.engine.inputs = inputs;
  baseDirectory = fs.mkdtempSync(path.join(temporary, "modular-final-guards-base-"));
  fs.chmodSync(baseDirectory, 0o700);
  const archive = command(root, "git", ["--no-optional-locks", "--no-replace-objects", "archive", "--format=tar", FIXED_BASE, "script/guards"]).stdout;
  command(root, "tar", ["-x", "-C", baseDirectory], { input: archive });
  for (const item of inputs) {
    const absolute = path.join(baseDirectory, item.path), info = fs.lstatSync(absolute);
    need(info.isFile() && !info.isSymbolicLink() && Boolean(info.mode & 0o111) === (item.mode === "100755"), "BASE_BYTES");
    const bytes = fs.readFileSync(absolute);
    const blob = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
    need(blob === item.blob, "BASE_BYTES");
  }
  const runner = path.join(baseDirectory, "script/guards/run.ts");
  need(fs.readFileSync(runner, "utf8").includes("--cwd"), "BASE_CWD");
  result.engine.completeBaseDirectory = true;
  try {
    const decision = await resolveApprovals(context, need(process.env.GH_TOKEN, "TOKEN"));
    assertResolvedDecision(decision, context, decision.job);
    result.resolver = { exitCode: 0, error: null, decision };
  } catch (error) {
    result.resolver = { exitCode: 1, error: normalizedError(error), decision: null }; remember(error);
  }
  // Resolution failure must still run the complete immutable base engine with no grants.
  const approved = result.resolver.exitCode === 0 ? result.resolver.decision.approved : [];
  const args = ["run", runner, "--cwd", root, "--base", FIXED_BASE, "--json"];
  result.engine.args = ["run", "script/guards/run.ts", "--cwd", ".", "--base", FIXED_BASE, "--json"];
  const outcome = command(root, "bun", args, { allowFailure: true, timeout: 300000,
    env: { ...environment, GUARDRAIL_APPROVED: approved.join(",") } });
  result.engine.exitCode = outcome.status; result.engine.signal = outcome.signal;
  result.engine.error = outcome.error ? "PROCESS_ERROR" : null;
  fs.writeFileSync(path.join(evidence, "guards.log"), Buffer.concat([
    Buffer.from("STDOUT\n"), outcome.stdout ?? Buffer.alloc(0), Buffer.from("\nSTDERR\n"), outcome.stderr ?? Buffer.alloc(0)
  ]), { flag: "wx" });
  need(Date.now() < deadline, "WRAPPER_TIMEOUT");
  need(outcome.status !== null && !outcome.error && !outcome.signal, "ENGINE_PROCESS");
  const report = reportProjection(JSON.parse(outcome.stdout.toString("utf8")));
  result.engine.report = report;
  assert.deepEqual(report.approved, approved);
  const expectedExit = report.errors.length || report.findings.some((item) => item.severity === "gate") ? 1 : 0;
  need(outcome.status === expectedExit, "ENGINE_EXIT");
  if (outcome.status !== 0) fail("ENGINE_REJECTED");
} catch (error) {
  remember(error);
} finally {
  if (baseDirectory) {
    try {
      need(inside(temporary, baseDirectory) && fs.realpathSync(baseDirectory) === baseDirectory, "CLEANUP_PATH");
      fs.rmSync(baseDirectory, { recursive: true, force: false });
      result.cleanup.baseDirectoryRemoved = !fs.existsSync(baseDirectory);
    } catch (error) { result.cleanup.failures.push(normalizedError(error)); remember(error); }
  }
  if (root && initial) {
    try { assert.deepEqual(snapshot(root), initial); result.cleanup.trackedCheckoutUnchanged = true; }
    catch (error) { result.cleanup.failures.push(normalizedError(error)); remember(error); }
  }
  if (Date.now() >= deadline) remember(new Error("FINAL_GUARD_WRAPPER_TIMEOUT"));
  result.durationMs = Date.now() - started;
  result.helper = { resolverSha256: sha(fs.readFileSync(new URL("./guard-approvals.mjs", import.meta.url))),
    runnerSha256: sha(fs.readFileSync(fileURLToPath(import.meta.url))) };
  if (!result.firstFailure && result.resolver.exitCode === 0 && result.engine.exitCode === 0 &&
    result.cleanup.baseDirectoryRemoved && result.cleanup.trackedCheckoutUnchanged && !result.cleanup.failures.length) result.status = "PASS";
  if (evidence) fs.writeFileSync(path.join(evidence, "guard-approval.json"), JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
}
console.log(JSON.stringify({ kind: result.kind, status: result.status, source: result.source?.source ?? null,
  resolverExit: result.resolver.exitCode, engineExit: result.engine.exitCode, firstFailure: result.firstFailure }));
if (result.status !== "PASS") process.exitCode = 1;
