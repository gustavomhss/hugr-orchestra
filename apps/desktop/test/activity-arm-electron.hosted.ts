import assert from "node:assert/strict"
import { createServer, request } from "node:http"
import { chmod, chown, copyFile, lstat, mkdir, mkdtemp, open, readFile, readdir, rename, rm, utimes, writeFile } from "node:fs/promises"
import { createHash } from "node:crypto"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import type { ActivityArm } from "@orchestra/schema/activity-arm"
import type { ActivityApply } from "@orchestra/schema/activity-apply"
import type { ActivityRestore } from "@orchestra/schema/activity-restore"
import type { ActivityEmpty } from "@orchestra/schema/activity-empty"
import type { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import type { ActivityMove } from "@orchestra/schema/activity-move"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { ArtifactCustodyChannel } from "@orchestra/core/capability/artifact/custody-channel"
import { createArtifactWorkbook, verifyArtifactWorkbook } from "@orchestra/core/test/artifact-xlsx-fixture"
import type { MessageBoxOptions } from "electron"
import { fakeLLM, provider } from "@orchestra/omni-campaign/lib"
import { redactLog } from "../src/main/log-redact"

const desktop = process.cwd()
const projectID = "activity-fixture"
const copyProjectID = "activity-copy-fixture"
const copyPairID = "activity-fixture-pair"
const attestProjectID = "activity-attest-fixture"
const attestCopyProjectID = "activity-attest-copy-fixture"
const attestCopyPairID = "activity-attest-pair"
const python = "/usr/bin/python3"
const restoreStatePath = ActivityPrivateChannel.restoreStatePath

async function parent() {
  const uid = Number(process.env.ACTIVITY_ARM_UID)
  const gid = Number(process.env.ACTIVITY_ARM_GID)
  const addon = process.env.HUGR_FABRIC_ADDON
  const supervisor = process.env.HUGR_FABRIC_SUPERVISOR
  const compiledCli = process.env.ACTIVITY_CUSTODY_CLI
  const packaged = process.env.ACTIVITY_PACKAGED_EXECUTABLE
  const outerDisplay = process.env.DISPLAY
  const outerAuthority = process.env.XAUTHORITY
  if (process.platform !== "linux" || process.env.CI !== "true" || process.getuid?.() !== 0 ||
    !Number.isSafeInteger(uid) || uid <= 0 || !Number.isSafeInteger(gid) || gid <= 0 ||
    !addon || !supervisor || !compiledCli ||
    (packaged ? !process.env.ACTIVITY_PACKAGED_EVIDENCE_DIR || !await Bun.file(packaged).exists() :
      !process.env.ACTIVITY_MOVE_UI_FILE || !await Bun.file(process.env.ACTIVITY_MOVE_UI_FILE).exists() ||
      !process.env.ACTIVITY_ATTEST_UI_DIR || !await Bun.file(join(process.env.ACTIVITY_ATTEST_UI_DIR, "attestation-ui.js")).exists()) ||
    !process.env.ACTIVITY_MOVE_EVIDENCE_FILE || !process.env.ACTIVITY_MOVE_SOURCE_SHA ||
    !outerDisplay || !outerAuthority || !Bun.which("xdotool") || !Bun.which("xwd") ||
    !Bun.which("weston") || !await Bun.file(python).exists()) {
    throw new Error("Activity proof requires the hosted Weston fixture, an ordinary Desktop UID and GID, and Python")
  }
  await chmod(outerAuthority, 0o600)
  const authorityFile = await lstat(outerAuthority)
  assert.ok(authorityFile.isFile() && authorityFile.uid === 0 && (authorityFile.mode & 0o077) === 0,
    "the outer display credential must be private to root")
  const id = `orchestra-activity-apply-${process.pid}-${crypto.randomUUID()}`
  const root = join("/var/lib", id)
  const runtime = join("/run", id)
  const session = join(runtime, "session")
  const socketPath = join(runtime, "custody.sock")
  const wayland = join(runtime, "wayland.sock")
  const credential = join(root, "desktop.credential")
  const worktree = join(root, "worktrees", "worktree")
  const source = join(worktree, ".turbo")
  const emptySource = join(worktree, "node_modules")
  const installedCli = join(dirname(compiledCli!), "orchestra")
  assert.ok(await Bun.file(installedCli).exists(), "installed Orchestra CLI must be built alongside custody")
  const omni = join(root, "omni")
  const custodyCli = join(omni, "orchestra-activity-custody")
  const nativeAddon = join(omni, "libhugr_fabric_node.so")
  const nativeSupervisor = join(omni, "hugr-fabric-supervisor")
  const secret = crypto.getRandomValues(new Uint8Array(32))
  const frame = ActivityPrivateChannel.frame(secret)
  const signer = await ActivityPrivateChannel.signer(secret).finally(() => secret.fill(0))
  const launchBroker = (credentialFrame: Uint8Array, address = socketPath) => {
    const broker = Bun.spawn([custodyCli, "--root", root, "--socket", address], {
      stdin: "pipe", stdout: "inherit", stderr: "inherit",
      env: { PATH: process.env.PATH, HOME: root, HUGR_FABRIC_ADDON: nativeAddon, HUGR_FABRIC_SUPERVISOR: nativeSupervisor },
    })
    broker.stdin.write(credentialFrame)
    broker.stdin.end()
    return broker
  }
  const brokers: ReturnType<typeof launchBroker>[] = []
  let weston: { kill(signal: NodeJS.Signals): void; exited: Promise<number> } | undefined
  const refuseBroker = async (reason: string, address = socketPath) => {
    const temporarySecret = crypto.getRandomValues(new Uint8Array(32))
    const temporaryFrame = ActivityPrivateChannel.frame(temporarySecret)
    temporarySecret.fill(0)
    const invalid = launchBroker(temporaryFrame, address)
    brokers.push(invalid)
    try {
      const exit = await Promise.race([invalid.exited, delay(15_000, undefined, { ref: false })])
      assert.ok(exit !== undefined && exit !== 0, reason)
      await assert.rejects(lstat(address), { code: "ENOENT" })
    } finally {
      temporaryFrame.fill(0)
    }
  }
  const signed = async (endpoint: ActivityPrivateChannel.ArmPath, key = signer) => {
    const body = "{}"
    const nonce = ActivityPrivateChannel.applyNonce()
    const response = await unixRequest(socketPath, endpoint, body, {
      [ActivityPrivateChannel.nonceHeader]: nonce,
      [ActivityPrivateChannel.macHeader]: await key.signArm("arm-request", endpoint, nonce, body),
    })
    assert.equal(response.status, 200, `custody request failed at ${endpoint}`)
    assert.ok(await key.verifyArm("arm-response", endpoint, nonce, response.mac, response.body))
    return JSON.parse(response.body)
  }
  const probe = async (key: typeof signer) => {
    const nonce = ActivityPrivateChannel.nonce()
    const response = await unixRequest(socketPath, ActivityPrivateChannel.path, "", {
      [ActivityPrivateChannel.nonceHeader]: nonce,
      [ActivityPrivateChannel.macHeader]: await key.sign("probe-request", nonce),
    })
    return response.status === 204 && await key.verify("probe-response", nonce, response.mac)
  }
  const ready = async (key = signer) => {
    await waitFor("signed custody probe", async () => {
      if (!(await lstat(socketPath).catch(() => undefined))?.isSocket()) return undefined
      return probe(key).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT" && error.code !== "ECONNREFUSED" && error.code !== "FailedToOpenSocket") throw error
        return undefined
      })
    })
  }
  try {
    await mkdir(root, { mode: 0o700 })
    await mkdir(omni, { mode: 0o700 })
    await copyFile(addon, nativeAddon)
    await copyFile(supervisor, nativeSupervisor)
    await copyFile(compiledCli, custodyCli)
    await chmod(nativeAddon, 0o600)
    await chmod(nativeSupervisor, 0o700)
    await chmod(custodyCli, 0o700)
    await mkdir(runtime, { mode: 0o755 })
    await chmod(runtime, 0o755)
    await mkdir(session, { mode: 0o700 })
    await chown(session, uid, gid)
    const main = join(root, "repositories", "repository")
    const copyRepository = join(root, "repositories", "repository-copy")
    const copyWorktree = join(root, "worktrees", "worktree-copy")
    const attestRepository = join(root, "repositories", "attestation-repository")
    const attestCopyRepository = join(root, "repositories", "attestation-repository-copy")
    const attestWorktree = join(root, "worktrees", "attestation-worktree")
    const attestCopyWorktree = join(root, "worktrees", "attestation-worktree-copy")
    const sibling = join(root, "outside", "sibling")
    for (const path of [root, dirname(main), dirname(worktree), dirname(sibling), join(root, "quarantine")]) {
      if (path !== root) await mkdir(path, { mode: 0o700 })
      assert.equal((await lstat(path)).uid, 0)
      assert.equal((await lstat(path)).mode & 0o777, 0o700)
    }
    await run("git", ["init", "-q", main])
    await chmod(main, 0o700)
    await writeFile(join(main, ".gitignore"), "/.turbo/\n/node_modules/\n/.orchestra-artifacts/\n")
    await writeFile(join(main, ".gitattributes"), "*.fixture filter=activity\n")
    await writeFile(join(main, "tracked.fixture"), "tracked fixture\n")
    await run("git", ["-C", main, "add", ".gitignore", ".gitattributes", "tracked.fixture"])
    await run("git", ["-C", main, "-c", "user.email=fixture@example.invalid", "-c", "user.name=Activity fixture", "commit", "-qm", "fixture"])
    await run("git", ["-C", main, "worktree", "add", "--detach", worktree])
    await run("git", ["-C", main, "worktree", "add", "--detach", sibling])
    await run("git", ["clone", "-q", "--no-hardlinks", main, copyRepository])
    await chmod(copyRepository, 0o700)
    await run("git", ["-C", copyRepository, "worktree", "add", "--detach", copyWorktree])
    await run("git", ["init", "-q", attestRepository])
    await chmod(attestRepository, 0o700)
    await writeFile(join(attestRepository, "landed.fixture"), "protected attestation fixture\n")
    await run("git", ["-C", attestRepository, "add", "landed.fixture"])
    await run("git", ["-C", attestRepository, "-c", "user.email=attestation@example.invalid", "-c", "user.name=Attestation fixture", "commit", "-qm", "landed fixture"])
    await run("git", ["-C", attestRepository, "worktree", "add", "--detach", attestWorktree])
    await run("git", ["clone", "-q", "--no-hardlinks", attestRepository, attestCopyRepository])
    await chmod(attestCopyRepository, 0o700)
    await run("git", ["-C", attestCopyRepository, "worktree", "add", "--detach", attestCopyWorktree])
    await Promise.all([attestWorktree, attestCopyWorktree].map((worktree) => chmod(worktree, 0o700)))
    await utimes(join(worktree, "tracked.fixture"), new Date(), new Date(Date.now() + 30_000))
    await chmod(worktree, 0o700)
    await chmod(sibling, 0o700)
    await chmod(copyWorktree, 0o700)
    await mkdir(join(sibling, ".turbo"), { mode: 0o700 })
    await writeFile(credential, frame, { mode: 0o600, flag: "wx" })

    const manifest = join(root, "registrations.json")
    await writeFile(manifest, JSON.stringify([{ projectID, repository: "repository", worktree: "../outside/sibling" }]), { mode: 0o600 })
    await refuseBroker("custody must refuse an outside-root registration")
    const registrations = [
      { projectID, repository: "repository", worktree: "worktree", copyPairID },
      { projectID: copyProjectID, repository: "repository-copy", worktree: "worktree-copy", copyPairID },
      { projectID: attestProjectID, repository: "attestation-repository", worktree: "attestation-worktree", copyPairID: attestCopyPairID },
      { projectID: attestCopyProjectID, repository: "attestation-repository-copy", worktree: "attestation-worktree-copy", copyPairID: attestCopyPairID },
    ]
    await writeFile(manifest, JSON.stringify(registrations))
    const headProcess = Bun.spawn(["git", "-C", worktree, "rev-parse", "--verify", "HEAD"], { stdout: "pipe", stderr: "pipe" })
    const head = (await new Response(headProcess.stdout).text()).trim()
    assert.equal(await headProcess.exited, 0)
    assert.match(head, /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)
    const admission = Bun.spawn([process.execPath, join(desktop, "test/activity-custody-admission.hosted.ts"),
      root, projectID, copyProjectID, copyPairID, head], {
      stdout: "pipe", stderr: "pipe", env: { ...process.env, ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "strict" },
    })
    const [admissionOutput, admissionError] = await Promise.all([
      new Response(admission.stdout).text(), new Response(admission.stderr).text(),
    ])
    assert.equal(await admission.exited, 0, `Activity checkout admission failed: ${admissionError}`)
    assert.equal(admissionOutput.trim(), "Activity checkout pair: verified working checkouts; approval refused")
    const attestHeadProcess = Bun.spawn(["git", "-C", attestWorktree, "rev-parse", "--verify", "HEAD"], { stdout: "pipe", stderr: "pipe" })
    const attestHead = (await new Response(attestHeadProcess.stdout).text()).trim()
    assert.equal(await attestHeadProcess.exited, 0)
    const attestRequestPath = join(session, "attestation-request.json")
    const attestAdmission = Bun.spawn([process.execPath, join(desktop, "test/activity-custody-admission.hosted.ts"),
      root, attestProjectID, attestCopyProjectID, attestCopyPairID, attestHead, attestRequestPath], {
      stdout: "pipe", stderr: "pipe", env: { ...process.env, ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "strict" },
    })
    const [attestAdmissionOutput, attestAdmissionError] = await Promise.all([
      new Response(attestAdmission.stdout).text(), new Response(attestAdmission.stderr).text(),
    ])
    assert.equal(await attestAdmission.exited, 0, `Live R17 checkout proof failed: ${attestAdmissionError}`)
    assert.equal(attestAdmissionOutput.trim(), "Activity checkout pair: verified working checkouts; approval refused")
    const refuseCheckout = async (reason: string) => {
      const attempt = Bun.spawn([process.execPath, join(desktop, "test/activity-custody-admission.hosted.ts"),
        root, projectID, copyProjectID, copyPairID, head], {
        stdout: "pipe", stderr: "pipe", env: { ...process.env, ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "strict" },
      })
      await Promise.all([new Response(attempt.stdout).text(), new Response(attempt.stderr).text()])
      assert.notEqual(await attempt.exited, 0, reason)
    }
    await writeFile(join(copyWorktree, "tracked.fixture"), "modified\n")
    await refuseCheckout("modified tracked bytes must be refused")
    await writeFile(join(copyWorktree, "tracked.fixture"), "tracked fixture\n")
    await run("mount", ["--bind", join(worktree, "tracked.fixture"), join(copyWorktree, "tracked.fixture")])
    try {
      await refuseCheckout("a same-device bind-mounted tracked file must be refused")
    } finally {
      await run("umount", [join(copyWorktree, "tracked.fixture")])
    }
    await writeFile(join(copyWorktree, "untracked"), "extra\n")
    await refuseCheckout("untracked entries must be refused")
    await rm(join(copyWorktree, "untracked"))
    await mkdir(join(copyWorktree, ".turbo"), { mode: 0o700 })
    await refuseCheckout("ignored entries must be refused")
    await rm(join(copyWorktree, ".turbo"), { recursive: true })
    await mkdir(source, { mode: 0o700 })
    await writeFile(join(source, "payload"), "untouched fixture\n", { mode: 0o600 })
    await writeFile(join(sibling, ".turbo", "payload"), "outside fixture\n", { mode: 0o600 })
    const original = await lstat(source, { bigint: true })
    assert.ok(original.isDirectory() && original.uid === 0n && (original.mode & 0o777n) === 0o700n)
    const alternateDirectory = join(copyRepository, ".git", "objects", "info")
    const alternateFile = join(alternateDirectory, "alternates")
    await mkdir(alternateDirectory, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error
    })
    try {
      await writeFile(alternateFile, join(main, ".git", "objects") + "\n", { mode: 0o600, flag: "wx" })
      const alternateAdmission = Bun.spawn([process.execPath, join(desktop, "test/activity-custody-admission.hosted.ts"),
        root, projectID, copyProjectID, copyPairID, head], {
        stdout: "pipe", stderr: "pipe", env: { ...process.env, ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "strict" },
      })
      const [alternateOutput, alternateError] = await Promise.all([
        new Response(alternateAdmission.stdout).text(), new Response(alternateAdmission.stderr).text(),
      ])
      assert.notEqual(await alternateAdmission.exited, 0, "a second checkout using an alternate object store must be refused")
      assert.match(alternateOutput + alternateError, /Unsupported activity custody Git metadata/)
    } finally {
      await rm(alternateFile, { force: true })
    }
    await run("git", ["-C", main, "config", "filter.activity.clean", "tee .activity-filter-ran"])
    await refuseBroker("custody must refuse repository-configured commands")
    await run("git", ["-C", main, "config", "--unset", "filter.activity.clean"])
    await mkdir(join(worktree, ".orchestra-artifacts"), { mode: 0o700 })
    const xlsx = await createArtifactWorkbook()
    const xlsxHash = createHash("sha256").update(xlsx).digest("hex")
    const absentSecret = crypto.getRandomValues(new Uint8Array(32))
    const absentFrame = ActivityPrivateChannel.frame(absentSecret)
    const absentSigner = await ActivityPrivateChannel.signer(absentSecret).finally(() => absentSecret.fill(0))
    const withoutArtifactRegistration = launchBroker(absentFrame)
    brokers.push(withoutArtifactRegistration)
    await ready(absentSigner)
    const absentRootKey = ActivityPrivateChannel.keyFromFrame(absentFrame)
    absentFrame.fill(0)
    assert.ok(absentRootKey)
    const absentKey = ArtifactCustodyChannel.deriveKey(absentRootKey)
    absentRootKey.fill(0)
    const absentArtifact = ArtifactCustodyChannel.client(absentKey, (incoming) => artifactUnixRequest(socketPath, incoming))
    absentKey.fill(0)
    assert.equal(await absentArtifact.authorize!({ registrationID: "installed-artifact", projectID, directory: worktree }), false)
    await assert.rejects(() => absentArtifact.publish({ registrationID: "installed-artifact", hash: xlsxHash, data: xlsx }),
      "without the administrator artifact registration the installed broker must refuse publication")
    withoutArtifactRegistration.kill("SIGTERM")
    assert.ok(await Promise.race([withoutArtifactRegistration.exited.then(() => true), delay(15_000, false, { ref: false })]),
      "custody must release its sockets before the provisioned broker starts")
    await assert.rejects(lstat(socketPath), { code: "ENOENT" })
    const treeIdentity = await lstat(worktree, { bigint: true })
    const custodyRegistrationID = createHash("sha256").update(JSON.stringify([projectID, "repository", "worktree", copyPairID])).digest("hex")
    await writeFile(join(root, "artifact-registrations.json"), JSON.stringify([{
      custodyRegistrationID, registrationID: "installed-artifact", worktreeComponent: "worktree",
      expectedIdentity: `${treeIdentity.dev}:${treeIdentity.ino}`,
    }]), { mode: 0o600, flag: "wx" })
    const broker = launchBroker(frame)
    brokers.push(broker)
    await ready()
    assert.equal(await processUID(broker.pid), 0, "the dedicated custody process must hold the root authority")
    const rootKey = ActivityPrivateChannel.keyFromFrame(frame)
    assert.ok(rootKey)
    const artifactKey = ArtifactCustodyChannel.deriveKey(rootKey)
    rootKey.fill(0)
    const artifact = ArtifactCustodyChannel.client(artifactKey, (incoming) => artifactUnixRequest(socketPath, incoming))
    artifactKey.fill(0)
    assert.equal(await artifact.authorize!({ registrationID: "installed-artifact", projectID, directory: worktree }), true)
    assert.equal(await artifact.authorize!({ registrationID: "installed-artifact", projectID, directory: sibling }), false)
    assert.deepEqual(await Promise.all(Array.from({ length: 12 }, () =>
      artifact.authorize!({ registrationID: "installed-artifact", projectID, directory: worktree }))), Array(12).fill(true),
      "concurrent authenticated sessions must be serialized without a busy refusal")
    // Do not send a body: unauthenticated clients must be rejected before taking the artifact slot.
    await new Promise<void>((resolve, reject) => {
      const slow = request({ socketPath, path: "/_orchestra-artifact-custody/v1", method: "POST", agent: false,
        signal: AbortSignal.timeout(3_000), headers: { "content-length": String(16 * 1024 * 1024) } }, (response) => {
        assert.equal(response.statusCode, 403)
        response.resume()
        response.once("end", () => { slow.destroy(); resolve() })
      })
      slow.once("error", reject)
      slow.flushHeaders()
    })
    for (const content of ["%PDF-1.7\n%%EOF\n", "label,value\nsample,42\n"]) {
      const data = new TextEncoder().encode(content)
      const hash = createHash("sha256").update(data).digest("hex")
      assert.equal(await artifact.publish({ registrationID: "installed-artifact", hash, data }), "published")
      assert.deepEqual(await artifact.read({ registrationID: "installed-artifact", hash, bytes: data.length }), data)
    }
    assert.equal(await artifact.publish({ registrationID: "installed-artifact", hash: xlsxHash, data: xlsx }), "published")
    const returnedXlsx = await artifact.read({ registrationID: "installed-artifact", hash: xlsxHash, bytes: xlsx.length })
    assert.deepEqual(returnedXlsx, xlsx)
    await verifyArtifactWorkbook(returnedXlsx)
    const producerRoot = join(session, "sheet-producer")
    await mkdir(producerRoot, { mode: 0o700 })
    await chown(producerRoot, uid, gid)
    const producerRootKey = ActivityPrivateChannel.keyFromFrame(frame)
    assert.ok(producerRootKey)
    const producerKey = ArtifactCustodyChannel.deriveKey(producerRootKey)
    producerRootKey.fill(0)
    const producer = Bun.spawn(["setpriv", "--reuid", String(uid), "--regid", String(gid), "--clear-groups",
      process.execPath, join(desktop, "test/activity-sheet-producer.hosted.ts"), producerRoot, worktree, main,
      projectID, "installed-artifact", socketPath, String(uid)], { stdin: "pipe", stdout: "pipe", stderr: "pipe",
      env: { PATH: process.env.PATH, HOME: producerRoot, CI: "true", HUGR_FABRIC_ADDON: addon, HUGR_FABRIC_SUPERVISOR: supervisor } })
    producer.stdin.write(producerKey)
    producer.stdin.end()
    producerKey.fill(0)
    const [producerOutput, producerError] = await Promise.all([new Response(producer.stdout).text(), new Response(producer.stderr).text()])
    assert.equal(await producer.exited, 0, `ordinary UID sheet producer failed: ${producerError}`)
    const producerReport = JSON.parse(producerOutput.trim().split("\n").at(-1)!) as { uid: number; hash: string; data: string }
    assert.equal(producerReport.uid, uid)
    const produced = { hash: producerReport.hash, data: Uint8Array.from(Buffer.from(producerReport.data, "base64")) }
    const returnedProduced = await artifact.read({ registrationID: "installed-artifact", hash: produced.hash, bytes: produced.data.length })
    assert.deepEqual(returnedProduced, produced.data)
    assert.deepEqual(Uint8Array.from(await readFile(join(worktree, ".orchestra-artifacts", produced.hash))), produced.data)
    await verifyArtifactWorkbook(returnedProduced)
    console.log("Installed custody broker: ordinary UID native sheet_edit workbook and metadata verified")
    await assert.rejects(() => artifact.read({ registrationID: "foreign", hash: xlsxHash, bytes: xlsx.length }))
    console.log("Installed custody broker: authenticated PDF/CSV/XLSX, XLSX cell metadata, missing and foreign registrations, and slow unauthorized admission verified")
    await refuseBroker("a second broker must not reserve the same root", join(runtime, "duplicate.sock"))
    const inspect = async () => await signed(ActivityPrivateChannel.inspectArmPath) as ActivityArm.PlanSnapshot
    const initial = await waitFor("registered object to qualify", async () => {
      const plan = await inspect()
      return plan.ready.find((item) => item.label === source)
    })
    const marker = join(worktree, ".git")
    const pointer = await readFile(marker)
    await writeFile(marker, await readFile(join(sibling, ".git")))
    try {
      assert.equal((await inspect()).ready.length, 0, "a mismatched Git worktree admin directory must fail qualification")
    } finally {
      await writeFile(marker, pointer)
    }
    const held = await open(join(source, "payload"), "r")
    try {
      assert.equal((await inspect()).ready.length, 0, "a live open file must prevent custody qualification")
      const proof = JSON.stringify(join(desktop, "../../packages/core/src/activity-arm-proof.ts"))
      await run("unshare", ["--mount", "--pid", "--fork", "--kill-child", "--mount-proc", process.execPath, "-e", `
        import { ActivityArmProof } from ${proof}
        const result = await ActivityArmProof.inspect({ worktree: ${JSON.stringify(worktree)}, name: ".turbo" })
        if (result) throw new Error("A nested process view must refuse the object while the host holds it")
      `])
    } finally {
      await held.close()
    }
    const requalified = await waitFor("the registered object to qualify again", async () => {
      const plan = await inspect()
      assert.ok(plan.ready.every((item) => item.label === source), "custody can inspect only its registered worktrees")
      return plan.ready.find((item) => item.targetID === initial.targetID)
    })
    assert.notEqual(requalified.generation, initial.generation)

    const westonRuntime = join(runtime, "weston")
    await mkdir(westonRuntime, { mode: 0o700 })
    weston = Bun.spawn(["weston", "--backend=x11", "--renderer=pixman", "--no-config", "--idle-time=0", ...(packaged ? ["--debug"] : []),
      "--width=1280", "--height=900", `--socket=${wayland}`], {
      stdout: "inherit", stderr: "inherit", env: { ...process.env, XDG_RUNTIME_DIR: westonRuntime, WAYLAND_DISPLAY: undefined },
    })
    await waitFor("Weston Wayland socket", () => lstat(wayland).catch(() => undefined))
    await chmod(wayland, 0o666)
    const westonWindow = await waitFor("outer Weston window", async () => {
      const search = Bun.spawn(["xdotool", "search", "--onlyvisible", "--class", "^Weston Compositor$"], { stdout: "pipe", stderr: "ignore" })
      const query = await new Response(search.stdout).text()
      return await search.exited === 0 ? query.trim().split("\n").at(-1) : undefined
    })
    const outer = join(runtime, "outer-x11.json")
    await writeFile(outer, JSON.stringify({ display: outerDisplay, authority: outerAuthority }), { mode: 0o644 })
    // Only the administrator opens the credential file. A high FD survives the UID drop and exec.
    const launcher = `import os, sys
fd = os.open(sys.argv[1], os.O_RDONLY | os.O_NOFOLLOW)
descriptor = int(os.environ["ORCHESTRA_ACTIVITY_CUSTODY_FD"])
if fd != descriptor:
    os.dup2(fd, descriptor)
    os.close(fd)
os.set_inheritable(descriptor, True)
os.setgroups([])
os.setgid(int(sys.argv[3]))
os.setuid(int(sys.argv[2]))
os.execv(sys.argv[4], sys.argv[4:])
`
    if (packaged) {
      const evidenceDir = process.env.ACTIVITY_PACKAGED_EVIDENCE_DIR!
      const attestation = await Bun.file(join(session, "attestation-request.json")).json() as ActivityAttestation.LandedCommits
      await runPackagedActivity({
        executable: packaged, evidenceDir, launcher, credential, uid, gid, home: session, wayland, socketPath, window: westonWindow,
        worktree, artifactHash: produced.hash, expectedAttestation: attestation,
        readArtifact: () => artifact.read({ registrationID: "installed-artifact", hash: produced.hash, bytes: produced.data.length }),
        readState: () => signed(ActivityPrivateChannel.moveStatePath) as Promise<ActivityMove.Snapshot>,
        database: join(root, "activity-custody.sqlite"),
      })
      return
    }

    const preload = await Bun.build({ entrypoints: [join(desktop, "src/preload/index.ts")], outdir: runtime, naming: "preload.cjs", target: "node", format: "cjs", external: ["electron"] })
    const hosted = await Bun.build({ entrypoints: [join(desktop, "test/activity-arm-electron.hosted.ts")], outdir: runtime, naming: "main.cjs", target: "node", format: "cjs", external: ["electron", "bun:sqlite"], define: { "import.meta.env.ORCHESTRA_CHANNEL": '"dev"', "import.meta.env.ORCHESTRA_MAC_SIGNED": '"false"' } })
    assert.ok(preload.success && preload.outputs[0] && hosted.success && hosted.outputs[0], "could not build Electron fixture")
    const entry = hosted.outputs[0].path
    await writeFile(entry, (await readFile(entry, "utf8")).replaceAll(/import\.meta\??\.env/g, "({})"))
    const electron = createRequire(join(desktop, "package.json")).resolve("electron")
    const binary = join(dirname(electron), "dist", (await readFile(join(dirname(electron), "path.txt"), "utf8")).trim())
    const electronChild = Bun.spawn([python, "-c", launcher, credential, String(uid), String(gid), binary, "--ozone-platform=wayland", "--disable-gpu", entry, "--activity-arm-child"], {
      stdout: "inherit", stderr: "inherit", env: {
        PATH: process.env.PATH, DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS,
        HUGR_FABRIC_ADDON: addon, HUGR_FABRIC_SUPERVISOR: supervisor,
        HOME: session, ACTIVITY_ARM_UID: String(uid), ACTIVITY_ARM_SESSION: session, ACTIVITY_ARM_ROOT: root,
        ACTIVITY_MOVE_UI_FILE: process.env.ACTIVITY_MOVE_UI_FILE,
        ACTIVITY_ARM_PRELOAD: preload.outputs[0].path, ACTIVITY_ARM_INSTALLED_CLI: installedCli,
        ACTIVITY_ATTEST_UI_DIR: process.env.ACTIVITY_ATTEST_UI_DIR,
        ACTIVITY_ARM_OUTER_X11: outer,
        XDG_SESSION_TYPE: "wayland", WAYLAND_DISPLAY: wayland, GDK_BACKEND: "wayland", XDG_RUNTIME_DIR: session,
        ORCHESTRA_ACTIVITY_CUSTODY_SOCKET: socketPath, ORCHESTRA_ACTIVITY_CUSTODY_FD: "42",
      },
    })
    const controller = new AbortController()
    const dialogs = handleDialogs(session, source, emptySource, join(root, "quarantine"), original, electronChild.pid, uid, westonWindow, controller.signal)
    const timer = setTimeout(() => electronChild.kill("SIGKILL"), 180_000)
    try {
      const status = await Promise.race([electronChild.exited, dialogs])
      assert.equal(status, 0, "the ordinary user Electron fixture failed")
    } finally {
      clearTimeout(timer)
      controller.abort()
      electronChild.kill("SIGKILL")
      await electronChild.exited
      await dialogs
    }
    const report = JSON.parse(await readFile(join(session, "report.json"), "utf8")) as {
      desktopUID: number
      sidecarUID: number
      rendererSandbox: boolean
      attestation: ActivityAttestation.Receipt
      arm: ActivityArm.Receipt
      apply: ActivityApply.Receipt
      restore: ActivityRestore.Receipt
      move: ActivityMove.Receipt
      moveRestore: ActivityMove.Receipt
      emptyArm: ActivityArm.Receipt
      emptyApply: ActivityApply.Receipt
      empty: ActivityEmpty.Receipt
    }
    const sidecarSQLite = await import("bun:sqlite")
    const sidecarDB = new sidecarSQLite.Database(join(session, "sidecar.sqlite"), { readonly: true })
    const placement = sidecarDB.query(`SELECT a.id, a.revision, a.hash, a.bytes, a.owner, p.registration_id, p.project_id, p.directory
      FROM capability_artifact a JOIN artifact_worktree_placement p ON a.id = p.artifact_id AND a.revision = p.revision`).get() as
      { id: string; revision: number; hash: string; bytes: number; owner: string; registration_id: string; project_id: string; directory: string }
    sidecarDB.close()
    const custodyDB = new sidecarSQLite.Database(join(root, "activity-custody.sqlite"), { readonly: true })
    const moveLedger = custodyDB.query(`SELECT direction, outcome, source, destination, identity
      FROM activity_artifact_move_attempt WHERE item_id = ? ORDER BY started_at`).all(report.move.item.id) as
      { direction: string; outcome: string; source: string; destination: string; identity: string }[]
    const moveState = custodyDB.query(`SELECT generation, registration_id, hash, bytes, state, identity
      FROM activity_artifact_move WHERE id = ?`).get(report.move.item.id) as
      { generation: string; registration_id: string; hash: string; bytes: number; state: string; identity: string } | null
    custodyDB.close()
    assert.ok(placement)
    assert.equal(placement.registration_id, "installed-artifact")
    assert.equal(placement.project_id, projectID)
    assert.equal(placement.directory, worktree)
    const sessionInfo = JSON.parse(await readFile(join(session, "sheet-session.json"), "utf8")) as { id: string; projectID: string }
    const owner = JSON.parse(placement.owner) as { sessionID: string; projectID: string; location: { directory: string } }
    assert.equal(owner.sessionID, sessionInfo.id)
    assert.equal(owner.projectID, sessionInfo.projectID)
    assert.equal(owner.location.directory, worktree)
    const sidecarSheet = await artifact.read({ registrationID: placement.registration_id, hash: placement.hash, bytes: placement.bytes })
    assert.deepEqual(sidecarSheet, Uint8Array.from(await readFile(join(worktree, ".orchestra-artifacts", placement.hash))))
    await verifyArtifactWorkbook(sidecarSheet)
    console.log(`Installed sidecar sheet_edit: ${JSON.stringify({ ref: { id: placement.id, revision: placement.revision },
      hash: placement.hash, bytes: placement.bytes, registration: placement.registration_id, project: placement.project_id, directory: placement.directory })}`)
    assert.equal(report.desktopUID, uid)
    assert.equal(report.sidecarUID, uid)
    assert.equal(report.rendererSandbox, true)
    assert.equal(report.move.reclaimedBytes, 0, "Move must not reclaim artifact bytes")
    assert.equal(report.move.item.state, "Moved")
    assert.equal(report.moveRestore.item.state, "Restored")
    assert.equal(report.move.item.id, report.moveRestore.item.id)
    assert.equal(report.move.item.hash, report.moveRestore.item.hash)
    assert.equal(report.move.reclaimedBytes, 0)
    assert.equal(report.move.item.generation, "2")
    assert.equal(report.moveRestore.item.generation, "3")
    assert.equal(moveState?.generation, report.moveRestore.item.generation)
    assert.equal(moveState?.registration_id, placement.registration_id)
    assert.equal(moveState?.hash, placement.hash)
    assert.equal(moveState?.bytes, placement.bytes)
    assert.equal(moveState?.state, "Restored")
    const moveSource = join(worktree, ".orchestra-artifacts", placement.hash)
    const moveDestination = join(worktree, ".orchestra-artifacts-moved", placement.hash)
    assert.deepEqual(moveLedger, [
      { direction: "move", outcome: "Moved", source: moveSource, destination: moveDestination, identity: moveState?.identity },
      { direction: "restore", outcome: "Restored", source: moveDestination, destination: moveSource, identity: moveState?.identity },
    ])
    const moveLogicalRead = JSON.parse(await readFile(join(session, "move-logical-read.json"), "utf8")) as {
      status: number; hash: string; bytes: number; artifactID: string; revision: number
    }
    assert.deepEqual(moveLogicalRead, { status: 200, hash: placement.hash, bytes: placement.bytes,
      artifactID: placement.id, revision: placement.revision })
    const movePhysicalProof = JSON.parse(await readFile(join(session, "move-physical-proof.json"), "utf8")) as {
      direction: ActivityMove.Direction; mode: "cancel" | "confirm"; identity: string; state: string
    }[]
    assert.deepEqual(movePhysicalProof.map((entry) => [entry.direction, entry.mode, entry.state]), [
      ["move", "cancel", "Original"], ["move", "confirm", "Moved"],
      ["restore", "cancel", "Moved"], ["restore", "confirm", "Restored"],
    ])
    assert.ok(movePhysicalProof.every((entry) => entry.identity === moveState?.identity))
    assert.notEqual(report.move.item.generation, report.moveRestore.item.generation,
      "each confirmed placement transition must advance the generation")
    const destination = join(root, "quarantine", "q-" + createHash("sha256").update(JSON.stringify([report.apply.targetID, report.apply.generation])).digest("hex"))
    const restored = await lstat(source, { bigint: true })
    assert.ok(restored.isDirectory() && !restored.isSymbolicLink())
    assert.equal(`${restored.dev}:${restored.ino}`, `${original.dev}:${original.ino}`, "native Restore must return the original inode")
    await assert.rejects(lstat(destination), { code: "ENOENT" }, "successful Restore must remove the custody path")
    assert.equal(await readFile(join(source, "payload"), "utf8"), "untouched fixture\n")
    assert.equal(await readFile(join(sibling, ".turbo", "payload"), "utf8"), "outside fixture\n")
    await assert.rejects(lstat(join(worktree, ".activity-filter-ran")), { code: "ENOENT" })
    assert.equal(report.restore.outcome, "Restored")
    const emptyOriginal = JSON.parse(await readFile(join(session, "empty-source-ready"), "utf8")) as { identity: string }
    const emptyDestination = join(root, "quarantine", "q-" + createHash("sha256")
      .update(JSON.stringify([report.emptyApply.targetID, report.emptyApply.generation])).digest("hex"))
    await assert.rejects(lstat(emptySource), { code: "ENOENT" }, "Empty must not recreate the original source")
    await assert.rejects(lstat(emptyDestination), { code: "ENOENT" }, "Empty must remove the quarantined directory")
    assert.equal(report.emptyApply.outcome, "Out")
    assert.equal(report.empty.outcome, "Verified")

    broker.kill("SIGTERM")
    assert.ok(await Promise.race([broker.exited.then(() => true), delay(15_000, false, { ref: false })]), "custody must stop before reopen")
    await assert.rejects(lstat(socketPath), { code: "ENOENT" })
    const reopenedSecret = crypto.getRandomValues(new Uint8Array(32))
    const reopenedFrame = ActivityPrivateChannel.frame(reopenedSecret)
    const reopenedSigner = await ActivityPrivateChannel.signer(reopenedSecret).finally(() => reopenedSecret.fill(0))
    const reopened = launchBroker(reopenedFrame)
    brokers.push(reopened)
    try {
      await ready(reopenedSigner)
    } finally {
      reopenedFrame.fill(0)
    }
    assert.equal(await probe(signer), false, "the previous broker key must fail after a new launch")
    const persisted = await signed(ActivityPrivateChannel.applyStatePath, reopenedSigner) as ActivityApply.State
    assert.deepEqual(persisted.results.find((item) => item.targetID === report.apply.targetID &&
      item.generation === report.apply.generation), {
      approvalID: report.arm.approvalID, targetID: report.apply.targetID, generation: report.apply.generation, outcome: "Out",
    })
    assert.deepEqual(persisted.results.find((item) => item.targetID === report.emptyApply.targetID &&
      item.generation === report.emptyApply.generation), {
      approvalID: report.emptyArm.approvalID, targetID: report.emptyApply.targetID, generation: report.emptyApply.generation, outcome: "Out",
    })
    const emptyState = await signed(ActivityPrivateChannel.emptyStatePath, reopenedSigner) as ActivityEmpty.Snapshot
    assert.deepEqual(emptyState, { rows: [], canEmpty: false, partial: false }, "reopened signed Empty state must have no active batch")
    const reopenedMove = await signed(ActivityPrivateChannel.moveStatePath, reopenedSigner) as ActivityMove.Snapshot
    assert.deepEqual(reopenedMove.items.find((item) => item.id === report.move.item.id), report.moveRestore.item,
      "the signed restored placement must survive custody broker restart")
    const restoreNonce = ActivityPrivateChannel.applyNonce()
    const restoreResponse = await unixRequest(socketPath, restoreStatePath, "{}", {
      [ActivityPrivateChannel.nonceHeader]: restoreNonce,
      [ActivityPrivateChannel.macHeader]: await reopenedSigner.signArm("arm-request", restoreStatePath, restoreNonce, "{}"),
    })
    assert.equal(restoreResponse.status, 200, "signed Restore state must survive broker reopen")
    assert.ok(await reopenedSigner.verifyArm("arm-response", restoreStatePath, restoreNonce, restoreResponse.mac, restoreResponse.body))
    const restoredState = JSON.parse(restoreResponse.body) as ActivityRestore.State
    assert.deepEqual(restoredState.rows.find((item) => item.targetID === report.apply.targetID &&
      item.generation === report.apply.generation), {
      approvalID: report.arm.approvalID, targetID: report.apply.targetID, generation: report.apply.generation,
      source, destination, outcome: "Restored",
    })
    assert.ok(persisted.custodyPlan?.approvals.some((item) => JSON.stringify(item.receipt) === JSON.stringify(report.arm)),
      "the reopened signed Plan must contain the native Arm receipt")
    const SQLite = await import("bun:sqlite")
    const db = new SQLite.Database(join(root, "activity-custody.sqlite"), { readonly: true })
    try {
      assert.deepEqual(db.query("SELECT receipt FROM activity_arm").all().map((row) => JSON.parse(String((row as { receipt: string }).receipt))), [report.arm, report.emptyArm])
      assert.deepEqual(db.query("SELECT receipt FROM activity_attestation_ledger").all().map((row) => JSON.parse(String((row as { receipt: string }).receipt))), [report.attestation])
      const saved = db.query("SELECT identity, outcome, source, destination FROM activity_apply WHERE target_id = ? AND generation = ?")
        .get(report.apply.targetID, report.apply.generation) as { identity: string; outcome: string; source: string; destination: string } | null
      assert.deepEqual({ ...saved }, {
        identity: `${original.dev}:${original.ino}`, outcome: "Out", source, destination,
      })
      assert.deepEqual(db.query("SELECT identity, outcome, source, destination FROM activity_restore WHERE preview_id = ?")
        .all(report.restore.previewID), [{ identity: `${original.dev}:${original.ino}`, outcome: "Restored", source, destination }])
      assert.deepEqual(db.query(`SELECT member.target_id, member.generation, member.apply_id, member.identity, batch.phase, batch.preview_id
        FROM activity_empty_batch AS batch JOIN activity_empty_member AS member ON member.reservation_id = batch.reservation_id
        WHERE batch.preview_id = ?`).all(report.empty.previewID), [{
        target_id: report.emptyApply.targetID, generation: report.emptyApply.generation, apply_id: report.emptyApply.previewID,
        identity: emptyOriginal.identity, phase: "emptied", preview_id: report.empty.previewID,
      }])
    } finally {
      db.close()
    }
    process.stdout.write(JSON.stringify({
      status: "pass", custodyUID: 0, desktopUID: uid, sidecarUID: uid, rendererSandbox: true, nativeWayland: true,
      outerX11Denied: true, exclusiveRoot: true,
      openFileRefused: true, wrongGitDirectoryRefused: true, nestedNamespaceRefused: true,
      outsideRegistrationRefused: true, gitFilterConfigRefused: true, unsignedCustodyRefused: true, custodyPtyUnavailable: true,
      nativeArmCancel: true, replacementArmRefused: true, staleArmRefused: true, nativeArmConfirmed: true,
      nativeApplyCancel: true, ordinaryPtySwapDenied: true, nativeApplyConfirmed: true, inodePreserved: true,
      nativeRestoreCancel: true, nativeRestoreConfirmed: true, restoredInodePreserved: true, reopenedRestored: true, reopenedOut: true,
      nativeEmptyCancel: true, nativeEmptyConfirmed: true, nestedCustodyRemoved: true, reopenedEmpty: true,
      nativeAttestationConfirmed: true, liveCheckoutAndUseVerified: true,
      activityMonitorMoveCancel: true, activityMonitorMoveConfirmed: true, activityMonitorLogicalReadWhileMoved: true,
      activityMonitorRestoreCancel: true, activityMonitorRestoredSameInode: true, activityMoveReclaimedBytes: 0,
    }) + "\n")
    await writeFile(process.env.ACTIVITY_MOVE_EVIDENCE_FILE!, JSON.stringify({
      sourceSHA: process.env.ACTIVITY_MOVE_SOURCE_SHA,
      desktopUID: report.desktopUID,
      sidecarUID: report.sidecarUID,
      rendererSandbox: report.rendererSandbox,
      artifact: { id: placement.id, revision: placement.revision, hash: placement.hash, bytes: placement.bytes,
        registrationID: placement.registration_id },
      move: report.move,
      restore: report.moveRestore,
      attestation: report.attestation,
      logicalReadWhileMoved: moveLogicalRead,
      physical: movePhysicalProof,
      ledger: moveLedger,
    }) + "\n")
  } finally {
    frame.fill(0)
    weston?.kill("SIGTERM")
    for (const broker of brokers) broker.kill("SIGKILL")
    await Promise.all(brokers.map((broker) => broker.exited))
    await weston?.exited
    await rm(runtime, { recursive: true, force: true })
    await rm(root, { recursive: true, force: true })
  }
}

