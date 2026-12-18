# modules/capability-assets

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Data-only source packages for Orchestra's built-in capabilities. It records, for each capability asset that was adapted from an upstream project (Hermes and OpenClaw, both MIT), where it came from, which native tool names it maps to, and where its adapted content lives. It is not a runtime package: nothing registers tools from it.
  Source: git "modules/capability-assets/README.md" @ c0c1f947e9ced6e7c67e5b113927272e2b2ec849 L3–5

- The package-local 'test' script maps to 'bun test --timeout 30000 --only-failures'. This is the declared recipe, not a recorded pass.
  Source: git "modules/capability-assets/package.json" @ af6ad590fbda4072e1ec499bd763f47773c20321 L13–13

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "modules/capability-assets/package.json" @ af6ad590fbda4072e1ec499bd763f47773c20321 L12–12

- `src/catalog.ts` exports `CapabilityAssetCatalog.all`, the closed list of 32 entries: A01 to A12 skills, A13 to A24 provider packs, A25 to A32 native sources. Each entry has its upstream repository, pinned SHA, source paths, `nativeNames` (the tool IDs it maps to, such as the shared `service_*` tools) and a package-relative `destination`.
  Source: git "modules/capability-assets/README.md" @ c0c1f947e9ced6e7c67e5b113927272e2b2ec849 L9–11

- `src/providers.ts` holds the provider endpoint, transport, auth kind and default tool-exclusion presets for A13 to A24.
  Source: git "modules/capability-assets/README.md" @ c0c1f947e9ced6e7c67e5b113927272e2b2ec849 L12–12

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
