# packages/client

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- After changing the public HttpApi contract, regenerate both client outputs and check their diffs rather than hand-editing generated clients.
  Source: git "packages/client/package.json" @ 4cd0244e98ff18b5e65d3c2808196705095b6691 L13–14

  Genesis evidence: [`s1.api.codegen`](https://github.com/gustavomhss/hugr-orchestra/blob/6ebae221780d84218c9c3490207b31d4d4d9c745/modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/resume-20261128/selected/bodies/s1.api.codegen.md#L7) (orchestra.s1). Body blob `b88989e670070ff151107ed9b9b3bf9d8e739240`; SHA-256 `2ec55afad54a871de673a252b6b7c604a8ecdb648cc1df9c80128d83a3f8e270`.

  [Pinned readback](https://github.com/gustavomhss/hugr-orchestra/blob/e88f0512cd19bd44882df2355ab59a3fc4fb0748/docs/atlas-genesis-requalification/automation/releases/50c344e102810fad6abf46a4b67cddba26eadf6d/readback.json) (blob `74166608fc2b2f18658b1062520b55b2f5ceb455`; SHA-256 `64df7b69880fbc5a1cdceadecb52b97da94f1ef6c36ee065f0f81c2d776bd917`); generation `25ec325ab5a265c78c0ad1497f2ae843adb094a21b42103e845533ec43c26192`.

- Client may depend on Schema and Protocol, never on Core or Server. `sdk-next` composes Client with Core and Server for in-process use.
  Source: git "packages/client/README.md" @ fb3e4ba5c2ee79adb82a9fd088f80b5e769f1db7 L5–5

- Keep redirect handling manual for hand-written transfer requests; do not automatically forward caller credentials to a provider redirect target.
  Source: git "packages/client/src/actions-transfer.ts" @ 0d8607699a560ae9fb671f8bc37bc9d1b473424e L173–173

  Genesis evidence: [`s1.api.client-projection`](https://github.com/gustavomhss/hugr-orchestra/blob/6ebae221780d84218c9c3490207b31d4d4d9c745/modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/resume-20261128/selected/bodies/s1.api.client-projection.md#L25) (orchestra.s1). Body blob `07576b1077c203d689684ad0e5b9927204b1e623`; SHA-256 `089304921b004984de3b15b75af18fea3c7ebf15191f3874e9f668066569d478`.

  [Pinned readback](https://github.com/gustavomhss/hugr-orchestra/blob/e88f0512cd19bd44882df2355ab59a3fc4fb0748/docs/atlas-genesis-requalification/automation/releases/50c344e102810fad6abf46a4b67cddba26eadf6d/readback.json) (blob `74166608fc2b2f18658b1062520b55b2f5ceb455`; SHA-256 `64df7b69880fbc5a1cdceadecb52b97da94f1ef6c36ee065f0f81c2d776bd917`); generation `25ec325ab5a265c78c0ad1497f2ae843adb094a21b42103e845533ec43c26192`.

- Network client for the Orchestra HTTP API, generated from the Effect `HttpApi` contract in Protocol. It owns the generated transport code and a small client-local projection of the API; Server owns the handlers and Core owns execution.
  Source: git "packages/client/README.md" @ fb3e4ba5c2ee79adb82a9fd088f80b5e769f1db7 L3–3

- The package-local 'check:generated' script maps to 'bun run generate && git diff --exit-code -- src/generated src/generated-effect'. This is the declared recipe, not a recorded pass.
  Source: git "packages/client/package.json" @ 4cd0244e98ff18b5e65d3c2808196705095b6691 L14–14

- The package-local 'test' script maps to 'bun test --timeout 5000'. This is the declared recipe, not a recorded pass.
  Source: git "packages/client/package.json" @ 4cd0244e98ff18b5e65d3c2808196705095b6691 L15–15

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "packages/client/package.json" @ 4cd0244e98ff18b5e65d3c2808196705095b6691 L16–16

- `@orchestra/client`: Promise client over `fetch`, with no Effect runtime dependency.
  Source: git "packages/client/README.md" @ fb3e4ba5c2ee79adb82a9fd088f80b5e769f1db7 L13–13

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
