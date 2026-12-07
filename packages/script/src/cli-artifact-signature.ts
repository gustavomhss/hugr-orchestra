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
