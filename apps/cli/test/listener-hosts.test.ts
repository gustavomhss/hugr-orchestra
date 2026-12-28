import { describe, expect, test } from "bun:test"
import { listenerHosts } from "../src/commands/handlers/serve-host"

const defaults = ["localhost", "127.0.0.1", "[::1]"]
const info = { netmask: "", mac: "00:00:00:00:00:00", internal: false, cidr: null }

describe("listenerHosts", () => {
  test("keeps the defaults and brackets a raw IPv6 bind without duplicating loopback", () => {
    for (const hostname of ["localhost", "127.0.0.1", "::1", "[::1]"])
      expect(listenerHosts(hostname, [], {})).toEqual(defaults)
    expect(listenerHosts("orchestra.internal", [], {})).toEqual([...defaults, "orchestra.internal"])
    expect(listenerHosts("0.0.0.0", [], {})).toEqual([...defaults, "0.0.0.0"])
  })

  test("includes IPv4 and IPv6 interfaces and deduplicates aliases, bind and interface addresses", () => {
    expect(
      listenerHosts("::", ["proxy.example.test", "proxy.example.test", "[2001:db8::10]"], {
        missing: undefined,
        loopback: [
          { ...info, family: "IPv4", address: "127.0.0.1", internal: true },
          { ...info, family: "IPv6", address: "::1", internal: true, scopeid: 0 },
        ],
        ethernet: [
          { ...info, family: "IPv4", address: "192.0.2.10" },
          { ...info, family: "IPv6", address: "2001:db8::10", scopeid: 0 },
          { ...info, family: "IPv6", address: "2001:db8::10", scopeid: 0 },
        ],
      }),
    ).toEqual([...defaults, "[::]", "192.0.2.10", "[2001:db8::10]", "proxy.example.test"])
  })

  test("does not add unusable discovered addresses or attach the local scopeid", () => {
    expect(
      listenerHosts("localhost", [], {
        ethernet: [
          { ...info, family: "IPv4", address: "not-an-ip" },
          { ...info, family: "IPv6", address: "fe80::1%en0", scopeid: 7 },
          { ...info, family: "IPv6", address: "fe80::2", scopeid: 7 },
        ],
      }),
    ).toEqual([...defaults, "[fe80::2]"])
  })

  const denied = () => Object.assign(new Error("A system error occurred: getifaddrs returned an error"), {
    code: "ERR_SYSTEM_ERROR", syscall: "getifaddrs", errno: 1,
  })
  test("recognized getifaddrs EPERM on explicit loopback keeps only known authorities and explicit aliases", () => {
    for (const hostname of ["localhost", "127.0.0.1", "::1", "[::1]"])
      expect(listenerHosts(hostname, ["proxy.example.test", "", "bad/path"], () => { throw denied() }))
        .toEqual([...defaults, "proxy.example.test", "", "bad/path"])
    expect(listenerHosts("localhost", [], () => ({
      local: [{ ...info, family: "IPv4", address: "192.0.2.10" }],
    }))).toEqual([...defaults, "192.0.2.10"])
  })

  test("interface enumeration does not silently relax wildcard, external or unknown errors", () => {
    const sameError = denied()
    for (const hostname of ["0.0.0.0", "::", "[::]", "192.0.2.10", "orchestra.internal", "127.0.0.2", "localhost."]) {
      let caught: unknown
      try { listenerHosts(hostname, [], () => { throw sameError }) } catch (error) { caught = error }
      expect(caught).toBe(sameError)
    }
    for (const unexpected of [
      new Error("getifaddrs returned an error"),
      Object.assign(denied(), { code: "EACCES" }),
      Object.assign(denied(), { syscall: "bind" }),
      Object.assign(denied(), { errno: 5 }),
      Object.assign(denied(), { errno: "1" }),
      { code: "ERR_SYSTEM_ERROR", syscall: "getifaddrs", errno: 1 },
      undefined,
    ]) {
      let caught = false
      try { listenerHosts("localhost", [], () => { throw unexpected }) }
      catch (error) { caught = true; expect(error).toBe(unexpected) }
      expect(caught).toBe(true)
    }
  })

  test("preserves invalid explicit bind names and aliases for Server validation", () => {
    const aliases = ["", " bad host ", "https://proxy.example.test", "bad/path", "[fe80::1%en0]"]
    expect(listenerHosts("bad/bind", aliases, {})).toEqual([...defaults, "bad/bind", ...aliases])
  })
})
