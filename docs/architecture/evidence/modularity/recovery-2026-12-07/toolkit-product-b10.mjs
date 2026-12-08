// B10 qualification source. Execute only through the independently reviewed Linux Actions wrapper.
// CONFIG and PROBE are embedded below by the authoring manifest; pending bindings deliberately fail closed.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import { createReadStream, chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs"
import { lstat, readlink } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const CONFIG = {"format":1,"revision":"B10-source-review-1","bindingStatus":"BOUND","repository":"gustavomhss/hugr-orchestra","expectedCommit":"525cedb80826767d6c2b0740dfb6a806df4b5e38","expectedTree":"5ad1a12c9f4fe88f100374cd45ab66d8b3cf0f31","initialSourceReadCommit":"32df0b78768028b36204048ed806046f14362851","initialSourceReadTree":"193447d51ca39b97347b1676b9c3ff6bc21cb1dd","freeze":"bee0f6fa6c50f75b9fa2f576d60d1de93d79ae07","freezeTree":"400afd228bda3015fe8f54a603682d0ac2f8b3f9","bun":"1.3.14","turbo":"2.10.2","commandSeconds":90,"totalSeconds":900,"owner":"modules/backend-toolkit","generator":"modules/backend-toolkit/script/generate.ts","outputs":["packages/core/generated/backend-toolkit/defaults.ts","packages/core/generated/backend-toolkit/compatibility.ts","packages/core/generated/backend-toolkit/provenance.json","packages/core/src/backend-toolkit/entry-skills.gen.ts"],"existingInputs":["modules/backend-toolkit/skills/backend-implement/SKILL.md","modules/backend-toolkit/src/packs/sqlglot.ts","modules/backend-toolkit/src/catalog.ts"],"newSkill":"modules/backend-toolkit/skills/backend-codegen/code/b10-proof/SKILL.md","selected":[{"id":"@orchestra/core#test","package":"@orchestra/core","manifest":"packages/core/package.json"},{"id":"@orchestra/cli#test","package":"@orchestra/cli","manifest":"apps/cli/package.json"},{"id":"@orchestra/backend-toolkit#test","package":"@orchestra/backend-toolkit","manifest":"modules/backend-toolkit/package.json"}],"backendSourceId":"specialist-backend","entrySkills":["backend-implement","backend-api","backend-data","backend-concurrency","backend-refactor","backend-check","backend-codegen"],"pins":[{"path":".github/actions/setup-bun/action.yml","mode":"100644","blob":"d836dfa353bd1155667d18a4cf7fe60b2f19e675","sha256":"ce6b63d6fbaaf174cf52e4ee9460de70431ac9abb9284d6aad01ad898db92b61","bytes":8850},{"path":"nix/node_modules.nix","mode":"100644","blob":"8e8d8020881ccfa918663c48fca4d2a0b5d1e888","sha256":"052fab1d1f33331638ee3fc71cdf29a4b208733ea26700ffa379cb84a624fe03","bytes":5179},{"path":"modules/backend-toolkit/package.json","mode":"100644","blob":"e75194b1b85b540970cef67dc25be7909938e870","sha256":"2e58fce331629d6ca34a59cccb38dd43c6d65f63bcc26e59628fc52b54796bb9","bytes":630},{"path":"nix/scripts/dependency_measurement.py","mode":"100644","blob":"e5b59122e48b47d3876dde0386224a7259eb0fbb","sha256":"aac251592301758dc7ac3770f5e78df30866ae65f31663a14358eb004ee4b02a","bytes":16826},{"path":"script/toolchain-registry.json","mode":"100644","blob":"85c90a5e13266e21e0eb9516769234ddbc237aa1","sha256":"24501d39b902f99ed1b4be678686808ebacb74418c4af070da5752df0aaec1ee","bytes":170},{"path":"turbo.json","mode":"100644","blob":"14b59746bd21a8909e5e973741333385adf56ffc","sha256":"c27782ad9965596e8990cc62996ab91b0d067c18f97cd51d8748e93d315da8df","bytes":10314},{"path":"packages/script/test/dependency-inputs.test.ts","mode":"100644","blob":"0bd9d1cbfe56b7d3d3893d5bfcd0a03716ce06e1","sha256":"85c415377b6c1c254725a0362328657c56a5fc9b2cc2875393b86052988498cc","bytes":6628},{"path":"packages/core/src/backend-toolkit/packs/index.ts","mode":"100644","blob":"12690c5890a850e349cf8e26fae1729f77407d5d","sha256":"3c8635476fbf5968eda66ecb91ad1e14a3efd09a9029baa619f06c31c71cef8f","bytes":70},{"path":"packages/core/src/backend-toolkit/manifest.ts","mode":"100644","blob":"e81e7c14d415ad5efad1c6f5428c04cde57c8ebd","sha256":"cf0aaa909bbcdee98b4c622adb6c5dded83d1ca93087df3c3e46f2a4dc7d3c39","bytes":733},{"path":"modules/backend-toolkit/skills/backend-implement/SKILL.md","mode":"100644","blob":"06074a613a2b778265c44d2e889752dc7d2c73ac","sha256":"fb90ed6da0cb64c74ee241af48d6ba39016bdc0ee77ef35e371c440ec32dd3ee","bytes":6807},{"path":"modules/backend-toolkit/script/projection.ts","mode":"100644","blob":"f842ac8e9f3eb0c94f866d8a83e58aba1e3945a4","sha256":"5a9d4b2c20b907c55c9701bd1b443ec0302daad45531fcf1c70d4d06e606aa0d","bytes":7508},{"path":"modules/backend-toolkit/src/packs/sqlglot.ts","mode":"100644","blob":"9649773f069a32df82c9793475cfecf3e6f963fa","sha256":"0a6db1cf8a8689413e40b7edc2cb7a46ac55454d6872ce9a5fc2da99147b20db","bytes":998},{"path":"package.json","mode":"100644","blob":"0434d31706671eb6dad449d1a04c62e902975da6","sha256":"b8308e3802803f5b7a90d9f91076b0710d13d220e692062e598cd4e47ec8c1fc","bytes":6508},{"path":"script/module-registry.json","mode":"100644","blob":"80264d4e727e6a4af8b6b64bee61dd58ccac39b9","sha256":"06a9657308f14ae2cca4bd7a07aeefacbfb54ede4dcf62d4a3220fafe83d8634","bytes":4129},{"path":"flake.nix","mode":"100644","blob":"fc4cca157e260229b2ffd776e29b29a1963ab688","sha256":"8555f64b47efacd8f95e039ac9f221b4f97731d55c8c0f51235dd53a852d8f57","bytes":2363},{"path":"modules/backend-toolkit/script/generate.ts","mode":"100644","blob":"515a2b7f423b48d64d0635a309ed3f723fa7507d","sha256":"80605021dbdccbb2c8bf4c46347191cbe1764127c86e278fe25ae97802c33353","bytes":22596},{"path":"packages/core/src/backend-toolkit/entry-skills.gen.ts","mode":"100644","blob":"da6ec4aaa81ba9797e5fb9e6c933ee2d0b160ca7","sha256":"81c5af1ccdf6de67de935e374181d5a33115194f5906c377ef983b34877ecf88","bytes":145},{"path":"nix/orchestra.nix","mode":"100644","blob":"a22aa792549f963dcecbcc5746d701c8e771dc5b","sha256":"74425e8025ecaade3038f4974d98e003cbb7a16fc24b370c4036d252b1a58e86","bytes":10663},{"path":"modules/backend-toolkit/src/catalog.ts","mode":"100644","blob":"726b0a868d040a62ca9e26605ecb344421e8aa40","sha256":"9e23428e1b37dc0b5507b20bd29054596cf257876b7468c40f107c16357244d6","bytes":1990},{"path":"packages/core/generated/backend-toolkit/provenance.json","mode":"100644","blob":"c419a0ddcb699c70884f3635d6f638a6c1493991","sha256":"e9f01e31639aae6d6ecf38b56f9e568f313cb29906f6c904d7ea778dee2c57f4","bytes":46924},{"path":"packages/core/generated/backend-toolkit/compatibility.ts","mode":"100644","blob":"41c11087c517d85e92e2467b458fca9874fca50e","sha256":"108f89bc8f5037fb9de54279c99aab087ffd5f569614b831e7598da2d4ff5bd9","bytes":11748},{"path":"packages/core/package.json","blob":"e98f5794fc6fa5fce1f98d187fb25cdd08f6f5e5","sha256":"0e0c50da63e16453a805943815bc80c7db6ba303b4b02ceb004b6ad77918195d","bytes":39810,"mode":"100644"},{"path":"packages/script/package.json","blob":"2d54ec54a3374a1d2e059e4ff8c677df72e0bd9b","sha256":"9cab09f81cd018f20753a4383ea591c7f22ce1171a66c43c8a0a99661b062faf","bytes":2010,"mode":"100644"},{"path":"apps/cli/package.json","blob":"2f99bdf2e7be3b9b1d3d387f1d1278a2b56f27dd","sha256":"76d52c9aa51bd0fc44ab27c49ea9561dfcab9147207155a3c0a72c8314008534","bytes":1322,"mode":"100644"},{"path":"packages/script/src/skill-inventory.ts","blob":"09d787c21c7821e73236e8d4989bc351042c8f71","sha256":"91ac4c4da3760306d40bee62b3a19e05dcb0f58ce11719f8ce2cb20286a26fc3","bytes":8836,"mode":"100644"},{"path":"script/skill-source-registry.json","blob":"dde3da78f2050e8272d74438cbf7243f71cfbeea","sha256":"744b1bb051ab6cc8071e6f663540b2977083dbaeb87197db2e571ce06fc09cae","bytes":4623,"mode":"100644"},{"path":"docs/architecture/skills.md","blob":"26a301dd034667ddefa479b2a929ae6c60d697f0","sha256":"22b253290e7772f9750343af5d67db46c3f5a435c6ab2a8ab8d8dcbc15598696","bytes":5213,"mode":"100644"},{"path":"modules/maestro/coordination/src/seat-skill-content.ts","blob":"ee9de21c4aeceb1c9b014cdae2b710efb9d0360a","sha256":"7aaebead2a68c47dd89f2e86541d53114039d5a1b38cb00ec6c455827fcb087f","bytes":8797,"mode":"100644"},{"path":"bun.lock","blob":"b334a7d94326f1b4308fd42d1ddf7f80b1a75aa9","sha256":"8ba2afeed0d8d8f2e124cc89ce417e5c0a34cb403d020f5f0e221244a30e232d","bytes":498182,"mode":"100644"},{"path":"packages/core/generated/backend-toolkit/defaults.ts","mode":"100644","blob":"5e4a8a76f16046b92235772832d01173179b8c57","sha256":"fbd20fd84037caf6f77b6fcd152d7f31643f0223272e5ce0bf2be90552f5f90a","bytes":430789},{"path":"docs/architecture/evidence/modularity/toolkit-product-contract.json","mode":"100644","blob":"f78d6e3ce656789357088a890fba7de1264db660","sha256":"ae33ff456d00610709dc86aec5e044523fe53f4eefed1c94b58982d0513f7e7a","bytes":362235}],"noClaims":["No Nix evaluation or build","No acquisition or installation of the mutated pin","No test execution while source is mutated","No full installed-product gate","No publication or reference mutation"],"nodeMajor":24}
const PROBE = "import assert from \"node:assert/strict\"\nimport { createHash } from \"node:crypto\"\nimport { readFile, realpath } from \"node:fs/promises\"\nimport path from \"node:path\"\nimport { pathToFileURL } from \"node:url\"\n\nconst [rootArg, configPath] = process.argv.slice(2)\nconst root = await realpath(rootArg)\nconst config = JSON.parse(await readFile(configPath, \"utf8\"))\nconst sha = bytes => createHash(\"sha256\").update(bytes).digest(\"hex\")\nconst ordered = value => Array.isArray(value) ? value.map(ordered) : value && typeof value === \"object\"\n  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])])) : value\nconst digest = value => sha(JSON.stringify(ordered(value)))\nconst get = async relative => import(pathToFileURL(path.join(root, relative)).href)\nconst publicCore = await realpath(Bun.resolveSync(\"@orchestra/core/backend-toolkit/manifest\", path.join(root, config.owner)))\nassert.equal(publicCore, path.join(root, \"packages/core/src/backend-toolkit/manifest.ts\"))\nconst authored = await get(config.owner + \"/src/catalog.ts\")\nconst projected = await import(pathToFileURL(publicCore).href)\nfunction catalog(engines) {\n  assert.equal(Object.keys(engines).length, 22)\n  const pin = engines.sqlglot\n  assert.equal(pin.id, \"sqlglot\")\n  const { version, install, ...rest } = pin\n  const { requirements, ...installRest } = install\n  return {\n    keys: Object.keys(engines), sha256: digest(engines),\n    byEngine: Object.fromEntries(Object.entries(engines).map(([id, value]) => [id, digest(value)])),\n    sqlglot: { version, requirements, restSha256: digest({ ...rest, install: installRest }) },\n  }\n}\nconst { skillInventory, renderSkillCatalog } = await get(\"packages/script/src/skill-inventory.ts\")\nconst inventory = await skillInventory(root)\nconst rendered = renderSkillCatalog(inventory)\nconst committed = await readFile(path.join(root, \"docs/architecture/skills.md\"), \"utf8\")\nconst { SeatSkillContent } = await get(\"modules/maestro/coordination/src/seat-skill-content.ts\")\nconst skillRoot = path.join(root, config.owner, \"skills\")\nconst files = await SeatSkillContent.read(\"backend\", skillRoot, config.entrySkills)\nconst nodes = await SeatSkillContent.describe(skillRoot, config.entrySkills)\nconst fileRecords = Object.entries(files).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)\n  .map(([relative, text]) => ({ relative, bytes: Buffer.byteLength(text), sha256: sha(text) }))\nconsole.log(JSON.stringify({\n  format: 1,\n  resolution: { specifier: \"@orchestra/core/backend-toolkit/manifest\", actual: path.relative(root, publicCore) },\n  catalog: { authored: catalog(authored.ENGINES), projected: catalog(projected.ENGINES),\n    entrySkills: projected.ENTRY_SKILLS, runtimesSha256: digest(projected.RUNTIMES) },\n  navigation: { inventory, renderedSha256: sha(rendered), renderedBytes: Buffer.byteLength(rendered),\n    committedSha256: sha(committed), committedBytes: Buffer.byteLength(committed), matchesCommitted: rendered === committed },\n  skills: { files: fileRecords, nodes: nodes.map(({ name, parent }) => ({ name, parent: parent ?? null })) },\n}))\n"
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex")
const blob = bytes => createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex")
const ordered = value => Array.isArray(value) ? value.map(ordered) : value && typeof value === "object"
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])])) : value
const canonical = value => JSON.stringify(ordered(value))
const digest = value => sha256(canonical(value))
const equal = (left, right, label) => assert.ok(canonical(left) === canonical(right), label)
const nul = bytes => new TextDecoder("utf-8", { fatal: true }).decode(bytes).split("\0").filter(Boolean)
const privatePrefix = ["ORCHESTRA", "OMNI"].join("_") + "_"
const privatePattern = new RegExp("\\b" + privatePrefix + "[A-Z0-9_]+\\b", "g")
const privateValues = Object.entries(process.env).filter(([key, value]) => key.startsWith(privatePrefix) && typeof value === "string" && value.length >= 16).map(([, value]) => value)
function redact(text) {
  let value = String(text).replace(privatePattern, "<private-environment-field>")
  for (const secret of privateValues) value = value.split(secret).join("<private-environment-value>")
  return value
}
function sanitise(value, key = "") {
  if (key === "environmentVariables") return { omitted: true, comparedInMemory: true }
  if (typeof value === "string") return redact(value)
  if (Array.isArray(value)) return value.map(item => sanitise(item))
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([name, item]) => [redact(name), sanitise(item, name)]))
  return value
}
function relative(file) {
  assert.ok(typeof file === "string" && file && !file.includes("\\") && !file.includes("\0") && !path.posix.isAbsolute(file))
  assert.equal(path.posix.normalize(file), file)
  assert.ok(file !== "." && file !== ".." && !file.startsWith("../"))
  return file
}
function inside(parent, child) {
  assert.ok(child.startsWith(parent + path.sep), "Path must be strictly inside its declared directory")
  return child
}
function locations(rootArg, evidenceArg) {
  const root = realpathSync(rootArg)
  const temporary = realpathSync(process.env.RUNNER_TEMP)
  const evidence = path.resolve(evidenceArg)
  inside(temporary, evidence)
  assert.ok(evidence !== root && !evidence.startsWith(root + path.sep), "Evidence must be outside the checkout")
  mkdirSync(evidence, { recursive: true })
  assert.equal(realpathSync(evidence), evidence)
  return { root, temporary, evidence }
}
function save(evidence, name, value) {
  assert.match(name, /^[a-z0-9.-]+$/)
  writeFileSync(path.join(evidence, name), JSON.stringify(sanitise(value), null, 2) + "\n")
}
function plainGit(root, args, { input, index } = {}) {
  const result = spawnSync("timeout", ["--signal=TERM", "--kill-after=5s", "90s", "git", "--no-optional-locks", "--no-replace-objects", "-C", root, ...args],
    { input, env: index ? { ...process.env, GIT_INDEX_FILE: index } : process.env, maxBuffer: 128 * 1024 * 1024, timeout: 100000, killSignal: "SIGKILL" })
  assert.ok(!result.error && result.status === 0, "Git metadata command failed: " + args.join(" ") + ": " + redact(result.stderr?.toString() ?? result.error?.message ?? ""))
  return result.stdout
}
const gitText = (root, args, options) => plainGit(root, args, options).toString("utf8").trim()
function indexEntries(root) {
  return nul(plainGit(root, ["ls-files", "--stage", "-z"])).map(line => {
    const split = line.indexOf("\t")
    assert.ok(split > 0)
    const [mode, object, stage] = line.slice(0, split).split(" ")
    const file = relative(line.slice(split + 1))
    assert.equal(stage, "0", "Unmerged entry: " + file)
    assert.ok(["100644", "100755", "120000"].includes(mode), "Unsupported index mode: " + file)
    assert.match(object, /^[0-9a-f]{40}$/)
    return { path: file, mode, blob: object }
  }).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
}
function gitState(root, indexFile) {
  const indexStat = lstatSync(indexFile)
  assert.ok(indexStat.isFile() && !indexStat.isSymbolicLink())
  return {
    head: gitText(root, ["rev-parse", "HEAD"]),
    tree: gitText(root, ["rev-parse", "HEAD^{tree}"]),
    headFile: gitText(root, ["rev-parse", "--symbolic-full-name", "HEAD"]),
    refs: plainGit(root, ["for-each-ref", "--format=%(refname)%00%(objectname)%00%(symref)"]).toString("utf8"),
    index: { path: indexFile, sha256: sha256(readFileSync(indexFile)), bytes: indexStat.size, mode: indexStat.mode & 0o777 },
    entriesSha256: digest(indexEntries(root)),
    untracked: nul(plainGit(root, ["ls-files", "--others", "--exclude-standard", "-z"])).sort(),
    status: plainGit(root, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]).toString("utf8"),
  }
}
async function physical(root, entries) {
  const rows = new Array(entries.length)
  let cursor = 0
  async function worker() {
    while (cursor < entries.length) {
      const offset = cursor++
      const entry = entries[offset]
      const absolute = path.join(root, relative(entry.path))
      const before = await lstat(absolute)
      let bytes, byteCount, hash, object
      if (entry.mode === "120000") {
        assert.ok(before.isSymbolicLink(), "Expected symlink: " + entry.path)
        bytes = Buffer.from(await readlink(absolute, { encoding: "buffer" }))
        byteCount = bytes.length
        hash = sha256(bytes)
        object = blob(bytes)
      } else {
        assert.ok(before.isFile() && !before.isSymbolicLink(), "Expected regular file: " + entry.path)
        assert.equal(realpathSync(absolute), absolute, "Symlink ancestor: " + entry.path)
        const h = createHash("sha256"), g = createHash("sha1").update("blob " + before.size + "\0")
        byteCount = 0
        for await (const chunk of createReadStream(absolute)) { h.update(chunk); g.update(chunk); byteCount += chunk.length }
        hash = h.digest("hex"); object = g.digest("hex")
      }
      const after = await lstat(absolute)
      equal([before.size, before.mode, before.ino, before.mtimeMs], [after.size, after.mode, after.ino, after.mtimeMs], "File changed during snapshot: " + entry.path)
      rows[offset] = { path: entry.path, mode: entry.mode, permissions: before.mode & 0o777, bytes: byteCount, sha256: hash, blob: object }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
  return rows
}
function changedRows(before, after) {
  const a = new Map(before.map(row => [row.path, row])), b = new Map(after.map(row => [row.path, row]))
  return [...new Set([...a.keys(), ...b.keys()])].filter(file => canonical(a.get(file) ?? null) !== canonical(b.get(file) ?? null)).sort()
}
function recordFile(root, file) {
  const absolute = path.join(root, relative(file)), info = lstatSync(absolute)
  assert.ok(info.isFile() && !info.isSymbolicLink())
  assert.equal(realpathSync(absolute), absolute)
  const bytes = readFileSync(absolute)
  return { path: file, mode: (info.mode & 0o111) ? "100755" : "100644", bytes: bytes.length, sha256: sha256(bytes), blob: blob(bytes) }
}
function pinCheck(root) {
  for (const pin of CONFIG.pins) {
    equal(recordFile(root, pin.path), pin, "Pinned source changed: " + pin.path)
    const actual = nul(plainGit(root, ["ls-tree", "-r", "-z", CONFIG.expectedCommit, "--", pin.path]))
    assert.equal(actual.length, 1)
    assert.equal(actual[0], pin.mode + " blob " + pin.blob + "\t" + pin.path)
  }
}
function jsonc(text) {
  let result = "", quoted = false, escaped = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i], next = text[i + 1]
    if (quoted) { result += char; if (escaped) escaped = false; else if (char === "\\") escaped = true; else if (char === '"') quoted = false; continue }
    if (char === '"') { quoted = true; result += char; continue }
    if (char === "/" && next === "/") { while (i < text.length && text[i] !== "\n") i++; result += "\n"; continue }
    if (char === "/" && next === "*") { i += 2; while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) { result += text[i] === "\n" ? "\n" : " "; i++ } assert.ok(i < text.length); i++; continue }
    result += char
  }
  assert.equal(quoted, false)
  return JSON.parse(result)
}
function checkTurboDefinition(root) {
  const value = jsonc(readFileSync(path.join(root, "turbo.json"), "utf8"))
  const newGlob = "modules/backend-toolkit/skills/**", oldGlob = "modules/specialists/*/skills/**"
  for (const glob of [newGlob, oldGlob]) {
    assert.equal(value.globalDependencies.filter(item => item === glob).length, 1)
    assert.equal(value.tasks["@orchestra/cli#test"].inputs.filter(item => item === "$TURBO_ROOT$/" + glob).length, 1)
  }
  equal(value.tasks["@orchestra/backend-toolkit#test"].dependsOn, ["transit"], "Product task dependencies")
  equal(value.tasks["@orchestra/core#test"].dependsOn, ["transit", "^build"], "Core task dependencies")
  equal(value.tasks["@orchestra/cli#test"].dependsOn, ["transit"], "CLI task dependencies")
  return { newGlobalInput: newGlob, retainedGlobalInput: oldGlob, cliNewInput: "$TURBO_ROOT$/" + newGlob, cliRetainedInput: "$TURBO_ROOT$/" + oldGlob }
}
function stableGlobal({ files, hashOfInternalDependencies, ...rest }) { return rest }
function stableTask({ hash, inputs, cache, ...rest }) { return rest }
function stableRun({ id, tasks, globalCacheInputs, ...rest }) { return rest }
function taskPath(task, file) {
  const normalized = file.startsWith("$TURBO_ROOT$/") ? file.slice("$TURBO_ROOT$/".length) : path.posix.normalize(path.posix.join(task.directory, file))
  return relative(normalized)
}
function differentKeys(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => a[key] !== b[key]).sort()
}
function verifyDry(root, report) {
  assert.equal(report.execution, undefined, "Actual task execution is forbidden")
  assert.ok(Array.isArray(report.tasks))
  equal(report.tasks.filter(task => task.task === "test").map(task => task.taskId).sort(), CONFIG.selected.map(row => row.id).sort(), "Exact three test tasks")
  assert.ok(report.globalCacheInputs && report.globalCacheInputs.files)
  for (const task of report.tasks) {
    assert.equal(task.execution, undefined, "Actual task execution is forbidden")
    assert.ok(task.inputs && typeof task.hash === "string" && task.hash)
    for (const [file, value] of Object.entries(task.inputs)) { taskPath(task, file); assert.ok(typeof value === "string" && value) }
  }
  for (const selected of CONFIG.selected) {
    const task = report.tasks.find(row => row.taskId === selected.id)
    const manifest = JSON.parse(readFileSync(path.join(root, selected.manifest), "utf8"))
    assert.equal(task.package, selected.package)
    assert.equal(task.directory, path.posix.dirname(selected.manifest))
    assert.equal(task.command, manifest.scripts.test)
    equal(task.cliArguments, [], "Task arguments")
  }
}
function compareDry(baseline, observed, allowed, requiredHashes, { restored = false, skill = false } = {}) {
  equal(stableRun(observed), stableRun(baseline), "Run selection or environment mode changed")
  equal(stableGlobal(observed.globalCacheInputs), stableGlobal(baseline.globalCacheInputs), "Exogenous global inputs changed")
  equal(observed.tasks.map(task => task.taskId).sort(), baseline.tasks.map(task => task.taskId).sort(), "Task graph changed")
  const allowedSet = new Set(allowed)
  const changedGlobals = differentKeys(baseline.globalCacheInputs.files, observed.globalCacheInputs.files)
  assert.ok(changedGlobals.every(file => allowedSet.has(relative(file))), "Unexpected global file input changed")
  const changes = {}
  for (const before of baseline.tasks) {
    const after = observed.tasks.find(task => task.taskId === before.taskId)
    equal(stableTask(after), stableTask(before), "Task command, dependencies, definition or environment changed: " + before.taskId)
    const files = differentKeys(before.inputs, after.inputs).map(file => taskPath(after, file)).sort()
    assert.ok(files.every(file => allowedSet.has(file)), "Unexpected task input changed: " + before.taskId)
    if (files.length) changes[before.taskId] = files
    if (restored) { assert.equal(after.hash, before.hash, "Task hash was not restored: " + before.taskId); equal(after.inputs, before.inputs, "Task input map was not restored") }
  }
  if (restored) equal(observed.globalCacheInputs, baseline.globalCacheInputs, "Global file map or derived dependency hash was not restored")
  if (skill) {
    equal(changedGlobals, [CONFIG.existingInputs[0]], "Existing skill must change its global input")
    assert.ok(changes["@orchestra/cli#test"]?.includes(CONFIG.existingInputs[0]), "CLI explicit skill input did not change")
  }
  const hashes = {}
  for (const selected of CONFIG.selected) {
    const before = baseline.tasks.find(task => task.taskId === selected.id).hash, after = observed.tasks.find(task => task.taskId === selected.id).hash
    if (requiredHashes.includes(selected.id)) assert.notEqual(after, before, "Required task did not invalidate: " + selected.id)
    hashes[selected.id] = { baseline: before, observed: after }
  }
  return { hashes, changedGlobalFiles: changedGlobals, taskInputChanges: changes,
    internalDependencies: { baseline: baseline.globalCacheInputs.hashOfInternalDependencies, observed: observed.globalCacheInputs.hashOfInternalDependencies, treatment: "derived; exact restoration required" },
    stableCommandsAndExogenousInputs: true, restored }
}

