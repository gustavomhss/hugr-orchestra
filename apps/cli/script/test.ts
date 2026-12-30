#!/usr/bin/env bun
// `bun run test`, the CLI suite Turbo runs in test.yml's unit lane: every test file here except the ones below, which
// belong to a dedicated native lane and refuse at load anywhere else. A new test file runs by default; leaving one out
// takes an entry naming the lane that runs it.
import boardDriverFiles from "./board-driver-tests.json"

const explicit = process.argv.slice(2).map((arg) => arg.replace(/^\.\//, ""))
const elsewhere = [
  // test.yml: each long Linux native Board HTTP driver file has its own clock.
  ...boardDriverFiles.filter((file) => !explicit.includes(file)),
  // distribution-bundle.yml: native POSIX lifecycle only.
  "test/distribution-native.test.ts",
  // distribution-bundle.yml: actual Windows npm only.
  "test/distribution-windows.test.ts",
  // distribution-bundle.yml: owned musl guests only.
  "test/distribution-musl.test.ts",
  "test/fixture/distribution-musl-guest.test.ts",
  // artifact-native.yml: needs ORCHESTRA_ARTIFACT_NATIVE_LANE on a Darwin, musl or glibc-with-musl host, and imports
  // the artifact suites below on that host.
  "test/artifact-native-lane.test.ts",
  // Imported by artifact-native-lane.test.ts on its Darwin lanes only: needs a case-insensitive APFS volume.
  "test/artifact-case-alias.test.ts",
  // POSIX rename races refuse on Windows; this lane runs them on Linux, and artifact-native.yml on its POSIX hosts.
  ...(process.platform === "win32" ? ["test/artifact-posix-race.test.ts"] : []),
]
// An entry that names no file would exclude nothing while claiming another lane covers it.
const missing = (
  await Promise.all(elsewhere.map(async (file) => ((await Bun.file(file).exists()) ? [] : [file])))
).flat()
if (missing.length) throw new Error(`script/test.ts excludes test files that do not exist: ${missing.join(", ")}`)

const child = Bun.spawn(
  [
    process.execPath,
    "test",
    "--timeout",
    "30000",
    ...elsewhere.map((file) => `--path-ignore-patterns=${file}`),
    ...process.argv.slice(2),
  ],
  { stdio: ["inherit", "inherit", "inherit"] },
)
process.exit(await child.exited)
