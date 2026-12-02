# Existing-ID credential rehydration r11 — source revision r12

This package adapts the qualified v10 owner/remote gate to the new r11 transport.
The original native TypeScript and its runtime source proofs are byte identical.
Preparing this package does not inspect credentials, read owner authentication,
start SSH, invoke native services, run tests or create a successful receipt.
Root is the sole operator of the actual new host. The existing authorization for
continuation covers the existing owner credential flow; no new auth flow is added.

## Source revision r12: scoped filesystem readback

This isolated package supersedes only the r11 credential source's filesystem
readback call. It preserves the r11 transport, host/receipt schemas, owner CLI and
private native namespace. The prior r11 package remains unchanged. Its manifest
and remote source are retained under `qualified-source/`, and
`source-adaptation-r11.json` remains the historical r11 construction proof.
`source-adaptation-r12.json` describes the current narrow source delta.

The original restore helper's full `git diff HEAD --` can refresh the captured
raw index. Root's private-copy Actions probe observed that disabling Git's
`diff.autoRefreshIndex` for that full-patch read preserves the raw index and the
same empty full patch. That observation does not change the separate name-only
H2 result, the native runtime, H3 or any qualification predicate.

`filesystem_readback(module, binding)` appends exactly
`diff.autoRefreshIndex=false` to the inherited process-level
`GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_n`/`GIT_CONFIG_VALUE_n` settings, only while
calling `module.state(binding, False)` and `module.verify_cohort_files(binding)`.
It restores the previous presence and exact value of all three touched variables
in `finally`, including any dormant slot. Existing earlier slots are untouched.
An invalid inherited count refuses before any helper call. No repository or
global Git configuration is written, and no helper predicate is replaced.

The scope ends before `process_boundary`, idle/database reads, provider probing,
native environment construction, Bun or `Credential.Service.update`. The native
TypeScript remains byte exact. All native storage, startup sealing, same-ID,
event prefix, custody freshness and uncertainty guards remain in force.

The source contains 25 pure tests for Linux Actions: the original 18 guards plus
7 scope/provenance guards. New tests use synthetic helpers and environment maps;
they verify exact restoration on success and both helper failures, append order,
dormant slots, malformed counts, the complete remote AST delta and the real
preflight's environment boundary before a mocked native subprocess. Preparing
this package does not run those tests. A successful Actions source guard remains
required before root uses this source for inspect or apply.

## Exact source and identity

The v10 qualified package manifest is
`be6845ee3a8cdc7555330ceb31646c82f10b9e92d1b517ed8ba66174e9db7b75`.
The native program remains `credential-native-v10.ts`, 6,295 bytes, SHA256
`2076457e7f6b2db73e98c93db32116777a5204d70ef3accd3447f773579390ad`.
`source-adaptation-r11.json` records the source-only adaptation and AST hashes of
the unchanged database, runtime environment, startup sealing and same-ID guards.
It is a construction proof, not an execution or native qualification receipt.

Runtime remains `541ca9da4779a96a11eb6e0df36ec3c9aaf14127`, tree
`5151455c82e888bcfdfd019fb46870326bf9de59`. The existing credential is
`cred_2342217a90011cSCOUs58E33uJ`; its historical label stays
`sol-native-tutubom-46773168140`. Provider/model remain xai / grok-4.7.
The exact historical nonsecret metadata is `{"type":"key"}`, SHA256
`dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1`.
Its receipt provenance remains
`1b560a1e4c73da9edb8885e8a5158e68aaf211fd1e75762a5701693f5c049e95`.

## New transport and clean case

Every invocation requires the actual positive run, job and attempt, exact
40-hex workflow source and branch `sol-v10-transport`. There are no future IDs,
defaults or predicted successful receipts. Runs 46773168140 and 46811122274 are
explicitly refused. The current session roster is exactly:

| Session | Required head |
| --- | ---: |
| `ses_ddcdd167effe1eV28PIu3oGtEJ` | 7447 |
| `ses_maestro_dispatch_f66b49765674129ba3f2e23d368b3a0b6717c9b735f11ef6d95972420d465a5f` | 38 |
| `ses_maestro_dispatch_ea8350e12bc52d92e82e1292aedc3efb308571a7a00189059c321149e5046744` | 125 |

The remote imports the actual hash-pinned helper at
`/home/runner/work/_temp/sol-native-recovery/operator/sol-native-transport-recovery-r11.py`.
It verifies the exact host binding bytes at
`/home/runner/work/_temp/sol-native-recovery/operator/rehost-binding-r11.json`.
The map, binding and restoration schemas are `sol-transport-recovery-map-r11`,
`sol-transport-recovery-binding-r11` and `sol-current-state-restoration-r11`.

The local final restoration receipt must include `transportMapSHA256` for the
actual map. The raw helper stdout precedes construction of that map and does not
carry this field. Root creates the final receipt with the raw bootstrap proof's
descriptor/hash and actual map link. This package refuses an unlinked raw receipt.