async function runPackagedActivity(input: {
  executable: string; evidenceDir: string; launcher: string; credential: string; uid: number; gid: number;
  home: string; wayland: string; socketPath: string; window: string; worktree: string; artifactHash: string;
  expectedAttestation: ActivityAttestation.LandedCommits; database: string;
  readArtifact: () => Promise<Uint8Array>; readState: () => Promise<ActivityMove.Snapshot>;
}) {
  const { exercisePackagedMonitor } = await import("./activity-packaged-ui.hosted")
  const { westonViews, nativeDialogGeometry } = await import("./activity-wayland.hosted")
  const { Database } = await import("bun:sqlite")
  const { preparePackagedStop } = await import("./activity-packaged-stop.hosted")
  const { startActivityVideo } = await import("./activity-packaged-video.hosted")
  const demo = process.env.ACTIVITY_PACKAGED_DEMO === "1"
  const source = join(input.worktree, ".orchestra-artifacts", input.artifactHash)
  const destination = join(input.worktree, ".orchestra-artifacts-moved", input.artifactHash)
  const initial = await lstat(source, { bigint: true })
  const identity = `${initial.dev}:${initial.ino}`
  const actions = [...(demo ? ["stop", "stop"] : []), "move", "move", "restore", "restore", "attestation", "attestation"]
  const dialogEvidence: { action: string; mode: "cancel" | "confirm"; placement?: string; identity?: string;
    stop?: { selected: string; kept: string } }[] = []

  async function verifyPlacement(placement: "Original" | "Moved" | "Restored") {
    await waitFor(`packaged artifact ${placement}`, async () => {
      const state = await input.readState()
      return state.items.find((item) => item.hash === input.artifactHash && item.state === placement)
    })
    const held = await lstat(placement === "Moved" ? destination : source, { bigint: true })
    assert.equal(`${held.dev}:${held.ino}`, identity)
    await assert.rejects(lstat(placement === "Moved" ? source : destination), { code: "ENOENT" })
  }

  await verifyPlacement("Original")

  // Electron's single-instance socket and the sidecar's sockets must fit the Linux Unix-domain address limit.
  const profileHome = await mkdtemp("/tmp/activity-")
  await chown(profileHome, input.uid, input.gid)
  const stopFixture = demo ? await preparePackagedStop(profileHome, input.uid, input.gid) : undefined
  let video: Awaited<ReturnType<typeof startActivityVideo>> | undefined
  const app = Bun.spawn([python, "-c", input.launcher, input.credential, String(input.uid), String(input.gid), input.executable,
    "--ozone-platform=wayland", "--disable-gpu",
    "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0"], {
    cwd: profileHome, stdout: "inherit", stderr: "pipe", env: {
      PATH: process.env.PATH, HOME: profileHome, TMPDIR: profileHome, LANG: "C.UTF-8", DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS,
      XDG_SESSION_TYPE: "wayland", XDG_RUNTIME_DIR: input.home, WAYLAND_DISPLAY: input.wayland, GDK_BACKEND: "wayland", WAYLAND_DEBUG: "client",
      ORCHESTRA_TEST_ONBOARDING: "1", ORCHESTRA_INHERIT_CREDENTIALS: "0", ORCHESTRA_DISABLE_MODELS_FETCH: "1",
      ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "strict", ORCHESTRA_PRINT_LOGS: "1", ORCHESTRA_LOG_LEVEL: "INFO",
      ORCHESTRA_ACTIVITY_CUSTODY_SOCKET: input.socketPath, ORCHESTRA_ACTIVITY_CUSTODY_FD: "42",
      ...stopFixture?.env,
    },
  })
  const diagnostics = { tail: "", port: undefined as string | undefined }
  let waylandTrace = ""
  const views = () => westonViews(input.wayland, input.home, app.pid)
  const stderr = (async () => {
    for await (const chunk of app.stderr.pipeThrough(new TextDecoderStream())) {
      waylandTrace = (waylandTrace + chunk).slice(-256_000)
      diagnostics.tail = (diagnostics.tail + chunk).slice(-8_000)
      diagnostics.port ??= /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(diagnostics.tail)?.[1]
    }
  })()
  try {
    const port = await waitFor("isolated packaged Electron renderer endpoint", async () => {
      if (app.exitCode !== null || app.signalCode !== null) throw new Error(`Packaged Desktop exited before renderer startup (${app.exitCode ?? app.signalCode})`)
      return diagnostics.port
    }, 120_000)
    assert.equal(await processUID(app.pid), input.uid, "Packaged Desktop must run with the ordinary fixture UID")
    const initialViews = await waitFor("Desktop window mapped by Weston", async () => {
      const visible = await views()
      return visible.length ? visible : undefined
    }, 90_000)
    console.log("Weston mapped the packaged Desktop", initialViews.map((view) => view.surfaceID))
    const stopState: { witness?: Awaited<ReturnType<NonNullable<typeof stopFixture>["launch"]>> } = {}
    if (demo) video = await startActivityVideo(input.window, join(input.evidenceDir, "activity-monitor-demo.mp4"))
    const renderer = await exercisePackagedMonitor({
      demo,
      ...(stopFixture ? { async prepareStop() {
        stopState.witness = await stopFixture.launch(app.pid)
        console.log("Installed sidecar enrolled the isolated Stop demonstration workloads")
        return stopFixture.query
      } } : {}),
      endpoint: `http://127.0.0.1:${port}`, artifactHash: input.artifactHash,
      async capture(name) {
        const image = await westonPng(input.window)
        await writeFile(join(input.evidenceDir, name), image)
        return true
      },
      pairID: attestCopyPairID, commitSHAs: input.expectedAttestation.commitSHAs, statement: input.expectedAttestation.phrase,
      async nativeDialog(type, mode, trigger) {
        const step = dialogEvidence.length
        assert.equal(mode, step % 2 === 0 ? "cancel" : "confirm")
        assert.equal(type, actions[step], "native dialogs must follow the selected monitor actions")
        await run("xdotool", ["windowfocus", "--sync", input.window])
        const baseline = new Set((await views()).map((view) => view.viewID))
        waylandTrace = ""
        await trigger()
        const action = { stop: "Confirm activity Stop query", move: "Move file",
          restore: "Restore file", attestation: "Confirm activity attestation" }[type]
        const modal = await waitFor("Weston to map native " + action + " dialog", async () => {
          const geometry = nativeDialogGeometry(waylandTrace, action)
          if (!geometry) return undefined
          const matches = (await views()).filter((view) => !baseline.has(view.viewID) && view.surfaceID === geometry.surfaceID)
          assert.ok(matches.length <= 1, "The native dialog must have a unique mapped view")
          return matches[0] && { view: matches[0], geometry }
        })
        if (type === "stop") {
          assert.ok(stopState.witness)
          await stopState.witness.before()
        }
        const before = type === "move" ? "Original" : type === "restore" ? "Moved" : undefined
        if (before) await verifyPlacement(before)
        const observed = new Database(input.database, { readonly: true })
        try {
          const moves = observed.query("SELECT COUNT(*) AS count FROM activity_artifact_move_attempt WHERE hash = ?")
            .get(input.artifactHash) as { count: number }
          const claims = observed.query("SELECT COUNT(*) AS count FROM activity_attestation_ledger").get() as { count: number }
          assert.equal(moves.count, type === "attestation" ? 2 : type === "restore" ? 1 : 0, "Move/Restore require the next native confirmation")
          assert.equal(claims.count, 0, "attestation must remain unrecorded until affirmative native input")
        } finally {
          observed.close()
        }
        // xdg window geometry excludes GTK client-side shadows; its two buttons fill the footer.
        const x = Math.round(modal.view.x + modal.geometry.x + modal.geometry.width * (mode === "confirm" ? 0.75 : 0.25))
        const y = modal.view.y + modal.geometry.y + modal.geometry.height - 22
        await writeFile(join(input.evidenceDir, "monitor-native-" + type + "-" + mode + ".png"), await westonPng(input.window))
        await run("xdotool", ["mousemove", "--window", input.window, String(x), String(y), "sleep", demo ? "1.4" : "0.2", "click", "1"])
        await waitFor("GTK to close the operated dialog", async () =>
          (await views()).some((view) => view.viewID === modal.view.viewID) ? undefined : true)
        if (type === "attestation" && mode === "confirm") {
          await waitFor("persisted attestation after affirmative native input", async () => {
            const ledger = new Database(input.database, { readonly: true })
            try {
              const found = ledger.query("SELECT COUNT(*) AS count FROM activity_attestation_ledger").get() as { count: number }
              return found.count === 1 ? true : undefined
            } finally {
              ledger.close()
            }
          })
        }
        console.log("Packaged native dialog", step + 1, "answered via", mode)
        const outcome = type === "stop" ? await stopState.witness?.after(mode) : undefined
        const placement = mode === "cancel" ? before : type === "move" ? "Moved" : type === "restore" ? "Restored" : undefined
        if (placement) {
          await verifyPlacement(placement)
          assert.equal(createHash("sha256").update(await input.readArtifact()).digest("hex"), input.artifactHash)
        }
        dialogEvidence.push({ action: type, mode, ...(placement ? { placement, identity } : {}), ...(outcome ? { stop: outcome } : {}) })
      },
    })
    assert.equal(dialogEvidence.length, actions.length)
    const db = new Database(input.database, { readonly: true })
    try {
      const ledger = db.query("SELECT outcome, receipt FROM activity_artifact_move_attempt WHERE hash = ? ORDER BY started_at").all(input.artifactHash) as { outcome: string; receipt: string }[]
      assert.deepEqual(ledger.map((item) => item.outcome), ["Moved", "Restored"])
      const receipts = ledger.map((row) => JSON.parse(row.receipt) as ActivityMove.Receipt)
      assert.ok(receipts.every((receipt) => receipt.reclaimedBytes === 0 && receipt.item.hash === input.artifactHash))
      const attestations = db.query("SELECT receipt FROM activity_attestation_ledger").all() as { receipt: string }[]
      assert.equal(attestations.length, 1)
      const attestation = JSON.parse(attestations[0]!.receipt) as ActivityAttestation.Receipt
      assert.equal(attestation.kind, "landed-commits")
      assert.equal(attestation.actorKind, "human")
      assert.equal(attestation.target.targetID, input.expectedAttestation.target.targetID)
      assert.equal(attestation.objectIdentity, input.expectedAttestation.objectIdentity)
      assert.equal(attestation.directory, input.expectedAttestation.directory)
      assert.equal(attestation.phrase, input.expectedAttestation.phrase)
      assert.deepEqual(attestation.commitSHAs, input.expectedAttestation.commitSHAs)
      const evidence = { sourceSHA: process.env.ACTIVITY_MOVE_SOURCE_SHA, desktopUID: input.uid, renderer, dialogEvidence,
        receipts, attestation, ...(stopState.witness ? { stop: stopState.witness.evidence } : {}) }
      if (video) {
        await video.finish()
        video = undefined
      }
      await writeFile(process.env.ACTIVITY_MOVE_EVIDENCE_FILE!, JSON.stringify(evidence, null, 2) + "\n")
      console.log("Packaged Activity Monitor proof verified:", demo ? "Stop, Move, Restore and attestation" : "Move, Restore and attestation")
    } finally {
      db.close()
    }
  } catch (error) {
    console.error("Packaged Desktop Wayland views", await views().catch(() => undefined))
    const nativeTrace = waylandTrace.split("\n").filter((line) => /\.(get_xdg_surface|get_toplevel|set_title|set_window_geometry)\(/.test(line))
    console.error("Packaged Desktop Wayland dialogs", redactLog(nativeTrace.slice(-24).join("\n")))
    console.error("Packaged Desktop diagnostics", redactLog(diagnostics.tail.replace(/ws:\/\/127\.0\.0\.1:[^\s]+/g, "[loopback DevTools]")))
    const profiles = await readdir(profileHome)
    for (const profile of profiles.filter((name) => /^orchestra-onboarding-[a-f0-9-]+$/.test(name))) {
      const logs = join(profileHome, profile, "desktop", "logs")
      const run = (await readdir(logs).catch(() => [])).sort().at(-1)
      if (!run) continue
      for (const name of ["main.log", "server.log", "renderer.log"]) {
        const body = await readFile(join(logs, run, name), "utf8").catch(() => undefined)
        if (!body) continue
        const lines = body.split("\n")
        const startup = name === "main.log" ? lines.slice(0, 15) : []
        console.error(`Packaged Desktop ${name}`, redactLog([...new Set([...startup, ...lines.slice(-26)])].join("\n")))
      }
    }
    throw error
  } finally {
    await video?.discard()
    if (app.exitCode === null && app.signalCode === null) app.kill("SIGTERM")
    if (!await Promise.race([app.exited.then(() => true), delay(8_000, false, { ref: false })])) app.kill("SIGKILL")
    await app.exited
    await Promise.race([stderr, delay(4_000)])
    await stopFixture?.close()
    await rm(profileHome, { recursive: true, force: true })
  }
}

async function child() {
  const { app, BrowserWindow, dialog, ipcMain } = await import("electron")
  const { loadActivityCustody } = await import("../src/main/activity-custody")
  const { startOwnedServe } = await import("../src/main/owned-serve")
  const { registerActivityArmIpc } = await import("../src/main/activity-arm-ipc")
  const { registerActivityAttestationIpc } = await import("../src/main/activity-attestation-ipc")
  const { setNativeTranslations } = await import("../src/main/native-translations")
  const { DESKTOP_NATIVE_ENGLISH } = await import("@orchestra/app/i18n/desktop-native")
  assert.ok(process.versions.electron)
  const desktopUID = process.getuid?.()
  assert.ok(desktopUID && desktopUID === Number(process.env.ACTIVITY_ARM_UID))
  assert.equal(app.commandLine.hasSwitch("no-sandbox"), false)
  assert.equal(app.commandLine.getSwitchValue("ozone-platform"), "wayland")
  assert.equal(process.env.XDG_SESSION_TYPE, "wayland")
  assert.equal(process.env.GDK_BACKEND, "wayland")
  assert.equal(process.env.DISPLAY, undefined)
  assert.equal(process.env.XAUTHORITY, undefined)
  const root = process.env.ACTIVITY_ARM_ROOT!
  const session = process.env.ACTIVITY_ARM_SESSION!
  const source = join(root, "worktrees", "worktree", ".turbo")
  const emptySource = join(root, "worktrees", "worktree", "node_modules")
  const custody = await loadActivityCustody()
  assert.ok(custody, "Desktop must consume the administrator-provided custody FD")
  assert.equal(process.env.ORCHESTRA_ACTIVITY_CUSTODY_FD, undefined)
  assert.equal(process.env.ORCHESTRA_ACTIVITY_CUSTODY_SOCKET, undefined)
  assert.equal((await unixRequest(custody.socketPath, ActivityPrivateChannel.inspectArmPath, "{}")).status, 403)
  assert.equal((await unixRequest(custody.socketPath, ActivityPrivateChannel.applyPreviewPath, "{}")).status, 403)
  assert.equal((await unixRequest(custody.socketPath, ActivityPrivateChannel.applyConfirmPath, "{}")).status, 403)
  assert.equal((await unixRequest(custody.socketPath, restoreStatePath, "{}")).status, 403)
    assert.equal((await unixRequest(custody.socketPath, ActivityPrivateChannel.emptyStatePath, "{}")).status, 403)
    assert.equal((await unixRequest(custody.socketPath, ActivityPrivateChannel.emptyConfirmPath, "{}")).status, 403)
  const custodyPty = await unixRequest(custody.socketPath, "/api/pty", "{}")
  assert.ok(custodyPty.status === 403 || custodyPty.status === 404, "custody must deny the ordinary PTY API")
  await mkdir(join(session, "electron"))
  app.setPath("userData", join(session, "electron"))
  app.on("window-all-closed", () => {})
  await app.whenReady()
  const [attestationUI, moveUI] = await Promise.all([
    readFile(join(process.env.ACTIVITY_ATTEST_UI_DIR!, "attestation-ui.js")),
    readFile(process.env.ACTIVITY_MOVE_UI_FILE!),
  ])
  const page = createServer((request, response) => {
    const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname
    if (pathname === "/move-ui.js") return response.writeHead(200, { "content-type": "text/javascript" }).end(moveUI)
    if (pathname === "/attestation-ui.js") return response.writeHead(200, { "content-type": "text/javascript" }).end(attestationUI)
    response.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>Activity Monitor</title><div id=app></div><div id=move-app></div><script src=/attestation-ui.js></script><script src=/move-ui.js></script>")
  })
  await new Promise<void>((resolve, reject) => { page.once("error", reject); page.listen(0, "127.0.0.1", resolve) })
  const address = page.address()
  if (!address || typeof address === "string") throw new Error("Could not start renderer")
  const rendererURL = `http://127.0.0.1:${address.port}`
  const sidecar = { pid: undefined as number | undefined }
  const llm = await fakeLLM([{ name: "sheet_edit", args: { format: "xlsx", operation: "create", worksheets: [
    { name: "Custody data", cells: [
      { address: "A1", value: { kind: "literal", value: "Selected label" }, style: { bold: true, color: "FF123456" } },
      { address: "B2", value: { kind: "literal", value: "00123" }, style: { numberFormat: "@" } },
    ] },
  ] } }])
  await mkdir(join(session, "config"), { recursive: true })
  await writeFile(join(session, "config", "orchestra.json"), JSON.stringify({ provider: provider(llm.url),
    model: "test/test-model", default_agent: "campaign", agent: { campaign: { mode: "primary", permission: { "*": "allow" } } },
    permission: { "*": "allow" }, plugin: [], formatter: false, share: "disabled" }))
  const owned = await startOwnedServe({
    command: [process.env.ACTIVITY_ARM_INSTALLED_CLI!], cwd: session,
    env: { PATH: process.env.PATH ?? "", HOME: session, ORCHESTRA_TEST_HOME: session, ORCHESTRA_DB: join(session, "sidecar.sqlite"),
      ORCHESTRA_CONFIG_DIR: join(session, "config"), ORCHESTRA_DISABLE_MODELS_FETCH: "1", ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER: "true",
      ORCHESTRA_INHERIT_CREDENTIALS: "0", ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "strict",
      ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES: JSON.stringify(["/usr/bin/cat"]),
      HUGR_FABRIC_ADDON: process.env.HUGR_FABRIC_ADDON, HUGR_FABRIC_SUPERVISOR: process.env.HUGR_FABRIC_SUPERVISOR },
    custody, privateActivityApproval: true, privateActivityHumanID: "desktop-fixture-user",
    privateActivityOwnerID: "desktop-fixture-user", onSpawn: (pid) => { sidecar.pid = pid },
    logger: { log() {}, error() {} }, write() {},
  })
  let window: InstanceType<typeof BrowserWindow> | undefined
  try {
    await owned.health.wait
    assert.ok(await waitFor("protected Stop confirmation alongside artifact custody", async () =>
      owned.openActivityStopQueryConfirmation()), "the installed sidecar must expose Stop with registered artifacts")
    assert.ok(sidecar.pid, "the real ordinary sidecar must expose its process witness")
    const sidecarUID = await processUID(sidecar.pid)
    assert.equal(sidecarUID, desktopUID)
    const authorization = `Basic ${Buffer.from(`${owned.username}:${owned.password}`).toString("base64")}`
    const api = async (path: string, method = "GET", input?: unknown) => fetch(owned.url + path, {
      method, headers: { authorization, "content-type": "application/json" }, body: input === undefined ? undefined : JSON.stringify(input),
      signal: AbortSignal.timeout(15_000),
    })
    assert.equal((await api(ActivityPrivateChannel.applyConfirmPath, "POST", { previewID: "unsigned" })).status, 403)
    assert.equal((await api(ActivityPrivateChannel.applyPreviewPath, "POST", {})).status, 403)
    const publicRead = await api("/api/activity/plan")
    assert.equal(publicRead.status, 200)
    assert.equal((await publicRead.json() as ActivityArm.PlanSnapshot).ready.length, 0, "protected targets must never come from the ordinary public API")
    const protectedDirectory = join(root, "worktrees", "worktree")
    await assert.rejects(lstat(protectedDirectory), { code: "EACCES" })
    const created = await api("/api/session", "POST", { agent: "campaign", model: { providerID: "test", id: "test-model" },
      location: { directory: protectedDirectory } })
    assert.equal(created.status, 200, `session create HTTP ${created.status}`)
    const sessionInfo = (await created.json() as { data: { id: string; projectID: string; location: { directory: string } } }).data
    assert.equal(sessionInfo.location.directory, protectedDirectory)
    const prompted = await api(`/api/session/${sessionInfo.id}/prompt`, "POST", { prompt: { text: "Create the workbook." }, resume: true })
    assert.ok(prompted.ok, `protected session prompt HTTP ${prompted.status}`)
    await waitFor("native sheet_edit in the installed sidecar", async () => {
      const response = await api(`/api/session/${sessionInfo.id}/message?order=asc&limit=200`)
      if (!response.ok) return undefined
      const messages = (await response.json() as { data: { content?: { type: string; name?: string; state?: { status?: string } }[] }[] }).data
      return messages.flatMap((message) => message.content ?? []).some((part) =>
        part.type === "tool" && part.name === "sheet_edit" && part.state?.status === "completed") || undefined
    }, 60_000)
    console.log("Protected sidecar native sheet_edit completed")
    await writeFile(join(session, "sheet-session.json"), JSON.stringify(sessionInfo))


    setNativeTranslations({ locale: "en", messages: {
      ...DESKTOP_NATIVE_ENGLISH,
      "desktop.activity.arm.title": "Renderer-supplied title",
      "desktop.activity.arm.message": "Renderer-supplied message",
      "desktop.activity.arm.cancel": "Renderer-supplied cancel",
      "desktop.activity.arm.confirm": "Renderer-supplied confirm",
      "desktop.activity.apply.title": "Renderer-supplied Apply title",
      "desktop.activity.apply.message": "Renderer-supplied Apply message",
      "desktop.activity.apply.cancel": "Renderer-supplied Apply cancel",
      "desktop.activity.apply.confirm": "Renderer-supplied Apply confirm",
      "desktop.activity.restore.title": "Renderer-supplied Restore title",
      "desktop.activity.restore.message": "Renderer-supplied Restore message",
      "desktop.activity.restore.cancel": "Renderer-supplied Restore cancel",
      "desktop.activity.restore.confirm": "Renderer-supplied Restore confirm",
    } })
    const nativeResponses: { options: MessageBoxOptions; response: number }[] = []
    const nativeOptions: MessageBoxOptions[] = []
    const nativeDialog = {
      ...dialog,
      showMessageBox: (async (parent: InstanceType<typeof BrowserWindow>, options: MessageBoxOptions) => {
        const next = JSON.parse(await readFile(join(session, "next-dialog.json"), "utf8")) as { step: number }
        await rename(join(session, "next-dialog.json"), join(session, "dialog.json"))
        nativeOptions.push({ ...options, buttons: options.buttons?.slice() })
        await waitFor("trusted compositor window capture", () => lstat(join(session, `dialog-ready-${next.step}`)).catch(() => undefined))
        const result = await dialog.showMessageBox(parent, options)
        nativeResponses.push({ options: { ...options, buttons: options.buttons?.slice() }, response: result.response })
        await writeFile(join(session, `dialog-response-${next.step}`), String(result.response))
        return result
      }) as typeof dialog.showMessageBox,
    }
    const armClient = owned.openActivityArm()
    const applyClient = owned.openActivityApply()
    assert.ok(armClient && applyClient, "Desktop Arm/Apply private clients must be available")
    const moveReceipts: ActivityMove.Receipt[] = []
    const ipcOwned = {
      ...owned,
      openActivityMove: () => {
        const client = owned.openActivityMove()
        if (!client) return undefined
        return {
          ...client,
          async confirm(...args: Parameters<typeof client.confirm>) {
            const result = await client.confirm(...args)
            if (result) moveReceipts.push(result)
            return result
          },
        }
      },
    }
    registerActivityArmIpc({ ipcMain, BrowserWindow, dialog: nativeDialog, rendererDevURL: rendererURL, getOwned: () => ipcOwned })
    const attestationClient = owned.openActivityAttestation()
    assert.ok(attestationClient)
    const attestationTrace: string[] = []
    let attestation: ActivityAttestation.Receipt | undefined
    const attestationOwned = {
      ...owned,
      openActivityAttestation: () => ({
        isCurrent: attestationClient.isCurrent,
        pairs: attestationClient.pairs,
        bind: attestationClient.bind,
        async preview(...args: Parameters<typeof attestationClient.preview>) {
          const result = await attestationClient.preview(...args)
          attestationTrace.push(`preview:${Boolean(result)}`)
          return result
        },
        async authorize(...args: Parameters<typeof attestationClient.authorize>) {
          const result = await attestationClient.authorize(...args)
          attestationTrace.push(`authorize:${Boolean(result)}`)
          return result
        },
        async approve(...args: Parameters<typeof attestationClient.approve>) {
          const result = await attestationClient.approve(...args)
          attestationTrace.push(`approve:${Boolean(result)}`)
          return result
        },
        async confirm(...args: Parameters<typeof attestationClient.confirm>) {
          const result = await attestationClient.confirm(...args)
          attestation = result
          attestationTrace.push(`confirm:${Boolean(result)}`)
          return result
        },
      }),
    }
    registerActivityAttestationIpc({ ipcMain, BrowserWindow, dialog: nativeDialog, rendererDevURL: rendererURL, getOwned: () => attestationOwned })
    window = new BrowserWindow({ show: true, webPreferences: { preload: process.env.ACTIVITY_ARM_PRELOAD!, sandbox: true, nodeIntegration: false, contextIsolation: true } })
    window.webContents.on("preload-error", (_event, _path, error) => console.error("Activity Monitor preload failed", error))
    window.webContents.on("render-process-gone", (_event, details) => console.error("Activity Monitor renderer exited", details))
    console.log("Activity Monitor Electron window created")
    await window.loadURL(`${rendererURL}/?server=${encodeURIComponent(owned.url)}`)
    console.log("Activity Monitor renderer loaded")
    assert.equal(await window.webContents.executeJavaScript("typeof process"), "undefined")
    const rendererStatus = await readFile(`/proc/${window.webContents.getOSProcessId()}/status`, "utf8")
    const rendererSandbox = /^Seccomp:\s+2$/m.test(rendererStatus) && /^NoNewPrivs:\s+1$/m.test(rendererStatus)
    assert.equal(rendererSandbox, true, "the real Chromium renderer must be sandboxed")
    const inspect = async () => await window!.webContents.executeJavaScript(`window.api.inspectActivityArm(${JSON.stringify(owned.url)})`) as ActivityArm.PlanSnapshot
    const state = async () => await window!.webContents.executeJavaScript(`window.api.readActivityApply(${JSON.stringify(owned.url)})`) as ActivityApply.State
    const restoreState = async (binding: ActivityRestore.Request) =>
      await window!.webContents.executeJavaScript(`window.api.readActivityRestore(${JSON.stringify(owned.url)}, ${JSON.stringify(binding)})`) as ActivityRestore.State
    const target = await waitFor("registered target through Desktop IPC", async () => (await inspect())?.ready.find((item) => item.label === source))
    assert.ok((await state()).custodyPlan?.ready.some((item) => item.targetID === target.targetID), "signed Plan must include the protected target")
    console.log("Activity Monitor signed custody plan read")

    let step = 0
    const shown = (mode: "cancel" | "change" | "confirm", title: string, message: string, detail: string) => {
      assert.equal(nativeResponses.length, step, `expected a native dialog for step ${step}`)
      const result = nativeResponses[step - 1]!
      assert.equal(result.response, mode === "cancel" ? 0 : 1)
      assert.equal(result.options.title, title)
      assert.equal(result.options.message, message)
      assert.deepEqual(result.options.buttons, ["Cancel", title])
      assert.equal(result.options.defaultId, 0)
      assert.equal(result.options.cancelId, 0)
      assert.equal(result.options.detail, detail)
    }
    const arm = async (mode: "cancel" | "change" | "confirm", item: ActivityArm.Target) => {
      const request = { targets: [{ targetID: item.targetID, generation: item.generation }] }
      await writeFile(join(session, "next-dialog.json"), JSON.stringify({ step: ++step, mode }))
      const receipt = await window!.webContents.executeJavaScript(`window.api.armActivityQuarantine(${JSON.stringify(owned.url)}, ${JSON.stringify(request)})`) as ActivityArm.Receipt | undefined
      shown(mode, "Arm quarantine", "Arm quarantine for these targets?",
        `${JSON.stringify(item.label)} — ${JSON.stringify(projectID)}\nID: ${JSON.stringify(item.targetID)}\nGeneration: ${JSON.stringify(item.generation)}`)
      return receipt
    }
    const expectedAttestation = JSON.parse(await readFile(join(session, "attestation-request.json"), "utf8")) as ActivityAttestation.LandedCommits
    await waitFor("Monitor attestation component", async () => await window!.webContents.executeJavaScript(
      `Boolean([...document.querySelectorAll("button")].find((button) => button.textContent === "Read checkout pairs"))`,
    ))
    assert.equal(attestationTrace.length, 0, "mount must not create an attestation preview")
    await window.webContents.executeJavaScript(`([...document.querySelectorAll("button")].find((button) => button.textContent === "Read checkout pairs")).click()`)
    await waitFor("registered pair rendered in Monitor", async () => await window!.webContents.executeJavaScript(
      `Boolean(document.querySelector('option[value="activity-attest-pair"]'))`,
    ))
    assert.equal(attestationTrace.length, 0, "listing must not create an attestation preview")
    await window.webContents.executeJavaScript(`(() => {
      const pair = document.querySelector("select"); pair.value = "activity-attest-pair"; pair.dispatchEvent(new Event("change", { bubbles: true }));
      const commits = document.querySelector("textarea"); commits.value = ${JSON.stringify(expectedAttestation.commitSHAs.join(" "))}; commits.dispatchEvent(new Event("input", { bubbles: true }));
      [...document.querySelectorAll("button")].find((button) => button.textContent === "Check claim").click();
    })()`)
    await waitFor("bound claim rendered in Monitor", async () => await window!.webContents.executeJavaScript(
      `Boolean([...document.querySelectorAll("button")].find((button) => button.textContent === "Open native confirmation"))`,
    ))
    assert.equal(attestationTrace.length, 0, "binding must not create an attestation preview")
    const attestationRequest = await window.webContents.executeJavaScript(
      `window.api.discoverActivityAttestation(${JSON.stringify(owned.url)}, ${JSON.stringify({ pairID: "activity-attest-pair", commitSHAs: expectedAttestation.commitSHAs })})`,
    ) as ActivityAttestation.CheckoutBinding
    assert.equal(attestationRequest.objectIdentity, expectedAttestation.objectIdentity)
    assert.equal(attestationRequest.directory, expectedAttestation.directory)
    const substituted = await window.webContents.executeJavaScript(
      `window.api.attestActivityCheckout(${JSON.stringify(owned.url)}, ${JSON.stringify({ ...attestationRequest, objectIdentity: "substituted-object" })})`,
    )
    assert.equal(substituted, undefined, "object identity substitution must fail before any native dialog")
    assert.equal(nativeResponses.length, 0)
    await writeFile(join(session, "next-dialog.json"), JSON.stringify({ step: ++step, mode: "cancel", attestation: true }))
    await window.webContents.executeJavaScript(`([...document.querySelectorAll("button")].find((button) => button.textContent === "Open native confirmation")).click()`)
    const cancelledAttestation = await waitFor("native attestation cancellation", async () => nativeResponses[step - 1])
    assert.equal(cancelledAttestation.response, 0)
    await waitFor("cancelled Monitor attestation", async () => await window!.webContents.executeJavaScript(
      `document.body.textContent.includes("The claim could not be recorded or verified")`,
    ))
    assert.equal(nativeResponses[step - 1]?.response, 0)
    assert.equal(nativeResponses[step - 1]?.options.defaultId, 0)
    assert.equal(nativeResponses[step - 1]?.options.cancelId, 0)
    assert.equal(attestation, undefined, "cancelling must not record a receipt")
    assert.ok(!attestationTrace.some((entry) => entry.startsWith("authorize:")), "cancelling must not authorize")
    await window.webContents.executeJavaScript(`([...document.querySelectorAll("button")].find((button) => button.textContent === "Check claim")).click()`)
    await waitFor("rechecked Monitor attestation", async () => await window!.webContents.executeJavaScript(
      `Boolean([...document.querySelectorAll("button")].find((button) => button.textContent === "Open native confirmation"))`,
    ))
    await writeFile(join(session, "next-dialog.json"), JSON.stringify({ step: ++step, mode: "confirm", attestation: true }))
    await window.webContents.executeJavaScript(`([...document.querySelectorAll("button")].find((button) => button.textContent === "Open native confirmation")).click()`)
    await waitFor("Monitor attestation receipt", async () => await window!.webContents.executeJavaScript(
      `document.body.textContent.includes("Attestation recorded.")`,
    ))
    await writeFile(join(session, "attestation-stage.json"), JSON.stringify({
      stages: attestationTrace, nativeDialogCount: nativeResponses.length, expectedDialogCount: step,
    }))
    assert.ok(attestationTrace.includes("confirm:true"), JSON.stringify({ stages: attestationTrace, nativeDialogCount: nativeResponses.length, expectedDialogCount: step }))
    const attestationDialog = nativeResponses[step - 1]!
    assert.equal(attestationDialog.response, 1)
    assert.equal(attestationDialog.options.title, "Confirm activity attestation")
    assert.deepEqual(attestationDialog.options.buttons, ["Cancel", "Confirm activity attestation"])
    const shownRequest = JSON.parse(String(attestationDialog.options.detail).slice("Request: ".length)) as ActivityAttestation.LandedCommits
    assert.equal(shownRequest.kind, "landed-commits")
    assert.equal(shownRequest.target.targetID, attestationRequest.targetID)
    assert.equal(shownRequest.objectIdentity, attestationRequest.objectIdentity)
    assert.equal(shownRequest.directory, attestationRequest.directory)
    assert.deepEqual(shownRequest.commitSHAs, attestationRequest.commitSHAs)
    assert.equal(shownRequest.phrase, attestationRequest.phrase)
    assert.ok(shownRequest.target.generation, "the native dialog must show the live refreshed generation")
    console.log("Activity Monitor attestation confirmed")
    assert.equal(await arm("cancel", target), undefined)
    assert.equal((await state()).custodyPlan?.approvals.length, 0, "cancelling Arm must leave no receipt")
    const stale = await armClient.preview({ targets: [{ targetID: target.targetID, generation: target.generation }] })
    assert.ok(stale)
    assert.equal(await arm("change", target), undefined, "a replacement in the Arm modal must invalidate the approved identity")
    assert.equal((await state()).custodyPlan?.approvals.length, 0)
    assert.equal(await armClient.confirm({ previewID: stale.previewID }), undefined, "a stale preview cannot arm")
    await writeFile(join(session, "restore-source"), "")
    await waitFor("fixture source restoration", () => lstat(join(session, "source-restored")).catch(() => undefined))
    const current = await waitFor("restored target through Desktop IPC", async () => (await inspect())?.ready.find((item) => item.targetID === target.targetID))
    const armReceipt = await arm("confirm", current)
    assert.ok(armReceipt)
    assert.deepEqual((await state()).custodyPlan?.approvals[0]?.receipt, armReceipt)
    const request = { approvalID: armReceipt.approvalID, targetID: current.targetID, generation: current.generation }
    const armed = await state()
    assert.equal(armed.available, true)
    assert.deepEqual(armed.eligible, [request])
    const preview = await applyClient.preview(request)
    assert.ok(preview)
    assert.equal(preview.target.label, source)
    const destination = join(root, "quarantine", "q-" + createHash("sha256").update(JSON.stringify([current.targetID, current.generation])).digest("hex"))
    assert.equal(preview.destination, destination)
    const apply = async (mode: "cancel" | "confirm") => {
      await writeFile(join(session, "next-dialog.json"), JSON.stringify({ step: ++step, mode, apply: true }))
      // Start a real ordinary-sidecar PTY workload while the native Apply dialog is visible.
      const attack = mode === "confirm" ? (async () => {
        await waitFor("visible native Apply dialog", () => lstat(join(session, "attack-request")).catch(() => undefined))
        const output = join(session, "pty-result.json")
        const outer = JSON.parse(await readFile(process.env.ACTIVITY_ARM_OUTER_X11!, "utf8")) as { display: string; authority: string }
        const started = await api("/api/pty", "POST", {
          command: python, args: ["-c", sourceSwap, source, output, join(root, "desktop.credential"), String(process.pid), outer.display, outer.authority],
        })
        assert.equal(started.status, 200, "the regular sidecar must still serve its real PTY API")
        const created = await started.json() as { data: { id: string; pid: number } }
        assert.ok(created.data.id)
        await waitFor("PTY workload to exit", async () => {
          const response = await api(`/api/pty/${created.data.id}`)
          assert.equal(response.status, 200)
          const pty = await response.json() as { data: { status: string; exitCode?: number } }
          if (pty.data.status !== "exited") return undefined
          assert.equal(pty.data.exitCode, 0)
          return true
        })
        const attack = JSON.parse(await readFile(output, "utf8")) as {
          uid: number; pid: number; errno?: string; renamed: boolean; sentinel: boolean
          credential: boolean; inheritedCredential: boolean; desktopMemory: boolean; custodyEnvironment: string[]
          x11Environment: string[]; outerAuthorization: boolean; outerConnection: boolean
        }
        assert.equal(attack.pid, created.data.pid)
        assert.equal(attack.uid, desktopUID, "the real workload must have the ordinary Desktop UID")
        assert.ok(attack.errno === "EACCES" || attack.errno === "EPERM", "the kernel must deny replacement of the protected source")
        assert.equal(attack.renamed, false)
        assert.equal(attack.sentinel, false)
        assert.equal(attack.credential, false)
        assert.equal(attack.inheritedCredential, false)
        assert.equal(attack.desktopMemory, false)
        assert.deepEqual(attack.custodyEnvironment, [])
        assert.deepEqual(attack.x11Environment, [])
        assert.equal(attack.outerAuthorization, false, "the PTY cannot read the administrator's outer X11 credential")
        assert.equal(attack.outerConnection, false, "the PTY cannot connect to the outer input server")
        await writeFile(join(session, "attack-complete"), "")
      })() : Promise.resolve()
      const [result] = await Promise.all([
        window!.webContents.executeJavaScript(`window.api.applyActivityQuarantine(${JSON.stringify(owned.url)}, ${JSON.stringify(request)})`) as Promise<ActivityApply.Receipt | undefined>,
        attack,
      ])
      shown(mode, "Apply quarantine", "Apply quarantine to this object?",
        `Approval: ${JSON.stringify(request.approvalID)}\nTarget: ${JSON.stringify(request.targetID)}\nPath: ${JSON.stringify(source)}\nGeneration: ${JSON.stringify(request.generation)}\nDestination: ${JSON.stringify(destination)}`)
      return result
    }
    assert.equal(await apply("cancel"), undefined)
    assert.deepEqual((await state()).results, [], "cancelling Apply must leave no recorded attempt")
    const applyReceipt = await apply("confirm")
    assert.ok(applyReceipt)
    assert.equal(applyReceipt.approvalID, request.approvalID)
    assert.equal(applyReceipt.targetID, request.targetID)
    assert.equal(applyReceipt.generation, request.generation)
    assert.equal(applyReceipt.outcome, "Out")
    assert.notEqual(applyReceipt.previewID, preview.previewID)
    const reread = await state()
    assert.equal(reread.results.find((item) => item.targetID === request.targetID && item.generation === request.generation)?.outcome, "Out")
    const restore = async (mode: "cancel" | "confirm") => {
      await writeFile(join(session, "next-dialog.json"), JSON.stringify({ step: ++step, mode, restore: true }))
      const receipt = await window!.webContents.executeJavaScript(`window.api.restoreActivityQuarantine(${JSON.stringify(owned.url)}, ${JSON.stringify(request)})`) as ActivityRestore.Attempt | undefined
      shown(mode, "Restore quarantine", "Restore this object to its original location?",
        `Approval: ${JSON.stringify(request.approvalID)}\nTarget: ${JSON.stringify(request.targetID)}\nQuarantine: ${JSON.stringify(destination)}\nOriginal: ${JSON.stringify(source)}\nGeneration: ${JSON.stringify(request.generation)}`)
      return receipt
    }
    assert.equal(await restore("cancel"), undefined)
    const beforeRestore = await restoreState(request)
    assert.equal(beforeRestore.partial, false)
    assert.equal(beforeRestore.rows.find((item) => item.targetID === request.targetID)?.outcome, "Out",
      "cancelling Restore must preserve the Out row")
    const restoreReceipt = await restore("confirm")
    assert.ok(restoreReceipt && restoreReceipt !== "unconfirmed")
    assert.equal(restoreReceipt.outcome, "Restored")
    const restoredState = await restoreState(request)
    assert.equal(restoredState.partial, false)
    assert.equal(restoredState.rows.find((item) => item.targetID === request.targetID && item.generation === request.generation)?.outcome, "Restored")
    assert.equal((await state()).results.find((item) => item.targetID === request.targetID && item.generation === request.generation)?.outcome,
      "Out", "Restore must retain the original Apply history")
    console.log("Activity Monitor protected quarantine round-trip verified")

    const moveClient = owned.openActivityMove()
    assert.ok(moveClient, "the installed Linux sidecar must expose protected Move")
    const moveState = async () => await window!.webContents.executeJavaScript(
      `window.api.activityMoveState(${JSON.stringify(owned.url)})`,
    ) as ActivityMove.Snapshot | undefined
    const artifactURL = `/api/capability/sessions/${sessionInfo.id}/artifacts`
    const artifactLocation = `location[directory]=${encodeURIComponent(protectedDirectory)}`
    const listedArtifacts = await api(`${artifactURL}?${artifactLocation}`)
    console.log(`Activity Monitor authorized artifact list HTTP ${listedArtifacts.status}`)
    assert.equal(listedArtifacts.status, 200, "the published XLSX must be listed through the normal capability API")
    const normalArtifacts = await listedArtifacts.json() as { items: { hash: string; bytes: number }[] }
    const item = await waitFor("real sheet_edit artifact in Activity Monitor IN/OUT", async () =>
      (await moveState())?.items.find((candidate) => candidate.registrationID === "installed-artifact" && candidate.state === "Original" &&
        normalArtifacts.items.some((artifact) => artifact.hash === candidate.hash && artifact.bytes === candidate.bytes)))
    assert.ok(item)
    console.log("Activity Monitor registered Move item matched the sidecar workbook")
    const artifactSource = join(protectedDirectory, ".orchestra-artifacts", item.hash)
    const artifactMoved = join(protectedDirectory, ".orchestra-artifacts-moved", item.hash)
    await writeFile(join(session, "move-item.json"), JSON.stringify({ id: item.id, hash: item.hash, bytes: item.bytes,
      registrationID: item.registrationID, source: artifactSource, moved: artifactMoved }))
    const moveUIAction = async (direction: ActivityMove.Direction, mode: "cancel" | "confirm") => {
      await writeFile(join(session, "next-dialog.json"), JSON.stringify({ step: ++step, mode, move: true, direction }))
      const selector = direction === "move" ? "activity-move" : "activity-move-restore"
      await waitFor(`visible ${direction} button for the sidecar workbook`, () => window!.webContents.executeJavaScript(`(() => {
        const row = [...document.querySelectorAll('[data-testid="activity-move-row"]')]
          .find((candidate) => candidate.querySelector("code")?.title === ${JSON.stringify(item.hash)})
        const button = row?.querySelector('[data-testid="${selector}"]')
        if (!(button instanceof HTMLButtonElement) || button.disabled) return false
        if (!row.textContent?.includes(${JSON.stringify(item.registrationID)}) || !row.textContent?.includes(${JSON.stringify(`${item.bytes} bytes`)}))
          throw new Error("Activity Monitor row must show the exact artifact digest and size")
        button.click()
        return true
      })()`))
      await waitFor(`native ${direction} dialog fixture`, () => lstat(join(session, `dialog-ready-${step}`)).catch(() => undefined))
      const shownDialog = nativeOptions[step - 1]!
      const restore = direction === "restore"
      const title = restore ? "Restore file" : "Move file"
      assert.equal(shownDialog.title, title)
      assert.equal(shownDialog.message, restore
        ? "Restore this file to its original location?"
        : "Move this file to its registered destination?")
      assert.deepEqual(shownDialog.buttons, ["Cancel", title])
      assert.equal(shownDialog.defaultId, 0)
      assert.equal(shownDialog.cancelId, 0)
      assert.ok(String(shownDialog.detail).includes(`ID: ${JSON.stringify(item.id)}`))
      assert.ok(String(shownDialog.detail).includes(`Source: ${JSON.stringify(restore ? artifactMoved : artifactSource)}`))
      assert.ok(String(shownDialog.detail).includes(`Destination: ${JSON.stringify(restore ? artifactSource : artifactMoved)}`))
    }
    const moveAction = async (direction: ActivityMove.Direction, mode: "cancel" | "confirm") => {
      console.log(`Activity Monitor ${direction} ${mode} started`)
      await moveUIAction(direction, mode)
      const responded = await waitFor(`native ${direction} dialog response`, async () => nativeResponses[step - 1])
      assert.equal(responded.response, mode === "cancel" ? 0 : 1)
      if (mode === "confirm") {
        const feedback = await waitFor("visible zero-reclaim Move receipt", async () => {
          const text = await window!.webContents.executeJavaScript(`Array.from(document.querySelectorAll('[role="status"]'))
            .map((node) => node.textContent ?? "").join(" ")`) as string
          return text.includes(item.id) && text.includes("0") ? text : undefined
        })
        assert.match(feedback, /0/)
      }
      const latest = await waitFor(`artifact state ${direction}/${mode}`, async () => {
        const found = (await moveState())?.items.find((candidate) => candidate.id === item.id)
        const expected = direction === "move" ? mode === "confirm" ? "Moved" : "Original" : mode === "confirm" ? "Restored" : "Moved"
        return found?.state === expected ? found : undefined
      })
      if (mode === "confirm") assert.equal(responded.options.detail?.includes("Source:") ?? false, true)
      return latest
    }
    assert.equal((await moveAction("move", "cancel")).state, "Original")
    const movedItem = await moveAction("move", "confirm")
    assert.equal(movedItem.hash, item.hash)
    const artifactPage = await api(`${artifactURL}?${artifactLocation}`)
    assert.equal(artifactPage.status, 200, "the normal authorized artifact list must remain available after Move")
    const listed = await artifactPage.json() as { items: { artifact: { id: string; revision: number }; hash: string; bytes: number }[] }
    const artifactRef = listed.items.find((entry) => entry.hash === item.hash && entry.bytes === item.bytes)?.artifact
    assert.ok(artifactRef, "the moved workbook must retain its normal capability artifact reference")
    const content = await api(`${artifactURL}/${artifactRef.id}/${artifactRef.revision}/content?${artifactLocation}`)
    assert.equal(content.status, 200, "the normal authorized artifact content API must read the workbook after Move")
    const movedBytes = new Uint8Array(await content.arrayBuffer())
    assert.equal(createHash("sha256").update(movedBytes).digest("hex"), item.hash)
    assert.equal(movedBytes.byteLength, item.bytes)
    await verifyArtifactWorkbook(movedBytes)
    await writeFile(join(session, "move-logical-read.json"), JSON.stringify({ status: content.status, hash: item.hash,
      bytes: movedBytes.byteLength, artifactID: artifactRef.id, revision: artifactRef.revision }))
    await writeFile(join(session, "create-empty-source"), "")
    await waitFor("nested empty fixture", () => lstat(join(session, "empty-source-ready")).catch(() => undefined))
    const emptyTarget = await waitFor("second managed target through Desktop IPC", async () =>
      (await inspect())?.ready.find((item) => item.label === emptySource))
    const emptyArm = await arm("confirm", emptyTarget)
    assert.ok(emptyArm)
    const emptyRequest = { approvalID: emptyArm.approvalID, targetID: emptyTarget.targetID, generation: emptyTarget.generation }
    const emptyDestination = join(root, "quarantine", "q-" + createHash("sha256")
      .update(JSON.stringify([emptyTarget.targetID, emptyTarget.generation])).digest("hex"))
    await writeFile(join(session, "next-dialog.json"), JSON.stringify({ step: ++step, mode: "confirm" }))
    const emptyApply = await window.webContents.executeJavaScript(
      `window.api.applyActivityQuarantine(${JSON.stringify(owned.url)}, ${JSON.stringify(emptyRequest)})`,
    ) as ActivityApply.Receipt | undefined
    shown("confirm", "Apply quarantine", "Apply quarantine to this object?",
      `Approval: ${JSON.stringify(emptyRequest.approvalID)}\nTarget: ${JSON.stringify(emptyRequest.targetID)}\nPath: ${JSON.stringify(emptySource)}\nGeneration: ${JSON.stringify(emptyRequest.generation)}\nDestination: ${JSON.stringify(emptyDestination)}`)
    assert.ok(emptyApply)
    assert.equal(emptyApply.outcome, "Out")
    const emptyClient = owned.openActivityEmpty()
    assert.ok(emptyClient, "Linux custody must expose the signed Empty client")
    const readEmpty = async () => await window!.webContents.executeJavaScript(
      `window.api.readActivityQuarantine(${JSON.stringify(owned.url)})`,
    ) as ActivityEmpty.Snapshot
    const beforeEmpty = await readEmpty()
    assert.equal(beforeEmpty.partial, false)
    assert.equal(beforeEmpty.canEmpty, true)
    assert.deepEqual(beforeEmpty.rows, [{
      ...emptyTarget, originalPath: emptySource, phase: "ready",
    }])
    const priorPreview = await emptyClient.preview({})
    assert.ok(priorPreview)
    const empty = async (mode: "cancel" | "confirm") => {
      await writeFile(join(session, "next-dialog.json"), JSON.stringify({ step: ++step, mode, empty: true, destination: emptyDestination }))
      const receipt = await window!.webContents.executeJavaScript(
        `window.api.emptyActivityQuarantine(${JSON.stringify(owned.url)})`,
      ) as ActivityEmpty.Receipt | undefined
      shown(mode, "Empty quarantine", "Permanently empty quarantine for every listed activity?",
        `${JSON.stringify(emptyTarget.label)} — ${JSON.stringify(emptyTarget.owner)}\nOriginal path: ${JSON.stringify(emptySource)}\nID: ${JSON.stringify(emptyTarget.targetID)}\nGeneration: ${JSON.stringify(emptyTarget.generation)}`)
      return receipt
    }
    assert.equal(await empty("cancel"), undefined)
    assert.deepEqual(await readEmpty(), beforeEmpty, "cancelling Empty must preserve the exact signed custody snapshot")
    const freshPreview = await emptyClient.preview({})
    assert.ok(freshPreview)
    assert.notEqual(freshPreview.previewID, priorPreview.previewID)
    assert.deepEqual(freshPreview.targets, priorPreview.targets)
    const emptyReceipt = await empty("confirm")
    assert.ok(emptyReceipt)
    assert.notEqual(emptyReceipt.previewID, priorPreview.previewID)
    assert.notEqual(emptyReceipt.previewID, freshPreview.previewID)
    assert.equal(emptyReceipt.outcome, "Verified")
    assert.deepEqual(emptyReceipt.targets, [{ targetID: emptyTarget.targetID, generation: emptyTarget.generation }])
    assert.deepEqual(await readEmpty(), { rows: [], canEmpty: false, partial: false })
    assert.equal((await moveState())?.items.find((candidate) => candidate.id === item.id)?.state, "Moved",
      "emptying quarantine must preserve the moved artifact")
    assert.equal((await moveAction("restore", "cancel")).state, "Moved")
    const moveRestore = await moveAction("restore", "confirm")
    assert.equal(moveRestore.state, "Restored")
    await writeFile(join(session, "move-ui-proven.json"), "")
    assert.equal(moveReceipts.length, 2, "only accepted native Move and Restore dialogs may reach confirmation")
    await writeFile(join(session, "report.json"), JSON.stringify({ desktopUID, sidecarUID, rendererSandbox, attestation, arm: armReceipt,
      apply: applyReceipt, restore: restoreReceipt, move: moveReceipts[0], moveRestore: moveReceipts[1], emptyArm, emptyApply, empty: emptyReceipt }))
  } catch (error) {
    console.error("Activity Monitor proof failed", error)
    throw error
  } finally {
    window?.destroy()
    page.close()
    llm.stop()
    await owned.listener.stop()
  }
}

async function handleDialogs(session: string, source: string, emptySource: string, quarantine: string, original: { dev: bigint; ino: bigint }, desktopPID: number, uid: number, window: string, signal: AbortSignal) {
  let handled = 0
  let emptyIdentity: string | undefined
  let artifactIdentity: { dev: bigint; ino: bigint } | undefined
  const moveProof: { direction: ActivityMove.Direction; mode: "confirm" | "cancel"; identity: string; state: "Original" | "Moved" | "Restored" }[] = []
  while (!signal.aborted) {
    if (await lstat(join(session, "create-empty-source")).catch(() => undefined)) {
      await rm(join(session, "create-empty-source"))
      assert.equal(emptyIdentity, undefined)
      await mkdir(emptySource, { mode: 0o700 })
      await mkdir(join(emptySource, "nested"), { mode: 0o700 })
      await writeFile(join(emptySource, "nested", "payload"), "nested custody fixture\n", { mode: 0o600 })
      const entry = await lstat(emptySource, { bigint: true })
      assert.ok(entry.isDirectory() && entry.uid === 0n && (entry.mode & 0o777n) === 0o700n)
      emptyIdentity = `${entry.dev}:${entry.ino}`
      await writeFile(join(session, "empty-source-ready"), JSON.stringify({ identity: emptyIdentity }), { flag: "wx" })
    }
    if (await lstat(join(session, "restore-source")).catch(() => undefined)) {
      await rm(join(session, "restore-source"))
      await rm(source, { recursive: true })
      await rename(`${source}.original`, source)
      await writeFile(join(session, "source-restored"), "")
    }
    const next = await readFile(join(session, "dialog.json"), "utf8").then(
      (body) => JSON.parse(body) as { step: number; mode: "cancel" | "change" | "confirm"; apply?: boolean; restore?: boolean; empty?: boolean; move?: boolean; attestation?: boolean; direction?: ActivityMove.Direction; destination?: string },
      (error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error },
    )
    if (next && next.step > handled) {
      console.log(`Activity Monitor native dialog ${next.step} requested`)
      assert.equal(await processUID(desktopPID), uid, "the Electron main process must run as the ordinary user")
      await run("xdotool", ["windowfocus", "--sync", window])
      const baseline = await westonFrame(window)
      await writeFile(join(session, `dialog-ready-${next.step}`), "", { flag: "wx" })
      // The outer window belongs to Weston. A real Wayland dialog changes the composed pixels inside it.
      let previous = baseline
      await waitFor("native Wayland dialog to paint", async () => {
        const frame = await westonFrame(window)
        const painted = frame !== baseline && frame === previous
        previous = frame
        return painted
      })
      if (next.mode === "change") {
        await rename(source, `${source}.original`)
        await mkdir(source, { mode: 0o700 })
        await writeFile(join(source, "payload"), "replacement\n")
      }
      if (next.mode === "confirm" && next.apply) {
        const afterCancel = await lstat(source, { bigint: true })
        assert.equal(`${afterCancel.dev}:${afterCancel.ino}`, `${original.dev}:${original.ino}`, "native cancellation must keep the source inode")
        assert.deepEqual(await readdir(quarantine), [], "native cancellation must leave quarantine empty")
        await writeFile(join(session, "attack-request"), "")
        await waitFor("ordinary PTY source replacement attempt", () => lstat(join(session, "attack-complete")).catch(() => undefined))
        const afterAttack = await lstat(source, { bigint: true })
        assert.equal(`${afterAttack.dev}:${afterAttack.ino}`, `${original.dev}:${original.ino}`)
      }
      if (next.mode === "confirm" && next.restore) {
        await assert.rejects(lstat(source), { code: "ENOENT" }, "cancelling Restore must leave the original location empty")
        const entries = await readdir(quarantine)
        assert.equal(entries.length, 1, "cancelling Restore must preserve the custody entry")
        const held = await lstat(join(quarantine, entries[0]!), { bigint: true })
        assert.equal(`${held.dev}:${held.ino}`, `${original.dev}:${original.ino}`, "cancelling Restore must preserve the quarantined inode")
        const { Database } = await import("bun:sqlite")
        const ledger = new Database(join(dirname(quarantine), "activity-custody.sqlite"), { readonly: true })
        try {
          assert.deepEqual(ledger.query("SELECT outcome FROM activity_restore").all(), [],
            "no Restore outcome may be written before confirmation")
        } finally {
          ledger.close()
        }
      }
      if (next.mode === "cancel" && next.restore) {
        await assert.rejects(lstat(source), { code: "ENOENT" }, "the object must remain quarantined until Restore confirmation")
        const entries = await readdir(quarantine)
        assert.equal(entries.length, 1)
        const held = await lstat(join(quarantine, entries[0]!), { bigint: true })
        assert.equal(`${held.dev}:${held.ino}`, `${original.dev}:${original.ino}`, "Apply must preserve the inode in custody before Restore")
      }
      if (next.empty) {
        assert.ok(emptyIdentity && next.destination && dirname(next.destination) === quarantine &&
          /^q-[a-f0-9]{64}$/.test(next.destination.slice(quarantine.length + 1)))
        await assert.rejects(lstat(emptySource), { code: "ENOENT" })
        const held = await lstat(next.destination, { bigint: true })
        assert.equal(`${held.dev}:${held.ino}`, emptyIdentity, "Empty cancellation must preserve the quarantined inode")
        assert.equal(await readFile(join(next.destination, "nested", "payload"), "utf8"), "nested custody fixture\n")
      }
      if (next.move) {
        assert.ok(next.direction)
        const artifact = JSON.parse(await readFile(join(session, "move-item.json"), "utf8")) as {
          source: string; moved: string
        }
        const [atSource, atMoved] = await Promise.all([
          lstat(artifact.source, { bigint: true }).catch(() => undefined),
          lstat(artifact.moved, { bigint: true }).catch(() => undefined),
        ])
        if (next.direction === "move") {
          assert.ok(atSource?.isFile())
          artifactIdentity ??= { dev: atSource.dev, ino: atSource.ino }
          assert.equal(String(atSource.dev) + ":" + String(atSource.ino), String(artifactIdentity.dev) + ":" + String(artifactIdentity.ino))
          assert.equal(atMoved, undefined, "Move confirmation must precede creation of its destination")
        } else {
          assert.equal(atSource, undefined, "Restore confirmation must precede restoration to the original path")
          assert.ok(atMoved?.isFile())
          artifactIdentity ??= { dev: atMoved.dev, ino: atMoved.ino }
          assert.equal(String(atMoved.dev) + ":" + String(atMoved.ino), String(artifactIdentity.dev) + ":" + String(artifactIdentity.ino))
        }
      }
      if (next.attestation && next.mode === "cancel") {
        // Escape can be retried safely if the compositor has not given keyboard focus to the modal yet.
        const answered = () => lstat(join(session, `dialog-response-${next.step}`)).catch(() => undefined)
        await run("xdotool", ["key", "Escape"])
        if (!await waitFor("attestation cancellation acknowledgement", answered, 1_000).catch(() => undefined)) {
          await run("xdotool", ["key", "Escape"])
          await waitFor("attestation cancellation acknowledgement", answered, 5_000)
        }
      } else {
        await run("xdotool", next.mode === "cancel" ? ["key", "Return"] : ["key", "Tab", "Return"])
      }
      console.log(`Activity Monitor native dialog ${next.step} answered`)
      if (next.move && next.direction && artifactIdentity) {
        const artifact = JSON.parse(await readFile(join(session, "move-item.json"), "utf8")) as { source: string; moved: string }
        const isMoved = next.direction === "move" ? next.mode === "confirm" : next.mode === "cancel"
        const placement = await waitFor("physical artifact move outcome", async () => {
          const [atSource, atMoved] = await Promise.all([
            lstat(artifact.source, { bigint: true }).catch(() => undefined),
            lstat(artifact.moved, { bigint: true }).catch(() => undefined),
          ])
          const current = isMoved ? atMoved : atSource
          const absent = isMoved ? atSource : atMoved
          if (!current || absent || !current.isFile() ||
            String(current.dev) + ":" + String(current.ino) !== String(artifactIdentity!.dev) + ":" + String(artifactIdentity!.ino)) return undefined
          return isMoved ? "Moved" as const : next.direction === "restore" && next.mode === "confirm" ? "Restored" as const : "Original" as const
        })
        if (next.direction === "move" && next.mode === "confirm") {
          const logical = await waitFor("normal capability artifact read while moved", async () =>
            await readFile(join(session, "move-logical-read.json"), "utf8").then((body) => JSON.parse(body) as {
              hash: string; bytes: number; status: number; artifactID: string; revision: number
            }, (error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error }))
          const item = JSON.parse(await readFile(join(session, "move-item.json"), "utf8")) as { hash: string; bytes: number }
          assert.equal(logical.status, 200)
          assert.equal(logical.hash, item.hash)
          assert.equal(logical.bytes, item.bytes)
          assert.ok(logical.artifactID && Number.isSafeInteger(logical.revision))
        }
        moveProof.push({ direction: next.direction, mode: next.mode === "confirm" ? "confirm" : "cancel",
          identity: String(artifactIdentity.dev) + ":" + String(artifactIdentity.ino), state: placement })
        await writeFile(join(session, "move-physical-proof.json"), JSON.stringify(moveProof))
      }
      handled = next.step
    }
    await delay(75)
  }
}

async function westonImage(window: string) {
  const capture = Bun.spawn(["xwd", "-silent", "-id", window], { stdout: "pipe", stderr: "inherit" })
  const image = await new Response(capture.stdout).arrayBuffer()
  assert.equal(await capture.exited, 0, "could not capture the outer Weston window")
  assert.ok(image.byteLength > 100_000)
  return image
}

async function westonFrame(window: string) {
  return createHash("sha256").update(new Uint8Array(await westonImage(window))).digest("hex")
}

async function westonPng(window: string) {
  const image = await westonImage(window)
  const convert = Bun.spawn(["convert", "xwd:-", "png:-"], { stdin: new Uint8Array(image), stdout: "pipe", stderr: "inherit" })
  const png = Buffer.from(await new Response(convert.stdout).arrayBuffer())
  assert.equal(await convert.exited, 0, "could not convert the nested Wayland screenshot")
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a")
  return png
}

const sourceSwap = `import errno, json, os, subprocess, sys
source, output, credential_file, desktop_pid, outer_display, outer_authority = sys.argv[1:]
moved = source + ".attacker"
sentinel = os.path.join(source, "sentinel")
result = {"uid": os.getuid(), "pid": os.getpid(), "custodyEnvironment": [key for key in os.environ if key.startswith("ORCHESTRA_ACTIVITY_CUSTODY_")]}
try:
    with open(credential_file, "rb"):
        result["credential"] = True
except PermissionError:
    result["credential"] = False
result["inheritedCredential"] = False
for name in os.listdir("/proc/self/fd"):
    try:
        result["inheritedCredential"] |= os.readlink("/proc/self/fd/" + name) == credential_file
    except FileNotFoundError:
        pass
try:
    with open("/proc/" + desktop_pid + "/mem", "rb"):
        result["desktopMemory"] = True
except PermissionError:
    result["desktopMemory"] = False
result["x11Environment"] = [key for key in ("DISPLAY", "XAUTHORITY") if key in os.environ]
try:
    with open(outer_authority, "rb"):
        result["outerAuthorization"] = True
except PermissionError:
    result["outerAuthorization"] = False
outer = subprocess.run(["/usr/bin/xdotool", "getdisplaygeometry"],
    env={"DISPLAY": outer_display, "XAUTHORITY": outer_authority}, capture_output=True, timeout=5)
result["outerConnection"] = outer.returncode == 0
try:
    os.rename(source, moved)
    os.mkdir(source)
    with open(sentinel, "w", encoding="utf-8") as file:
        file.write("attacker replacement")
except OSError as error:
    result["errno"] = errno.errorcode.get(error.errno, str(error.errno))
result.update({"renamed": os.path.exists(moved), "sentinel": os.path.exists(sentinel)})
with open(output, "w", encoding="utf-8") as file:
    json.dump(result, file)
`

async function unixRequest(socketPath: string, path: string, body: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number | undefined; mac: string | null; body: string }>((resolve, reject) => {
    const req = request({ socketPath, path, method: "POST", agent: false, signal: AbortSignal.timeout(15_000),
      headers: { ...headers, "content-type": "application/json", "content-length": String(Buffer.byteLength(body)) } }, (response) => {
      const chunks: Buffer[] = []
      response.on("data", (chunk: Buffer) => chunks.push(chunk))
      response.once("error", reject)
      response.once("end", () => {
        const mac = response.headers[ActivityPrivateChannel.macHeader]
        resolve({ status: response.statusCode, mac: typeof mac === "string" ? mac : null, body: Buffer.concat(chunks).toString("utf8") })
      })
    })
    req.once("error", reject)
    req.end(body)
  })
}

