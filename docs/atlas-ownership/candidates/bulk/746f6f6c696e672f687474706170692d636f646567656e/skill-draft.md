# tooling/httpapi-codegen

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Build-time source generation for domain-oriented Promise and Effect APIs derived directly from `HttpApi` and Effect Schema contracts.
  Source: git "tooling/httpapi-codegen/README.md" @ 4672df986e776957af40a5368352221d99641f3c L3–3

- Reflect one authoritative `HttpApi` into a shared contract with `compile(Api)`.
  Source: git "tooling/httpapi-codegen/README.md" @ 4672df986e776957af40a5368352221d99641f3c L9–9

- The package is private while its API is explored. Its tests are the executable specification for the generator. It must remain independent of Orchestra Core and use synthetic `HttpApi` fixtures.
  Source: git "tooling/httpapi-codegen/README.md" @ 4672df986e776957af40a5368352221d99641f3c L5–5

- The package-local 'test' script maps to 'bun test --timeout 5000 --only-failures'. This is the declared recipe, not a recorded pass.
  Source: git "tooling/httpapi-codegen/package.json" @ df532cc32b5b3f4dd263829de12b90c527423d36 L10–10

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "tooling/httpapi-codegen/package.json" @ df532cc32b5b3f4dd263829de12b90c527423d36 L11–11

- To omit an endpoint, pass its name in compile options instead of editing generated clients. The compiler skips endpoint.name when it is present in omitEndpoints.
  Source: git "tooling/httpapi-codegen/src/index.ts" @ bc1fb010eb8b6856a1dee1720caf3b142395db4f L75–89

  Genesis evidence: [`s1.api.codegen`](https://github.com/gustavomhss/hugr-orchestra/blob/6ebae221780d84218c9c3490207b31d4d4d9c745/modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/resume-20261128/selected/bodies/s1.api.codegen.md#L11) (orchestra.s1). Body blob `b88989e670070ff151107ed9b9b3bf9d8e739240`; SHA-256 `2ec55afad54a871de673a252b6b7c604a8ecdb648cc1df9c80128d83a3f8e270`.

  [Pinned readback](https://github.com/gustavomhss/hugr-orchestra/blob/e88f0512cd19bd44882df2355ab59a3fc4fb0748/docs/atlas-genesis-requalification/automation/releases/50c344e102810fad6abf46a4b67cddba26eadf6d/readback.json) (blob `74166608fc2b2f18658b1062520b55b2f5ceb455`; SHA-256 `64df7b69880fbc5a1cdceadecb52b97da94f1ef6c36ee065f0f81c2d776bd917`); generation `25ec325ab5a265c78c0ad1497f2ae843adb094a21b42103e845533ec43c26192`.

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
