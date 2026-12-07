import type { Pack } from "../manifest"
import type { TargetId } from "../../backend-toolkit/target"

const version = "1.23.0"
const release = `https://github.com/open-policy-agent/opa/releases/download/v${version}`
const binaryIntegrity = {
  "darwin-arm64": "sha256-0g7WXZrv/6QZ61micPlfABBNmBd2ScKS6ydh6qHgNlE=",
  "darwin-x64": "sha256-1iBnAHqUc6qdfvxZNukB1+9Jr//bza3yP12qlQRfmQM=",
  "linux-arm64": "sha256-SIpZfTmgnrKQlmP3XWq5GLzzjNMaZ8RHXrczE5OPvWs=",
  "linux-x64": "sha256-Wj/irulMNwpc31msyiEB4qSK4X0s+RHUXwr2zdP+Tmo=",
  "win32-x64": "sha256-zqx5/J+e5zonQp6PKR+IQdZjh2jbLpO+K6snf1/frxw=",
} as const satisfies Record<TargetId, `sha256-${string}`>

function target(id: TargetId, asset: string, executable = "opa") {
  return { executable, artifact: { url: `${release}/${asset}`, integrity: binaryIntegrity[id],
    format: "raw" as const, entries: [{ from: asset, to: executable, executable: true }] } }
}

// Private review preparation manifest. Asset hashes come from the tagged release; only Linux x64 has a product runner.
export default {
  id: "opa", version, license: "Apache-2.0", upstream: "open-policy-agent/opa", binaryIntegrity,
  targets: {
    "darwin-arm64": target("darwin-arm64", "opa_darwin_arm64"),
    "darwin-x64": target("darwin-x64", "opa_darwin_amd64"),
    "linux-arm64": target("linux-arm64", "opa_linux_arm64_static"),
    "linux-x64": target("linux-x64", "opa_linux_amd64_static"),
    "win32-x64": target("win32-x64", "opa_windows_amd64.exe", "opa.exe"),
  },
  notices: [{
    url: "https://raw.githubusercontent.com/open-policy-agent/opa/7c0ba9de299900febb624e46c8255fdf97847b12/LICENSE",
    integrity: "sha256-xllut76FgcGL5zbIRvuRc7aezPbvlMUTWJPsVr2Sugg=",
    filename: "license.txt",
  }],
  fit: { role: "check", input: "Host-approved Rego policy and a captured JSON document", skills: [] },
} as const satisfies Pack & { readonly binaryIntegrity: typeof binaryIntegrity }
