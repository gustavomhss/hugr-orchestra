# Fabric local link qualification

This workspace exercises the candidate provider independently of the managed
runtime. It has no release target. The default runtime and its consumers have
no dependency on this workspace.

## Inventory

The pinned [Cargo.lock](Cargo.lock) contains 125 packages including this
harness, 119 registry packages with checksums and five packages from Beto
Core at commit `479289ef072b0880c0347d36937265e44f00f4ee`. Those five are
`ukey2_connections`, `ukey2_rs`, `ukey2_proto`, `crypto_provider` and
`crypto_provider_rustcrypto`. The [manifest](Cargo.toml) specifies the two
direct dependencies and RustCrypto features. These counts describe lockfile
resolution across targets. The linked artifact requires its own inventory.

The build uses Rust 1.98 and the upstream protobuf generation step requires
`protoc`. The isolated CI job must use the pinned dependency resolution.

## Coverage and limits

The candidate uses one suite, UKEY2 with D2D v1 and AES-256-GCM-SIV. Tests
compare the full verification value through a trusted context, exercise
bilateral confirmation, check expiry and withdrawn grants, and replace a
data channel while retaining the same control connection. The caller owns
the authorization decision, current scope and revocation policy.

A separate review and platform qualification are required before enabling
this provider in the runtime. The standalone human verification flow, short
digits and OS trust bootstrap remain unqualified. Never log or persist the
verification value. No channel state survives disconnection.
