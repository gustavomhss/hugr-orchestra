/** Executed on GitHub-hosted runners from the exact target-base archive, not
 * the candidate. The initial exact bootstrap base is separately qualified.
 * This is a repository CI driver, not a runtime process spawning surface. */
import { createHash, randomBytes } from "node:crypto"
import { appendFileSync, lstatSync, readFileSync, realpathSync, readdirSync } from "node:fs"
import path from "node:path"
import type { Anchor } from "./contract"
import { bootstrapBase, decisionPath, files, gateDirectory, groups, invariants, parseChanges, scopedRoute, select } from "./contract"
import { ScopedGit } from "./scoped-git"
import { verifyScopedReceipt } from "./scoped-admission"

const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex")
const sha = (value: string | undefined) => {
  if (!value || !/^[a-f0-9]{40}$/u.test(value)) throw new Error("Missing exact PR Git receipt")
  return value
}
const repo = process.env.WM_REPO
if (!repo || !path.isAbsolute(repo)) throw new Error("Missing exact candidate workspace")
const cwd = realpathSync(repo)
const trusted = realpathSync(process.cwd())
const inside = (parent: string, child: string) => { const relative = path.relative(parent, child); return relative === "" || !relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative) }
if (inside(cwd, trusted) || inside(cwd, realpathSync(import.meta.dir))) throw new Error("Rivet judge must run outside candidate checkout")
const tool = (key: string) => { const value = process.env[key]; if (!value || !path.isAbsolute(value)) throw new Error(`Missing trusted tool ${key}`); return realpathSync(value) }
const gitBin = tool("WM_GIT"), pythonBin = tool("WM_PYTHON")
if (realpathSync(process.execPath) !== tool("WM_BUN") || Bun.version !== "1.3.14") throw new Error("Unqualified judge Bun")
const gitEnv: NodeJS.ProcessEnv = { ...process.env, GIT_NO_REPLACE_OBJECTS: "1", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null" }
for (const key of Object.keys(gitEnv)) if (/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG_COUNT|CONFIG_KEY_\d+|CONFIG_VALUE_\d+|CONFIG_PARAMETERS)$/u.test(key)) delete gitEnv[key]

const gitBytes = (args: string[]) => {
  const result = Bun.spawnSync([gitBin, "-c", "core.fsmonitor=false", "-c", "core.ignoreStat=false", ...args], { cwd, env: gitEnv })
  if (result.exitCode !== 0) throw new Error(`Rivet gate Git receipt failed: ${args[0]}`)
  return result.stdout
}
const git = (args: string[]) => gitBytes(args).toString()
const blobHash = (data: Uint8Array) => createHash("sha1").update(`blob ${data.length}\0`).update(data).digest("hex")
const trackedClean = () => {
  // A clean status is not proof if checkout metadata hides edits.
  const flags = git(["ls-files", "-v", "-z"]).split("\0").filter(Boolean)
  if (!flags.length || flags.some((entry) => !entry.startsWith("H "))) throw new Error("Unqualified tracked index flags")
  const status = git(["status", "--porcelain", "--untracked-files=no"])
  if (status.trim()) {
    const entries = status.trimEnd().split(/\r?\n/u)
    console.error("Tracked candidate checkout differences", JSON.stringify({
      count: entries.length, paths: entries.slice(0, 32).map((entry) => entry.slice(0, 512)),
    }))
    throw new Error("Tracked candidate checkout differs from exact Git receipt")
  }
  verifyChangedFiles()
}
const base = sha(process.env.WM_BASE)
const head = sha(process.env.WM_HEAD)
const candidate = sha(process.env.GITHUB_SHA)
if (realpathSync(git(["rev-parse", "--show-toplevel"]).trim()) !== cwd || sha(git(["rev-parse", "HEAD"]).trim()) !== candidate || git(["merge-base", base, candidate]).trim() !== base ||
  git(["merge-base", head, candidate]).trim() !== head) throw new Error("Rivet gate checkout is not the exact PR merge receipt")
