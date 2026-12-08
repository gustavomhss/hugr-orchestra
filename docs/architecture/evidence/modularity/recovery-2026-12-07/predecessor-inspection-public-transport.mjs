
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