export async function restore({ root: rootArg, evidence: evidenceArg }) {
  const { root, evidence } = locations(rootArg, evidenceArg)
  const journalPath = path.join(evidence, "restore-journal.json")
  if (!existsSync(journalPath)) return { status: "NO_JOURNAL", mutated: false }
  let restored
  try {
    const envelope = JSON.parse(readFileSync(journalPath, "utf8")), journal = envelope.journal
    assert.equal(digest(journal), envelope.sha256, "Restoration journal integrity")
    assert.equal(journal.root, root)
    assert.equal(journal.binding, CONFIG.expectedCommit)
    assert.equal(journal.helperSha256, sha256(readFileSync(fileURLToPath(import.meta.url))))
    equal(journal.backups.map(item => item.path).sort(), [...CONFIG.existingInputs, ...CONFIG.outputs].sort(), "Exact restore allowlist")
    for (const backup of journal.backups) {
      const saved = path.join(evidence, relative(backup.backup))
      assert.equal(realpathSync(saved), saved)
      const bytes = readFileSync(saved)
      assert.equal(sha256(bytes), backup.sha256)
      assert.equal(bytes.length, backup.bytes)
      const absolute = path.join(root, relative(backup.path))
      assert.equal(realpathSync(path.dirname(absolute)), path.dirname(absolute))
      if (existsSync(absolute)) {
        const stat = lstatSync(absolute)
        assert.ok(stat.isFile() && !stat.isSymbolicLink(), "Refuse to restore through a replaced path")
      }
      writeFileSync(absolute, bytes)
      chmodSync(absolute, backup.permissions)
      equal(recordFile(root, backup.path), backup.record, "Restored file identity")
      assert.equal(lstatSync(absolute).mode & 0o777, backup.permissions)
    }
    const newPath = path.join(root, CONFIG.newSkill)
    assert.equal(journal.newSkill, CONFIG.newSkill)
    const directory = path.dirname(newPath)
    assert.equal(journal.createdDirectory, path.relative(root, directory))
    if (existsSync(directory)) {
      assert.ok(lstatSync(directory).isDirectory() && !lstatSync(directory).isSymbolicLink())
      assert.equal(realpathSync(directory), directory)
      if (existsSync(newPath)) {
        assert.ok(lstatSync(newPath).isFile() && !lstatSync(newPath).isSymbolicLink())
        unlinkSync(newPath)
      }
      rmdirSync(directory)
    }
    const actual = await physical(root, journal.entries)
    equal(actual, journal.physical, "All tracked bytes and modes must be restored")
    equal(gitState(root, journal.before.index.path), journal.before, "HEAD, refs, index, status or untracked paths changed")
    const currentEnvironment = canonical(process.env)
    // A second wrapper call is independent of the original process; each restore leaves its own environment intact.
    assert.equal(canonical(process.env), currentEnvironment)
    restored = { status: "RESTORED", binding: journal.binding, trackedFiles: actual.length,
      trackedSnapshotSha256: digest(actual), head: journal.before.head, tree: journal.before.tree,
      originalIndexBytesAndMode: true, referencesUnchanged: true, statusRestored: true, newSkillAbsent: !existsSync(newPath) }
    save(evidence, "restoration.json", restored)
    return restored
  } catch (error) {
    const failure = { stage: "independent-restore", message: redact(error?.stack ?? error) }
    save(evidence, "restoration-failure.json", failure)
    if (!existsSync(path.join(evidence, "first-failure.json"))) save(evidence, "first-failure.json", failure)
    throw error
  }
}