const hasBase = Bun.spawnSync([gitBin, "cat-file", "-e", `${base}:${gateDirectory}/run.ts`], { cwd, env: gitEnv }).exitCode === 0
const bootstrap = !hasBase && base === bootstrapBase
if (!hasBase && !bootstrap) throw new Error("Base-owned Rivet judge unavailable; no candidate fallback")
const replacement = process.env.WM_REPLACEMENT === "1"
if (replacement && (bootstrap || process.argv[2] === "select" || !["owner-decision","owner-scoped-v2"].includes(process.env.WM_POLICY??""))) throw new Error("Unapproved candidate replacement judge")
const judgeRevision = bootstrap || replacement ? candidate : base
const judgeTree = sha(git(["rev-parse", `${judgeRevision}:${gateDirectory}`]).trim())
// Verify the actual extracted bytes at use, not just the archive's Git tree name.
function verifyExtractedJudge() {
  const entries = git(["ls-tree", "-rz", judgeRevision, "--", gateDirectory]).split("\0").filter(Boolean)
  const actual = new Set<string>()
  for (const entry of entries) {
    const match = /^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/u.exec(entry)
    if (!match || !match[3].startsWith(gateDirectory + "/")) throw new Error("Unqualified judge Git entry")
    const relative = match[3].slice(gateDirectory.length + 1)
    const file = path.resolve(import.meta.dir, relative), stat = lstatSync(file)
    if (!inside(realpathSync(import.meta.dir), realpathSync(file)) || !stat.isFile() || stat.isSymbolicLink() ||
      process.platform !== "win32" && ((stat.mode & 0o111) !== 0) !== (match[1] === "100755")) throw new Error("Unqualified extracted judge file")
    const data = readFileSync(file)
    const hash = blobHash(data)
    if (hash !== match[2]) throw new Error("Extracted Rivet judge bytes differ from exact Git blob")
    actual.add(relative)
  }
  const onDisk = readdirSync(import.meta.dir, { recursive: true, withFileTypes: true }).filter((entry) => !entry.isDirectory())
  if (actual.size === 0 || onDisk.length !== actual.size) throw new Error("Unexpected files in extracted judge")
}
verifyExtractedJudge()
const changes = parseChanges(git(["diff", "--raw", "--abbrev=40", "-z", "--no-renames", base, candidate]))
const paths = changes.map((change) => change.path)
const selection = select(changes)
const route=scopedRoute(changes)
if(bootstrap && route==="scoped") throw new Error("No scoped authorization in bootstrap")
// Directly verify the tracked changed regular files used for this candidate,
// in addition to the full tracked-clean and protected test receipts. The
// immutable Git tree is independent from the candidate checkout/index flags.
const changedRegular = new Map(changes.filter(({ after }) => after === "100644" || after === "100755").map(({ path, after }) => [path, after]))
const changedBlobs = new Map<string, { mode: string; hash: string }>()
for (const entry of git(["ls-tree", "-rz", candidate]).split("\0").filter(Boolean)) {
  const match = /^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/u.exec(entry)
  if (match && changedRegular.has(match[3])) changedBlobs.set(match[3], { mode: match[1], hash: match[2] })
}
function verifyChangedFiles() {
  if (changedBlobs.size !== changedRegular.size) throw new Error("Missing exact changed regular-file receipts")
  for (const [name, mode] of changedRegular) {
    const expected = changedBlobs.get(name)
    const file = path.resolve(cwd, name), stat = lstatSync(file)
    if (!expected || expected.mode !== mode || !stat.isFile() || stat.isSymbolicLink() || !inside(cwd, realpathSync(file)) ||
      process.platform !== "win32" && ((stat.mode & 0o111) !== 0) !== (mode === "100755") || blobHash(readFileSync(file)) !== expected.hash)
      throw new Error(`Changed tracked file differs from exact Git blob: ${name}`)
  }
}

