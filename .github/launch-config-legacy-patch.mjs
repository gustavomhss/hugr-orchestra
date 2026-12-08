import { readFileSync, writeFileSync } from "node:fs"

const path = "packages/core/src/config.ts"
let source = readFileSync(path, "utf8")

function replaceExactlyOnce(before, after, label) {
  const first = source.indexOf(before)
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error(`${label}: expected exactly one source match`)
  }
  source = source.slice(0, first) + after + source.slice(first + before.length)
}

replaceExactlyOnce(
`  const decodeOptions = { errors: "all", onExcessProperty: "ignore", propertyOrder: "original" } as const
  const decodeInfo = Schema.decodeUnknownEffect(Info, decodeOptions)
  const decodeOldInfo = Schema.decodeUnknownEffect(ConfigUpgradeSource.Info, decodeOptions)`,
`  const decodeOptions = { errors: "all", onExcessProperty: "ignore", propertyOrder: "original" } as const
  const strictOptions = { ...decodeOptions, onExcessProperty: "error" } as const
  const decodeInfo = Schema.decodeUnknownEffect(Info, decodeOptions)
  const decodeOldInfo = Schema.decodeUnknownEffect(ConfigUpgradeSource.Info, decodeOptions)
  const decodeOldInfoStrict = Schema.decodeUnknownEffect(ConfigUpgradeSource.Info, strictOptions)`,
"decoder setup",
)

replaceExactlyOnce(
`  const legacy = ConfigUpgrade.needsUpgrade(input)
  const strictOptions = { ...decodeOptions, onExcessProperty: "error" } as const
  const info = yield* (
    legacy
      ? decodeOldInfo(input).pipe(
          Effect.map(ConfigUpgrade.migrate),`,
`  const legacy = ConfigUpgrade.needsUpgrade(input)
  const legacyInput = legacy && typeof currentInput === "object" && currentInput !== null && "permissions" in currentInput
    ? Object.fromEntries(Object.entries(currentInput).filter(([key]) => key !== "permissions"))
    : currentInput
  const info = yield* (
    legacy
      ? decodeOldInfo(legacyInput).pipe(
          Effect.flatMap((oldInfo) =>
            decodeOldInfoStrict(legacyInput).pipe(
              Effect.map(() => ConfigUpgrade.migrate(oldInfo)),
              Effect.mapError(() => new InvalidError({
                path: filepath,
                message: \`${"${filepath}"}: unrecognized legacy configuration property; validate against the legacy configuration schema\`,
              })),
            ),
          ),`,
"legacy strict decode",
)

replaceExactlyOnce(
`  ).pipe(Effect.mapError((error) => new InvalidError({ path: filepath, message: \`${"${filepath}"}: ${"${error.message}"}\` })))`,
`  ).pipe(Effect.mapError((error) => error instanceof InvalidError
    ? error
    : new InvalidError({ path: filepath, message: \`${"${filepath}"}: ${"${error.message}"}\` })))`,
"error preservation",
)

writeFileSync(path, source)
