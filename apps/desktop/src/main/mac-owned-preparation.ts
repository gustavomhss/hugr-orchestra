import { access } from "node:fs/promises"
import { join, sep } from "node:path"
import { verifyBootstrapSignature } from "./background-cli"
import { nativeCliTarget, verifyCliArtifact } from "./cli-artifact-integrity"
import { verifyMacOwnedCli } from "./cli-artifacts"
import { MAC_SIGNED } from "./constants"
import { desktopEnv, filterShellEnv, sidecarEnvironment } from "./sidecar-env"
import { getUserShell, loadShellEnvAsync } from "./shell-env"

/** Worker-side Mac preparation. The caller owns the worker and adopts the returned environment. */
export async function prepareMacOwnedLaunch(
  input: { resourcesPath: string; userDataPath: string; version: string },
  logger: { log(message: string, meta?: Record<string, unknown>): void; warn(message: string, meta?: Record<string, unknown>): void },
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const tracing = process.env.ORCHESTRA_DESKTOP_STARTUP_TRACE === "1"
  const milestones: Record<string, number> | undefined = tracing ? { started: Date.now() } : undefined
  const directory = join(input.resourcesPath, "cli")
  const target = nativeCliTarget("darwin", process.arch)
  const claudeExecutable = join(input.resourcesPath, "claude-code", "claude")
  if (tracing) logger.log("desktop shell environment started")
  // Shell diagnostic messages can contain the user's shell path; keep only the outcome.
  const shell = loadShellEnvAsync(getUserShell(), {
    log: (message) => logger.log(message.startsWith("[server] Loaded shell environment")
      ? "[server] Loaded shell environment" : "[server] Shell environment unavailable"),
  }, signal).then((value) => {
    if (tracing) logger.log("desktop shell environment ready")
    return value
  })
  const verified = verifyCliArtifact(directory, target, undefined, 8 * 1024 * 1024).then((artifact) => {
    if (milestones) milestones.workerVerified = Date.now()
    return artifact
  }).finally(() => { if (milestones) milestones.digest = Date.now() })
  const cli = verifyMacOwnedCli(directory, target, input.version, (file) => {
    if (milestones) milestones.codesignStarted = Date.now()
    return verifyBootstrapSignature(target, file, signal).finally(() => {
      if (milestones) milestones.codesign = Date.now()
    })
  }, milestones && ((phase) => { milestones[phase] = Date.now() }), verified)
  if (milestones) milestones.loaded = Date.now()
  // A failure or cancellation must not orphan a sibling verification or shell attempt.
  const [shellResult, cliResult, resourceResult, digestResult] = await Promise.allSettled([
    shell, cli, access(claudeExecutable), verified,
  ]).finally(() => {
    if (milestones) logger.log("desktop CLI preparation milestones", { milestones })
  })
  if (cliResult.status === "rejected") throw cliResult.reason
  if (shellResult.status === "rejected") throw shellResult.reason
  if (resourceResult.status === "rejected") throw resourceResult.reason
  if (digestResult.status === "rejected") throw digestResult.reason
  signal.throwIfAborted()
  const kept = filterShellEnv(shellResult.value)
  if (kept?.PATH) process.env.PATH = kept.PATH
  Object.assign(process.env, desktopEnv(input.userDataPath))
  if (input.resourcesPath.split(sep).join("/").includes("/apps/desktop/dist"))
    logger.warn("running from a build output that the next build deletes; install the app elsewhere", {
      resources: input.resourcesPath,
    })
  const env = sidecarEnvironment({ env: process.env, shell: kept, userDataPath: input.userDataPath,
    resourcesPath: input.resourcesPath, outDir: "", packaged: true, signed: MAC_SIGNED, claudeExecutable })
  if (tracing) logger.log("owned sidecar environment ready")
  logger.log("v2 CLI executable resolved", { binary: cliResult.value.path, version: cliResult.value.version, packaged: true })
  return { cli: { path: cliResult.value.path, expectedVersion: cliResult.value.version }, env,
    ...(kept?.PATH ? { shellPath: kept.PATH } : {}) }
}