const diffDigest = () => sha256(gitBytes(["diff", "--binary", "--full-index", "--no-renames", "--no-ext-diff", "--no-color", base, candidate, "--", ".", `:(exclude)${decisionPath}`]))

/** Deliberate judge changes are exceptional: exact repository owner's label
 * binds both the full code diff and written decision bytes. A generic
 * guardrail-approved label by a write collaborator is not enough. Server
 * code-owner review and required check identity are additionally necessary. */
function decisionLabel() {
  if (!paths.includes(decisionPath)) throw new Error("Rivet judge changed without a companion owner decision")
  const entry = git(["ls-tree", candidate, "--", decisionPath]).trim()
  if (!/^100644 blob [a-f0-9]{40}\t/u.test(entry)) throw new Error("Owner decision must be a regular Git blob")
  const raw = gitBytes(["show", `${candidate}:${decisionPath}`])
  const decisionText = new TextDecoder("utf-8", { fatal: true }).decode(raw)
  const decision = JSON.parse(decisionText) as Record<string, unknown>
  if (decisionText !== JSON.stringify(decision, null, 2) + "\n") throw new Error("Owner decision must be exact canonical JSON")
  if (!decision || typeof decision !== "object" || Array.isArray(decision) ||
    Object.keys(decision).sort().join(",") !== "base,diffSHA256,invariants,reason,replacementEvidence,version") throw new Error("Invalid exact owner decision fields")
  if (decision.version !== 1 || decision.base !== base || decision.diffSHA256 !== diffDigest() ||
    !Array.isArray(decision.invariants) || !decision.invariants.length || new Set(decision.invariants).size !== decision.invariants.length || !decision.invariants.every((id) => invariants.some((known) => known === id)) ||
    typeof decision.reason !== "string" || !decision.reason.trim() || !Array.isArray(decision.replacementEvidence) ||
    !decision.replacementEvidence.length || new Set(decision.replacementEvidence).size !== decision.replacementEvidence.length || !decision.replacementEvidence.every((entry) => typeof entry === "string" && !!entry.trim()))
    throw new Error("Rivet owner decision does not bind the exact changed contract and replacement proof")
  return `wm-approved:${sha256(raw).slice(0, 32)}`
}
function verifyOwner() {
  const label = decisionLabel(), repo = process.env.GITHUB_REPOSITORY, pr = process.env.WM_PR, owner = process.env.WM_OWNER
  if (repo !== "gustavomhss/hugr-orchestra" || owner !== "gustavomhss" || !pr || !/^[1-9]\d*$/u.test(pr))
    throw new Error("Rivet owner decision cannot be authenticated to the repository")
  const get = (suffix: string) => {
    const result = Bun.spawnSync([tool("WM_GH"), "api", `repos/${repo}/issues/${pr}/${suffix}`, "--paginate", "--slurp"], { cwd: trusted })
    if (result.exitCode !== 0) throw new Error("Rivet owner approval lookup unavailable")
    const pages: unknown = JSON.parse(result.stdout.toString())
    if (!Array.isArray(pages) || !pages.every(Array.isArray)) throw new Error("Ambiguous owner approval receipt")
    return pages.flat() as { name?: string; event?: string; label?: { name?: string }; actor?: { login?: string } }[]
  }
  const active = get("labels").some((item) => item.name === label)
  const last = get("events").filter((item) => item.label?.name === label && ["labeled", "unlabeled"].includes(item.event ?? "")).at(-1)
  if (!active || last?.event !== "labeled" || last.actor?.login !== owner) throw new Error(`Explicit owner approval required: ${label}`)
}
function scopedStructural(raw:string) {
  const receipt=verifyScopedReceipt(new ScopedGit(cwd,gitBin),{base,head,virtual:candidate},raw)
  if(process.env.GITHUB_ACTIONS==="true" && (String(receipt.workflowRunID)!==process.env.GITHUB_RUN_ID ||
    String(receipt.pr)!==process.env.WM_PR)) throw new Error("Scoped receipt differs from actual hosted run")
  return raw
}
function authorizeScoped() {
  // Dedicated base-owned child receives actual GitHub context, never V1
  // caller-selected refs/owner or candidate dependencies.
  const keys=["PATH","HOME","TMPDIR","RUNNER_TEMP","GITHUB_WORKSPACE","GITHUB_ACTIONS","CI","GITHUB_EVENT_NAME",
    "GITHUB_EVENT_PATH","GITHUB_REPOSITORY","GITHUB_REPOSITORY_ID","GITHUB_REPOSITORY_OWNER_ID","GITHUB_SERVER_URL",
    "GITHUB_API_URL","GITHUB_SHA","GITHUB_REF","GITHUB_RUN_ID","GITHUB_RUN_ATTEMPT","GITHUB_WORKFLOW_REF","GITHUB_WORKFLOW_SHA",
    "WM_BUN","WM_GIT","WM_GH","WM_PYTHON","WM_TRUSTED_PATH","GH_TOKEN"]
  const env=Object.fromEntries(keys.flatMap(k=>process.env[k]===undefined?[]:[[k,process.env[k]!]]))
  const result=Bun.spawnSync([process.execPath,"--config="+path.join(trusted,"bunfig.toml"),path.join(import.meta.dir,"scoped-admission.ts"),"authorize"],{cwd:trusted,env})
  if(result.exitCode!==0) throw new Error("Scoped authority refused: "+result.stderr.toString().trim())
  return scopedStructural(result.stdout.toString().trimEnd())
}
const mode = process.argv[2]
if (mode === "select") {
  trackedClean()
  const scope=route==="scoped"?authorizeScoped():""
  if (selection.judge.length && !bootstrap && route==="legacy") verifyOwner()
  const policy = bootstrap ? "bootstrap" : route==="scoped" ? "owner-scoped-v2" : selection.judge.length ? "owner-decision" : "unchanged"
  if (!process.env.GITHUB_OUTPUT) throw new Error("Missing CI selection output")
  appendFileSync(process.env.GITHUB_OUTPUT, `mode=${selection.mode}\npolicy=${policy}\njudge_tree=${judgeTree}\n`)
  if(scope) appendFileSync(process.env.GITHUB_OUTPUT,"scope="+scope+"\n")
  console.log(JSON.stringify({ gate: "rivet-working-memory-conformance", base, head, candidate, judgeRevision, judgeTree, policy, ...selection }))
  process.exit(0)
}
const local = mode === "local-run" || mode === "local-mutations"
// An owner-authorized diagnostic uses the identical frozen judge, exact
// checkout and real tests, but cannot masquerade as a hosted required check.
const executionScope = local ? process.env.ORCHESTRA_LOCAL_TESTS === "1" && process.env.CI === "false" &&
  process.env.GITHUB_ACTIONS === "false" && !process.env.GITHUB_OUTPUT : process.env.CI === "true" && process.env.GITHUB_ACTIONS === "true"
