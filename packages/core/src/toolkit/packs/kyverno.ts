import type { Pack } from "../manifest"

const version = "1.20.0"
const release = `https://github.com/kyverno/kyverno/releases/download/v${version}`
const artifact = (name: string, hex: string, executable = "kyverno") => ({ executable, artifact: {
  url: `${release}/${name}`, integrity: `sha256-${Buffer.from(hex, "hex").toString("base64")}` as `sha256-${string}`,
  format: name.endsWith(".zip") ? "zip" as const : "tar.gz" as const,
  entries: [{ from: executable, to: executable, executable: true }],
} })

// Distribution pins are release-asset digests. Only linux-x64 has measured executable identity and runtime qualification.
export default {
  id: "kyverno", version, license: "Apache-2.0", upstream: "kyverno/kyverno",
  binaryIntegrity: { "linux-x64": "sha256-JgVMzUL08e0LDMMYfAkHFIiE8vMLk+aYSaeC5nFO9Ig=" },
  targets: {
    "linux-x64": artifact("kyverno-cli_v1.20.0_linux_x86_64.tar.gz", "06b8f3ca7b5626473be8fb4d343ad54ab84e317142766f72420e7d44b80942e2"),
    "linux-arm64": artifact("kyverno-cli_v1.20.0_linux_arm64.tar.gz", "7d002205369f8ebb8a5570efb6a1bfc4fa02e67ca74d6d8cf2f27783e0e54759"),
    "darwin-arm64": artifact("kyverno-cli_v1.20.0_darwin_arm64.tar.gz", "9f7e537bdf39ff4f1819d978aec791a4dafa1cfd382f75f53baf422702452149"),
    "darwin-x64": artifact("kyverno-cli_v1.20.0_darwin_x86_64.tar.gz", "2e31ed3df7fda3252a74c897eb6b7b581e634e0759796b43ce0d2472d7376275"),
    "win32-x64": artifact("kyverno-cli_v1.20.0_windows_x86_64.zip", "8f90ecd540b87252eb6d43702bdf2543f7fd026043b4b28de4540338cf247725", "kyverno.exe"),
  },
  notices: [{ url: "https://raw.githubusercontent.com/kyverno/kyverno/v1.20.0/LICENSE", integrity: "sha256-xx0jnfkXJvxRnG63LTGOxlggYnIysveWIZ6H3PNdCrQ=", filename: "license.txt" }],
  fit: { role: "check", input: "host-approved policy and captured Kubernetes resource", skills: [] },
} as const satisfies Pack & { readonly binaryIntegrity: { readonly "linux-x64": `sha256-${string}` } }
