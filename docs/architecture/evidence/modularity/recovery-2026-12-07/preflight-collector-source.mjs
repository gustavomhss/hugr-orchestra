import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOP = path.dirname(HERE);
const PRIVATE = path.join(TOP, "private");
const EVIDENCE = path.join(TOP, "evidence");
const STATE = path.join(TOP, "state.json");
const decoder = new TextDecoder("utf-8", { fatal: true });
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const blob = (bytes) => createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
function need(value, code) {
  if (!value) { const error = new Error(code); error.inspectionCode = code; throw error; }
}
function normalized(error) {
  return /^[A-Z][A-Z0-9_]{1,100}$/.test(error?.inspectionCode ?? "") ? error.inspectionCode : "INSPECTION_INTERNAL_FAILURE";
}
function strictJson(bytes) {
  const text = typeof bytes === "string" ? bytes : decoder.decode(bytes);
  let cursor = 0;
  const whitespace = () => { while (/[\x20\t\r\n]/.test(text[cursor] ?? "\0")) cursor++; };
  function quoted() {
    need(text[cursor] === '"', "JSON_STRING");
    const start = cursor++;
    while (cursor < text.length) {
      const ch = text[cursor++];
      if (ch === '"') return JSON.parse(text.slice(start, cursor));
      need(ch.charCodeAt(0) >= 32, "JSON_STRING_CONTROL");
      if (ch === "\\") cursor++;
    }
    need(false, "JSON_UNTERMINATED_STRING");
  }
  function value(depth = 0) {
    need(depth <= 128, "JSON_DEPTH");
    whitespace();
    const ch = text[cursor];
    if (ch === '"') return quoted();
    if (ch === "{") {
      cursor++; whitespace(); const result = Object.create(null);
      if (text[cursor] === "}") { cursor++; return result; }
      for (;;) {
        whitespace(); const key = quoted();
        need(!Object.hasOwn(result, key), "JSON_DUPLICATE_KEY");
        whitespace(); need(text[cursor++] === ":", "JSON_COLON");
        result[key] = value(depth + 1); whitespace();
        const separator = text[cursor++];
        if (separator === "}") return result;
        need(separator === ",", "JSON_OBJECT_SEPARATOR");
      }
    }
    if (ch === "[") {
      cursor++; whitespace(); const result = [];
      if (text[cursor] === "]") { cursor++; return result; }
      for (;;) {
        need(result.length < 1000000, "JSON_ARRAY_LIMIT");
        result.push(value(depth + 1)); whitespace();
        const separator = text[cursor++];
        if (separator === "]") return result;
        need(separator === ",", "JSON_ARRAY_SEPARATOR");
      }
    }
    for (const [literal, result] of [["true", true], ["false", false], ["null", null]]) {
      if (text.slice(cursor, cursor + literal.length) === literal) { cursor += literal.length; return result; }
    }
    const token = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(text.slice(cursor));
    need(token?.index === 0, "JSON_VALUE");
    cursor += token[0].length; const result = Number(token[0]);
    need(Number.isFinite(result), "JSON_NONFINITE");
    return result;
  }
  const result = value(); whitespace(); need(cursor === text.length, "JSON_TRAILING_DATA"); return result;
}
const configBytes = await fs.readFile(path.join(HERE, "config.json"));
const C = strictJson(configBytes);
let state = null;
let commandNumber = 0;
let readerDeadline = null;
const within = (file, root) => file === root || file.startsWith(root + path.sep);
function budget(deadline, code) { need(Date.now() < deadline, code); }
async function exists(file) {
  try { await fs.lstat(file); return true; } catch (error) { if (error.code === "ENOENT") return false; throw error; }
}
async function writeJson(file, value, flag = "w") {
  await fs.writeFile(file, JSON.stringify(value, null, 2) + "\n", { mode: 0o600, flag });
}
async function save() {
  if (!state) return;
  const temporary = STATE + ".tmp";
  await writeJson(temporary, state); await fs.rename(temporary, STATE);
}
function remember(error, phase) {
  if (error && typeof error === "object" && error.inspectionRecorded === true) return;
  if (error && typeof error === "object") error.inspectionRecorded = true;
  const failure = { code: normalized(error), phase, time: new Date().toISOString() };
  state.failures.push(failure); state.failure ??= failure;
}
async function evidence(name, value) {
  need(/^[a-z][a-z0-9-]*\.json$/.test(name), "EVIDENCE_NAME");
  const bytes = Buffer.from(JSON.stringify(value, null, 2) + "\n");
  const retained = await evidenceBound();
  need(retained.bytes + bytes.length + 16 * 1024 * 1024 <= C.limits.evidenceBytes, "EVIDENCE_RETENTION_BOUND");
  await fs.writeFile(path.join(EVIDENCE, name), bytes, { flag: "wx", mode: 0o600 });
}
function labelArg(value) {
  return String(value).split(PRIVATE).join("$PRIVATE").split(HERE).join("$HELPERS")
    .split(TOP).join("$INSPECTION").split(process.env.GITHUB_WORKSPACE ?? "\0").join("$CHECKOUT");
}
async function processIdentity(pid) {
  try {
    const raw = await fs.readFile("/proc/" + pid + "/stat", "utf8");
    const fields = raw.slice(raw.lastIndexOf(")") + 2).trim().split(/\s+/);
    need(fields.length >= 20 && fields[2] === String(pid), "PROCESS_GROUP_IDENTITY");
    return { pid, birth: fields[19] };
  } catch (error) { if (error.code === "ENOENT" || error.code === "ESRCH") return null; throw error; }
}
async function killOwned(record) {
  if (!record?.birth) return;
  const current = await processIdentity(record.pid);
  if (!current) { record.gone = true; return; }
  need(current.birth === record.birth, "PROCESS_OWNERSHIP_CHANGED");
  try { process.kill(-record.pid, "SIGKILL"); } catch (error) { if (error.code !== "ESRCH") throw error; }
  const deadline = Date.now() + 2000;
  while (await processIdentity(record.pid)) {
    need(Date.now() < deadline, "OWNED_PROCESS_REMAINS");
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  record.gone = true;
}
async function command(file, args, options = {}) {
  need(["/usr/bin/git", "/usr/bin/python3", "/usr/bin/unsquashfs", "/usr/bin/rpm", "/usr/bin/dpkg-query"].includes(file), "COMMAND_ALLOWLIST");
  need(Array.isArray(args) && args.every(x => typeof x === "string" && !x.includes("\0")), "COMMAND_ARGUMENTS");
  const started = Date.now();
  const deadline = Math.min(started + C.limits.readerMs, options.deadline ?? Infinity, readerDeadline ?? Infinity);
  budget(deadline, "COMMAND_DEADLINE");
  const expectedExit = options.expectedExit ?? 0;
  need(expectedExit === 0 || (expectedExit === 1 && file === "/usr/bin/unsquashfs" && JSON.stringify(args) === '["-version"]'), "COMMAND_EXPECTED_EXIT");
  const outputLimit = options.outputLimit ?? C.limits.readerOutputBytes;
  const outputFile = options.outputFile;
  let fd = null, outputBytes = 0, stderrBytes = 0;
  if (outputFile) {
    need(within(outputFile, PRIVATE) && !await exists(outputFile), "COMMAND_OUTPUT_DESTINATION");
    fd = await fs.open(outputFile, "wx", 0o600);
  }
  const out = [], err = [];
  const record = { number: ++commandNumber, executable: file, argv: args.map(labelArg), started,
    individualLimitMs: C.limits.readerMs, phase: state?.phase ?? "cleanup", exited: false };
  if (state) { state.commands.push(record); await save(); }
  const child = spawn(file, args, {
    cwd: options.cwd ?? PRIVATE, detached: true,
    env: { PATH: "/usr/bin:/bin", LANG: "C", LC_ALL: "C", TZ: "UTC", PYTHONDONTWRITEBYTECODE: "1", GIT_OPTIONAL_LOCKS: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let firstError = null;
  const fail = (error) => { firstError ??= error; try { if (child.pid) process.kill(-child.pid, "SIGKILL"); } catch {} };
  const timer = setTimeout(() => {
    const error = new Error("COMMAND_DEADLINE"); error.inspectionCode = "COMMAND_DEADLINE"; fail(error);
  }, Math.max(1, deadline - Date.now()));
  const completion = new Promise(resolve => {
    child.on("error", error => { firstError ??= error; resolve({ code: null, signal: null }); });
    child.on("close", (code, signal) => resolve({ code, signal }));
  });
  const collect = async (stream, isError) => {
    try {
      for await (const chunk of stream) {
        if (isError) {
          stderrBytes += chunk.length;
          need(stderrBytes <= C.limits.readerStderrBytes, "COMMAND_STDERR_LIMIT"); err.push(chunk);
        } else {
          outputBytes += chunk.length; need(outputBytes <= outputLimit, "COMMAND_STDOUT_LIMIT");
          if (fd) {
            let offset = 0;
            while (offset < chunk.length) {
              const result = await fd.write(chunk, offset, chunk.length - offset);
              need(result.bytesWritten > 0, "COMMAND_OUTPUT_WRITE"); offset += result.bytesWritten;
            }
          } else out.push(chunk);
        }
      }
    } catch (error) { fail(error); }
  };
  let result, commandError = null;
  try {
    const streams = Promise.all([collect(child.stdout, false), collect(child.stderr, true)]);
    if (child.pid) {
      const identity = await processIdentity(child.pid);
      if (identity) Object.assign(record, identity);
      else record.gone = true;
      await save();
    }
    result = await completion; await streams;
    record.exited = true; record.exitCode = result.code; record.signal = result.signal;
    record.elapsedMs = Date.now() - started; record.stdoutBytes = outputBytes; record.stderrBytes = stderrBytes;
    record.expectedExitCode = expectedExit;
    if (stderrBytes) {
      const diagnostic = labelArg(Buffer.concat(err).toString("utf8"));
      record.stderrData = diagnostic.slice(0, 8192); record.stderrDiagnosticTruncated = diagnostic.length > 8192;
    }
    if (fd) await fd.sync();
    if (firstError) throw firstError;
    budget(deadline, "COMMAND_DEADLINE");
    need(result.code === expectedExit && result.signal === null, "READER_COMMAND_FAILED");
    return { stdout: Buffer.concat(out), stderr: Buffer.concat(err), stdoutBytes: outputBytes, record };
  } catch (error) {
    commandError = error; remember(error, state.phase); throw error;
  } finally {
    clearTimeout(timer);
    let cleanupError = null;
    for (const action of [async () => { if (fd) await fd.close(); }, async () => { if (record.birth) await killOwned(record); }, save]) {
      try { await action(); }
      catch (error) { cleanupError ??= error; remember(error, "command-cleanup"); }
    }
    if (cleanupError && !commandError) throw cleanupError;
  }
}
async function git(args) {
  return (await command("/usr/bin/git", ["--no-pager", ...args], { cwd: process.env.GITHUB_WORKSPACE })).stdout;
}
async function hashFile(file, kind = "sha256", prefix = "") {
  const sha = createHash(kind); if (prefix) sha.update(prefix);
  for await (const chunk of createReadStream(file)) sha.update(chunk);
  return sha.digest("hex");
}
async function verifyTracked() {
  const checkout = await fs.realpath(process.env.GITHUB_WORKSPACE);
  const head = decoder.decode(await git(["rev-parse", "HEAD"])).trim();
  need(head === state.identity.q, "CHECKOUT_HEAD_CHANGED");
  const raw = await git(["ls-tree", "-r", "-z", "--full-tree", head]);
  const rows = decoder.decode(raw).split("\0"); need(rows.pop() === "", "TRACKED_TREE_TERMINATOR");
  let checked = 0;
  for (const row of rows) {
    const match = /^([0-7]{6}) blob ([a-f0-9]{40})\t(.+)$/.exec(row);
    need(match && ["100644", "100755", "120000"].includes(match[1]), "TRACKED_TREE_ENTRY");
    const [, mode, expected, relative] = match;
    need(!relative.split("/").some(x => ["", ".", ".."].includes(x)), "TRACKED_PATH");
    const file = path.join(checkout, relative);
    const info = await fs.lstat(file);
    let actual;
    if (mode === "120000") {
      need(info.isSymbolicLink(), "TRACKED_LINK_CHANGED"); actual = blob(await fs.readlink(file, { encoding: "buffer" }));
    } else {
      need(info.isFile() && (info.mode & 0o777) === (mode === "100755" ? 0o755 : 0o644), "TRACKED_MODE_CHANGED");
      need(within(await fs.realpath(file), checkout), "TRACKED_RESOLUTION");
      actual = await hashFile(file, "sha1", "blob " + info.size + "\0");
    }
    need(actual === expected, "TRACKED_BYTES_CHANGED"); checked++;
  }
  return { head, trackedEntries: checked, treeListingSha256: hash(raw), unchanged: true };
}
async function bindHelpers() {
  const source = await fs.readFile(path.join(process.env.GITHUB_WORKSPACE, C.workflow));
  const workflow = strictJson(source);
  const materializers = workflow.jobs.inspect.steps.filter(step => typeof step.id === "string" && /^payload-[0-9]+-[0-9]+$/.test(step.id));
  need(materializers.length >= 3 && materializers.length <= 32, "WORKFLOW_MATERIALIZERS");
  const names = ["inspect.mjs", "archive-data.py", "config.json"], records = [];
  for (let index = 0; index < names.length; index++) {
    const name = names[index], pieces = [];
    const steps = materializers.filter(step => step.id.startsWith("payload-" + index + "-"));
    need(steps.length > 0, "HELPER_PAYLOAD_MISSING");
    for (let part = 0; part < steps.length; part++) {
      const step = steps[part];
      need(step.id === "payload-" + index + "-" + part && typeof step.run === "string" && step.run.length <= 15000, "HELPER_CHUNK_ORDER");
      const delimiter = "INSPECTION_PAYLOAD_" + index + "_" + part;
      const prefix = "cat >> \"$inspection_helpers/" + name + "\" <<'" + delimiter + "'\n";
      const begin = step.run.indexOf(prefix);
      need(begin >= 0 && step.run.indexOf(prefix, begin + 1) < 0, "HELPER_CHUNK_PREFIX");
      const contentStart = begin + prefix.length;
      const close = step.run.indexOf("\n" + delimiter + "\n", contentStart);
      need(close >= contentStart && close + delimiter.length + 2 === step.run.length, "HELPER_CHUNK_SUFFIX");
      pieces.push(step.run.slice(contentStart, close) + "\n");
    }
    const expected = Buffer.from(pieces.join(""), "utf8"), actual = await fs.readFile(path.join(HERE, name));
    need(actual.equals(expected), "HELPER_WORKFLOW_BYTES");
    const info = await fs.lstat(path.join(HERE, name));
    need(info.isFile() && !info.isSymbolicLink() && (info.mode & 0o777) === 0o600, "HELPER_FILE_MODE");
    records.push({ name, bytes: actual.length, sha256: hash(actual), gitBlob: blob(actual), chunks: steps.length, copiedFromActualWorkflow: true });
  }
  return { workflow: C.workflow, workflowBlob: blob(source), workflowSha256: hash(source), files: records };
}
async function admitLocal() {
  need(process.version === "v24.15.0" && process.platform === "linux" && process.arch === "x64", "NODE_TOOLCHAIN");
  need(process.env.GITHUB_REPOSITORY === C.repository && process.env.GITHUB_REPOSITORY_ID === String(C.repositoryId), "EVENT_REPOSITORY");
  need(process.env.GITHUB_EVENT_NAME === "push" && process.env.GITHUB_REF === "refs/heads/" + C.branch, "EVENT_REF");
  need(process.env.GITHUB_JOB === C.job, "EVENT_JOB");
  need(process.env.GITHUB_WORKFLOW_REF === C.repository + "/" + C.workflow + "@refs/heads/" + C.branch, "WORKFLOW_REF");
  need(process.env.GITHUB_WORKFLOW_SHA === process.env.GITHUB_SHA, "WORKFLOW_SOURCE_SHA");
  need(/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA ?? ""), "EVENT_SHA");
  need(/^[1-9][0-9]*$/.test(process.env.GITHUB_RUN_ID ?? "") && /^[1-9][0-9]*$/.test(process.env.GITHUB_RUN_ATTEMPT ?? ""), "RUN_IDENTITY");
  const eventFile = process.env.GITHUB_EVENT_PATH;
  need((await fs.stat(eventFile)).size <= C.limits.metadataBytes, "EVENT_SIZE");
  const event = strictJson(await fs.readFile(eventFile));
  need(event.repository?.id === C.repositoryId && event.repository?.full_name === C.repository, "PAYLOAD_REPOSITORY");
  need(event.ref === process.env.GITHUB_REF && event.deleted === false && event.after === process.env.GITHUB_SHA, "PAYLOAD_AFTER");
  const q = decoder.decode(await git(["rev-parse", "HEAD"])).trim();
  need(q === process.env.GITHUB_SHA, "ACTUAL_Q_HEAD");
  const parents = decoder.decode(await git(["show", "-s", "--format=%P", q])).trim().split(" ");
  need(parents.length === 1 && parents[0] === C.product, "Q_SINGLE_PARENT");
  const tree = decoder.decode(await git(["rev-parse", C.product + "^{tree}"])).trim();
  need(tree === C.productTree, "PRODUCT_TREE");
  await git(["merge-base", "--is-ancestor", C.freeze, C.product]);
  await git(["merge-base", "--is-ancestor", C.base, C.product]);
  const delta = decoder.decode(await git(["diff-tree", "--no-commit-id", "--name-status", "-r", C.product, q])).trim();
  need(delta === "A\t" + C.workflow, "Q_SINGLE_WORKFLOW_DELTA");
  const treeEntry = decoder.decode(await git(["ls-tree", q, "--", C.workflow])).trim();
  need(new RegExp("^100644 blob [a-f0-9]{40}\\t" + C.workflow.replaceAll(".", "\\.") + "$").test(treeEntry), "WORKFLOW_TREE_MODE");
  const oldTree = decoder.decode(await git(["rev-parse", C.predecessor.source + "^{tree}"])).trim();
  need(oldTree === C.predecessor.tree, "PREDECESSOR_SOURCE_TREE");
  state.identity = {
    repository: C.repository, repositoryId: C.repositoryId, q, qTree: decoder.decode(await git(["rev-parse", q + "^{tree}"])).trim(),
    p: C.product, pTree: C.productTree, base: C.base, freeze: C.freeze, ref: process.env.GITHUB_REF,
    event: process.env.GITHUB_EVENT_NAME, eventAfter: event.after, run: Number(process.env.GITHUB_RUN_ID),
    attempt: Number(process.env.GITHUB_RUN_ATTEMPT), job: C.job, workflow: C.workflow, workflowSha: process.env.GITHUB_WORKFLOW_SHA, qParents: parents,
  };
  state.helperBinding = await bindHelpers();
  const pins = [];
  for (const pin of C.sourcePins) {
    const bytes = await git(["show", pin.ref + ":" + pin.path]);
    need(bytes.length === pin.bytes && hash(bytes) === pin.sha256 && blob(bytes) === pin.blob, "SOURCE_PIN_MISMATCH");
    pins.push({ ...pin, verified: true, executed: false });
  }
  state.sourcePins = pins;
  state.trackedBefore = await verifyTracked();
  await save();
}

function authHeaders(accept) {
  need(typeof process.env.GH_TOKEN === "string" && process.env.GH_TOKEN.length > 0, "API_CREDENTIAL_MISSING");
  return { Accept: accept, Authorization: "Bearer " + process.env.GH_TOKEN,
    "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "modular-predecessor-data-inspection" };
}
async function boundedBody(response, maximum, deadline) {
  const parts = []; let size = 0;
  need(response.body, "HTTP_BODY_MISSING");
  for await (const part of response.body) {
    budget(deadline, "HTTP_DEADLINE"); size += part.length; need(size <= maximum, "HTTP_BODY_LIMIT"); parts.push(part);
  }
  budget(deadline, "HTTP_DEADLINE");
  return Buffer.concat(parts);
}
async function api(endpoint, deadline) {
  need(endpoint.startsWith("/repos/" + C.repository + "/") && !/[\s\\#]/.test(endpoint), "API_PATH");
  budget(deadline, "METADATA_DEADLINE");
  const response = await fetch("https://api.github.com" + endpoint, {
    method: "GET", redirect: "manual", headers: authHeaders("application/vnd.github+json"),
    signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
  });
  need(response.status === 200 && response.url.startsWith("https://api.github.com/repos/" + C.repository + "/"), "API_RESPONSE");
  const bytes = await boundedBody(response, C.limits.metadataBytes, deadline);
  return strictJson(bytes);
}
async function releaseAssets(id, deadline) {
  const entries = [];
  for (let page = 1; page <= 4; page++) {
    const items = await api("/repos/" + C.repository + "/releases/" + id + "/assets?per_page=100&page=" + page, deadline);
    need(Array.isArray(items) && items.length <= 100, "ASSET_PAGE");
    entries.push(...items);
    if (items.length < 100) {
      need(new Set(entries.map(x => x.id)).size === entries.length && new Set(entries.map(x => x.name)).size === entries.length, "ASSET_METADATA_DUPLICATE");
      return entries;
    }
  }
  need(false, "ASSET_PAGINATION_INCOMPLETE");
}
async function metadata() {
  const start = Date.now(), deadline = start + C.limits.metadataMs;
  state.metadataStarted = start; await save();
  const endpoint = "/repos/" + C.repository;
  const [run, headRef, devRef, source, releases] = await Promise.all([
    api(endpoint + "/actions/runs/" + state.identity.run + "/attempts/" + state.identity.attempt, deadline),
    api(endpoint + "/git/ref/heads/" + C.branch, deadline),
    api(endpoint + "/git/ref/heads/dev", deadline),
    api(endpoint + "/git/commits/" + C.predecessor.source, deadline),
    Promise.all(C.predecessor.releases.map(async wanted => {
      const [release, assets, tagRef] = await Promise.all([
        api(endpoint + "/releases/" + wanted.releaseId, deadline),
        releaseAssets(wanted.releaseId, deadline),
        api(endpoint + "/git/ref/tags/" + wanted.tag, deadline),
      ]);
      need(release.id === wanted.releaseId && release.tag_name === wanted.tag && release.published_at === wanted.publishedAt
        && release.draft === false && release.prerelease === false && assets.length === wanted.assetCount, "ORIGINAL_RELEASE_IDENTITY");
      need(tagRef.ref === "refs/tags/" + wanted.tag && tagRef.object?.type === "tag"
        && tagRef.object.sha === wanted.annotatedTag, "ORIGINAL_TAG_REF");
      const tag = await api(endpoint + "/git/tags/" + wanted.annotatedTag, deadline);
      need(tag.sha === wanted.annotatedTag && tag.tag === wanted.tag && tag.object?.type === "commit"
        && tag.object.sha === C.predecessor.source, "ANNOTATED_TAG_SOURCE");
      need(typeof tag.message === "string" && tag.message.trimEnd() === "Validated release " + C.predecessor.version +
        "; receipt SHA256 " + C.predecessor.validationSha256, "ANNOTATED_TAG_RECEIPT");
      const selected = C.assets.filter(asset => asset.releaseId === wanted.releaseId).map(asset => {
        const record = assets.find(item => item.id === asset.id);
        need(record && record.name === asset.name && record.size === asset.bytes && record.digest === "sha256:" + asset.sha256
          && record.browser_download_url === asset.url && record.state === "uploaded", "ASSET_ORIGINAL_METADATA");
        need(record.url === "https://api.github.com/repos/" + C.repository + "/releases/assets/" + asset.id, "ASSET_API_ORIGIN");
        return { id: record.id, name: record.name, bytes: record.size, sha256: asset.sha256,
          browserDownloadUrl: record.browser_download_url, state: record.state, role: asset.role };
      });
      return { releaseId: release.id, tag: wanted.tag, annotatedTag: tag.sha, source: tag.object.sha,
        receiptSha256: C.predecessor.validationSha256, publishedAt: release.published_at,
        draft: release.draft, prerelease: release.prerelease, completeAssetCount: assets.length, selected };
    })),
  ]);
  need(run.id === state.identity.run && run.run_attempt === state.identity.attempt && run.head_sha === state.identity.q
    && run.head_branch === C.branch && run.event === "push" && run.path === C.workflow
    && run.repository?.id === C.repositoryId && run.repository?.full_name === C.repository, "ACTION_RUN_IDENTITY");
  need(headRef.ref === "refs/heads/" + C.branch && headRef.object?.type === "commit" && headRef.object.sha === state.identity.q, "LIVE_QUALIFICATION_REF");
  need(devRef.ref === "refs/heads/dev" && devRef.object?.type === "commit" && devRef.object.sha === C.base, "LIVE_BASE_CHANGED");
  need(source.sha === C.predecessor.source && source.tree?.sha === C.predecessor.tree, "PREDECESSOR_API_TREE");
  budget(deadline, "METADATA_DEADLINE");
  state.metadata = { elapsedMs: Date.now() - start, limitMs: C.limits.metadataMs, actualRunBound: true,
    completePagination: true, releases, source: { sha: source.sha, tree: source.tree.sha } };
  await evidence("original-public-metadata.json", state.metadata);
  await save(); budget(deadline, "METADATA_DEADLINE");
}
async function acquireAsset(asset, deadline) {
  need(asset.bytes > 0 && asset.bytes <= C.limits.assetBytes, "ASSET_SIZE_LIMIT");
  const destination = path.join(PRIVATE, String(asset.id) + ".asset");
  const handle = await fs.open(destination, "wx", 0o600);
  let url = new URL("https://api.github.com/repos/" + C.repository + "/releases/assets/" + asset.id);
  let response = null, redirects = 0, size = 0;
  const digest = createHash("sha256");
  try {
    for (;;) {
      budget(deadline, "ACQUISITION_DEADLINE");
      need(url.protocol === "https:" && !url.username && !url.password && !url.hash && !url.port, "DOWNLOAD_ORIGIN");
      const initial = redirects === 0;
      if (initial) need(url.origin === "https://api.github.com" && url.pathname === "/repos/" + C.repository + "/releases/assets/" + asset.id, "INITIAL_ASSET_URL");
      else need(["release-assets.githubusercontent.com", "objects.githubusercontent.com"].includes(url.hostname), "PUBLIC_STORAGE_ORIGIN");
      response = await fetch(url, {
        method: "GET", redirect: "manual",
        headers: initial ? authHeaders("application/octet-stream") : { Accept: "application/octet-stream", "User-Agent": "modular-predecessor-data-inspection" },
        signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        need(redirects < 4, "DOWNLOAD_REDIRECT_LIMIT");
        const location = response.headers.get("location"); need(location, "DOWNLOAD_REDIRECT_LOCATION");
        const next = new URL(location, url);
        if (response.body) await response.body.cancel();
        url = next; redirects++; continue;
      }
      need(response.status === 200 && response.body, "ASSET_DOWNLOAD_RESPONSE");
      const encoding = response.headers.get("content-encoding");
      need(encoding === null || encoding === "identity", "ASSET_CONTENT_ENCODING");
      const length = response.headers.get("content-length");
      if (length !== null) need(/^(0|[1-9][0-9]*)$/.test(length) && Number(length) === asset.bytes, "ASSET_CONTENT_LENGTH");
      for await (const chunk of response.body) {
        budget(deadline, "ACQUISITION_DEADLINE"); size += chunk.length;
        need(size <= asset.bytes && size <= C.limits.assetBytes, "ASSET_EXCESS_BYTES");
        digest.update(chunk);
        let offset = 0;
        while (offset < chunk.length) {
          const result = await handle.write(chunk, offset, chunk.length - offset);
          need(result.bytesWritten > 0, "ASSET_WRITE"); offset += result.bytesWritten;
        }
      }
      break;
    }
    await handle.sync(); await handle.chmod(0o400);
    budget(deadline, "ACQUISITION_DEADLINE");
    const actual = digest.digest("hex");
    need(size === asset.bytes && actual === asset.sha256, "ASSET_BYTES_OR_DIGEST");
    return { role: asset.role, releaseId: asset.releaseId, tag: asset.tag, assetId: asset.id, name: asset.name,
      bytes: size, sha256: actual, redirects, authorizationRestrictedToApi: true, originalPayloadExecuted: false };
  } catch (error) {
    remember(error, "asset-acquisition"); throw error;
  } finally { await handle.close(); }
}
async function acquisition() {
  const started = Date.now(), deadline = started + C.limits.acquisitionMs;
  state.acquisitionStarted = started; state.acquired = []; await save();
  for (const asset of C.assets) {
    budget(deadline, "ACQUISITION_DEADLINE");
    state.acquired.push(await acquireAsset(asset, deadline)); await save();
  }
  budget(deadline, "ACQUISITION_DEADLINE");
  need(state.acquired.length === 12 && new Set(state.acquired.map(x => x.assetId)).size === 12, "TWELVE_ASSETS_REQUIRED");
  state.acquisition = { elapsedMs: Date.now() - started, limitMs: C.limits.acquisitionMs,
    assets: state.acquired, totalBytes: state.acquired.reduce((sum, x) => sum + x.bytes, 0), wholeDeadlineNotReset: true };
  await evidence("twelve-asset-measurements.json", state.acquisition); await save(); budget(deadline, "ACQUISITION_DEADLINE");
}
function asset(role) {
  const record = C.assets.find(x => x.role === role); need(record, "ASSET_ROLE");
  return { ...record, file: path.join(PRIVATE, String(record.id) + ".asset") };
}
async function assetBytes(role) {
  const expected = asset(role); const bytes = await fs.readFile(expected.file);
  need(bytes.length === expected.bytes && hash(bytes) === expected.sha256, "ASSET_CHANGED_AFTER_ACQUISITION");
  return bytes;
}

const TARGETS = ["linux-x64-baseline", "linux-arm64", "darwin-arm64", "darwin-x64-baseline",
  "windows-x64-baseline", "windows-arm64", "linux-x64-baseline-musl", "linux-arm64-musl"];
const INSTALLERS = ["mac-arm64.dmg", "mac-x64.dmg", "mac-arm64.zip", "mac-x64.zip", "win-x64.exe",
  "win-arm64.exe", "linux-x86_64.AppImage", "linux-amd64.deb", "linux-x86_64.rpm"];
const SHA256 = /^[a-f0-9]{64}$/;
function checksumTable(bytes) {
  const text = decoder.decode(bytes);
  need(text.endsWith("\n"), "CHECKSUM_FINAL_NEWLINE");
  const rows = new Map();
  for (const line of text.slice(0, -1).split("\n")) {
    const match = /^([a-f0-9]{64})  ([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(line);
    need(match && !rows.has(match[2]), "CHECKSUM_GRAMMAR_OR_DUPLICATE");
    rows.set(match[2], match[1]);
  }
  return rows;
}
function validateReceipt(receipt) {
  need(isObject(receipt) && receipt.schemaVersion === 1 && receipt.version === C.predecessor.version
    && receipt.sourceSha === C.predecessor.source, "VALIDATION_IDENTITY");
  for (const key of ["cliRunId", "desktopRunId", "qualificationRunId"])
    need(Number.isSafeInteger(receipt[key]) && receipt[key] > 0, "VALIDATION_RUN_ID");
  need(isObject(receipt.validation) && receipt.validation.result === "pass"
    && receipt.validation.appVersion === C.predecessor.version && receipt.validation.cliVersion === C.predecessor.version
    && SHA256.test(receipt.modelsSnapshotSha256), "VALIDATION_RESULT");
  const version = C.predecessor.version;
  const desktop = INSTALLERS.map(suffix => "desktop/orchestra-desktop-" + suffix);
  const required = new Set([
    ...TARGETS.map(target => "cli/orchestra-" + version + "-" + target + ".tar.gz"),
    ...TARGETS.map(target => "cli/npm-packs/humanguardrail-cli-" + target + "-" + version + ".tgz"),
    "cli/npm-packs/humanguardrail-cli-" + version + ".tgz", "cli/install.sh", "cli/SHA256SUMS",
    ...desktop, "feed/latest.yml", "feed/latest-mac.yml", "feed/latest-linux.yml", "feed/SHA256SUMS",
  ]);
  const allowed = new Set([...required, ...desktop.map(name => name + ".blockmap")]);
  need(Array.isArray(receipt.files) && receipt.files.length <= allowed.size, "VALIDATION_FILES");
  const files = new Map();
  for (const entry of receipt.files) {
    need(isObject(entry) && allowed.has(entry.path) && !files.has(entry.path)
      && Number.isSafeInteger(entry.size) && entry.size >= 0 && SHA256.test(entry.sha256), "VALIDATION_FILE_ENTRY");
    files.set(entry.path, { size: entry.size, sha256: entry.sha256 });
  }
  for (const name of required) need(files.has(name), "VALIDATION_REQUIRED_FILE");
  return files;
}
async function schemas() {
  budget(readerDeadline, "READERS_DEADLINE");
  const cliReceipt = await assetBytes("cli-validation"), desktopReceipt = await assetBytes("desktop-validation");
  need(cliReceipt.equals(desktopReceipt) && hash(cliReceipt) === C.predecessor.validationSha256, "ORIGINAL_VALIDATION_COPIES");
  const receipt = strictJson(cliReceipt); const files = validateReceipt(receipt);
  const mappings = [
    ["cli-archive", "cli/" + asset("cli-archive").name], ["cli-checksums", "cli/SHA256SUMS"],
    ["desktop-deb", "desktop/" + asset("desktop-deb").name],
    ["desktop-appimage", "desktop/" + asset("desktop-appimage").name],
    ["desktop-rpm", "desktop/" + asset("desktop-rpm").name],
    ["desktop-checksums", "feed/SHA256SUMS"],
  ];
  for (const [role, manifestPath] of mappings) {
    const actual = asset(role), expected = files.get(manifestPath);
    need(expected?.size === actual.bytes && expected.sha256 === actual.sha256, "SELECTED_VALIDATION_ASSOCIATION");
  }
  const cliChecksums = checksumTable(await assetBytes("cli-checksums"));
  const desktopChecksums = checksumTable(await assetBytes("desktop-checksums"));
  const cliNames = TARGETS.map(target => "orchestra-" + C.predecessor.version + "-" + target + ".tar.gz");
  const desktopNames = INSTALLERS.map(suffix => "orchestra-desktop-" + suffix);
  need(cliChecksums.size === cliNames.length && desktopChecksums.size === desktopNames.length, "ORIGINAL_CHECKSUM_COUNT");
  for (const name of cliNames) need(cliChecksums.get(name) === files.get("cli/" + name)?.sha256, "CLI_CHECKSUM_RECEIPT");
  for (const name of desktopNames) need(desktopChecksums.get(name) === files.get("desktop/" + name)?.sha256, "DESKTOP_CHECKSUM_RECEIPT");
  const cliModels = await assetBytes("cli-models"), desktopModels = await assetBytes("desktop-models");
  const models = strictJson(cliModels);
  need(isObject(models) && Object.keys(models).length > 0 && cliModels.equals(desktopModels), "ORIGINAL_MODELS_BYTES");
  const modelBytes = await assetBytes("cli-models-manifest"), desktopModelBytes = await assetBytes("desktop-models-manifest");
  need(modelBytes.equals(desktopModelBytes), "MODELS_MANIFEST_COPIES");
  const modelManifest = strictJson(modelBytes);
  need(isObject(modelManifest) && modelManifest.schemaVersion === 1
    && modelManifest.sourceSha === C.predecessor.source && modelManifest.version === C.predecessor.version
    && SHA256.test(modelManifest.lockfileSha256) && typeof modelManifest.bunVersion === "string"
    && modelManifest.bunVersion.length > 0 && modelManifest.modelsSnapshotSha256 === hash(cliModels)
    && receipt.modelsSnapshotSha256 === hash(cliModels), "MODELS_MANIFEST_IDENTITY");
  await fs.mkdir(path.join(EVIDENCE, "original-public"), { mode: 0o700 });
  for (const role of ["cli-checksums", "desktop-checksums", "cli-validation", "desktop-validation", "cli-models-manifest", "desktop-models-manifest"]) {
    const bytes = await assetBytes(role);
    await fs.writeFile(path.join(EVIDENCE, "original-public", role + ".original"), bytes, { flag: "wx", mode: 0o600 });
  }
  state.schemas = {
    source: C.predecessor.source, version: receipt.version, validationSha256: hash(cliReceipt),
    declaredProducerRuns: { cli: receipt.cliRunId, desktop: receipt.desktopRunId, qualification: receipt.qualificationRunId },
    fullReceiptStructureValidated: true, selectedPayloadAssociations: mappings.map(([role, receiptPath]) => ({ role, receiptPath })),
    cliChecksumRows: cliChecksums.size, desktopChecksumRows: desktopChecksums.size,
    desktopChecksumNamespace: "feed/SHA256SUMS", modelsManifest: modelManifest,
    modelsBytes: cliModels.length, modelProviders: Object.keys(models).length,
    schemaSourcesReadAsData: true, productVerificationFunctionCalled: false, allPlatformPayloadsRequalified: false,
  };
  budget(readerDeadline, "READERS_DEADLINE");
  await evidence("original-schema-associations.json", state.schemas); await save();
}
function nativeX64(member, code) {
  need(member?.elf?.class === 2 && member.elf.data === 1 && member.elf.machine === 62, code);
}
function selectedBytes(member) {
  need(typeof member?.selectedOriginalBase64 === "string" && Number.isSafeInteger(member.selectedOriginalBytes), "SELECTED_ORIGINAL_MISSING");
  const bytes = Buffer.from(member.selectedOriginalBase64, "base64");
  need(bytes.toString("base64") === member.selectedOriginalBase64 && bytes.length === member.selectedOriginalBytes
    && bytes.length === member.measuredBytes && hash(bytes) === member.sha256, "SELECTED_ORIGINAL_IDENTITY");
  return bytes;
}
function ordinaryMembers(inventory) {
  need(inventory.schemaVersion === 1 && inventory.linksMaterialized === 0 && inventory.archiveMembersExecuted === 0
    && Array.isArray(inventory.members) && inventory.memberCount === inventory.members.length, "READER_INVENTORY");
  const map = new Map();
  for (const member of inventory.members) { need(!map.has(member.path), "READER_DUPLICATE_MEMBER"); map.set(member.path, member); }
  return map;
}
function cliPayload(inventory) {
  const all = ordinaryMembers(inventory);
  need([...all.values()].every(x => x.kind === "file" || x.kind === "directory"), "CLI_ARCHIVE_LINK");
  for (const directory of [...all.values()].filter(x => x.kind === "directory" && x.path !== ""))
    need([...all.values()].some(x => x.kind === "file" && x.path.startsWith(directory.path + "/")), "CLI_EMPTY_DIRECTORY");
  const members = new Map([...all].filter(([, value]) => value.kind === "file"));
  for (const member of members.values()) need(member.size > 0 && member.measuredBytes === member.size && SHA256.test(member.sha256), "CLI_FILE_BYTES");
  const descriptor = strictJson(selectedBytes(members.get("distribution.json")));
  need(isObject(descriptor) && Object.keys(descriptor).sort().join(",") === "files,schema,target,version"
    && descriptor.schema === "orchestra-distribution-v1" && descriptor.target === "linux-x64-baseline"
    && descriptor.version === C.predecessor.version && Array.isArray(descriptor.files) && descriptor.files.length > 0, "CLI_DESCRIPTOR");
  const paths = [], flags = new Map();
  for (const entry of descriptor.files) {
    need(isObject(entry) && Object.keys(entry).sort().join(",") === "executable,path,sha256"
      && typeof entry.executable === "boolean" && SHA256.test(entry.sha256) && typeof entry.path === "string", "CLI_DESCRIPTOR_ENTRY");
    need(/^[\x20-\x7e]+$/.test(entry.path) && !/[\\:<>"|?*]/.test(entry.path)
      && !entry.path.split("/").some(part => !part || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part))
      && (entry.path === "package.json" || entry.path.startsWith("bin/")), "CLI_DESCRIPTOR_PATH");
    const member = members.get(entry.path);
    need(member && member.sha256 === entry.sha256 && !flags.has(entry.path), "CLI_DESCRIPTOR_DIGEST");
    paths.push(entry.path); flags.set(entry.path, entry.executable);
  }
  need(paths.join("\n") === [...paths].sort().join("\n") && members.size === paths.length + 2, "CLI_DESCRIPTOR_FILESET");
  const checksums = [...members].filter(([name]) => name !== "checksums.sha256").sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([name, member]) => member.sha256 + "  " + name + "\n").join("");
  need(decoder.decode(selectedBytes(members.get("checksums.sha256"))) === checksums, "CLI_INTERNAL_CHECKSUMS");
  const packageJson = strictJson(selectedBytes(members.get("package.json")));
  need(isObject(packageJson) && packageJson.name === "@humanguardrail/cli-linux-x64-baseline" && packageJson.version === C.predecessor.version
    && JSON.stringify(packageJson.os) === '["linux"]' && JSON.stringify(packageJson.cpu) === '["x64"]', "CLI_PACKAGE_TUPLE");
  const binaries = ["bin/orchestra", "bin/hugr-omni-supervisor", ...(packageJson.orchestraGenesis === true ? ["bin/orchestra-genesis"] : [])];
  for (const name of binaries) { need(flags.get(name) === true, "CLI_DESCRIPTOR_EXECUTABLE"); nativeX64(members.get(name), "CLI_EXECUTABLE_ARCH"); }
  const shipped = {
    "tree-sitter": ["package.json", "LICENSE", "index.js"],
    "tree-sitter-python": ["package.json", "LICENSE", "bindings/node/index.js", "src/node-types.json"],
    "tree-sitter-typescript": ["package.json", "LICENSE", "bindings/node/index.js", "typescript/src/node-types.json", "tsx/src/node-types.json"],
  };
  const bundle = new Set(Object.entries(shipped).flatMap(([name, files]) =>
    [...files, "prebuilds/linux-x64/" + name + ".node"].map(file => "bin/tree-sitter/" + name + "/" + file)));
  need(members.has("bin/hugr_omni.node"), "CLI_OMNI_BINDING");
  for (const name of bundle) need(members.has(name), "CLI_TREE_SITTER_COMPANION");
  for (const [name, member] of members) {
    if (name.startsWith("bin/hugr")) need(["bin/hugr_omni.node", "bin/hugr-omni-supervisor"].includes(name), "CLI_EXTRA_OMNI");
    if (name.startsWith("bin/tree-sitter/")) need(bundle.has(name), "CLI_EXTRA_TREE_SITTER");
    if (name.endsWith(".node")) nativeX64(member, "CLI_NATIVE_BINDING_ARCH");
  }
  return { target: descriptor.target, version: descriptor.version, packageName: packageJson.name, regularFiles: members.size,
    descriptorFiles: paths.length, treeSitterFiles: bundle.size, executableDescriptors: binaries,
    archivedModesPreserved: true, archiveModeSemantics: "Original Bun.Archive normalizes tar modes; descriptor flags are inspected separately.",
    payloadInstalled: false, payloadExecuted: false };
}
function cliManifest(member) {
  const value = strictJson(selectedBytes(member));
  need(isObject(value) && value.schema === 1 && value.version === C.predecessor.version
    && Array.isArray(value.artifacts) && value.artifacts.length > 0, "DESKTOP_CLI_MANIFEST");
  const targets = new Set(), names = new Set();
  for (const entry of value.artifacts) {
    need(isObject(entry) && typeof entry.target === "string"
      && /^(?:darwin|windows)-(?:arm64|x64(?:-baseline)?)$|^linux-(?:arm64|x64(?:-baseline)?)(?:-musl)?$/.test(entry.target)
      && typeof entry.file === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(entry.file) && entry.file !== "manifest.json"
      && SHA256.test(entry.sha256) && !targets.has(entry.target) && !names.has(entry.file.toLowerCase()), "DESKTOP_CLI_ENTRY");
    targets.add(entry.target); names.add(entry.file.toLowerCase());
  }
  need(targets.has("linux-x64-baseline"), "DESKTOP_NATIVE_CLI_TARGET");
  return value;
}
function desktopIdentity(inventory, kind) {
  const members = ordinaryMembers(inventory);
  const manifests = [...members.values()].filter(x => x.kind === "file" && (x.path === "resources/cli/manifest.json" || x.path.endsWith("/resources/cli/manifest.json")));
  need(manifests.length === 1, "DESKTOP_CLI_MANIFEST_UNIQUE");
  const manifestEntry = manifests[0], manifest = cliManifest(manifestEntry);
  const suffix = "resources/cli/manifest.json";
  const appRoot = manifestEntry.path.slice(0, -suffix.length);
  const asar = members.get(appRoot + "resources/app.asar");
  need(asar?.kind === "file" && asar.asar && asar.asar.package.name === "@orchestra/desktop"
    && asar.asar.package.version === C.predecessor.version && asar.asar.package.desktopName === C.predecessor.appId + ".desktop"
    && asar.asar.mainExecuted === false, "DESKTOP_ASAR_IDENTITY");
  nativeX64(members.get(appRoot + C.predecessor.appId), "DESKTOP_MAIN_ARCH");
  const delivered = manifest.artifacts.map(entry => {
    const actual = members.get(appRoot + "resources/cli/" + entry.file);
    need(actual?.kind === "file" && actual.measuredBytes === actual.size && actual.sha256 === entry.sha256, "DESKTOP_CLI_BYTES");
    if (entry.target === "linux-x64-baseline") { nativeX64(actual, "DESKTOP_CLI_ARCH"); need((actual.mode & 0o111) !== 0, "DESKTOP_CLI_EXECUTABLE_MODE"); }
    return { target: entry.target, file: entry.file, bytes: actual.measuredBytes, sha256: actual.sha256, mode: actual.mode };
  });
  const desktopEntries = [...members.values()].filter(x => x.kind === "file" && x.path.endsWith(".desktop"));
  need(desktopEntries.length >= 1 && desktopEntries.length <= 8, "DESKTOP_ENTRY_COUNT");
  const entryObservations = desktopEntries.map(entry => {
    const text = decoder.decode(selectedBytes(entry));
    const groups = new Map(); let current = null;
    for (const line of text.split(/\r?\n/)) {
      if (line === "" || line.startsWith("#")) continue;
      const group = /^\[([^\]\x00-\x1f]+)\]$/.exec(line);
      if (group) { need(!groups.has(group[1]), "DESKTOP_DUPLICATE_GROUP"); current = new Map(); groups.set(group[1], current); continue; }
      const field = /^([A-Za-z0-9-]+(?:\[[^\]\x00-\x1f]+\])?)=(.*)$/.exec(line);
      need(current && field && !current.has(field[1]), "DESKTOP_ENTRY_GRAMMAR"); current.set(field[1], field[2]);
    }
    const group = groups.get("Desktop Entry");
    need(group?.get("Type") === "Application" && typeof group.get("Exec") === "string", "DESKTOP_ENTRY_APPLICATION");
    return { path: entry.path, sha256: entry.sha256, bytes: entry.measuredBytes, exec: group.get("Exec"),
      startupWMClass: group.get("StartupWMClass"), originalBase64: entry.selectedOriginalBase64 };
  });
  need(entryObservations.some(x => x.startupWMClass === C.predecessor.appId), "DESKTOP_APP_ID");
  return { kind, appId: C.predecessor.appId, version: manifest.version, appRoot, asar: { path: asar.path, sha256: asar.sha256,
    bytes: asar.measuredBytes, ...asar.asar }, deliveredCli: delivered, desktopEntries: entryObservations, installedOrLaunched: false };
}

async function python(operation, fields = {}, name = null) {
  budget(readerDeadline, "READERS_DEADLINE");
  const number = ++state.specs;
  const file = path.join(PRIVATE, "reader-" + number + ".json");
  await writeJson(file, { operation, privateRoot: PRIVATE, ...fields }, "wx");
  const result = await command("/usr/bin/python3", ["-I", "-B", path.join(HERE, "archive-data.py"), file]);
  const value = strictJson(result.stdout);
  need(isObject(value) && value.schemaVersion === 1 && value.operation === operation, "READER_RESULT_SCHEMA");
  if (name) await evidence(name + ".json", value);
  budget(readerDeadline, "READERS_DEADLINE");
  return value;
}
async function toolsIdentity() {
  const pythonIdentity = await python("toolchain");
  const version = await command("/usr/bin/unsquashfs", ["-version"], { expectedExit: 1 });
  need(/^unsquashfs version 4\.6\.1(?:\s|$)/.test(decoder.decode(version.stdout)), "UNSQUASHFS_REVIEWED_VERSION");
  const rpm = await command("/usr/bin/rpm", ["--version"]);
  need(/^RPM version 4\.18\.2\s*$/.test(decoder.decode(rpm.stdout)), "RPM_REVIEWED_VERSION");
  const packages = await command("/usr/bin/dpkg-query", ["-W", "-f=" + "$" + "{Package}\\t" + "$" + "{Version}\\n",
    "libarchive-tools", "libarchive13t64", "squashfs-tools", "rpm", "python3"]);
  const records = [];
  for (const file of ["/usr/bin/python3", "/usr/bin/unsquashfs", "/usr/bin/rpm", "/usr/bin/dpkg-query"]) {
    const actual = await fs.realpath(file);
    need(actual.startsWith("/usr/bin/"), "SYSTEM_TOOL_LOCATION");
    const info = await fs.stat(actual);
    need(info.isFile() && (info.mode & 0o111) !== 0, "SYSTEM_TOOL_TYPE");
    records.push({ requested: file, actual, bytes: info.size, sha256: await hashFile(actual) });
  }
  state.toolchain = { node: process.version, platform: process.platform, architecture: process.arch,
    python: pythonIdentity, unsquashfsVersion: decoder.decode(version.stdout).split("\n")[0],
    unsquashfsVersionExit: { actual: version.record.exitCode, expectedFromReviewed461Source: 1 },
    rpmVersion: decoder.decode(rpm.stdout).trim(), debianPackageVersions: decoder.decode(packages.stdout), systemReaders: records };
  await evidence("system-reader-identities.json", state.toolchain);
  await python("self-check", {}, "reader-closed-input-controls");
}
async function inspectCli() {
  const value = await python("archive", { file: asset("cli-archive").file, role: "cli" }, "cli-archive-members");
  state.cli = cliPayload(value);
  await evidence("cli-delivered-identity.json", state.cli);
}
function debianControl(bytes) {
  const text = decoder.decode(bytes); const fields = new Map(); let previous = null;
  for (const line of text.split(/\r?\n/)) {
    if (line === "") continue;
    if (/^[ \t]/.test(line)) { need(previous, "DEBIAN_CONTROL_CONTINUATION"); fields.set(previous, fields.get(previous) + "\n" + line); continue; }
    const match = /^([A-Za-z0-9-]+): (.*)$/.exec(line);
    need(match && !fields.has(match[1]), "DEBIAN_CONTROL_GRAMMAR");
    previous = match[1]; fields.set(previous, match[2]);
  }
  need(fields.get("Version") === C.predecessor.version && fields.get("Architecture") === "amd64"
    && /^[a-z0-9][a-z0-9+.-]*$/.test(fields.get("Package") ?? ""), "DEBIAN_PACKAGE_IDENTITY");
  return { name: fields.get("Package"), version: fields.get("Version"), architecture: fields.get("Architecture") };
}
async function inspectDeb() {
  const extractRoot = path.join(PRIVATE, "debian-inner");
  const outer = await python("archive", { file: asset("desktop-deb").file, role: "debian-outer", extractRoot }, "debian-outer-members");
  const by = ordinaryMembers(outer);
  need(decoder.decode(selectedBytes(by.get("debian-binary"))) === "2.0\n", "DEBIAN_FORMAT_VERSION");
  const control = outer.members.find(x => /^control\.tar\.(gz|xz|zst|bz2)$/.test(x.path));
  const payload = outer.members.find(x => /^data\.tar\.(gz|xz|zst|bz2)$/.test(x.path));
  need(control && payload, "DEBIAN_INNER_ARCHIVES");
  for (const member of [control, payload]) {
    const file = path.join(extractRoot, member.path);
    need((await fs.stat(file)).size === member.measuredBytes && await hashFile(file) === member.sha256, "DEBIAN_INNER_BYTES");
  }
  const scripts = await python("archive", { file: path.join(extractRoot, control.path), role: "debian-control" }, "debian-control-and-scripts");
  const controls = ordinaryMembers(scripts), metadata = controls.get("control");
  need(metadata?.kind === "file", "DEBIAN_CONTROL_FILE");
  const packageIdentity = debianControl(selectedBytes(metadata));
  const files = await python("archive", { file: path.join(extractRoot, payload.path), role: "desktop" }, "debian-data-members");
  const identity = { ...desktopIdentity(files, "deb"), package: packageIdentity,
    scripts: scripts.members.filter(x => x.kind === "file").map(x => ({ path: x.path, mode: x.mode,
      bytes: x.measuredBytes, sha256: x.sha256, readAsText: true, executed: false })) };
  await evidence("debian-delivered-identity.json", identity); state.debian = briefIdentity(identity);
}
async function inspectRpm() {
  const file = asset("desktop-rpm").file;
  const format = "%{NAME}\n%{VERSION}\n%{RELEASE}\n%{ARCH}\n";
  const metadata = await command("/usr/bin/rpm", ["--noplugins", "-qp", "--queryformat", format, file]);
  const values = decoder.decode(metadata.stdout).trimEnd().split("\n");
  need(values.length === 4 && /^[a-zA-Z0-9][a-zA-Z0-9+._-]*$/.test(values[0])
    && values[1] === C.predecessor.version && /^[a-zA-Z0-9][a-zA-Z0-9._+~-]*$/.test(values[2])
    && values[3] === "x86_64", "RPM_PACKAGE_IDENTITY");
  const scripts = await command("/usr/bin/rpm", ["--noplugins", "-qp", "--scripts", "--triggerscripts", "--filetriggerscripts", file], { outputLimit: 1024 * 1024 });
  await evidence("rpm-package-scripts.json", {
    schemaVersion: 1, metadataQueryOriginal: decoder.decode(metadata.stdout),
    scriptsOriginal: decoder.decode(scripts.stdout), scriptsBytes: scripts.stdout.length,
    scriptsSha256: hash(scripts.stdout), packageInstalled: false, scriptsExecuted: false,
  });
  const inventory = await python("archive", { file, role: "desktop" }, "rpm-data-members");
  const identity = { ...desktopIdentity(inventory, "rpm"), package: { name: values[0], version: values[1], release: values[2], architecture: values[3] },
    scriptsReadOnly: true, scriptsBytes: scripts.stdout.length, scriptsSha256: hash(scripts.stdout) };
  await evidence("rpm-delivered-identity.json", identity); state.rpm = briefIdentity(identity);
}
function briefIdentity(identity) {
  const { asar, desktopEntries, launcher, ...rest } = identity;
  return { ...rest,
    asar: { path: asar.path, sha256: asar.sha256, bytes: asar.bytes, headerSha256: asar.headerSha256,
      packageSha256: asar.packageSha256, packageName: asar.package.name, packageVersion: asar.package.version,
      main: asar.main, mainBytes: asar.mainBytes, mainExecuted: false },
    desktopEntries: desktopEntries.map(({ originalBase64, ...entry }) => entry),
    ...(launcher ? { launcher: { status: launcher.status, reason: launcher.reason, sha256: launcher.sha256,
      bytes: launcher.bytes, originalPath: launcher.originalPath, inspectedRegularTarget: launcher.inspectedRegularTarget,
      executed: false, safe: null, originalEvidence: "appimage-static-launcher-assessment.json" } } : {}),
  };
}
function memberPath(value) {
  need(typeof value === "string" && value.length > 0 && !value.startsWith("/") && !/[\\\x00-\x1f\x7f]/.test(value)
    && !value.split("/").some(x => ["", ".", ".."].includes(x)), "CONTAINED_MEMBER_PATH");
  return value;
}
async function imageFile(image, offset, entry, asLauncher = false) {
  need(entry?.kind === "file", "IMAGE_SELECTION_NOT_REGULAR");
  const selected = memberPath(entry.path);
  const destination = path.join(PRIVATE, "image-file-" + (++state.imageReads));
  const result = await command("/usr/bin/unsquashfs", ["-cat", "-no-wildcards", "-no-progress", "-strict-errors",
    "-p", "1", "-mem", "64M", "-o", String(offset), image, selected],
    { outputFile: destination, outputLimit: entry.size });
  need(result.stdoutBytes === entry.size && (await fs.stat(destination)).size === entry.size, "IMAGE_SELECTED_SIZE");
  await fs.chmod(destination, entry.mode);
  try {
    const inspected = await python("file", {
      file: destination, role: "appimage-file", entry: asLauncher ? { ...entry, path: "AppRun" } : entry,
    });
    const measured = { ...entry, ...inspected.member, path: entry.path };
    return measured;
  } catch (error) {
    remember(error, "appimage-selected-read"); throw error;
  } finally { await fs.rm(destination, { force: true }); }
}
function launcherFinding(original, measured, desktopEntries) {
  const bytes = selectedBytes(measured);
  const snippets = [];
  const text = bytes.toString("utf8");
  let cursor = -1;
  while ((cursor = text.indexOf("--no-sandbox", cursor + 1)) >= 0 && snippets.length < 32) {
    snippets.push(text.slice(Math.max(0, cursor - 100), cursor + 160).replace(/[^\x20-\x7e\n\r\t]/g, "."));
  }
  const observation = { status: "UNRESOLVED", reason: "STATIC_LAUNCHER_BEHAVIOR_NOT_ESTABLISHED",
    originalPath: original.path, originalKind: original.kind,
    originalLink: original.link ?? null, inspectedRegularTarget: measured.path,
    sha256: measured.sha256, bytes: measured.measuredBytes, mode: measured.mode, originalBase64: measured.selectedOriginalBase64,
    elf: measured.elf ?? null, sandboxArgumentContexts: snippets,
    desktopEntryArguments: desktopEntries.map(x => ({ path: x.path, exec: x.exec, sha256: x.sha256 })),
    executed: false, safe: null };
  // This deliberately narrow grammar establishes only a direct, unconditional exec.
  // Any shell setup with commands, branches, expansion, or a binary launcher remains UNRESOLVED.
  if (bytes.every(x => x === 9 || x === 10 || x === 13 || (x >= 32 && x <= 126))) {
    const active = text.split(/\r?\n/).filter(line => line.trim() && !line.trimStart().startsWith("#"));
    if (active.length === 1) {
      const match = /^exec[ \t]+(?:"(?:\$APPDIR|\$\{APPDIR\})\/ai\.hugr\.orchestra"|"\$HERE\/ai\.hugr\.orchestra"|"[A-Za-z0-9_./ -]*ai\.hugr\.orchestra"|[A-Za-z0-9_./-]*ai\.hugr\.orchestra)[ \t]+(?:"--no-sandbox"|'--no-sandbox'|--no-sandbox)(?:[ \t]+"\$@")?[ \t]*$/.exec(active[0]);
      if (match) Object.assign(observation, {
        status: "BLOCKER", reason: "UNCONDITIONAL_DIRECT_ELECTRON_EXEC_INCLUDES_NO_SANDBOX",
        provenOriginalStatement: active[0],
      });
    }
  }
  return observation;
}
async function inspectAppImage() {
  const file = asset("desktop-appimage").file;
  const header = await python("image-header", { file }, "appimage-independent-offset");
  const listing = path.join(PRIVATE, "appimage-members.txt");
  await command("/usr/bin/unsquashfs", ["-lln", "-UTC", "-no-progress", "-strict-errors",
    "-o", String(header.filesystemOffset), file], { outputFile: listing, outputLimit: 16 * 1024 * 1024 });
  const inventory = await python("squash-inventory", { listing }, "appimage-closed-inventory");
  const members = ordinaryMembers(inventory);
  const original = members.get("AppRun");
  need(original && ["file", "symlink", "hardlink"].includes(original.kind), "APPIMAGE_LAUNCHER");
  const launcherEntry = original.kind === "file" ? original : members.get(original.resolvedTarget);
  need(launcherEntry?.kind === "file", "APPIMAGE_LAUNCHER_TARGET");
  const manifestEntries = [...members.values()].filter(x => x.kind === "file" && (x.path === "resources/cli/manifest.json" || x.path.endsWith("/resources/cli/manifest.json")));
  need(manifestEntries.length === 1, "APPIMAGE_MANIFEST_UNIQUE");
  const manifestEntry = manifestEntries[0];
  const manifestMeasured = await imageFile(file, header.filesystemOffset, manifestEntry);
  const manifest = cliManifest(manifestMeasured);
  const appRoot = manifestEntry.path.slice(0, -"resources/cli/manifest.json".length);
  const selected = new Set([launcherEntry.path, manifestEntry.path, appRoot + "resources/app.asar", appRoot + C.predecessor.appId,
    ...manifest.artifacts.map(x => appRoot + "resources/cli/" + x.file),
    ...[...members.values()].filter(x => x.kind === "file" && x.path.endsWith(".desktop")).map(x => x.path)]);
  need(selected.size >= 5 && selected.size <= 32, "APPIMAGE_SELECTION_BOUND");
  const measured = new Map([[manifestEntry.path, manifestMeasured]]);
  for (const name of selected) {
    if (measured.has(name)) continue;
    const entry = members.get(name); need(entry?.kind === "file", "APPIMAGE_SELECTION_CLOSED");
    measured.set(name, await imageFile(file, header.filesystemOffset, entry, name === launcherEntry.path));
  }
  const delivered = { ...inventory, members: inventory.members.map(member => measured.get(member.path) ?? member) };
  const identity = desktopIdentity(delivered, "AppImage");
  const finding = launcherFinding(original, measured.get(launcherEntry.path), identity.desktopEntries);
  const appimage = { ...identity, independentFilesystemOffset: header.filesystemOffset,
    inventoryMembers: inventory.memberCount, individuallyReadMembers: [...measured.keys()],
    membershipValidatedBeforeReads: true, selectedBytesMeasured: true, allIndividualMemberBytesClaimed: false,
    launcher: finding, imageOrExtractedAppExecuted: false, mounted: false };
  await evidence("appimage-selected-members.json", { schemaVersion: 1, members: [...measured.values()], selectedCount: measured.size });
  await evidence("appimage-static-launcher-assessment.json", finding);
  await evidence("appimage-delivered-identity.json", appimage); state.appimage = briefIdentity(appimage);
  await fs.writeFile(path.join(EVIDENCE, "original-public", "AppRun.original"), selectedBytes(measured.get(launcherEntry.path)), { flag: "wx", mode: 0o600 });
}
async function inspectData() {
  state.readersStarted = Date.now(); readerDeadline = state.readersStarted + C.limits.readersMs;
  state.readerDeadline = readerDeadline; state.specs = 0; state.imageReads = 0; await save();
  await toolsIdentity();
  await schemas();
  await inspectCli();
  await inspectDeb();
  await inspectRpm();
  await inspectAppImage();
  budget(readerDeadline, "READERS_DEADLINE");
  state.readersElapsedMs = Date.now() - state.readersStarted;
  state.inspectionComplete = true;
  state.compatibility = {
    launcher: state.appimage.launcher.status, reason: state.appimage.launcher.reason,
    supportsProposedLifecyclePair: "UNRATIFIED",
    full90BStatus: "NOT_RUN_NOT_RATIFIED",
    fourFutureCellsAssumedSupportable: false,
    transportAndDataValidation: "COMPLETE",
  };
  await save();
}

async function environmentPaths() {
  need(/^[1-9][0-9]*$/.test(process.env.GITHUB_RUN_ID ?? "") && /^[1-9][0-9]*$/.test(process.env.GITHUB_RUN_ATTEMPT ?? ""), "RUN_PATH_IDENTITY");
  const runner = await fs.realpath(process.env.RUNNER_TEMP);
  const expected = path.join(runner, "modular-predecessor-inspect-" + process.env.GITHUB_RUN_ID + "-" + process.env.GITHUB_RUN_ATTEMPT);
  need(TOP === expected && HERE === path.join(expected, "helpers"), "OWNED_TEMP_LOCATION");
  const checkout = await fs.realpath(process.env.GITHUB_WORKSPACE);
  need(!within(TOP, checkout) && !within(checkout, TOP), "TEMP_CHECKOUT_SEPARATION");
  for (const directory of [TOP, HERE, EVIDENCE]) {
    const info = await fs.lstat(directory);
    need(info.isDirectory() && !info.isSymbolicLink() && (info.mode & 0o777) === 0o700
      && await fs.realpath(directory) === directory, "TEMP_DIRECTORY_IDENTITY");
  }
  return { q: process.env.GITHUB_SHA, run: Number(process.env.GITHUB_RUN_ID),
    attempt: Number(process.env.GITHUB_RUN_ATTEMPT), configSha256: hash(configBytes) };
}
async function owner(expected) {
  const marker = path.join(TOP, "ownership.json");
  const identity = strictJson(await fs.readFile(marker));
  need(identity.q === expected.q && identity.run === expected.run && identity.attempt === expected.attempt
    && identity.configSha256 === expected.configSha256, "TEMP_OWNER_MISMATCH");
}
async function evidenceBound() {
  let total = 0, files = 0;
  async function walk(directory) {
    for (const name of await fs.readdir(directory)) {
      const file = path.join(directory, name), info = await fs.lstat(file);
      need(!info.isSymbolicLink(), "EVIDENCE_LINK");
      if (info.isDirectory()) await walk(file);
      else {
        need(info.isFile() && (info.mode & 0o111) === 0, "EVIDENCE_FILE_TYPE");
        total += info.size; files++;
        need(total <= C.limits.evidenceBytes && files <= 256, "EVIDENCE_SIZE");
      }
    }
  }
  await walk(EVIDENCE); return { bytes: total, files, limitBytes: C.limits.evidenceBytes };
}
async function retainHelpers() {
  const destination = path.join(EVIDENCE, "helpers");
  if (!await exists(destination)) await fs.mkdir(destination, { mode: 0o700 });
  for (const name of ["inspect.mjs", "archive-data.py", "config.json"]) {
    const bytes = await fs.readFile(path.join(HERE, name));
    const output = path.join(destination, name);
    if (await exists(output)) need((await fs.readFile(output)).equals(bytes), "RETAINED_HELPER_CHANGED");
    else await fs.writeFile(output, bytes, { mode: 0o600, flag: "wx" });
  }
}
async function cleanup() {
  const expected = await environmentPaths(); await owner(expected);
  readerDeadline = null; // Mandatory teardown still runs after a failed reader deadline.
  state.cleanupAttempts ??= [];
  const record = { started: new Date().toISOString(), processesRemoved: false, privatePayloadsRemoved: false, trackedCheckoutUnchanged: false };
  state.cleanupAttempts.push(record); await save();
  for (const processRecord of state.commands) {
    if (!processRecord.birth || processRecord.gone) continue;
    try { await killOwned(processRecord); }
    catch (error) { remember(error, "cleanup-process"); }
  }
  record.processesRemoved = state.commands.every(x => !x.birth || x.gone);
  try {
    if (await exists(PRIVATE)) {
      const info = await fs.lstat(PRIVATE);
      need(info.isDirectory() && !info.isSymbolicLink() && (info.mode & 0o777) === 0o700
        && await fs.realpath(PRIVATE) === PRIVATE, "PRIVATE_CLEANUP_IDENTITY");
      await fs.rm(PRIVATE, { recursive: true, force: false, maxRetries: 0 });
    }
    need(!await exists(PRIVATE), "PRIVATE_PAYLOADS_REMAIN"); record.privatePayloadsRemoved = true;
  } catch (error) { remember(error, "cleanup-private-payloads"); }
  try {
    state.trackedAfter = await verifyTracked();
    if (state.trackedBefore) need(state.trackedAfter.treeListingSha256 === state.trackedBefore.treeListingSha256
      && state.trackedAfter.trackedEntries === state.trackedBefore.trackedEntries, "TRACKED_BASELINE_CHANGED");
    record.trackedCheckoutUnchanged = true;
  } catch (error) { remember(error, "cleanup-tracked-checkout"); }
  try {
    const actual = await bindHelpers();
    if (state.helperBinding) need(JSON.stringify(actual) === JSON.stringify(state.helperBinding), "HELPER_BINDING_CHANGED");
    record.helpersUnchanged = true; await retainHelpers();
  } catch (error) { remember(error, "cleanup-helpers"); }
  record.finished = new Date().toISOString();
  if (Number.isSafeInteger(state.readersStarted) && Number.isSafeInteger(state.readerDeadline)) {
    const now = Date.now();
    state.readersIncludingCleanupMs = now - state.readersStarted;
    record.readerElapsedMs = state.readersIncludingCleanupMs;
    record.readerDeadlineExceeded = now >= state.readerDeadline;
    if (record.readerDeadlineExceeded) {
      const error = new Error("READERS_DEADLINE"); error.inspectionCode = "READERS_DEADLINE";
      remember(error, "cleanup-reader-budget");
    }
  }
  state.cleanupComplete = record.processesRemoved && record.privatePayloadsRemoved && record.trackedCheckoutUnchanged && record.helpersUnchanged === true;
  if (!state.cleanupComplete) {
    const error = new Error("CLEANUP_INCOMPLETE"); error.inspectionCode = "CLEANUP_INCOMPLETE"; remember(error, "cleanup");
  }
  state.status = !state.failure && state.inspectionComplete && state.cleanupComplete ? "INSPECTION_COMPLETE" : "FAILED";
  await save();
  await writeJson(path.join(EVIDENCE, "inspection-receipt.json"), state);
  try {
    state.evidenceSize = await evidenceBound();
  } catch (error) {
    remember(error, "evidence-bound"); state.status = "FAILED"; await save();
    await writeJson(path.join(EVIDENCE, "inspection-receipt.json"), state);
    throw error;
  }
  await save();
}
async function run() {
  const expected = await environmentPaths();
  need(/^[a-f0-9]{40}$/.test(expected.q ?? ""), "INITIAL_Q");
  need(!await exists(STATE) && !await exists(path.join(TOP, "ownership.json")) && !await exists(PRIVATE), "FRESH_INSPECTION_STATE");
  state = {
    schemaVersion: 1, kind: "predecessor-artifact-data-inspection", status: "RUNNING", started: new Date().toISOString(),
    identity: { q: expected.q, run: expected.run, attempt: expected.attempt }, configSha256: expected.configSha256,
    failures: [], commands: [], sourceProductExecuted: false, inspectedAssetsExecuted: false,
    supportsProposedLifecyclePair: "UNRATIFIED", full90BStatus: "NOT_RUN_NOT_RATIFIED",
    budgets: C.limits, nonClaims: C.nonClaims, phase: "source-admission",
  };
  await writeJson(path.join(TOP, "ownership.json"), expected, "wx");
  await save();
  await fs.mkdir(PRIVATE, { mode: 0o700 });
  try {
    await admitLocal();
    state.phase = "original-public-metadata"; await save(); await metadata();
    state.phase = "twelve-original-assets"; await save(); await acquisition();
    state.phase = "independent-data-readers"; await save(); await inspectData();
    budget(state.readerDeadline, "READERS_DEADLINE");
  } catch (error) {
    remember(error, state.phase);
  } finally {
    state.phase = "mandatory-cleanup";
    try { await cleanup(); } catch (error) { remember(error, "mandatory-cleanup"); }
    if (state.inspectionComplete && Date.now() >= state.readerDeadline) {
      const error = new Error("READERS_DEADLINE"); error.inspectionCode = "READERS_DEADLINE"; remember(error, "verdict-after-cleanup");
    }
    state.readersIncludingCleanupMs = state.readersStarted ? Date.now() - state.readersStarted : null;
    state.finished = new Date().toISOString();
    state.status = !state.failure && state.inspectionComplete && state.cleanupComplete ? "INSPECTION_COMPLETE" : "FAILED";
    await save(); await writeJson(path.join(EVIDENCE, "inspection-receipt.json"), state);
  }
  if (state.failure || !state.inspectionComplete || !state.cleanupComplete) process.exitCode = 1;
  console.log(JSON.stringify({ status: state.status, assetsVerified: state.acquired?.length ?? 0,
    launcher: state.compatibility?.launcher ?? "NOT_INSPECTED", supportsProposedLifecyclePair: "UNRATIFIED",
    failure: state.failure?.code ?? null }));
}
async function loadState() {
  const expected = await environmentPaths(); await owner(expected);
  state = strictJson(await fs.readFile(STATE));
  need(state.schemaVersion === 1 && state.kind === "predecessor-artifact-data-inspection" && state.configSha256 === expected.configSha256
    && state.identity?.q === expected.q && state.identity?.run === expected.run && state.identity?.attempt === expected.attempt
    && Array.isArray(state.commands) && Array.isArray(state.failures), "STATE_IDENTITY");
  commandNumber = Math.max(0, ...state.commands.map(x => x.number));
}

// Public log transport is a fixed, explicitly partial view of the already-uploaded artifact.
// It never exports command streams, environment values, signed storage URLs, or arbitrary files.
const PUBLIC_TRANSPORT = Object.freeze({
  prefix: "MODULAR_PREDECESSOR_PUBLIC_V1",
  wireBytes: 4 * 1024 * 1024,
  payloadBytes: 2 * 1024 * 1024,
  frameBytes: 6144,
  lineBytes: 12000,
  envelopeBytes: 65536,
  jsonReadBytes: 16 * 1024 * 1024,
  totalJsonReadBytes: 32 * 1024 * 1024,
  launcherTextBytes: 65536,
});
const PUBLIC_MEMBERS = Object.freeze([
  { source: "inspection-receipt.json", target: "inspection-receipt.public.json", kind: "inspection", limit: 524288 },
  { source: "original-schema-associations.json", target: "original-schema-associations.json", kind: "exact-json", limit: 262144 },
  { source: "cli-delivered-identity.json", target: "cli-delivered-identity.json", kind: "exact-json", limit: 262144 },
  { source: "debian-delivered-identity.json", target: "debian-delivered-identity.public.json", kind: "desktop", limit: 262144 },
  { source: "rpm-delivered-identity.json", target: "rpm-delivered-identity.public.json", kind: "desktop", limit: 262144 },
  { source: "appimage-delivered-identity.json", target: "appimage-delivered-identity.public.json", kind: "desktop", limit: 262144 },
  { source: "appimage-static-launcher-assessment.json", target: "appimage-static-launcher-assessment.public.json", kind: "launcher", limit: 131072 },
  { source: "twelve-asset-measurements.json", target: "twelve-asset-measurements.json", kind: "exact-json", limit: 262144 },
  { source: "original-public-metadata.json", target: "original-public-metadata.json", kind: "exact-json", limit: 262144 },
  { source: "original-public/cli-validation.original", target: "cli-validation.public.json", kind: "validation", limit: 262144 },
  { source: "original-public/desktop-validation.original", target: "desktop-validation.public.json", kind: "validation", limit: 262144 },
  { source: "original-public/cli-models-manifest.original", target: "cli-models-manifest.public.json", kind: "models", limit: 32768 },
  { source: "original-public/desktop-models-manifest.original", target: "desktop-models-manifest.public.json", kind: "models", limit: 32768 },
  { source: "original-public/cli-checksums.original", target: "cli-checksums.original", kind: "checksums", limit: 32768 },
  { source: "original-public/desktop-checksums.original", target: "desktop-checksums.original", kind: "checksums", limit: 32768 },
  { source: "original-public/AppRun.original", target: "AppRun.original", kind: "launcher-text", limit: 65536 },
]);
function publicPick(value, keys) {
  need(isObject(value), "PUBLIC_PROJECTION_OBJECT");
  return Object.fromEntries(keys.filter(key => Object.hasOwn(value, key)).map(key => [key, value[key]]));
}
function publicFailure(value) {
  if (value === undefined || value === null) return null;
  need(isObject(value) && /^[A-Z][A-Z0-9_]{1,100}$/.test(value.code)
    && /^[a-z0-9-]{1,80}$/.test(value.phase) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value.time),
    "PUBLIC_FAILURE_NORMALIZATION");
  return publicPick(value, ["code", "phase", "time"]);
}
function publicLauncher(value) {
  const out = publicPick(value, ["status", "reason", "originalPath", "originalKind", "originalLink",
    "inspectedRegularTarget", "sha256", "bytes", "mode", "sandboxArgumentContexts", "desktopEntryArguments",
    "provenOriginalStatement", "executed", "safe"]);
  if (value.elf) out.elf = publicPick(value.elf, ["class", "data", "type", "machine", "headerHex"]);
  return out;
}
function publicDesktop(value) {
  const out = publicPick(value, ["kind", "appId", "version", "appRoot", "installedOrLaunched",
    "scriptsReadOnly", "scriptsBytes", "scriptsSha256", "independentFilesystemOffset", "inventoryMembers",
    "individuallyReadMembers", "membershipValidatedBeforeReads", "selectedBytesMeasured",
    "allIndividualMemberBytesClaimed", "imageOrExtractedAppExecuted", "mounted"]);
  if (value.package) out.package = publicPick(value.package, ["name", "version", "release", "architecture"]);
  need(Array.isArray(value.deliveredCli) && Array.isArray(value.desktopEntries), "PUBLIC_DESKTOP_ARRAYS");
  out.deliveredCli = value.deliveredCli.map(x => publicPick(x, ["target", "file", "bytes", "sha256", "mode"]));
  out.desktopEntries = value.desktopEntries.map(x => publicPick(x, ["path", "sha256", "bytes", "exec", "startupWMClass"]));
  if (value.scripts) {
    need(Array.isArray(value.scripts), "PUBLIC_SCRIPT_METADATA");
    out.scripts = value.scripts.map(x => publicPick(x, ["path", "mode", "bytes", "sha256", "readAsText", "executed"]));
  }
  if (value.asar) {
    out.asar = publicPick(value.asar, ["path", "sha256", "bytes", "headerBytes", "headerSha256", "jsonSha256",
      "entryCount", "packageSha256", "packageBytes", "main", "mainBytes", "mainExecuted"]);
    if (value.asar.package) out.asar.package = publicPick(value.asar.package, ["name", "version", "desktopName", "main"]);
  }
  if (value.launcher) out.launcher = publicLauncher(value.launcher);
  return out;
}
function publicInspection(value) {
  need(value.schemaVersion === 1 && value.kind === "predecessor-artifact-data-inspection"
    && value.configSha256 === state.configSha256 && value.identity?.q === state.identity.q
    && value.identity?.run === state.identity.run && value.identity?.attempt === state.identity.attempt, "PUBLIC_RECEIPT_IDENTITY");
  const out = publicPick(value, ["schemaVersion", "kind", "status", "phase", "started", "finished",
    "configSha256", "sourceProductExecuted", "inspectedAssetsExecuted", "supportsProposedLifecyclePair",
    "full90BStatus", "inspectionComplete", "cleanupComplete", "metadataStarted", "acquisitionStarted",
    "readersStarted", "readerDeadline", "readersElapsedMs", "readersIncludingCleanupMs", "specs", "imageReads"]);
  out.identity = publicPick(value.identity, ["repository", "repositoryId", "q", "qTree", "p", "pTree", "base",
    "freeze", "ref", "event", "eventAfter", "run", "attempt", "job", "workflow", "workflowSha", "qParents"]);
  need(JSON.stringify(value.budgets) === JSON.stringify(C.limits), "PUBLIC_RECEIPT_LIMITS");
  out.budgets = value.budgets;
  out.failure = publicFailure(value.failure);
  need(Array.isArray(value.failures) && value.failures.length <= 1024, "PUBLIC_FAILURE_COUNT");
  out.failures = value.failures.map(publicFailure);
  out.compatibility = value.compatibility ? publicPick(value.compatibility, ["launcher", "reason",
    "supportsProposedLifecyclePair", "full90BStatus", "fourFutureCellsAssumedSupportable", "transportAndDataValidation"]) : null;
  if (value.metadata) out.metadata = publicPick(value.metadata, ["elapsedMs", "limitMs", "actualRunBound", "completePagination"]);
  if (value.acquisition) out.acquisition = publicPick(value.acquisition, ["elapsedMs", "limitMs", "totalBytes", "wholeDeadlineNotReset"]);
  out.verifiedAssetCount = Array.isArray(value.acquired) ? value.acquired.length : 0;
  out.dataSectionsPresent = Object.fromEntries(["schemas", "cli", "debian", "rpm", "appimage"].map(key => [key, isObject(value[key])]));
  for (const key of ["trackedBefore", "trackedAfter"]) {
    if (value[key]) out[key] = publicPick(value[key], ["head", "trackedEntries", "treeListingSha256", "unchanged"]);
  }
  if (value.helperBinding) {
    out.helperBinding = publicPick(value.helperBinding, ["workflow", "workflowBlob", "workflowSha256"]);
    need(Array.isArray(value.helperBinding.files), "PUBLIC_HELPER_BINDINGS");
    out.helperBinding.files = value.helperBinding.files.map(x => publicPick(x,
      ["name", "bytes", "sha256", "gitBlob", "chunks", "copiedFromActualWorkflow"]));
  }
  out.sourcePins = Array.isArray(value.sourcePins) ? value.sourcePins.map(x =>
    publicPick(x, ["path", "ref", "blob", "sha256", "bytes", "verified", "executed"])) : [];
  need(Array.isArray(value.commands) && value.commands.length <= 2048, "PUBLIC_COMMAND_COUNT");
  out.commandResults = value.commands.map(x => publicPick(x,
    ["number", "executable", "phase", "started", "individualLimitMs", "exited", "exitCode", "expectedExitCode",
      "signal", "elapsedMs", "stdoutBytes", "stderrBytes", "gone", "stderrDiagnosticTruncated"]));
  out.cleanupAttempts = Array.isArray(value.cleanupAttempts) ? value.cleanupAttempts.map(x => publicPick(x,
    ["started", "finished", "processesRemoved", "privatePayloadsRemoved", "trackedCheckoutUnchanged",
      "helpersUnchanged", "readerElapsedMs", "readerDeadlineExceeded"])) : [];
  out.projectionOmissions = ["Command argv", "Command stdout/stderr content", "Environment values",
    "Unlisted receipt fields", "Duplicated payload/launcher data"];
  out.scope = "Explicit public projection; not the complete original inspection receipt.";
  return out;
}
function publicValidation(value) {
  const out = publicPick(value, ["schemaVersion", "version", "sourceSha", "cliRunId", "desktopRunId",
    "qualificationRunId", "modelsSnapshotSha256"]);
  out.validation = publicPick(value.validation, ["result", "appVersion", "cliVersion"]);
  need(Array.isArray(value.files), "PUBLIC_VALIDATION_FILES");
  out.files = value.files.map(x => publicPick(x, ["path", "size", "sha256"]));
  return out;
}
function transportProjection(kind, value) {
  if (kind === "inspection") return publicInspection(value);
  if (kind === "desktop") return publicDesktop(value);
  if (kind === "launcher") return publicLauncher(value);
  if (kind === "validation") return publicValidation(value);
  if (kind === "models") return publicPick(value,
    ["schemaVersion", "sourceSha", "version", "lockfileSha256", "bunVersion", "modelsSnapshotSha256"]);
  need(false, "PUBLIC_PROJECTION_KIND");
}
async function transportSource(relative) {
  const file = path.join(EVIDENCE, relative);
  need(within(file, EVIDENCE), "PUBLIC_SOURCE_LOCATION");
  if (!await exists(file)) return null;
  const before = await fs.lstat(file, { bigint: true });
  need(before.isFile() && !before.isSymbolicLink() && before.nlink === 1n
    && before.size >= 0n && before.size <= BigInt(C.limits.evidenceBytes)
    && await fs.realpath(file) === file, "PUBLIC_SOURCE_FILE");
  const bytes = Number(before.size), sha256 = createHash("sha256");
  const git = createHash("sha1").update("blob " + bytes + "\0");
  let measured = 0;
  for await (const chunk of createReadStream(file)) {
    measured += chunk.length; need(measured <= bytes, "PUBLIC_SOURCE_CHANGED"); sha256.update(chunk); git.update(chunk);
  }
  const after = await fs.lstat(file, { bigint: true });
  need(measured === bytes && before.dev === after.dev && before.ino === after.ino && before.mode === after.mode
    && before.nlink === after.nlink && before.size === after.size && before.mtimeNs === after.mtimeNs
    && before.ctimeNs === after.ctimeNs, "PUBLIC_SOURCE_CHANGED");
  return { file, original: { bytes, sha256: sha256.digest("hex"), gitBlob: git.digest("hex") } };
}
function originalArtifactOutput() {
  const rawId = process.env.INSPECTION_PUBLIC_ARTIFACT_ID ?? "";
  const digest = process.env.INSPECTION_PUBLIC_ARTIFACT_DIGEST ?? "";
  const url = process.env.INSPECTION_PUBLIC_ARTIFACT_URL ?? "";
  const validId = /^[1-9][0-9]*$/.test(rawId) && Number.isSafeInteger(Number(rawId));
  const expectedUrl = "https://github.com/" + C.repository + "/actions/runs/" + state.identity.run + "/artifacts/" + rawId;
  const available = validId && SHA256.test(digest) && url === expectedUrl;
  return { available, name: "predecessor-inspection-" + state.identity.run + "-" + state.identity.attempt,
    ...(available ? { id: Number(rawId), sha256: digest, url, authority: "Actual actions/upload-artifact step outputs" }
      : { reason: "UPLOAD_OUTPUTS_UNAVAILABLE_OR_INVALID" }),
    primary: true, entireArtifactExportedInLog: false };
}
async function emitPublicTransport() {
  await evidenceBound();
  const members = [], payloads = [];
  let rawBytes = 0, readBytes = 0;
  let launcherReview = "UNRESOLVED_ORIGINAL_NOT_TRANSPORTED";
  for (let slot = 0; slot < PUBLIC_MEMBERS.length; slot++) {
    const spec = PUBLIC_MEMBERS[slot], source = await transportSource(spec.source);
    const member = { slot, sourcePath: spec.source, transportPath: spec.target, policy: spec.kind,
      memberPayloadLimit: spec.limit, original: source?.original ?? null, status: "MISSING_SOURCE",
      originalTransportedCompletely: false, payload: null };
    members.push(member);
    if (!source) continue;
    member.status = "OMITTED_SOURCE_READ_LIMIT";
    const sourceLimit = spec.kind === "launcher-text" ? PUBLIC_TRANSPORT.launcherTextBytes : PUBLIC_TRANSPORT.jsonReadBytes;
    if (source.original.bytes > sourceLimit || readBytes + source.original.bytes > PUBLIC_TRANSPORT.totalJsonReadBytes) {
      if (spec.kind === "launcher-text") member.status = "OMITTED_LARGE_LAUNCHER_ARTIFACT_ONLY";
      continue;
    }
    readBytes += source.original.bytes;
    const original = await fs.readFile(source.file);
    need(original.length === source.original.bytes && hash(original) === source.original.sha256
      && blob(original) === source.original.gitBlob, "PUBLIC_SOURCE_CHANGED_AFTER_HASH");
    let payload = original;
    if (spec.kind === "launcher-text") {
      let text = null;
      try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(original); } catch {}
      const eligible = text !== null && Buffer.from(text, "utf8").equals(original) && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text);
      if (!eligible) { member.status = "OMITTED_BINARY_OR_NON_TEXT_LAUNCHER_ARTIFACT_ONLY"; continue; }
    } else if (spec.kind === "checksums") {
      checksumTable(original);
    } else if (spec.kind === "exact-json") {
      strictJson(original);
    } else {
      const projected = transportProjection(spec.kind, strictJson(original));
      payload = Buffer.from(JSON.stringify({
        schemaVersion: 1, scope: "PUBLIC_PROJECTION_ONLY", sourcePath: spec.source, source: source.original,
        completeOriginal: false, rawCommandStreamsExported: false, data: projected,
      }, null, 2) + "\n");
    }
    if (payload.length > spec.limit) { member.status = "OMITTED_MEMBER_PAYLOAD_LIMIT"; continue; }
    if (rawBytes + payload.length > PUBLIC_TRANSPORT.payloadBytes) { member.status = "OMITTED_AGGREGATE_PAYLOAD_LIMIT"; continue; }
    const exact = ["exact-json", "checksums", "launcher-text"].includes(spec.kind);
    member.status = exact ? "INCLUDED_COMPLETE_ORIGINAL" : "INCLUDED_COMPLETE_PUBLIC_PROJECTION";
    member.originalTransportedCompletely = exact;
    member.payload = { bytes: payload.length, sha256: hash(payload), gitBlob: blob(payload),
      parts: Math.max(1, Math.ceil(payload.length / PUBLIC_TRANSPORT.frameBytes)) };
    payloads.push({ slot, bytes: payload }); rawBytes += payload.length;
    if (spec.kind === "launcher-text") launcherReview = "COMPLETE_SMALL_TEXT_AVAILABLE_FOR_REVIEW";
  }
  const artifact = originalArtifactOutput();
  const envelope = {
    schemaVersion: 1, protocol: PUBLIC_TRANSPORT.prefix, scope: "FIXED_PARTIAL_PUBLIC_SUBSET",
    expectedRepository: C.repository, expectedProduct: { p: C.product, tree: C.productTree, base: C.base, freeze: C.freeze },
    observedSource: publicPick(state.identity, ["repository", "repositoryId", "q", "qTree", "p", "pTree", "base", "freeze", "ref", "event", "eventAfter",
      "run", "attempt", "job", "workflow", "workflowSha"]),
    sourceAdmissionComplete: state.metadata?.actualRunBound === true && state.trackedBefore?.unchanged === true,
    originalInspectionStatus: state.status, originalPhase: state.phase, originalFirstFailure: publicFailure(state.failure),
    originalCleanupComplete: state.cleanupComplete === true, artifact,
    orderedMembers: members, allowedMemberCount: PUBLIC_MEMBERS.length, includedMemberCount: payloads.length,
    payloadBytes: rawBytes, limits: PUBLIC_TRANSPORT,
    launcherReviewFromThisTransport: launcherReview,
    binaryOrLargeLauncherPolicy: "Original artifact and exact source hash remain authoritative; transport review is UNRESOLVED when complete small text is omitted.",
    full90BStatus: "NOT_RUN_NOT_RATIFIED", supportsProposedLifecyclePair: "UNRATIFIED",
    limitsOfClaim: [
      "A complete transport footer describes only this declared subset, never a complete artifact export or an inspection pass.",
      "Source statuses, normalized first failure and cleanup are preserved even when the inspection failed.",
      "Every projection is labelled and bound to the original file bytes, SHA256 and Git blob; omitted fields are not claimed as reviewed.",
      "Missing or oversized members remain explicitly omitted. No file is truncated and called complete.",
      "No root review of streams, original files or other artifact members is asserted by this transport.",
      "Only fixed public evidence paths are readable here; command streams, environment dumps and signed storage URLs are excluded.",
    ],
  };
  const envelopeBytes = Buffer.from(JSON.stringify(envelope, null, 2) + "\n");
  need(envelopeBytes.length <= PUBLIC_TRANSPORT.envelopeBytes, "PUBLIC_ENVELOPE_LIMIT");
  const streams = [{ stream: "envelope", slot: null, bytes: envelopeBytes },
    ...payloads.map(x => ({ stream: "member", slot: x.slot, bytes: x.bytes }))];
  const totalFrames = streams.reduce((sum, item) => sum + Math.max(1, Math.ceil(item.bytes.length / PUBLIC_TRANSPORT.frameBytes)), 0);
  const header = {
    schemaVersion: 1, protocol: PUBLIC_TRANSPORT.prefix, encoding: "base64", sourceQ: state.identity.q,
    run: state.identity.run, attempt: state.identity.attempt, scope: "FIXED_PARTIAL_PUBLIC_SUBSET",
    envelope: { bytes: envelopeBytes.length, sha256: hash(envelopeBytes), gitBlob: blob(envelopeBytes),
      parts: Math.max(1, Math.ceil(envelopeBytes.length / PUBLIC_TRANSPORT.frameBytes)) },
    streamOrder: ["envelope", ...payloads.map(x => x.slot)], totalFrames,
    maximumWireBytesIncludingHeaderFramesFooter: PUBLIC_TRANSPORT.wireBytes,
  };
  const lines = [PUBLIC_TRANSPORT.prefix + " BEGIN " + JSON.stringify(header) + "\n"];
  let sequence = 0;
  for (const item of streams) {
    const parts = Math.max(1, Math.ceil(item.bytes.length / PUBLIC_TRANSPORT.frameBytes));
    for (let part = 0; part < parts; part++) {
      const offset = part * PUBLIC_TRANSPORT.frameBytes;
      const chunk = item.bytes.subarray(offset, Math.min(item.bytes.length, offset + PUBLIC_TRANSPORT.frameBytes));
      const frame = { sequence: sequence++, totalFrames, stream: item.stream, slot: item.slot, part, parts, offset,
        bytes: chunk.length, sha256: hash(chunk), gitBlob: blob(chunk), base64: chunk.toString("base64") };
      lines.push(PUBLIC_TRANSPORT.prefix + " DATA " + JSON.stringify(frame) + "\n");
    }
  }
  need(sequence === totalFrames, "PUBLIC_FRAME_COUNT");
  const body = Buffer.from(lines.join(""));
  const footer = {
    schemaVersion: 1, protocol: PUBLIC_TRANSPORT.prefix, transport: "COMPLETE_FOR_DECLARED_SUBSET",
    bodyHashScope: "Exact UTF8 BEGIN and DATA lines including LF; END is excluded from its own hash.",
    bodyBytes: body.length, bodySha256: hash(body), bodyGitBlob: blob(body), totalFrames,
    allowedMembers: PUBLIC_MEMBERS.length, includedMembers: payloads.length, payloadBytes: rawBytes,
    envelopeSha256: hash(envelopeBytes), originalInspectionStatus: state.status,
    sourceQ: state.identity.q, run: state.identity.run, attempt: state.identity.attempt,
    supportsProposedLifecyclePair: "UNRATIFIED", wireBytes: 0,
  };
  let footerLine = "";
  for (let i = 0; i < 8; i++) {
    footerLine = PUBLIC_TRANSPORT.prefix + " END " + JSON.stringify(footer) + "\n";
    const size = body.length + Buffer.byteLength(footerLine);
    if (size === footer.wireBytes) break;
    footer.wireBytes = size;
  }
  need(body.length + Buffer.byteLength(footerLine) === footer.wireBytes
    && footer.wireBytes <= PUBLIC_TRANSPORT.wireBytes, "PUBLIC_WIRE_LIMIT");
  need([...lines, footerLine].every(line => Buffer.byteLength(line) <= PUBLIC_TRANSPORT.lineBytes), "PUBLIC_LINE_LIMIT");
  // Nothing is printed until the complete envelope, every frame and the exact whole-wire bound are ready.
  const wire = Buffer.concat([body, Buffer.from(footerLine)]);
  await new Promise((resolve, reject) => process.stdout.write(wire, error => error ? reject(error) : resolve()));
  return { artifactAvailable: artifact.available, wireBytes: wire.length, totalFrames, includedMembers: payloads.length };
}

async function gate() {
  await loadState();
  const publicTransport = await emitPublicTransport();
  need(state.status === "INSPECTION_COMPLETE" && state.inspectionComplete === true && state.cleanupComplete === true
    && !state.failure && state.failures.length === 0, "INSPECTION_FAILED");
  need(state.identity.p === C.product && state.identity.pTree === C.productTree && state.identity.base === C.base
    && state.acquired?.length === 12 && state.metadata?.actualRunBound === true && state.schemas?.fullReceiptStructureValidated === true,
    "INSPECTION_EVIDENCE_INCOMPLETE");
  need(state.readersIncludingCleanupMs < C.limits.readersMs && state.metadata.elapsedMs < C.limits.metadataMs
    && state.acquisition.elapsedMs < C.limits.acquisitionMs, "WHOLE_DEADLINE_EVIDENCE");
  need(["BLOCKER", "UNRESOLVED"].includes(state.compatibility?.launcher) && state.compatibility.supportsProposedLifecyclePair === "UNRATIFIED"
    && state.compatibility.full90BStatus === "NOT_RUN_NOT_RATIFIED" && state.compatibility.fourFutureCellsAssumedSupportable === false,
    "COMPATIBILITY_CLAIM_BOUNDARY");
  need(!await exists(PRIVATE) && state.commands.every(x => !x.birth || x.gone), "TEARDOWN_EVIDENCE");
  await evidenceBound();
  need(publicTransport.artifactAvailable, "PUBLIC_PRIMARY_ARTIFACT_UNAVAILABLE");
  console.log(JSON.stringify({ status: "INSPECTION_COMPLETE", actualSource: state.identity.q, product: C.product,
    assets: 12, launcher: state.compatibility.launcher, supportsProposedLifecyclePair: "UNRATIFIED",
    full90B: "NOT_RUN_NOT_RATIFIED" }));
}
try {
  need(process.argv.length === 3 && ["--run", "--cleanup", "--gate"].includes(process.argv[2]), "CONTROLLER_ARGUMENTS");
  if (process.argv[2] === "--run") await run();
  else if (process.argv[2] === "--cleanup") {
    await loadState(); await cleanup();
    if (state.failure || !state.cleanupComplete) process.exitCode = 1;
    console.log(JSON.stringify({ cleanup: state.cleanupComplete === true, firstFailure: state.failure?.code ?? null }));
  } else await gate();
} catch (error) {
  if (state) {
    remember(error, "controller");
    state.status = "FAILED";
    try { await save(); await writeJson(path.join(EVIDENCE, "inspection-receipt.json"), state); } catch {}
  }
  console.error(JSON.stringify({ status: "FAILED", code: normalized(error) })); process.exitCode = 1;
}
