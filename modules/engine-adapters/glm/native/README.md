# Pinned ZCode native host

This is Orchestra's composition of unchanged ZCode source at
`82a618d43999f50b22115cfba5d602ec2c6b9e8b` (native CLI `0.18.4`). It uses the original
`ZCodeProtocolAgentServer`, `ZCodeProtocolNdjsonConnection`, `createZCodeApp`,
standalone provider registry, session storage and cleanup. ZCode continues to own
its inference and native conversation loop. Orchestra continues to own Core
Session admission, context, tools and durable delivery retirement.

The server and transport are exported by their original source modules, but are
**not** public `@zcode/bootstrap` package subpaths. This integration is explicitly
bound to the source revision. `build.mjs` checks the detached source identity,
lockfile and imported entry-module blobs; packaging CI additionally checks that
all tracked vendor source remains unchanged. There is no compatibility claim for
another ZCode version.

## Commands and environment

The packaged executable is `orchestra-zcode.cjs`, installed beside the complete
stock `zcode.cjs` runtime and its `provider/zcode-builtin.json` resources. It accepts
exactly one argument:

- `app-server`: the original native V4 protocol over stdin/stdout.
- `observe`: one JSON observation line followed by native cleanup and process exit.

The host sets `ORCHESTRA_ZCODE_EXECUTABLE` to this wrapper and
`ORCHESTRA_ZCODE_CLI_EXECUTABLE` to the stock CLI for official doctor/browser-login
operations. Both processes receive the same persistent absolute
`ZCODE_DATA_BASE_DIR`. Native credentials stay under that native data root; the
wrapper never serializes credentials, account identities or runtime headers.
The official default data base is the user's home directory, with data beneath
`<base>/.zcode`. The host captures that base before replacing `HOME` for a turn.

The host provides an absolute scoped `HOME`, runtime config, native storage and
session DB, an owned `ZCODE_PERSONAL_PROVIDER_CONFIG_FILE`, and an empty native
working directory. Native `prepareCliProviderRuntimeEnv` resolves the packaged
builtin baseline beside the wrapper's real executable path, independently of
scoped `HOME`, and owns its native active-cache paths. Explicit builtin/personal
file overrides retain their native meaning; the anonymous CI case uses the
packaged baseline with an empty personal file and no remote-refresh setting.

The app factory receives the original dispatcher's explicit tool allowlist and
Core MCP configuration. Only the current `mcp__orchestra__<name>` format is
accepted; `[]` stays explicit for a terminal-only session. It applies native
`workspaceHookTrustEnabled:false` and
the native managed-deny policy after the dispatcher options, independently of
the empty native workspace. The native registry is exposed through a read-only
subset containing only `zhipu-account` / `individual-coding-plan` providers from
the actual registry. Model creation still uses native selection validation and
the native runtime-headers port. No API-provider fallback, header proxy or
fabricated account overlay is present.

## Observation contract

`observe` returns:

```json
{
  "schema": 1,
  "source": "82a618d43999f50b22115cfba5d602ec2c6b9e8b",
  "cliVersion": "0.18.4",
  "runtimeProtocol": { "name": "ZCode Protocol", "version": 1 },
  "accountBasis": "native-credential-presence",
  "accounts": [
    {
      "providerId": "account:zai-individual-coding-plan",
      "access": { "type": "zhipu-account", "mode": "individual-coding-plan", "accountType": "zai" },
      "authenticated": false,
      "models": []
    }
  ]
}
```

The example shows one entry; the actual list comes from the native builtin
configuration. `accountType` is `zai` or `bigmodel`. `authenticated` copies the
standalone account overlay's credential-presence fact. It is **not** a live plan,
quota, provider-response or model-behavior verdict. Native initialization errors
fail the operation instead of being converted to an unauthenticated observation.

Each model comes from the current native eligible registry and contains
`modelId`, `reasoning.values`, optional `reasoning.defaultLevel`, `contextWindow`,
`supportsText`, `supportsToolCall`, and optional `maxOutputTokens`. The reasoning
default follows the native catalog's last-value rule. No disabled reason,
effective account identity or provider URL is invented. No configured default
selection is emitted. The host chooses and validates an exact observed selection.

## Build and package

Run builds in CI or the approved packaging environment, with the pinned Node
`24.14.0` and pnpm `10.33.2`. The source checkout must be detached at the commit
above. Reuse the existing official filtered build:

```sh
pnpm --filter @zcode/cli... install --frozen-lockfile --ignore-scripts
pnpm --filter @zcode/cli... build
node /absolute/orchestra/modules/engine-adapters/glm/native/build.mjs --source /absolute/ZCode
```

The final command creates the wrapper, `orchestra-zcode.json` (source/module and
wrapper hash manifest), `ZCODE-LICENSE.txt` and `ORCHESTRA-ZCODE-NOTICE.txt` beside
the official source build's `zcode.cjs`. It reuses the upstream esbuild aliases,
external-dependency list and Zod identity validation. The script bundles and
copies artifacts; it does not start a model/account flow or install dependencies.

For distribution, first use ZCode's official `pnpm build:zcode` packaging route
with the publisher's actual download base URL. Extract that complete runtime to
a staging directory, then run this build with `--output <staging>/zcode/agent`.
Retain the original runtime's dependency tree, platform assets, stock CLI,
provider resources and `THIRD-PARTY-NOTICES.md`. Recreate the archive and its
checksums after adding the wrapper; do not reuse the original archive checksum.
Installing or copying only the wrapper JavaScript file is insufficient. The
result is an Orchestra-packaged build of official source, not a vendor-issued
Linux binary. Apache attribution is in `NOTICE`; the builder copies the original
complete license into the runtime.

## Finite validation

```sh
bun run test:ci engine-glm test/native-policy.test.mjs --os linux
```

The native launcher case is retained in the [immutable CI snapshot](https://github.com/gustavomhss/hugr-orchestra/blob/04b3be63605653d7fd68c36989e32bf07616d6c9/modules/engine-adapters/glm/test/native-launcher.ci.test.ts),
with its [successful Linux receipt](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49043295403/job/150854555437).
That snapshot-only case is not part of routine package discovery. It reuses the
completed native source-build setup and its integrity pins. It builds
this composition, observes the real empty native account, and performs only
`runtime/capabilities`, a deferred no-tools session creation and a V4 initial
snapshot, followed by EOF and joined cleanup. It supplies no model input, model
response fixture, account credential or invented entitlement. The previous
instruction A/B/cancellation evidence remains separate and is not repeated here.
Source-built readiness and live authenticated execution are distinct evidence.
