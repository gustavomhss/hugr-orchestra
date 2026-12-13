# Plugin Mode: Gemini with the standalone CLI

The Gemini host uses **Antigravity CLI `agy` 1.5.29** as a standalone terminal harness through ACP. It does not require the Antigravity IDE. The native CLI owns sign-in and model requests; Orchestra owns the Session, project context, offered tools and their execution.

This guide targets the qualified **Linux x64** source/server installation. Use an Orchestra build that includes the Gemini host registration. [The production record](../specs/plugin-mode/production-delivery.md) identifies its release status and exact evidence; [the module README](../../modules/engine-adapters/gemini/README.md) describes the supported native composition.

## Install the supported executable

Use the exact official 1.5.29 archive, not an unverified latest-version installer:

```sh
mkdir -p /absolute/agy-runtime
cd /absolute/agy-runtime
curl --fail --show-error --location --max-redirs 0 --proto '=https' \
  --output cli_linux_x64.tar.gz \
  https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.29-4984632496750592/linux-x64/cli_linux_x64.tar.gz
printf '%s  %s\n' \
  c1a8daa2fba8a7e03d2281c524bf48ff8f76d83d8f91b8dda24d9638b913eed3c98a83bc7b2d3e46ca285ce908bc363ac0d04332a37b53ffa24bab989f892c26 \
  cli_linux_x64.tar.gz | sha512sum --check
tar --extract --gzip --file cli_linux_x64.tar.gz -- antigravity
mv antigravity agy
chmod +x agy
AGY_CLI_DISABLE_AUTO_UPDATE=true ./agy --version
```

The extracted executable's SHA-256 in the qualified Linux artifact is `1cb441ddb6f4dd38e8c3a1e1bf1e11b9509da7a2deac5d1e9bba9de27111a608`. Keep this runtime installation intact. A different platform artifact is not covered by this Linux binary receipt.

Set the server environment:

```sh
export ORCHESTRA_GEMINI_EXECUTABLE=/absolute/agy-runtime/agy
```

Without an explicit path, the server searches its captured absolute PATH directories for `agy`. The product disables native auto-update for its owned invocations and checks the installed executable identity before handoff. If another process replaces it, restart the server with a supported installation; an existing conversation is not silently rebound to a new executable.

## Sign in through the native CLI

Use the same operating-system user and HOME as Orchestra's server. The documented native personal-account flow is:

```sh
AGY_CLI_DISABLE_AUTO_UPDATE=true "$ORCHESTRA_GEMINI_EXECUTABLE" acp --login
```

An interactive `agy` session can also complete native sign-in. ACP reuses those cached native credentials. See Google's [ACP setup guide](https://antigravity.google/docs/cli/acp/) and [authentication guide](https://antigravity.google/docs/install/).

Orchestra does not copy or inspect the native credential files. There is no integrated pasted-code flow or API billing fallback for this host. A development/test account is not required to install the integration; actual service use requires your own supported native account.

## Prepare the native configuration

In `$HOME/.gemini/antigravity-cli/settings.json`, merge:

```json
{
  "toolPermission": "strict"
}
```

Keep `modelProvider` absent or empty for native account routing, and leave `AGY_ADC_AUTH` unset. Do not replace an existing settings file wholesale.

The managed route requires applicable native hooks to be absent or explicitly disabled. It currently refuses installed native plugins, indirect plugin discovery and repository inheritance in its own native workspace. Use the native `/hooks` interface to manage your hook groups when the adapter reports that condition. The adapter reads the documented non-secret configuration immediately before handoff and leaves user files unchanged.

The admission check covers the native global configuration at `$HOME/.gemini/config` as well as the separate owned native runtime workspace and profile directory. Core tools continue operating in the actual canonical project with its existing Orchestra permissions. The host selects its own Session-bound native agent profile and supplies only the current Core MCP endpoint.

## Select the host and an exact model

Choose **Gemini** under Plugin Mode. The picker permits an installed, qualified Gemini host to attempt its actual managed setup while its observed account status is **unknown** or **signed out**. It keeps that label visible; selection does not itself assert authentication. Successful setup or the typed native authentication-required refusal updates the observation.

For a manual Orchestra configuration, merge these fields:

```json
{
  "agents": {
    "maestro": {
      "engine": "gemini",
      "model": "google/gemini-3.8-flash"
    }
  }
}
```

The initial supported selection uses **exact Google model ID/native option equality, without a variant**. `gemini-3.8-flash` was present in both the current canonical catalog and the qualified native executable. That is an identity mapping, not a promise that a particular account can use it. Actual ACP setup must advertise and confirm the exact model before prompting.

Names such as `gemini-3.1-pro-preview` do not map automatically to `gemini-3.1-pro`. Explicit reasoning variants, custom request headers/bodies and generation/provider options without a native translation are refused.

## Status and interrupted work

| Status or refusal | Meaning and next action |
| --- | --- |
| Not installed | Check the server's executable path and native installation. |
| Unsupported native version or changed executable | Use the supported 1.5.29 runtime and restart the server to capture it again. |
| Authentication unknown | No successful managed Session has established the current observation yet, or setup failed without an authoritative sign-in verdict. |
| Authentication required | Complete native sign-in with the same user/HOME, then explicitly try the managed setup again. |
| Strict/account route required | Correct the documented settings and ADC selection; the product will not change them or select an API route. |
| Native hooks/plugins/discovery unavailable | Use a supported native configuration without executable hooks or unsupported plugin discovery. The error does not delete or disable your configuration. |
| Model/options unsupported | Choose an exact native-advertised Google model without unsupported variants or API-specific overrides. |
| Previous delivery unresolved | Preserve that Session's pending record. The host refuses automatic replay; a new Session for new work does not settle the previous outcome. |

Native process, MCP work and owned profile cleanup join before a completed input is retired. Permission events are not tool settlements: Core's actual tool execution owns those records.

The native development proofs use fixed local responses. They establish the observed software/protocol behavior, not paid-tier entitlement, remaining quota, real provider inference or future CLI compatibility.

## Supported input and context

The initial Gemini route accepts text input. Attachments, unresolved media and embedded seat delegation in a user message are refused; use Core's task tool for seat execution. Native reasoning variants and arbitrary API options are not part of this release.

Core supplies the complete current instruction projection through one explicitly selected native rule file. The adapter refuses more than **24,000 UTF-8 bytes** rather than letting the native rule loader truncate instructions. Its conservative reference check also refuses any `@` immediately followed by a non-whitespace character, including email addresses and `@orchestra/package` text. This prevents native include/reference expansion from changing Core's already assembled context, but currently rejects those ordinary literal uses too. The refusal leaves the input pending; it does not silently discard part of the context.

