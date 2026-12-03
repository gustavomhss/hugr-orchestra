import { cp, lstat, readlink } from "node:fs/promises"
import { join } from "node:path"
import { copyTreeSitter, requireTreeSitterBundle, treeSitterBundle } from "@orchestra/script/tree-sitter-prebuilds"
import { RipgrepBundle } from "@orchestra/core/ripgrep/bundle"
import { verifyCliArtifact } from "./cli-artifact-integrity"

export { nativeCliTarget, readCliManifest, verifyCliArtifact, type CliArtifactManifest } from "./cli-artifact-integrity"

// The omni pair a CLI loads from beside its binary: the addon plus its supervisor, named .exe on Windows. The CLI
// build ships them in bin/ from OMNI_ARTIFACTS; producers stage them in omni-<target>/ and the installer copies them
// next to the installed binary.
export function omniCompanions(target: string) {
  return ["hugr_omni.node", target.startsWith("windows-") ? "hugr-omni-supervisor.exe" : "hugr-omni-supervisor"]
}

export class OmniPairMissingError extends Error {
  constructor(target: string, path: string) {
    super(
      `Omni pair missing for ${target}: ${path} must be a regular file. Build the CLI with OMNI_ARTIFACTS so it ships ${omniCompanions(target).join(" and ")} next to the binary.`,
    )
    this.name = "OmniPairMissingError"
  }
}

// Both files of the pair as regular files in one directory, or a named error.
export async function requireOmniPair(directory: string, target: string) {
  const results = await Promise.allSettled(
    omniCompanions(target).map(async (name) => {
      const path = join(directory, name)
      if (!(await lstat(path).catch(() => undefined))?.isFile()) throw new OmniPairMissingError(target, path)
      return path
    }),
  )
  for (const result of results) if (result.status === "rejected") throw result.reason
  return results.flatMap((result) => result.status === "fulfilled" ? [result.value] : [])
}

// A CLI loads maestro-arsenal's tree-sitter from tree-sitter/ beside its binary. The bundle keeps each target's copy in
// tree-sitter-<target>/, staged from the CLI build's bin/tree-sitter.
export function cliTreeSitterTarget(target: string) {
  const [platform, arch] = target.split("-")
  return { os: platform === "windows" ? "win32" : platform!, arch: arch!, abi: target.endsWith("-musl") ? "musl" : undefined }
}

/** Copies a target's tree-sitter bundle from `from` to `to`, refusing by name one that lacks a file or a binding. */
export function copyCliTreeSitter(from: string, to: string, target: string) {
  const bundle = cliTreeSitterTarget(target)
  requireTreeSitterBundle(from, bundle)
  copyTreeSitter(treeSitterBundle(bundle).map((file) => ({ from: join(from, file), to: file })), to, bundle)
}

/** The ripgrep pin key for a CLI target; undefined where ripgrep publishes no build for it. */
export function cliRipgrepKey(target: string) {
  return RipgrepBundle.key(cliTreeSitterTarget(target))
}

/**
 * How to check a CLI target's code signature on this host, for a caller that spawns it: `codesign --verify --strict` for
 * macOS code, Authenticode status `Valid` for Windows code. Undefined where the target is never signed (Linux) or this
 * host cannot check it.
 */
export function signatureCheck(target: string, file: string, platform: string = process.platform) {
  if (target.startsWith("darwin-") && platform === "darwin")
    return { command: "/usr/bin/codesign", args: ["--verify", "--strict", file], valid: (_stdout: string) => true }
  if (target.startsWith("windows-") && platform === "win32")
    return {
      command: "powershell.exe",
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `(Get-AuthenticodeSignature -LiteralPath '${file.replaceAll("'", "''")}').Status`,
      ],
      valid: (stdout: string) => stdout.trim() === "Valid",
    }
}

/**
 * Whether staging signs this target's executables, so an rg left unsigned means signing was skipped: macOS code is
 * always signed on a macOS host (ad hoc without an identity); Windows code only where scripts/sign-windows.ps1 can
 * sign (Actions with Azure Artifact Signing configured). An intentionally unsigned build is byte-checked against the pin.
 */
