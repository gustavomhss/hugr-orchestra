import fs from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { Project } from "@orchestra/core/project"
import { GitCli } from "@orchestra/core/git-cli"
import { publishTerritoryCatalog } from "@orchestra/atlas-boundary"
import { materializeStaticOwnSnapshot, parseOwnSnapshot } from "@orchestra/atlas-boundary/materialize"
const projectID = Project.ID.global
export const units = ["packages/alpha/shared", "packages/beta/shared"]
const sources = ["src/alpha.ts", "src/beta.ts"]

export const atlas = (directory: string, scopeProjectID = projectID) =>
  Effect.gen(function* () {
    const cli = yield* GitCli.Service
    const git = (args: string[]) =>
      cli
        .run(["-c", "user.email=atlas@example.com", "-c", "user.name=Atlas", "-c", "commit.gpgsign=false", ...args], {
          cwd: directory,
        })
        .pipe(
          Effect.flatMap((result) =>
            result.exitCode === 0 ? Effect.succeed(result.text().trim()) : Effect.die(result.stderr.toString()),
          ),
        )
    yield* Effect.promise(async () => {
      await fs.mkdir(path.join(directory, "src"), { recursive: true })
      await fs.writeFile(path.join(directory, "src/alpha.ts"), "export const alpha = 1\n")
      await fs.writeFile(path.join(directory, "src/beta.ts"), "export const beta = 2\n")
    })
    yield* git(["init", "-q"])
    // A real Git worktree checkout and fixture status must share the same EOL policy.
    yield* git(["config", "--local", "core.autocrlf", "false"])
    if ((yield* git(["config", "--local", "--get", "core.autocrlf"])) !== "false") {
      return yield* Effect.die("Fixture Git checkout policy not pinned")
    }
    yield* git(["add", "src"])
    yield* git(["commit", "-q", "-m", "source fixture"])
    const revision = yield* git(["rev-parse", "HEAD"])
    const blobs = (yield* git(["hash-object", "--no-filters", "--", ...sources])).split(/\r?\n/)
    const snapshot = parseOwnSnapshot(
      JSON.stringify({
        schemaVersion: 1,
        snapshot: "genesis-fixture",
        sourceRevision: revision,
        units: units.map((unit, index) => ({
          unit: { level: "module", id: unit, grounding: null },
          sourceBlobs: { [sources[index]]: blobs[index] },
          pack: {
            unit: `${unit} owns bounded behavior.`,
            invariants: [
              { nodeId: `${unit}:contract`, tier: "T1", claim: `${unit} stays deterministic.`, freshness: "FRESH" },
            ],
            shape: { contents: [sources[index]], owner: "atlas", tier: "T1" },
            edges: { dependents: [], dependencies: [] },
            gotchas: [],
            memory: null,
            drill: { finer: [], refresh: { pull: `poke:${unit}` }, complement: { pull: `relate:${unit}` } },
            grounding: { source: "tree" },
            tokenEstimate: 20,
            manifest: { pointers: [], truncated: false },
            pullReachable: [],
            advisory: [],
            advisoryDropped: 0,
          },
        })),
      }),
    )
    if (!snapshot) return yield* Effect.die("canonical fixture refused")
    const output = materializeStaticOwnSnapshot(snapshot)
    yield* Effect.promise(() =>
      Promise.all(
        [
          {
            path: "TERRITORY-CATALOG.json",
            content: JSON.stringify(
              publishTerritoryCatalog(scopeProjectID, [
                { name: "backend", owner: "backend", tier: "T1", globs: ["src/**"] },
              ]),
            ),
          },
          { path: "OWN-SNAPSHOT.json", content: JSON.stringify(snapshot) },
          ...output.skills,
          output.coverage,
        ].map(async (file) => {
          await fs.mkdir(path.dirname(path.join(directory, file.path)), { recursive: true })
          await fs.writeFile(path.join(directory, file.path), file.content)
        }),
      ),
    )
  })
