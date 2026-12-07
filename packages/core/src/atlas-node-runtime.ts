export * as AtlasNodeRuntime from "./atlas-node-runtime"

import type { BackendToolkitTarget } from "./backend-toolkit/target"
import type { ToolkitRuntime } from "./toolkit/runtime"

/** Atlas needs Node, whose native Windows ARM64 pin is independent of the closed backend-engine target set. */
export function target(
  machine: BackendToolkitTarget.Host,
  backend: ReturnType<typeof BackendToolkitTarget.detect>,
): { readonly target: ToolkitRuntime.TargetId } | { readonly unsupported: string } {
  if (!("unsupported" in backend) || backend.unsupported !== "cpu-arm64-windows") return backend
  if (machine.platform !== "win32" || machine.arch !== "arm64") return backend
  const kernel = /^\d+(?:\.\d+)*$/.test(machine.kernel) ? Number.parseInt(machine.kernel, 10) : NaN
  if (!Number.isFinite(kernel)) return { unsupported: "windows-version-unavailable" }
  if (kernel < 10) return { unsupported: "windows-below-10" }
  return { target: "win32-arm64" }
}
