import { isIP } from "node:net"
import { networkInterfaces } from "node:os"

/**
 * The HTTP Host authorities this listener answers to: loopback names, the bind hostname, local interface
 * addresses and explicit aliases. Scheme-less Authorities are normalized and rejected by the server policy.
 */
export function listenerHosts(
  hostname: string,
  aliases: ReadonlyArray<string> = [],
  interfaces: ReturnType<typeof networkInterfaces> | typeof networkInterfaces = networkInterfaces,
): ReadonlyArray<string> {
  let discovered: ReturnType<typeof networkInterfaces>
  try {
    discovered = typeof interfaces === "function" ? interfaces() : interfaces
  } catch (caught) {
    // A definite loopback listener needs no local interface inventory to
    // admit its existing loopback authorities. Bun can report EPERM from
    // getifaddrs in restricted Linux environments; do not generalize to
    // wildcard/external binds or unrelated failures.
    const error = caught as NodeJS.ErrnoException
    if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname) ||
        !(caught instanceof Error) || error.code !== "ERR_SYSTEM_ERROR" ||
        error.syscall !== "getifaddrs" || error.errno !== 1) throw caught
    discovered = {}
  }
  const host = (address: string) => (isIP(address) === 6 ? `[${address}]` : address)
  const addresses = Object.values(discovered)
    .flatMap((entries) => entries ?? [])
    .map((entry) => entry.address)
    // Interface-local zone identifiers cannot be used as HTTP Host authorities.
    .filter((address) => isIP(address) !== 0 && !address.includes("%"))

  // Preserve explicit aliases, including invalid values, for visible Server validation.
  return [...new Set(["localhost", "127.0.0.1", "[::1]", host(hostname), ...addresses.map(host), ...aliases])]
}

export * as ServeHost from "./serve-host"
