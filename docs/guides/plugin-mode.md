# Plugin Mode: GLM with ZCode

The Orchestra CLI product includes the `glm` host. It runs GLM through a pinned composition of the standalone ZCode CLI. ZCode owns the native conversation and model requests; Orchestra owns the Session, context, offered tools and their permissions. See the separate [Claude Code guide](claude-mode.md) or [Gemini guide](gemini-plugin-mode.md) for those harnesses.

These instructions target a Linux source installation on the machine running Orchestra's server. They do not assume a published GLM runtime download. Use an Orchestra build containing [the GLM registration](../../apps/cli/src/host.ts).

## 1. Build the supported native runtime

Use Node **24.14.0** and pnpm **10.33.2**. Replace the absolute paths below with your source-checkout locations. Keep the ZCode checkout detached at the supported revision:

```sh
git clone https://github.com/zai-org/ZCode.git /absolute/ZCode
git -C /absolute/ZCode checkout --detach 82a618d43999f50b22115cfba5d602ec2c6b9e8b
cd /absolute/ZCode
pnpm --filter @zcode/cli... install --frozen-lockfile --ignore-scripts
pnpm --filter @zcode/cli... build
node /absolute/orchestra/modules/engine-adapters/glm/native/build.mjs --source /absolute/ZCode
```

The result includes `orchestra-zcode.cjs` beside the stock `zcode.cjs` and provider resources in `apps/zcode-cli/packages/cli/dist`. Retain the complete built checkout, installed dependencies and resources. The wrapper file alone is insufficient. This is an Orchestra composition of official ZCode **0.18.4** source, not a vendor-issued binary. The [native build guide](../../modules/engine-adapters/glm/native/README.md#build-and-package) describes the manifest, notices and complete-runtime packaging.

## 2. Configure the server's environment

Set these values in the environment that starts Orchestra's server, then restart that server:

```sh
export ORCHESTRA_ZCODE_EXECUTABLE=/absolute/ZCode/apps/zcode-cli/packages/cli/dist/orchestra-zcode.cjs
export ORCHESTRA_ZCODE_CLI_EXECUTABLE=/absolute/ZCode/apps/zcode-cli/packages/cli/dist/zcode.cjs
export ORCHESTRA_ZCODE_ACCOUNT_TYPE=zai
chmod +x "$ORCHESTRA_ZCODE_EXECUTABLE" "$ORCHESTRA_ZCODE_CLI_EXECUTABLE"
```

| Setting | Meaning |
| --- | --- |
| `ORCHESTRA_ZCODE_EXECUTABLE` | Absolute wrapper path. Without an override, the server searches its captured absolute PATH directories for `orchestra-zcode`. |
| `ORCHESTRA_ZCODE_CLI_EXECUTABLE` | Absolute stock CLI path for installation checking and Z.AI browser login. The default name is `zcode`. |
| `ORCHESTRA_ZCODE_ACCOUNT_TYPE` | `zai` by default; `bigmodel` selects an existing native BigModel account. Other values remain unavailable. |
| `ZCODE_DATA_BASE_DIR` | Optional absolute native account base. The default is the server user's home directory. Set it to the base containing `.zcode`; native data remains beneath `<base>/.zcode`. Use the same value for terminal login and the server. |

Configure a remote server on its own machine. The browser's environment does not configure that server. The [runtime](../../modules/engine-adapters/glm/src/runtime.ts) captures the environment when its global service starts and leaves credential storage to ZCode.

## 3. Sign in with your native account

For Z.AI, open **Providers → Plugin Mode** and use the sign-in action for the `glm` account. Open the displayed browser link and complete the native authorization. Orchestra checks account status separately after that flow.

The same official login can be started in a terminal using the environment above:

```sh
"$ORCHESTRA_ZCODE_CLI_EXECUTABLE" login zai --no-browser --json
```

BigModel execution uses credentials already available to the native runtime for that account. The current integrated browser action is Z.AI-specific; it is not offered when `ORCHESTRA_ZCODE_ACCOUNT_TYPE=bigmodel`. Authenticate that account through its supported native tooling and keep the same native account base.

**Signed in means the native registry found credentials for the selected account type.** It does not verify a current plan, remaining quota or whether the service will accept a model request. Orchestra does not read, copy or store those credentials. See the [native observation contract](../../modules/engine-adapters/glm/native/README.md#observation-contract).

## 4. Select GLM and an available model

Under **Maestro execution mode**, select the `glm` Plugin Mode entry. Choose a model from the matching Coding Plan provider. The server assesses the exact enabled model and reasoning variant against the current native registry.

To configure the same choice manually, merge these fields into your existing Orchestra JSON/JSONC configuration:

```json
{
  "agents": {
    "maestro": {
      "engine": "glm",
      "model": "zai-coding-plan/glm-5.4"
    }
  }
}
```

For BigModel, use `zhipuai-coding-plan` as the provider prefix. The explicit [catalog/native mappings](../../modules/engine-adapters/glm/src/host.ts) are:

| Orchestra model ID | Native model ID |
| --- | --- |
| `glm-5.4` | `GLM-5.4` |
| `glm-5.3` | `GLM-5.3` |
| `glm-5.3-flash` | `GLM-5.3-Flash` |

A mapping is not an availability promise. The selected native account must currently expose the model with text and tool support, and the reasoning choice must be advertised by that model. Unsupported API generation/provider options and ambiguous native provider selections are refused. Changing `engine` does not sign in or enable a disabled provider/model.

## Status and interrupted work

| What you see | What to check or expect |
| --- | --- |
| No `glm` entry / **Not registered** | The connected server must run a build containing the GLM host. |
| **Not installed** | Check the wrapper's absolute path and complete runtime installation on the server. |
| **Not signed in** | Check the selected account type and native account base, then complete native sign-in. |
| **Status unknown** | The executable override may be invalid, or its report could not be read or did not match the supported revision. Retry after correcting the installation. An installed file with an invalid report remains installed with authentication unknown. |
| Model or options unsupported | Select the matching Coding Plan provider, an enabled native-reported model and an advertised reasoning variant. Remove unsupported custom API options. |
| Protocol or model-request attribution error | Use the exact supported runtime. A completed response requires matching native request facts as well as native command/turn receipts; Orchestra does not turn missing evidence into success. |
| Previous delivery unresolved | An interrupted or ambiguous handoff remains pending, and the Session refuses automatic replay. Preserve that Session as the record of the unresolved turn. Starting a new Session for new work does not settle the old outcome. |

The product uses a separate owned native workspace and a [standalone v3 profile](../../modules/engine-adapters/glm/src/instruction-profile.ts). Changing its account base, Core workspace or executable cannot silently rebind an existing native conversation. Core's offered tools keep their existing permission path.

This integration's development work does not require a user's account or credentials. Actual model turns require each user's supported native installation and account. The development record does not establish an authenticated real-service turn, live entitlement or the provider's internal model implementation.
