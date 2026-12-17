# Moving from hugr-omni to HuGR - Fabric

The original `hugr-omni@0.1.0` was published on npm on 2026-12-04. HuGR - Fabric remains unpublished.
The Fabric source candidate has its own distribution identity. The existing Omni packages, releases, tags and
recorded qualification runs retain their original names. A GitHub repository redirect does not upgrade a package,
move user state or qualify a new release. Use matching Fabric source or separately qualified candidate artifacts
until the new packages are published.

## What to change

| Consumer | Previous | Fabric |
| --- | --- | --- |
| npm, Bun or Deno | `hugr-omni` | `hugr-fabric` |
| Standalone command | `omni` | `hugr-fabric` |
| JavaScript exception class and name | `OmniError` | `FabricError` |
| Rust package and import | `hugr-omni`, `hugr_omni` | `hugr-fabric`, `hugr_fabric` |
| Installed addon | `hugr-omni.node` | `hugr-fabric.node` |
| Supervisor and observer | `hugr-omni-supervisor`, `hugr-omni-service` | `hugr-fabric-supervisor`, `hugr-fabric-service` |
| Explicit overrides | `HUGR_OMNI_*` | `HUGR_FABRIC_*` |
| GitHub | `gustavomhss/hugr-omni` | `gustavomhss/hugr-fabric` |

Update imports, exception checks, package locks and any executable overrides together. Keep the addon, supervisor
and service from the same build. The [API contract](api-contract.md) retains the same operations and error codes.
The eight native packages follow the main package version. Windows x64 retains the scoped prefix
`@gmhs/hugr-fabric-win32-x64-msvc`. Python distribution remains future work.

## Existing installations

The two SDKs can be installed independently. Fabric uses separate user state under `hugr-fabric`, separate
service units (`hugr-fabric.service` or `io.hugr.fabric`) and a separate Linux session prefix. Keep any explicit
`--state-dir` or `HUGR_FABRIC_STATE_DIR` separate from the old installation. Do not copy ownership receipts,
socket files or session IDs between installations.

1. If automatic Bash integration is enabled, use the old CLI to run `omni sessions disable` with its original
   state directory. Keep the old installation available to manage existing sessions. Disabling startup integration
   preserves those sessions.
2. If retiring the old observer, use its own `omni uninstall` command. Fabric does not remove the old service,
   hooks or state. Enabling Fabric refuses an existing Omni block in the selected Bash startup files.
3. Follow the [service guide](guide/service.md) with the new package. Check `hugr-fabric doctor` and open a new
   terminal to start a Fabric session. To roll back, first disable the Fabric Bash integration and use the old
   package to restore its own integration.

## Maintainer boundaries

Orchestra keeps its internal `native/omni` path, mirror replay history, workflow names, campaign identifiers
and `dist/omni` staging directory. The staged addon is `hugr_fabric.node`. The fixture stays `omni-fixture`
because the frozen conformance scenarios assert its process name. Historical documents, the original license
attribution and the contents of `docs/evidence` refer to the artifacts they originally described.

The [release procedure](../RELEASING.md) requires new proofs for Fabric. Neither an Omni lock nor an Omni
publisher binding authorizes Fabric staging. No publication or migration of installed systems accompanies this change.
