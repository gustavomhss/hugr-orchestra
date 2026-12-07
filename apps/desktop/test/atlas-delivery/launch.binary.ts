import assert from "node:assert/strict"
import { open } from "node:fs/promises"

/** Only native, single-architecture images are eligible; a build label is not the architecture oracle. */
export async function binaryArchitecture(file: string) {
  const handle = await open(file, "r")
  try {
    const header = Buffer.alloc(64)
    assert.equal((await handle.read(header, 0, header.length, 0)).bytesRead, header.length)
    if (header.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))) {
      assert.equal(header[4], 2, "A 64-bit ELF image is required")
      assert.equal(header[5], 1, "The native targets use little-endian ELF")
      const machine = header.readUInt16LE(18)
      assert.ok(machine === 62 || machine === 183)
      return { format: "ELF", machine, arch: machine === 62 ? "x64" : "arm64" }
    }
    if (header.readUInt32LE(0) === 0xfeedfacf) {
      const machine = header.readUInt32LE(4)
      assert.ok(machine === 0x01000007 || machine === 0x0100000c, "Unsupported Mach-O CPU")
      return { format: "Mach-O-64-single", machine, arch: machine === 0x01000007 ? "x64" : "arm64" }
    }
    if (header.readUInt16LE(0) === 0x5a4d) {
      const offset = header.readUInt32LE(0x3c)
      const pe = Buffer.alloc(26)
      assert.ok(offset >= 64 && offset < (await handle.stat()).size - pe.length)
      assert.equal((await handle.read(pe, 0, pe.length, offset)).bytesRead, pe.length)
      assert.equal(pe.readUInt32LE(0), 0x00004550)
      const machine = pe.readUInt16LE(4)
      assert.ok(machine === 0x8664 || machine === 0xaa64, "PE emulation/hybrid architectures are not accepted")
      assert.equal(pe.readUInt16LE(24), 0x20b, "PE32+ is required")
      return { format: "PE32+", machine, arch: machine === 0x8664 ? "x64" : "arm64" }
    }
    throw new Error("NATIVE_SINGLE_ARCHITECTURE_IMAGE_REQUIRED")
  } finally { await handle.close() }
}
