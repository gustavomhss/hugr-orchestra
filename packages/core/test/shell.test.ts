import { describe, expect, test } from "bun:test"
import { mkdir, symlink, writeFile } from "node:fs/promises"
import path from "path"
import { Shell } from "@orchestra/core/shell"
import { FSUtil } from "@orchestra/core/fs-util"
import { which } from "@orchestra/core/util/which"
import { tmpdir } from "./fixture/tmpdir"

const withShell = async (shell: string | undefined, fn: () => void | Promise<void>) => {
  const prev = process.env.SHELL
  if (shell === undefined) delete process.env.SHELL
  else process.env.SHELL = shell
  Shell.acceptable.reset()
  Shell.preferred.reset()
  try {
    await fn()
  } finally {
    if (prev === undefined) delete process.env.SHELL
    else process.env.SHELL = prev
    Shell.acceptable.reset()
    Shell.preferred.reset()
  }
}

describe("shell", () => {
  test.skipIf(process.platform === "win32")("uses a host sh without accepting a workspace interpreter", async () => {
    await using workspace = await tmpdir()
    await using host = await tmpdir()
    await using fallback = await tmpdir()
    const localShell = path.join(workspace.path, "sh")
    const hostShell = path.join(fallback.path, "sh")
    await writeFile(localShell, "#!/bin/sh\n", { mode: 0o700 })
    await writeFile(hostShell, "#!/bin/sh\n", { mode: 0o700 })
    const workspaceAlias = path.join(host.path, "workspace")
    await symlink(workspace.path, workspaceAlias)
    const workdir = path.join(workspace.path, "nested")
    await mkdir(workdir)
    await symlink(localShell, path.join(host.path, "sh"))
    const colonPath = path.join(host.path, "host:shells")
    const colonAlias = path.join(host.path, "host-shells")
    await mkdir(colonPath)
    await symlink(colonPath, colonAlias)
    await symlink(localShell, path.join(colonPath, "sh"))
    const loop = path.join(host.path, "loop")
    await symlink(loop, loop)
    expect(await Shell.hostSh(fallback.path, [workspace.path])).toBe(hostShell)
    expect(await Shell.hostSh([path.join(host.path, "missing"), fallback.path].join(path.delimiter), [workspace.path])).toBe(hostShell)
    for (const unsafe of ["", ".", "bin", `${fallback.path}/../shells`, workspace.path, workspaceAlias, host.path, colonAlias, loop]) {
      expect(await Shell.hostSh([fallback.path, unsafe].join(path.delimiter), [workspace.path])).toBe("/bin/sh")
    }
    expect(await Shell.hostSh([fallback.path, workspace.path].join(path.delimiter), [workspaceAlias, workdir])).toBe("/bin/sh")
    expect(await Shell.hostSh(undefined, [workspace.path])).toBe("/bin/sh")
  })

  test("normalizes shell names", () => {
    expect(Shell.name("/bin/bash")).toBe("bash")
    if (process.platform === "win32") {
      expect(Shell.name("C:/tools/NU.EXE")).toBe("nu")
      expect(Shell.name("C:/tools/PWSH.EXE")).toBe("pwsh")
    }
  })

  test("detects login shells", () => {
    expect(Shell.login("/bin/bash")).toBe(true)
    expect(Shell.login("C:/tools/pwsh.exe")).toBe(false)
  })

  test("detects posix shells", () => {
    expect(Shell.posix("/bin/bash")).toBe(true)
    expect(Shell.posix("/bin/fish")).toBe(false)
    expect(Shell.posix("C:/tools/pwsh.exe")).toBe(false)
  })

  test("falls back when configured shell cannot be resolved", async () => {
    await withShell(undefined, async () => {
      const preferred = Shell.preferred()
      const acceptable = Shell.acceptable()
      expect(Shell.preferred("orchestra-missing-shell")).toBe(preferred)
      expect(Shell.acceptable("orchestra-missing-shell")).toBe(acceptable)
    })
  })

  test("falls back for terminal-only acceptable shells", () => {
    expect(Shell.name(Shell.acceptable("fish"))).not.toBe("fish")
    expect(Shell.name(Shell.acceptable("nu"))).not.toBe("nu")
  })

  test("builds command args per shell family", () => {
    expect(Shell.args("/bin/sh", "echo hi", "/tmp")).toEqual(["-c", "echo hi"])
    expect(Shell.args("/usr/bin/fish", "echo hi", "/tmp")).toEqual(["-c", "echo hi"])
    const zsh = Shell.args("/bin/zsh", "echo hi", "/tmp")
    expect(zsh[0]).toBe("-l")
    expect(zsh[1]).toBe("-c")
    expect(zsh.at(-1)).toBe("/tmp")
  })

  if (process.platform === "win32") {
    test("rejects blacklisted shells case-insensitively", async () => {
      await withShell("NU.EXE", async () => {
        expect(Shell.name(Shell.acceptable())).not.toBe("nu")
      })
    })

    test("normalizes Git Bash shell paths from env", async () => {
      const shell = "/cygdrive/c/Program Files/Git/bin/bash.exe"
      await withShell(shell, async () => {
        expect(Shell.preferred()).toBe(FSUtil.windowsPath(shell))
      })
    })

    test.skipIf(!Shell.gitbash())("resolves /usr/bin/bash from env to Git Bash", async () => {
      const bash = Shell.gitbash()
      if (!bash) throw new Error("Git Bash is not installed; the skipIf above should have skipped this test")
      await withShell("/usr/bin/bash", async () => {
        expect(Shell.acceptable()).toBe(bash)
        expect(Shell.preferred()).toBe(bash)
      })
    })

    test.skipIf(!Shell.gitbash())("resolves bare bash to Git Bash before PATH", async () => {
      const bash = Shell.gitbash()
      if (!bash) throw new Error("Git Bash is not installed; the skipIf above should have skipped this test")
      expect(Shell.acceptable("bash")).toBe(bash)
      expect(Shell.preferred("bash")).toBe(bash)
      await withShell("bash", async () => {
        expect(Shell.acceptable()).toBe(bash)
        expect(Shell.preferred()).toBe(bash)
      })
    })

    test.skipIf(!(which("pwsh") || which("powershell")))("resolves bare PowerShell shells", async () => {
      const shell = which("pwsh") || which("powershell")
      if (!shell) throw new Error("PowerShell is not on PATH; the skipIf above should have skipped this test")
      await withShell(path.win32.basename(shell), async () => {
        expect(Shell.preferred()).toBe(shell)
      })
    })
  }
})