export function ripgrepSigning(target: string, env: Record<string, string | undefined> = process.env, platform: string = process.platform) {
  if (target.startsWith("darwin-") && platform === "darwin") return "required" as const
  if (
    target.startsWith("windows-") &&
    platform === "win32" &&
    env.GITHUB_ACTIONS === "true" &&
    ["AZURE_TRUSTED_SIGNING_ENDPOINT", "AZURE_TRUSTED_SIGNING_ACCOUNT_NAME", "AZURE_TRUSTED_SIGNING_CERTIFICATE_PROFILE"].every((name) => env[name])
  )
    return "required" as const
}

/**
 * Copies a ripgrep directory staged by RipgrepBundle (rg, its license texts and manifest) from `from` to `to`, checking
 * both against the pins for `target` by default. The atomic installer checks the private copy before publishing it.
 * A signed rg must pass `signature`. Returns the copy's check.
 */
export async function copyCliRipgrep(
  from: string,
  to: string,
  target: string,
  options: NonNullable<Parameters<typeof RipgrepBundle.verify>[2]> & { privateStaging?: boolean } = {},
) {
  const key = cliRipgrepKey(target)
  if (!key) throw new Error(`ripgrep publishes no build for ${target}`)
  // The atomic installer can check once in its private directory before publication.
  if (!options.privateStaging) await RipgrepBundle.verify(from, key, options)
  await cp(from, to, { recursive: true, errorOnExist: true, force: false })
  if (options.privateStaging && !(await lstat(to)).isDirectory())
    throw new Error("staged ripgrep bundle must be a real directory")
  return RipgrepBundle.verify(to, key, options)
}

export async function requireMacOwnedCliLayout(directory: string, target: string) {
  const treeSitter = `tree-sitter-${target}`
  // Omni probes beside the CLI before Resources/omni. Reject anything that could shadow the actual packaged pair.
  const omni = join(directory, "..", "omni")
  const results = await Promise.allSettled([
    (async () => {
      const [link, tree] = await Promise.allSettled([
        readlink(join(directory, "tree-sitter")),
        lstat(join(directory, treeSitter)),
      ])
      if (link.status === "rejected" || link.value !== treeSitter)
        throw new Error("Packaged macOS CLI requires a relative link to its real tree-sitter directory")
      if (tree.status === "rejected") throw tree.reason
      if (!tree.value.isDirectory())
        throw new Error("Packaged macOS CLI requires a relative link to its real tree-sitter directory")
      requireTreeSitterBundle(join(directory, treeSitter), cliTreeSitterTarget(target))
    })(),
    lstat(omni).then((stat) => {
      if (!stat.isDirectory()) throw new Error("Packaged macOS Omni directory must be real")
    }),
    ...omniCompanions(target).map(async (name) => {
      if (await optionalStat(join(directory, name)))
        throw new Error(`Packaged macOS CLI has a shadowing Omni resource: ${name}`)
    }),
    requireOmniPair(omni, target),
  ])
  for (const result of results) if (result.status === "rejected") throw result.reason
}

type MacOwnedCliPhase = "digest" | "layout" | "ripgrep"

export async function verifyMacOwnedCli(
  directory: string,
  target: string,
  expectedVersion: string,
  signature: (file: string) => Promise<boolean>,
  onPhase?: (phase: MacOwnedCliPhase) => void,
  verifiedArtifact?: ReturnType<typeof verifyCliArtifact>,
) {
  function track<A>(phase: MacOwnedCliPhase, result: Promise<A>) {
    return onPhase ? result.finally(() => onPhase(phase)) : result
  }

  const ripgrep = join(directory, `ripgrep-${target}`)
  const [artifact, layout, rg] = await Promise.allSettled([
    verifiedArtifact ?? track("digest", verifyCliArtifact(directory, target, undefined, 8 * 1024 * 1024)),
    track("layout", requireMacOwnedCliLayout(directory, target)),
    track(
      "ripgrep",
      optionalStat(ripgrep).then(async (stat) => {
        if (!stat) return
        if (!stat.isDirectory()) throw new Error("Packaged macOS ripgrep directory must be real")
        await RipgrepBundle.verify(ripgrep, cliRipgrepKey(target)!, { signature, signed: ripgrepSigning(target) })
      }),
    ),
  ])
  for (const result of [layout, rg]) if (result.status === "rejected") throw result.reason
  if (artifact.status === "rejected") throw artifact.reason
  if (artifact.value.version !== expectedVersion)
    throw new Error("Desktop package version differs from owned CLI manifest")
  return artifact.value
}

function optionalStat(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined
    throw error
  })
}