The helper's `validate_binding(binding)`, `state(binding, False)` and
`verify_cohort_files(binding)` enforce the exact case, index, refs, arm ledgers,
configuration, historical/supplementary files and runtime snapshot objects.
The case stays detached at `3c199f8ba92a808da542b387ef869dacf73cf9a2` with its
restored clean index. `state(..., False)` does not require the restored DB's raw
hash after legitimate runtime initialization; the credential gate independently
compares all native tables, sessions and credential rows. No case cleanup, reset,
new native input or arm may occur between the restoration and these phases.

## Private native namespace remains v10 deliberately

The unchanged native program writes its exclusive update marker beneath
`/home/runner/work/_temp/sol-native-recovery/operator/credential-rehydration-v10`.
The remote r11 gate uses that same private directory so the original native
program, API schema and tagged output remain byte exact. The new host must not
already have this directory. `inspect` creates it with `mkdir` without `exist_ok`;
any existing entry refuses the operation. Nothing deletes or reuses it. The
explicit new-host tuple, r11 map/binding and fresh root distinguish this operation
from all previous hosts. Outer source filenames and receipts use r11.

## Required operational order

1. Root completes the actual new-host restore, exact map, final restoration
   receipt and accepted baseline. Custody starts before native input, and at least
   one real durable ACK exists. Runtime starts normally in its isolated source,
   database and cipher environment. The custody freshness limit stays 900 seconds.
2. Root invokes `inspect` with the actual tuple and hashes. The runtime must be
   idle, with zero pending input, enabled schedules or running scheduled tasks.
   Its normal startup must already have sealed all nine restored `{}` placeholders.
3. Inspection compares the real paired checkpoint with the post-start database.
   The nine startup value/time_updated changes and the normal WAL transition are
   recorded separately. All other tables, metadata, IDs, event prefixes and seals
   must match. Private native `CredentialCipher.open` checks all nine plaintexts
   are exactly `{}`. The target native API get is expected to be undefined here.
4. Root invokes `apply` only with the actual completed inspection receipt and its
   hash, in a second new local output directory. All host, process, source,
   filesystem, custody and DB boundaries are checked again immediately before
   the single supported same-ID update.

Only future `apply` reads the existing owner file
`/Users/gustavoschneiter/.grok/auth.json`. The unchanged owner reader requires the
single previously reviewed xAI namespace and at least 3,600 seconds of remaining
validity. The key travels only through anonymous stdin pipes. A direct bounded
`https://api.x.ai/v1/models` probe must find grok-4.7 with no redirect. The sole
credential write is exported `Credential.Service.update` on the existing ID.

The other eight credential rows and all noncredential tables remain unchanged
after inspection. Only the target value and native time_updated may change.
Native history, runtime/configuration/cipher files and the clean case remain
unchanged. A fresh native process privately verifies the resulting value and
exact metadata. Receipts keep the nine-row startup effect separate from the
later one-row update. No raw key, provider body, native stdout/stderr or exception
is returned. No credential creation/removal, prompt, verdict, provider turn,
runtime restart or config reload occurs.

The existing `sol-ratified-ssh` stays unchanged. The operation has a bounded
480-second transport timeout and exclusive local/remote attempt markers. A failed
or uncertain response requires reconciliation. There is no automatic retry,
directory deletion, fallback host, fake ACK or widening of custody freshness.

## Pure source validation, on Linux Actions only

Use the actual package manifest hash on an actual Linux Actions job:

```sh
python3 /ACTUAL/SOURCE/validate-rehydration-source-on-actions-r11.py \
  --manifest-sha256 ACTUAL_PACKAGE_MANIFEST_SHA256 \
  --output-directory /ACTUAL/NEW/VALIDATION/DIRECTORY
```

The validator runs synthetic startup/same-ID/tuple/schema/head guards, checks
protected source AST equivalence and verifies the native TS's qualified bytes.
It does not compile or execute the unchanged native program, open native DB or
cipher files, read owner authentication, contact a provider or perform SSH.
No tests run on the Mac. A passing source validation is not native C7 acceptance.

## Owner CLI

```sh
python3 rehydrate-credential-r11.py inspect \
  --run ACTUAL_RUN --job ACTUAL_JOB --attempt ACTUAL_ATTEMPT \
  --workflow-source ACTUAL_WORKFLOW_COMMIT --branch sol-v10-transport \
  --package-manifest-sha256 ACTUAL_PACKAGE_MANIFEST_SHA256 \
  --transport-map /ACTUAL/transport-map-r11.json \
  --transport-map-sha256 ACTUAL_MAP_SHA256 \
  --restoration-readback /ACTUAL/current-state-restoration-readback-r11.json \
  --restoration-readback-sha256 ACTUAL_RESTORATION_SHA256 \
  --binding /ACTUAL/rehost-binding-r11.json --binding-sha256 ACTUAL_BINDING_SHA256 \
  --output-directory /ACTUAL/NEW/INSPECTION/DIRECTORY
```

For `apply`, keep all actual bindings, choose a second exclusive local directory,
change the phase, and add `--inspection-readback` and `--inspection-sha256` for the
actual inspection output. No fake values or prefilled future host receipts are
included in this package.
