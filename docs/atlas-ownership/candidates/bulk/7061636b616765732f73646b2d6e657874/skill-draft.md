# packages/sdk-next

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Effect-native, in-process Orchestra host for embedded applications. It composes Client, Core and Server and runs Server's assembled HTTP router in memory: no listener, no network I/O, and the same routing, middleware, handlers, codecs and errors as the network client. Provider calls, tools and durable storage can still perform I/O.
  Source: git "packages/sdk-next/README.md" @ 00a9aedf6f858019cf4d5e5a093a9b5685063ff2 L3–3

- Nothing else in the workspace imports it yet; it is the embedding entry point for outside consumers.
  Source: git "packages/sdk-next/README.md" @ 00a9aedf6f858019cf4d5e5a093a9b5685063ff2 L9–9

- The package-local 'test' script maps to 'bun test --timeout 5000'. This is the declared recipe, not a recorded pass.
  Source: git "packages/sdk-next/package.json" @ 7b96125b9aa768181cc99c19028659e6d9e72da3 L11–11

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "packages/sdk-next/package.json" @ 7b96125b9aa768181cc99c19028659e6d9e72da3 L12–12

- This package is the only place that composes Client with Core and Server; Client itself never depends on them.
  Source: git "packages/sdk-next/README.md" @ 00a9aedf6f858019cf4d5e5a093a9b5685063ff2 L5–5

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