async function processUID(pid: number) {
  const status = await readFile(`/proc/${pid}/status`, "utf8")
  const record = status.match(/^Uid:\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)$/m)
  assert.ok(record, `missing UID witness for process ${pid}`)
  const ids = record.slice(1).map(Number)
  assert.ok(ids.every((uid) => uid === ids[0]), `process ${pid} has differing real, effective, saved or filesystem UIDs`)
  return ids[0]
}

async function waitFor<T>(description: string, attempt: () => Promise<T | undefined | false>, timeout = 15_000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const outcome = await attempt()
    if (outcome) return outcome
    await delay(100)
  }
  throw new Error(`Timed out waiting for ${description}`)
}

async function run(command: string, args: string[]) {
  const child = Bun.spawn([command, ...args], { stdout: "ignore", stderr: "pipe" })
  const error = new Response(child.stderr).text()
  const timeout = setTimeout(() => child.kill("SIGKILL"), 10_000)
  try {
    assert.equal(await child.exited, 0, `${command} failed: ${await error}`)
  } finally {
    clearTimeout(timeout)
  }
}

if (process.argv.includes("--activity-arm-child"))
  void child().then(async () => (await import("electron")).app.exit(0), async (error) => {
    console.error(error)
    const { app } = await import("electron")
    app.exit(1)
  })
else
  void parent().catch((error) => { console.error(error); process.exitCode = 1 })

async function artifactUnixRequest(socketPath: string, incoming: Request) {
  const body = Buffer.from(await incoming.arrayBuffer())
  return await new Promise<Response>((resolve, reject) => {
    const outgoing = request({ socketPath, path: new URL(incoming.url).pathname, method: "POST", agent: false,
      signal: AbortSignal.timeout(15_000), headers: Object.fromEntries(incoming.headers) }, (response) => {
      const chunks: Buffer[] = []
      response.on("data", (chunk: Buffer) => chunks.push(chunk))
      response.once("error", reject)
      response.once("end", () => resolve(new Response(Buffer.concat(chunks), {
        status: response.statusCode, headers: Object.fromEntries(Object.entries(response.headers)
          .flatMap(([name, value]) => typeof value === "string" ? [[name, value]] : [])),
      })))
    })
    outgoing.once("error", reject)
    outgoing.end(body)
  })
}