if (!executionScope || selection.mode !== "affected" ||
  process.env.WM_JUDGE_TREE !== judgeTree || process.env.WM_SELECTION !== selection.mode ||
  process.env.WM_POLICY !== (bootstrap ? "bootstrap" : route==="scoped" ? "owner-scoped-v2" : selection.judge.length ? "owner-decision" : "unchanged"))
  throw new Error("Missing actual base-owned selection receipt for this affected CI run")
if (route==="scoped") scopedStructural(process.env.WM_SCOPE??"")
else {
  if(process.env.WM_SCOPE) throw new Error("Unexpected scoped receipt on legacy route")
  if(selection.judge.length && !bootstrap) decisionLabel() // actual V1 selector authenticated the decision
}
if(["GH_TOKEN","GITHUB_TOKEN","GH_ENTERPRISE_TOKEN","GITHUB_ENTERPRISE_TOKEN"].some(key=>process.env[key]!==undefined))
  throw new Error("Credential-bearing native judge environment refused")
if (replacement && !selection.judge.length) throw new Error("Replacement judge lacks an exact deliberate-change receipt")
if (process.platform !== "linux" && process.platform !== "win32") throw new Error("Unqualified Rivet native host")
function filePath(file: string) {
  const absolute = path.resolve(cwd, file)
  const stat = lstatSync(absolute)
  if (!stat.isFile() || stat.isSymbolicLink() || !inside(cwd, realpathSync(absolute))) throw new Error(`Missing regular protected test: ${file}`)
  const entry = /^100644 blob ([a-f0-9]{40})\t/u.exec(git(["ls-tree", candidate, "--", file]).trim())
  if (!entry || blobHash(readFileSync(absolute)) !== entry[1] || process.platform !== "win32" && (stat.mode & 0o111) !== 0)
    throw new Error(`Actual protected test differs from exact regular Git blob: ${file}`)
  return absolute
}
type CaseResult = { name: string; suite: string; file: string; assertions: number; status: "pass" | "fail" | "error" | "skip"; failureType: string }
const junitProgram = `import json,sys,xml.etree.ElementTree as E
root=E.parse(sys.argv[1]).getroot()
result=[]
for t in root.iter('testcase'):
 f=t.find('failure'); e=t.find('error'); sk=t.find('skipped')
 x=f if f is not None else e
 result.append(dict(name=t.attrib['name'],suite=t.attrib.get('classname',''),file=t.attrib.get('file',''),assertions=int(t.attrib.get('assertions','0')),status='fail' if f is not None else 'error' if e is not None else 'skip' if sk is not None else 'pass',failureType='' if x is None else x.attrib.get('type','')))
print(json.dumps(result))`
function readCases(report: string): CaseResult[] {
  const stat = lstatSync(report)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 32 * 1024 * 1024) throw new Error("Missing bounded actual JUnit report")
  const parsed = Bun.spawnSync([pythonBin, "-I", "-S", "-c", junitProgram, report], { cwd: trusted })
  if (parsed.exitCode !== 0) throw new Error("Cannot parse actual JUnit report")
  const cases: unknown = JSON.parse(parsed.stdout.toString())
  if (!Array.isArray(cases) || !cases.length || !cases.every((item) => typeof item.name === "string" && typeof item.suite === "string" && typeof item.file === "string" && Number.isSafeInteger(item.assertions) && item.assertions >= 0 &&
    ["pass", "fail", "error", "skip"].includes(item.status) && typeof item.failureType === "string")) throw new Error("Missing exact JUnit test receipts")
  return cases
}
const normalizedFile = (file: string) => file.replaceAll("\\", "/").replace(/^\.\//u, "")
const matchesAnchor = (item: CaseResult, anchor: Anchor) => item.name === anchor.name && item.suite === anchor.suite && normalizedFile(item.file) === anchor.file
function runGroup(group: typeof groups[number], named?: { file: string; suite: string; name: string; failure: string; frame: string; failureType: string }) {
  const selectedFiles = named ? [named.file] : group.files
  const arguments_ = selectedFiles.map((file) => `./test/${file}`)
  for (const file of arguments_) filePath(`${group.cwd}/${file.slice(2)}`)
  const nonce = randomBytes(16).toString("hex")
  const report = path.join(trusted, `rivet-junit-${nonce}.xml`)
  const result = Bun.spawnSync([process.execPath, "test", "--timeout", "30000", "--reporter=junit", `--reporter-outfile=${report}`, ...arguments_, ...(named ? ["-t", `${named.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`] : [])], {
    cwd: path.join(cwd, group.cwd), env: { ...process.env, PATH: process.env.WM_NATIVE_PATH ?? process.env.PATH, GITHUB_ACTIONS: "false", NO_COLOR: "1", ORCHESTRA_OMNI_CONTROL: "declared",
      ORCHESTRA_OMNI_CONTROL_NONCE: nonce, ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER: String(process.platform === "win32") },
  })
  const output = `${result.stdout.toString()}\n${result.stderr.toString()}`
  console.log(output)
  const anchor: Anchor | undefined = named && { file: `test/${named.file}`, suite: named.suite, name: named.name }
  const anchors = anchor ? [anchor] : group.passes
  const cases = readCases(report)
  const exact = (target: Anchor) => cases.filter((item) => matchesAnchor(item, target))
  const executed = cases.filter((item) => item.status !== "skip")
  const passed = anchors.every((target) => { const found = exact(target); return found.length === 1 && found[0].status === "pass" && found[0].assertions > 0 }) &&
    (!named || executed.length === 1) && selectedFiles.every((file) => executed.some((item) => normalizedFile(item.file) === `test/${file}` && item.status === "pass" && item.assertions > 0)) &&
    !cases.some((item) => item.status === "fail" || item.status === "error")
  const targeted = anchor ? exact(anchor) : []
  // Bun's real JUnit failure element contains its type, not assertion text.
  // Bind the one actual named asserted failure to its independent console
  // mismatch AND exact fixture frame; neither generic nonzero nor log alone.
  const diagnostic = output.replaceAll("\r\n", "\n").replace(/\x1b\[[0-9;]*m/gu, "")
  const failed = !!named && executed.length === 1 && targeted.length === 1 && targeted[0].status === "fail" && targeted[0].assertions > 0 &&
    targeted[0].failureType === named.failureType && diagnostic.includes(named.failure) && diagnostic.replaceAll("\\", "/").includes(named.frame)
  const verdicts = output.split("\n").filter((line) => line.includes(`omni positive control [${nonce}]:`))
  const omni = !group.omni || verdicts.length === 1 && /: (pass|not applicable) /u.test(verdicts[0])
  return { code: result.exitCode, passed, failed: !!failed, omni }
}
if (local) console.log("PRIVATE owner-authorized Rivet diagnostic; no hosted check or merge authority")
if (mode === "replacement-contract") {
  if (!replacement) throw new Error("Replacement contract requires approved exact candidate judge")
  trackedClean()
  const report = path.join(trusted, `rivet-replacement-contract-${randomBytes(16).toString("hex")}.xml`)
  const tests=["contract.test.ts","scoped-governance.test.ts","scoped-genesis.test.ts","scoped-admission.test.ts","scoped-merge-request.test.ts","scoped-activation.test.ts","scoped-native-topology.test.ts"].map(file=>path.join(import.meta.dir,file))
  const result = Bun.spawnSync([process.execPath, "--config="+path.join(trusted,"bunfig.toml"), "test", "--reporter=junit", "--reporter-outfile="+report, ...tests], { cwd: trusted })
  console.log(result.stdout.toString(), result.stderr.toString())
  const cases = readCases(report)
  if (result.exitCode !== 0 || !cases.length || !cases.every(item=>item.status==="pass" && item.assertions>0 &&
      tests.includes(path.resolve(trusted,item.file))) || !tests.every(file=>cases.some(item=>path.resolve(trusted,item.file)===file)))
    throw new Error("Replacement judge's own exact contract cases did not pass")
  trackedClean()
  console.log(`Supplemental replacement contract passed, exact ${candidate}`)
} else if (mode === "run" || mode === "local-run") {
  trackedClean()
  for (const file of files) filePath(file)
  for (const group of groups.filter((entry) => !entry.linuxOnly || process.platform === "linux")) {
    const result = runGroup(group)
    trackedClean()
    for (const file of group.files) filePath(`${group.cwd}/test/${file}`)
    if (result.code !== 0 || !result.passed || !result.omni) throw new Error(`Rivet actual conformance failed: ${group.cwd}`)
  }
  console.log(`${local ? "PRIVATE " : ""}Rivet actual conformance passed on ${process.platform}, exact ${candidate}`)
} else if (mode === "mutations" || mode === "local-mutations") {
  // The named actual implementation mutations are frozen after the native
  // fixtures pass. Missing any invariant is an intentional hard failure.
  const manifest = JSON.parse(readFileSync(path.join(import.meta.dir, "mutations.json"), "utf8")) as { id: string; patch: string; source: string; cwd: string; file: string; name: string; suite: string; failure: string; frame: string; failureType: string; sha256: string }[]
  if (!Array.isArray(manifest) || manifest.length !== invariants.length || !invariants.every((id) => manifest.filter((item) => item.id === id).length === 1) || new Set(manifest.map((item) => item.patch)).size !== manifest.length)
    throw new Error("Incomplete WM01–12 implementation mutation contract")
  let completed = 0
  for (const item of manifest) {
    const group = groups.find((entry) => entry.cwd === item.cwd && entry.files.includes(item.file))
    if (!group || !/^M-WM\d{2}[-a-z0-9]+\.patch$/u.test(item.patch) || !item.patch.startsWith(`M-${item.id}-`) || !item.name || typeof item.suite !== "string" || !item.failure || item.failure === "PENDING_ACTUAL_DIAGNOSTIC" ||
      !item.frame.startsWith(`test/${item.file}:`) || !/^.+:\d+:\d+$/u.test(item.frame) || item.failureType !== "AssertionError" || !/^[a-f0-9]{64}$/u.test(item.sha256) ||
      !/^(packages|modules)\/[A-Za-z0-9_./-]+\/src\/[A-Za-z0-9_./-]+\.ts$/u.test(item.source) || item.source.split("/").some((part) => part === ".." || part === "." || !part) ||
      !invariants.some((id) => id === item.id) || Object.keys(item).sort().join(",") !== "cwd,failure,failureType,file,frame,id,name,patch,sha256,source,suite")
      throw new Error("Invalid pinned mutation target")
    if (group.linuxOnly) throw new Error("Named WM mutation requires both qualified hosts")
    const patch = path.join(import.meta.dir, item.patch)
    if (sha256(readFileSync(patch)) !== item.sha256) throw new Error("Pinned mutation patch bytes differ")
    const input = { file: item.file, suite: item.suite, name: item.name, failure: item.failure, frame: item.frame, failureType: item.failureType }
    trackedClean()
    const baseline = runGroup(group, input)
    if (baseline.code !== 0 || !baseline.passed || !baseline.omni || git(["status", "--porcelain", "--untracked-files=no"]).trim()) throw new Error(`Mutation baseline not green: ${item.id}`)
    git(["apply", "--check", patch]); git(["apply", patch])
    try {
      const changed = git(["diff", "--name-only", "-z"])
      if (changed !== item.source + "\0") throw new Error(`Mutation touched unexpected production path: ${item.id}`)
      const altered = runGroup(group, input)
      if (altered.code === 0 || !altered.failed || altered.passed || !altered.omni) throw new Error(`Mutation survived intended native oracle: ${item.id}`)
    } finally {
      git(["apply", "--reverse", "--check", patch]); git(["apply", "--reverse", patch])
      if (git(["status", "--porcelain", "--untracked-files=no"]).trim()) throw new Error(`Mutation restore changed source: ${item.id}`)
    }
    const restored = runGroup(group, input)
    trackedClean()
    if (restored.code !== 0 || !restored.passed || !restored.omni) throw new Error(`Restored native oracle failed: ${item.id}`)
    completed++
    console.log(JSON.stringify({ mutation: item.id, patchSHA256: sha256(readFileSync(patch)), test: item.name, candidate, platform: process.platform, qualification: local ? "private" : "hosted", baseline: "pass", altered: "intended assertion failed", restored: "pass" }))
  }
  if (completed !== invariants.length) throw new Error("Incomplete real WM mutation executions")
  console.log(`${local ? "PRIVATE " : ""}Rivet actual mutation conformance passed on ${process.platform}, exact ${candidate}, ${completed}`)
} else throw new Error("Unknown Rivet gate invocation")
