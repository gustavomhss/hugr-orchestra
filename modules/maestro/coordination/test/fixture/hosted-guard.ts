import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

// `acceptance.verify` / `repo-guards` from the immutable SOL publication.
export const publishedGuardCommand = [
  'set -euo pipefail',
  '[[ "${SOL_GUARD_BASE}" =~ ^[0-9a-f]{40}$ && "${SOL_PLAN_HEAD}" =~ ^[0-9a-f]{40}$ ]]',
  '[[ $(pwd -P) = "${SOL_WORKTREE}" && $(git --no-replace-objects rev-parse --show-toplevel) = "${SOL_WORKTREE}" && $(git --no-replace-objects rev-parse --verify \'HEAD^{commit}\') = "${SOL_PLAN_HEAD}" ]]',
  '[[ $(git --no-replace-objects cat-file -t "${SOL_GUARD_BASE}") = commit ]]',
  'git --no-replace-objects merge-base --is-ancestor "${SOL_GUARD_BASE}" "${SOL_PLAN_HEAD}"',
  'bun run check:guards --base "${SOL_GUARD_BASE}"',
].join("\n")

export async function installHostedGuard(directory: string, failTreeRead: boolean) {
  const source = path.resolve(import.meta.dir, "../../../../../script/guards")
  const installed = path.join(directory, "script/guards")
  const bin = path.join(directory, ".git/fixture-guard-bin")
  const quote = (word: string) => `'${word.replaceAll("'", `'"'"'`)}'`
  await mkdir(path.join(installed, "rules"), { recursive: true })
  await Promise.all([
    writeFile(path.join(installed, "config.toml"), await readFile(path.join(source, "config.toml"))),
    writeFile(path.join(installed, "rules/conflict-markers.toml"), await readFile(path.join(source, "rules/conflict-markers.toml"))),
  ])
  if (failTreeRead) {
    const git = Bun.which("git")
    if (!git) throw new Error("Expected the native Git executable")
    await mkdir(bin, { recursive: true })
    // Scope the fault to just this runner's pinned rule listing. The real Git executable handles other operations.
    await writeFile(path.join(bin, "git"), [
      '#!/bin/sh',
      'if [ "$1" = "-C" ] && [ "$3" = "ls-tree" ] && [ "$8" = "script/guards/rules" ]; then exit 74; fi',
      `exec ${quote(git)} "$@"`,
      "",
    ].join("\n"), { mode: 0o700 })
  }
  const invocation = `${quote(process.execPath)} ${quote(path.join(source, "run.ts"))} --cwd .`
  await writeFile(path.join(directory, "package.json"), JSON.stringify({
    scripts: { "check:guards": failTreeRead ? `PATH=${quote(bin)}:"$PATH" ${invocation}` : invocation },
  }))
}