export async function qualify({ root: rootArg, evidence: evidenceArg, expectedCommit, expectedTree, freeze }) {
  const { root, temporary, evidence } = locations(rootArg, evidenceArg)
  const began = Date.now(), originalEnvironment = canonical(process.env)
  const commands = [], cases = [], phases = []
  let active = "admission", firstFailure = null, journalReady = false, finalRestoration = null, baseline = null
  const helper = realpathSync(fileURLToPath(import.meta.url))
  const helperSha256 = sha256(readFileSync(helper))
  const privateIndex = path.join(evidence, "metadata.index")
  const baselineIndex = path.join(evidence, "original.index")
  const configPath = path.join(evidence, "probe-config.json")
  const probePath = path.join(evidence, "metadata-probe.mjs")
  const remember = error => {
    const failure = { stage: active, message: redact(error?.stack ?? error), at: new Date().toISOString() }
    if (firstFailure === null) {
      const prior = path.join(evidence, "first-failure.json")
      firstFailure = existsSync(prior) ? JSON.parse(readFileSync(prior, "utf8")) : failure
      save(evidence, "first-failure.json", firstFailure)
    }
    return failure
  }
  const command = (name, argv, { input, index, json = false, permitFailure = false } = {}) => {
    assert.match(name, /^[a-z0-9-]+$/)
    assert.ok(Date.now() - began < CONFIG.totalSeconds * 1000, "B10 overall deadline")
    assert.equal(canonical(process.env), originalEnvironment, "Inherited environment changed")
    if (index) { assert.equal(index, privateIndex); inside(temporary, index); assert.notEqual(index, baseline?.before.index.path) }
    const started = new Date().toISOString()
    const result = spawnSync("timeout", ["--signal=TERM", "--kill-after=5s", CONFIG.commandSeconds + "s", ...argv],
      { cwd: root, input, env: index ? { ...process.env, GIT_INDEX_FILE: index } : process.env,
        maxBuffer: 128 * 1024 * 1024, timeout: (CONFIG.commandSeconds + 10) * 1000, killSignal: "SIGKILL" })
    assert.equal(canonical(process.env), originalEnvironment, "Command changed inherited environment")
    const stdout = result.stdout ?? Buffer.alloc(0), stderr = result.stderr ?? Buffer.alloc(0)
    const row = { name, command: argv, cwd: root, started, finished: new Date().toISOString(),
      deadlineSeconds: CONFIG.commandSeconds, exitCode: result.status, signal: result.signal,
      error: result.error ? redact(result.error.message) : null, stdoutBytes: stdout.length, stderrBytes: stderr.length,
      environmentOverrides: index ? ["GIT_INDEX_FILE"] : [], inheritedEnvironmentUnchanged: true }
    let parsed, parseError
    if (json && result.status === 0 && !result.error) {
      try { parsed = JSON.parse(stdout.toString("utf8")) } catch (error) { parseError = error }
      if (!parseError) { const safe = sanitise(parsed); row.sanitisedStdoutSha256 = digest(safe); save(evidence, name + ".stdout.json", safe) }
    } else if (!json) {
      const text = redact(stdout.toString("utf8")); row.sanitisedStdoutSha256 = sha256(text)
      writeFileSync(path.join(evidence, name + ".stdout.log"), text)
    }
    const safeStderr = redact(stderr.toString("utf8"))
    row.sanitisedStderrSha256 = sha256(safeStderr)
    writeFileSync(path.join(evidence, name + ".stderr.log"), safeStderr)
    commands.push(row); save(evidence, "commands.json", commands)
    assert.ok(!result.error && result.signal === null, "Subprocess failed or exceeded deadline: " + name)
    if (!permitFailure) assert.equal(result.status, 0, "Command failed: " + name)
    assert.ok(!parseError, "Invalid JSON response: " + name)
    assert.ok(Date.now() - began < CONFIG.totalSeconds * 1000, "B10 overall deadline after command: " + name)
    return { status: result.status, stdout, stderr, parsed, record: row }
  }
  const gitCommand = (name, args, options = {}) => command(name, ["git", "--no-optional-locks", "--no-replace-objects", "-C", root, ...args], options)
  const snapshot = async (name, allowed) => {
    const rows = await physical(root, baseline.entries)
    const changes = changedRows(baseline.physical, rows)
    equal(changes, allowed.filter(file => file !== CONFIG.newSkill).sort(), "Exact tracked mutation footprint: " + name)
    const state = gitState(root, baseline.before.index.path)
    const { untracked, status, ...stable } = state
    const { untracked: oldUntracked, status: oldStatus, ...oldStable } = baseline.before
    equal(stable, oldStable, "Git metadata/index changed: " + name)
    equal(untracked, allowed.includes(CONFIG.newSkill) ? [CONFIG.newSkill] : oldUntracked, "Untracked path footprint: " + name)
    const added = existsSync(path.join(root, CONFIG.newSkill)) ? recordFile(root, CONFIG.newSkill) : null
    assert.equal(Boolean(added), allowed.includes(CONFIG.newSkill))
    const row = { name, trackedSnapshotSha256: digest(rows), trackedFiles: rows.length, changedTracked: changes, added,
      preservedGitMetadataAndIndex: true, status }
    phases.push(row); save(evidence, "physical-phases.json", phases)
    return row
  }
  const buildMetadataTree = (name, paths) => {
    copyFileSync(baselineIndex, privateIndex)
    assert.equal(sha256(readFileSync(privateIndex)), baseline.before.index.sha256)
    for (const [number, file] of [...paths].sort().entries()) {
      const bytes = readFileSync(path.join(root, file)), record = recordFile(root, file)
      const object = gitCommand(name + "-blob-" + number, ["hash-object", "-w", "--stdin"], { input: bytes, index: privateIndex }).stdout.toString("utf8").trim()
      assert.equal(object, record.blob)
      gitCommand(name + "-index-" + number, ["update-index", "--add", "--cacheinfo", record.mode + "," + object + "," + file], { index: privateIndex })
    }
    const tree = gitCommand(name + "-tree", ["write-tree"], { index: privateIndex }).stdout.toString("utf8").trim()
    assert.match(tree, /^[0-9a-f]{40}$/)
    return tree
  }
  const fingerprint = (name, tree) => {
    const code = "import json,runpy,sys; print(json.dumps(runpy.run_path(sys.argv[1])[\"fingerprint\"](sys.argv[2]), sort_keys=True))"
    const result = command(name, ["python3", "-c", code, path.join(root, "nix/scripts/dependency_measurement.py"), tree], { json: true }).parsed
    assert.ok(result && typeof result === "object" && !Array.isArray(result))
    assert.equal(result["bun.lock"], CONFIG.pins.find(pin => pin.path === "bun.lock").blob)
    return result
  }
  const metadata = name => command(name, [process.execPath, probePath, root, configPath], { index: privateIndex, json: true }).parsed
  const generator = (name, mode, stale = false) => {
    const result = command(name, [process.execPath, path.join(root, CONFIG.generator), "--" + mode], { json: !stale, permitFailure: stale })
    if (stale) {
      assert.notEqual(result.status, 0, "Stale generation check unexpectedly succeeded")
      assert.ok(result.stderr.toString("utf8").includes("projection:stale-or-missing:"), "Stale check failed for another reason")
      return { status: result.status, rejectedAsStale: true, command: name }
    }
    assert.equal(result.parsed.outputs, 4)
    if (mode === "check") equal(result.parsed.changed, [], "Check must not repair output")
    return result.parsed
  }
  let turbo
  const dry = name => {
    const result = command(name, [turbo, "run", "test", ...CONFIG.selected.map(item => "--filter=" + item.package), "--dry=json"], { json: true }).parsed
    verifyDry(root, result); return result
  }
  const provenance = () => {
    const actual = JSON.parse(readFileSync(path.join(root, CONFIG.outputs[2]), "utf8"))
    assert.equal(actual.format, 1); assert.equal(actual.producer, CONFIG.generator)
    equal(actual.toolchain, { bun: CONFIG.bun, packageManager: "bun@" + CONFIG.bun, grayMatter: "4.0.3" }, "Generator toolchain")
    assert.equal(actual.inputDigest, sha256(JSON.stringify(actual.inputs)), "Actual provenance input digest")
    equal(actual.inputs.map(row => row.path), [...actual.inputs.map(row => row.path)].sort(), "Sorted provenance inputs")
    assert.equal(new Set(actual.inputs.map(row => row.path)).size, actual.inputs.length)
    for (const row of [...actual.inputs, ...actual.outputs]) equal(recordFile(root, row.path), row, "Actual provenance record: " + row.path)
    equal(actual.outputs.map(row => row.path).sort(), CONFIG.outputs.filter((_, i) => i !== 2).sort(), "Exact provenance code outputs")
    return actual
  }

  const compareMetadata = (observed, control, rendered) => {
    equal(observed.resolution, baseline.metadata.resolution, "Public Core resolver changed")
    equal(observed.catalog.entrySkills, baseline.metadata.catalog.entrySkills, "Entry skill values/order changed")
    assert.equal(observed.catalog.runtimesSha256, baseline.metadata.catalog.runtimesSha256, "Runtime values changed")
    const authored = observed.catalog.authored, prior = baseline.metadata.catalog.authored
    equal(authored.keys, prior.keys, "Catalog key order")
    if (control.semantic) {
      assert.equal(authored.sqlglot.version, prior.sqlglot.version + "-b10-proof")
      assert.equal(authored.sqlglot.requirements, prior.sqlglot.requirements.replace("sqlglot==" + prior.sqlglot.version + " ", "sqlglot==" + prior.sqlglot.version + "-b10-proof "))
      assert.equal(authored.sqlglot.restSha256, prior.sqlglot.restSha256)
      assert.notEqual(authored.byEngine.sqlglot, prior.byEngine.sqlglot)
      assert.notEqual(authored.sha256, prior.sha256)
      for (const id of authored.keys.filter(id => id !== "sqlglot")) assert.equal(authored.byEngine[id], prior.byEngine[id], "Unrelated engine changed: " + id)
      equal(observed.catalog.projected, rendered ? authored : baseline.metadata.catalog.projected, "Actual generated Core catalog values")
    } else equal(observed.catalog, baseline.metadata.catalog, "Comment/skill control changed engine values")
    const expectedNavigation = structuredClone(baseline.metadata.navigation.inventory)
    const expectedFiles = structuredClone(baseline.metadata.skills.files)
    const expectedNodes = structuredClone(baseline.metadata.skills.nodes)
    if (control.newSkill) {
      expectedNavigation.total++
      const backend = expectedNavigation.sources.find(item => item.id === CONFIG.backendSourceId)
      assert.ok(backend)
      backend.files.push(CONFIG.newSkill); backend.files.sort()
      const actualNew = recordFile(root, CONFIG.newSkill), relativeNew = CONFIG.newSkill.slice((CONFIG.owner + "/skills/").length)
      expectedFiles.push({ relative: relativeNew, bytes: actualNew.bytes, sha256: actualNew.sha256 })
      expectedFiles.sort((a, b) => a.relative < b.relative ? -1 : a.relative > b.relative ? 1 : 0)
      expectedNodes.push({ name: "backend-codegen-code-b10-proof", parent: "backend-codegen-code" })
      assert.notEqual(observed.navigation.renderedSha256, baseline.metadata.navigation.renderedSha256, "Actual navigation renderer did not react")
      assert.equal(observed.navigation.matchesCommitted, false, "Temporary navigation addition must not silently repair the committed catalog")
    } else {
      assert.equal(observed.navigation.renderedSha256, baseline.metadata.navigation.renderedSha256, "Navigation should be unchanged for comments/pin data")
      assert.equal(observed.navigation.matchesCommitted, true)
    }
    if (control.skillComment) {
      const source = recordFile(root, CONFIG.existingInputs[0])
      const changed = expectedFiles.find(item => item.relative === "backend-implement/SKILL.md")
      changed.sha256 = source.sha256; changed.bytes = source.bytes
    }
    equal(observed.navigation.inventory, expectedNavigation, "Exact navigation inventory reaction")
    assert.equal(observed.navigation.committedSha256, baseline.metadata.navigation.committedSha256, "Committed navigation file changed")
    equal(observed.skills.files, expectedFiles, "Actual skill source bytes")
    equal([...observed.skills.nodes].sort((a, b) => a.name.localeCompare(b.name)), expectedNodes.sort((a, b) => a.name.localeCompare(b.name)), "Actual valid skill nodes")
  }
  const compareFingerprint = (observed, expected) => {
    const changed = differentKeys(baseline.fingerprint, observed)
    equal(changed, [...expected].sort(), "Canonical dependency fingerprint reaction")
    for (const file of expected) assert.equal(observed[file], recordFile(root, file).blob, "Fingerprint must describe the same physical bytes")
    return { inputCount: Object.keys(observed).length, changed, sha256: digest(observed),
      method: "canonical fingerprint(tree) over a private Git index tree", nixEvaluation: false, nixBuild: false }
  }
  try {
    assert.equal(CONFIG.bindingStatus, "BOUND", "Final source bindings require independent review before execution")
    assert.match(CONFIG.expectedCommit, /^[0-9a-f]{40}$/); assert.match(CONFIG.expectedTree, /^[0-9a-f]{40}$/)
    assert.equal(expectedCommit, CONFIG.expectedCommit); assert.equal(expectedTree, CONFIG.expectedTree); assert.equal(freeze, CONFIG.freeze)
    assert.equal(process.platform, "linux"); assert.equal(process.env.RUNNER_OS, "Linux"); assert.equal(process.env.CI, "true")
    assert.equal(process.env.GITHUB_REPOSITORY, CONFIG.repository)
    assert.match(process.env.GITHUB_RUN_ID ?? "", /^[1-9][0-9]*$/)
    assert.match(process.env.GITHUB_RUN_ATTEMPT ?? "", /^[1-9][0-9]*$/)
    assert.equal(realpathSync(process.env.GITHUB_WORKSPACE), root)
    inside(temporary, helper)
    assert.equal(Bun.version, CONFIG.bun)
    assert.equal(process.env.GIT_INDEX_FILE, undefined, "Caller must not override the real repository index")
    assert.equal(gitText(root, ["rev-parse", CONFIG.expectedCommit + "^{tree}"]), CONFIG.expectedTree)
    assert.equal(gitText(root, ["rev-parse", CONFIG.freeze + "^{tree}"]), CONFIG.freezeTree)
    plainGit(root, ["merge-base", "--is-ancestor", CONFIG.freeze, CONFIG.expectedCommit])
    plainGit(root, ["merge-base", "--is-ancestor", CONFIG.expectedCommit, "HEAD"])
    assert.equal(gitText(root, ["rev-parse", "--shared-index-path"]), "", "Split indexes are outside this bounded witness")
    const indexFile = path.resolve(root, gitText(root, ["rev-parse", "--git-path", "index"]))
    const before = gitState(root, indexFile)
    assert.equal(before.status, "", "Candidate must be clean")
    equal(before.untracked, [], "Unexpected untracked candidate files")
    assert.equal(existsSync(path.dirname(path.join(root, CONFIG.newSkill))), false, "Temporary skill directory must be absent")
    assert.equal(existsSync(path.join(evidence, "restore-journal.json")), false, "Reuse of an earlier evidence directory is forbidden")
    pinCheck(root)
    const definition = checkTurboDefinition(root)
    const rootManifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"))
    assert.equal(rootManifest.packageManager, "bun@" + CONFIG.bun)
    assert.equal(rootManifest.devDependencies.turbo, CONFIG.turbo)
    const node = command("node-version", ["node", "--version"]).stdout.toString("utf8").trim()
    assert.ok(new RegExp("^v" + CONFIG.nodeMajor + "\\.[0-9]+\\.[0-9]+$").test(node), "Canonical Node major version")
    const python = command("python-version", ["python3", "--version"]).stdout.toString("utf8").trim()
    turbo = realpathSync(path.join(root, "node_modules", ".bin", "turbo"))
    const turboPackage = realpathSync(Bun.resolveSync("turbo/package.json", root))
    assert.equal(JSON.parse(readFileSync(turboPackage, "utf8")).version, CONFIG.turbo)
    assert.equal(command("turbo-version", [turbo, "--version"]).stdout.toString("utf8").trim(), CONFIG.turbo)
    const entries = indexEntries(root), rows = await physical(root, entries)
    for (let i = 0; i < entries.length; i++) {
      assert.equal(rows[i].blob, entries[i].blob, "Physical source differs from index: " + entries[i].path)
      if (entries[i].mode !== "120000") assert.equal(rows[i].permissions & 0o111, entries[i].mode === "100755" ? 0o111 : 0, "Git executable mode: " + entries[i].path)
    }
    baseline = { before, entries, physical: rows }
    equal(gitState(root, indexFile), before, "Admission changed repository state")
    copyFileSync(indexFile, baselineIndex)
    const backupDirectory = path.join(evidence, "backups")
    mkdirSync(backupDirectory)
    const backups = [...CONFIG.existingInputs, ...CONFIG.outputs].map((file, number) => {
      const absolute = path.join(root, file), bytes = readFileSync(absolute)
      const backup = "backups/" + number + ".bin"
      writeFileSync(path.join(evidence, backup), bytes, { flag: "wx", mode: 0o600 })
      return { path: file, backup, sha256: sha256(bytes), bytes: bytes.length, permissions: lstatSync(absolute).mode & 0o777, record: recordFile(root, file) }
    })
    const journal = { format: 1, root, binding: CONFIG.expectedCommit, helperSha256, before, entries, physical: rows, backups,
      newSkill: CONFIG.newSkill, createdDirectory: path.posix.dirname(CONFIG.newSkill) }
    writeFileSync(path.join(evidence, "restore-journal.json"), JSON.stringify({ journal, sha256: digest(journal) }) + "\n", { flag: "wx" })
    journalReady = true
    writeFileSync(configPath, JSON.stringify(CONFIG) + "\n", { flag: "wx" })
    writeFileSync(probePath, PROBE, { flag: "wx" })
    save(evidence, "admission.json", { status: "ADMITTED", sourceCommit: CONFIG.expectedCommit, sourceTree: CONFIG.expectedTree,
      actualHead: before.head, actualHeadTree: before.tree, freeze: CONFIG.freeze, runId: process.env.GITHUB_RUN_ID,
      runAttempt: process.env.GITHUB_RUN_ATTEMPT, repository: process.env.GITHUB_REPOSITORY,
      toolchains: { bun: Bun.version, installedNode: node, python, turbo: CONFIG.turbo },
      helperSha256, probeSha256: sha256(PROBE), sourcePins: CONFIG.pins, definitions: definition,
      inheritedEnvironmentUnchanged: true, privateIndexScope: "Only Git metadata and actual source/navigation probe subprocesses",
      footprintOnly: { nixEvaluation: false, nixBuild: false }, noClaims: CONFIG.noClaims })
    active = "baseline"
    generator("baseline-generation-check", "check")
    const tree = buildMetadataTree("baseline", [])
    assert.equal(tree, before.tree, "Baseline metadata tree must be the actual checked-out Q tree")
    baseline.fingerprint = fingerprint("baseline-dependency-fingerprint", tree)
    baseline.metadata = metadata("baseline-source-metadata")
    equal(baseline.metadata.catalog.authored, baseline.metadata.catalog.projected, "Initial source/generated catalog equality")
    equal([...baseline.metadata.catalog.entrySkills].sort(), [...CONFIG.entrySkills].sort(), "Initial entry roots")
    assert.equal(baseline.metadata.navigation.matchesCommitted, true)
    assert.equal(baseline.metadata.navigation.inventory.sources.find(item => item.id === CONFIG.backendSourceId).files.length, 60)
    assert.equal(baseline.metadata.skills.files.length, 61)
    assert.equal(baseline.metadata.skills.nodes.length, 60)
    baseline.provenance = provenance()
    baseline.dry = dry("baseline-turbo")
    await snapshot("baseline", [])
    save(evidence, "baseline.json", { sourceCommit: CONFIG.expectedCommit, actualHead: before.head, metadataTree: tree,
      dependencyFingerprintSha256: digest(baseline.fingerprint), inputCount: Object.keys(baseline.fingerprint).length,
      provenanceInputDigest: baseline.provenance.inputDigest, provenanceInputs: baseline.provenance.inputs.length,
      engineCatalogSha256: baseline.metadata.catalog.authored.sha256, navigationSha256: baseline.metadata.navigation.renderedSha256,
      selectedHashes: Object.fromEntries(CONFIG.selected.map(item => [item.id, baseline.dry.tasks.find(task => task.taskId === item.id).hash])),
      trackedSnapshotSha256: digest(rows), inheritedEnvironmentUnchanged: true })
    const controls = [
      { id: "existing-skill-comment", file: CONFIG.existingInputs[0], skillComment: true,
        transform: before => before + "\n<!-- B10 temporary skill input qualification. -->\n" },
      { id: "semantic-pin", file: CONFIG.existingInputs[1], semantic: true,
        transform: before => {
          const old = 'const VERSION = "30.21.0"', next = 'const VERSION = "30.21.0-b10-proof"'
          assert.equal(before.split(old).length, 2); const after = before.replace(old, next)
          assert.equal(after.replace(next, old), before); return after
        } },
      { id: "catalog-source-comment", file: CONFIG.existingInputs[2],
        transform: before => {
          const old = "\nexport const ENGINES = {", next = "\n// B10 temporary provenance source input.\nexport const ENGINES = {"
          assert.equal(before.split(old).length, 2); const after = before.replace(old, next)
          assert.equal(after.replace(next, old), before); return after
        } },
      { id: "new-valid-skill", file: CONFIG.newSkill, newSkill: true,
        text: "---\nname: backend-codegen-code-b10-proof\ndescription: Temporary input qualification fixture.\nwhen: Inspecting this temporary qualification node.\nnot-when: Doing ordinary product work.\n---\n\n# Temporary qualification node\n\nThis file exists only during the bounded input witness and is removed before completion.\n" },
    ]
    for (const control of controls) {
      active = control.id
      const original = control.newSkill ? null : readFileSync(path.join(root, control.file))
      if (control.newSkill) {
        mkdirSync(path.dirname(path.join(root, control.file)))
        writeFileSync(path.join(root, control.file), control.text, { flag: "wx", mode: 0o644 })
      } else {
        const beforeText = original.toString("utf8")
        assert.equal(Buffer.from(beforeText).equals(original), true, "Lossless text mutation")
        const afterText = control.transform(beforeText)
        assert.notEqual(afterText, beforeText)
        writeFileSync(path.join(root, control.file), afterText)
      }
      const stale = generator(control.id + "-stale-check", "check", true)
      await snapshot(control.id + "-before-render", [control.file])
      const beforeTree = buildMetadataTree(control.id + "-input", [control.file])
      const beforeFingerprint = fingerprint(control.id + "-input-dependencies", beforeTree)
      const inputMeasurement = compareFingerprint(beforeFingerprint, [control.file])
      const beforeMetadata = metadata(control.id + "-input-metadata")
      compareMetadata(beforeMetadata, control, false)
      let inputTurbo = null
      if (!control.newSkill) {
        const observed = dry(control.id + "-input-turbo")
        inputTurbo = compareDry(baseline.dry, observed, [control.file],
          control.skillComment ? CONFIG.selected.map(item => item.id) : ["@orchestra/backend-toolkit#test"], { skill: Boolean(control.skillComment) })
      }
      const generated = generator(control.id + "-render", "write")
      const changedOutputs = [CONFIG.outputs[2], ...(control.semantic ? [CONFIG.outputs[0]] : [])].sort()
      equal([...generated.changed].sort(), changedOutputs, "Exact actual generated output changes")
      generator(control.id + "-rendered-check", "check")
      const afterProvenance = provenance()
      const oldInputMap = Object.fromEntries(baseline.provenance.inputs.map(row => [row.path, canonical(row)]))
      const newInputMap = Object.fromEntries(afterProvenance.inputs.map(row => [row.path, canonical(row)]))
      equal(differentKeys(oldInputMap, newInputMap), [control.file], "Exactly the mutated authorial input in provenance")
      assert.equal(afterProvenance.inputs.length, baseline.provenance.inputs.length + (control.newSkill ? 1 : 0))
      assert.notEqual(afterProvenance.inputDigest, baseline.provenance.inputDigest, "Provenance digest did not react")
      equal(afterProvenance.valueClosure, baseline.provenance.valueClosure, "Value import closure changed unexpectedly")
      const changed = [control.file, ...changedOutputs].sort()
      await snapshot(control.id + "-rendered", changed)
      const renderedTree = buildMetadataTree(control.id + "-rendered", changed)
      const renderedFingerprint = fingerprint(control.id + "-rendered-dependencies", renderedTree)
      const renderedMeasurement = compareFingerprint(renderedFingerprint, changed)
      const afterMetadata = metadata(control.id + "-rendered-metadata")
      compareMetadata(afterMetadata, control, true)
      let renderedTurbo = null
      if (!control.newSkill) {
        const observed = dry(control.id + "-rendered-turbo")
        renderedTurbo = compareDry(baseline.dry, observed, changed, CONFIG.selected.map(item => item.id), { skill: Boolean(control.skillComment) })
      }
      cases.push({ id: control.id, status: "OBSERVED_PENDING_RESTORE", input: recordFile(root, control.file), stale,
        sourceCatalog: { baseline: baseline.metadata.catalog.authored.sha256, beforeRender: beforeMetadata.catalog.authored.sha256, afterRender: afterMetadata.catalog.authored.sha256,
          projectedBefore: beforeMetadata.catalog.projected.sha256, projectedAfter: afterMetadata.catalog.projected.sha256, semanticMutation: Boolean(control.semantic) },
        navigation: { baseline: baseline.metadata.navigation.renderedSha256, observed: afterMetadata.navigation.renderedSha256,
          baselineTotal: baseline.metadata.navigation.inventory.total, observedTotal: afterMetadata.navigation.inventory.total,
          committedCatalogUntouched: true, rendererReacted: Boolean(control.newSkill) },
        provenance: { baseline: baseline.provenance.inputDigest, observed: afterProvenance.inputDigest, changedInputs: [control.file], changedOutputs },
        inputTree: beforeTree, renderedTree, inputMeasurement, renderedMeasurement, inputTurbo, renderedTurbo,
        newSkillTurboOmitted: Boolean(control.newSkill), omissionReason: control.newSkill ? "The existing tracked skill proves both Turbo globs; the new path is staged only in the metadata index." : null })
      save(evidence, "cases.json", cases)
      active = control.id + "-restore"
      await restore({ root, evidence })
      generator(control.id + "-restored-check", "check")
      const restoredTree = buildMetadataTree(control.id + "-restored", [])
      assert.equal(restoredTree, before.tree)
      equal(fingerprint(control.id + "-restored-dependencies", restoredTree), baseline.fingerprint, "Restored dependency map")
      equal(metadata(control.id + "-restored-metadata"), baseline.metadata, "Restored semantic/navigation/skill metadata")
      equal(provenance(), baseline.provenance, "Restored provenance")
      const restoredTurbo = dry(control.id + "-restored-turbo")
      const restored = compareDry(baseline.dry, restoredTurbo, [], [], { restored: true })
      await snapshot(control.id + "-restored", [])
      cases[cases.length - 1].status = "PASS"
      cases[cases.length - 1].restoration = restored
      save(evidence, "cases.json", cases)
    }
  } catch (error) {
    remember(error)
  } finally {
    active = "final-restoration"
    if (journalReady) {
      try { finalRestoration = await restore({ root, evidence }); pinCheck(root) } catch (error) { remember(error) }
    }
    if (canonical(process.env) !== originalEnvironment) remember(new Error("Inherited environment changed"))
    if (Date.now() - began >= CONFIG.totalSeconds * 1000) remember(new Error("B10 overall deadline after mandatory restoration"))
    const summary = { format: 1, status: firstFailure ? "FAIL" : cases.length === 4 && cases.every(item => item.status === "PASS") ? "PASS" : "INCOMPLETE",
      sourceCommit: CONFIG.expectedCommit, sourceTree: CONFIG.expectedTree, freeze: CONFIG.freeze,
      actualHead: baseline?.before.head ?? null, helperSha256, cases: cases.map(({ id, status }) => ({ id, status })),
      firstFailure, finalRestoration, commandCount: commands.length, seconds: (Date.now() - began) / 1000,
      inheritedEnvironmentUnchanged: canonical(process.env) === originalEnvironment,
      noTestsExecutedUnderMutation: true,
      sourceRestorationVerified: journalReady ? finalRestoration?.status === "RESTORED" : null,
      referencesAndOriginalIndexVerified: journalReady ? finalRestoration?.status === "RESTORED" : null,
      indexScope: "Private index only for metadata/inventory; original index compared byte-for-byte",
      limitations: CONFIG.noClaims }
    save(evidence, "summary.json", summary)
  }
  if (firstFailure) throw new Error("B10 failed at " + firstFailure.stage + "; first-failure.json and restoration receipts were preserved")
  assert.equal(cases.length, 4); assert.ok(cases.every(item => item.status === "PASS"))
  return JSON.parse(readFileSync(path.join(evidence, "summary.json"), "utf8"))
}
