import { describe, expect, test } from "bun:test"
import { linuxFlags } from "./launch.process"

const executable = "/opt/HuGR Orchestra Beta/ai.hugr.orchestra.beta"
const switches = ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0", "--lang=en-US"]

describe("Linux process argument observation", () => {
  test("retains normal NUL argument boundaries and metadata without exposing arguments", () => {
    const bytes = Buffer.from([executable, ...switches, "a value with spaces", ""].join("\0"))
    const result = linuxFlags(bytes, executable)
    expect(result.available).toBe(true)
    expect(result.noSandbox).toBe(false)
    expect(result.recognized).toEqual(switches)
    expect(result.observation).toMatchObject({ representation: "nul-separated-arguments", bytes: bytes.length,
      nulTerminated: true, nulCount: 5, nonemptySegments: 5 })
    expect(result.observation?.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(result)).not.toContain("a value with spaces")
  })

  test("recognizes the Chromium title after the exact executable prefix including spaces", () => {
    const result = linuxFlags(Buffer.from([executable, ...switches].join(" ") + "\0"), executable)
    expect(result.available).toBe(true)
    expect(result.noSandbox).toBe(false)
    expect(result.recognized).toEqual(switches)
    expect(result.observation).toMatchObject({ representation: "chromium-space-joined-process-title",
      nulTerminated: true, nulCount: 1, nonemptySegments: 1, compactExecutablePrefixMatches: true })
    expect(result.observation?.boundaryScope).toContain("original argv boundaries unavailable")
  })

  test("does not attest unavailable, incomplete, or ambiguous argument representations", () => {
    for (const text of ["", [executable, ...switches].join(" "), "/wrong/executable " + switches.join(" ") + "\0",
      ["/wrong/executable", ...switches, ""].join("\0"), "\0" + [executable, ...switches, ""].join("\0"),
      "\0" + [executable, ...switches].join(" ") + "\0", [executable, ...switches].join(" ") + "\0unexpected\0"]) {
      const result = linuxFlags(Buffer.from(text), executable)
      expect(result.available).toBe(false)
      expect(result.noSandbox).toBeUndefined()
      expect(result.recognized).toEqual([])
      expect(result.observation?.representation).toBe("unrecognized")
    }
  })

  test("requires complete switch words rather than substrings or assigned values", () => {
    for (const separator of ["\0", " "]) {
      const altered = switches.flatMap((value) => [value + "-suffix", "--value=" + value])
      const result = linuxFlags(Buffer.from([executable, ...altered].join(separator) + "\0"), executable)
      expect(result.available).toBe(true)
      expect(result.recognized).toEqual([])
      expect(result.noSandbox).toBe(false)
    }
  })

  test("detects every sandbox disabling switch conservatively across all representations", () => {
    for (const name of ["--no-sandbox", "--disable-sandbox", "--disable-setuid-sandbox"]) {
      for (const value of [name, name + "=false"]) {
        for (const separator of ["\0", " "]) {
          const result = linuxFlags(Buffer.from([executable, ...switches, value].join(separator) + "\0"), executable)
          expect(result.available).toBe(true)
          expect(result.noSandbox).toBe(true)
        }
        const unknown = linuxFlags(Buffer.from("unrecognized " + value), executable)
        expect(unknown.available).toBe(false)
        expect(unknown.noSandbox).toBe(true)
      }
    }
  })
})
