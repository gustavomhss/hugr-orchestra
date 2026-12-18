# tooling/http-recorder

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- In auto mode a truthy CI flag forces replay (empty, false and 0 do not). Outside CI, a missing cassette switches auto mode to recording; do not assume offline replay.
  Source: git "tooling/http-recorder/src/recorder.ts" @ c58afde4633ce7c77939650dce276b8710fe6955 L6–17

  Genesis evidence: [`s1.runtime.http_recorder.l1`](https://github.com/gustavomhss/hugr-orchestra/blob/6ebae221780d84218c9c3490207b31d4d4d9c745/modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/resume-20261128/selected/bodies/s1.runtime.http_recorder.l1.md#L5) (orchestra.s1). Body blob `afb78fd7a79594d4721b86a80397d5e6a7922ab0`; SHA-256 `4857371404625869016238e6ac23fbf7aad5ab0c7538f64df2ebfe91f1935fe7`.

  [Pinned readback](https://github.com/gustavomhss/hugr-orchestra/blob/e88f0512cd19bd44882df2355ab59a3fc4fb0748/docs/atlas-genesis-requalification/automation/releases/50c344e102810fad6abf46a4b67cddba26eadf6d/readback.json) (blob `74166608fc2b2f18658b1062520b55b2f5ceb455`; SHA-256 `64df7b69880fbc5a1cdceadecb52b97da94f1ef6c36ee065f0f81c2d776bd917`); generation `25ec325ab5a265c78c0ad1497f2ae843adb094a21b42103e845533ec43c26192`.

- Record real Effect HTTP and WebSocket traffic once, then replay it from deterministic JSON cassettes.
  Source: git "tooling/http-recorder/README.md" @ 1fe7d52fbc4154b211945f4935809532db9dff88 L3–3

- The package-local 'test' script maps to 'bun test --timeout 30000 --only-failures'. This is the declared recipe, not a recorded pass.
  Source: git "tooling/http-recorder/package.json" @ cbee51daaf63a3bf771afb7e0d3ec23acb24e015 L30–30

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "tooling/http-recorder/package.json" @ cbee51daaf63a3bf771afb7e0d3ec23acb24e015 L31–31

- The repository package manifest currently declares `effect@4.0.0-beta.83` as its peer dependency. The `@beta` install tag is independently published and may refer to a different package revision; this guide does not claim a published beta matches this checkout.
  Source: git "tooling/http-recorder/README.md" @ 1fe7d52fbc4154b211945f4935809532db9dff88 L9–9

- Use it for provider integrations, retries, polling, multi-step flows, and any test where hand-written HTTP mocks hide too much of the real request shape.
  Source: git "tooling/http-recorder/README.md" @ 1fe7d52fbc4154b211945f4935809532db9dff88 L5–5

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
