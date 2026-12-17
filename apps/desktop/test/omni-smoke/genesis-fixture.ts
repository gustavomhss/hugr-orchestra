// Synthetic product-test data only. Never reads, approves or activates a production corpus.
import { createHash, randomUUID } from "node:crypto"
import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:net"
import path from "node:path"

const scopes = ["orchestra.s1", "orchestra.interfaces", "orchestra.s3.agents", "atlas-continuity-rag-genesis", "s5-isolated-20261129"] as const
const actor = "synthetic-packaged-desktop-fixture"
const sha = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const fixtureEnv = { ATLAS_ACTOR: actor, ATLAS_RATIFY_TOKEN: "synthetic-fixture-only" }
type Result = { stdout: string; stderr: string; exit: number }
type Run = (args: string[], extraEnv?: Record<string, string>) => Promise<Result>
type Prepared = { candidate_id: string; candidate: { contract: string; criteria: string[]; entries: { key: string; artifact: { result: string }; inputs_id: string }[] } }

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
async function json<T>(run: Run, args: string[], env?: Record<string, string>): Promise<T> {
  const result = await run(args, env)
  check(result.exit === 0, `Synthetic Genesis ${args[0]} failed: ${JSON.stringify(result)}`)
  return JSON.parse(result.stdout) as T
}
async function put(root: string, relative: string, value: string | Uint8Array) {
  const destination = path.join(root, relative)
  await mkdir(path.dirname(destination), { recursive: true })
  await writeFile(destination, value, { flag: "wx" })
  return destination
}
async function putJSON(root: string, relative: string, value: unknown) {
  return put(root, relative, JSON.stringify(value, null, 2) + "\n")
}
async function reference(root: string, relative: string, text: string) {
  await put(root, relative, text)
  return { payload_path: relative, sha256: sha(text) }
}
function git(root: string, env: Record<string, string>, args: string[]) {
  const result = Bun.spawnSync(["git", "-c", "user.name=Genesis synthetic fixture", "-c", "user.email=fixture@invalid.example",
    "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], {
    cwd: root, env: { ...env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" }, stderr: "pipe",
  })
  check(result.exitCode === 0, "Synthetic fixture git failed: " + result.stderr.toString())
  return result.stdout.toString().trim()
}
async function init(root: string, env: Record<string, string>, scope: string, generation: boolean) {
  await mkdir(root, { recursive: true })
  await put(root, ".gitignore", ".atlas/\n")
  await put(root, "src/fixture.ts", "export const syntheticFixture = true\n")
  await mkdir(path.join(root, ".atlas", "cas"), { recursive: true })
  await putJSON(root, ".atlas/policy.json", { t0Heuristic: { keywords: [] }, authz: { scopes: { [scope]: [actor] } } })
  await put(root, generation ? ".atlas/genesis-generation" : ".atlas/genesis-runtime",
    generation ? "orchestra-atlas-genesis-generation/v1\n" : "orchestra-atlas-genesis/v1\n")
  git(root, env, ["init", "-q"])
  git(root, env, ["add", ".gitignore", "src/fixture.ts"])
  git(root, env, ["commit", "-qm", "Synthetic source fixture"])
  return git(root, env, ["rev-parse", "HEAD"])
}
async function store(root: string, scope: typeof scopes[number], index: number, control: string, run: Run, env: Record<string, string>) {
  const revision = await init(root, env, scope, false)
  const key = `fixture.s${index + 1}.entry`
  const text = `# Synthetic S${index + 1} fixture\n\n## Use\nSynthetic source fixture only; not campaign evidence.\n`
  const protocol = await reference(root, "native/protocol.md", "Synthetic package protocol only.\n")
  const oracle = await reference(root, "native/oracle.md", "Synthetic fixture acceptance only.\n")
  const recipe = await reference(root, "native/recipe.md", "Synthetic fixture recipe.\n")
  const producerRequest = await reference(root, "native/producer-request.md", "Synthetic producer request.\n")
  const producerResponse = await reference(root, "native/producer-response.md", "Synthetic producer response.\n")
  const semanticA = await reference(root, "native/semantic-a.md", "Synthetic semantic A; not a real judge decision.\n")
  const semanticB = await reference(root, "native/semantic-b.md", "Synthetic semantic B; not a real judge decision.\n")
  await put(root, "native/body.md", text)
  const source = await readFile(path.join(root, "src/fixture.ts"))
  const sourceBlob = git(root, env, ["rev-parse", "HEAD:src/fixture.ts"])
  await putJSON(root, "native/package.json", {
    schema: "genesis-native-package/v1", campaign: "synthetic-packaged-desktop-fixture", protocol_epoch: "fixture",
    results_epoch: "fixture", session: `S${index + 1}`, source_revision: revision, protocol_ref: protocol,
    scope, package_state: "SYNTHETIC_FIXTURE", contract: { criteria: ["synthetic-fixture-only"], oracle_ref: oracle },
    required_artifact_keys: [key], artifacts: [{
      key, scope, title: `Synthetic S${index + 1} fixture`, layer: 4, need: "entry",
      body: { path: "body.md", encoding: "utf-8", byte_length: Buffer.byteLength(text), sha256: sha(text) },
      authority: { scope, basis: "Synthetic product test only; not campaign authority" },
      validity: "supported", gaps: [], evidence: ["synthetic-fixture-only"],
      input_keys: ["file:src/fixture.ts", "file:native/recipe.md"],
      source_refs: [{ commit: revision, path: "src/fixture.ts", git_blob_sha: sourceBlob, sha256: sha(source) }],
      recipe_ref: recipe, build_dependencies: [], navigation: [],
      producer_request_ref: producerRequest, producer_response_ref: producerResponse,
      semantic_review_refs: [semanticA, semanticB], runtime_receipt_refs: [],
    }], roots: { entry: key }, missing_required_artifact_keys: [], known_limits: ["Synthetic fixture only, never production evidence"],
  })
  const preparedPath = path.join(control, `s${index + 1}-prepared.json`)
  const prepared = await json<Prepared>(run, ["prepare", root, "native/package.json", preparedPath], fixtureEnv)
  const request = await reference(root, "native/binding-request.json", JSON.stringify(prepared))
  const reviewers = ["synthetic-fixture-a", "synthetic-fixture-b"]
  const decisions = await Promise.all(reviewers.map(async (reviewer, i) => {
    const response = await reference(root, `native/binding-${i}.txt`, `Synthetic test-only binding: ${reviewer} ${prepared.candidate_id}\n`)
    return {
      reviewer, decision_id: "sha256:" + response.sha256, decision_id_kind: "response-sha256",
      purpose: "runtime-import-binding", candidate_id: prepared.candidate_id, contract: prepared.candidate.contract,
      verdict: "PASS", criteria: prepared.candidate.criteria.map((id) => ({ id, verdict: "PASS" })),
      entries: prepared.candidate.entries.map((entry) => ({ key: entry.key, result: entry.artifact.result, inputs: entry.inputs_id })),
      request_ref: request, response_ref: response,
    }
  }))
  await putJSON(root, "native/approval.json", {
    schema: "genesis-native-binding-approval/v1", purpose: "runtime-import-binding",
    candidate_id: prepared.candidate_id, contract: prepared.candidate.contract, reviewers, decisions,
  })
  const publication = await json<{ kind: string; ownership: string; emission: { ok: boolean; data: { emitted: boolean } } }>(
    run, ["publish", root, preparedPath, "native/approval.json"], fixtureEnv)
  check(publication.kind === "publication-attempt" && publication.emission.ok && publication.emission.data.emitted, "Synthetic store not published")
  return { mount: { scope, root, manifest: publication.ownership, candidate: prepared.candidate_id }, text, key }
}
type Registry = { schema: string; projects: { project: string; generation: string; carrier: string; executable: string; executableSha256: string; request: string }[] }
type Library = { kind: string; generation?: string; documents?: { scope: string; key: string; text: string; reviews: { reviewer: string }[] }[] }

async function availablePort() {
  const socket = createServer()
  await new Promise<void>((resolve, reject) => {
    socket.once("error", reject)
    socket.listen(0, "127.0.0.1", resolve)
  })
  const address = socket.address()
  check(address && typeof address !== "string", "No local port")
  const port = address.port
  await new Promise<void>((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()))
  return port
}

type StageInput = { runtimeRevision: string; env: Record<string, string>; run: Run }

async function fixtureHome(input: string) {
  const home = await realpath(input)
  check(home.startsWith("/tmp/") || home.startsWith("/home/runner/") || home.startsWith("/var/tmp/"), "Fixture must use a disposable hosted temporary root")
  return home
}

async function stageFixture(home: string, input: StageInput, afterCarrier?: () => Promise<void>) {
  const control = path.join(home, "synthetic-control")
  const bundle = path.join(home, "synthetic-bundle")
  const carrier = path.join(bundle, "carrier")
  await mkdir(control)
  await init(carrier, input.env, "genesis-root", true)
  await afterCarrier?.()
  const stores = []
  for (const [index, scope] of scopes.entries())
    stores.push(await store(path.join(bundle, "stores", scope), scope, index, control, input.run, input.env))
  const mounts = stores.map((item) => item.mount)
  const domains = mounts.map(({ root: _root, ...domain }) => domain)
  const stage = await putJSON(control, "stage.json", { mounts, selection: {
    kind: "genesis-root-generation", version: 1, runtime_revision: input.runtimeRevision, parent: null, domains,
  } })
  const staged = await json<{ kind: string; generation: string }>(input.run, ["generation-stage", carrier, stage], fixtureEnv)
  check(staged.kind === "staged", "Synthetic generation was not staged")
  const activate = await putJSON(control, "activate.json", { mounts, generation: staged.generation })
  const activated = await json<{ kind: string; generation: string }>(input.run, ["generation-activate", carrier, activate], fixtureEnv)
  check(activated.kind === "active" && activated.generation === staged.generation, "Synthetic generation was not activated")
  return { control, bundle, carrier, stores, mounts, domains, activated }
}

async function verifyRequestBinding(
  { control, carrier, mounts, activated }: Awaited<ReturnType<typeof stageFixture>>, runReader: Run,
) {
  // Operates only on the disposable five-store fixture above, never the campaign corpus.
  const probe = await putJSON(control, "binding-read.json", { mounts })
  const args = ["generation-read", carrier, probe]
  const legacy = await json<Record<string, unknown>>(runReader, args)
  check(!("requestBinding" in legacy), "Legacy generation-read leaked binding")
  type Bound = { generation: string; requestBinding: { schema: string; requestSha256: string; mounts: typeof mounts } }
  const readBound = () => json<Bound>(runReader, [...args, "--request-binding"])
  const bound = await readBound()
  check(bound.generation === activated.generation && bound.requestBinding.schema === "atlas-generation-request-binding/v1"
    && bound.requestBinding.requestSha256 === sha(await readFile(probe)), "Receipt did not bind exact request")
  check(bound.requestBinding.mounts.length === mounts.length && mounts.every(expected => {
    const got = bound.requestBinding.mounts.find(m => m.scope === expected.scope)
    return got && got.root === expected.root && got.manifest === expected.manifest && got.candidate === expected.candidate
  }), "Receipt did not bind verified mounts")
  await writeFile(probe, JSON.stringify({ mounts }))
  const changed = await readBound()
  check(changed.requestBinding.requestSha256 !== bound.requestBinding.requestSha256 &&
    changed.requestBinding.requestSha256 === sha(await readFile(probe)), "Request bytes not distinguished")
  for (const corrupt of [
    { ...mounts[0]!, candidate: "0".repeat(64) },
    { ...mounts[0]!, root: control },
    { ...mounts[0]!, manifest: "0".repeat(64) },
  ]) {
    await writeFile(probe, JSON.stringify({ mounts: [corrupt, ...mounts.slice(1)] }))
    const refusal = await runReader([...args, "--request-binding"])
    check(refusal.exit !== 0 && !refusal.stdout.trim(), "Invalid request emitted a binding")
  }
  await writeFile(probe, JSON.stringify({ mounts, query: {} }))
  check((await runReader([...args, "--request-binding"])).exit !== 0, "Unexpected query binding")
  return ["legacy-no-binding", "exact-request-digest", "verified-mounts", "reserialized-request",
    "wrong-candidate", "wrong-root", "wrong-manifest", "query-binding-refused"] as const
}

export async function proveGeneratedRuntimeBinding(input: StageInput & { home: string }) {
  const fixture = await stageFixture(await fixtureHome(input.home), input)
  return { scopes: fixture.mounts.length, cases: await verifyRequestBinding(fixture, input.run) }
}

export async function proveGovernedFixture(input: { home: string; userData: string; project: string; binary: string; cacheReader: string; packagedDigest: string; runtimeRevision: string; env: Record<string, string>; run: Run }) {
  const home = await fixtureHome(input.home)
  const unrelated = path.join(home, "unrelated-project")
  const fixture = await stageFixture(home, input, async () => {
    await init(input.project, input.env, "synthetic-project", false)
    await init(unrelated, input.env, "synthetic-unrelated-project", false)
  })
  const { bundle, stores, domains, activated } = fixture
  await putJSON(bundle, "bundle.json", { schema: "orchestra-atlas-genesis-bundle/v1", generation: activated.generation, mounts: domains })
  const installed = await json<{ kind: string; registry: string; generation: string }>(
    input.run, ["install-bundle", input.project, bundle, input.userData])
  check(installed.kind === "installed" && installed.generation === activated.generation, "Governed fixture install did not complete")
  const registry = JSON.parse(await readFile(installed.registry, "utf8")) as Registry
  check(registry.projects.length === 1, "Registry did not isolate the project")
  const config = registry.projects[0]!
  check(config.project === await realpath(input.project) && config.generation === activated.generation &&
    config.executableSha256 === input.packagedDigest && config.executable !== input.cacheReader &&
    config.executable.startsWith(path.join(input.userData, "atlas-genesis", "bundles") + path.sep),
    "Installed generation does not pin its private reader")
  // Remove the original transport and remove the CLI cache companion from its original name.
  // The actual server must still serve every document through the private, verified reader.
  await rm(bundle, { recursive: true })
  await rename(input.cacheReader, input.cacheReader + ".fixture-away")
  const password = randomUUID()
  const port = await availablePort()
  const server = Bun.spawn([input.binary, "serve", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: home, env: { ...input.env, ORCHESTRA_ATLAS_GENESIS_CONFIG: installed.registry,
      ORCHESTRA_CLIENT: "desktop", ORCHESTRA_SERVER_USERNAME: "orchestra", ORCHESTRA_SERVER_PASSWORD: password },
    stdout: "pipe", stderr: "pipe", stdin: "ignore",
  })
  const stdout = new Response(server.stdout).text()
  const stderr = new Response(server.stderr).text()
  try {
    const headers = { authorization: "Basic " + Buffer.from("orchestra:" + password).toString("base64") }
    const base = `http://127.0.0.1:${port}`
    let ready = false
    const deadline = Date.now() + 60_000
    while (Date.now() < deadline && server.exitCode === null) {
      ready = await fetch(base + "/api/health", { headers, signal: AbortSignal.timeout(1000) })
        .then((r) => r.ok).catch(() => false)
      if (ready) break
      await Bun.sleep(200)
    }
    check(ready, "Installed CLI server did not become healthy")
    async function library(project: string) {
      const url = new URL("/api/atlas/genesis/knowledge", base)
      url.searchParams.set("location[directory]", project)
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) })
      const body = await response.text()
      return { status: response.status, body, data: response.ok ? (JSON.parse(body) as { data: Library }).data : undefined }
    }
    const first = await library(input.project)
    const docs = first.data?.documents
    check(first.status === 200 && first.data?.kind === "knowledge" && first.data.generation === activated.generation &&
      docs?.length === scopes.length, "Atlas failed five-scope fixture read: " + first.body)
    for (const item of stores) {
      const doc = docs!.find((d) => d.scope === item.mount.scope && d.key === item.key)
      check(doc?.text === item.text && doc.reviews.map((r) => r.reviewer).sort().join(",") === "synthetic-fixture-a,synthetic-fixture-b",
        "Atlas document body or exact binding differed")
    }
    const other = await library(unrelated)
    check(other.status === 200 && other.data?.kind === "not-configured", "Atlas leaked a corpus into an unrelated project")
    await writeFile(config.executable, "synthetic altered reader")
    const denied = await library(input.project)
    check(!denied.data?.documents?.length && denied.status !== 200, "Atlas served documents after managed-reader tampering")
    return { generation: activated.generation, count: docs!.length, scopes: stores.map((item) => item.mount.scope),
      bodies: stores.map((item) => ({ key: item.key, sha256: sha(item.text) })),
      privateReaderSha256: config.executableSha256, unrelatedProject: other.data?.kind, tamperedReaderStatus: denied.status,
      scope: "synthetic five-scope fixture, no campaign docs or actual judge approvals" }
  } finally {
    server.kill("SIGTERM")
    const stopped = await Promise.race([server.exited.then(() => true), Bun.sleep(5000).then(() => false)])
    if (!stopped) { server.kill("SIGKILL"); await server.exited }
    if (!stopped || server.exitCode !== 0 && server.exitCode !== 143) {
      console.log("GENESIS_FIXTURE_SERVER_LOG " + (await stdout).slice(-3000) + "\n" + (await stderr).slice(-3000))
    }
    await rename(input.cacheReader + ".fixture-away", input.cacheReader)
  }
}
