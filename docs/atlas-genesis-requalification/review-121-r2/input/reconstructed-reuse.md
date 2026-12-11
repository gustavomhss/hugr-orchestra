# S1-121-R2 — complete reconstructed prior public content

These are newly reconstructed literal evidence inputs for new reviewer identities. No prior semantic votes or prior reviewer memory are transferred. The original S1-121 packet remains unchanged. All 207 records are present in their original order; each exact evidence payload matches its recorded SHA-256 and byte length. Markdown fence separators are transport, not evidence bytes.

## REUSE-118-B-01

{
  "id": "REUSE-118-B-01",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "AGENTS.md",
    "git_blob_sha": "643ec9f8f960895b2e3294f7f2cc25db6f8488e4",
    "sha256": "f87f3c732f8aafec8d02501a5f11f050c07d33d350890fb12f69d8b288b830f9",
    "byte_length": 16583,
    "local_source_path": "_inputs/review118-current/AGENTS.md"
  },
  "byte_start": 0,
  "byte_end_exclusive": 405,
  "byte_length": 405,
  "sha256": "d106c475e9cb2805443695dc5d251d955b070bbdc991d59c29477328a71d5fc2",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:314"
}

````
- After changing the public Protocol or Server `HttpApi`, run `bun run generate` from `packages/client`. Do not edit `src/generated` or `src/generated-effect` directly.
- Keep runtime dependencies directed from Schema to Core and Protocol, then from Core and Protocol to Server. Client runtime code may depend on Schema and Protocol but never Core or Server; `sdk-next` composes Client, Core, and Server.
````

## REUSE-118-B-02

{
  "id": "REUSE-118-B-02",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/package.json",
    "git_blob_sha": "4cd0244e98ff18b5e65d3c2808196705095b6691",
    "sha256": "ef573a29ebca082018b27e72dcaf96771daa9286d5ce8537b56d4f12126ab881",
    "byte_length": 1006,
    "local_source_path": "_inputs/review118-current/packages/client/package.json"
  },
  "byte_start": 270,
  "byte_end_exclusive": 1004,
  "byte_length": 734,
  "sha256": "222ce5fd1e8a0a963ff18f63b22bafa189925bbfc9db6331a92b41748dd9d142",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:327"
}

````
  "scripts": {
    "generate": "bun run script/build.ts",
    "check:generated": "bun run generate && git diff --exit-code -- src/generated src/generated-effect",
    "test": "bun test --timeout 5000",
    "typecheck": "tsgo --noEmit"
  },
  "dependencies": {
    "@orchestra/schema": "workspace:*",
    "@orchestra/protocol": "workspace:*"
  },
  "peerDependencies": {
    "effect": "4.0.0-beta.83"
  },
  "peerDependenciesMeta": {
    "effect": {
      "optional": true
    }
  },
  "devDependencies": {
    "@effect/platform-node": "catalog:",
    "@orchestra/httpapi-codegen": "workspace:*",
    "@tsconfig/bun": "catalog:",
    "@types/bun": "catalog:",
    "@typescript/native-preview": "catalog:",
    "effect": "catalog:"
  }
````

## REUSE-118-B-03

{
  "id": "REUSE-118-B-03",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/package.json",
    "git_blob_sha": "3cc21997dfb0b33d011af7c7da765363ccd2bd44",
    "sha256": "d90987e0a8bb7c3c4f25edbaf9aee05f1d115cd2bdb0d70851d4432095886d81",
    "byte_length": 3951,
    "local_source_path": "_inputs/review118-current/packages/protocol/package.json"
  },
  "byte_start": 3724,
  "byte_end_exclusive": 3951,
  "byte_length": 227,
  "sha256": "1b49bb22aed87c1ade885231561c835a897d44424e981871a1bcba9d7a90be96",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:364"
}

````
  "dependencies": {
    "@orchestra/schema": "workspace:*",
    "effect": "catalog:"
  },
  "devDependencies": {
    "@tsconfig/bun": "catalog:",
    "@types/bun": "catalog:",
    "@typescript/native-preview": "catalog:"
  }
}
````

## REUSE-118-B-04

{
  "id": "REUSE-118-B-04",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/package.json",
    "git_blob_sha": "d33f9ca6cebf6ebc635cdbcd1995f55c02fba73d",
    "sha256": "08ec98cc44da4c884d4a20a806dcc4b396fec6e97f1fd28c37557fc4b2af8c80",
    "byte_length": 6860,
    "local_source_path": "_inputs/review118-current/packages/schema/package.json"
  },
  "byte_start": 6673,
  "byte_end_exclusive": 6860,
  "byte_length": 187,
  "sha256": "822dc63c1eb61dff54025f54551b71d6106fda74c6313976d1a321928d710fc5",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:385"
}

````
  "dependencies": {
    "effect": "catalog:"
  },
  "devDependencies": {
    "@tsconfig/bun": "catalog:",
    "@types/bun": "catalog:",
    "@typescript/native-preview": "catalog:"
  }
}
````

## REUSE-118-B-05

{
  "id": "REUSE-118-B-05",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/package.json",
    "git_blob_sha": "24d03614559dd2592d2aeca8f948df3becd38410",
    "sha256": "d53ee1e4d2fd49d83e6d24a7810b58db8573426d5d3a8bc954c09fc149d79495",
    "byte_length": 2550,
    "local_source_path": "_inputs/review118-current/packages/server/package.json"
  },
  "byte_start": 1882,
  "byte_end_exclusive": 2550,
  "byte_length": 668,
  "sha256": "7bc385433198fa05104631473801d7676762e8d57e564f5abc430f767d5cf996",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:405"
}

````
  "dependencies": {
    "@orchestra/core": "workspace:*",
    "@orchestra/llm": "workspace:*",
    "@orchestra/protocol": "workspace:*",
    "@orchestra/rag-studio": "workspace:*",
    "@orchestra/relay": "workspace:*",
    "@orchestra/schema": "workspace:*",
    "drizzle-orm": "catalog:",
    "effect": "catalog:"
  },
  "devDependencies": {
    "@effect/platform-node": "catalog:",
    "@orchestra/client": "workspace:*",
    "@orchestra/httpapi-codegen": "workspace:*",
    "@orchestra/plugin": "workspace:*",
    "@orchestra/script": "workspace:*",
    "@tsconfig/bun": "catalog:",
    "@types/bun": "catalog:",
    "@typescript/native-preview": "catalog:"
  }
}
````

## REUSE-118-B-06

{
  "id": "REUSE-118-B-06",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/sdk-next/package.json",
    "git_blob_sha": "7b96125b9aa768181cc99c19028659e6d9e72da3",
    "sha256": "abcd041f5e0e271cde8f11debbd7bbe214a627474423e0c65fe2d3bce5196931",
    "byte_length": 677,
    "local_source_path": "_inputs/review118-current/packages/sdk-next/package.json"
  },
  "byte_start": 290,
  "byte_end_exclusive": 677,
  "byte_length": 387,
  "sha256": "bd9c50a73f559afa1877797cbd75093310369882fa4a8304206f8f44985b6a5d",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:437"
}

````
  "dependencies": {
    "@orchestra/client": "workspace:*",
    "@orchestra/core": "workspace:*",
    "@orchestra/protocol": "workspace:*",
    "@orchestra/schema": "workspace:*",
    "@orchestra/server": "workspace:*",
    "effect": "catalog:"
  },
  "devDependencies": {
    "@tsconfig/bun": "catalog:",
    "@types/bun": "catalog:",
    "@typescript/native-preview": "catalog:"
  }
}
````

## REUSE-118-B-07

{
  "id": "REUSE-118-B-07",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/package.json",
    "git_blob_sha": "df532cc32b5b3f4dd263829de12b90c527423d36",
    "sha256": "10393b16720f339f8cebd5fc3667945605563dd9614cb892b587c1cfdb5fe199",
    "byte_length": 545,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/package.json"
  },
  "byte_start": 293,
  "byte_end_exclusive": 545,
  "byte_length": 252,
  "sha256": "950e37bd87c872156bddd676d86b245efea93af3d34c82fd86da6ee5e6978ce5",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:462"
}

````
  "dependencies": {
    "effect": "catalog:",
    "prettier": "3.6.2"
  },
  "devDependencies": {
    "@orchestra/schema": "workspace:*",
    "@tsconfig/bun": "catalog:",
    "@types/bun": "catalog:",
    "@typescript/native-preview": "catalog:"
  }
}
````

## REUSE-118-B-08

{
  "id": "REUSE-118-B-08",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/core/src/host.ts",
    "git_blob_sha": "a0fc5bc9a36e50315b0ddddf4de3566555711250",
    "sha256": "9c20433f123ac8ea41773434faaceaecfe87787143689f6862ef28e05a87cb0f",
    "byte_length": 3802,
    "local_source_path": "_inputs/review118-current/packages/core/src/host.ts"
  },
  "byte_start": 1866,
  "byte_end_exclusive": 3679,
  "byte_length": 1813,
  "sha256": "2f3076690d5fe051d51b7c4d6834434369c1c32e7e9f32ffa0ea9fea03fb2a89",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:484"
}

````
// One coordinator per process: these stay owned by the composition root.
const reserved = [SessionExecution.node, SessionV2.node, LocationServiceMap.node, ScheduledTask.node, ScheduledTask.daemonNode]

/** Flatten contributions in order; synchronous because it only validates data. */
export function merge(contributions: ReadonlyArray<Contribution>) {
  const duplicate = repeated(contributions.map((item) => item.id))
  if (duplicate) throw new Error(`Host contribution id is not unique: ${duplicate}`)
  const replacements = contributions.flatMap((item) => item.replacements ?? [])
  const nodes = contributions.flatMap((item) => item.nodes ?? [])
  const locationNodes = contributions.flatMap((item) => item.locationNodes ?? [])
  const claimed = [...replacements.map(([source]) => source), ...nodes].find((node) => reserved.some((owned) => owned.name === node.name))
  if (claimed) throw new Error(`Host contribution may not own ${claimed.name}`)
  const node = repeated(nodes.map((item) => item.name))
  if (node) throw new Error(`Host contribution node is not unique: ${node}`)
  // A contributed Location node may not shadow a built-in one either; changing a built-in is a replacement.
  const builtIn = new Set(locationServices.dependencies.map((item) => item.name))
  const location = repeated(locationNodes.map((item) => item.name)) ?? locationNodes.find((item) => builtIn.has(item.name))?.name
  if (location) throw new Error(`Host contribution Location node is not unique: ${location}`)
  const [first, ...rest] = contributions.flatMap((item) => (item.references ? [item.references] : []))
  const references: Layer.Layer<never, never, ReferenceServices> = !first ? Layer.empty : rest.length === 0 ? first : Layer.mergeAll(first, ...rest)
  return { replacements, nodes, locationNodes, references }
````

## REUSE-118-B-09

{
  "id": "REUSE-118-B-09",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/api.ts",
    "git_blob_sha": "6cc658a87209de58667cd4ddf897134305646751",
    "sha256": "707ce39fb210ff5f9a9bfae826685a82cbe0412c2d22e1ef4859a691ca80fe02",
    "byte_length": 8652,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/api.ts"
  },
  "byte_start": 3268,
  "byte_end_exclusive": 4137,
  "byte_length": 869,
  "sha256": "ad1a9f7ec7fc25c9a9721d4e6f21312018155128556b6ef9878070c1c5dc16e5",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:516"
}

````
// Protocol owns middleware placement, while Server injects concrete keys so Core service identities stay downstream.
const makeApiFromGroup = <
  const Group extends HttpApiGroup.Any,
  LocationId extends HttpApiMiddleware.AnyId,
  LocationService,
  InboxLocationId extends HttpApiMiddleware.AnyId,
  InboxLocationService,
  SessionLocationId extends HttpApiMiddleware.AnyId,
  SessionLocationService,
>(
  eventGroup: Group,
  locationMiddleware: Context.Key<LocationId, LocationService>,
  inboxLocationMiddleware: Context.Key<InboxLocationId, InboxLocationService>,
  sessionLocationMiddleware: Context.Key<SessionLocationId, SessionLocationService>,
) =>
  HttpApi.make("server")
    .add(HealthGroup)
    .add(LocationGroup.middleware(locationMiddleware))
    .add(AgentGroup.middleware(locationMiddleware))
    .add(makeSessionGroup(sessionLocationMiddleware))
````

## REUSE-118-B-10

{
  "id": "REUSE-118-B-10",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/api.ts",
    "git_blob_sha": "6cc658a87209de58667cd4ddf897134305646751",
    "sha256": "707ce39fb210ff5f9a9bfae826685a82cbe0412c2d22e1ef4859a691ca80fe02",
    "byte_length": 8652,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/api.ts"
  },
  "byte_start": 6510,
  "byte_end_exclusive": 7242,
  "byte_length": 732,
  "sha256": "09715b2a27988e8dfa7d4f02787d5e0818433f99b472957448722dfa4acddeb4",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:541"
}

````
    // Last-applied middleware runs first: authenticate before caller-selected Location construction.
    .add(makeCapabilityOperatorGroup(locationMiddleware))
    .add(makeCapabilityConnectionsGroup(locationMiddleware))
    .add(makeCapabilityArtifactsGroup(locationMiddleware))
    .add(makeCapabilitySchedulesGroup(locationMiddleware))
    .add(CapabilityContentGroup)
    .add(InboxGroup.middleware(inboxLocationMiddleware))
    .add(ActivityGroup)
    .annotateMerge(
      OpenApi.annotations({
        title: "orchestra HttpApi",
        version: "0.0.1",
        description: "Experimental HttpApi surface for selected instance routes.",
      }),
    )
    .middleware(Authorization)
    .middleware(SchemaErrorMiddleware)
````

## REUSE-118-B-11

{
  "id": "REUSE-118-B-11",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/api.ts",
    "git_blob_sha": "6cc658a87209de58667cd4ddf897134305646751",
    "sha256": "707ce39fb210ff5f9a9bfae826685a82cbe0412c2d22e1ef4859a691ca80fe02",
    "byte_length": 8652,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/api.ts"
  },
  "byte_start": 8233,
  "byte_end_exclusive": 8652,
  "byte_length": 419,
  "sha256": "baf92f9f6f6569bd6c03dc513ea73cea6d0af6563aeee5a61db769d4b8331400",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:563"
}

````
>(options: {
  readonly locationMiddleware: Context.Key<LocationId, LocationService>
  readonly inboxLocationMiddleware: Context.Key<InboxLocationId, InboxLocationService>
  readonly sessionLocationMiddleware: Context.Key<SessionLocationId, SessionLocationService>
}) =>
  makeApiFromGroup(
    EventGroup,
    options.locationMiddleware,
    options.inboxLocationMiddleware,
    options.sessionLocationMiddleware,
  )
````

## REUSE-118-B-12

{
  "id": "REUSE-118-B-12",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/contract.ts",
    "git_blob_sha": "d7bbcd221a31238cdd8fcbba354d608fb68a81a2",
    "sha256": "e2958c1aa94eedc1ca06cdcb572d2854f8d8bd6cbf0ae8fa13c474948ebfcb18",
    "byte_length": 4957,
    "local_source_path": "_inputs/review118-current/packages/client/src/contract.ts"
  },
  "byte_start": 205,
  "byte_end_exclusive": 952,
  "byte_length": 747,
  "sha256": "7f010884d4c7f27b5e2b5af56eedaae028275dad7c0b4ff3f54ad86abec44934",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:585"
}

````
class LocationMiddleware extends HttpApiMiddleware.Service<LocationMiddleware>()(
  "@orchestra/client/LocationMiddleware",
  { error: InvalidRequestError },
) {}

class InboxLocationMiddleware extends HttpApiMiddleware.Service<InboxLocationMiddleware>()(
  "@orchestra/client/InboxLocationMiddleware",
  { error: InvalidRequestError },
) {}

class SessionLocationMiddleware extends HttpApiMiddleware.Service<SessionLocationMiddleware>()(
  "@orchestra/client/SessionLocationMiddleware",
  { error: [InvalidRequestError, SessionNotFoundError] },
) {}

export const ClientApi = makeDefaultApi({
  locationMiddleware: LocationMiddleware,
  inboxLocationMiddleware: InboxLocationMiddleware,
  sessionLocationMiddleware: SessionLocationMiddleware,
})
````

## REUSE-118-B-13

{
  "id": "REUSE-118-B-13",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/contract.ts",
    "git_blob_sha": "d7bbcd221a31238cdd8fcbba354d608fb68a81a2",
    "sha256": "e2958c1aa94eedc1ca06cdcb572d2854f8d8bd6cbf0ae8fa13c474948ebfcb18",
    "byte_length": 4957,
    "local_source_path": "_inputs/review118-current/packages/client/src/contract.ts"
  },
  "byte_start": 4662,
  "byte_end_exclusive": 4957,
  "byte_length": 295,
  "sha256": "084114d5eb12240c6750e66d2f6774712a21eee2c89986ce958744c94bd64c01",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:625"
}

````
// Raw transfers use the handwritten streaming adapter; JSON metadata/admission stay generated.
export const omitEndpoints = new Set([
  "pty.connect",
  "pty.connectToken",
  "actions.transfer.read",
  "actions.transfer.upload",
  "capability.artifact.content",
  "capability.content.read",
])
````

## REUSE-118-B-14

{
  "id": "REUSE-118-B-14",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/api.ts",
    "git_blob_sha": "aaca192905ac5a35bce566873cc33fe2afbe58bd",
    "sha256": "b3a8f5e4d929bd2a27b370c29205c514d52ef6e75fd9342460c7d076dc71fe6a",
    "byte_length": 428,
    "local_source_path": "_inputs/review118-current/packages/server/src/api.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 428,
  "byte_length": 428,
  "sha256": "b3a8f5e4d929bd2a27b370c29205c514d52ef6e75fd9342460c7d076dc71fe6a",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:645"
}

````
import { makeDefaultApi } from "@orchestra/protocol/api"
import { InboxLocationMiddleware } from "./inbox-location"
import { LocationMiddleware } from "./location"
import { SessionLocationMiddleware } from "./middleware/session-location"

export const Api = makeDefaultApi({
  locationMiddleware: LocationMiddleware,
  inboxLocationMiddleware: InboxLocationMiddleware,
  sessionLocationMiddleware: SessionLocationMiddleware,
})
````

## REUSE-118-B-15

{
  "id": "REUSE-118-B-15",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/AGENTS.md",
    "git_blob_sha": "2dc577ff394a02b4c6812d78e23ef43da869f850",
    "sha256": "515ca4cf2fbacb438bbb24c457e33103d212ab2398a9992617c99bae89398c18",
    "byte_length": 6040,
    "local_source_path": "_inputs/review118-current/packages/schema/AGENTS.md"
  },
  "byte_start": 294,
  "byte_end_exclusive": 2001,
  "byte_length": 1707,
  "sha256": "f8c33030772fcb40a62d3beaa611e41f694815a95d25f5aa1f28c74953b31298",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:717"
}

````
- Preserve the dependency direction: `@orchestra/schema <- @orchestra/protocol <- @orchestra/server`.
- Schema values should be serializable contract definitions, not service implementations or runtime registries.
- A domain may keep a minimal public wire contract here when SDK generation needs it, but do not move the broader runtime model into Schema just because an event is public. `plugin.added` is the current example: Schema may own the minimum browser-safe event payload, while plugin runtime behavior stays outside Schema.
- The root barrel exports canonical current domain contracts. Specialized event modules, manifests, and infrastructure modules use direct entrypoints instead of becoming first-class root exports.

## Naming

- Contracts are unversioned: use names like `Session`, `Permission`, `Question`, and identifiers like `Permission.Request`.
- Do not preserve `V2` as the permanent name for the replacement architecture, and do not add it to new contracts. Some shipped identifiers still carry it, for example the `AgentV2.ID` brand and `AgentV2.Info` identifier in `agent.ts`, the `ModelV2.*` ones in `model.ts`, `SessionV2.Info` in `session.ts` and `QuestionV2.*` in `question.ts`. Those strings are visible in the wire format and the generated clients, so rename one only as a deliberate contract change that runs `bun run generate` in `packages/client` and updates its stored data; never as a drive-by cleanup.
- There is no legacy contract subtree. Old stored rows that need reading are decoded privately by the package that imports them (Core's legacy transcript decoder), never through Schema.
- `@orchestra/protocol` and `@orchestra/sdk-next` are current `/api/...` surfaces.
````

## REUSE-118-B-16

{
  "id": "REUSE-118-B-16",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/AGENTS.md",
    "git_blob_sha": "2dc577ff394a02b4c6812d78e23ef43da869f850",
    "sha256": "515ca4cf2fbacb438bbb24c457e33103d212ab2398a9992617c99bae89398c18",
    "byte_length": 6040,
    "local_source_path": "_inputs/review118-current/packages/schema/AGENTS.md"
  },
  "byte_start": 2013,
  "byte_end_exclusive": 2685,
  "byte_length": 672,
  "sha256": "6560d37401712ddff1691fd171e12e5bb63d256778865ada24d6ce48db9bd6b6",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:733"
}

````
- Add an event to a public manifest only when a current client needs it.
- Preserve a single canonical event definition. Do not duplicate definitions for generation convenience.

## Module Shape

- Use one canonical exported value for each contract. Avoid bridge aliases such as `PluginID`, `PluginEvent`, `PtyInfo`, `PtyEvent`, and `SessionTodoInfo`.
- Prefer importing the schema module namespace and reading canonical members, for example `Plugin.ID` or `SessionTodo.Info`.
- Core may compose Schema contracts with runtime behavior into a deliberate domain facade, but the facade must re-export the exact canonical Schema value. Do not create a second schema identity.
````

## REUSE-118-B-17

{
  "id": "REUSE-118-B-17",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/AGENTS.md",
    "git_blob_sha": "2dc577ff394a02b4c6812d78e23ef43da869f850",
    "sha256": "515ca4cf2fbacb438bbb24c457e33103d212ab2398a9992617c99bae89398c18",
    "byte_length": 6040,
    "local_source_path": "_inputs/review118-current/packages/schema/AGENTS.md"
  },
  "byte_start": 4349,
  "byte_end_exclusive": 4632,
  "byte_length": 283,
  "sha256": "97c0ecfa8bf41cd63f0c5c061f0817d5538fdac003ed0aad66632f08100225f4",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:746"
}

````
- Public Schema contracts are readonly by default.
- Do not use `Schema.mutable(...)` in public contracts for runtime convenience.
- Runtime code that needs mutation should opt in at the boundary with `Types.DeepMutable`, a purpose-built draft type, or another explicit mutable API.
````

## REUSE-118-C-01

{
  "id": "REUSE-118-C-01",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/README.md",
    "git_blob_sha": "fb3e4ba5c2ee79adb82a9fd088f80b5e769f1db7",
    "sha256": "a47aaa9181805b95fc97d825a1612015321fee558863372ab547a9a9876af3b7",
    "byte_length": 3210,
    "local_source_path": "_inputs/review118-current/packages/client/README.md"
  },
  "byte_start": 547,
  "byte_end_exclusive": 954,
  "byte_length": 407,
  "sha256": "eef98477b0922cf6c949a16958b33121e4efefd4ee64d0e3ed558992b3ff8934",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:819"
}

````
- `@orchestra/client`: Promise client over `fetch`, with no Effect runtime dependency.
- `@orchestra/client/effect`: Effect client over an environment-provided `HttpClient`; safe to bundle for the browser. It re-exports canonical Schema types such as `Session.ID`, `Location.Ref` and `Prompt`.
- `@orchestra/client/contract`: the client-local API projection (`src/contract.ts`) that the generator compiles.
````

## REUSE-118-C-02

{
  "id": "REUSE-118-C-02",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/README.md",
    "git_blob_sha": "fb3e4ba5c2ee79adb82a9fd088f80b5e769f1db7",
    "sha256": "a47aaa9181805b95fc97d825a1612015321fee558863372ab547a9a9876af3b7",
    "byte_length": 3210,
    "local_source_path": "_inputs/review118-current/packages/client/README.md"
  },
  "byte_start": 1348,
  "byte_end_exclusive": 1759,
  "byte_length": 411,
  "sha256": "914bdb8d7325be266d1b41cbf974b6713463e3f2b67a7129be70151956df85bb",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:9"
}

````
Promise event streams parse incrementally and preserve valid event payloads without a fixed frame-size ceiling, like the current Effect event decoder and Promise JSON transport. This is not a bounded-memory guarantee: an incomplete frame or a large payload can retain substantial memory. Cancel the request with its `AbortSignal`, or end iteration, to close the reader. Neither client reconnects automatically.
````

## REUSE-118-C-03

{
  "id": "REUSE-118-C-03",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/README.md",
    "git_blob_sha": "fb3e4ba5c2ee79adb82a9fd088f80b5e769f1db7",
    "sha256": "a47aaa9181805b95fc97d825a1612015321fee558863372ab547a9a9876af3b7",
    "byte_length": 3210,
    "local_source_path": "_inputs/review118-current/packages/client/README.md"
  },
  "byte_start": 1775,
  "byte_end_exclusive": 2087,
  "byte_length": 312,
  "sha256": "71e336e48595d0c1a6f7e4b92373819a10adb6998d63a1b9ee7f4a4a92f3a2f2",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:12"
}

````
`script/build.ts` compiles `ClientApi` from `src/contract.ts`, which composes Protocol with client-local middleware tags, group and method names, and an omission set. Raw file reads and PTY WebSocket operations are omitted; their transports are separate. Tests compare the projection with Server's concrete API.
````

## REUSE-118-C-04

{
  "id": "REUSE-118-C-04",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/index.ts",
    "git_blob_sha": "b411540241e98e995b9a43cf9dbdf82f31d0ee62",
    "sha256": "8c26a3c448b739797ee01fa55d2766815e1591a89149360b501b7022a7f6c69a",
    "byte_length": 280,
    "local_source_path": "_inputs/review118-current/packages/client/src/index.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 280,
  "byte_length": 280,
  "sha256": "8c26a3c448b739797ee01fa55d2766815e1591a89149360b501b7022a7f6c69a",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:852"
}

````
export * from "./generated/index"
export type { EventsSubscribeOutput as OrchestraEvent } from "./generated/types"
export { ActionsTransferError, makeActionsTransfer } from "./actions-transfer"
export { makeModelExecutionQuery, type ModelExecutionState } from "./model-execution"
````

## REUSE-118-C-05

{
  "id": "REUSE-118-C-05",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/wire.ts",
    "git_blob_sha": "7891cecf4191e3935712a7f2dfcd3b8d6594c4f1",
    "sha256": "bff79eb1591e7b7f24b2c995b6ddf473fa2992f81df51cb70f5f8a91c370aa52",
    "byte_length": 539,
    "local_source_path": "_inputs/review118-current/packages/client/src/wire.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 539,
  "byte_length": 539,
  "sha256": "bff79eb1591e7b7f24b2c995b6ddf473fa2992f81df51cb70f5f8a91c370aa52",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:893"
}

````
import type { SessionEvent } from "@orchestra/schema/session-event"
import type { AtlasWorkspaceImpactResponse } from "@orchestra/protocol/groups/atlas"
import type { Schema } from "effect"

export type SessionEventEncoded = Schema.Codec.Encoded<typeof SessionEvent.Durable>

// HttpApi's Json wrapper widens Encoded to Schema.Json. Use the same pre-transport
// schema as the endpoint so the generated Client retains precise wire fields.
export type AtlasWorkspaceImpactEncoded = Schema.Codec.Encoded<typeof AtlasWorkspaceImpactResponse>
````

## REUSE-118-C-06

{
  "id": "REUSE-118-C-06",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated/client.ts",
    "git_blob_sha": "e39b4833b48288e04fc6cb33cc1b590157cbc643",
    "sha256": "866c6a4c73ee9f4c8c56507a72f527c76ed623f1725e9152391b9a668ff8b94b",
    "byte_length": 160218,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated/client.ts"
  },
  "byte_start": 16027,
  "byte_end_exclusive": 18428,
  "byte_length": 2401,
  "sha256": "c5a586940a467506217f399eb74103f9353a827405c8d7cbbbbfbc4833d324ff",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:37"
}

````
export function make(options: ClientOptions) {
  const fetch = options.fetch ?? globalThis.fetch

  const prepare = (descriptor: RequestDescriptor, requestOptions?: RequestOptions) => {
    const url = new URL(descriptor.path, options.baseUrl)
    for (const [key, value] of Object.entries(descriptor.query ?? {})) appendQuery(url.searchParams, key, value)
    const headers = new Headers(options.headers)
    for (const [key, value] of Object.entries(descriptor.headers ?? {})) {
      if (value !== undefined && value !== null) headers.set(key, String(value))
    }
    for (const [key, value] of new Headers(requestOptions?.headers)) headers.set(key, value)
    if (descriptor.body !== undefined && !headers.has("content-type")) headers.set("content-type", "application/json")
    return {
      url,
      init: {
        method: descriptor.method,
        signal: requestOptions?.signal,
        headers,
        body: descriptor.body === undefined ? undefined : JSON.stringify(descriptor.body),
      } satisfies RequestInit,
    }
  }

  const execute = async (descriptor: RequestDescriptor, requestOptions?: RequestOptions) => {
    try {
      const prepared = prepare(descriptor, requestOptions)
      return await fetch(prepared.url, prepared.init)
    } catch (cause) {
      throw new ClientError("Transport", { cause })
    }
  }

  const responseError = async (response: Response, descriptor: RequestDescriptor): Promise<never> => {
    if (descriptor.declaredStatuses.includes(response.status)) throw await json(response)
    try {
      await response.body?.cancel()
    } catch {
      /* Cancellation may race a closed response; keep the request outcome. */
    }
    throw new ClientError("UnexpectedStatus", { cause: { status: response.status } })
  }

  const request = async <A>(descriptor: RequestDescriptor, requestOptions?: RequestOptions): Promise<A> => {
    const response = await execute(descriptor, requestOptions)
    if (response.status !== descriptor.successStatus) return responseError(response, descriptor)
    if (descriptor.empty) {
      try {
        await response.body?.cancel()
      } catch {
        /* Cancellation may race a closed response; keep the request outcome. */
      }
      return undefined as A
    }
    if (descriptor.binary) {
      return new Uint8Array(await response.arrayBuffer()) as A
    }
    return (await json(response)) as A
  }
````

## REUSE-118-C-07

{
  "id": "REUSE-118-C-07",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated/client.ts",
    "git_blob_sha": "e39b4833b48288e04fc6cb33cc1b590157cbc643",
    "sha256": "866c6a4c73ee9f4c8c56507a72f527c76ed623f1725e9152391b9a668ff8b94b",
    "byte_length": 160218,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated/client.ts"
  },
  "byte_start": 55137,
  "byte_end_exclusive": 55578,
  "byte_length": 441,
  "sha256": "eb2bdd3aafc354783f72f981353838cd2cce076b04736000be69403aa35b761f",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1128"
}

````
    files: {
      read: (input: FilesReadInput, requestOptions?: RequestOptions) =>
        request<FilesReadOutput>(
          {
            method: "GET",
            path: `/api/fs/read`,
            query: { location: input["location"], path: input["path"] },
            successStatus: 200,
            declaredStatuses: [400, 401],
            empty: false,
            binary: true,
          },
          requestOptions,
        ),
````

## REUSE-118-C-08

{
  "id": "REUSE-118-C-08",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated/client.ts",
    "git_blob_sha": "e39b4833b48288e04fc6cb33cc1b590157cbc643",
    "sha256": "866c6a4c73ee9f4c8c56507a72f527c76ed623f1725e9152391b9a668ff8b94b",
    "byte_length": 160218,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated/client.ts"
  },
  "byte_start": 159362,
  "byte_end_exclusive": 160053,
  "byte_length": 691,
  "sha256": "8033cf872e64b71761a0e3f0c218ab8f99eb773b498c9a2fe1910c3b2e85cfcb",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:115"
}

````
async function json(response: Response): Promise<unknown> {
  if (!isContentType(response, "application/json") && !response.headers.get("content-type")?.includes("+json")) {
    try {
      await response.body?.cancel()
    } catch {
      /* Cancellation may race a closed response; keep the request outcome. */
    }
    throw new ClientError("UnsupportedContentType")
  }
  let text: string
  try {
    text = await response.text()
  } catch (cause) {
    throw new ClientError("Transport", { cause })
  }
  if (text === "") throw new ClientError("MalformedResponse")
  try {
    return JSON.parse(text)
  } catch (cause) {
    throw new ClientError("MalformedResponse", { cause })
  }
}
````

## REUSE-118-C-09

{
  "id": "REUSE-118-C-09",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/fs.ts",
    "git_blob_sha": "eccec0c8ed488b71958a7e93f9ab13450c1cfacd",
    "sha256": "ed0e8f1055b56d07e227c6218b6a46a9c5cbe559ea12f11b2229e0d78f558dbd",
    "byte_length": 2803,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/groups/fs.ts"
  },
  "byte_start": 1109,
  "byte_end_exclusive": 1372,
  "byte_length": 263,
  "sha256": "19e3589b683958f5eb78b2483511e962aba678175cb35935fcf05f3723cc3dc0",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:141"
}

````
    HttpApiEndpoint.get("fs.read", "/api/fs/read", {
      query: Schema.Struct({
        ...LocationQuery.fields,
        path: RelativePath,
      }),
      success: Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array()),
      error: InvalidRequestError,
    })
````

## REUSE-118-C-10

{
  "id": "REUSE-118-C-10",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated/types.ts",
    "git_blob_sha": "bb4c294bd85258ba116ee03a58cc7a704fd3f878",
    "sha256": "55f55e327b82941fb4444d5d7cbbf7690a5448da0c11425e99610df7cfa94ad0",
    "byte_length": 485537,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated/types.ts"
  },
  "byte_start": 14078,
  "byte_end_exclusive": 14180,
  "byte_length": 102,
  "sha256": "5451e52823c3aa81e71725ff954c8b2424e6cb87ae1d3e58d264696137c30c01",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:152"
}

````
    readonly time: { readonly created: number; readonly updated: number; readonly archived?: number }
````

## REUSE-118-C-11

{
  "id": "REUSE-118-C-11",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated/types.ts",
    "git_blob_sha": "bb4c294bd85258ba116ee03a58cc7a704fd3f878",
    "sha256": "55f55e327b82941fb4444d5d7cbbf7690a5448da0c11425e99610df7cfa94ad0",
    "byte_length": 485537,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated/types.ts"
  },
  "byte_start": 74186,
  "byte_end_exclusive": 74241,
  "byte_length": 55,
  "sha256": "f7034fd0dc3e1a510580f2bb75cf34a90e6b6d5fce2c9e9f24894f67e67991ac",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:155"
}

````
export type SessionsEventsOutput = SessionEventEncoded
````

## REUSE-118-C-12

{
  "id": "REUSE-118-C-12",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated/types.ts",
    "git_blob_sha": "bb4c294bd85258ba116ee03a58cc7a704fd3f878",
    "sha256": "55f55e327b82941fb4444d5d7cbbf7690a5448da0c11425e99610df7cfa94ad0",
    "byte_length": 485537,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated/types.ts"
  },
  "byte_start": 112560,
  "byte_end_exclusive": 112612,
  "byte_length": 52,
  "sha256": "2c56ab4a87558cb62424892d15c4ce50337d25bcf11fbc591a02fa479dd444bb",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:158"
}

````
export type FilesReadOutput = globalThis.Uint8Array
````

## REUSE-118-C-13

{
  "id": "REUSE-118-C-13",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated-effect/client.ts",
    "git_blob_sha": "841eb5ea3207fb66438e79be496b8a38ef98783f",
    "sha256": "c2b206c2500c701d46eb4ea3356fc1b47415397479faca6b7315dbdfdcf4fce3",
    "byte_length": 191588,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated-effect/client.ts"
  },
  "byte_start": 189569,
  "byte_end_exclusive": 191588,
  "byte_length": 2019,
  "sha256": "3fc14fb4804044de4bcac313b5fa404ecb106087c0e6a96d26678cb5a6020e6b",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1208"
}

````
export const make = (options?: {
  readonly baseUrl?: URL | string
  readonly headers?: Readonly<Record<string, string>>
}) => {
  if (options?.headers === undefined) return HttpApiClient.make(ClientApi, options).pipe(Effect.map(adaptClient))
  // Snapshot and validate host configuration now, before this Effect can be executed or reused.
  const headers = snapshotHeaders(options.headers)
  if (Object.keys(headers).length === 0) return HttpApiClient.make(ClientApi, options).pipe(Effect.map(adaptClient))
  // Fetch must supply the multipart boundary; only explicit request headers may override it.
  const formHeaders = Object.fromEntries(Object.entries(headers).filter(([name]) => name !== "content-type"))
  return HttpApiClient.make(ClientApi, {
    baseUrl: options.baseUrl,
    transformClient: (client) =>
      HttpClient.mapRequest(client, (request) =>
        HttpClientRequest.setHeaders(request, {
          ...(request.body._tag === "FormData" ? formHeaders : headers),
          ...request.headers,
        }),
      ),
  }).pipe(Effect.map(adaptClient))
}

function snapshotHeaders(input: Readonly<Record<string, string>>) {
  if (
    typeof input !== "object" ||
    input === null ||
    (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)
  ) {
    throw new TypeError("Invalid client headers")
  }
  const entries = Object.entries(Object.getOwnPropertyDescriptors(input)).flatMap(([name, descriptor]) => {
    if (
      !/^[!#$%&'*+.^_|~0-9A-Za-z\x60-]+$/.test(name) ||
      !("value" in descriptor) ||
      typeof descriptor.value !== "string" ||
      /[\r\n]/.test(descriptor.value)
    ) {
      throw new TypeError("Invalid client headers")
    }
    return descriptor.enumerable ? [[name, descriptor.value] as const] : []
  })
  try {
    return Object.freeze(Object.fromEntries(new Headers(Object.fromEntries(entries))))
  } catch (error) {
    if (error instanceof TypeError) throw new TypeError("Invalid client headers")
    throw error
  }
}
````

## REUSE-118-C-14

{
  "id": "REUSE-118-C-14",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated-effect/client-error.ts",
    "git_blob_sha": "b8731eec8a26bd7bb8a76d16c67666e6db5af3d1",
    "sha256": "0c1c3247f7e0661251a5b2ea1bbf3492cf78fa4a0728b486eba2781e6ce85969",
    "byte_length": 453,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated-effect/client-error.ts"
  },
  "byte_start": 257,
  "byte_end_exclusive": 453,
  "byte_length": 196,
  "sha256": "24e7bb9ba4cb225ec80ce409f38c93a2d8080a93553e07be20bb5f2cae44cfac",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:214"
}

````
export const mapClientError = <E>(error: E) =>
  HttpClientError.isHttpClientError(error) || Schema.isSchemaError(error) || Sse.Retry.is(error)
    ? new ClientError({ cause: error })
    : error
````

## REUSE-118-C-15

{
  "id": "REUSE-118-C-15",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/test/effect.test.ts",
    "git_blob_sha": "63b5aab18dacd0867f0003b883c63bf1ee9245d6",
    "sha256": "a9aa0bb0af0f0fea62003efe897f90efeeab84c3338c1457c2067aea84185d73",
    "byte_length": 11037,
    "local_source_path": "_inputs/review118-current/packages/client/test/effect.test.ts"
  },
  "byte_start": 333,
  "byte_end_exclusive": 920,
  "byte_length": 587,
  "sha256": "2d471da6e7791e74e4e7128d8bb3d9132bdf53aa8d689198b5c604a7218feb50",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1640"
}

````
test("sessions.get returns the decoded Effect projection", async () => {
  const httpClient = HttpClient.make((request) =>
    Effect.succeed(HttpClientResponse.fromWeb(request, Response.json(session))),
  )
  const result = await Effect.gen(function* () {
    const client = yield* Orchestra.make({ baseUrl: "http://localhost:3000" })
    return yield* client.sessions.get({ sessionID: Session.ID.make("ses_test") })
  }).pipe(Effect.provideService(HttpClient.HttpClient, httpClient), Effect.runPromise)

  expect(DateTime.toEpochMillis(result.time.created)).toBe(1_717_171_717_000)
})
````

## REUSE-118-C-16

{
  "id": "REUSE-118-C-16",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/actions-transfer.ts",
    "git_blob_sha": "0d8607699a560ae9fb671f8bc37bc9d1b473424e",
    "sha256": "3403fb575546d15a203a063ae9e8135dac6593276bf056e63a918129fb9bd47d",
    "byte_length": 9473,
    "local_source_path": "_inputs/review118-current/packages/client/src/actions-transfer.ts"
  },
  "byte_start": 411,
  "byte_end_exclusive": 1265,
  "byte_length": 854,
  "sha256": "844f5a4edd3177401d82b0e2b37fb69a57e171b0a5caf3653047aa5e1df8ce9c",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1401"
}

````
/**
 * Raw transfers share generated client configuration and never collect successful bodies.
 * The caller owns the successful Response lifetime. Use AbortSignal to guarantee disconnect;
 * reader.cancel() alone follows the configured fetch implementation's cancellation behavior.
 */
export function makeActionsTransfer(options: ClientOptions) {
  const request = async (prepared: ReturnType<typeof prepareTransfer>): Promise<Response> => {
    const fetch = prepared.fetch
    const response = await Promise.resolve()
      .then(() => fetch(prepared.url, prepared.init))
      .catch((cause: unknown) => {
        prepared.controller.abort()
        throw new ActionsTransferError("Transport", { cause })
      })
    if (!response.ok) return actionsTransferResponseError(response).finally(() => prepared.controller.abort())
    return response
  }
````

## REUSE-118-C-17

{
  "id": "REUSE-118-C-17",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/actions-transfer.ts",
    "git_blob_sha": "0d8607699a560ae9fb671f8bc37bc9d1b473424e",
    "sha256": "3403fb575546d15a203a063ae9e8135dac6593276bf056e63a918129fb9bd47d",
    "byte_length": 9473,
    "local_source_path": "_inputs/review118-current/packages/client/src/actions-transfer.ts"
  },
  "byte_start": 6132,
  "byte_end_exclusive": 6281,
  "byte_length": 149,
  "sha256": "a4a823f5fcd35ff675f6dc57ca6a88ca784d4360b8782400694c6308d1755cab",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:256"
}

````
  const url = new URL(
    `/api/actions/transfer/${encodeURIComponent(binding.id)}${body === undefined ? "" : "/upload"}`,
    options.baseUrl,
  )
````

## REUSE-118-C-18

{
  "id": "REUSE-118-C-18",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/actions-transfer.ts",
    "git_blob_sha": "0d8607699a560ae9fb671f8bc37bc9d1b473424e",
    "sha256": "3403fb575546d15a203a063ae9e8135dac6593276bf056e63a918129fb9bd47d",
    "byte_length": 9473,
    "local_source_path": "_inputs/review118-current/packages/client/src/actions-transfer.ts"
  },
  "byte_start": 7369,
  "byte_end_exclusive": 7549,
  "byte_length": 180,
  "sha256": "11a5e06ca35cd286946ffe24791833dc989bbc2ae8f66068fb43bce553ce813a",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:262"
}

````
    // A provider/signed redirect must not receive the configured Orchestra credentials.
    redirect: "manual",
    ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
````

## REUSE-118-C-19

{
  "id": "REUSE-118-C-19",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/actions-transfer.ts",
    "git_blob_sha": "0d8607699a560ae9fb671f8bc37bc9d1b473424e",
    "sha256": "3403fb575546d15a203a063ae9e8135dac6593276bf056e63a918129fb9bd47d",
    "byte_length": 9473,
    "local_source_path": "_inputs/review118-current/packages/client/src/actions-transfer.ts"
  },
  "byte_start": 2439,
  "byte_end_exclusive": 2843,
  "byte_length": 404,
  "sha256": "164294fa34a47bcce2137a682ca2981d243b8abaa8f208dfd31fa9bffcbb1dce",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1423"
}

````
    /**
     * Stream uploads require a fetch implementation supporting request streams (duplex: "half").
     * Browsers may require HTTPS/HTTP2 and may not expose a reply until upload completes.
     * A failed capability probe has code "UnsupportedStreaming". A caller-owned Blob skips the
     * probe; no stream-to-Blob fallback occurs. Constructor detection is not a browser runtime proof.
     */
````

## REUSE-118-C-20

{
  "id": "REUSE-118-C-20",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/actions-transfer-error.ts",
    "git_blob_sha": "314b2dc47f3e63182dec1324c1c31f3839dc12d9",
    "sha256": "bef765b9b85ec33b12317a84d6266d5713793768d3f4a63deba06d47c2a66477",
    "byte_length": 5266,
    "local_source_path": "_inputs/review118-current/packages/client/src/actions-transfer-error.ts"
  },
  "byte_start": 2110,
  "byte_end_exclusive": 3116,
  "byte_length": 1006,
  "sha256": "b9c22a2d7937919081b91af2a5971c469f206e00ba97766b8a939a0a19a361ba",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:278"
}

````
async function capture(response: Response) {
  const bytes = new Uint8Array(16_384)
  if (!response.body) return { bytes: bytes.subarray(0, 0), truncated: false }
  const reader = response.body.getReader()
  let length = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Actions error response read timed out")), 5_000)
  })
  try {
    while (true) {
      const next = await Promise.race([reader.read(), deadline])
      if (next.done) return { bytes: bytes.subarray(0, length), truncated: false }
      if (next.value.byteLength > bytes.length - length) return { bytes: bytes.subarray(0, length), truncated: true }
      bytes.set(next.value, length)
      length += next.value.byteLength
    }
  } finally {
    clearTimeout(timer)
    // Do not let a broken peer extend the capture deadline through cancellation.
    void reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}
````

## REUSE-118-C-21

{
  "id": "REUSE-118-C-21",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/actions-transfer-error.ts",
    "git_blob_sha": "314b2dc47f3e63182dec1324c1c31f3839dc12d9",
    "sha256": "bef765b9b85ec33b12317a84d6266d5713793768d3f4a63deba06d47c2a66477",
    "byte_length": 5266,
    "local_source_path": "_inputs/review118-current/packages/client/src/actions-transfer-error.ts"
  },
  "byte_start": 901,
  "byte_end_exclusive": 1194,
  "byte_length": 293,
  "sha256": "6f7351b9b0ed0400eb67e0c4473f69a4e7c55453eb9a677a0775234c0261d586",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1514"
}

````
    this.data = details.data
    this.kind = details.data?.kind
    this.outcome = details.data?.outcome
    this.retryAfter = details.data?.retryAfter ?? details.retryAfter
    this.truncated = details.truncated ?? false
    this.message = details.data?.message ?? details.code ?? reason
  }
````

## REUSE-118-C-22

{
  "id": "REUSE-118-C-22",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/actions-transfer.ts",
    "git_blob_sha": "e39a1a8900b6808f0a80be14af702b14c3dc3c44",
    "sha256": "d9873761a107279948f3527b82d807bb1e3ba6580aa4cef1505c43df5bcb1a9f",
    "byte_length": 1116,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/groups/actions-transfer.ts"
  },
  "byte_start": 373,
  "byte_end_exclusive": 1116,
  "byte_length": 743,
  "sha256": "93cf6c581da4cb4e3cc8ffea0cce5a8dbb63ee5810fd07d9f153898338533ec6",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1586"
}

````
export const TransferQuery = Schema.Struct({ ...BindingQuery.fields, ...Actions.TransferInput.fields, attempt: OptionalAttempt })

export const ActionsTransferGroup = HttpApiGroup.make("server.actionsTransfer")
  .add(HttpApiEndpoint.get("actions.transfer.info", "/api/actions/transfer/:bindingID/info", {
    params: BindingParams, query: TransferQuery, success: Location.response(Actions.TransferInfo), error: ActionsApiError,
  }).annotateMerge(locationQueryOpenApi))
  .add(HttpApiEndpoint.get("actions.transfer.read", "/api/actions/transfer/:bindingID", {
    params: BindingParams, query: TransferQuery,
    success: Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array()), error: ActionsApiError,
  }).annotateMerge(locationQueryOpenApi))
````

## REUSE-118-D-01

{
  "id": "REUSE-118-D-01",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/script/build.ts",
    "git_blob_sha": "4daee9edf2f7833481d3215924016725d215c75f",
    "sha256": "77949cc8782c8fdde80bc80f491b3c56cd69905579e8086ccfed7acd7d66d1fd",
    "byte_length": 1758,
    "local_source_path": "_inputs/review118-current/packages/client/script/build.ts"
  },
  "byte_start": 303,
  "byte_end_exclusive": 1758,
  "byte_length": 1455,
  "sha256": "c94cb3e7aa5dab085166409bd1e1515098b8bea6f294e463ad94600fcd729782",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1774"
}

````
const contract = compile(ClientApi, { groupNames, endpointNames, omitEndpoints })
const splitGroups = new Set([
  "atlas",
  "models",
  "research",
  "schedules",
  "actionsBindings",
  "actionsOperations",
  "actionsWorkflows",
  "actionsRuns",
  "actionsJobs",
  "actionsPipelines",
  "actionsResources",
  "actionsTransfers",
  "actionsSource",
  "activity",
])

await Effect.runPromise(
  Effect.all(
    [
      write(
        emitPromise(contract, {
          splitGroups,
          outputTypes: {
            "atlas.workspaceImpact": {
              name: "AtlasWorkspaceImpactEncoded",
              import: 'import type { AtlasWorkspaceImpactEncoded } from "../wire"',
            },
            "sessions.events": {
              name: "SessionEventEncoded",
              import: 'import type { SessionEventEncoded } from "../wire"',
            },
            "events.subscribe": {
              name: "OrchestraEventEncoded",
              import: 'import type { OrchestraEventEncoded } from "@orchestra/protocol/groups/event"',
            },
          },
        }),
        fileURLToPath(new URL("../src/generated", import.meta.url)),
      ),
      write(
        emitEffectImported(contract, { module: "../contract", api: "ClientApi" }, { splitGroups }),
        fileURLToPath(new URL("../src/generated-effect", import.meta.url)),
      ),
    ],
    { concurrency: 2, discard: true },
  ).pipe(Effect.provide(NodeFileSystem.layer)),
)
````

## REUSE-118-D-02

{
  "id": "REUSE-118-D-02",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/README.md",
    "git_blob_sha": "4672df986e776957af40a5368352221d99641f3c",
    "sha256": "1c6cc62f7f134fbba4c9005313060374588007ae41bc21f0e2bcfbd48f8b7a97",
    "byte_length": 4912,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/README.md"
  },
  "byte_start": 672,
  "byte_end_exclusive": 1542,
  "byte_length": 870,
  "sha256": "cb5924b32543bbf582247dd218932b9847882b870ad69c083132141a4f197863",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1940"
}

````
- Generate a rich Effect client with decoded Effect-native values, runtime schemas, preserved transformations, and `HttpApiClient`.
- Generate a zero-Effect Promise client with structural wire-oriented values, direct `fetch`, and syntax parsing without runtime structural validation.
- Keep the Promise surface domain-oriented rather than Hey API compatible: methods return unwrapped values and reject with tagged declared errors or `ClientError`.
- Return Promise streams as lazy `AsyncIterable` values and Effect streams as `Stream` values. Neither runtime reconnects automatically.
- Promise SSE parsing has no fixed frame-size ceiling, matching the absence of a ceiling in the current Effect decoder and Promise JSON transport. Incremental parsing does not guarantee bounded memory. Request cancellation or ending iteration cancels the reader and releases its lock.
````

## REUSE-118-D-03

{
  "id": "REUSE-118-D-03",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/README.md",
    "git_blob_sha": "4672df986e776957af40a5368352221d99641f3c",
    "sha256": "1c6cc62f7f134fbba4c9005313060374588007ae41bc21f0e2bcfbd48f8b7a97",
    "byte_length": 4912,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/README.md"
  },
  "byte_start": 2796,
  "byte_end_exclusive": 3014,
  "byte_length": 218,
  "sha256": "741ae30280b4c10efe55ab236fc3bfd48eb4abddd8ab6339861fc33984e7110d",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1950"
}

````
Codegen generates every endpoint in the `HttpApi` it receives. Orchestra owns the product decision by composing the exact remote API before invoking the generator; the generic package has no endpoint filtering policy.
````

## REUSE-118-D-04

{
  "id": "REUSE-118-D-04",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 3079,
  "byte_end_exclusive": 5192,
  "byte_length": 2113,
  "sha256": "64b274e7aa99bb91d8341993cfc80c6d17655346a935e311f3ae80cbdb63e19a",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1968"
}

````
    onEndpoint({ endpoint, errors, group, middleware }) {
      if (options?.omitEndpoints?.has(endpoint.name)) return
      const groupName = options?.groupNames?.[group.identifier] ?? group.identifier
      const name = `${groupName}.${endpoint.name}`
      const required = Array.from(middleware).find((item) => item.requiredForClient)
      if (required !== undefined) {
        throw new GenerationError({ reason: `Client middleware requires adapter: ${required.key}` })
      }

      const successSchemas = Array.from(endpoint.success)
      if (successSchemas.length === 0) successSchemas.push(HttpApiSchema.NoContent)
      if (successSchemas.length > 1) throw new GenerationError({ reason: `Multiple success schemas: ${name}` })

      const params = normalizeTransport(endpoint.params, "params", endpoint, name)
      const query = normalizeTransport(endpoint.query, "query", endpoint, name)
      const headers = normalizeTransport(endpoint.headers, "headers", endpoint, name)
      const sourcePayloads = Array.from(endpoint.payload.values()).flatMap(({ schemas }) => schemas)
      if (sourcePayloads.length > 1) {
        throw new GenerationError({ reason: `Multiple payload schemas: ${name}` })
      }
      const payloads = sourcePayloads.map((schema) => normalizeTransport(schema, "payload", endpoint, name)!)
      const success = normalizeTransport(successSchemas[0], "success", endpoint, name)!
      const errorSchemas = Array.from(errors).flatMap(([status, schemas]) =>
        schemas.map((schema) => ({ status, ...normalizeTransport(schema, "error", endpoint, name)! })),
      )
      const inputs = [
        ...inputFields(params?.schema, "params", name),
        ...inputFields(query?.schema, "query", name),
        ...inputFields(headers?.schema, "headers", name),
        ...payloads.flatMap((item) => inputFields(item.schema, "payload", name)),
      ]
      const names = new Set<string>()
      for (const field of inputs) {
        if (names.has(field.name)) throw new GenerationError({ reason: `Input field collision: ${field.name}` })
        names.add(field.name)
      }
````

## REUSE-118-D-05

{
  "id": "REUSE-118-D-05",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 6916,
  "byte_end_exclusive": 7035,
  "byte_length": 119,
  "sha256": "7f8d9604225a9ce387a22e04cf8b41ecbadba514be3d87c032137c4ac6e523f0",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X036:subrange"
}

````
          inputMode: inputs.length === 0 ? "none" : inputs.every((field) => field.optional) ? "optional" : "required",
````

## REUSE-118-D-06

{
  "id": "REUSE-118-D-06",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 8307,
  "byte_end_exclusive": 9027,
  "byte_length": 720,
  "sha256": "bdc34c3934a85946aa11b7357cd9004d948d193f200e2046a9324a7a7ac953af",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:2024"
}

````
  const publicNames = new Set<string>()
  for (const group of groups) {
    const endpointNames = new Set<string>()
    for (const endpoint of group.endpoints) {
      if (endpointNames.has(endpoint.operation.name)) {
        throw new GenerationError({
          reason: `Client endpoint name collision: ${group.identifier}.${endpoint.operation.name}`,
        })
      }
      endpointNames.add(endpoint.operation.name)
    }
    const names = group.endpoints[0]?.topLevel ? group.endpoints.map((item) => item.operation.name) : [group.identifier]
    for (const name of names) {
      if (publicNames.has(name)) throw new GenerationError({ reason: `Client name collision: ${name}` })
      publicNames.add(name)
    }
````

## REUSE-118-D-07

{
  "id": "REUSE-118-D-07",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 9061,
  "byte_end_exclusive": 9513,
  "byte_length": 452,
  "sha256": "bea33f12948ac280d4c95abae5181aa7b4b6e9c671af8b83301b736e7405b9f4",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X037:subrange"
}

````
export function emitEffect(contract: Contract): Output {
  const endpoint = contract.groups.flatMap((group) => group.endpoints).find((endpoint) => !endpoint.effectPortable)
  if (endpoint !== undefined) {
    throw new GenerationError({
      reason: `Effect schema requires authoritative import: ${endpoint.group}.${endpoint.endpoint.name}`,
    })
  }
  return { operations: operations(contract.groups), files: renderEffectFiles(contract.groups) }
}
````

## REUSE-118-D-08

{
  "id": "REUSE-118-D-08",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 13476,
  "byte_end_exclusive": 15061,
  "byte_length": 1585,
  "sha256": "866d221998e03b07541de867c06c11d5f947f4d2d9c15963e5eebfa4874ced12",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:2074"
}

````
function assertPromiseEndpoint(endpoint: Endpoint) {
  const name = `${endpoint.group}.${endpoint.endpoint.name}`
  const payload = endpoint.payloads[0]
  const payloadEncoding = payload === undefined ? undefined : resolveHttpApiEncoding(payload.ast)
  if (
    payload !== undefined &&
    (payloadEncoding?._tag ?? (HttpMethod.hasBody(endpoint.endpoint.method) ? "Json" : "FormUrlEncoded")) !== "Json"
  ) {
    throw new GenerationError({ reason: `Unsupported Promise payload encoding: ${name}` })
  }
  const success = endpoint.successes[0]
  const successEncoding = resolveHttpApiEncoding(success.ast)?._tag ?? "Json"
  if (isStreamSchema(success)) {
    if (
      success._tag !== "StreamSse" ||
      success.sseMode !== "data" ||
      !SchemaAST.isNever(Schema.toType(success.error).ast)
    ) {
      throw new GenerationError({ reason: `Unsupported Promise stream: ${name}` })
    }
  } else if (
    !HttpApiSchema.isNoContent(success.ast) &&
    successEncoding !== "Json" &&
    successEncoding !== "Uint8Array"
  ) {
    throw new GenerationError({ reason: `Unsupported Promise success encoding: ${name}` })
  }
  if (successEncoding === "Uint8Array") endpoint.binary = true
  for (const error of endpoint.errors) {
    if (declaredErrorFields(error.schema) === undefined) {
      throw new GenerationError({ reason: `Promise error must have a literal discriminator: ${name}` })
    }
    if ((resolveHttpApiEncoding(error.schema.ast)?._tag ?? "Json") !== "Json") {
      throw new GenerationError({ reason: `Unsupported Promise error encoding: ${name}` })
    }
  }
}
````

## REUSE-118-D-09

{
  "id": "REUSE-118-D-09",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 21002,
  "byte_end_exclusive": 21091,
  "byte_length": 89,
  "sha256": "b4b322bc1c895bc036dad25b2265f637c51c6e7fbb60db01f2e703f571431ec3",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X039:subrange"
}

````
        endpoint.payloads.length === 0 ? undefined : `body: ${part("payload") ?? "{}"}`,
````

## REUSE-118-D-10

{
  "id": "REUSE-118-D-10",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 37463,
  "byte_end_exclusive": 38885,
  "byte_length": 1422,
  "sha256": "6bc981ecc899a1ab9fc940f19f1ffaf6d815be00c35474083d3cb45f06cd2197",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:2190"
}

````
    const files = yield* Effect.tryPromise({
      try: () => formatFiles(output.files),
      catch: (error) => (error instanceof GenerationError ? error : new GenerationError({ reason: String(error) })),
    })
    const paths = new Set<string>()
    const normalizedPaths = new Set<string>()
    for (const file of files) {
      if (!isSafeOutputPath(file.path)) yield* new GenerationError({ reason: `Unsafe output path: ${file.path}` })
      const path = file.path.toLowerCase()
      if (normalizedPaths.has(path)) yield* new GenerationError({ reason: `Duplicate output path: ${file.path}` })
      normalizedPaths.add(path)
      paths.add(file.path)
    }
    const fs = yield* FileSystem.FileSystem
    yield* fs.makeDirectory(directory, { recursive: true })
    const manifest = join(directory, manifestName)
    const previous = (yield* fs.exists(manifest))
      ? yield* fs.readFileString(manifest).pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(Manifest)),
          Effect.mapError(() => new GenerationError({ reason: `Invalid generated file manifest: ${manifest}` })),
        )
      : []
    if (previous.some((path) => !isSafeOutputPath(path))) {
      yield* new GenerationError({ reason: `Invalid generated file manifest: ${manifest}` })
    }
    yield* Effect.forEach(
      previous.filter((path) => !paths.has(path)),
      (path) => fs.remove(join(directory, path), { force: true }),
````

## REUSE-118-D-11

{
  "id": "REUSE-118-D-11",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 38988,
  "byte_end_exclusive": 39841,
  "byte_length": 853,
  "sha256": "ea29fe24e1b976dd27133397a15c111b98109326faa89a4c6fc779d8481bc797",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:2223"
}

````
        fs.exists(join(directory, file.path)).pipe(
          Effect.flatMap((exists) => (exists ? fs.stat(join(directory, file.path)) : Effect.succeed(undefined))),
          Effect.flatMap((info) =>
            info?.type === "SymbolicLink"
              ? new GenerationError({ reason: `Unsafe output path: ${file.path}` })
              : Effect.void,
          ),
        ),
      { concurrency: 8, discard: true },
    )
    yield* Effect.forEach(files, (file) => fs.writeFileString(join(directory, file.path), file.content), {
      concurrency: 8,
      discard: true,
    })
    yield* fs.writeFileString(manifest, JSON.stringify(files.map((file) => file.path).sort(), null, 2) + "\n")
  })
}

function isSafeOutputPath(path: string) {
  return path !== manifestName && !isAbsolute(path) && path !== "." && path !== ".." && !/[\\/]/.test(path)
````

## REUSE-118-D-12

{
  "id": "REUSE-118-D-12",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 40349,
  "byte_end_exclusive": 41014,
  "byte_length": 665,
  "sha256": "cef26238f77e09b78cc9d97b62099931987e7dd7c7cae244757e375d39d4993a",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:2248"
}

````
function inputFields(schema: Schema.Top | undefined, source: InputField["source"], operation: string) {
  if (schema === undefined) return []
  const ast = Schema.toType(schema).ast
  if (!SchemaAST.isObjects(ast) || ast.indexSignatures.length > 0) {
    throw new GenerationError({ reason: `Input schema must be a struct: ${operation}.${source}` })
  }
  return ast.propertySignatures.map((field) => {
    if (typeof field.name !== "string") {
      throw new GenerationError({ reason: `Input field must have a string name: ${operation}.${source}` })
    }
    return {
      name: field.name,
      source,
      optional: SchemaAST.isOptional(field.type),
    }
````

## REUSE-118-D-13

{
  "id": "REUSE-118-D-13",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 48116,
  "byte_end_exclusive": 48465,
  "byte_length": 349,
  "sha256": "f62a22f753f6645945733c920212700f48665ebbb505c2f5298b879d5f85f063",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:2268"
}

````
function isDataEnvelope(schema: Schema.Top) {
  if (isStreamSchema(schema) || HttpApiSchema.isNoContent(schema.ast)) return false
  const ast = Schema.toType(schema).ast
  return (
    SchemaAST.isObjects(ast) &&
    ast.indexSignatures.length === 0 &&
    ast.propertySignatures.length === 1 &&
    ast.propertySignatures[0]?.name === "data"
  )
}
````

## REUSE-118-D-14

{
  "id": "REUSE-118-D-14",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/imported-effect.ts",
    "git_blob_sha": "31a83c34a3503ef25efc08a117d6dfb1e8e12e42",
    "sha256": "6d964ffc3b8cab09862ab6380cb096847b80f79bc01e7ace5a1bebdafcf3f0ed",
    "byte_length": 7674,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/imported-effect.ts"
  },
  "byte_start": 960,
  "byte_end_exclusive": 1615,
  "byte_length": 655,
  "sha256": "34b61603250320a97a45cb2fef6833d94ec8088d2b37ae50d35d5c009e1c9c59",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X044:subrange"
}

````
      const request = (["params", "query", "headers", "payload"] as const)
        .flatMap((source) => {
          const fields = item.input.filter((field) => field.source === source)
          // The raw client encodes declared queries and payloads even when they have no fields.
          const declared =
            source === "query" ? item.query !== undefined : source === "payload" && item.payloads.length > 0
          if (fields.length === 0 && !declared) return []
          return [
            `${source}: { ${fields.map((field) => renderInputField(field, item.operation.inputMode)).join(", ")} }`,
          ]
        })
        .join(", ")
````

## REUSE-118-D-15

{
  "id": "REUSE-118-D-15",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/effect-headers.ts",
    "git_blob_sha": "cd6db4e5b5128fe0464830b4e971b79d0cdaca5d",
    "sha256": "0f05ed0863d42e80922c9cb64d68aea03680d6e7dcef77e342b22c8b665efdd6",
    "byte_length": 2473,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/effect-headers.ts"
  },
  "byte_start": 1991,
  "byte_end_exclusive": 2473,
  "byte_length": 482,
  "sha256": "5507b533a66c8ca3c1ddff42df6c2dc3583bbb6808d6bff0d02e2d41d2e83fc4",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:2344"
}

````
export function renderInputField(
  field: { readonly name: string; readonly source: string; readonly optional?: boolean },
  inputMode: "none" | "optional" | "required",
) {
  const key = JSON.stringify(field.name)
  const value = `input${inputMode === "optional" ? "?." : ""}[${key}]`
  // Strict optional keys accept absence, not an own property whose value is undefined.
  return field.optional ? `...(${value} === undefined ? {} : { ${key}: ${value} })` : `${key}: ${value}`
}
````

## REUSE-118-D-16

{
  "id": "REUSE-118-D-16",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/layout.ts",
    "git_blob_sha": "b14d3a3f669e096c4e72d1fd2ad65ed8c483826f",
    "sha256": "5776ea12d48453e3858c455e01a927e2a55f60bf44637ee6309137ac48ba24dd",
    "byte_length": 11580,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/layout.ts"
  },
  "byte_start": 3821,
  "byte_end_exclusive": 4847,
  "byte_length": 1026,
  "sha256": "be14c3b80ef56444ee2ad3f57327b23baa6c894add619deb2e9111def4e2d1f8",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:2402"
}

````
export async function formatFile(file: Output["files"][number]) {
  const formatted = await format(file.content, {
    filepath: file.path,
    parser: "typescript",
    semi: false,
    printWidth: 120,
  })
  if (!file.boundedTypes || physicalLines(formatted) <= 400) return [{ path: file.path, content: formatted }]
  const ast: unknown = Reflect.apply(parsers.typescript.parse, undefined, [formatted, {}])
  if (!isNode(ast) || !Array.isArray(ast.body)) {
    throw new GenerationError({ reason: `Invalid bounded type layout: ${file.path}` })
  }
  const statements = ast.body.filter(isNode)
  const imports = statements.filter((node) => node.type === "ImportDeclaration")
  const declarations = statements.filter((node) => node.type !== "ImportDeclaration")
  if (
    !declarations.length ||
    declarations.some((node) => !isNode(node.declaration) || node.declaration.type !== "TSTypeAliasDeclaration")
  ) {
    throw new GenerationError({ reason: `Bounded type layout requires exported aliases: ${file.path}` })
  }
````

## REUSE-118-D-17

{
  "id": "REUSE-118-D-17",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/layout.ts",
    "git_blob_sha": "b14d3a3f669e096c4e72d1fd2ad65ed8c483826f",
    "sha256": "5776ea12d48453e3858c455e01a927e2a55f60bf44637ee6309137ac48ba24dd",
    "byte_length": 11580,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/layout.ts"
  },
  "byte_start": 6537,
  "byte_end_exclusive": 7134,
  "byte_length": 597,
  "sha256": "b26d17a78e69b1387ecbabb8a87afc6ded6f4e6bb57e7e14c3edc498f47692c7",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:2428"
}

````
  for (const node of declarations) {
    const current = parts[parts.length - 1]
    const candidate = await print(render([...current, node], provisional))
    if (physicalLines(candidate) <= 350) {
      current.push(node)
      continue
    }
    const single = await print(render([node], provisional))
    if (physicalLines(single) > 400) {
      throw new GenerationError({
        reason: `Promise declaration exceeds 400 lines: ${file.path}:${declarationName(node)}`,
      })
    }
    if (!current.length) current.push(node)
    if (current.includes(node)) continue
    parts.push([node])
````

## REUSE-120-R001

{
  "id": "REUSE-120-R001",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/sdk-next/src/orchestra.ts",
    "git_blob_sha": "f8fa48388bd094b8e139e27b0bf19bdbfde57d3f",
    "sha256": "90df48fce5236899aff1a53fc541e58735024e4a1113d5823764dcd75956a278",
    "byte_length": 6018,
    "local_source_path": "_inputs/review119-current/packages/sdk-next/src/orchestra.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 6018,
  "byte_length": 6018,
  "sha256": "90df48fce5236899aff1a53fc541e58735024e4a1113d5823764dcd75956a278",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:177"
}

````
import { Orchestra } from "@orchestra/client/effect"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Host } from "@orchestra/core/host"
import { PermissionSaved } from "@orchestra/core/permission"
import { ApplicationTools } from "@orchestra/core/tool/application-tools"
import { createEmbeddedRoutes } from "@orchestra/server/routes"
import { Principal } from "@orchestra/server/principal"
import { CapabilityOperator } from "@orchestra/core/capability/operator/index"
import { Context, Effect, Exit, Layer, Scope } from "effect"
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/unstable/http"
import { makeOperatorTransport } from "./operator-transport"
import { StorageCustody } from "./storage-custody"

export { StoreInUseError, UnsupportedStoreError } from "./storage-custody"

export type Options = {
  readonly database?: string
  readonly host?: ReadonlyArray<Host.Contribution>
}

const databaseContribution = "sdk-next-database"

export const create = Effect.fn("Orchestra.create")(function* (options?: Options) {
  const filename = options?.database ?? Database.defaultFilename
  const contributions = (options?.host ?? []).map((item) =>
    Object.freeze({
      ...item,
      replacements:
        item.replacements && Object.freeze(item.replacements.map((pair) => Object.freeze([pair[0], pair[1]] as const))),
      nodes: item.nodes && Object.freeze([...item.nodes]),
      locationNodes: item.locationNodes && Object.freeze([...item.locationNodes]),
    }),
  )
  yield* Effect.try({
    try: () => {
      Host.merge([...contributions, { id: databaseContribution }])
      if (
        contributions.some(
          (item) =>
            item.replacements?.some((pair) => pair[0].name === Database.node.name) ||
            item.nodes?.some((node) => node.name === Database.node.name),
        )
      )
        throw new Error("Host contributions may not own Database; use the database option")
    },
    catch: (cause) => new StorageCustody.UnsupportedStoreError({ filename, reason: String(cause) }),
  })
  const parent = yield* Scope.Scope
  return yield* Effect.uninterruptibleMask((restore) =>
    Effect.gen(function* () {
      const scope = yield* Scope.make()
      yield* Scope.addFinalizerExit(parent, (exit) => Scope.close(scope, exit))
      return yield* restore(
        Effect.gen(function* () {
          // Registered first, custody closes its retained handle and releases its token after every host resource.
          const custody = yield* StorageCustody.acquire(filename)
          const memoMap = yield* Layer.makeMemoMap
          const selected = Database.layerFromPath(custody.filename)
          const databaseContext = yield* Layer.buildWithMemoMap(
            filename === ":memory:" ? Layer.fresh(selected) : selected,
            memoMap,
            scope,
          )
          const database = Context.get(databaseContext, Database.Service)
          yield* custody.confirm(database)
          // Acquire memory only once: passing a fresh layer to both graphs would create two separate stores.
          const bound = Layer.succeed(Database.Service, database)
          const hosts: readonly Host.Contribution[] = Object.freeze([
            ...contributions,
            { id: databaseContribution, replacements: [[Database.node, bound]] },
          ])
          const merged = Host.merge(hosts)
          const context = yield* Layer.buildWithMemoMap(
            AppNodeBuilder.build(
              LayerNode.group([
                Database.node,
                ApplicationTools.node,
                PermissionSaved.node,
                ClaudeCodeAccount.node,
                ...merged.nodes,
              ]),
              merged.replacements,
              merged.locationNodes,
            ),
            memoMap,
            scope,
          )
          const tools = Context.get(context, ApplicationTools.Service)
          const permissions = Context.get(context, PermissionSaved.Service)
          const account = Context.get(context, ClaudeCodeAccount.Service)
          const operator = yield* CapabilityOperator.make({
            principal: Principal.account(),
            scope: { placements: "instance", actions: ["*"] },
          }).pipe(Effect.orDie)
          const web = yield* Effect.acquireRelease(
            Effect.sync(() =>
              HttpRouter.toWebHandler(
                createEmbeddedRoutes({ operator, host: hosts }).pipe(
                  HttpRouter.provideRequest(
                    Layer.mergeAll(
                      Layer.succeed(PermissionSaved.Service, permissions),
                      Layer.succeed(ClaudeCodeAccount.Service, account),
                    ),
                  ),
                  Layer.provide(HttpServer.layerServices),
                ),
                { disableLogger: true, memoMap },
              ),
            ),
            (web) => Effect.promise(web.dispose),
          )
          const transport = yield* makeOperatorTransport(web.handler, operator).pipe(Effect.orDie)
          const client = yield* Orchestra.make({ baseUrl: "http://orchestra.local", headers: transport.headers }).pipe(
            Effect.provide(FetchHttpClient.layer),
            Effect.provideService(FetchHttpClient.Fetch, transport.fetch),
          )
          return { ...client, tools: { register: tools.register } }
        }).pipe(
          Effect.provideService(Scope.Scope, scope),
          Effect.onExit((exit) => (Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void)),
        ),
      )
    }),
  )
})

export type Interface = Effect.Success<ReturnType<typeof create>>

export class Service extends Context.Service<Service, Interface>()("@orchestra/sdk-next/Orchestra") {}

export const layer = Layer.effect(Service, create())
````

## REUSE-120-R002

{
  "id": "REUSE-120-R002",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/sdk-next/src/operator-transport.ts",
    "git_blob_sha": "ef67f666b8ef7a94c270058903d1f8ecf34abbf0",
    "sha256": "66c8859b258c61ee0aa245c3758707eccc73ef3478b1b222f4865e6bfa30e768",
    "byte_length": 1926,
    "local_source_path": "_inputs/review119-current/packages/sdk-next/src/operator-transport.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1926,
  "byte_length": 1926,
  "sha256": "66c8859b258c61ee0aa245c3758707eccc73ef3478b1b222f4865e6bfa30e768",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:319"
}

````
import type { CapabilityOperatorContract } from "@orchestra/core/capability/operator/contract"
import { Effect, Exit, Semaphore } from "effect"

/** Owning host transport: bearer renewal never delegates authority to request bodies or foreign headers. */
export const makeOperatorTransport = Effect.fn("Orchestra.makeOperatorTransport")(function* (
  handler: (request: Request) => Promise<Response>, operator: CapabilityOperatorContract.Interface,
) {
  const first = yield* operator.issue({ origin: "sdk" })
  const current = { credential: first }
  const renewal = Semaphore.makeUnsafe(1)
  const fetch = Object.assign((input: RequestInfo | URL, init?: RequestInit) => Effect.runPromise(Effect.gen(function* () {
    const request = new Request(input, init)
    // Preserve explicit per-request credentials. Only our captured default is eligible for host renewal.
    if (request.headers.get("authorization") !== `Bearer ${first.bearer}`) return yield* Effect.promise(() => handler(request))
    const credential = yield* renewal.withPermit(Effect.gen(function* () {
      const authenticated = yield* operator.authenticate(current.credential.bearer).pipe(Effect.exit)
      if (Exit.isSuccess(authenticated)) return current.credential
      if (!authenticated.cause.reasons.length || !authenticated.cause.reasons.every((reason) => reason._tag === "Fail" &&
        reason.error._tag === "Capability.Failure" && reason.error.code === "authentication_required"))
        return yield* Effect.failCause(authenticated.cause)
      current.credential = yield* operator.issue({ origin: "sdk" })
      return current.credential
    }))
    request.headers.set("authorization", `Bearer ${credential.bearer}`)
    return yield* Effect.promise(() => handler(request))
  })), { preconnect: () => undefined }) satisfies typeof globalThis.fetch
  return { fetch, headers: Object.freeze({ Authorization: `Bearer ${first.bearer}` }) }
})
````

## REUSE-120-R003

{
  "id": "REUSE-120-R003",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/routes.ts",
    "git_blob_sha": "70ad073d310d48ddf01435807714645bf1650cf5",
    "sha256": "55a27e6fa89fa6972d9aac5d2b0eb9861c657968f53720e4499d8f3173a33ee3",
    "byte_length": 8332,
    "local_source_path": "_inputs/review119-current/packages/server/src/routes.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 8332,
  "byte_length": 8332,
  "sha256": "55a27e6fa89fa6972d9aac5d2b0eb9861c657968f53720e4499d8f3173a33ee3",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:355"
}

````
export type { HttpExtension } from "./http-extensions"
export { isHttpExtensionMount } from "./http-extensions"
import type { HttpExtension } from "./http-extensions"
import { httpExtensionsLayer } from "./http-extensions"
import { Database } from "@orchestra/core/database/database"
import { ActivityWorktreeRegistry } from "./activity-worktree"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { httpClient, llmClient } from "@orchestra/core/effect/app-node-platform"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { EventV2 } from "@orchestra/core/event"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { Credential } from "@orchestra/core/credential"
import { Board } from "@orchestra/core/board/board"
import { FSUtil } from "@orchestra/core/fs-util"
import { AppProcess } from "@orchestra/core/process"
import { Npm } from "@orchestra/core/npm"
import { Observability } from "@orchestra/core/observability"
import { GitCli } from "@orchestra/core/git-cli"
import { Global } from "@orchestra/core/global"
import { Installation } from "@orchestra/core/installation/service"
import { ProjectV2 } from "@orchestra/core/project"
import { Host } from "@orchestra/core/host"
import { PermissionSaved } from "@orchestra/core/permission"
import { PtyTicket } from "@orchestra/core/pty"
import { ScheduledTask } from "@orchestra/core/scheduled-task"
import { SessionRecoveryControl, SessionSubagentModels, SessionV2 } from "@orchestra/core/session"
import { SessionProcess } from "@orchestra/core/session-process"
import { MoveSession } from "@orchestra/core/control-plane/move-session"
import { TaskBackground } from "@orchestra/core/tool/task-background"
import { SessionExecution } from "@orchestra/core/session/execution"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import { SessionExecutionLocal } from "@orchestra/core/host/session-execution"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { ResearchArtifacts } from "@orchestra/core/research/artifacts"
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder, OpenApi } from "effect/unstable/httpapi"
import { Effect, Layer, Option } from "effect"
import { Api } from "./api"
import { ServerAuth } from "./auth"
import { BodyLimit } from "./body-limit"
import { corsLayer } from "./cors"
import { hostPolicyLayer } from "./host-policy"
import { handlers } from "./handlers"
import { ArtifactWorktreeProvider } from "./handlers/capability-artifacts"
import type { CapabilityArtifacts } from "@orchestra/core/capability/artifact/index"
import { authorizationLayer } from "./middleware/authorization"
import { schemaErrorLayer } from "./middleware/schema-error"
import { layer } from "./middleware/node-request-cancellation"
import { PtyEnvironment } from "@orchestra/core/host/pty-environment"
import { layer as inboxLocationLayer } from "./inbox-location"
import { layer as locationLayer } from "./location"
import { WebUi } from "./web-ui"
import { sessionLocationLayer } from "./middleware/session-location"
import { capabilityAuthorizationLayer } from "./middleware/capability-authorization"
import { ServerOperator } from "./operator"
import { ServerContentTicket } from "./capability-content-ticket"
import { ServerCapabilityVerification } from "./capability-verification"
import type { CapabilityOperatorContract } from "@orchestra/core/capability/operator/contract"
import type { CapabilityConnectionSetupContract } from "@orchestra/core/capability/connection/setup-contract"

const applicationServices = LayerNode.group([
  Database.node,
  EventV2.node,
  Observability.metricsNode,
  httpClient,
  ToolOutputStore.cleanupNode,
  ResearchArtifacts.node,
  SessionV2.node,
  SessionExecution.node,
  SessionSubagentModels.node,
  SessionRecoveryControl.node,
  SessionProcess.node,
  MoveSession.node,
  TaskBackground.node,
  ScheduledTask.node,
  ScheduledTask.daemonNode,
  PermissionSaved.node,
  PtyTicket.node,
  Credential.node,
  ClaudeCodeAccount.node,
  PtyEnvironment.node,
  LocationServiceMap.node,
  FSUtil.node,
  AppProcess.node,
  Npm.node,
  llmClient,
  GitCli.node,
  Global.node,
  ProjectV2.node,
  Installation.node,
  Board.node,
])

export interface Options {
  readonly artifact?: CapabilityArtifacts.WorktreeProvider
  readonly httpExtensions?: readonly HttpExtension[]
  readonly password?: string
  /** Product contributions the application composes (apps/cli `CliHost.contributions`); sdk-next passes none. */
  readonly host?: ReadonlyArray<Host.Contribution>
  /** Directory of the built web UI; when set, the server also serves it at `/`. */
  readonly webRoot?: string
  /** Extra origins the server answers cross-origin, besides the local and desktop ones. */
  readonly cors?: ReadonlyArray<string>
  /** Allowed HTTP hostnames; omitted leaves host admission to the embedding application. */
  readonly allowedHosts?: ReadonlyArray<string>
  /** Replaces the capability operator; tests and sdk-next embed their own. */
  readonly operator?: CapabilityOperatorContract.Interface
  /** Replaces the capability setup verifier; tests avoid vendor calls with it. */
  readonly verifier?: CapabilityConnectionSetupContract.Verifier
}

export function createRoutes(options: Options = {}) {
  return makeRoutes(
    options.password
      ? ServerAuth.Config.configLayer({ username: "orchestra", password: Option.some(options.password) })
      : ServerAuth.Config.layer,
    options,
  )
}

export function createEmbeddedRoutes(options: Pick<Options, "host" | "operator" | "verifier" | "allowedHosts" | "httpExtensions"> = {}) {
  return makeRoutes(ServerAuth.Config.configLayer({ username: "orchestra", password: Option.none() }), options)
}

function makeRoutes<AuthError, AuthServices>(
  auth: Layer.Layer<ServerAuth.Config, AuthError, AuthServices>,
  options: Omit<Options, "password">,
) {
  const merged = Host.merge(options.host ?? [])
  // Contributed global nodes add services and may not fail, so the root keeps the application services' types.
  const serviceLayer: Layer.Layer<
    LayerNode.Output<typeof applicationServices>,
    LayerNode.Error<typeof applicationServices>
  > = AppNodeBuilder.build(
    LayerNode.group([applicationServices, ...merged.nodes]),
    [[SessionExecution.node, SessionExecutionLocal.node], ...merged.replacements],
    merged.locationNodes,
  )

  const api = HttpApiBuilder.layer(Api).pipe(
    Layer.provide(handlers),
    Layer.provide(Layer.succeed(ArtifactWorktreeProvider, options.artifact)),
    Layer.provide(merged.references),
    Layer.provide(sessionLocationLayer),
    Layer.provide(inboxLocationLayer),
    Layer.provide(locationLayer),
    Layer.provide(authorizationLayer),
    Layer.provide(capabilityAuthorizationLayer),
    Layer.provide(schemaErrorLayer),
    Layer.provide(auth),
    Layer.provide(options.operator ? Layer.succeed(ServerOperator.Service, options.operator) : ServerOperator.layer),
    Layer.provide(ServerContentTicket.layer),
    Layer.provide(options.verifier ? Layer.succeed(ServerCapabilityVerification.Service, options.verifier) : ServerCapabilityVerification.layer),
    Layer.provide(ActivityWorktreeRegistry.layer()),
    Layer.provide(serviceLayer),
    // The desktop renderer (`oc://renderer`) calls a desktop-owned server cross-origin, as the earlier runtime did.
    Layer.provide(corsLayer({ cors: options.cors })),
    Layer.provide(BodyLimit.layer),
    Layer.provide(layer),
  )
  // The spec serializes every endpoint. Keep it available without building it before the listener starts.
  let documentation: HttpServerResponse.HttpServerResponse | undefined
  const openApi = HttpRouter.add("GET", "/openapi.json", Effect.sync(() =>
    documentation ??= HttpServerResponse.jsonUnsafe(OpenApi.fromApi(Api)),
  ))
  return Layer.mergeAll(api, openApi, options.webRoot ? WebUi.layer(options.webRoot) : Layer.empty).pipe(
    Layer.provide(httpExtensionsLayer(options.httpExtensions ?? [])),
    Layer.provide(hostPolicyLayer(options.allowedHosts)),
  )
}

export const routes = Layer.suspend(() => createRoutes())

export const webHandler = () =>
  HttpRouter.toWebHandler(routes.pipe(Layer.provide(HttpServer.layerServices)), { disableLogger: true })
````

## REUSE-120-R004

{
  "id": "REUSE-120-R004",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/auth.ts",
    "git_blob_sha": "c8b4c0006f2fa2b60862f03572a322a476645976",
    "sha256": "9be7a9057d6527dff6b591242913762636e95bdbb7563bed95e8ec9d031df634",
    "byte_length": 2339,
    "local_source_path": "_inputs/review119-current/packages/server/src/auth.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 2339,
  "byte_length": 2339,
  "sha256": "9be7a9057d6527dff6b591242913762636e95bdbb7563bed95e8ec9d031df634",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:538"
}

````
export * as ServerAuth from "./auth"

import { createHash, timingSafeEqual } from "node:crypto"
import { Config as EffectConfig, Context, Effect, Layer, Option, Redacted } from "effect"

export type Credentials = {
  password?: string
  username?: string
}

export type DecodedCredentials = {
  readonly username: string
  readonly password: Redacted.Redacted
}

export type Info = {
  readonly password: Option.Option<string>
  readonly username: string
}

export class Config extends Context.Service<Config, Info>()("@orchestra/ServerAuthConfig") {
  static configLayer(input: Info) {
    return Layer.succeed(this, this.of(input))
  }

  static get layer() {
    return Layer.effect(
      this,
      Effect.gen(function* () {
        return Config.of(
          yield* EffectConfig.all({
            password: EffectConfig.string("ORCHESTRA_SERVER_PASSWORD").pipe(EffectConfig.option),
            username: EffectConfig.string("ORCHESTRA_SERVER_USERNAME").pipe(EffectConfig.withDefault("orchestra")),
          }),
        )
      }),
    )
  }
}

export function required(config: Info) {
  return Option.isSome(config.password) && config.password.value !== ""
}

export function authorized(credentials: DecodedCredentials, config: Info) {
  if (Option.isNone(config.password)) return false
  // Both sides are compared even when the username is wrong, so timing does not say which half failed.
  const username = same(credentials.username, config.username)
  const password = same(Redacted.value(credentials.password), config.password.value)
  return username && password
}

// Hashing first gives timingSafeEqual equal-length inputs, so the length of the secret does not leak either.
function same(a: string, b: string) {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest())
}

export function header(credentials?: Credentials) {
  const password = credentials?.password ?? process.env.ORCHESTRA_SERVER_PASSWORD
  if (!password) return undefined

  return `Basic ${Buffer.from(`${credentials?.username ?? process.env.ORCHESTRA_SERVER_USERNAME ?? "orchestra"}:${password}`).toString("base64")}`
}

export function headers(credentials?: Credentials) {
  const authorization = header(credentials)
  if (!authorization) return undefined
  return { Authorization: authorization }
}
````

## REUSE-120-R005

{
  "id": "REUSE-120-R005",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/middleware/authorization.ts",
    "git_blob_sha": "d1624034dd309e5740a3d642357155f405f5839b",
    "sha256": "07734b4c881ba2bb586f7a6561dfd6b77be70bf56d6d5f152dfdf1c4dba1e93f",
    "byte_length": 3206,
    "local_source_path": "_inputs/review119-current/packages/server/src/middleware/authorization.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 3206,
  "byte_length": 3206,
  "sha256": "07734b4c881ba2bb586f7a6561dfd6b77be70bf56d6d5f152dfdf1c4dba1e93f",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:615"
}

````
import { ServerAuth } from "../auth"
import { UnauthorizedError } from "@orchestra/protocol/errors"
import { Authorization } from "@orchestra/protocol/middleware/authorization"
export { Authorization } from "@orchestra/protocol/middleware/authorization"
import { hasPtyConnectTicketURL } from "@orchestra/protocol/groups/pty"
import { hasCapabilityContentTicketURL } from "@orchestra/protocol/groups/capability-artifacts"
import { Effect, Encoding, Layer, Redacted } from "effect"
import { HttpEffect, HttpServerRequest, HttpServerResponse } from "effect/unstable/http"

const AUTH_TOKEN_QUERY = "auth_token"
// EventSource and WebSocket cannot set an Authorization header, so only their routes read credentials
// from the query string. Everywhere else a URL credential would leak into logs and history for nothing.
const AUTH_TOKEN_QUERY_PATH = /^\/api\/(?:event|session\/[^/]+\/event|pty\/[^/]+\/connect)$/
const WWW_AUTHENTICATE = 'Basic realm="Secure Area"'

function emptyCredential() {
  return { username: "", password: Redacted.make("") }
}

function decodeCredential(input: string) {
  return Effect.fromResult(Encoding.decodeBase64String(input)).pipe(
    Effect.match({
      onFailure: emptyCredential,
      onSuccess: (header) => {
        const separator = header.indexOf(":")
        if (separator === -1) return emptyCredential()
        return { username: header.slice(0, separator), password: Redacted.make(header.slice(separator + 1)) }
      },
    }),
  )
}

function credentialFromRequest(request: HttpServerRequest.HttpServerRequest) {
  const url = new URL(request.url, "http://localhost")
  const token = AUTH_TOKEN_QUERY_PATH.test(url.pathname) ? url.searchParams.get(AUTH_TOKEN_QUERY) : null
  if (token) return decodeCredential(token)
  const match = /^Basic\s+(.+)$/i.exec(request.headers.authorization ?? "")
  if (match) return decodeCredential(match[1])
  return Effect.succeed(emptyCredential())
}

export const authorizationLayer = Layer.effect(
  Authorization,
  Effect.gen(function* () {
    const config = yield* ServerAuth.Config
    if (!ServerAuth.required(config)) return Authorization.of((effect) => effect)
    return Authorization.of((effect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        // Browsers cannot set headers on WebSocket upgrades, so a ticketed PTY connect skips
        // credential checks here; the connect handler consumes and validates the ticket.
        const url = new URL(request.url, "http://localhost")
        if (hasPtyConnectTicketURL(url)) return yield* effect
        // Media elements cannot send headers either; the content handler verifies the HMAC ticket.
        if (hasCapabilityContentTicketURL(url)) return yield* effect
        const credential = yield* credentialFromRequest(request)
        if (ServerAuth.authorized(credential, config)) return yield* effect
        yield* HttpEffect.appendPreResponseHandler((_request, response) =>
          Effect.succeed(HttpServerResponse.setHeader(response, "www-authenticate", WWW_AUTHENTICATE)),
        )
        return yield* new UnauthorizedError({ message: "Authentication required" })
      }),
    )
  }),
)
````

## REUSE-120-R006

{
  "id": "REUSE-120-R006",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/middleware/capability-authorization.ts",
    "git_blob_sha": "ca7a6eaeef94c55cb8c4df36a7b7a89a6256b58d",
    "sha256": "437afc6342984a2cabf7cd72c01ea77c4422fb61761d1a24b2a8bf867f798c88",
    "byte_length": 4035,
    "local_source_path": "_inputs/review119-current/packages/server/src/middleware/capability-authorization.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 4035,
  "byte_length": 4035,
  "sha256": "437afc6342984a2cabf7cd72c01ea77c4422fb61761d1a24b2a8bf867f798c88",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:688"
}

````
import { randomUUID } from "node:crypto"
import { ForbiddenError, UnauthorizedError } from "@orchestra/protocol/errors"
import { CapabilityAuthorization } from "@orchestra/protocol/middleware/capability-authorization"
export { CapabilityAuthorization } from "@orchestra/protocol/middleware/capability-authorization"
import type { CapabilityOperatorContract } from "@orchestra/core/capability/operator/contract"
import { Capability } from "@orchestra/schema/capability"
import { Cause, Context, Effect, Encoding, Layer, Redacted, Result } from "effect"
import { HttpServerRequest } from "effect/unstable/http"
import { ServerAuth } from "../auth"
import { ServerOperator } from "../operator"

/** The authority this request authenticated as; content tickets bind to it so a ticket never widens access. */
export const RequestAuthority = Context.Reference<CapabilityOperatorContract.Authority | undefined>(
  "@orchestra/server/CapabilityRequestAuthority", { defaultValue: () => undefined },
)

export const capabilityAuthorizationLayer = Layer.effect(
  CapabilityAuthorization,
  Effect.gen(function* () {
    const config = yield* ServerAuth.Config
    const operator = yield* ServerOperator.Service

    return CapabilityAuthorization.of((effect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        const authority = yield* Effect.gen(function* () {
          if (ServerAuth.required(config)) {
            const credential = decodeBasic(request.headers.authorization ?? "")
            if (!credential || !ServerAuth.authorized(credential, config)) {
              return yield* new UnauthorizedError({ message: "Authentication required" })
            }
            return operator.configured
          }

          const bearer = /^Bearer ([A-Za-z0-9_-]{43})(?![\s\S])/.exec(request.headers.authorization ?? "")
          if (!bearer) return yield* new UnauthorizedError({ message: "Authentication required" })
          return yield* operator.authenticate(bearer[1])
        })

        const idempotencyKey = request.headers["idempotency-key"]
        if (idempotencyKey !== undefined && !/^[A-Za-z0-9_-]{1,128}(?![\s\S])/.test(idempotencyKey)) {
          return yield* new ForbiddenError({ message: "Request denied" })
        }

        // Only Core's private request frame carries authority. Caller-supplied IDs are not grants.
        return yield* operator.withRequest(authority, { requestID: randomUUID(), idempotencyKey },
          Effect.provideService(effect, RequestAuthority, authority))
      }).pipe(
        // Keep every defect, interrupt and failure annotation, including mixed lifecycle causes.
        Effect.catchCause((cause) =>
          Effect.failCause(
            Cause.fromReasons(
              cause.reasons.flatMap((reason) => {
                if (reason._tag !== "Fail") return [reason]
                return Cause.fail(
                  reason.error instanceof Capability.Failure ? capabilityError(reason.error) : reason.error,
                ).reasons.map((next) => next.annotate(Context.makeUnsafe(new Map(reason.annotations))))
              }),
            ),
          ),
        ),
      ),
    )
  }),
)

function decodeBasic(header: string) {
  const match = /^Basic ([A-Za-z0-9+/]+={0,2})(?![\s\S])/i.exec(header)
  if (!match) return undefined
  const decoded = Encoding.decodeBase64String(match[1])
  if (Result.isFailure(decoded) || Encoding.encodeBase64(decoded.success) !== match[1]) return undefined
  const separator = decoded.success.indexOf(":")
  if (separator === -1) return undefined
  return {
    username: decoded.success.slice(0, separator),
    password: Redacted.make(decoded.success.slice(separator + 1)),
  }
}

export function capabilityError(error: Capability.Failure) {
  if (error.code === "authentication_required" || error.code === "authentication_revoked") {
    return new UnauthorizedError({ message: "Authentication required" })
  }
  return new ForbiddenError({ message: "Request denied" })
}
````

## REUSE-120-R007

{
  "id": "REUSE-120-R007",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/api.ts",
    "git_blob_sha": "6cc658a87209de58667cd4ddf897134305646751",
    "sha256": "707ce39fb210ff5f9a9bfae826685a82cbe0412c2d22e1ef4859a691ca80fe02",
    "byte_length": 8652,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/api.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 3267,
  "byte_length": 3267,
  "sha256": "d41210eef5c0af8001f9a842c95dad09e5122cb08f1e6c55f67eaaa858b6dc31",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:781"
}

````
import { Context } from "effect"
import { HttpApi, HttpApiGroup, HttpApiMiddleware, OpenApi } from "effect/unstable/httpapi"
import { SchemaErrorMiddleware } from "./middleware/schema-error"
import { MessageGroup } from "./groups/message"
import { ModelGroup } from "./groups/model"
import { ProviderGroup } from "./groups/provider"
import { makeSessionGroup } from "./groups/session"
import { makePermissionGroup } from "./groups/permission"
import { makeFileSystemGroup } from "./groups/fs"
import { VcsGroup } from "./groups/vcs"
import { CommandGroup } from "./groups/command"
import { McpGroup } from "./groups/mcp"
import { LspGroup } from "./groups/lsp"
import { FormatterGroup } from "./groups/formatter"
import { SkillGroup } from "./groups/skill"
import { BehaviorGroup } from "./groups/behavior"
import { EventGroup, makeEventGroup } from "./groups/event"
import type { Definition } from "@orchestra/schema/event"
import { AgentGroup } from "./groups/agent"
import { HealthGroup } from "./groups/health"
import { ActivityGroup } from "./groups/activity"
import { InstallationGroup } from "./groups/installation"
import { PtyGroup } from "./groups/pty"
import { makeQuestionGroup } from "./groups/question"
import { ReferenceGroup } from "./groups/reference"
import { Authorization } from "./middleware/authorization"
import { LocationGroup } from "./groups/location"
import { IntegrationGroup } from "./groups/integration"
import { CredentialGroup } from "./groups/credential"
import { ProjectCopyGroup } from "./groups/project-copy"
import { ProjectGroup } from "./groups/project"
import { LeanGroup } from "./groups/lean"
import { RagStudioGroup } from "./groups/rag-studio"
import { AtlasGroup } from "./groups/atlas"
import { ConfigGroup } from "./groups/config"
import { TrustGroup } from "./groups/trust"
import { BoardGroup } from "./groups/board"
import { RelayDocumentGroup, RelayPublishGroup } from "./groups/relay-document"
import { RelayHookGroup } from "./groups/relay-hook"
import { RelayRunGroup } from "./groups/relay-run"
import { GuardrailGroup } from "./groups/guardrail"
import { InboxGroup } from "./groups/inbox"
import { MeetingGroup } from "./groups/meeting"
import { PullRequestGroup } from "./groups/pull-request"
import { ScheduleGroup } from "./groups/schedule"
import { makeResearchArtifactGroup } from "./groups/research-artifact"
import { ActionsBindingGroup } from "./groups/actions-binding"
import { ActionsOperationGroup } from "./groups/actions-operation"
import { ActionsWorkflowGroup } from "./groups/actions-workflow"
import { ActionsRunGroup } from "./groups/actions-run"
import { ActionsJobGroup } from "./groups/actions-job"
import { ActionsPipelineGroup } from "./groups/actions-pipeline"
import { ActionsResourceGroup } from "./groups/actions-resource"
import { ActionsSourceGroup } from "./groups/actions-source"
import { ActionsTransferGroup } from "./groups/actions-transfer"
import { makeCapabilityOperatorGroup } from "./groups/capability-operator"
import { makeCapabilityConnectionsGroup } from "./groups/capability-connections"
import { CapabilityContentGroup, makeCapabilityArtifactsGroup } from "./groups/capability-artifacts"
import { makeCapabilitySchedulesGroup } from "./groups/capability-schedules"
````

## REUSE-120-R008

{
  "id": "REUSE-120-R008",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/contract.ts",
    "git_blob_sha": "d7bbcd221a31238cdd8fcbba354d608fb68a81a2",
    "sha256": "e2958c1aa94eedc1ca06cdcb572d2854f8d8bd6cbf0ae8fa13c474948ebfcb18",
    "byte_length": 4957,
    "local_source_path": "_inputs/review118-current/packages/client/src/contract.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 204,
  "byte_length": 204,
  "sha256": "eaeb46d954064de76f831febb8e34e496a5a7ff5e18d9a77619728647ffeaab1",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:848"
}

````
import { makeDefaultApi } from "@orchestra/protocol/api"
import { InvalidRequestError, SessionNotFoundError } from "@orchestra/protocol/errors"
import { HttpApiMiddleware } from "effect/unstable/httpapi"
````

## REUSE-120-R009

{
  "id": "REUSE-120-R009",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/contract.ts",
    "git_blob_sha": "d7bbcd221a31238cdd8fcbba354d608fb68a81a2",
    "sha256": "e2958c1aa94eedc1ca06cdcb572d2854f8d8bd6cbf0ae8fa13c474948ebfcb18",
    "byte_length": 4957,
    "local_source_path": "_inputs/review118-current/packages/client/src/contract.ts"
  },
  "byte_start": 953,
  "byte_end_exclusive": 4662,
  "byte_length": 3709,
  "sha256": "5afd52d0be88169f485ca89ed347d02e23985d27eb610db2be8043542da38f46",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:859"
}

````
export const groupNames = {
  "server.health": "health",
  "server.activity": "activity",
  "server.installation": "installation",
  "server.location": "location",
  "server.agent": "agents",
  "server.session": "sessions",
  "server.research": "research",
  "server.message": "messages",
  "server.model": "models",
  "server.provider": "providers",
  "server.integration": "integrations",
  "server.credential": "credentials",
  "server.permission": "permissions",
  "server.fs": "files",
  "server.vcs": "vcs",
  "server.command": "commands",
  "server.mcp": "mcp",
  "server.skill": "skills",
  "server.behavior": "behaviors",
  "server.event": "events",
  "server.pty": "ptys",
  "server.question": "questions",
  "server.reference": "references",
  "server.projectCopy": "projectCopies",
  "server.project": "projects",
  "server.lean": "lean",
  "server.ragStudio": "ragStudio",
  "server.atlas": "atlas",
  "server.config": "config",
  "server.trust": "server.trust",
  "server.relay.document": "relayDocuments",
  "server.relay.publish": "relayPublish",
  "server.relay.hook": "relayHooks",
  "server.relay.run": "relayRuns",
  "server.pullRequest": "pullRequests",
  "server.guardrail": "guardrail",
  "server.meeting": "meeting",
  "server.schedule": "schedules",
  "server.actionsBinding": "actionsBindings",
  "server.actionsOperation": "actionsOperations",
  "server.actionsWorkflow": "actionsWorkflows",
  "server.actionsRun": "actionsRuns",
  "server.actionsJob": "actionsJobs",
  "server.actionsPipeline": "actionsPipelines",
  "server.actionsResource": "actionsResources",
  "server.actionsTransfer": "actionsTransfers",
  "server.actionsSource": "actionsSource",
  "server.lsp": "server.lsp",
  "server.formatter": "server.formatter",
  "server.board": "server.board",
  "server.capability.operator": "operator",
  "server.capability.connections": "connections",
  "server.capability.artifacts": "artifacts",
  "server.capability.schedules": "capabilitySchedules",
  "server.inbox": "server.inbox",
} as const

export const endpointNames = {
  "capability.connection.connect": "connect",
  "capability.target.get": "getTarget",
  "capability.binding.list": "bindings",
  "capability.connection.targets": "targets",
  "capability.target.create": "createTarget",
  "capability.target.retarget": "retargetTarget",
  "capability.target.remove": "removeTarget",
  "capability.binding.put": "bind",
  "capability.binding.remove": "unbind",
  "agent.file.get": "getFile",
  "agent.file.update": "updateFile",
  "session.messages": "list",
  "integration.connect.key": "connectKey",
  "integration.connect.oauth": "connectOauth",
  "integration.oauth.status": "oauthStatus",
  "integration.oauth.complete": "oauthComplete",
  "integration.oauth.cancel": "oauthCancel",
  "integration.attempt.status": "attemptStatus",
  "integration.attempt.complete": "attemptComplete",
  "integration.attempt.cancel": "attemptCancel",
  "integration.disconnect": "disconnect",
  "provider.claudeCode.account": "claudeCodeAccount",
  "provider.claudeCode.login": "claudeCodeLogin",
  "provider.claudeCode.loginCode": "claudeCodeLoginCode",
  "mcp.config": "config",
  "mcp.tools": "tools",
  "mcp.resource.catalog": "resources",
  "mcp.auth.start": "authStart",
  "mcp.auth.callback": "authCallback",
  "mcp.auth.remove": "authRemove",
  "permission.request.list": "listRequests",
  "permission.saved.list": "listSaved",
  "permission.saved.remove": "removeSaved",
  "question.request.list": "listRequests",
  "relay.document.export": "definition",
  "relay.scope.list": "listScopes",
  "relay.scope.create": "createScope",
  "relay.scope.update": "updateScope",
  "relay.scope.remove": "removeScope",
} as const

````

## REUSE-120-R010

{
  "id": "REUSE-120-R010",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/script/build.ts",
    "git_blob_sha": "4daee9edf2f7833481d3215924016725d215c75f",
    "sha256": "77949cc8782c8fdde80bc80f491b3c56cd69905579e8086ccfed7acd7d66d1fd",
    "byte_length": 1758,
    "local_source_path": "_inputs/review118-current/packages/client/script/build.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 303,
  "byte_length": 303,
  "sha256": "16b6ae4d28b4928506c7d30a7f12864ced44a983bdbf22498b21c78c0f2f6390",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:967"
}

````
import { NodeFileSystem } from "@effect/platform-node"
import { compile, emitEffectImported, emitPromise, write } from "@orchestra/httpapi-codegen"
import { ClientApi, endpointNames, groupNames, omitEndpoints } from "../src/contract"
import { Effect } from "effect"
import { fileURLToPath } from "url"

````

## REUSE-120-R011

{
  "id": "REUSE-120-R011",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/handlers.ts",
    "git_blob_sha": "67bbf04d74adb856a24eb98910ad7920e9443b0b",
    "sha256": "0557a3b734153d853e8da2c1a95a6d3cd416bdaad73871746db3ca3cd73a4317",
    "byte_length": 4354,
    "local_source_path": "_inputs/review118-current/packages/server/src/handlers.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 4354,
  "byte_length": 4354,
  "sha256": "0557a3b734153d853e8da2c1a95a6d3cd416bdaad73871746db3ca3cd73a4317",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:981"
}

````
import { Layer } from "effect"
import { MessageHandler } from "./handlers/message"
import { ModelHandler } from "./handlers/model"
import { ProviderHandler } from "./handlers/provider"
import { SessionHandler } from "./handlers/session"
import { PermissionHandler } from "./handlers/permission"
import { FileSystemHandler } from "./handlers/fs"
import { VcsHandler } from "./handlers/vcs"
import { CommandHandler } from "./handlers/command"
import { McpHandler } from "./handlers/mcp"
import { LspHandler } from "./handlers/lsp"
import { FormatterHandler } from "./handlers/formatter"
import { SkillHandler } from "./handlers/skill"
import { BehaviorHandler } from "./handlers/behavior"
import { EventHandler } from "./handlers/event"
import { AgentHandler } from "./handlers/agent"
import { HealthHandler } from "./handlers/health"
import { ActivityHandler } from "./handlers/activity"
import { InstallationHandler } from "./handlers/installation"
import { PtyHandler } from "./handlers/pty"
import { QuestionHandler } from "./handlers/question"
import { ReferenceHandler } from "./handlers/reference"
import { LocationHandler } from "./handlers/location"
import { IntegrationHandler } from "./handlers/integration"
import { CredentialHandler } from "./handlers/credential"
import { ProjectCopyHandler } from "./handlers/project-copy"
import { ProjectHandler } from "./handlers/project"
import { LeanHandler } from "./handlers/lean"
import { RagStudioHandler } from "./handlers/rag-studio"
import { AtlasHandler } from "./handlers/atlas"
import { ConfigHandler } from "./handlers/config"
import { TrustHandler } from "./handlers/trust"
import { BoardHandler } from "./handlers/board"
import { RelayDocumentHandler, RelayPublishHandler } from "./handlers/relay-document"
import { RelayHookHandler } from "./handlers/relay-hook"
import { RelayRunHandler } from "./handlers/relay-run"
import { GuardrailHandler } from "./handlers/guardrail"
import { InboxHandler } from "./handlers/inbox"
import { MeetingHandler } from "./handlers/meeting"
import { PullRequestHandler } from "./handlers/pull-request"
import { ScheduleHandler } from "./handlers/schedule"
import { ResearchArtifactHandler } from "./handlers/research-artifact"
import { ActionsBindingHandler } from "./handlers/actions-binding"
import { ActionsOperationHandler } from "./handlers/actions-operation"
import { ActionsWorkflowHandler } from "./handlers/actions-workflow"
import { ActionsRunHandler } from "./handlers/actions-run"
import { ActionsJobHandler } from "./handlers/actions-job"
import { ActionsPipelineHandler } from "./handlers/actions-pipeline"
import { ActionsResourceHandler } from "./handlers/actions-resource"
import { ActionsSourceHandler } from "./handlers/actions-source"
import { ActionsTransferHandler } from "./handlers/actions-transfer"
import { CapabilityOperatorHandler } from "./handlers/capability-operator"
import { CapabilityConnectionsHandler } from "./handlers/capability-connections"
import { CapabilityArtifactsHandler, CapabilityContentHandler } from "./handlers/capability-artifacts"
import { CapabilitySchedulesHandler } from "./handlers/capability-schedules"

export const handlers = Layer.mergeAll(
  HealthHandler,
  ActivityHandler,
  InstallationHandler,
  LocationHandler,
  AgentHandler,
  SessionHandler,
  MessageHandler,
  ModelHandler,
  ProviderHandler,
  IntegrationHandler,
  CredentialHandler,
  PermissionHandler,
  FileSystemHandler,
  VcsHandler,
  CommandHandler,
  McpHandler,
  LspHandler,
  FormatterHandler,
  SkillHandler,
  BehaviorHandler,
  EventHandler,
  PtyHandler,
  QuestionHandler,
  ReferenceHandler,
  ProjectCopyHandler,
  ProjectHandler,
  LeanHandler,
  RagStudioHandler,
  AtlasHandler,
  ConfigHandler,
  TrustHandler,
  BoardHandler,
  RelayDocumentHandler,
  RelayPublishHandler,
  RelayHookHandler,
  RelayRunHandler,
  PullRequestHandler,
  GuardrailHandler,
  MeetingHandler,
  InboxHandler,
  ScheduleHandler,
  ResearchArtifactHandler,
  ActionsBindingHandler,
  ActionsOperationHandler,
  ActionsWorkflowHandler,
  ActionsRunHandler,
  ActionsJobHandler,
  ActionsPipelineHandler,
  ActionsResourceHandler,
  ActionsSourceHandler,
  ActionsTransferHandler,
  CapabilityOperatorHandler,
  CapabilityConnectionsHandler,
  CapabilityArtifactsHandler,
  CapabilitySchedulesHandler,
  CapabilityContentHandler,
)
````

## REUSE-120-R012

{
  "id": "REUSE-120-R012",
  "kind": "PREVIOUSLY_DELIVERED_DERIVED_DIFF_OF_LITERAL_RANGES",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/server/package.json",
    "git_blob_sha": "1e2d83907eaac06d0da1571ac7ceab9f528102b7",
    "sha256": "4661bb16ff40856fa0320ed8cd54ba9b8b75ea84fdd93741360e94e279f6f860",
    "byte_length": 2394,
    "local_source_path": "_work/review120-capture/old-server-package.source"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/package.json",
    "git_blob_sha": "24d03614559dd2592d2aeca8f948df3becd38410",
    "sha256": "d53ee1e4d2fd49d83e6d24a7810b58db8573426d5d3a8bc954c09fc149d79495",
    "byte_length": 2550,
    "local_source_path": "_inputs/review118-current/packages/server/package.json"
  },
  "old_byte_start": 187,
  "old_byte_end_exclusive": 1380,
  "new_byte_start": 187,
  "new_byte_end_exclusive": 1496,
  "byte_length": 687,
  "sha256": "60b6b0a02ad65801b5e77abeb84c5d0053bede7ae25e464e8d93569882af2882",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1105"
}

````
--- S120-012:X012
+++ S120-013:X013
@@ -1,4 +1,5 @@
 {
+    "./activity-private-channel": "./src/activity-private-channel.ts",
     "./api": "./src/api.ts",
     "./auth": "./src/auth.ts",
     "./capability-content-ticket": "./src/capability-content-ticket.ts",
@@ -13,6 +14,7 @@
     "./middleware/capability-authorization": "./src/middleware/capability-authorization.ts",
     "./middleware/schema-error": "./src/middleware/schema-error.ts",
     "./middleware/session-location": "./src/middleware/session-location.ts",
+    "./node-server": "./src/node-server.ts",
     "./operator": "./src/operator.ts",
     "./principal": "./src/principal.ts",
     "./routes": "./src/routes.ts",
````

## REUSE-120-R013

{
  "id": "REUSE-120-R013",
  "kind": "PREVIOUSLY_DELIVERED_DERIVED_DIFF_OF_LITERAL_RANGES",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/schema/package.json",
    "git_blob_sha": "ecf66e31d4fe2d72b2e503a978cedaf09db0080f",
    "sha256": "63f02646858a7b22f4f7928d0fd3552db7b6b100f63ed5337bb18096a9ecd74d",
    "byte_length": 5502,
    "local_source_path": "_work/review120-capture/old-schema-package.source"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/package.json",
    "git_blob_sha": "d33f9ca6cebf6ebc635cdbcd1995f55c02fba73d",
    "sha256": "08ec98cc44da4c884d4a20a806dcc4b396fec6e97f1fd28c37557fc4b2af8c80",
    "byte_length": 6860,
    "local_source_path": "_inputs/review118-current/packages/schema/package.json"
  },
  "old_byte_start": 163,
  "old_byte_end_exclusive": 5160,
  "new_byte_start": 163,
  "new_byte_end_exclusive": 6518,
  "byte_length": 3841,
  "sha256": "9d66ade7e4f9ece929c724706105f62444e29e406d10243ad8a40621aa980a35",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1131"
}

````
--- S120-014:X014
+++ S120-015:X015
@@ -1,4 +1,15 @@
 {
+    "./activity-monitor": "./src/activity-monitor.ts",
+    "./activity-freeze": "./src/activity-freeze.ts",
+    "./activity-empty": "./src/activity-empty.ts",
+    "./activity-arm": "./src/activity-arm.ts",
+    "./activity-apply": "./src/activity-apply.ts",
+    "./activity-restore": "./src/activity-restore.ts",
+    "./activity-move": "./src/activity-move.ts",
+    "./activity-stop": "./src/activity-stop.ts",
+    "./activity-attestation": "./src/activity-attestation.ts",
+    "./activity-private-channel": "./src/activity-private-channel.ts",
+    "./activity-stop-query": "./src/activity-stop-query.ts",
     ".": "./src/index.ts",
     "./actions": "./src/actions.ts",
     "./actions/command": "./src/actions/command.ts",
@@ -10,11 +21,14 @@
     "./agent": "./src/agent.ts",
     "./agent-file": "./src/agent-file.ts",
     "./atlas-knowledge": "./src/atlas-knowledge.ts",
+    "./atlas-query": "./src/atlas-query.ts",
+    "./atlas-read": "./src/atlas-read.ts",
     "./atlas-review": "./src/atlas-review.ts",
     "./atlas-screen": "./src/atlas-screen.ts",
     "./atlas-setup": "./src/atlas-setup.ts",
     "./behavior": "./src/behavior.ts",
     "./board": "./src/board.ts",
+    "./board-execution": "./src/board-execution.ts",
     "./board-queue": "./src/board-queue.ts",
     "./capability": "./src/capability.ts",
     "./catalog": "./src/catalog.ts",
@@ -30,6 +44,7 @@
     "./file-diff": "./src/file-diff.ts",
     "./filesystem": "./src/filesystem.ts",
     "./filesystem-watcher": "./src/filesystem-watcher.ts",
+    "./formatter": "./src/formatter.ts",
     "./hook-glob": "./src/hook-glob.ts",
     "./hook-match": "./src/hook-match.ts",
     "./ide-event": "./src/ide-event.ts",
@@ -47,9 +62,12 @@
     "./lsp-event": "./src/lsp-event.ts",
     "./maestro-context": "./src/maestro-context.ts",
     "./maestro-event": "./src/maestro-event.ts",
+    "./maestro-review": "./src/maestro-review.ts",
+    "./maestro-tool-result": "./src/maestro-tool-result.ts",
     "./mcp": "./src/mcp.ts",
     "./mcp-event": "./src/mcp-event.ts",
     "./model": "./src/model.ts",
+    "./model-execution": "./src/model-execution.ts",
     "./models-dev": "./src/models-dev.ts",
     "./permission": "./src/permission.ts",
     "./permission-saved": "./src/permission-saved.ts",
@@ -64,6 +82,7 @@
     "./provider": "./src/provider.ts",
     "./pty": "./src/pty.ts",
     "./pty-ticket": "./src/pty-ticket.ts",
+    "./inbox": "./src/inbox.ts",
     "./guardrail": "./src/guardrail.ts",
     "./meeting": "./src/meeting.ts",
     "./pull-request": "./src/pull-request.ts",
@@ -80,10 +99,12 @@
     "./research": "./src/research.ts",
     "./research-event": "./src/research-event.ts",
     "./revert": "./src/revert.ts",
+    "./review-precision-event": "./src/review-precision-event.ts",
     "./scheduled-task": "./src/scheduled-task.ts",
     "./schema": "./src/schema.ts",
     "./server-event": "./src/server-event.ts",
     "./session": "./src/session.ts",
+    "./session-recovery": "./src/session-recovery.ts",
     "./session-compaction-event": "./src/session-compaction-event.ts",
     "./session-delivery": "./src/session-delivery.ts",
     "./session-event": "./src/session-event.ts",
@@ -107,5 +128,10 @@
     "./capability-management": "./src/capability-management.ts",
     "./capability-schedule-management": "./src/capability-schedule-management.ts",
     "./capability-setup": "./src/capability-setup.ts",
-    "./lsp": "./src/lsp.ts"
+    "./lsp": "./src/lsp.ts",
+    "./atlas-workspace": "./src/atlas-workspace.ts",
+    "./atlas-host": "./src/atlas-host.ts",
+    "./atlas-impact": "./src/atlas-impact.ts",
+    "./atlas-narrative": "./src/atlas-narrative.ts",
+    "./atlas-screen-map": "./src/atlas-screen-map.ts"
   }
\ No newline at end of file
````

## REUSE-120-R014

{
  "id": "REUSE-120-R014",
  "kind": "PREVIOUSLY_DELIVERED_DERIVED_DIFF_OF_LITERAL_RANGES",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/protocol/package.json",
    "git_blob_sha": "517e462e6c645c726c26b9027d03ee55d6bc2dfc",
    "sha256": "5a4ebf20d2a3b35324cb757d4cf5e7c4dc007d468c27a983bb76d992b2bafb7d",
    "byte_length": 3739,
    "local_source_path": "_work/review120-capture/old-protocol-package.source"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/package.json",
    "git_blob_sha": "3cc21997dfb0b33d011af7c7da765363ccd2bd44",
    "sha256": "d90987e0a8bb7c3c4f25edbaf9aee05f1d115cd2bdb0d70851d4432095886d81",
    "byte_length": 3951,
    "local_source_path": "_inputs/review118-current/packages/protocol/package.json"
  },
  "old_byte_start": 165,
  "old_byte_end_exclusive": 3357,
  "new_byte_start": 165,
  "new_byte_end_exclusive": 3569,
  "byte_length": 1137,
  "sha256": "537a9773fc3b4bd1ac1399303ee02cb7112a37bc24337cb76f07037e6f68e956",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1229"
}

````
--- S120-016:X016
+++ S120-017:X017
@@ -1,4 +1,5 @@
 {
+    "./groups/activity": "./src/groups/activity.ts",
     "./api": "./src/api.ts",
     "./errors": "./src/errors.ts",
     "./groups/actions-binding": "./src/groups/actions-binding.ts",
@@ -18,6 +19,7 @@
     "./groups/command": "./src/groups/command.ts",
     "./groups/credential": "./src/groups/credential.ts",
     "./groups/event": "./src/groups/event.ts",
+    "./groups/formatter": "./src/groups/formatter.ts",
     "./groups/fs": "./src/groups/fs.ts",
     "./groups/health": "./src/groups/health.ts",
     "./groups/installation": "./src/groups/installation.ts",
@@ -35,7 +37,9 @@
     "./groups/project-copy": "./src/groups/project-copy.ts",
     "./groups/provider": "./src/groups/provider.ts",
     "./groups/pty": "./src/groups/pty.ts",
+    "./groups/rag-studio": "./src/groups/rag-studio.ts",
     "./groups/guardrail": "./src/groups/guardrail.ts",
+    "./groups/inbox": "./src/groups/inbox.ts",
     "./groups/meeting": "./src/groups/meeting.ts",
     "./groups/pull-request": "./src/groups/pull-request.ts",
     "./groups/question": "./src/groups/question.ts",
````

## REUSE-120-R015

{
  "id": "REUSE-120-R015",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/schema/src/model.ts",
    "git_blob_sha": "10fa175e247bfcbaa968e41fd7d61bd57945896a",
    "sha256": "cd7717a4699cb24ce617f66352e77981281d0ff1af2b0f52dac8bbfd6d150e84",
    "byte_length": 3005,
    "local_source_path": "_work/review120-capture/old-schema-model.source"
  },
  "byte_start": 0,
  "byte_end_exclusive": 3005,
  "byte_length": 3005,
  "sha256": "cd7717a4699cb24ce617f66352e77981281d0ff1af2b0f52dac8bbfd6d150e84",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1265"
}

````
export * as Model from "./model"

import { Schema } from "effect"
import { optional } from "./schema"
import { Provider } from "./provider"
import { statics } from "./schema"

export const ID = Schema.String.pipe(Schema.brand("ModelV2.ID"))
export type ID = typeof ID.Type

export const VariantID = Schema.String.pipe(Schema.brand("VariantID"))
export type VariantID = typeof VariantID.Type

export const Ref = Schema.Struct({
  id: ID,
  providerID: Provider.ID,
  variant: VariantID.pipe(optional),
}).annotate({ identifier: "Model.Ref" })
export interface Ref extends Schema.Schema.Type<typeof Ref> {}

export const Family = Schema.String.pipe(Schema.brand("Family"))
export type Family = typeof Family.Type

export interface Capabilities extends Schema.Schema.Type<typeof Capabilities> {}
export const Capabilities = Schema.Struct({
  tools: Schema.Boolean,
  input: Schema.Array(Schema.String),
  output: Schema.Array(Schema.String),
}).annotate({ identifier: "Model.Capabilities" })

export interface Cost extends Schema.Schema.Type<typeof Cost> {}
export const Cost = Schema.Struct({
  tier: Schema.Struct({
    type: Schema.Literal("context"),
    size: Schema.Int,
  }).pipe(optional),
  input: Schema.Finite,
  output: Schema.Finite,
  cache: Schema.Struct({
    read: Schema.Finite,
    write: Schema.Finite,
  }),
}).annotate({ identifier: "Model.Cost" })

export const Api = Schema.Union([
  Schema.Struct({
    id: ID,
    ...Provider.AISDK.fields,
  }),
  Schema.Struct({
    id: ID,
    ...Provider.Native.fields,
  }),
])
  .pipe(Schema.toTaggedUnion("type"))
  .annotate({ identifier: "Model.Api" })
export type Api = typeof Api.Type

export interface Info extends Schema.Schema.Type<typeof Info> {}
export const Info = Schema.Struct({
  id: ID,
  providerID: Provider.ID,
  family: Family.pipe(optional),
  name: Schema.String,
  api: Api,
  capabilities: Capabilities,
  request: Schema.Struct({
    ...Provider.Request.fields,
    variant: Schema.String.pipe(optional),
  }),
  variants: Schema.Struct({
    id: VariantID,
    ...Provider.Request.fields,
  }).pipe(Schema.Array),
  time: Schema.Struct({
    released: Schema.Finite,
  }),
  cost: Schema.Array(Cost),
  status: Schema.Literals(["alpha", "beta", "deprecated", "active"]),
  enabled: Schema.Boolean,
  limit: Schema.Struct({
    context: Schema.Int,
    input: Schema.Int.pipe(optional),
    output: Schema.Int,
  }),
})
  .annotate({ identifier: "ModelV2.Info" })
  .pipe(
    statics((schema) => ({
      empty: (providerID: Provider.ID, modelID: ID) =>
        schema.make({
          id: modelID,
          providerID,
          name: modelID,
          api: { id: modelID, type: "native", settings: {} },
          capabilities: { tools: false, input: [], output: [] },
          request: { headers: {}, body: {} },
          variants: [],
          time: { released: 0 },
          cost: [],
          status: "active",
          enabled: true,
          limit: { context: 0, output: 0 },
        }),
    })),
  )
````

## REUSE-120-R016

{
  "id": "REUSE-120-R016",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/src/schema.ts",
    "git_blob_sha": "d19a39b9708cfcaeedc1d7c62503afbadfee5dd7",
    "sha256": "a7cdac1ae9d21d9d71a3783a730ca29bc8fbe769d01479a19101a81eec2bb447",
    "byte_length": 1234,
    "local_source_path": "_work/review120-capture/current-schema-schema.source"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1234,
  "byte_length": 1234,
  "sha256": "a7cdac1ae9d21d9d71a3783a730ca29bc8fbe769d01479a19101a81eec2bb447",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1379"
}

````
import { DateTime, Option, Schema, SchemaGetter } from "effect"

export const PositiveInt = Schema.Int.check(Schema.isGreaterThan(0))
export const NonNegativeInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

export const RelativePath = Schema.String.pipe(Schema.brand("RelativePath"))
export type RelativePath = typeof RelativePath.Type

export const AbsolutePath = Schema.String.pipe(Schema.brand("AbsolutePath"))
export type AbsolutePath = typeof AbsolutePath.Type

export const optional = <S extends Schema.Top>(schema: S) =>
  Schema.optionalKey(schema).pipe(
    Schema.decodeTo(Schema.optional(Schema.toType(schema)), {
      decode: SchemaGetter.passthrough({ strict: false }),
      encode: SchemaGetter.transformOptional(Option.filter((value) => value !== undefined)),
    }),
  )

export const statics =
  <S extends object, M extends Record<string, unknown>>(methods: (schema: S) => M) =>
  (schema: S): S & M =>
    Object.assign(schema, methods(schema))

export const DateTimeUtcFromMillis = Schema.Finite.pipe(
  Schema.decodeTo(Schema.DateTimeUtc, {
    decode: SchemaGetter.transform((value) => DateTime.makeUnsafe(value)),
    encode: SchemaGetter.transform((value) => DateTime.toEpochMillis(value)),
  }),
)
````

## REUSE-120-R017

{
  "id": "REUSE-120-R017",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/src/session.ts",
    "git_blob_sha": "8319d3369ebf6ac5952dd390b3ff8844e995b280",
    "sha256": "79fb348dc00ce9e06fc01fb595df8c05730bb3cbdd604b55c7b57e6d8321cdfa",
    "byte_length": 1672,
    "local_source_path": "_work/review120-capture/current-schema-session.source"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1672,
  "byte_length": 1672,
  "sha256": "79fb348dc00ce9e06fc01fb595df8c05730bb3cbdd604b55c7b57e6d8321cdfa",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts",
    "s1.api.session-contract"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1419"
}

````
export * as Session from "./session"

import { Schema } from "effect"
import { Agent } from "./agent"
import { Location } from "./location"
import { Model } from "./model"
import { Project } from "./project"
import { DateTimeUtcFromMillis, optional, RelativePath } from "./schema"
import { SessionEvent } from "./session-event"
import { SessionID } from "./session-id"
import { Revert } from "./revert"
import { SessionSubagentModels } from "./session-subagent-models"

export const ID = SessionID
export type ID = SessionID

export const Event = SessionEvent

export interface Info extends Schema.Schema.Type<typeof Info> {}
export const Info = Schema.Struct({
  id: ID,
  parentID: ID.pipe(optional),
  projectID: Project.ID,
  agent: Agent.ID.pipe(optional),
  model: Model.Ref.pipe(optional),
  subagentModels: SessionSubagentModels.Policy.pipe(optional),
  cost: Schema.Finite,
  tokens: Schema.Struct({
    input: Schema.Finite,
    output: Schema.Finite,
    reasoning: Schema.Finite,
    cache: Schema.Struct({
      read: Schema.Finite,
      write: Schema.Finite,
    }),
  }),
  time: Schema.Struct({
    created: DateTimeUtcFromMillis,
    updated: DateTimeUtcFromMillis,
    archived: DateTimeUtcFromMillis.pipe(optional),
  }),
  title: Schema.String,
  location: Location.Ref,
  subpath: RelativePath.pipe(optional),
  revert: Revert.State.pipe(optional),
}).annotate({ identifier: "SessionV2.Info" })

export const ListAnchor = Schema.Struct({
  id: ID,
  time: Schema.Finite,
  direction: Schema.Literals(["previous", "next"]),
}).annotate({ identifier: "Session.ListAnchor" })
export interface ListAnchor extends Schema.Schema.Type<typeof ListAnchor> {}
````

## REUSE-120-R018

{
  "id": "REUSE-120-R018",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/session.ts",
    "git_blob_sha": "e1eb2c953daf8022322746dfa92c17d4691f4e3d",
    "sha256": "c3eda539c02b7bd3f363852298da9357b1b279b140e4a0d22608899ebb70e0eb",
    "byte_length": 30629,
    "local_source_path": "_work/review120-capture/current-protocol-session.source"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1377,
  "byte_length": 1377,
  "sha256": "30252599a5a19d134ee385955abc413cfa60d6bc11107442ccffd17253a8ec6b",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.session-contract"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1480"
}

````
import { SessionMessage } from "@orchestra/schema/session-message"
import { SessionInput } from "@orchestra/schema/session-input"
import { SessionRecovery } from "@orchestra/schema/session-recovery"
import { SessionSubagentModels } from "@orchestra/schema/session-subagent-models"
import { Permission } from "@orchestra/schema/permission"
import { PromptInput } from "@orchestra/schema/prompt-input"
import { Session } from "@orchestra/schema/session"
import { Project } from "@orchestra/schema/project"
import { AbsolutePath, NonNegativeInt, PositiveInt, RelativePath, statics } from "@orchestra/schema/schema"
import { Workspace } from "@orchestra/schema/workspace"
import { Context, Effect, Encoding, Result, Schema, SchemaGetter, Struct } from "effect"
import { HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware, HttpApiSchema, OpenApi } from "effect/unstable/httpapi"
import {
  ConflictError,
  InvalidCursorError,
  InvalidRequestError,
  MessageNotFoundError,
  ServiceUnavailableError,
  SessionNotFoundError,
  UnknownError,
} from "../errors"
import { Agent } from "@orchestra/schema/agent"
import { Model } from "@orchestra/schema/model"
import { Location } from "@orchestra/schema/location"
import { Revert } from "@orchestra/schema/revert"
import { SessionEvent } from "@orchestra/schema/session-event"
import { SessionTodo } from "@orchestra/schema/session-todo"
````

## REUSE-120-R019

{
  "id": "REUSE-120-R019",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/session.ts",
    "git_blob_sha": "e1eb2c953daf8022322746dfa92c17d4691f4e3d",
    "sha256": "c3eda539c02b7bd3f363852298da9357b1b279b140e4a0d22608899ebb70e0eb",
    "byte_length": 30629,
    "local_source_path": "_work/review120-capture/current-protocol-session.source"
  },
  "byte_start": 5323,
  "byte_end_exclusive": 5481,
  "byte_length": 158,
  "sha256": "0bdf9ce8d2ad76b6d642bcd58230b2e90355e747b617bb90d8c21bd0274b2649",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.session-contract"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1515"
}

````
export const makeSessionGroup = <I extends HttpApiMiddleware.AnyId, S>(sessionLocationMiddleware: Context.Key<I, S>) =>
  HttpApiGroup.make("server.session")
````

## REUSE-120-R020

{
  "id": "REUSE-120-R020",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/session.ts",
    "git_blob_sha": "e1eb2c953daf8022322746dfa92c17d4691f4e3d",
    "sha256": "c3eda539c02b7bd3f363852298da9357b1b279b140e4a0d22608899ebb70e0eb",
    "byte_length": 30629,
    "local_source_path": "_work/review120-capture/current-protocol-session.source"
  },
  "byte_start": 7417,
  "byte_end_exclusive": 7908,
  "byte_length": 491,
  "sha256": "3af14d138a4a3241302a03c0db73e5341a6031746feb68d425cbc4f6d3c8ef1c",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.session-contract"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1525"
}

````
    .add(
      HttpApiEndpoint.get("session.get", "/api/session/:sessionID", {
        params: { sessionID: Session.ID },
        success: Schema.Struct({ data: Session.Info }),
        error: SessionNotFoundError,
      })
        .middleware(sessionLocationMiddleware)
        .annotateMerge(
          OpenApi.annotations({
            identifier: "v2.session.get",
            summary: "Get session",
            description: "Retrieve a session by ID.",
          }),
        ),
    )
````

## REUSE-120-R021

{
  "id": "REUSE-120-R021",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated-effect/client.ts",
    "git_blob_sha": "841eb5ea3207fb66438e79be496b8a38ef98783f",
    "sha256": "c2b206c2500c701d46eb4ea3356fc1b47415397479faca6b7315dbdfdcf4fce3",
    "byte_length": 191588,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated-effect/client.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1008,
  "byte_length": 1008,
  "sha256": "b4ffee823abac22db724b8cab3cc30118c54f29a4e97cdc28d920a7d600385ca",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1548"
}

````
// Generated by @orchestra/httpapi-codegen. Do not edit.
import { Effect, Stream } from "effect"
import { HttpClient, HttpClientRequest } from "effect/unstable/http"
import { HttpApiClient } from "effect/unstable/httpapi"
import { ClientApi } from "../contract"
import { mapClientError } from "./client-error"
import { adaptGroup4 } from "./research"
import { adaptGroup6 } from "./models"
import { adaptGroup27 } from "./atlas"
import { adaptGroup35 } from "./schedules"
import { adaptGroup36 } from "./actionsBindings"
import { adaptGroup37 } from "./actionsOperations"
import { adaptGroup38 } from "./actionsWorkflows"
import { adaptGroup39 } from "./actionsRuns"
import { adaptGroup40 } from "./actionsJobs"
import { adaptGroup41 } from "./actionsPipelines"
import { adaptGroup42 } from "./actionsResources"
import { adaptGroup43 } from "./actionsSource"
import { adaptGroup44 } from "./actionsTransfers"
import { adaptGroup54 } from "./activity"

type RawClient = HttpApiClient.ForApi<typeof ClientApi>
````

## REUSE-120-R022

{
  "id": "REUSE-120-R022",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated-effect/client.ts",
    "git_blob_sha": "841eb5ea3207fb66438e79be496b8a38ef98783f",
    "sha256": "c2b206c2500c701d46eb4ea3356fc1b47415397479faca6b7315dbdfdcf4fce3",
    "byte_length": 191588,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated-effect/client.ts"
  },
  "byte_start": 8041,
  "byte_end_exclusive": 8457,
  "byte_length": 416,
  "sha256": "f542130cd0f74ebc5a6d8664022a73a9a2a2abc9c8e0ee33139fd4599a881b89",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1578"
}

````
type Endpoint3_3Request = Parameters<RawClient["server.session"]["session.get"]>[0]
type Endpoint3_3Input = { readonly sessionID: Endpoint3_3Request["params"]["sessionID"] }
const Endpoint3_3 = (raw: RawClient["server.session"]) => (input: Endpoint3_3Input) =>
  raw["session.get"]({ params: { sessionID: input["sessionID"] } }).pipe(
    Effect.mapError(mapClientError),
    Effect.map((value) => value.data),
  )

````

## REUSE-120-R023

{
  "id": "REUSE-120-R023",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated-effect/client.ts",
    "git_blob_sha": "841eb5ea3207fb66438e79be496b8a38ef98783f",
    "sha256": "c2b206c2500c701d46eb4ea3356fc1b47415397479faca6b7315dbdfdcf4fce3",
    "byte_length": 191588,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated-effect/client.ts"
  },
  "byte_start": 27789,
  "byte_end_exclusive": 29012,
  "byte_length": 1223,
  "sha256": "4187b8fb844b6d77eb452b6d3011bc62db385e24ca37c5e8e891dd81b1bed01b",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1594"
}

````
const adaptGroup3 = (raw: RawClient["server.session"]) => ({
  list: Endpoint3_0(raw),
  create: Endpoint3_1(raw),
  active: Endpoint3_2(raw),
  get: Endpoint3_3(raw),
  recovery: Endpoint3_4(raw),
  reconcileRecovery: Endpoint3_5(raw),
  archive: Endpoint3_6(raw),
  rename: Endpoint3_7(raw),
  remove: Endpoint3_8(raw),
  getSubagentModels: Endpoint3_9(raw),
  setSubagentModels: Endpoint3_10(raw),
  getPermission: Endpoint3_11(raw),
  setPermission: Endpoint3_12(raw),
  switchAgent: Endpoint3_13(raw),
  switchModel: Endpoint3_14(raw),
  prompt: Endpoint3_15(raw),
  command: Endpoint3_16(raw),
  compact: Endpoint3_17(raw),
  fork: Endpoint3_18(raw),
  move: Endpoint3_19(raw),
  shell: Endpoint3_20(raw),
  skill: Endpoint3_21(raw),
  synthetic: Endpoint3_22(raw),
  generate: Endpoint3_23(raw),
  todo: Endpoint3_24(raw),
  wait: Endpoint3_25(raw),
  diff: Endpoint3_26(raw),
  stage: Endpoint3_27(raw),
  clear: Endpoint3_28(raw),
  commit: Endpoint3_29(raw),
  context: Endpoint3_30(raw),
  background: Endpoint3_31(raw),
  history: Endpoint3_32(raw),
  events: Endpoint3_33(raw),
  interrupt: Endpoint3_34(raw),
  message: Endpoint3_35(raw),
  processes: Endpoint3_36(raw),
  processStop: Endpoint3_37(raw),
})

````

## REUSE-120-R024

{
  "id": "REUSE-120-R024",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated-effect/client.ts",
    "git_blob_sha": "841eb5ea3207fb66438e79be496b8a38ef98783f",
    "sha256": "c2b206c2500c701d46eb4ea3356fc1b47415397479faca6b7315dbdfdcf4fce3",
    "byte_length": 191588,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated-effect/client.ts"
  },
  "byte_start": 186597,
  "byte_end_exclusive": 186826,
  "byte_length": 229,
  "sha256": "775fdece065dee2a1bd026790e178a09b0df1910c436b95c683160022a44724c",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1645"
}

````
const adaptClient = (raw: RawClient) => ({
  health: adaptGroup0(raw["server.health"]),
  location: adaptGroup1(raw["server.location"]),
  agents: adaptGroup2(raw["server.agent"]),
  sessions: adaptGroup3(raw["server.session"]),
````

## REUSE-120-R025

{
  "id": "REUSE-120-R025",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/effect.ts",
    "git_blob_sha": "7a7ad421735c04dc5a07b51f3591862abda39119",
    "sha256": "f6ed241fc9935c76389d65738bba5cbd348000cf8e58cdc4b5c08936b62da318",
    "byte_length": 1527,
    "local_source_path": "_inputs/review118-current/packages/client/src/effect.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1527,
  "byte_length": 1527,
  "sha256": "f6ed241fc9935c76389d65738bba5cbd348000cf8e58cdc4b5c08936b62da318",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1658"
}

````
// TODO: Keep additional network capabilities inside Schema and Protocol as the client grows; /effect must never import
// Core or Server. Preserve these datatype exports so internal model reorganizations do not require caller migrations.
export * from "./generated-effect/index"
export { Agent } from "@orchestra/schema/agent"
export { Command } from "@orchestra/schema/command"
export { Credential } from "@orchestra/schema/credential"
export { FileSystem } from "@orchestra/schema/filesystem"
export { Integration } from "@orchestra/schema/integration"
export { Location } from "@orchestra/schema/location"
export { Model } from "@orchestra/schema/model"
export { Permission } from "@orchestra/schema/permission"
export { PermissionSaved } from "@orchestra/schema/permission-saved"
export { Project } from "@orchestra/schema/project"
export { ProjectCopy } from "@orchestra/schema/project-copy"
export { Provider } from "@orchestra/schema/provider"
export { Pty } from "@orchestra/schema/pty"
export { Question } from "@orchestra/schema/question"
export { Reference } from "@orchestra/schema/reference"
export { AbsolutePath, RelativePath } from "@orchestra/schema/schema"
export { Session } from "@orchestra/schema/session"
export { SessionInput } from "@orchestra/schema/session-input"
export { SessionMessage } from "@orchestra/schema/session-message"
export { Skill } from "@orchestra/schema/skill"
export { Prompt } from "@orchestra/schema/prompt"
export type { OrchestraEvent } from "@orchestra/protocol/groups/event"
````

## REUSE-120-R026

{
  "id": "REUSE-120-R026",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/actions-transfer.ts",
    "git_blob_sha": "0d8607699a560ae9fb671f8bc37bc9d1b473424e",
    "sha256": "3403fb575546d15a203a063ae9e8135dac6593276bf056e63a918129fb9bd47d",
    "byte_length": 9473,
    "local_source_path": "_inputs/review118-current/packages/client/src/actions-transfer.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 410,
  "byte_length": 410,
  "sha256": "dae6baa0982c68407239ec3af29e5a52df9c8375c69fc2f388e8956638f3ed25",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1691"
}

````
import type { Actions } from "@orchestra/schema/actions"
import type { ClientOptions, RequestOptions } from "./generated/client"
import { ActionsTransferError, actionsTransferResponseError } from "./actions-transfer-error"

export { ActionsTransferError } from "./actions-transfer-error"

type Location = { directory?: string; workspace?: string }
type StreamingRequestInit = RequestInit & { duplex?: "half" }
````

## REUSE-120-R027

{
  "id": "REUSE-120-R027",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/actions-transfer.ts",
    "git_blob_sha": "0d8607699a560ae9fb671f8bc37bc9d1b473424e",
    "sha256": "3403fb575546d15a203a063ae9e8135dac6593276bf056e63a918129fb9bd47d",
    "byte_length": 9473,
    "local_source_path": "_inputs/review118-current/packages/client/src/actions-transfer.ts"
  },
  "byte_start": 2843,
  "byte_end_exclusive": 5755,
  "byte_length": 2912,
  "sha256": "ee5c14032d1974786d4bb4ad5a1303945204dbe64735137dd6655f174649d58c",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1709:no-final-lf"
}

````
    upload: async (
      input: {
        binding: Actions.BindingRef
        operationID: Actions.OperationID
        filename: string
        body: ReadableStream<Uint8Array> | Blob
        location?: Location
      },
      requestOptions?: RequestOptions,
    ): Promise<Response> => {
      try {
        requireRecord(input, ["binding", "operationID", "filename", "body", "location"], "upload")
        // The admitted payload and request configuration are owned before the capability await.
        const captured = {
          ...input,
          binding: input.binding && { ...input.binding },
          location: input.location && { ...input.location },
        }
        requireText(captured.operationID, "operationID")
        if (!captured.operationID.startsWith("aop_")) invalid("Invalid operationID")
        requireText(captured.filename, "filename")
        if (
          /[/\\:\u0000-\u001f\u007f-\u009f]/.test(captured.filename) ||
          captured.filename === "." ||
          captured.filename === ".."
        )
          invalid("filename must be a basename without control characters")
        if (!(captured.body instanceof Blob) && !(captured.body instanceof ReadableStream))
          invalid("body must be a Blob or ReadableStream")
        const prepared = prepareTransfer(
          options,
          captured.binding,
          captured.location,
          { operationID: captured.operationID, filename: captured.filename },
          captured.body,
          requestOptions,
        )
        if (captured.body instanceof ReadableStream) {
          if (captured.body.locked) invalid("Upload stream is locked")
          let duplexRead = false
          const probe: StreamingRequestInit = {
            method: "POST",
            body: captured.body,
            get duplex(): "half" {
              duplexRead = true
              return "half"
            },
          }
          const supported = await Promise.resolve()
            .then(() => new Request(prepared.url, probe))
            .catch((cause: unknown) => {
              throw new ActionsTransferError("Transport", { code: "UnsupportedStreaming", cause })
            })
          // Browsers must read duplex and must not coerce a stream to text. Bun's constructor
          // need not read duplex here; Bun's streaming fetch is covered by the real HTTP fixture.
          if (supported.headers.has("content-type") || (!duplexRead && typeof Reflect.get(globalThis, "Bun") === "undefined"))
            throw new ActionsTransferError("Transport", {
              code: "UnsupportedStreaming",
              cause: new Error("fetch request streaming is unavailable; supply a Blob"),
            })
        }
        return request(prepared)
      } catch (cause) {
        if (cause instanceof ActionsTransferError) throw cause
        throw new ActionsTransferError("Transport", { cause })
      }
    },
````

## REUSE-120-R028

{
  "id": "REUSE-120-R028",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/actions-transfer-error.ts",
    "git_blob_sha": "314b2dc47f3e63182dec1324c1c31f3839dc12d9",
    "sha256": "bef765b9b85ec33b12317a84d6266d5713793768d3f4a63deba06d47c2a66477",
    "byte_length": 5266,
    "local_source_path": "_inputs/review118-current/packages/client/src/actions-transfer-error.ts"
  },
  "byte_start": 1282,
  "byte_end_exclusive": 2110,
  "byte_length": 828,
  "sha256": "ecfe88a6be6f2c8cf28df3c0295fb46dd4c77b34606d06a06ebf29692e8debdb",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1784"
}

````
export async function actionsTransferResponseError(response: Response): Promise<never> {
  const details = { status: response.status, retryAfter: retryAfter(response.headers.get("retry-after")) }
  const captured = await capture(response).catch((cause: unknown) => {
    throw new ActionsTransferError("Transport", { ...details, cause })
  })
  if (captured.truncated) throw new ActionsTransferError("MalformedResponse", { ...details, truncated: true })
  if (!/^application\/(?:json|[\w.+-]+\+json)(?:\s*;|$)/i.test(response.headers.get("content-type") ?? ""))
    throw new ActionsTransferError("UnexpectedStatus", details)
  const data = parse(captured.bytes)
  if (!isErrorData(data)) throw new ActionsTransferError("MalformedResponse", details)
  throw new ActionsTransferError("UnexpectedStatus", { ...details, data })
}

````

## REUSE-120-R029

{
  "id": "REUSE-120-R029",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/actions-transfer-error.ts",
    "git_blob_sha": "314b2dc47f3e63182dec1324c1c31f3839dc12d9",
    "sha256": "bef765b9b85ec33b12317a84d6266d5713793768d3f4a63deba06d47c2a66477",
    "byte_length": 5266,
    "local_source_path": "_inputs/review118-current/packages/client/src/actions-transfer-error.ts"
  },
  "byte_start": 3117,
  "byte_end_exclusive": 5266,
  "byte_length": 2149,
  "sha256": "829d3dab127af950b3c13275d376e063fe20d627f5f5d66801c702ff20f94141",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1807"
}

````
function parse(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
  } catch {
    return undefined
  }
}

function isErrorData(value: unknown): value is Actions.ErrorData & { outcome?: unknown } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false
  if (
    !("kind" in value) ||
    typeof value.kind !== "string" ||
    !("message" in value) ||
    typeof value.message !== "string"
  )
    return false
  const kinds: ReadonlyArray<Actions.ErrorKind> = [
    "binding_missing",
    "binding_stale",
    "host_mismatch",
    "cli_missing",
    "not_authenticated",
    "permission_denied",
    "capability_unavailable",
    "not_found",
    "invalid_input",
    "source_conflict",
    "source_unresolved",
    "rate_limited",
    "metadata_truncated",
    "transport_failed",
    "transfer_failed",
    "outcome_unknown",
    "operation_missing",
    "operation_expired",
    "operation_reused",
    "intent_conflict",
    "maintenance_required",
  ]
  return (
    kinds.some((kind) => kind === value.kind) &&
    (!("bindingID" in value) || (typeof value.bindingID === "string" && value.bindingID.startsWith("ab_"))) &&
    (!("operationID" in value) || (typeof value.operationID === "string" && value.operationID.startsWith("aop_"))) &&
    (!("resourceID" in value) || typeof value.resourceID === "string") &&
    (!("provider" in value) || value.provider === "github" || value.provider === "gitlab") &&
    (!("disposition" in value) ||
      value.disposition === "definitely_unsent" ||
      value.disposition === "definitely_rejected" ||
      value.disposition === "unknown") &&
    (!("retryAfter" in value) ||
      (typeof value.retryAfter === "number" && Number.isFinite(value.retryAfter) && value.retryAfter >= 0))
  )
}

function retryAfter(value: string | null) {
  if (value === null) return undefined
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number.isFinite(Number(value)) ? Number(value) : undefined
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.max(0, (date - Date.now()) / 1_000) : undefined
}
````

## REUSE-120-R030

{
  "id": "REUSE-120-R030",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/handlers/actions-transfer.ts",
    "git_blob_sha": "4ebc1caf9fff2f31137697f479d873640108bdf4",
    "sha256": "70967706399cdd72146b42663469427bc5789dc85208ef18bfd17c0983a10771",
    "byte_length": 1569,
    "local_source_path": "_inputs/review118-current/packages/server/src/handlers/actions-transfer.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1569,
  "byte_length": 1569,
  "sha256": "70967706399cdd72146b42663469427bc5789dc85208ef18bfd17c0983a10771",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1876"
}

````
import { Actions } from "@orchestra/core/actions"
import { Effect } from "effect"
import { HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { Api } from "../api"
import { apiError, bindingRef, result } from "./actions-common"

export const ActionsTransferHandler = HttpApiBuilder.group(Api, "server.actionsTransfer", (handlers) => Effect.succeed(
  handlers
    .handle("actions.transfer.info", (ctx) => result(Effect.gen(function* () {
      const actions = yield* Actions.Service
      return yield* actions.transferInfo(bindingRef(ctx), {
        kind: ctx.query.kind, id: ctx.query.id, runID: ctx.query.runID, attempt: ctx.query.attempt, path: ctx.query.path,
      })
    })))
    .handleRaw("actions.transfer.read", (ctx) => Effect.gen(function* () {
      const actions = yield* Actions.Service
      const binding = bindingRef(ctx)
      const target = { kind: ctx.query.kind, id: ctx.query.id, runID: ctx.query.runID, attempt: ctx.query.attempt, path: ctx.query.path }
      const info = yield* actions.transferInfo(binding, target).pipe(Effect.mapError(apiError))
      return HttpServerResponse.stream(actions.transfer(binding, target), {
        contentType: info.contentType,
        headers: { "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(info.filename)}`,
          "x-content-type-options": "nosniff",
          "content-security-policy": "sandbox",
          ...(info.size === undefined ? {} : { "content-length": String(info.size) }) },
      })
    })),
))
````

## REUSE-120-R031

{
  "id": "REUSE-120-R031",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 2626,
  "byte_end_exclusive": 9060,
  "byte_length": 6434,
  "sha256": "955eb3bccf8820faac91e6e0964c0b7187bd2b1330d28224e746168f424be4f9",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:1913"
}

````
export function compile<Id extends string, Groups extends HttpApiGroup.Any>(
  api: HttpApi.HttpApi<Id, Groups>,
  options?: {
    readonly groupNames?: Readonly<Record<string, string>>
    readonly endpointNames?: Readonly<Record<string, string>>
    readonly omitEndpoints?: ReadonlySet<string>
  },
): Contract {
  const endpoints: Array<Endpoint> = []
  const portable = new Map<SchemaAST.AST, boolean>()

  HttpApi.reflect(api, {
    onGroup() {},
    onEndpoint({ endpoint, errors, group, middleware }) {
      if (options?.omitEndpoints?.has(endpoint.name)) return
      const groupName = options?.groupNames?.[group.identifier] ?? group.identifier
      const name = `${groupName}.${endpoint.name}`
      const required = Array.from(middleware).find((item) => item.requiredForClient)
      if (required !== undefined) {
        throw new GenerationError({ reason: `Client middleware requires adapter: ${required.key}` })
      }

      const successSchemas = Array.from(endpoint.success)
      if (successSchemas.length === 0) successSchemas.push(HttpApiSchema.NoContent)
      if (successSchemas.length > 1) throw new GenerationError({ reason: `Multiple success schemas: ${name}` })

      const params = normalizeTransport(endpoint.params, "params", endpoint, name)
      const query = normalizeTransport(endpoint.query, "query", endpoint, name)
      const headers = normalizeTransport(endpoint.headers, "headers", endpoint, name)
      const sourcePayloads = Array.from(endpoint.payload.values()).flatMap(({ schemas }) => schemas)
      if (sourcePayloads.length > 1) {
        throw new GenerationError({ reason: `Multiple payload schemas: ${name}` })
      }
      const payloads = sourcePayloads.map((schema) => normalizeTransport(schema, "payload", endpoint, name)!)
      const success = normalizeTransport(successSchemas[0], "success", endpoint, name)!
      const errorSchemas = Array.from(errors).flatMap(([status, schemas]) =>
        schemas.map((schema) => ({ status, ...normalizeTransport(schema, "error", endpoint, name)! })),
      )
      const inputs = [
        ...inputFields(params?.schema, "params", name),
        ...inputFields(query?.schema, "query", name),
        ...inputFields(headers?.schema, "headers", name),
        ...payloads.flatMap((item) => inputFields(item.schema, "payload", name)),
      ]
      const names = new Set<string>()
      for (const field of inputs) {
        if (names.has(field.name)) throw new GenerationError({ reason: `Input field collision: ${field.name}` })
        names.add(field.name)
      }

      const schemaPaths: Array<readonly [string, Schema.Top]> = [
        ...(params === undefined ? [] : [[`${name}.params`, params.schema] as const]),
        ...(query === undefined ? [] : [[`${name}.query`, query.schema] as const]),
        ...(headers === undefined ? [] : [[`${name}.headers`, headers.schema] as const]),
        ...payloads.map((item) => [`${name}.payload`, item.schema] as const),
        ...responseSchemas(success.schema, `${name}.success`),
        ...errorSchemas.map((item) => [`${name}.error.${item.status}`, item.schema] as const),
      ]
      const effectPortable =
        [params, query, headers, ...payloads, success, ...errorSchemas].every(
          (item) => item?.effectPortable !== false,
        ) && streamEffectPortable(success.schema)
      if (effectPortable) {
        for (const [path, schema] of schemaPaths) assertPortable(schema, path, portable)
      }

      endpoints.push({
        group: groupName,
        sourceGroup: group.identifier,
        topLevel: group.topLevel,
        endpoint,
        params: params?.schema,
        query: query?.schema,
        headers: headers?.schema,
        payloads: payloads.map((item) => item.schema),
        input: inputs,
        unwrapData: isDataEnvelope(success.schema),
        binary: resolveHttpApiEncoding(success.schema.ast)?._tag === "Uint8Array",
        successes: [success.schema],
        errors: errorSchemas.map((item) => ({ status: item.status, schema: item.schema })),
        effectPortable,
        operation: {
          group: groupName,
          name: options?.endpointNames?.[endpoint.name] ?? clientEndpointName(endpoint.name),
          input: inputs.map(({ name, source }) => ({ name, source })),
          inputMode: inputs.length === 0 ? "none" : inputs.every((field) => field.optional) ? "optional" : "required",
          success: isStreamSchema(success.schema)
            ? "stream"
            : HttpApiSchema.isNoContent(success.schema.ast)
              ? "void"
              : "value",
          errors: [
            ...new Set([
              ...errorSchemas.flatMap((item) => {
                const identifier = SchemaAST.resolveIdentifier(item.schema.ast)
                return identifier === undefined ? [] : [identifier]
              }),
              "ClientError",
            ]),
          ],
        },
      })
    },
  })

  const modules = new Set(["client", "client-error", "index", "request", "errors", "types"])
  const groups = Array.from(
    Map.groupBy(endpoints, (endpoint) => endpoint.group),
    ([identifier, endpoints], index) => {
      if (new Set(endpoints.map((endpoint) => endpoint.sourceGroup)).size > 1) {
        throw new GenerationError({ reason: `Client group name collision: ${identifier}` })
      }
      const base = /^[A-Za-z0-9_-]+$/.test(identifier) ? identifier : `group-${index}`
      const module = uniqueModule(base, index, modules)
      modules.add(module.toLowerCase())
      modules.add(`${module}-types`.toLowerCase())
      return { identifier, sourceIdentifier: endpoints[0].sourceGroup, module, endpoints }
    },
  )
  const publicNames = new Set<string>()
  for (const group of groups) {
    const endpointNames = new Set<string>()
    for (const endpoint of group.endpoints) {
      if (endpointNames.has(endpoint.operation.name)) {
        throw new GenerationError({
          reason: `Client endpoint name collision: ${group.identifier}.${endpoint.operation.name}`,
        })
      }
      endpointNames.add(endpoint.operation.name)
    }
    const names = group.endpoints[0]?.topLevel ? group.endpoints.map((item) => item.operation.name) : [group.identifier]
    for (const name of names) {
      if (publicNames.has(name)) throw new GenerationError({ reason: `Client name collision: ${name}` })
      publicNames.add(name)
    }
  }
  return {
    groups,
  }
}
````

## REUSE-120-R032

{
  "id": "REUSE-120-R032",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 15837,
  "byte_end_exclusive": 19350,
  "byte_length": 3513,
  "sha256": "b00fb6eed7222830122f2a4be097d210716f0a0dcacbc4349b389239d13d4ea9",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2061"
}

````
function renderPromiseTypes(
  groups: ReadonlyArray<Group>,
  outputTypes?: Readonly<Record<string, { readonly name: string; readonly import: string }>>,
) {
  const types = new Map<SchemaAST.AST, string>()
  const typeOf = (schema: Schema.Top, decoded = false) => {
    const projected = decoded ? Schema.toType(schema) : Schema.toEncoded(schema)
    const cached = types.get(projected.ast)
    if (cached !== undefined) return cached
    const type = structuralType(projected)
    types.set(projected.ast, type)
    return type
  }
  const errors = errorSymbols(
    groups.flatMap((group) =>
      group.endpoints.flatMap((endpoint) =>
        endpoint.errors.flatMap((error) => {
          const tagged = declaredErrorFields(error.schema)
          return tagged === undefined ? [] : [tagged]
        }),
      ),
    ),
  )
  const errorTypes = Array.from(errors, ([identifier, error]) => {
    const fields = error.fields
      .map(([name, schema, optional]) => `readonly ${JSON.stringify(name)}${optional ? "?" : ""}: ${typeOf(schema)}`)
      .join("; ")
    return `export type ${identifier} = { readonly ${JSON.stringify(error.key)}: ${JSON.stringify(error.tag)}; ${fields} }\nexport const is${identifier} = (value: unknown): value is ${identifier} => typeof value === "object" && value !== null && ${JSON.stringify(error.key)} in value && value[${JSON.stringify(error.key)}] === ${JSON.stringify(error.tag)}`
  })
  const operations = groups
    .flatMap((group) =>
      group.endpoints.flatMap((endpoint) => {
        const prefix = promiseTypePrefix(group.identifier, endpoint.operation.name)
        const schemas = {
          params: endpoint.params,
          query: endpoint.query,
          headers: endpoint.headers,
          payload: endpoint.payloads[0],
        }
        const input = endpoint.input
          .map((field) => {
            const schema = schemas[field.source]
            if (schema === undefined)
              throw new GenerationError({ reason: `Missing input schema: ${prefix}.${field.name}` })
            return `readonly ${JSON.stringify(field.name)}${field.optional ? "?" : ""}: (${typeOf(schema, field.source === "query")})[${JSON.stringify(field.name)}]`
          })
          .join("; ")
        const successSchema = endpoint.successes[0]
        const success =
          outputTypes?.[`${group.identifier}.${endpoint.operation.name}`]?.name ??
          typeOf(
            isStreamSchema(successSchema) && successSchema._tag === "StreamSse"
              ? successSchema.sseMode === "data"
                ? streamEncodedDataSchema(successSchema)
                : successSchema.events
              : successSchema,
          )
        return [
          ...(endpoint.operation.inputMode === "none" ? [] : [`export type ${prefix}Input = { ${input} }`]),
          `export type ${prefix}Output = ${endpoint.unwrapData ? `(${success})["data"]` : success}`,
        ]
      }),
    )
    .join("\n\n")
  const json = Array.from(types.values()).some((type) => type.includes("JsonValue"))
    ? "export type JsonValue = null | boolean | number | string | ReadonlyArray<JsonValue> | { readonly [key: string]: JsonValue }"
    : ""
  const imports = [...new Set(Object.values(outputTypes ?? {}).map((override) => override.import))]
  assertErrorSymbols(
    errors.keys(),
    [...imports, json, operations].filter(Boolean).join("\n\n"),
    errorTypes.join("\n\n"),
  )
  return [...imports, json, ...errorTypes, operations].filter(Boolean).join("\n\n")
}

````

## REUSE-120-R033

{
  "id": "REUSE-120-R033",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 19350,
  "byte_end_exclusive": 22450,
  "byte_length": 3100,
  "sha256": "e12adaef798234ae6e54a7344c142300058a821a7085ae61f4a74abe135c0a18",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2147"
}

````
function renderPromiseClient(
  groups: ReadonlyArray<Group>,
  splitGroups?: ReadonlySet<string>,
  splitFiles: Array<{ path: string; content: string }> = [],
) {
  const imports = groups
    .filter((group) => !splitGroups?.has(group.identifier))
    .flatMap((group) =>
      group.endpoints.flatMap((endpoint) => {
        const prefix = promiseTypePrefix(group.identifier, endpoint.operation.name)
        return [...(endpoint.operation.inputMode === "none" ? [] : [`${prefix}Input`]), `${prefix}Output`]
      }),
    )
  const fields = groups.map((group) => {
    const methods = group.endpoints.map((endpoint) => {
      const prefix = promiseTypePrefix(group.identifier, endpoint.operation.name)
      const argument =
        endpoint.operation.inputMode === "none"
          ? "requestOptions?: RequestOptions"
          : `input${endpoint.operation.inputMode === "optional" ? "?" : ""}: ${prefix}Input, requestOptions?: RequestOptions`
      const path = promisePath(endpoint.endpoint.path, endpoint.input)
      const access = (name: string) =>
        `input${endpoint.operation.inputMode === "optional" ? "?." : ""}[${JSON.stringify(name)}]`
      const part = (source: InputField["source"]) => {
        const inputs = endpoint.input.filter((field) => field.source === source)
        return inputs.length === 0
          ? undefined
          : `{ ${inputs.map((field) => `${JSON.stringify(field.name)}: ${access(field.name)}`).join(", ")} }`
      }
      const parts = [
        endpoint.query === undefined ? undefined : `query: ${part("query")}`,
        endpoint.headers === undefined ? undefined : `headers: ${part("headers")}`,
        endpoint.payloads.length === 0 ? undefined : `body: ${part("payload") ?? "{}"}`,
      ].filter((value): value is string => value !== undefined)
      const declaredStatuses = [...new Set(endpoint.errors.map((error) => error.status))]
      const descriptor = `{ method: ${JSON.stringify(endpoint.endpoint.method)}, path: ${path}${parts.length === 0 ? "" : `, ${parts.join(", ")}`}, successStatus: ${resolveHttpApiStatus(endpoint.successes[0].ast) ?? 200}, declaredStatuses: [${declaredStatuses.join(", ")}], empty: ${endpoint.operation.success === "void"}${endpoint.binary ? ", binary: true" : ""} }`
      if (endpoint.operation.success === "stream") {
        const success = endpoint.successes[0]
        if (!isStreamSchema(success) || success._tag !== "StreamSse" || success.sseMode !== "data") {
          throw new GenerationError({
            reason: `Promise stream emission is not implemented: ${group.identifier}.${endpoint.endpoint.name}`,
          })
        }
        return `${JSON.stringify(endpoint.operation.name)}: (${argument}): AsyncIterable<${prefix}Output> => sse<${prefix}Output>(${descriptor}, requestOptions)`
      }
      const unwrap = endpoint.unwrapData ? ".then((value) => value.data)" : ""
      return `${JSON.stringify(endpoint.operation.name)}: (${argument}) => request<${endpoint.unwrapData ? `{ readonly data: ${prefix}Output }` : `${prefix}Output`}>(${descriptor}, requestOptions)${unwrap}`
    })
````

## REUSE-120-R034

{
  "id": "REUSE-120-R034",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 30219,
  "byte_end_exclusive": 31541,
  "byte_length": 1322,
  "sha256": "641cb478e6ad32f01a3c9aa618fd9e99a624b1ce8f9163ba492ecbc68d28b0f5",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2203"
}

````
function structuralType(schema: Schema.Top) {
  const document = SchemaRepresentation.toCodeDocument(SchemaRepresentation.fromASTs([schema.ast]))
  if (
    document.artifacts.some(
      (artifact) =>
        artifact._tag !== "Import" || artifact.importDeclaration !== 'import type * as Brand from "effect/Brand"',
    ) ||
    Object.keys(document.references.recursives).length > 0
  ) {
    throw new GenerationError({ reason: "Referenced Promise types are not implemented" })
  }
  const references = new Map(
    document.references.nonRecursives.map((reference) => [reference.$ref, reference.code.Type]),
  )
  const expand = (type: string, seen = new Set<string>()): string => {
    for (const [reference, value] of references) {
      const pattern = `(?<![A-Za-z0-9_$.'"])${reference.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9_$.'"])`
      if (!new RegExp(pattern).test(type)) continue
      if (seen.has(reference)) {
        throw new GenerationError({ reason: `Recursive Promise types are not implemented: ${reference}` })
      }
      type = type.replace(new RegExp(pattern, "g"), `(${expand(value, new Set([...seen, reference]))})`)
    }
    return type
  }
  return expand(document.codes[0].Type)
    .replaceAll(/ & Brand\.Brand<"[^"]+">/g, "")
    .replaceAll("Schema.Json", "JsonValue")
}

````

## REUSE-120-R035

{
  "id": "REUSE-120-R035",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/imported-effect.ts",
    "git_blob_sha": "31a83c34a3503ef25efc08a117d6dfb1e8e12e42",
    "sha256": "6d964ffc3b8cab09862ab6380cb096847b80f79bc01e7ace5a1bebdafcf3f0ed",
    "byte_length": 7674,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/imported-effect.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 2955,
  "byte_length": 2955,
  "sha256": "819bc187fdee7a66384937ecd0ee13df80e0fc4c6c5fb4bdea96e38399ea72b8",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2243"
}

````
import { renderEffectMake, renderInputField } from "./effect-headers"
import { GenerationError } from "./error-symbol"
import type { Group, Output } from "./index"

export function renderImportedEffectFiles(
  groups: ReadonlyArray<Group>,
  options:
    | { readonly module: string; readonly api: string }
    | { readonly module: string; readonly group: string }
    | { readonly module: string; readonly endpoints: Readonly<Record<string, string>> },
  splitGroups?: ReadonlySet<string>,
): Output["files"] {
  if (splitGroups?.size && !("api" in options)) {
    throw new GenerationError({ reason: "Split Effect groups require an imported API" })
  }
  const adapters = groups.map((group, groupIndex) => {
    const rawGroup = group.endpoints[0]?.topLevel ? "RawClient" : `RawClient[${JSON.stringify(group.sourceIdentifier)}]`
    const methods = group.endpoints.map((item, endpointIndex) => {
      const prefix = `Endpoint${groupIndex}_${endpointIndex}`
      const request = (["params", "query", "headers", "payload"] as const)
        .flatMap((source) => {
          const fields = item.input.filter((field) => field.source === source)
          // The raw client encodes declared queries and payloads even when they have no fields.
          const declared =
            source === "query" ? item.query !== undefined : source === "payload" && item.payloads.length > 0
          if (fields.length === 0 && !declared) return []
          return [
            `${source}: { ${fields.map((field) => renderInputField(field, item.operation.inputMode)).join(", ")} }`,
          ]
        })
        .join(", ")
      const input = item.input
        .map(
          (field) =>
            `readonly ${JSON.stringify(field.name)}${field.optional ? "?" : ""}: ${prefix}Request[${JSON.stringify(field.source)}][${JSON.stringify(field.name)}]`,
        )
        .join("; ")
      const argument =
        item.operation.inputMode === "none"
          ? ""
          : `input${item.operation.inputMode === "optional" ? "?" : ""}: ${prefix}Input`
      const rawCall = `raw[${JSON.stringify(item.endpoint.name)}]({ ${request} })`
      const mapped = `${rawCall}.pipe(Effect.mapError(mapClientError)${item.unwrapData ? ", Effect.map((value) => value.data)" : ""})`
      return `${item.operation.inputMode === "none" ? "" : `type ${prefix}Request = Parameters<${rawGroup}[${JSON.stringify(item.endpoint.name)}]>[0]\ntype ${prefix}Input = { ${input} }\n`}const ${prefix} = (raw: ${rawGroup}) => (${argument}) => ${item.operation.success === "stream" ? `Stream.unwrap(${rawCall}.pipe(Effect.mapError(mapClientError), Effect.map((stream) => stream.pipe(Stream.mapError(mapClientError)))))` : mapped}`
    })
    return `${methods.join("\n\n")}\n\nconst adaptGroup${groupIndex} = (raw: ${rawGroup}) => ({ ${group.endpoints.map((item, endpointIndex) => `${JSON.stringify(item.operation.name)}: Endpoint${groupIndex}_${endpointIndex}(raw)`).join(", ")} })`
  })
````

## REUSE-120-R036

{
  "id": "REUSE-120-R036",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 50023,
  "byte_end_exclusive": 50428,
  "byte_length": 405,
  "sha256": "afc50e5ae8b11b6954ecdfe41313f25487b6c189bda2a9120220174fca7f689b",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2298"
}

````
function renderGroup(group: Group, groupIndex: number) {
  const slots: Array<Slot> = []
  const adapters: Array<string> = []
  const endpointSources = group.endpoints.map((operation, endpointIndex) => {
    const {
      endpoint,
      errors,
      headers: endpointHeaders,
      params: endpointParams,
      payloads: endpointPayloads,
      query: endpointQuery,
      successes,
    } = operation
````

## REUSE-120-R037

{
  "id": "REUSE-120-R037",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 52733,
  "byte_end_exclusive": 54105,
  "byte_length": 1372,
  "sha256": "9b5defc3b36af882822932538f127138a3ab93d6205de03a3d83358ec61cb738",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2321"
}

````
    const declared = [...errorSlots, ...(success.streamError === undefined ? [] : [success.streamError])]
    const declaredSchema =
      declared.length === 0 ? "Schema.Never" : `Schema.Union([${declared.map((slot) => slot.name).join(", ")}])`
    const rawCall = `raw[${JSON.stringify(endpoint.name)}]({ ${request} })`
    const mapped = `${rawCall}.pipe(Effect.mapError(map${prefix}Error)${operation.unwrapData ? ", Effect.map((value) => value.data)" : ""})`
    const inputDeclaration = operation.operation.inputMode === "none" ? "" : `type ${prefix}Input = { ${inputType} }\n`
    adapters.push(
      `${inputDeclaration}const ${prefix}DeclaredError = ${declaredSchema}\nconst map${prefix}Error = (error: unknown) => HttpClientError.isHttpClientError(error) || Schema.isSchemaError(error) || Sse.Retry.is(error) ? new ClientError({ cause: error }) : Schema.is(${prefix}DeclaredError)(error) ? error : new ClientError({ cause: error })\nconst ${prefix} = (raw: RawGroup) => (${argument}) => ${operation.operation.success === "stream" ? `Stream.unwrap(${rawCall}.pipe(Effect.mapError(map${prefix}Error), Effect.map((stream) => stream.pipe(Stream.mapError(map${prefix}Error)))))` : mapped}`,
    )
    return `HttpApiEndpoint.make(${JSON.stringify(endpoint.method)})(${JSON.stringify(endpoint.name)}, ${JSON.stringify(endpoint.path)}, { ${options.join(", ")} })`
  })
````

## REUSE-120-R038

{
  "id": "REUSE-120-R038",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated/client.ts",
    "git_blob_sha": "e39b4833b48288e04fc6cb33cc1b590157cbc643",
    "sha256": "866c6a4c73ee9f4c8c56507a72f527c76ed623f1725e9152391b9a668ff8b94b",
    "byte_length": 160218,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated/client.ts"
  },
  "byte_start": 18429,
  "byte_end_exclusive": 20730,
  "byte_length": 2301,
  "sha256": "8854d8aae202797ebe1fc2a868ef50e5c807f1b951d50cbf7dd69a890706ab56",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2340:no-final-lf"
}

````
  const sse = <A>(descriptor: RequestDescriptor, requestOptions?: RequestOptions): AsyncIterable<A> => ({
    async *[Symbol.asyncIterator]() {
      const response = await execute(descriptor, requestOptions)
      if (response.status !== descriptor.successStatus) await responseError(response, descriptor)
      if (!isContentType(response, "text/event-stream")) {
        try {
          await response.body?.cancel()
        } catch {
          /* Cancellation may race a closed response; keep the request outcome. */
        }
        throw new ClientError("UnsupportedContentType")
      }
      if (response.body === null) throw new ClientError("MalformedResponse")
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      try {
        while (true) {
          let next
          try {
            next = await reader.read()
          } catch (cause) {
            throw new ClientError("Transport", { cause })
          }
          buffer += decoder.decode(next.value, { stream: !next.done })
          const trailingCarriageReturn = !next.done && buffer.endsWith("\r")
          if (trailingCarriageReturn) buffer = buffer.slice(0, -1)
          buffer = buffer.replaceAll("\r\n", "\n").replaceAll("\r", "\n")
          if (trailingCarriageReturn) buffer += "\r"
          if (next.done && buffer !== "") buffer += "\n\n"
          let boundary = buffer.indexOf("\n\n")
          while (boundary >= 0) {
            const block = buffer.slice(0, boundary)
            buffer = buffer.slice(boundary + 2)
            const data = block
              .split("\n")
              .flatMap((line) => (line.startsWith("data:") ? [line.slice(5).trimStart()] : []))
              .join("\n")
            if (data !== "") {
              try {
                yield JSON.parse(data) as A
              } catch (cause) {
                throw new ClientError("MalformedResponse", { cause })
              }
            }
            boundary = buffer.indexOf("\n\n")
          }
          if (next.done) return
        }
      } finally {
        try {
          await reader.cancel()
        } catch {
          /* Cancellation may race a closed response; keep the request outcome. */
        }
        reader.releaseLock()
      }
    },
  })
````

## REUSE-120-R039

{
  "id": "REUSE-120-R039",
  "kind": "PREVIOUSLY_DELIVERED_DERIVED_DIFF_OF_LITERAL_RANGES",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/client/src/generated/client.ts",
    "git_blob_sha": "93cab27e0b902d6e8fbd21d6aaec320a2b9fe09c",
    "sha256": "f032a64d8223ac1b584ba17cf39e7f8da9e0be05f88682425692304a3a8ba20b",
    "byte_length": 146714,
    "local_source_path": "_inputs/review118-counter-historical/packages/client/src/generated/client.ts"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated/client.ts",
    "git_blob_sha": "e39b4833b48288e04fc6cb33cc1b590157cbc643",
    "sha256": "866c6a4c73ee9f4c8c56507a72f527c76ed623f1725e9152391b9a668ff8b94b",
    "byte_length": 160218,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated/client.ts"
  },
  "old_byte_start": 16322,
  "old_byte_end_exclusive": 18523,
  "new_byte_start": 18429,
  "new_byte_end_exclusive": 20730,
  "byte_length": 1180,
  "sha256": "d7e810c2c20d1f08a7c6b486a03eab2e748d2c5e42748aba600152ff40aa9824",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2407"
}

````
--- S120-034:X046
+++ S120-033:X047
@@ -5,7 +5,9 @@
       if (!isContentType(response, "text/event-stream")) {
         try {
           await response.body?.cancel()
-        } catch {}
+        } catch {
+          /* Cancellation may race a closed response; keep the request outcome. */
+        }
         throw new ClientError("UnsupportedContentType")
       }
       if (response.body === null) throw new ClientError("MalformedResponse")
@@ -21,7 +23,6 @@
             throw new ClientError("Transport", { cause })
           }
           buffer += decoder.decode(next.value, { stream: !next.done })
-          if (buffer.length > 1_048_576) throw new ClientError("MalformedResponse")
           const trailingCarriageReturn = !next.done && buffer.endsWith("\r")
           if (trailingCarriageReturn) buffer = buffer.slice(0, -1)
           buffer = buffer.replaceAll("\r\n", "\n").replaceAll("\r", "\n")
@@ -49,7 +50,9 @@
       } finally {
         try {
           await reader.cancel()
-        } catch {}
+        } catch {
+          /* Cancellation may race a closed response; keep the request outcome. */
+        }
         reader.releaseLock()
       }
     },
````

## REUSE-120-R040

{
  "id": "REUSE-120-R040",
  "kind": "PREVIOUSLY_DELIVERED_DERIVED_DIFF_OF_LITERAL_RANGES",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "0467e68001715795e0851cf5d8a8b3dad1d75126",
    "sha256": "8a0e0c82edbddb08097d285ce523a80f70e9d98b764073941fecdefd0390b069",
    "byte_length": 59915,
    "local_source_path": "_work/review120-capture/old-codegen-index.source"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "old_byte_start": 26152,
  "old_byte_end_exclusive": 28411,
  "new_byte_start": 26308,
  "new_byte_end_exclusive": 28630,
  "byte_length": 4689,
  "sha256": "0756e3094f8359f366488ea0a4694868a74d8e7f25527e07cff3eb61c85efdb3",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2449"
}

````
--- S120-035:X048
+++ S120-030:X049
@@ -1 +1 @@
-  const sse = <A>(descriptor: RequestDescriptor, requestOptions?: RequestOptions): AsyncIterable<A> => ({\n    async *[Symbol.asyncIterator]() {\n      const response = await execute(descriptor, requestOptions)\n      if (response.status !== descriptor.successStatus) await responseError(response, descriptor)\n      if (!isContentType(response, "text/event-stream")) {\n        try {\n          await response.body?.cancel()\n        } catch {}\n        throw new ClientError("UnsupportedContentType")\n      }\n      if (response.body === null) throw new ClientError("MalformedResponse")\n      const reader = response.body.getReader()\n      const decoder = new TextDecoder()\n      let buffer = ""\n      try {\n        while (true) {\n          let next: ReadableStreamReadResult<Uint8Array>\n          try {\n            next = await reader.read()\n          } catch (cause) {\n            throw new ClientError("Transport", { cause })\n          }\n          buffer += decoder.decode(next.value, { stream: !next.done })\n          if (buffer.length > 1_048_576) throw new ClientError("MalformedResponse")\n          const trailingCarriageReturn = !next.done && buffer.endsWith("\\r")\n          if (trailingCarriageReturn) buffer = buffer.slice(0, -1)\n          buffer = buffer.replaceAll("\\r\\n", "\\n").replaceAll("\\r", "\\n")\n          if (trailingCarriageReturn) buffer += "\\r"\n          if (next.done && buffer !== "") buffer += "\\n\\n"\n          let boundary = buffer.indexOf("\\n\\n")\n          while (boundary >= 0) {\n            const block = buffer.slice(0, boundary)\n            buffer = buffer.slice(boundary + 2)\n            const data = block.split("\\n").flatMap((line) => line.startsWith("data:") ? [line.slice(5).trimStart()] : []).join("\\n")\n            if (data !== "") {\n              try {\n                yield JSON.parse(data) as A\n              } catch (cause) {\n                throw new ClientError("MalformedResponse", { cause })\n              }\n            }\n            boundary = buffer.indexOf("\\n\\n")\n          }\n          if (next.done) return\n        }\n      } finally {\n        try {\n          await reader.cancel()\n        } catch {}\n        reader.releaseLock()\n      }\n    },\n  })
\ No newline at end of file
+  const sse = <A>(descriptor: RequestDescriptor, requestOptions?: RequestOptions): AsyncIterable<A> => ({\n    async *[Symbol.asyncIterator]() {\n      const response = await execute(descriptor, requestOptions)\n      if (response.status !== descriptor.successStatus) await responseError(response, descriptor)\n      if (!isContentType(response, "text/event-stream")) {\n        try {\n          await response.body?.cancel()\n        } catch { /* Cancellation may race a closed response; keep the request outcome. */ }\n        throw new ClientError("UnsupportedContentType")\n      }\n      if (response.body === null) throw new ClientError("MalformedResponse")\n      const reader = response.body.getReader()\n      const decoder = new TextDecoder()\n      let buffer = ""\n      try {\n        while (true) {\n          let next: ReadableStreamReadResult<Uint8Array>\n          try {\n            next = await reader.read()\n          } catch (cause) {\n            throw new ClientError("Transport", { cause })\n          }\n          buffer += decoder.decode(next.value, { stream: !next.done })\n          const trailingCarriageReturn = !next.done && buffer.endsWith("\\r")\n          if (trailingCarriageReturn) buffer = buffer.slice(0, -1)\n          buffer = buffer.replaceAll("\\r\\n", "\\n").replaceAll("\\r", "\\n")\n          if (trailingCarriageReturn) buffer += "\\r"\n          if (next.done && buffer !== "") buffer += "\\n\\n"\n          let boundary = buffer.indexOf("\\n\\n")\n          while (boundary >= 0) {\n            const block = buffer.slice(0, boundary)\n            buffer = buffer.slice(boundary + 2)\n            const data = block.split("\\n").flatMap((line) => line.startsWith("data:") ? [line.slice(5).trimStart()] : []).join("\\n")\n            if (data !== "") {\n              try {\n                yield JSON.parse(data) as A\n              } catch (cause) {\n                throw new ClientError("MalformedResponse", { cause })\n              }\n            }\n            boundary = buffer.indexOf("\\n\\n")\n          }\n          if (next.done) return\n        }\n      } finally {\n        try {\n          await reader.cancel()\n        } catch { /* Cancellation may race a closed response; keep the request outcome. */ }\n        reader.releaseLock()\n      }\n    },\n  })
\ No newline at end of file
````

## REUSE-120-R041

{
  "id": "REUSE-120-R041",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "tooling/httpapi-codegen/src/index.ts",
    "git_blob_sha": "bc1fb010eb8b6856a1dee1720caf3b142395db4f",
    "sha256": "e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9",
    "byte_length": 60208,
    "local_source_path": "_inputs/review118-current/tooling/httpapi-codegen/src/index.ts"
  },
  "byte_start": 2512,
  "byte_end_exclusive": 2625,
  "byte_length": 113,
  "sha256": "160eff20eaa70d450c22b04e8587ba697e7d153b385646e1c4dd41a866c1cf05",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2464"
}

````
const Manifest = Schema.fromJsonString(Schema.Array(Schema.String))
const manifestName = ".httpapi-codegen.json"
````

## REUSE-120-R042

{
  "id": "REUSE-120-R042",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/client/src/generated/.httpapi-codegen.json",
    "git_blob_sha": "190f92c2c10e6b0126e10ef23b217ef33688dd68",
    "sha256": "8c3b0fc3a95aed8ba5a2efe2033addb2e753444a15bc4b308f5deb618096b243",
    "byte_length": 1086,
    "local_source_path": "_work/review120-capture/old-promise-manifest.source"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1086,
  "byte_length": 1086,
  "sha256": "8c3b0fc3a95aed8ba5a2efe2033addb2e753444a15bc4b308f5deb618096b243",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2474"
}

````
[
  "actionsBindings-types.ts",
  "actionsBindings.ts",
  "actionsJobs-types-part-1.ts",
  "actionsJobs-types-part-2.ts",
  "actionsJobs-types.ts",
  "actionsJobs.ts",
  "actionsOperations-types-part-1.ts",
  "actionsOperations-types-part-2.ts",
  "actionsOperations-types.ts",
  "actionsOperations.ts",
  "actionsPipelines-types.ts",
  "actionsPipelines.ts",
  "actionsResources-types-part-1.ts",
  "actionsResources-types-part-2.ts",
  "actionsResources-types.ts",
  "actionsResources.ts",
  "actionsRuns-types-part-1.ts",
  "actionsRuns-types-part-2.ts",
  "actionsRuns-types-part-3.ts",
  "actionsRuns-types-part-4.ts",
  "actionsRuns-types.ts",
  "actionsRuns.ts",
  "actionsSource-types.ts",
  "actionsSource.ts",
  "actionsTransfers-types.ts",
  "actionsTransfers.ts",
  "actionsWorkflows-types-part-1.ts",
  "actionsWorkflows-types-part-2.ts",
  "actionsWorkflows-types.ts",
  "actionsWorkflows.ts",
  "client-error.ts",
  "client.ts",
  "errors.ts",
  "index.ts",
  "request.ts",
  "research-types.ts",
  "research.ts",
  "schedules-types.ts",
  "schedules.ts",
  "types.ts"
]
````

## REUSE-120-R043

{
  "id": "REUSE-120-R043",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated/.httpapi-codegen.json",
    "git_blob_sha": "9fcb59790658a841edc7ba21ed8b2576f398c04b",
    "sha256": "f76d26c34fbc7f0341c4f40f9d7ce983e320721740d384877c81d0e3a1366a07",
    "byte_length": 1445,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated/.httpapi-codegen.json"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1445,
  "byte_length": 1445,
  "sha256": "f76d26c34fbc7f0341c4f40f9d7ce983e320721740d384877c81d0e3a1366a07",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1834"
}

````
[
  "actionsBindings-types.ts",
  "actionsBindings.ts",
  "actionsJobs-types-part-1.ts",
  "actionsJobs-types-part-2.ts",
  "actionsJobs-types.ts",
  "actionsJobs.ts",
  "actionsOperations-types-part-1.ts",
  "actionsOperations-types-part-2.ts",
  "actionsOperations-types.ts",
  "actionsOperations.ts",
  "actionsPipelines-types.ts",
  "actionsPipelines.ts",
  "actionsResources-types-part-1.ts",
  "actionsResources-types-part-2.ts",
  "actionsResources-types.ts",
  "actionsResources.ts",
  "actionsRuns-types-part-1.ts",
  "actionsRuns-types-part-2.ts",
  "actionsRuns-types-part-3.ts",
  "actionsRuns-types-part-4.ts",
  "actionsRuns-types.ts",
  "actionsRuns.ts",
  "actionsSource-types.ts",
  "actionsSource.ts",
  "actionsTransfers-types.ts",
  "actionsTransfers.ts",
  "actionsWorkflows-types-part-1.ts",
  "actionsWorkflows-types-part-2.ts",
  "actionsWorkflows-types.ts",
  "actionsWorkflows.ts",
  "activity-types-part-1.ts",
  "activity-types-part-2.ts",
  "activity-types.ts",
  "activity.ts",
  "atlas-types-part-1.ts",
  "atlas-types-part-2.ts",
  "atlas-types-part-3.ts",
  "atlas-types-part-4.ts",
  "atlas-types-part-5.ts",
  "atlas-types-part-6.ts",
  "atlas-types-part-7.ts",
  "atlas-types.ts",
  "atlas.ts",
  "client-error.ts",
  "client.ts",
  "errors.ts",
  "index.ts",
  "models-types.ts",
  "models.ts",
  "request.ts",
  "research-types.ts",
  "research.ts",
  "schedules-types.ts",
  "schedules.ts",
  "types.ts"
]
````

## REUSE-120-R044

{
  "id": "REUSE-120-R044",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/client/src/generated-effect/.httpapi-codegen.json",
    "git_blob_sha": "4caf4225fe4d24c569bcdc5b4c4310580cea4bbb",
    "sha256": "4e839ccacb669ba2392da1a5173c08c6636c0b64f86f8faa79b0051969bd7285",
    "byte_length": 300,
    "local_source_path": "_work/review120-capture/old-effect-manifest.source"
  },
  "byte_start": 0,
  "byte_end_exclusive": 300,
  "byte_length": 300,
  "sha256": "4e839ccacb669ba2392da1a5173c08c6636c0b64f86f8faa79b0051969bd7285",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2589"
}

````
[
  "actionsBindings.ts",
  "actionsJobs.ts",
  "actionsOperations.ts",
  "actionsPipelines.ts",
  "actionsResources.ts",
  "actionsRuns.ts",
  "actionsSource.ts",
  "actionsTransfers.ts",
  "actionsWorkflows.ts",
  "client-error.ts",
  "client.ts",
  "index.ts",
  "research.ts",
  "schedules.ts"
]
````

## REUSE-120-R045

{
  "id": "REUSE-120-R045",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated-effect/.httpapi-codegen.json",
    "git_blob_sha": "649f772e74fe8eec764fe221700d11853962d9c6",
    "sha256": "295e1aafa18f26d118427a95df3d4c3898c8c6f167ee4ac929c3e80f83297182",
    "byte_length": 346,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated-effect/.httpapi-codegen.json"
  },
  "byte_start": 0,
  "byte_end_exclusive": 346,
  "byte_length": 346,
  "sha256": "295e1aafa18f26d118427a95df3d4c3898c8c6f167ee4ac929c3e80f83297182",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-request-118.md:fence:1902"
}

````
[
  "actionsBindings.ts",
  "actionsJobs.ts",
  "actionsOperations.ts",
  "actionsPipelines.ts",
  "actionsResources.ts",
  "actionsRuns.ts",
  "actionsSource.ts",
  "actionsTransfers.ts",
  "actionsWorkflows.ts",
  "activity.ts",
  "atlas.ts",
  "client-error.ts",
  "client.ts",
  "index.ts",
  "models.ts",
  "research.ts",
  "schedules.ts"
]
````

## REUSE-120-R046

{
  "id": "REUSE-120-R046",
  "kind": "PREVIOUSLY_DELIVERED_DERIVED_DIFF_OF_LITERAL_RANGES",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/client/src/generated/.httpapi-codegen.json",
    "git_blob_sha": "190f92c2c10e6b0126e10ef23b217ef33688dd68",
    "sha256": "8c3b0fc3a95aed8ba5a2efe2033addb2e753444a15bc4b308f5deb618096b243",
    "byte_length": 1086,
    "local_source_path": "_work/review120-capture/old-promise-manifest.source"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated/.httpapi-codegen.json",
    "git_blob_sha": "9fcb59790658a841edc7ba21ed8b2576f398c04b",
    "sha256": "f76d26c34fbc7f0341c4f40f9d7ce983e320721740d384877c81d0e3a1366a07",
    "byte_length": 1445,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated/.httpapi-codegen.json"
  },
  "old_byte_start": 0,
  "old_byte_end_exclusive": 1086,
  "new_byte_start": 0,
  "new_byte_end_exclusive": 1445,
  "byte_length": 655,
  "sha256": "a86bf31db23dd02465eab669a28da211d333e79594d5b104cd6d5bcf2dedb7d3",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2640"
}

````
--- S120-036:X050
+++ S120-037:X051
@@ -29,10 +29,25 @@
   "actionsWorkflows-types-part-2.ts",
   "actionsWorkflows-types.ts",
   "actionsWorkflows.ts",
+  "activity-types-part-1.ts",
+  "activity-types-part-2.ts",
+  "activity-types.ts",
+  "activity.ts",
+  "atlas-types-part-1.ts",
+  "atlas-types-part-2.ts",
+  "atlas-types-part-3.ts",
+  "atlas-types-part-4.ts",
+  "atlas-types-part-5.ts",
+  "atlas-types-part-6.ts",
+  "atlas-types-part-7.ts",
+  "atlas-types.ts",
+  "atlas.ts",
   "client-error.ts",
   "client.ts",
   "errors.ts",
   "index.ts",
+  "models-types.ts",
+  "models.ts",
   "request.ts",
   "research-types.ts",
   "research.ts",
````

## REUSE-120-R047

{
  "id": "REUSE-120-R047",
  "kind": "PREVIOUSLY_DELIVERED_DERIVED_DIFF_OF_LITERAL_RANGES",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/client/src/generated-effect/.httpapi-codegen.json",
    "git_blob_sha": "4caf4225fe4d24c569bcdc5b4c4310580cea4bbb",
    "sha256": "4e839ccacb669ba2392da1a5173c08c6636c0b64f86f8faa79b0051969bd7285",
    "byte_length": 300,
    "local_source_path": "_work/review120-capture/old-effect-manifest.source"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated-effect/.httpapi-codegen.json",
    "git_blob_sha": "649f772e74fe8eec764fe221700d11853962d9c6",
    "sha256": "295e1aafa18f26d118427a95df3d4c3898c8c6f167ee4ac929c3e80f83297182",
    "byte_length": 346,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated-effect/.httpapi-codegen.json"
  },
  "old_byte_start": 0,
  "old_byte_end_exclusive": 300,
  "new_byte_start": 0,
  "new_byte_end_exclusive": 346,
  "byte_length": 269,
  "sha256": "ec86b592882d38791b74af55df2faad9a347dddfa0a6aea413b327e8d83391dd",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2676"
}

````
--- S120-038:X052
+++ S120-039:X053
@@ -8,9 +8,12 @@
   "actionsSource.ts",
   "actionsTransfers.ts",
   "actionsWorkflows.ts",
+  "activity.ts",
+  "atlas.ts",
   "client-error.ts",
   "client.ts",
   "index.ts",
+  "models.ts",
   "research.ts",
   "schedules.ts"
 ]
````

## REUSE-120-R048

{
  "id": "REUSE-120-R048",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/sdk-next/test/import-boundaries.test.ts",
    "git_blob_sha": "67768189e194eafe084bd2296ca9075e69ac8a4b",
    "sha256": "63a01bae854c4bf01c5a88e5230179268c59e3adad4d66bda0b56c51eb6804a4",
    "byte_length": 1906,
    "local_source_path": "_inputs/review118-current/packages/sdk-next/test/import-boundaries.test.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1906,
  "byte_length": 1906,
  "sha256": "63a01bae854c4bf01c5a88e5230179268c59e3adad4d66bda0b56c51eb6804a4",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2701"
}

````
import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join, resolve, sep } from "node:path"

const directory = resolve(import.meta.dir, "..")
const client = resolve(import.meta.dir, "../../client")
const core = resolve(import.meta.dir, "../../core")
const server = resolve(import.meta.dir, "../../server")

test("bundles the client and in-memory host", async () => {
  const inputs = await bundleInputs()

  expect(within(inputs, client).length).toBeGreaterThan(0)
  expect(within(inputs, core).length).toBeGreaterThan(0)
  expect(within(inputs, server).length).toBeGreaterThan(0)
})

async function bundleInputs() {
  const temporary = await mkdtemp(join(import.meta.dir, ".import-boundary-"))
  const entrypoint = join(temporary, "index.ts")
  const metafile = join(temporary, "meta.json")
  try {
    await Bun.write(entrypoint, 'export * from "@orchestra/sdk-next"')
    const child = Bun.spawn(
      [
        process.execPath,
        "build",
        entrypoint,
        "--target=bun",
        "--format=esm",
        "--packages=bundle",
        `--metafile=${metafile}`,
        `--outdir=${join(temporary, "out")}`,
      ],
      { cwd: directory, stdout: "pipe", stderr: "pipe" },
    )
    const [exitCode, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ])
    if (exitCode !== 0) throw new Error(stdout + stderr)
    const metadata = await Bun.file(metafile).json()
    return Object.keys(metadata.inputs).map((input) => resolve(directory, input))
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

function within(inputs: ReadonlyArray<string>, directory: string) {
  const prefix = directory.endsWith(sep) ? directory : directory + sep
  return inputs.filter((input) => input === directory || input.startsWith(prefix))
}
````

## REUSE-120-R049

{
  "id": "REUSE-120-R049",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/test/client-contract-identity.test.ts",
    "git_blob_sha": "6438c7f63dc24ec9406f56be0f451c0e9c49bf9c",
    "sha256": "122799d92aee38fdf9a64316bcf31861df53fcf9d484cdda1566f0c559a151b9",
    "byte_length": 3077,
    "local_source_path": "_inputs/review118-current/packages/server/test/client-contract-identity.test.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 3077,
  "byte_length": 3077,
  "sha256": "122799d92aee38fdf9a64316bcf31861df53fcf9d484cdda1566f0c559a151b9",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2764"
}

````
import { expect, test } from "bun:test"
import { Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Location as CoreLocation } from "@orchestra/core/location"
import { ModelV2 } from "@orchestra/core/model"
import { SessionV2 } from "@orchestra/core/session"
import { SessionInput as CoreSessionInput } from "@orchestra/core/session/input"
import { SessionMessage as CoreSessionMessage } from "@orchestra/core/session/message"
import { Prompt as CorePrompt } from "@orchestra/core/session/prompt"
import { Agent } from "@orchestra/schema/agent"
import { Location } from "@orchestra/schema/location"
import { Model } from "@orchestra/schema/model"
import { Project } from "@orchestra/schema/project"
import { Provider } from "@orchestra/schema/provider"
import { Prompt } from "@orchestra/schema/prompt"
import { Session } from "@orchestra/schema/session"
import { SessionInput } from "@orchestra/schema/session-input"
import { SessionMessage } from "@orchestra/schema/session-message"
import { Workspace } from "@orchestra/schema/workspace"
import { Api } from "@orchestra/server/api"
import { compile, emitPromise } from "@orchestra/httpapi-codegen"
import { ClientApi, endpointNames, groupNames, omitEndpoints } from "@orchestra/client/contract"

test("Core and Server reuse the authoritative Schema and Protocol values", () => {
  expect(AgentV2.ID).toBe(Agent.ID)
  expect(CoreLocation.Ref).toBe(Location.Ref)
  expect(ModelV2.Ref).toBe(Model.Ref)
  expect(SessionV2.Info).toBe(Session.Info)
  expect(CoreSessionInput.Admitted).toBe(SessionInput.Admitted)
  expect(CoreSessionMessage.Message).toBe(SessionMessage.Message)
  expect(CorePrompt).toBe(Prompt)
  expect(Api.groups["server.session"].identifier).toBe("server.session")
  expect(Object.keys(ClientApi.groups)).toEqual(Object.keys(Api.groups))
  expect(Session.ID.create()).toStartWith("ses_")
  expect<string>(Project.ID.global).toBe("global")
  expect<string>(Provider.ID.anthropic).toBe("anthropic")
  expect(Workspace.ID.create()).toStartWith("wrk_")
})

test("client and Server contracts generate identically", () => {
  const server = compile(Api, { groupNames, endpointNames, omitEndpoints })
  const client = compile(ClientApi, { groupNames, endpointNames, omitEndpoints })

  expect(emitPromise(client)).toEqual(emitPromise(server))
})

test("shared DTO schemas construct and decode plain objects", () => {
  const made = Prompt.make({ text: "hello" })
  const decoded = Schema.decodeUnknownSync(Prompt)({ text: "hello" })
  const content = Schema.decodeUnknownSync(SessionMessage.AssistantText)({ type: "text", id: "part_1", text: "hi" })

  expect(Object.getPrototypeOf(made)).toBe(Object.prototype)
  expect(Object.getPrototypeOf(decoded)).toBe(Object.prototype)
  expect(Object.getPrototypeOf(content)).toBe(Object.prototype)
  expect(Prompt.ast.annotations?.identifier).toBe("Prompt")
  expect(SessionMessage.AssistantText.ast.annotations?.identifier).toBe("Session.Message.Assistant.Text")
  expect(CoreSessionMessage.AssistantText).toBe(SessionMessage.AssistantText)
})
````

## REUSE-120-R050

{
  "id": "REUSE-120-R050",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/test/type-conformance.test.ts",
    "git_blob_sha": "64f98d31bfc798b556e7d88f34d35116e89d9353",
    "sha256": "86191cde20c21a05d00e6f429ba4e702a7972b91b38b5ba8b58f6db94e1a49f1",
    "byte_length": 5579,
    "local_source_path": "_inputs/review118-current/packages/client/test/type-conformance.test.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 5579,
  "byte_length": 5579,
  "sha256": "86191cde20c21a05d00e6f429ba4e702a7972b91b38b5ba8b58f6db94e1a49f1",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2832"
}

````
import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { compile, emitPromise } from "@orchestra/httpapi-codegen"
import { ClientApi, endpointNames, groupNames, omitEndpoints } from "../src/contract"

test("named Session and Atlas outputs preserve the endpoint's encoded types", async () => {
  const root = fileURLToPath(new URL("../", import.meta.url))
  const dir = await mkdtemp(join(root, "test/.type-conformance-"))
  const contract = compile(ClientApi, { groupNames, endpointNames, omitEndpoints })
  const structural = emitPromise({
    groups: contract.groups
      .filter((group) => ["sessions", "atlas"].includes(group.identifier))
      .map((group) => ({
        ...group,
        endpoints: group.endpoints.filter((endpoint) =>
          ["events", "history", "workspaceImpact"].includes(endpoint.operation.name),
        ),
      })),
  }).files.find((file) => file.path === "types.ts")
  expect(structural).toBeDefined()
  if (!structural) throw new Error("Missing structural endpoint types")

  try {
    await Bun.write(join(dir, "structural.ts"), structural.content)
    await Bun.write(join(dir, "tsconfig.json"), JSON.stringify({ extends: "../../tsconfig.json", include: ["*.ts"] }))
    await Bun.write(
      join(dir, "proof.ts"),
      `import type { SessionsEventsOutput, SessionsHistoryOutput, AtlasWorkspaceImpactOutput } from "../../src/generated/types"
import type { SessionEventEncoded } from "../../src/wire"
type Assert<T extends true> = T
type StructuralEvents = import("./structural").SessionsEventsOutput
type StructuralHistory = import("./structural").SessionsHistoryOutput
type StructuralImpact = import("./structural").AtlasWorkspaceImpactOutput
export type ImpactForward = Assert<[AtlasWorkspaceImpactOutput] extends [StructuralImpact] ? true : false>
export type ImpactBackward = Assert<[StructuralImpact] extends [AtlasWorkspaceImpactOutput] ? true : false>
type ImpactReport = Extract<AtlasWorkspaceImpactOutput["data"], { readonly state: "ok" }>
export type ImpactReportPresent = Assert<[ImpactReport] extends [never] ? false : true>
type OrientationKind = NonNullable<ImpactReport["orientations"]>[number]["kind"]
type DeliveryOperation = NonNullable<ImpactReport["deliveries"]>[number]["operationId"]
export type ImpactOrientation = Assert<OrientationKind extends "own-pack" | "memory-record" ? true : false>
export type ImpactOrientationKinds = Assert<"own-pack" | "memory-record" extends OrientationKind ? true : false>
export type ImpactReceipt = Assert<DeliveryOperation extends string ? true : false>
export type ImpactReceiptId = Assert<string extends DeliveryOperation ? true : false>
export type EventsForward = Assert<[SessionsEventsOutput] extends [StructuralEvents] ? true : false>
export type EventsBackward = Assert<[StructuralEvents] extends [SessionsEventsOutput] ? true : false>
export type EventsCanonical = Assert<[SessionsEventsOutput] extends [SessionEventEncoded] ? true : false>
export type HistoryForward = Assert<[SessionsHistoryOutput] extends [StructuralHistory] ? true : false>
export type HistoryBackward = Assert<[StructuralHistory] extends [SessionsHistoryOutput] ? true : false>
type EventStep = Extract<SessionsEventsOutput, { readonly type: "session.next.step.ended" }>["data"]
type HistoryStep = Extract<SessionsHistoryOutput["data"][number], { readonly type: "session.next.step.ended" }>["data"]
type Tool = Extract<SessionsHistoryOutput["data"][number], { readonly type: "session.next.tool.success" }>["data"]
export type EventTimestamp = Assert<EventStep["timestamp"] extends number ? true : false>
export type HistoryTimestamp = Assert<HistoryStep["timestamp"] extends number ? true : false>
export type EventUsageOptional = Assert<{} extends Pick<EventStep, "usageKnown"> ? true : false>
export type HistoryUsageOptional = Assert<{} extends Pick<HistoryStep, "usageKnown"> ? true : false>
export type EventUsageBoolean = Assert<Exclude<EventStep["usageKnown"], undefined> extends boolean ? true : false>
export type HistoryUsageBoolean = Assert<Exclude<HistoryStep["usageKnown"], undefined> extends boolean ? true : false>
export type EventTokens = Assert<EventStep["tokens"]["cache"]["read"] extends number ? true : false>
export type HistoryTokens = Assert<HistoryStep["tokens"]["cache"]["write"] extends number ? true : false>
export type HistoryNull = Assert<null extends Tool["structured"][string] ? true : false>
// @ts-expect-error Wire timestamps are numeric, not decoded DateTime or strings.
export type RejectTimestamp = Assert<string extends EventStep["timestamp"] ? true : false>
// @ts-expect-error Historical wire timestamps are numeric.
export type RejectHistoryTimestamp = Assert<string extends HistoryStep["timestamp"] ? true : false>
// @ts-expect-error usageKnown is boolean when present.
export type RejectUsage = Assert<string extends EventStep["usageKnown"] ? true : false>
// @ts-expect-error JSON history excludes non-JSON functions.
export type RejectFunction = Assert<(() => void) extends Tool["structured"][string] ? true : false>
`,
    )
    const result = Bun.spawn(["bun", "typecheck", "--project", join(dir, "tsconfig.json")], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    })
    const output = await Promise.all([new Response(result.stdout).text(), new Response(result.stderr).text()])
    expect(await result.exited, output.join("\n")).toBe(0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}, 30_000)
````

## REUSE-120-R051

{
  "id": "REUSE-120-R051",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/test/effect.test.ts",
    "git_blob_sha": "63b5aab18dacd0867f0003b883c63bf1ee9245d6",
    "sha256": "a9aa0bb0af0f0fea62003efe897f90efeeab84c3338c1457c2067aea84185d73",
    "byte_length": 11037,
    "local_source_path": "_inputs/review118-current/packages/client/test/effect.test.ts"
  },
  "byte_start": 9985,
  "byte_end_exclusive": 11037,
  "byte_length": 1052,
  "sha256": "d570358edbe9386d94cfe3d09addc77ed5bae90efde2a056128b537efeb116aa",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2923"
}

````
test.each(["stage", "clear", "commit"] as const)(
  "sessions.%s decodes the declared Effect busy conflict",
  async (operation) => {
    const declared = { _tag: "ConflictError", message: "Session is busy", resource: "session" }
    const httpClient = HttpClient.make((request) =>
      Effect.succeed(HttpClientResponse.fromWeb(request, Response.json(declared, { status: 409 }))),
    )
    const error = await Effect.gen(function* () {
      const client = yield* Orchestra.make({ baseUrl: "http://localhost:3000" })
      const sessionID = Session.ID.make("ses_test")
      if (operation === "stage")
        return yield* client.sessions
          .stage({
            sessionID,
            messageID: SessionMessage.ID.make("msg_test"),
          })
          .pipe(Effect.flip)
      return yield* client.sessions[operation]({ sessionID }).pipe(Effect.flip)
    }).pipe(Effect.provideService(HttpClient.HttpClient, httpClient), Effect.runPromise)
    expect(error).toBeInstanceOf(ConflictError)
    expect(error).toMatchObject(declared)
  },
)
````

## REUSE-120-R052

{
  "id": "REUSE-120-R052",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/test/promise.test.ts",
    "git_blob_sha": "1d54feb179564885693d6df8ee87d814f82b95a1",
    "sha256": "a411397d3f0cf5fbd3464057313674b414359cf183dfa963ef624af7a5d925e2",
    "byte_length": 19706,
    "local_source_path": "_inputs/review118-current/packages/client/test/promise.test.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 337,
  "byte_length": 337,
  "sha256": "73a2b5f345b355a164d982a7c6c55aabcc706d8875c2f069e159f4ec9c042488",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2954"
}

````
import { expect, test } from "bun:test"
import { ClientApi, groupNames, omitEndpoints } from "../src/contract"
import {
  isConflictError,
  isInvalidRequestError,
  isResearchArtifactNotFoundError,
  isServiceUnavailableError,
  isSessionNotFoundError,
  isUnauthorizedError,
  Orchestra,
  type ResearchArtifactOutput,
} from "../src"
````

## REUSE-120-R053

{
  "id": "REUSE-120-R053",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/test/promise.test.ts",
    "git_blob_sha": "1d54feb179564885693d6df8ee87d814f82b95a1",
    "sha256": "a411397d3f0cf5fbd3464057313674b414359cf183dfa963ef624af7a5d925e2",
    "byte_length": 19706,
    "local_source_path": "_inputs/review118-current/packages/client/test/promise.test.ts"
  },
  "byte_start": 8867,
  "byte_end_exclusive": 13105,
  "byte_length": 4238,
  "sha256": "c2ca7a21affa2ae5a725ec50c53b555a2c08903c9840a73573b1e2c9089e0e6e",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:2974"
}

````
test("events.subscribe delivers large valid frames across chunks and at EOF", async () => {
  const first = { id: "evt_ok", type: "server.connected", data: {} }
  const large = ["evt_large", "evt_eof"].map((id) => ({
    id,
    type: "session.next.synthetic",
    data: {
      timestamp: 1_717_171_717_000,
      sessionID: "ses_test",
      messageID: `msg_${id}`,
      text: "é🌍".repeat(400_000),
    },
  }))
  const final = new TextEncoder().encode(`data: ${JSON.stringify(large[1])}`)
  const chunks = [
    new TextEncoder().encode(`data: ${JSON.stringify(first)}\r\n\r\ndata: ${JSON.stringify(large[0])}\r\n\r\n`),
    final.subarray(0, final.length - 7),
    final.subarray(final.length - 7),
  ]
  const stream = new ReadableStream({
    pull(controller) {
      const chunk = chunks.shift()
      if (chunk) return controller.enqueue(chunk)
      controller.close()
    },
  })
  const client = Orchestra.make({
    baseUrl: "http://localhost:3000",
    fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
  })
  const iterator = client.events.subscribe()[Symbol.asyncIterator]()
  expect(await iterator.next()).toEqual({ done: false, value: first })
  expect(await iterator.next()).toEqual({ done: false, value: large[0] })
  expect(await iterator.next()).toEqual({ done: false, value: large[1] })
  expect(await iterator.next()).toEqual({ done: true, value: undefined })
  expect(stream.locked).toBe(false)
})

test("events.subscribe ignores a non-data remainder at real EOF", async () => {
  const first = { id: "evt_ok", type: "server.connected", data: {} }
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(first)}\n\n` + "x".repeat(1_048_577)))
      controller.close()
    },
  })
  const client = Orchestra.make({
    baseUrl: "http://localhost:3000",
    fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
  })
  const events = []
  for await (const event of client.events.subscribe()) events.push(event)
  expect(events).toEqual([first])
  expect(stream.locked).toBe(false)
})

for (const malformed of [false, true]) {
  test(`events.subscribe cancels its reader and releases its lock on ${malformed ? "malformed JSON" : "consumer return"}`, async () => {
    const cancellations: unknown[] = []
    const first = { id: "evt_ok", type: "server.connected", data: {} }
    // Leave the source open so cancellation must reach the actual underlying stream.
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`data: ${malformed ? "{not-json}" : JSON.stringify(first)}\n\n`))
      },
      cancel(reason) {
        cancellations.push(reason)
      },
    })
    const client = Orchestra.make({
      baseUrl: "http://localhost:3000",
      fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
    })
    const iterator = client.events.subscribe()[Symbol.asyncIterator]()
    if (malformed) {
      expect(await iterator.next().catch((error: unknown) => error)).toMatchObject({
        name: "ClientError", reason: "MalformedResponse",
      })
    }
    if (!malformed) {
      expect(await iterator.next()).toEqual({ done: false, value: first })
      expect(iterator.return).toBeDefined()
      await iterator.return?.()
    }
    expect(cancellations).toHaveLength(1)
    expect(stream.locked).toBe(false)
    const reader = stream.getReader()
    expect(await reader.read()).toEqual({ done: true, value: undefined })
    reader.releaseLock()
  })
}

test("events.subscribe terminates on malformed Promise SSE data", async () => {
  const client = Orchestra.make({
    baseUrl: "http://localhost:3000",
    fetch: async () => new Response("data: {not-json}\n\n", { headers: { "content-type": "text/event-stream" } }),
  })

  const next = client.events.subscribe()[Symbol.asyncIterator]().next()
  expect(
    await next.then(
      () => {
        throw new Error("Expected promise to reject")
      },
      (error: unknown) => error,
    ),
  ).toMatchObject({
    name: "ClientError",
    reason: "MalformedResponse",
  })
})

````

## REUSE-120-R054

{
  "id": "REUSE-120-R054",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/test/effect.test.ts",
    "git_blob_sha": "63b5aab18dacd0867f0003b883c63bf1ee9245d6",
    "sha256": "a9aa0bb0af0f0fea62003efe897f90efeeab84c3338c1457c2067aea84185d73",
    "byte_length": 11037,
    "local_source_path": "_inputs/review118-current/packages/client/test/effect.test.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 332,
  "byte_length": 332,
  "sha256": "f3d35497d381583d3d586582eba5916c17bf531d1bfb28550ebb498794257f0c",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:3093"
}

````
import { expect, test } from "bun:test"
import { DateTime, Effect, Stream } from "effect"
import { HttpClient, HttpClientResponse } from "effect/unstable/http"
import { ConflictError } from "@orchestra/protocol/errors"
import { AbsolutePath, Agent, Location, Model, Orchestra, Prompt, Session, SessionMessage } from "../src/effect"
````

## REUSE-120-R055

{
  "id": "REUSE-120-R055",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 126,
  "byte_end_exclusive": 269,
  "byte_length": 143,
  "sha256": "7ee25840fe96cb93011c2775cf21b277715504b12e7942146ce0b44122136575",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:3108:no-final-lf"
}

````
"Read status is source inspection, never execution or semantic acceptance. Literal indexing does not claim every implementation body was read."
````

## REUSE-120-R056

{
  "id": "REUSE-120-R056",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/source-manifest.json",
    "git_blob_sha": "7734388564a69712caea6ae92aff6affc9e1dcce",
    "sha256": "0128bbaf6f49cd47701c61f2dbf7bd30905565714ef7b9c9a4a44d8612bdc56c",
    "byte_length": 178587,
    "local_source_path": "_work/review120-capture/hist-source-manifest.source"
  },
  "byte_start": 696,
  "byte_end_exclusive": 1367,
  "byte_length": 671,
  "sha256": "4831384720d5e2daccb5d16e60a430068916f718850ce5bbff445e1d0e1f642a",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:3119:no-final-lf"
}

````
    {
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
      "path": "docs/architecture/phase-plans/70-90-briefs/EXP-PROTOCOL.md",
      "git_blob_sha": "ec98f67b2646c04b3c71e0bef28f5fc121a0fe43",
      "sha256": "a8b24da0ea4c35e85a72da05899d2f73b788ee0557a570f2754de8704db0d52e",
      "byte_length": 4259,
      "capture_path": "sources/docs/architecture/phase-plans/70-90-briefs/EXP-PROTOCOL.md",
      "capture_method": "GitHub connector fetch_file base64, decoded unchanged",
      "display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/1cde2ff7a71bcf7aecb5d030917b577165135d38/docs/architecture/phase-plans/70-90-briefs/EXP-PROTOCOL.md"
    }
````

## REUSE-120-R057

{
  "id": "REUSE-120-R057",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/source-manifest.json",
    "git_blob_sha": "7734388564a69712caea6ae92aff6affc9e1dcce",
    "sha256": "0128bbaf6f49cd47701c61f2dbf7bd30905565714ef7b9c9a4a44d8612bdc56c",
    "byte_length": 178587,
    "local_source_path": "_work/review120-capture/hist-source-manifest.source"
  },
  "byte_start": 1369,
  "byte_end_exclusive": 2034,
  "byte_length": 665,
  "sha256": "8a79a4803012f54ac6838a6b530f025dc6ffecf0c10f02dd773a4f9995f5643f",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:3139:no-final-lf"
}

````
    {
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
      "path": "docs/architecture/phase-plans/70-90-briefs/EXP-SCHEMA.md",
      "git_blob_sha": "0723a992ae4efdeec7c236c34c98d3348943fabe",
      "sha256": "be6cc13b66cf15b792850aef0a3c073f452d29a92b5404a37b196c556575a30f",
      "byte_length": 4217,
      "capture_path": "sources/docs/architecture/phase-plans/70-90-briefs/EXP-SCHEMA.md",
      "capture_method": "GitHub connector fetch_file base64, decoded unchanged",
      "display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/1cde2ff7a71bcf7aecb5d030917b577165135d38/docs/architecture/phase-plans/70-90-briefs/EXP-SCHEMA.md"
    }
````

## REUSE-120-R058

{
  "id": "REUSE-120-R058",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/source-manifest.json",
    "git_blob_sha": "7734388564a69712caea6ae92aff6affc9e1dcce",
    "sha256": "0128bbaf6f49cd47701c61f2dbf7bd30905565714ef7b9c9a4a44d8612bdc56c",
    "byte_length": 178587,
    "local_source_path": "_work/review120-capture/hist-source-manifest.source"
  },
  "byte_start": 2036,
  "byte_end_exclusive": 2701,
  "byte_length": 665,
  "sha256": "25d09a3af557675ca1261bd732fa8604b155a860fa98844b36936e12d60b337f",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:3159:no-final-lf"
}

````
    {
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
      "path": "docs/architecture/phase-plans/70-90-briefs/EXP-SERVER.md",
      "git_blob_sha": "85b089a295aaaff6c0df459d7c0eb50b63b04465",
      "sha256": "c71baa9e20d0e0c137206f7c7f76fd9dca0e1b0c0b92a782c0bd29d7b50b7195",
      "byte_length": 4217,
      "capture_path": "sources/docs/architecture/phase-plans/70-90-briefs/EXP-SERVER.md",
      "capture_method": "GitHub connector fetch_file base64, decoded unchanged",
      "display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/1cde2ff7a71bcf7aecb5d030917b577165135d38/docs/architecture/phase-plans/70-90-briefs/EXP-SERVER.md"
    }
````

## REUSE-120-R059

{
  "id": "REUSE-120-R059",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/source-manifest.json",
    "git_blob_sha": "7734388564a69712caea6ae92aff6affc9e1dcce",
    "sha256": "0128bbaf6f49cd47701c61f2dbf7bd30905565714ef7b9c9a4a44d8612bdc56c",
    "byte_length": 178587,
    "local_source_path": "_work/review120-capture/hist-source-manifest.source"
  },
  "byte_start": 2703,
  "byte_end_exclusive": 3356,
  "byte_length": 653,
  "sha256": "e9bd72f5a0a75f7867e811e6c491283eee3604df0725c41884cc7a5590539e8d",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:3179:no-final-lf"
}

````
    {
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
      "path": "docs/architecture/phase-plans/70-90-briefs/RN-SDK.md",
      "git_blob_sha": "debd73947ef46953ef83a743f7568d3b7e36d5e0",
      "sha256": "87c154f22a75842a8ef39db898485e329ca0256b042810479e82bfdcf0700278",
      "byte_length": 4933,
      "capture_path": "sources/docs/architecture/phase-plans/70-90-briefs/RN-SDK.md",
      "capture_method": "GitHub connector fetch_file base64, decoded unchanged",
      "display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/1cde2ff7a71bcf7aecb5d030917b577165135d38/docs/architecture/phase-plans/70-90-briefs/RN-SDK.md"
    }
````

## REUSE-120-R060

{
  "id": "REUSE-120-R060",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/surface-index.json",
    "git_blob_sha": "0075a2d899e3e4e5ac2f9d9a6e2869b668c0823d",
    "sha256": "93accdde3698097860bd203fec193327b0b8f2a7c433efd6f1ae97f5420b1ee1",
    "byte_length": 637247,
    "local_source_path": "_work/review120-capture/hist-surface-index.source"
  },
  "byte_start": 2243,
  "byte_end_exclusive": 2647,
  "byte_length": 404,
  "sha256": "944047e9c4e66f2e063aa9d116bf1d08cfb7de8c63c8f081cd9b775fc7917b82",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:3201:no-final-lf"
}

````
[
        {
          "line": 1,
          "text": "import { makeDefaultApi } from \"@orchestra/protocol/api\""
        },
        {
          "line": 2,
          "text": "import { InvalidRequestError, SessionNotFoundError } from \"@orchestra/protocol/errors\""
        },
        {
          "line": 3,
          "text": "import { HttpApiMiddleware } from \"effect/unstable/httpapi\""
        }
      ]
````

## REUSE-120-R061

{
  "id": "REUSE-120-R061",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/surface-index.json",
    "git_blob_sha": "0075a2d899e3e4e5ac2f9d9a6e2869b668c0823d",
    "sha256": "93accdde3698097860bd203fec193327b0b8f2a7c433efd6f1ae97f5420b1ee1",
    "byte_length": 637247,
    "local_source_path": "_work/review120-capture/hist-surface-index.source"
  },
  "byte_start": 13032,
  "byte_end_exclusive": 19909,
  "byte_length": 6877,
  "sha256": "2e423974e5206e411a4871424f5339568878598cab3f6cd1e042023975141634",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.md:fence:3227:no-final-lf"
}

````
[
        {
          "line": 1,
          "text": "import { Context } from \"effect\""
        },
        {
          "line": 2,
          "text": "import { HttpApi, HttpApiGroup, HttpApiMiddleware, OpenApi } from \"effect/unstable/httpapi\""
        },
        {
          "line": 3,
          "text": "import { SchemaErrorMiddleware } from \"./middleware/schema-error\""
        },
        {
          "line": 4,
          "text": "import { MessageGroup } from \"./groups/message\""
        },
        {
          "line": 5,
          "text": "import { ModelGroup } from \"./groups/model\""
        },
        {
          "line": 6,
          "text": "import { ProviderGroup } from \"./groups/provider\""
        },
        {
          "line": 7,
          "text": "import { makeSessionGroup } from \"./groups/session\""
        },
        {
          "line": 8,
          "text": "import { makePermissionGroup } from \"./groups/permission\""
        },
        {
          "line": 9,
          "text": "import { makeFileSystemGroup } from \"./groups/fs\""
        },
        {
          "line": 10,
          "text": "import { VcsGroup } from \"./groups/vcs\""
        },
        {
          "line": 11,
          "text": "import { CommandGroup } from \"./groups/command\""
        },
        {
          "line": 12,
          "text": "import { McpGroup } from \"./groups/mcp\""
        },
        {
          "line": 13,
          "text": "import { LspGroup } from \"./groups/lsp\""
        },
        {
          "line": 14,
          "text": "import { FormatterGroup } from \"./groups/formatter\""
        },
        {
          "line": 15,
          "text": "import { SkillGroup } from \"./groups/skill\""
        },
        {
          "line": 16,
          "text": "import { BehaviorGroup } from \"./groups/behavior\""
        },
        {
          "line": 17,
          "text": "import { EventGroup, makeEventGroup } from \"./groups/event\""
        },
        {
          "line": 18,
          "text": "import type { Definition } from \"@orchestra/schema/event\""
        },
        {
          "line": 19,
          "text": "import { AgentGroup } from \"./groups/agent\""
        },
        {
          "line": 20,
          "text": "import { HealthGroup } from \"./groups/health\""
        },
        {
          "line": 21,
          "text": "import { InstallationGroup } from \"./groups/installation\""
        },
        {
          "line": 22,
          "text": "import { PtyGroup } from \"./groups/pty\""
        },
        {
          "line": 23,
          "text": "import { makeQuestionGroup } from \"./groups/question\""
        },
        {
          "line": 24,
          "text": "import { ReferenceGroup } from \"./groups/reference\""
        },
        {
          "line": 25,
          "text": "import { Authorization } from \"./middleware/authorization\""
        },
        {
          "line": 26,
          "text": "import { LocationGroup } from \"./groups/location\""
        },
        {
          "line": 27,
          "text": "import { IntegrationGroup } from \"./groups/integration\""
        },
        {
          "line": 28,
          "text": "import { CredentialGroup } from \"./groups/credential\""
        },
        {
          "line": 29,
          "text": "import { ProjectCopyGroup } from \"./groups/project-copy\""
        },
        {
          "line": 30,
          "text": "import { ProjectGroup } from \"./groups/project\""
        },
        {
          "line": 31,
          "text": "import { LeanGroup } from \"./groups/lean\""
        },
        {
          "line": 32,
          "text": "import { RagStudioGroup } from \"./groups/rag-studio\""
        },
        {
          "line": 33,
          "text": "import { AtlasGroup } from \"./groups/atlas\""
        },
        {
          "line": 34,
          "text": "import { ConfigGroup } from \"./groups/config\""
        },
        {
          "line": 35,
          "text": "import { TrustGroup } from \"./groups/trust\""
        },
        {
          "line": 36,
          "text": "import { BoardGroup } from \"./groups/board\""
        },
        {
          "line": 37,
          "text": "import { RelayDocumentGroup, RelayPublishGroup } from \"./groups/relay-document\""
        },
        {
          "line": 38,
          "text": "import { RelayHookGroup } from \"./groups/relay-hook\""
        },
        {
          "line": 39,
          "text": "import { RelayRunGroup } from \"./groups/relay-run\""
        },
        {
          "line": 40,
          "text": "import { GuardrailGroup } from \"./groups/guardrail\""
        },
        {
          "line": 41,
          "text": "import { MeetingGroup } from \"./groups/meeting\""
        },
        {
          "line": 42,
          "text": "import { PullRequestGroup } from \"./groups/pull-request\""
        },
        {
          "line": 43,
          "text": "import { ScheduleGroup } from \"./groups/schedule\""
        },
        {
          "line": 44,
          "text": "import { makeResearchArtifactGroup } from \"./groups/research-artifact\""
        },
        {
          "line": 45,
          "text": "import { ActionsBindingGroup } from \"./groups/actions-binding\""
        },
        {
          "line": 46,
          "text": "import { ActionsOperationGroup } from \"./groups/actions-operation\""
        },
        {
          "line": 47,
          "text": "import { ActionsWorkflowGroup } from \"./groups/actions-workflow\""
        },
        {
          "line": 48,
          "text": "import { ActionsRunGroup } from \"./groups/actions-run\""
        },
        {
          "line": 49,
          "text": "import { ActionsJobGroup } from \"./groups/actions-job\""
        },
        {
          "line": 50,
          "text": "import { ActionsPipelineGroup } from \"./groups/actions-pipeline\""
        },
        {
          "line": 51,
          "text": "import { ActionsResourceGroup } from \"./groups/actions-resource\""
        },
        {
          "line": 52,
          "text": "import { ActionsSourceGroup } from \"./groups/actions-source\""
        },
        {
          "line": 53,
          "text": "import { ActionsTransferGroup } from \"./groups/actions-transfer\""
        },
        {
          "line": 54,
          "text": "import { makeCapabilityOperatorGroup } from \"./groups/capability-operator\""
        },
        {
          "line": 55,
          "text": "import { makeCapabilityConnectionsGroup } from \"./groups/capability-connections\""
        },
        {
          "line": 56,
          "text": "import { CapabilityContentGroup, makeCapabilityArtifactsGroup } from \"./groups/capability-artifacts\""
        },
        {
          "line": 57,
          "text": "import { makeCapabilitySchedulesGroup } from \"./groups/capability-schedules\""
        }
      ]
````

## REUSE-119-E119-001

{
  "id": "REUSE-119-E119-001",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/errors.ts",
    "git_blob_sha": "8598ac751b61ef957dbd34b00204a9b080a68c46",
    "sha256": "5f5fb43827eaaec694ee710051ea23db70e4014d81be340a966534f3565760f4",
    "byte_length": 3337,
    "local_source_path": "_inputs/review119-current/packages/protocol/src/errors.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 3337,
  "byte_length": 3337,
  "sha256": "5f5fb43827eaaec694ee710051ea23db70e4014d81be340a966534f3565760f4",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:393"
}

````
import { Schema } from "effect"

export class InvalidRequestError extends Schema.TaggedErrorClass<InvalidRequestError>()(
  "InvalidRequestError",
  {
    message: Schema.String,
    kind: Schema.optional(Schema.String),
    field: Schema.optional(Schema.String),
  },
  { httpApiStatus: 400 },
) {}

export class UnauthorizedError extends Schema.TaggedErrorClass<UnauthorizedError>()(
  "UnauthorizedError",
  { message: Schema.String },
  { httpApiStatus: 401 },
) {}

export class ConflictError extends Schema.TaggedErrorClass<ConflictError>()(
  "ConflictError",
  {
    message: Schema.String,
    resource: Schema.optional(Schema.String),
  },
  { httpApiStatus: 409 },
) {}

export class ServiceUnavailableError extends Schema.TaggedErrorClass<ServiceUnavailableError>()(
  "ServiceUnavailableError",
  {
    message: Schema.String,
    service: Schema.optional(Schema.String),
  },
  { httpApiStatus: 503 },
) {}

export class UnknownError extends Schema.TaggedErrorClass<UnknownError>()(
  "UnknownError",
  {
    message: Schema.String,
    ref: Schema.optional(Schema.String),
  },
  { httpApiStatus: 500 },
) {}

export class ProviderNotFoundError extends Schema.TaggedErrorClass<ProviderNotFoundError>()(
  "ProviderNotFoundError",
  {
    providerID: Schema.String,
    message: Schema.String,
  },
  { httpApiStatus: 404 },
) {}

export class ModelExecutionContextNotFoundError extends Schema.TaggedErrorClass<ModelExecutionContextNotFoundError>()(
  "ModelExecutionContextNotFoundError",
  {
    reason: Schema.Literals(["session-missing", "parent-missing", "location-mismatch", "agent-missing"]),
    message: Schema.String,
  },
  { httpApiStatus: 404 },
) {}

export class SessionNotFoundError extends Schema.TaggedErrorClass<SessionNotFoundError>()(
  "SessionNotFoundError",
  {
    sessionID: Schema.String,
    message: Schema.String,
  },
  { httpApiStatus: 404 },
) {}

export class MessageNotFoundError extends Schema.TaggedErrorClass<MessageNotFoundError>()(
  "MessageNotFoundError",
  {
    sessionID: Schema.String,
    messageID: Schema.String,
    message: Schema.String,
  },
  { httpApiStatus: 404 },
) {}

export class InvalidCursorError extends Schema.TaggedErrorClass<InvalidCursorError>()(
  "InvalidCursorError",
  { message: Schema.String },
  { httpApiStatus: 400 },
) {}

export class PermissionNotFoundError extends Schema.TaggedErrorClass<PermissionNotFoundError>()(
  "PermissionNotFoundError",
  {
    requestID: Schema.String,
    message: Schema.String,
  },
  { httpApiStatus: 404 },
) {}

export class QuestionNotFoundError extends Schema.TaggedErrorClass<QuestionNotFoundError>()(
  "QuestionNotFoundError",
  {
    requestID: Schema.String,
    message: Schema.String,
  },
  { httpApiStatus: 404 },
) {}

export class ForbiddenError extends Schema.TaggedErrorClass<ForbiddenError>()(
  "ForbiddenError",
  { message: Schema.String },
  { httpApiStatus: 403 },
) {}

export class PtyNotFoundError extends Schema.TaggedErrorClass<PtyNotFoundError>()(
  "PtyNotFoundError",
  {
    ptyID: Schema.String,
    message: Schema.String,
  },
  { httpApiStatus: 404 },
) {}

export class McpServerNotFoundError extends Schema.TaggedErrorClass<McpServerNotFoundError>()(
  "McpServerNotFoundError",
  {
    server: Schema.String,
    message: Schema.String,
  },
  { httpApiStatus: 404 },
) {}
````

## REUSE-119-E119-002

{
  "id": "REUSE-119-E119-002",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/api.ts",
    "git_blob_sha": "6cc658a87209de58667cd4ddf897134305646751",
    "sha256": "707ce39fb210ff5f9a9bfae826685a82cbe0412c2d22e1ef4859a691ca80fe02",
    "byte_length": 8652,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/api.ts"
  },
  "byte_start": 4137,
  "byte_end_exclusive": 6510,
  "byte_length": 2373,
  "sha256": "60934a1adda595c503307b91f577b1925c61025a36d9cb5c2af14ad5e58a4a01",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:531"
}

````
    .add(makeResearchArtifactGroup(sessionLocationMiddleware))
    .add(MessageGroup.middleware(sessionLocationMiddleware))
    .add(ModelGroup.middleware(locationMiddleware))
    .add(ProviderGroup.middleware(locationMiddleware))
    .add(IntegrationGroup.middleware(locationMiddleware))
    .add(CredentialGroup.middleware(locationMiddleware))
    .add(makePermissionGroup(locationMiddleware, sessionLocationMiddleware))
    .add(makeFileSystemGroup(locationMiddleware))
    .add(VcsGroup.middleware(locationMiddleware))
    .add(CommandGroup.middleware(locationMiddleware))
    .add(McpGroup.middleware(locationMiddleware))
    .add(LspGroup.middleware(locationMiddleware))
    .add(FormatterGroup.middleware(locationMiddleware))
    .add(SkillGroup.middleware(locationMiddleware))
    .add(BehaviorGroup.middleware(locationMiddleware))
    .add(eventGroup)
    .add(PtyGroup.middleware(locationMiddleware))
    .add(makeQuestionGroup(locationMiddleware, sessionLocationMiddleware))
    .add(ReferenceGroup.middleware(locationMiddleware))
    .add(ProjectCopyGroup.middleware(locationMiddleware))
    .add(ProjectGroup)
    .add(LeanGroup.middleware(locationMiddleware))
    .add(RagStudioGroup.middleware(locationMiddleware))
    .add(AtlasGroup.middleware(locationMiddleware))
    .add(ConfigGroup)
    .add(TrustGroup)
    .add(BoardGroup)
    .add(RelayDocumentGroup.middleware(locationMiddleware))
    .add(RelayPublishGroup.middleware(locationMiddleware))
    .add(RelayHookGroup.middleware(locationMiddleware))
    .add(PullRequestGroup.middleware(locationMiddleware))
    .add(ScheduleGroup.middleware(locationMiddleware))
    .add(ActionsBindingGroup.middleware(locationMiddleware))
    .add(ActionsOperationGroup.middleware(locationMiddleware))
    .add(ActionsWorkflowGroup.middleware(locationMiddleware))
    .add(ActionsRunGroup.middleware(locationMiddleware))
    .add(ActionsJobGroup.middleware(locationMiddleware))
    .add(ActionsPipelineGroup.middleware(locationMiddleware))
    .add(ActionsResourceGroup.middleware(locationMiddleware))
    .add(ActionsSourceGroup.middleware(locationMiddleware))
    .add(ActionsTransferGroup.middleware(locationMiddleware))
    .add(RelayRunGroup.middleware(locationMiddleware))
    .add(InstallationGroup)
    .add(GuardrailGroup.middleware(locationMiddleware))
    .add(MeetingGroup.middleware(locationMiddleware))
````

## REUSE-119-E119-003

{
  "id": "REUSE-119-E119-003",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/api.ts",
    "git_blob_sha": "6cc658a87209de58667cd4ddf897134305646751",
    "sha256": "707ce39fb210ff5f9a9bfae826685a82cbe0412c2d22e1ef4859a691ca80fe02",
    "byte_length": 8652,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/api.ts"
  },
  "byte_start": 7242,
  "byte_end_exclusive": 8233,
  "byte_length": 991,
  "sha256": "19f2d0e5567ac9155f132af951920a585e1dd363d3d956e8ed6faadb8372bb2e",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:583"
}

````

export const makeApi = <
  LocationId extends HttpApiMiddleware.AnyId,
  LocationService,
  InboxLocationId extends HttpApiMiddleware.AnyId,
  InboxLocationService,
  SessionLocationId extends HttpApiMiddleware.AnyId,
  SessionLocationService,
>(options: {
  readonly definitions: ReadonlyArray<Definition>
  readonly locationMiddleware: Context.Key<LocationId, LocationService>
  readonly inboxLocationMiddleware: Context.Key<InboxLocationId, InboxLocationService>
  readonly sessionLocationMiddleware: Context.Key<SessionLocationId, SessionLocationService>
}) =>
  makeApiFromGroup(
    makeEventGroup(options.definitions),
    options.locationMiddleware,
    options.inboxLocationMiddleware,
    options.sessionLocationMiddleware,
  )

export const makeDefaultApi = <
  LocationId extends HttpApiMiddleware.AnyId,
  LocationService,
  InboxLocationId extends HttpApiMiddleware.AnyId,
  InboxLocationService,
  SessionLocationId extends HttpApiMiddleware.AnyId,
  SessionLocationService,
````

## REUSE-119-E119-004

{
  "id": "REUSE-119-E119-004",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/middleware/authorization.ts",
    "git_blob_sha": "a76157e16d15e4f5e2b5ccedc81459c9ef4285f0",
    "sha256": "3bd7fc6e0253b83707bb7b4c3e63dc8b37d5a9c9d08a9e19ef8d90236106ec02",
    "byte_length": 256,
    "local_source_path": "_inputs/review119-current/packages/protocol/src/middleware/authorization.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 256,
  "byte_length": 256,
  "sha256": "3bd7fc6e0253b83707bb7b4c3e63dc8b37d5a9c9d08a9e19ef8d90236106ec02",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:618"
}

````
import { HttpApiMiddleware } from "effect/unstable/httpapi"
import { UnauthorizedError } from "../errors"

export class Authorization extends HttpApiMiddleware.Service<Authorization>()("@orchestra/HttpApiAuthorization", {
  error: UnauthorizedError,
}) {}
````

## REUSE-119-E119-005

{
  "id": "REUSE-119-E119-005",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/middleware/capability-authorization.ts",
    "git_blob_sha": "922db47a8dcf9a32bbfe2ef4efb5d4752e6452be",
    "sha256": "2940ed4879608dde52dedcecca9ddf77f61ccab48d0e573e091c5cdfc67174bc",
    "byte_length": 317,
    "local_source_path": "_inputs/review119-current/packages/protocol/src/middleware/capability-authorization.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 317,
  "byte_length": 317,
  "sha256": "2940ed4879608dde52dedcecca9ddf77f61ccab48d0e573e091c5cdfc67174bc",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:631"
}

````
import { HttpApiMiddleware } from "effect/unstable/httpapi"
import { ForbiddenError, UnauthorizedError } from "../errors"

export class CapabilityAuthorization extends HttpApiMiddleware.Service<CapabilityAuthorization>()(
  "@orchestra/CapabilityAuthorization",
  { error: [UnauthorizedError, ForbiddenError] },
) {}
````

## REUSE-119-E119-006

{
  "id": "REUSE-119-E119-006",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/middleware/schema-error.ts",
    "git_blob_sha": "af8b4523f018c8318def8d12f60df364087ec9fe",
    "sha256": "01b62906b40f3312f712b3342afd22bf0122482bee171149a0f4f7f84d08e117",
    "byte_length": 278,
    "local_source_path": "_inputs/review119-current/packages/protocol/src/middleware/schema-error.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 278,
  "byte_length": 278,
  "sha256": "01b62906b40f3312f712b3342afd22bf0122482bee171149a0f4f7f84d08e117",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:645"
}

````
import { HttpApiMiddleware } from "effect/unstable/httpapi"
import { InvalidRequestError } from "../errors"

export class SchemaErrorMiddleware extends HttpApiMiddleware.Service<SchemaErrorMiddleware>()(
  "@orchestra/HttpApiSchemaError",
  { error: InvalidRequestError },
) {}
````

## REUSE-119-E119-007

{
  "id": "REUSE-119-E119-007",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/capability-artifacts.ts",
    "git_blob_sha": "115fc1dbf6dc52c3699acfcb7d3f45ac509d850e",
    "sha256": "3a448301a18e8632afcec2310c5a1d48e84e98733b5505d2328bc36f0a72c942",
    "byte_length": 5857,
    "local_source_path": "_inputs/review119-current/packages/protocol/src/groups/capability-artifacts.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 5857,
  "byte_length": 5857,
  "sha256": "3a448301a18e8632afcec2310c5a1d48e84e98733b5505d2328bc36f0a72c942",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:659"
}

````
import { Capability } from "@orchestra/schema/capability"
import { CapabilityArtifactManagement } from "@orchestra/schema/capability-artifact-management"
import { CapabilityManagement } from "@orchestra/schema/capability-management"
import { NonNegativeInt } from "@orchestra/schema/schema"
import { SessionID } from "@orchestra/schema/session-id"
import { Context, Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware, HttpApiSchema, OpenApi } from "effect/unstable/httpapi"
import { ConflictError, ForbiddenError, InvalidRequestError, UnknownError } from "../errors"
import { CapabilityAuthorization } from "../middleware/capability-authorization"
import { LocationQuery, locationQueryOpenApi } from "./location"

const SessionParams = { sessionID: SessionID }
const ArtifactParams = {
  sessionID: SessionID,
  artifactID: Capability.ArtifactID,
  // Canonical decimal only, matching ArtifactCursor: no sign, exponent, hex, padding or leading zeros.
  revision: Schema.String.check(Schema.isPattern(/^(0|[1-9][0-9]{0,15})(?![\s\S])/)).pipe(
    Schema.decodeTo(Schema.NumberFromString), Schema.decodeTo(NonNegativeInt)),
}
const ArtifactQuery = Schema.Struct({
  ...LocationQuery.fields,
  after: CapabilityArtifactManagement.ArtifactQuery.fields.after,
  limit: Schema.NumberFromString.pipe(
    Schema.decodeTo(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 32 }))),
    Schema.optionalKey,
  ).annotate({ description: "Maximum page size, 1..32. Defaults to 16." }),
})
const MutationHeaders = Schema.Struct({ "idempotency-key": Schema.NonEmptyString })
// Parsed by the Server: one `bytes=` range yields 206, anything else malformed yields the full body.
const ContentHeaders = Schema.Struct({ range: Schema.optionalKey(Schema.String) })
const path = "/api/capability/sessions/:sessionID/artifacts"
const item = `${path}/:artifactID/:revision`
// One mapper serves every endpoint; reads never produce 409 but share the declared set.
const errors = [InvalidRequestError, ConflictError, UnknownError]
const Bytes = Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array())
const ContentSuccess = [Bytes, Bytes.pipe(HttpApiSchema.status(206))]
const CONTENT_TICKET_PATH = /^\/api\/capability\/content\/[A-Za-z0-9_.-]+$/
export const ContentTicket = Schema.Struct({
  url: Schema.String.annotate({ description: "Relative path that serves the bytes without an Authorization header." }),
  expiresAt: NonNegativeInt.annotate({ description: "Expiry as Unix epoch milliseconds." }),
}).annotate({ identifier: "CapabilityArtifactContentTicket" })

// Authorization middleware skips credential checks here: `<video src>` cannot send headers, the handler verifies the ticket.
export function hasCapabilityContentTicketURL(url: URL) {
  return CONTENT_TICKET_PATH.test(url.pathname)
}

export const CapabilityArtifactsGroup = HttpApiGroup.make("server.capability.artifacts")
  .add(
    HttpApiEndpoint.get("capability.artifact.list", path, {
      params: SessionParams, query: ArtifactQuery, success: CapabilityArtifactManagement.ArtifactPage, error: errors,
    }),
    HttpApiEndpoint.get("capability.artifact.get", item, {
      params: ArtifactParams, query: LocationQuery, success: CapabilityArtifactManagement.Artifact, error: errors,
    }),
    HttpApiEndpoint.get("capability.artifact.content", `${item}/content`, {
      params: ArtifactParams, query: LocationQuery, headers: ContentHeaders,
      success: ContentSuccess, error: [...errors, HttpApiSchema.Empty(416)],
    }).annotateMerge(OpenApi.annotations({
      summary: "Read artifact bytes",
      description: "Verified artifact bytes with attachment, sandbox and no-store headers. Supports one `bytes=` Range.",
    })),
    HttpApiEndpoint.post("capability.artifact.contentTicket", `${item}/content-ticket`, {
      params: ArtifactParams, query: LocationQuery, success: ContentTicket, error: errors,
    }).annotateMerge(OpenApi.annotations({
      summary: "Mint an artifact content ticket",
      description: "Short-lived URL for the same bytes as `content`, bound to this caller, revision and Location.",
    })),
    HttpApiEndpoint.post("capability.artifact.share", `${item}/share`, {
      params: ArtifactParams, query: LocationQuery, headers: MutationHeaders,
      payload: CapabilityArtifactManagement.ShareInput, success: CapabilityManagement.Receipt, error: errors,
    }),
    HttpApiEndpoint.put("capability.artifact.pin", `${item}/pin`, {
      params: ArtifactParams, query: LocationQuery, headers: MutationHeaders,
      payload: CapabilityArtifactManagement.PinInput, success: CapabilityManagement.Receipt, error: errors,
    }),
    HttpApiEndpoint.delete("capability.artifact.removeReference", item, {
      params: ArtifactParams, query: LocationQuery, headers: MutationHeaders,
      success: CapabilityManagement.Receipt, error: errors,
    }),
  )
  .annotateEndpointsMerge(locationQueryOpenApi)

// No Location or capability middleware: the ticket carries both and the handler re-checks them.
export const CapabilityContentGroup = HttpApiGroup.make("server.capability.content").add(
  HttpApiEndpoint.get("capability.content.read", "/api/capability/content/:ticket", {
    params: { ticket: Schema.String }, headers: ContentHeaders, success: ContentSuccess,
    error: [HttpApiSchema.Empty(401), HttpApiSchema.Empty(404), HttpApiSchema.Empty(416), ForbiddenError, ...errors],
  }).annotateMerge(OpenApi.annotations({
    summary: "Read artifact bytes by ticket",
    description: "Header-free read for media elements. Same bytes and headers as `content`; invalid tickets yield 401.",
  })),
)

export const makeCapabilityArtifactsGroup = <Id extends HttpApiMiddleware.AnyId, Service>(
  locationMiddleware: Context.Key<Id, Service>,
) => CapabilityArtifactsGroup.middleware(locationMiddleware).middleware(CapabilityAuthorization)
````

## REUSE-119-E119-008

{
  "id": "REUSE-119-E119-008",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/pty.ts",
    "git_blob_sha": "e0ae521a1fd08e4bcbfeb80e40fae7faeb2ed587",
    "sha256": "d56fbd02c7f9ffd4508fc42dd29042e2f2abc59b5ae9845c2cd3bf174fbfc157",
    "byte_length": 5087,
    "local_source_path": "_inputs/review119-current/packages/protocol/src/groups/pty.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 937,
  "byte_length": 937,
  "sha256": "4bf7d9015bf17b6b874d359710b68ded18cc2b2509639c8ca732eaf8cf7dd098",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:763"
}

````
import { Pty } from "@orchestra/schema/pty"
import { PtyTicket } from "@orchestra/schema/pty-ticket"
import { Location } from "@orchestra/schema/location"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/unstable/httpapi"
import { ForbiddenError, PtyNotFoundError } from "../errors"
import { LocationQuery, locationQueryOpenApi } from "./location"

export const PTY_CONNECT_TICKET_QUERY = "ticket"
export const PTY_CONNECT_TOKEN_HEADER = "x-orchestra-ticket"
export const PTY_CONNECT_TOKEN_HEADER_VALUE = "1"

const PTY_CONNECT_PATH = /^\/api\/pty\/[^/]+\/connect$/

// Authorization middleware skips credential checks when this matches; the PTY connect handler
// is then responsible for consuming and validating the ticket.
export function hasPtyConnectTicketURL(url: URL) {
  return PTY_CONNECT_PATH.test(url.pathname) && !!url.searchParams.get(PTY_CONNECT_TICKET_QUERY)
}
````

## REUSE-119-E119-009

{
  "id": "REUSE-119-E119-009",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/pty.ts",
    "git_blob_sha": "e0ae521a1fd08e4bcbfeb80e40fae7faeb2ed587",
    "sha256": "d56fbd02c7f9ffd4508fc42dd29042e2f2abc59b5ae9845c2cd3bf174fbfc157",
    "byte_length": 5087,
    "local_source_path": "_inputs/review119-current/packages/protocol/src/groups/pty.ts"
  },
  "byte_start": 3379,
  "byte_end_exclusive": 5087,
  "byte_length": 1708,
  "sha256": "7f4fd97f52b5a79267643b8302e428b290ccc0ccda97ccd9819bad3d5561e5f2",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:789"
}

````
  .add(
    HttpApiEndpoint.post("pty.connectToken", "/api/pty/:ptyID/connect-token", {
      params: { ptyID: Pty.ID },
      query: LocationQuery,
      success: Location.response(PtyTicket.ConnectToken),
      error: [ForbiddenError, PtyNotFoundError],
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "v2.pty.connectToken",
          summary: "Create PTY WebSocket token",
          description: "Create a short-lived single-use ticket for opening a PTY WebSocket connection.",
        }),
      ),
  )
  .add(
    // Query fields are decoded in the raw handler after the existence check so a missing
    // session responds with an empty 404 before any upgrade work.
    HttpApiEndpoint.get("pty.connect", "/api/pty/:ptyID/connect", {
      params: { ptyID: Pty.ID },
      success: Schema.Boolean,
      error: [ForbiddenError, PtyNotFoundError],
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "v2.pty.connect",
        summary: "Connect to PTY session",
        description: "Establish a WebSocket connection streaming PTY output and accepting terminal input.",
        transform: (operation) => ({
          ...operation,
          "x-websocket": true,
          parameters: [
            ...(operation.parameters ?? []),
            ...["location[directory]", "location[workspace]", "cursor", PTY_CONNECT_TICKET_QUERY].map((name) => ({
              in: "query",
              name,
              schema: { type: "string" },
            })),
          ],
        }),
      }),
    ),
  )
  .annotateMerge(OpenApi.annotations({ title: "pty", description: "Experimental location-scoped PTY routes." }))
````

## REUSE-119-E119-010

{
  "id": "REUSE-119-E119-010",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/handlers/capability-artifacts.ts",
    "git_blob_sha": "2cc453644288633554afb624bee38619b4f242d3",
    "sha256": "5813c82365535ef7b4cc126dd66e616811b70ab5f69abcf46ca8d1f212e044f8",
    "byte_length": 8319,
    "local_source_path": "_inputs/review119-current/packages/server/src/handlers/capability-artifacts.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 5353,
  "byte_length": 5353,
  "sha256": "9aa1dbe1f42608a6d4b09c5c8d3d25c2b72f12f03947e387d274b87d12da8c77",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:842"
}

````
import { randomUUID } from "node:crypto"
import { CapabilityArtifactManagement } from "@orchestra/core/capability/artifact/management"
import { CapabilityArtifacts } from "@orchestra/core/capability/artifact/index"
import { Database } from "@orchestra/core/database/database"
import { ConflictError, ForbiddenError, InvalidRequestError, UnauthorizedError, UnknownError } from "@orchestra/protocol/errors"
import { Capability } from "@orchestra/schema/capability"
import { Cause, Context, Effect } from "effect"
import { HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { Api } from "../api"
import { ServerContentTicket } from "../capability-content-ticket"
import { RequestAuthority, capabilityError } from "../middleware/capability-authorization"
import { ServerOperator } from "../operator"

export const ArtifactWorktreeProvider = Context.Reference<CapabilityArtifacts.WorktreeProvider | undefined>(
  "@orchestra/ServerArtifactWorktreeProvider", { defaultValue: () => undefined },
)

export const CapabilityArtifactsHandler = HttpApiBuilder.group(Api, "server.capability.artifacts", (handlers) =>
  Effect.gen(function* () {
    const operators = yield* ServerOperator.Service
    const database = yield* Database.Service
    const tickets = yield* ServerContentTicket.Service
    const worktree = yield* ArtifactWorktreeProvider
    // Built once per handler layer, never per request.
    const management = yield* CapabilityArtifactManagement.make({ operators, artifacts: { worktree } }).pipe(
      Effect.provideService(Database.Service, database),
    )
    return handlers
      .handle("capability.artifact.list", ({ params, query }) => management.list(params.sessionID, {
        ...(query.after === undefined ? {} : { after: query.after }),
        ...(query.limit === undefined ? {} : { limit: query.limit }) }).pipe(artifactResponse))
      .handle("capability.artifact.get", ({ params }) =>
        management.get(params.sessionID, { id: params.artifactID, revision: params.revision }).pipe(artifactResponse))
      .handleRaw("capability.artifact.content", ({ params, headers }) =>
        management.content(params.sessionID, { id: params.artifactID, revision: params.revision }).pipe(
          Effect.map((content) => contentResponse(content.artifact, content.data, headers.range)), artifactResponse))
      .handle("capability.artifact.contentTicket", ({ params }) => Effect.gen(function* () {
        const ref = { id: params.artifactID, revision: params.revision }
        // The same Session, placement and artifact.read checks as `content`, without reading the blob.
        yield* management.get(params.sessionID, ref).pipe(artifactResponse)
        const authority = yield* RequestAuthority
        if (authority === undefined) return yield* new UnauthorizedError({ message: "Authentication required" })
        return tickets.mint({ authority, sessionID: params.sessionID, ref })
      }))
      .handle("capability.artifact.share", ({ params, payload }) =>
        management.share(params.sessionID, { id: params.artifactID, revision: params.revision }, payload)
          .pipe(artifactResponse))
      .handle("capability.artifact.pin", ({ params, payload }) =>
        management.pin(params.sessionID, { id: params.artifactID, revision: params.revision }, payload)
          .pipe(artifactResponse))
      .handle("capability.artifact.removeReference", ({ params }) =>
        management.removeReference(params.sessionID, { id: params.artifactID, revision: params.revision })
          .pipe(artifactResponse))
  }),
)

export const CapabilityContentHandler = HttpApiBuilder.group(Api, "server.capability.content", (handlers) =>
  Effect.gen(function* () {
    const operators = yield* ServerOperator.Service
    const database = yield* Database.Service
    const tickets = yield* ServerContentTicket.Service
    const worktree = yield* ArtifactWorktreeProvider
    const management = yield* CapabilityArtifactManagement.make({ operators, artifacts: { worktree } }).pipe(
      Effect.provideService(Database.Service, database),
    )
    return handlers.handleRaw("capability.content.read", ({ params, headers }) => {
      const claim = tickets.verify(params.ticket)
      // Expired and unknown tickets are indistinguishable: an empty 401.
      if (claim === undefined) return Effect.succeed(HttpServerResponse.empty({ status: 401 }))
      // Re-run the content read under the minting authority; Core rejects it once revoked or expired.
      return operators.withRequest(claim.authority, { requestID: randomUUID() },
        management.content(claim.sessionID, claim.ref)).pipe(
        Effect.map((content) => contentResponse(content.artifact, content.data, headers.range)),
        Effect.catchIf((error): error is Capability.Failure => error instanceof Capability.Failure,
          () => Effect.succeed(HttpServerResponse.empty({ status: 401 }))),
        // The minting authority could read it, so unavailable now means the artifact or its reference is gone.
        Effect.catchIf((error): error is CapabilityArtifacts.Failure =>
          error instanceof CapabilityArtifacts.Failure && error.code === "artifact_unavailable",
          () => Effect.succeed(HttpServerResponse.empty({ status: 404 }))),
        artifactResponse)
    })
  }),
)
````

## REUSE-119-E119-011

{
  "id": "REUSE-119-E119-011",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/handlers/capability-artifacts.ts",
    "git_blob_sha": "2cc453644288633554afb624bee38619b4f242d3",
    "sha256": "5813c82365535ef7b4cc126dd66e616811b70ab5f69abcf46ca8d1f212e044f8",
    "byte_length": 8319,
    "local_source_path": "_inputs/review119-current/packages/server/src/handlers/capability-artifacts.ts"
  },
  "byte_start": 7094,
  "byte_end_exclusive": 8319,
  "byte_length": 1225,
  "sha256": "c1a04e199a427d9f0b56dc8ad3fa4fd1d55c189147abf4999fab761af5402e7f",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:933"
}

````
/** Unavailable, foreign and denied collapse to one constant 403; no failure detail reaches the response. */
export function artifactResponse<A, R>(effect: Effect.Effect<A, CapabilityArtifacts.Error, R>) {
  return effect.pipe(Effect.catchCause((cause) => Effect.failCause(Cause.fromReasons(cause.reasons.flatMap((reason) => {
    if (reason._tag !== "Fail") return [reason]
    return Cause.fail(mapError(reason.error)).reasons.map((next) =>
      next.annotate(Context.makeUnsafe(new Map(reason.annotations))))
  })))))
}

function mapError(error: CapabilityArtifacts.Error) {
  if (error instanceof Capability.Failure) return capabilityError(error)
  if (!(error instanceof CapabilityArtifacts.Failure)) return new UnknownError({ message: "Artifact request failed" })
  if (error.code === "invalid_input") return new InvalidRequestError({ message: "Invalid artifact request" })
  if (error.code === "reference_pinned") return new ConflictError({ message: "Artifact reference is pinned" })
  if (["artifact_corrupt", "artifact_io_failed", "artifact_storage_failed"].includes(error.code)) {
    return new UnknownError({ message: "Artifact request failed" })
  }
  return new ForbiddenError({ message: "Request denied" })
}
````

## REUSE-119-E119-012

{
  "id": "REUSE-119-E119-012",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/handlers/pty.ts",
    "git_blob_sha": "73f541cb4043dabd70606e3913885e910589f9e0",
    "sha256": "75163f5f7bc7beb400a3dbc82dc403d6084657e24f16c4f16c41ccb6243fdfab",
    "byte_length": 6553,
    "local_source_path": "_inputs/review119-current/packages/server/src/handlers/pty.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1206,
  "byte_length": 1206,
  "sha256": "829f9fb7fc3bc0cfdfe1cc8b33250477ae645d6628a448f7a0ce68a4df666142",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:959"
}

````
import { Pty } from "@orchestra/core/pty"
import { PtyTicket } from "@orchestra/core/pty"
import { Location } from "@orchestra/core/location"
import { Effect } from "effect"
import { HttpServerRequest, HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder, HttpApiSchema } from "effect/unstable/httpapi"
import { connectPty } from "./pty-outbox"
import { Api } from "../api"
import { CorsConfig, isAllowedRequestOrigin } from "../cors"
import { ForbiddenError, PtyNotFoundError } from "@orchestra/protocol/errors"
import {
  PTY_CONNECT_TICKET_QUERY,
  PTY_CONNECT_TOKEN_HEADER,
  PTY_CONNECT_TOKEN_HEADER_VALUE,
} from "@orchestra/protocol/groups/pty"
import { response } from "../location"
import { PtyEnvironment } from "@orchestra/core/host/pty-environment"

const ticketScope = Effect.gen(function* () {
  const location = yield* Location.Service
  return { directory: location.directory as string, workspaceID: location.workspaceID }
})

export const PtyHandler = HttpApiBuilder.group(Api, "server.pty", (handlers) =>
  Effect.gen(function* () {
    const tickets = yield* PtyTicket.Service
    const cors = yield* CorsConfig
    const environment = yield* PtyEnvironment.Service

````

## REUSE-119-E119-013

{
  "id": "REUSE-119-E119-013",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/handlers/pty.ts",
    "git_blob_sha": "73f541cb4043dabd70606e3913885e910589f9e0",
    "sha256": "75163f5f7bc7beb400a3dbc82dc403d6084657e24f16c4f16c41ccb6243fdfab",
    "byte_length": 6553,
    "local_source_path": "_inputs/review119-current/packages/server/src/handlers/pty.ts"
  },
  "byte_start": 3745,
  "byte_end_exclusive": 6553,
  "byte_length": 2808,
  "sha256": "c6b07344170ce3f9e2eddbe9b60a166a2cd3eb642b9a8e0534ff05d2fc3ca94d",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:997"
}

````
      .handle(
        "pty.connectToken",
        Effect.fn(function* (ctx) {
          const request = yield* HttpServerRequest.HttpServerRequest
          // The custom header forces a CORS preflight, so cross-origin browser pages cannot
          // mint tickets without passing the server's origin policy.
          if (
            request.headers[PTY_CONNECT_TOKEN_HEADER] !== PTY_CONNECT_TOKEN_HEADER_VALUE ||
            !isAllowedRequestOrigin(request.headers.origin, request.headers.host, cors)
          )
            return yield* new ForbiddenError({ message: "Invalid PTY connect token request" })
          const pty = yield* Pty.Service
          yield* pty.get(ctx.params.ptyID).pipe(
            Effect.catchTag(
              "Pty.NotFoundError",
              () =>
                new PtyNotFoundError({
                  ptyID: ctx.params.ptyID,
                  message: `PTY session not found: ${ctx.params.ptyID}`,
                }),
            ),
          )
          return yield* response(tickets.issue({ ptyID: ctx.params.ptyID, ...(yield* ticketScope) }))
        }),
      )
      .handleRaw(
        "pty.connect",
        Effect.fn("PtyHandler.connect")(function* (ctx) {
          // A browser sends Origin on every upgrade and cannot set Authorization, so a page on another origin must be
          // refused here whether or not it holds a ticket. Clients with no Origin (the CLI, scripts) pass.
          if (!isAllowedRequestOrigin(ctx.request.headers.origin, ctx.request.headers.host, cors))
            return HttpServerResponse.empty({ status: 403 })
          const pty = yield* Pty.Service
          const exists = yield* pty.get(ctx.params.ptyID).pipe(
            Effect.as(true),
            Effect.catchTag("Pty.NotFoundError", () => Effect.succeed(false)),
          )
          if (!exists) return HttpServerResponse.empty({ status: 404 })

          const url = new URL(ctx.request.url, "http://localhost")
          const ticket = url.searchParams.get(PTY_CONNECT_TICKET_QUERY)
          if (ticket) {
            const valid = yield* tickets.consume({ ticket, ptyID: ctx.params.ptyID, ...(yield* ticketScope) })
            if (!valid) return HttpServerResponse.empty({ status: 403 })
          }
          const parsedCursor = url.searchParams.get("cursor")
          const cursorNumber = parsedCursor === null ? undefined : Number(parsedCursor)
          const cursor =
            cursorNumber !== undefined && Number.isSafeInteger(cursorNumber) && cursorNumber >= -1
              ? cursorNumber
              : undefined

          const socket = yield* Effect.orDie(ctx.request.upgrade)
          yield* connectPty(pty, ctx.params.ptyID, cursor, socket).pipe(Effect.orDie)
          return HttpServerResponse.empty()
        }),
      )
  }),
)
````

## REUSE-119-E119-014

{
  "id": "REUSE-119-E119-014",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/middleware/schema-error.ts",
    "git_blob_sha": "d39702b74b11b1ee8e0072903bf1f9f19310da33",
    "sha256": "cec3dac0a0706af6daa39233b37c453e99b57a234a40ddcd27ef01cb0777ec08",
    "byte_length": 918,
    "local_source_path": "_inputs/review119-current/packages/server/src/middleware/schema-error.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 918,
  "byte_length": 918,
  "sha256": "cec3dac0a0706af6daa39233b37c453e99b57a234a40ddcd27ef01cb0777ec08",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1063"
}

````
import { Effect } from "effect"
import { HttpApiMiddleware } from "effect/unstable/httpapi"
import { InvalidRequestError } from "@orchestra/protocol/errors"
import { SchemaErrorMiddleware } from "@orchestra/protocol/middleware/schema-error"
export { SchemaErrorMiddleware } from "@orchestra/protocol/middleware/schema-error"

const REASON_LIMIT = 1024

function truncateReason(reason: string) {
  if (reason.length <= REASON_LIMIT) return reason
  return reason.slice(0, REASON_LIMIT) + `... (${reason.length - REASON_LIMIT} more chars)`
}

export const schemaErrorLayer = HttpApiMiddleware.layerSchemaErrorTransform(SchemaErrorMiddleware, (error) => {
  const reason = truncateReason(error.cause.message)
  return Effect.logWarning("schema rejection").pipe(
    Effect.annotateLogs({ kind: error.kind, reason }),
    Effect.andThen(Effect.fail(new InvalidRequestError({ message: reason, kind: error.kind }))),
  )
})
````

## REUSE-119-E119-015

{
  "id": "REUSE-119-E119-015",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/location.ts",
    "git_blob_sha": "7803000eaf97ee24252755dae0eef91e9101fec5",
    "sha256": "e8132467eb9291380f2c10064e89305d2451563fe3a0e2cb50d2099cb3f33a0f",
    "byte_length": 4523,
    "local_source_path": "_inputs/review119-current/packages/server/src/location.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 4523,
  "byte_length": 4523,
  "sha256": "e8132467eb9291380f2c10064e89305d2451563fe3a0e2cb50d2099cb3f33a0f",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1090"
}

````
import { stat } from "node:fs/promises"
import { Location } from "@orchestra/core/location"
import { LocationServiceMap } from "@orchestra/core/location-services"
import { AbsolutePath } from "@orchestra/core/schema"
import { WorkspaceV2 } from "@orchestra/core/workspace"
import { InvalidRequestError } from "@orchestra/protocol/errors"
import { Cause, Context, Effect, Layer, RcMap } from "effect"
import { HttpServerRequest } from "effect/unstable/http"
import { HttpApiMiddleware } from "effect/unstable/httpapi"

export type LocationServices = Layer.Success<ReturnType<(typeof LocationServiceMap.Service)["get"]>>

export class LocationMiddleware extends HttpApiMiddleware.Service<LocationMiddleware, { provides: LocationServices }>()(
  "@orchestra/HttpApiLocation",
  { error: InvalidRequestError },
) {}

export function response<A, E, R>(data: Effect.Effect<A, E, R>) {
  return Effect.gen(function* () {
    const location = yield* Location.Service
    return {
      location: new Location.Info({
        directory: location.directory,
        workspaceID: location.workspaceID,
        project: location.project,
      }),
      data: yield* data,
    }
  })
}

/** The Location a request names: the `location[...]` query, else the server cwd. */
export function ref(request: HttpServerRequest.HttpServerRequest) {
  const query = new URL(request.url, "http://localhost").searchParams
  const workspaceID = query.get("location[workspace]") || request.headers["x-orchestra-workspace"]
  const directory = query.get("location[directory]") || process.cwd()
  return Location.Ref.make({
    directory: AbsolutePath.make(directory),
    workspaceID: workspaceID ? WorkspaceV2.ID.make(workspaceID) : undefined,
  })
}

/**
 * The Location's services, failing with a declared 400 when they cannot boot. A failed boot (most often a project whose
 * directory was removed) otherwise surfaces as an error no route declares, which the HttpApi answers as an empty 500 on
 * every route of that Location. Only booting is mapped: a Location already booted keeps serving from the map's cache,
 * so database-backed routes such as removing a session stay usable after its directory goes away.
 */
export function bootLocation<E, R>(services: Layer.Layer<LocationServices, E, R>, location: Location.Ref) {
  return services.pipe(Layer.catchCause((cause) => Layer.effectContext(bootFailure(cause, location))))
}

function bootFailure<E>(
  cause: Cause.Cause<E>,
  location: Location.Ref,
): Effect.Effect<Context.Context<LocationServices>, E | InvalidRequestError> {
  return Effect.gen(function* () {
    yield* Effect.logError("location services failed to boot", {
      directory: location.directory,
      cause: Cause.pretty(cause),
    })
    const missing = yield* missingDirectory(location.directory)
    if (missing)
      return yield* new InvalidRequestError({
        message: `Directory not found: ${location.directory}`,
        kind: "location_not_found",
        field: "location.directory",
      })
    // A defect is a bug, not a bad request: it stays a 500, now logged above.
    if (!Cause.hasFails(cause)) return yield* Effect.failCause(cause)
    return yield* new InvalidRequestError({
      message: `Location could not start: ${location.directory}`,
      kind: "location_unavailable",
      field: "location.directory",
    })
  })
}

function missingDirectory(directory: string) {
  return Effect.promise(() =>
    stat(directory).then(
      (info) => !info.isDirectory(),
      (error: NodeJS.ErrnoException) => error.code === "ENOENT" || error.code === "ENOTDIR",
    ),
  )
}

export const layer = Layer.effect(
  LocationMiddleware,
  Effect.gen(function* () {
    const locations = yield* LocationServiceMap.Service
    return LocationMiddleware.of((effect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        const location = ref(request)
        // Preserve cached removals. This observation is not an atomic lease: entries may expire or paths change before get.
        const cached = yield* RcMap.has(locations.rcMap, location)
        if (!cached && (yield* missingDirectory(location.directory)))
          return yield* new InvalidRequestError({
            message: `Directory not found: ${location.directory}`,
            kind: "location_not_found",
            field: "location.directory",
          })
        return yield* effect.pipe(Effect.provide(bootLocation(locations.get(location), location)))
      }),
    )
  }),
)
````

## REUSE-119-E119-016

{
  "id": "REUSE-119-E119-016",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/middleware/session-location.ts",
    "git_blob_sha": "86d49275ece013a3a1af6a75ed6a5e31d195781b",
    "sha256": "107d98617bdfee6dc3aaad704d3e3066c1485a47fe8037a5965047f88e64d004",
    "byte_length": 2427,
    "local_source_path": "_inputs/review119-current/packages/server/src/middleware/session-location.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 2427,
  "byte_length": 2427,
  "sha256": "107d98617bdfee6dc3aaad704d3e3066c1485a47fe8037a5965047f88e64d004",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.session-contract"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1205"
}

````
import { Database } from "@orchestra/core/database/database"
import { LocationServiceMap } from "@orchestra/core/location-services"
import { Location } from "@orchestra/core/location"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { SessionTable } from "@orchestra/core/session/sql"
import { WorkspaceV2 } from "@orchestra/core/workspace"
import { eq } from "drizzle-orm"
import { Effect, Layer, Schema } from "effect"
import { HttpRouter } from "effect/unstable/http"
import { HttpApiMiddleware } from "effect/unstable/httpapi"
import { InvalidRequestError, SessionNotFoundError } from "@orchestra/protocol/errors"
import { bootLocation, type LocationServices } from "../location"

export class SessionLocationMiddleware extends HttpApiMiddleware.Service<
  SessionLocationMiddleware,
  { provides: LocationServices }
>()("@orchestra/HttpApiSessionLocation", {
  error: [InvalidRequestError, SessionNotFoundError],
}) {}

const decodeSessionID = Schema.decodeUnknownEffect(SessionV2.ID)

export const sessionLocationLayer = Layer.effect(
  SessionLocationMiddleware,
  Effect.gen(function* () {
    const { db } = yield* Database.Service
    const locations = yield* LocationServiceMap.Service

    return SessionLocationMiddleware.of((effect) =>
      Effect.gen(function* () {
        const route = yield* HttpRouter.RouteContext
        const sessionID = yield* decodeSessionID(route.params.sessionID).pipe(
          Effect.mapError(
            () =>
              new InvalidRequestError({
                message: "Invalid session ID",
                field: "sessionID",
              }),
          ),
        )
        const row = yield* db
          .select({ directory: SessionTable.directory, workspaceID: SessionTable.workspace_id })
          .from(SessionTable)
          .where(eq(SessionTable.id, sessionID))
          .get()
          .pipe(Effect.orDie)
        if (!row)
          return yield* new SessionNotFoundError({
            sessionID,
            message: `Session not found: ${sessionID}`,
          })

        const location = Location.Ref.make({
          directory: AbsolutePath.make(row.directory),
          workspaceID: row.workspaceID ? WorkspaceV2.ID.make(row.workspaceID) : undefined,
        })
        return yield* effect.pipe(Effect.provide(bootLocation(locations.get(location), location)))
      }),
    )
  }),
)
````

## REUSE-119-E119-017

{
  "id": "REUSE-119-E119-017",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/principal.ts",
    "git_blob_sha": "f854d83e8c4b760f9c56282a59af87e73a7fbf51",
    "sha256": "e0932d6e27e750a1664b3a9c20818610126c810d8b41ad8e3900a1c43dd3f260",
    "byte_length": 829,
    "local_source_path": "_inputs/review119-current/packages/server/src/principal.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 829,
  "byte_length": 829,
  "sha256": "e0932d6e27e750a1664b3a9c20818610126c810d8b41ad8e3900a1c43dd3f260",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1274"
}

````
export * as Principal from "./principal"

import os from "os"
import { Result } from "effect"
import type { HttpServerRequest } from "effect/unstable/http"

/**
 * Who a request acts for, recorded on owner actions (publish, hook install and lifecycle; run release later). The
 * server has no per-person accounts: its Basic credential is one shared service identity (the desktop sidecar always
 * signs in with the same fixed username), so that name says nothing about who acted. The person is the OS account
 * running the server, which is the signed-in user of the machine.
 */
export function of(_request: HttpServerRequest.HttpServerRequest) {
  return account()
}

export function account() {
  const user = Result.try(() => os.userInfo().username)
  return Result.isSuccess(user) && user.success ? user.success : "local"
}
````

## REUSE-119-E119-018

{
  "id": "REUSE-119-E119-018",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/model.ts",
    "git_blob_sha": "56829a7ecdf6dcc61d34fc1fcca117c216c35a07",
    "sha256": "1eacc86d3041803884b451ac5cf0e4a0ea2c389d5bd80b954069b46434ce6c85",
    "byte_length": 2301,
    "local_source_path": "_inputs/review119-current/packages/protocol/src/groups/model.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 2301,
  "byte_length": 2301,
  "sha256": "1eacc86d3041803884b451ac5cf0e4a0ea2c389d5bd80b954069b46434ce6c85",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1301"
}

````
import { Model } from "@orchestra/schema/model"
import { ModelExecution } from "@orchestra/schema/model-execution"
import { Location } from "@orchestra/schema/location"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/unstable/httpapi"
import { InvalidRequestError, ModelExecutionContextNotFoundError, ServiceUnavailableError } from "../errors"
import { LocationQuery, locationQueryOpenApi } from "./location"

export const ModelGroup = HttpApiGroup.make("server.model")
  .add(
    HttpApiEndpoint.get("model.list", "/api/model", {
      query: LocationQuery,
      success: Location.response(Schema.Array(Model.Info)),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "v2.model.list",
          summary: "List models",
          description: "Retrieve available models ordered by release date.",
        }),
      ),
  )
  .add(
    HttpApiEndpoint.get("model.default", "/api/model/default", {
      query: LocationQuery,
      success: Location.response(Schema.NullOr(Model.Info)),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "v2.model.default",
          summary: "Get default model",
          description: "Retrieve the default model available in this location, or null when none is available.",
        }),
      ),
  )
  .add(
    HttpApiEndpoint.post("model.execution", "/api/model/execution", {
      query: LocationQuery,
      payload: ModelExecution.Input,
      success: Location.response(ModelExecution.Response),
      error: [ModelExecutionContextNotFoundError, InvalidRequestError, ServiceUnavailableError],
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "v2.model.execution",
          summary: "Describe model execution eligibility",
          description:
            "Assess prospective model selection for this Location and Session or draft without starting execution.",
        }),
      ),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "models",
      description: "Experimental model routes.",
    }),
  )
````

## REUSE-119-E119-019

{
  "id": "REUSE-119-E119-019",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/handlers/model.ts",
    "git_blob_sha": "e283c195f973ccdb3afeac6dd83c9e88167e4b2d",
    "sha256": "0caedd2307f41e26e84998ffcca8b2735ef0450894abb14ac884962c83906e83",
    "byte_length": 2962,
    "local_source_path": "_inputs/review119-current/packages/server/src/handlers/model.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 2962,
  "byte_length": 2962,
  "sha256": "0caedd2307f41e26e84998ffcca8b2735ef0450894abb14ac884962c83906e83",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1370"
}

````
import { Catalog } from "@orchestra/core/catalog"
import { ModelExecution } from "@orchestra/core/model-execution"
import {
  InvalidRequestError,
  ModelExecutionContextNotFoundError,
  ServiceUnavailableError,
} from "@orchestra/protocol/errors"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { Api } from "../api"
import { response } from "../location"
import { CatalogAvailability } from "@orchestra/core/host/catalog-availability"

export const ModelHandler = HttpApiBuilder.group(Api, "server.model", (handlers) =>
  Effect.gen(function* () {
    return handlers
      .handle(
        "model.list",
        Effect.fn(function* () {
          const catalog = yield* Catalog.Service
          const additional = yield* CatalogAvailability.AdditionalProviders
          return yield* response(
            Effect.gen(function* () {
              const available = yield* catalog.model.available()
              const extra = new Set((yield* additional(catalog)).map((provider) => provider.id))
              if (extra.size === 0) return available
              return [
                ...available,
                ...(yield* catalog.model.all()).filter(
                  (model) =>
                    extra.has(model.providerID) &&
                    model.enabled &&
                    !available.some((item) => item.providerID === model.providerID && item.id === model.id),
                ),
              ]
            }),
          )
        }),
      )
      .handle(
        "model.default",
        Effect.fn(function* () {
          const catalog = yield* Catalog.Service
          const preferred = yield* CatalogAvailability.DefaultModel
          return yield* response(
            Effect.gen(function* () {
              return (yield* preferred(catalog)) ?? (yield* catalog.model.default()) ?? null
            }),
          )
        }),
      )
      .handle(
        "model.execution",
        Effect.fn(function* ({ payload }) {
          const execution = yield* ModelExecution.Service
          return yield* response(
            execution.describe(payload).pipe(
              Effect.mapError((error) => {
                const message = "Model execution context is unavailable"
                if (error.reason === "storage-unavailable" || error.reason === "command-unavailable")
                  return new ServiceUnavailableError({ message, service: "model-execution" })
                if (error.reason === "invalid-session-chain")
                  return new InvalidRequestError({ message, kind: "invalid-model-execution-context" })
                if (error.reason === "command-missing")
                  return new InvalidRequestError({ message: "Command is no longer available", field: "command" })
                return new ModelExecutionContextNotFoundError({ reason: error.reason, message })
              }),
            ),
          )
        }),
      )
  }),
)
````

## REUSE-119-E119-020

{
  "id": "REUSE-119-E119-020",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/provider.ts",
    "git_blob_sha": "a363af9f1e44f96ec4f938388732e1e026f76e14",
    "sha256": "0c33aa94c1f97e66f30a3dfcf67e63e62ce63b27a3c2f8c67124187e2c706d9c",
    "byte_length": 3551,
    "local_source_path": "_inputs/review119-current/packages/protocol/src/groups/provider.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 3551,
  "byte_length": 3551,
  "sha256": "0c33aa94c1f97e66f30a3dfcf67e63e62ce63b27a3c2f8c67124187e2c706d9c",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1450"
}

````
import { Provider } from "@orchestra/schema/provider"
import { Location } from "@orchestra/schema/location"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/unstable/httpapi"
import { ProviderNotFoundError, ServiceUnavailableError } from "../errors"
import { LocationQuery, locationQueryOpenApi } from "./location"

const ClaudeCodeAccount = Schema.Struct({
  signedIn: Schema.Boolean,
  email: Schema.String.pipe(Schema.optional),
  subscription: Schema.String.pipe(Schema.optional),
}).annotate({ identifier: "ClaudeCodeAccount" })

export const ProviderGroup = HttpApiGroup.make("server.provider")
  .add(
    HttpApiEndpoint.get("provider.list", "/api/provider", {
      query: LocationQuery,
      success: Location.response(Schema.Array(Provider.Info)),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "v2.provider.list",
          summary: "List providers",
          description: "Retrieve active AI providers so clients can show provider availability and configuration.",
        }),
      ),
  )
  .add(
    HttpApiEndpoint.get("provider.get", "/api/provider/:providerID", {
      params: { providerID: Provider.ID },
      query: LocationQuery,
      success: Location.response(Provider.Info),
      error: [ProviderNotFoundError, ServiceUnavailableError],
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "v2.provider.get",
          summary: "Get provider",
          description: "Retrieve a single AI provider so clients can inspect its availability and endpoint settings.",
        }),
      ),
  )
  .add(
    HttpApiEndpoint.get("provider.claudeCode.account", "/api/provider/claude-code/account", {
      success: ClaudeCodeAccount,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "v2.provider.claudeCode.account",
        summary: "Get Claude Code account",
        description:
          "Whether the Claude Code binary Claude mode runs is signed in, with the account email and subscription. No credential is returned.",
      }),
    ),
  )
  .add(
    HttpApiEndpoint.post("provider.claudeCode.login", "/api/provider/claude-code/login", {
      success: Schema.Struct({ url: Schema.String }).annotate({ identifier: "ClaudeCodeLogin" }),
      error: ServiceUnavailableError,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "v2.provider.claudeCode.login",
        summary: "Start Claude Code sign-in",
        description:
          "Run `claude auth login --claudeai` with the binary Claude mode runs. Claude Code opens the browser itself; the returned URL is its manual fallback, whose page shows a code to send to the login code route. Sign-in continues in the background; the account route reports the result.",
      }),
    ),
  )
  .add(
    HttpApiEndpoint.post("provider.claudeCode.loginCode", "/api/provider/claude-code/login/code", {
      payload: Schema.Struct({ code: Schema.String }),
      success: Schema.Boolean,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "v2.provider.claudeCode.loginCode",
        summary: "Send Claude Code sign-in code",
        description: "Hand the code shown by the fallback sign-in page to the running Claude Code sign-in.",
      }),
    ),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "providers",
      description: "Experimental provider routes.",
    }),
  )
````

## REUSE-119-E119-021

{
  "id": "REUSE-119-E119-021",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/handlers/provider.ts",
    "git_blob_sha": "407a5c5ce66f41da27a4f793cbe8ff3c9c9bbafd",
    "sha256": "9d0167b85aaebb4db6c802ea918c1ff38f47978c6877aadd788863201593714d",
    "byte_length": 2475,
    "local_source_path": "_inputs/review119-current/packages/server/src/handlers/provider.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 2475,
  "byte_length": 2475,
  "sha256": "9d0167b85aaebb4db6c802ea918c1ff38f47978c6877aadd788863201593714d",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1545"
}

````
import { Catalog } from "@orchestra/core/catalog"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { Api } from "../api"
import { ProviderNotFoundError, ServiceUnavailableError } from "@orchestra/protocol/errors"
import { response } from "../location"
import { CatalogAvailability } from "@orchestra/core/host/catalog-availability"

export const ProviderHandler = HttpApiBuilder.group(Api, "server.provider", (handlers) =>
  Effect.gen(function* () {
    return handlers
      .handle(
        "provider.list",
        Effect.fn(function* () {
          const catalog = yield* Catalog.Service
          const additional = yield* CatalogAvailability.AdditionalProviders
          return yield* response(Effect.gen(function* () {
            const available = yield* catalog.provider.available()
            const extra = yield* additional(catalog)
            return [...available, ...extra.filter((provider) => !available.some((item) => item.id === provider.id))]
          }))
        }),
      )
      .handle(
        "provider.claudeCode.account",
        Effect.fn(function* () {
          const account = yield* ClaudeCodeAccount.Service
          return yield* account.account
        }),
      )
      .handle(
        "provider.claudeCode.login",
        Effect.fn(function* () {
          const account = yield* ClaudeCodeAccount.Service
          return yield* account.startLogin.pipe(
            Effect.catchTag("ClaudeCodeAccount.LoginError", (error) =>
              Effect.fail(new ServiceUnavailableError({ message: error.message, service: "claude-code" })),
            ),
          )
        }),
      )
      .handle(
        "provider.claudeCode.loginCode",
        Effect.fn(function* (ctx) {
          const account = yield* ClaudeCodeAccount.Service
          return yield* account.sendCode(ctx.payload.code)
        }),
      )
      .handle(
        "provider.get",
        Effect.fn(function* (ctx) {
          const catalog = yield* Catalog.Service
          const provider = yield* catalog.provider.get(ctx.params.providerID)
          if (!provider)
            return yield* new ProviderNotFoundError({
              providerID: ctx.params.providerID,
              message: `Provider not found: ${ctx.params.providerID}`,
            })
          return yield* response(Effect.succeed(provider))
        }),
      )
  }),
)
````

## REUSE-119-E119-022

{
  "id": "REUSE-119-E119-022",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/fs.ts",
    "git_blob_sha": "eccec0c8ed488b71958a7e93f9ab13450c1cfacd",
    "sha256": "ed0e8f1055b56d07e227c6218b6a46a9c5cbe559ea12f11b2229e0d78f558dbd",
    "byte_length": 2803,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/groups/fs.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 802,
  "byte_length": 802,
  "sha256": "31ae3390cff23cc07ac11d9b5bf6daf040987ab574fadd1822d726fc744aa4c0",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1618"
}

````
import { FileSystem } from "@orchestra/schema/filesystem"
import { Location } from "@orchestra/schema/location"
import { PositiveInt, RelativePath } from "@orchestra/schema/schema"
import { type Context, Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware, HttpApiSchema, OpenApi } from "effect/unstable/httpapi"
import { InvalidRequestError } from "../errors"
import { LocationQuery, locationQueryOpenApi } from "./location"

const ListQuery = Schema.Struct({
  ...LocationQuery.fields,
  path: RelativePath.pipe(Schema.optional),
})

const FindQuery = Schema.Struct({
  ...LocationQuery.fields,
  query: FileSystem.FindInput.fields.query,
  type: FileSystem.FindInput.fields.type,
  limit: Schema.NumberFromString.pipe(Schema.decodeTo(PositiveInt), Schema.optional),
})

````

## REUSE-119-E119-023

{
  "id": "REUSE-119-E119-023",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/fs.ts",
    "git_blob_sha": "eccec0c8ed488b71958a7e93f9ab13450c1cfacd",
    "sha256": "ed0e8f1055b56d07e227c6218b6a46a9c5cbe559ea12f11b2229e0d78f558dbd",
    "byte_length": 2803,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/groups/fs.ts"
  },
  "byte_start": 1675,
  "byte_end_exclusive": 2160,
  "byte_length": 485,
  "sha256": "29d16593ccd2bd0d17e837ce8adfb08e80ced5b680e3426aff53185d80938da5",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1645"
}

````
  .add(
    HttpApiEndpoint.get("fs.list", "/api/fs/list", {
      query: ListQuery,
      success: Location.response(Schema.Array(FileSystem.Entry)),
      error: InvalidRequestError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "v2.fs.list",
          summary: "List directory",
          description: "List direct children of one directory relative to the requested location.",
        }),
      ),
  )
````

## REUSE-119-E119-024

{
  "id": "REUSE-119-E119-024",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/handlers/fs.ts",
    "git_blob_sha": "8745b364e102233e24a674b900fcda1a45980981",
    "sha256": "9aa3cd33cdfe5c9a456cf0aa5aae46136604dc783662c78538b0364227d96bd4",
    "byte_length": 3527,
    "local_source_path": "_inputs/review119-current/packages/server/src/handlers/fs.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 3527,
  "byte_length": 3527,
  "sha256": "9aa3cd33cdfe5c9a456cf0aa5aae46136604dc783662c78538b0364227d96bd4",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1667"
}

````
import { FileSystem } from "@orchestra/core/filesystem"
import { FSUtil } from "@orchestra/core/fs-util"
import { Location } from "@orchestra/core/location"
import { ProjectV2 } from "@orchestra/core/project"
import { RelativePath } from "@orchestra/core/schema"
import { Effect } from "effect"
import { HttpServerRequest, HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { InvalidRequestError } from "@orchestra/protocol/errors"
import { Api } from "../api"
import { ref, response } from "../location"

// The declared 400 for a path fs.read cannot serve, so the client sees why instead of an empty 500.
const readFailure = {
  outside: { kind: "path_outside_location", message: "Path is outside the location" },
  missing: { kind: "file_not_found", message: "File not found" },
  "not-file": { kind: "not_a_file", message: "Not a file" },
  "too-large": { kind: "file_too_large", message: "File is too large to read" },
}

export const FileSystemHandler = HttpApiBuilder.group(Api, "server.fs", (handlers) =>
  Effect.gen(function* () {
    const fsUtil = yield* FSUtil.Service
    const projects = yield* ProjectV2.Service
    return handlers
      .handleRaw("fs.read", (ctx) =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.Service
          const file = yield* fs.read({ path: RelativePath.make(ctx.query.path) }).pipe(
            Effect.mapError(
              (error) =>
                new InvalidRequestError({
                  message: `${readFailure[error.reason].message}: ${error.path}`,
                  kind: readFailure[error.reason].kind,
                  field: "path",
                }),
            ),
          )
          // The bytes are project content in whatever type the extension names. nosniff stops the browser from guessing
          // a more dangerous type, and the sandbox CSP keeps an HTML or SVG file opened directly from running scripts
          // with this server's origin.
          return HttpServerResponse.uint8Array(file.content, {
            contentType: file.mime,
            headers: { "x-content-type-options": "nosniff", "content-security-policy": "sandbox" },
          })
        }),
      )
      .handle("fs.list", (ctx) =>
        Effect.gen(function* () {
          const location = ref(yield* HttpServerRequest.HttpServerRequest)
          const project = yield* projects.resolve(location.directory)
          return {
            location: new Location.Info({
              directory: location.directory,
              workspaceID: location.workspaceID,
              project: { id: project.id, directory: project.directory },
            }),
            data: yield* FileSystem.list(fsUtil, location.directory, { path: ctx.query.path }).pipe(
              Effect.mapError(
                (error) =>
                  new InvalidRequestError({
                    message: `${readFailure[error.reason].message}: ${error.path}`,
                    kind: readFailure[error.reason].kind,
                    field: "path",
                  }),
              ),
            ),
          }
        }),
      )
      .handle("fs.find", (ctx) =>
        response(
          Effect.gen(function* () {
            const fs = yield* FileSystem.Service
            // The API declares no search error; ripgrep's reason (missing, still downloading) reaches the server log.
            return yield* fs.find(ctx.query).pipe(Effect.orDie)
          }),
        ),
      )
  }),
)
````

## REUSE-119-E119-025

{
  "id": "REUSE-119-E119-025",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/server/src/handlers/pty.ts",
    "git_blob_sha": "8510e41f51ddc8738229a529fdbc9382324ff94e",
    "sha256": "7f01e2f1e3c36979200fa6f3395ce8a6e448e153d5b7f027df03ee24f09e117d",
    "byte_length": 8563,
    "local_source_path": "_inputs/review121-historical/packages/server/src/handlers/pty.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1049,
  "byte_length": 1049,
  "sha256": "6ea04428787b0c861d79e2a6610b877de0ba97c34563c9ea2ffe06211504380e",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2102"
}

````
import { Pty } from "@orchestra/core/pty"
import { PtyProtocol } from "@orchestra/core/pty/protocol"
import { PtyTicket } from "@orchestra/core/pty/ticket"
import { Location } from "@orchestra/core/location"
import { Effect, Queue } from "effect"
import { HttpServerRequest, HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder, HttpApiSchema } from "effect/unstable/httpapi"
import * as Socket from "effect/unstable/socket/Socket"
import { Api } from "../api"
import { CorsConfig, isAllowedRequestOrigin } from "../cors"
import { ForbiddenError, PtyNotFoundError } from "@orchestra/protocol/errors"
import {
  PTY_CONNECT_TICKET_QUERY,
  PTY_CONNECT_TOKEN_HEADER,
  PTY_CONNECT_TOKEN_HEADER_VALUE,
} from "@orchestra/protocol/groups/pty"
import { response } from "../location"
import { PtyEnvironment } from "@orchestra/core/host/pty-environment"

const ticketScope = Effect.gen(function* () {
  const location = yield* Location.Service
  return { directory: location.directory as string, workspaceID: location.workspaceID }
})
````

## REUSE-119-E119-026

{
  "id": "REUSE-119-E119-026",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/server/src/handlers/pty.ts",
    "git_blob_sha": "8510e41f51ddc8738229a529fdbc9382324ff94e",
    "sha256": "7f01e2f1e3c36979200fa6f3395ce8a6e448e153d5b7f027df03ee24f09e117d",
    "byte_length": 8563,
    "local_source_path": "_inputs/review121-historical/packages/server/src/handlers/pty.ts"
  },
  "byte_start": 4943,
  "byte_end_exclusive": 8555,
  "byte_length": 3612,
  "sha256": "ced33fd0ca74d1bf8ca178dd70e76340242c59624c1ae6d01cee2e56143c132e",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2134"
}

````
      .handleRaw(
        "pty.connect",
        Effect.fn("PtyHandler.connect")(function* (ctx) {
          const pty = yield* Pty.Service
          const exists = yield* pty.get(ctx.params.ptyID).pipe(
            Effect.as(true),
            Effect.catchTag("Pty.NotFoundError", () => Effect.succeed(false)),
          )
          if (!exists) return HttpServerResponse.empty({ status: 404 })

          const url = new URL(ctx.request.url, "http://localhost")
          const ticket = url.searchParams.get(PTY_CONNECT_TICKET_QUERY)
          if (ticket) {
            const valid = isAllowedRequestOrigin(ctx.request.headers.origin, ctx.request.headers.host, cors)
              ? yield* tickets.consume({ ticket, ptyID: ctx.params.ptyID, ...(yield* ticketScope) })
              : false
            if (!valid) return HttpServerResponse.empty({ status: 403 })
          }
          const parsedCursor = url.searchParams.get("cursor")
          const cursorNumber = parsedCursor === null ? undefined : Number(parsedCursor)
          const cursor =
            cursorNumber !== undefined && Number.isSafeInteger(cursorNumber) && cursorNumber >= -1
              ? cursorNumber
              : undefined

          const socket = yield* Effect.orDie(ctx.request.upgrade)
          const write = yield* socket.writer
          const closeAccepted = (event: Socket.CloseEvent) =>
            socket
              .runRaw(() => Effect.void, { onOpen: write(event).pipe(Effect.catch(() => Effect.void)) })
              .pipe(
                Effect.timeout("1 second"),
                Effect.catchReason("SocketError", "SocketCloseError", () => Effect.void),
                Effect.catch(() => Effect.void),
              )

          // Outbound frames flow through one queue drained by a single writer so replay, live
          // output, and the close frame keep their order.
          // TODO: Integrate graceful-shutdown socket tracking before clients migrate to this route.
          const outbox = yield* Queue.unbounded<string | Uint8Array | Socket.CloseEvent>()
          const attachment = yield* pty
            .attach(ctx.params.ptyID, {
              cursor,
              onData: (chunk) => Queue.offerUnsafe(outbox, chunk),
              onEnd: () => Queue.offerUnsafe(outbox, new Socket.CloseEvent(1000)),
            })
            .pipe(
              Effect.catchTags({
                "Pty.NotFoundError": () =>
                  closeAccepted(new Socket.CloseEvent(4404, "session not found")).pipe(Effect.as(undefined)),
              }),
            )
          if (!attachment) return HttpServerResponse.empty()

          for (const chunk of PtyProtocol.chunks(attachment.replay)) Queue.offerUnsafe(outbox, chunk)
          Queue.offerUnsafe(outbox, PtyProtocol.metaFrame(attachment.cursor))
          attachment.activate()

          const drain = Effect.gen(function* () {
            while (true) {
              const item = yield* Queue.take(outbox)
              yield* write(item)
              if (item instanceof Socket.CloseEvent) return
            }
          })

          yield* Effect.race(
            drain,
            socket.runRaw((message) => {
              const decoded = PtyProtocol.decodeInput(message)
              if (decoded !== undefined) attachment.write(decoded)
            }),
          ).pipe(
            Effect.catchReason("SocketError", "SocketCloseError", () => Effect.void),
            Effect.ensuring(Effect.sync(() => attachment.detach())),
            Effect.orDie,
          )
          return HttpServerResponse.empty()
        }),
      )
````

## REUSE-119-E119-027

{
  "id": "REUSE-119-E119-027",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/sdk-next/package.json",
    "git_blob_sha": "7b96125b9aa768181cc99c19028659e6d9e72da3",
    "sha256": "abcd041f5e0e271cde8f11debbd7bbe214a627474423e0c65fe2d3bce5196931",
    "byte_length": 677,
    "local_source_path": "_inputs/review118-current/packages/sdk-next/package.json"
  },
  "byte_start": 0,
  "byte_end_exclusive": 290,
  "byte_length": 290,
  "sha256": "aa71588cfceac9301cb63b10e8a83f81aa06f497745b3d400d9994315d6edf40",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2225"
}

````
{
  "$schema": "https://json.schemastore.org/package.json",
  "name": "@orchestra/sdk-next",
  "private": true,
  "type": "module",
  "license": "MIT",
  "exports": {
    ".": "./src/index.ts"
  },
  "scripts": {
    "test": "bun test --timeout 5000",
    "typecheck": "tsgo --noEmit"
  },
````

## REUSE-119-E119-028

{
  "id": "REUSE-119-E119-028",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/sdk-next/src/index.ts",
    "git_blob_sha": "d930c903cba0747d0890494405cc4ceb660e5718",
    "sha256": "5719769ca28277393544200e3c5907f28e8a66d2e331711e04f510a57feec017",
    "byte_length": 438,
    "local_source_path": "_inputs/review119-current/packages/sdk-next/src/index.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 438,
  "byte_length": 438,
  "sha256": "5719769ca28277393544200e3c5907f28e8a66d2e331711e04f510a57feec017",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2245"
}

````
export * as Orchestra from "./orchestra"
export * as Tool from "./tool"
export { StoreInUseError, UnsupportedStoreError } from "./storage-custody"

export { ClientError } from "@orchestra/client/effect"
export {
  AbsolutePath,
  Agent,
  Location,
  Model,
  Prompt,
  Provider,
  RelativePath,
  Session,
  SessionInput,
  SessionMessage,
} from "@orchestra/client/effect"
export type { OrchestraEvent } from "@orchestra/client/effect"
````

## REUSE-119-E119-029

{
  "id": "REUSE-119-E119-029",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/sdk-next/src/tool.ts",
    "git_blob_sha": "3250ee802f6aeb08799db7b124140ca1aa274292",
    "sha256": "230c88017a69b9dee4e9cdbdcde6f2d5cfc9b62bebc4a5a3d347762a74688b1c",
    "byte_length": 164,
    "local_source_path": "_inputs/review119-current/packages/sdk-next/src/tool.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 164,
  "byte_length": 164,
  "sha256": "230c88017a69b9dee4e9cdbdcde6f2d5cfc9b62bebc4a5a3d347762a74688b1c",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2270"
}

````
export { Failure, RegistrationError, make } from "@orchestra/core/tool/tool"
export type { AnyTool, Content, Context, Definition } from "@orchestra/core/tool/tool"
````

## REUSE-119-E119-030

{
  "id": "REUSE-119-E119-030",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/core/src/host.ts",
    "git_blob_sha": "a0fc5bc9a36e50315b0ddddf4de3566555711250",
    "sha256": "9c20433f123ac8ea41773434faaceaecfe87787143689f6862ef28e05a87cb0f",
    "byte_length": 3802,
    "local_source_path": "_inputs/review118-current/packages/core/src/host.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1866,
  "byte_length": 1866,
  "sha256": "abe7947b9b2c573139d05f5d5940868e27644529b808a4d308249836266b5791",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2279"
}

````
export * as Host from "./host"

import { Layer } from "effect"
import type { ClaudeCodeAccount } from "./claude-code-account"
import type { Database } from "./database/database"
import type { EventV2 } from "./event"
import type { LayerNode } from "./effect/layer-node"
import type { Node } from "./effect/app-node"
import { LocationServiceMap } from "./location-service-map"
import { locationServices, type LocationError } from "./location-services"
import { ScheduledTask } from "./scheduled-task"
import { SessionV2 } from "./session"
import { SessionExecution } from "./session/execution"

/** Global services every composition root provides to a contribution's reference overrides. */
export type ReferenceServices =
  | Database.Service
  | EventV2.Service
  | LocationServiceMap.Service
  | ClaudeCodeAccount.Service

/**
 * What a product module hands a composition root. A root applies all contributions once, to its single
 * application graph (AGENTS "V2 Session Core": one process-local SessionExecution, one Location map).
 */
export interface Contribution {
  /** Stable module id ("maestro", "app-dock", ...). Duplicates are a composition error. */
  readonly id: string
  /** Node replacements for the root graph; AppNodeBuilder also applies them to every Location map it builds. */
  readonly replacements?: LayerNode.Replacements
  /** Extra global nodes owned by the module. They must not fail: the root's error type does not grow. */
  readonly nodes?: ReadonlyArray<Node.GlobalNode<unknown>>
  /** Extra Location-scoped nodes appended to `locationServices` in every Location map the root builds. */
  readonly locationNodes?: ReadonlyArray<Node.LocationNode<unknown, LocationError>>
  /** Context.Reference overrides (core/host/* references), provided to the API layer. */
  readonly references?: Layer.Layer<never, never, ReferenceServices>
}

````

## REUSE-119-E119-031

{
  "id": "REUSE-119-E119-031",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/core/src/host.ts",
    "git_blob_sha": "a0fc5bc9a36e50315b0ddddf4de3566555711250",
    "sha256": "9c20433f123ac8ea41773434faaceaecfe87787143689f6862ef28e05a87cb0f",
    "byte_length": 3802,
    "local_source_path": "_inputs/review118-current/packages/core/src/host.ts"
  },
  "byte_start": 3679,
  "byte_end_exclusive": 3802,
  "byte_length": 123,
  "sha256": "c220554678e6b1d28f3187fc5927adb11147a46db5dde8c37951736cd2e1214a",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2324"
}

````
}

function repeated(names: ReadonlyArray<string>) {
  return names.find((name, index) => names.indexOf(name) !== index)
}
````

## REUSE-119-E119-032

{
  "id": "REUSE-119-E119-032",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/sdk-next/README.md",
    "git_blob_sha": "00a9aedf6f858019cf4d5e5a093a9b5685063ff2",
    "sha256": "076ff76af2dd5dcd98595614613a1d566ee8609acf379d55056905548736e550",
    "byte_length": 5114,
    "local_source_path": "_inputs/review119-current/packages/sdk-next/README.md"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1025,
  "byte_length": 1025,
  "sha256": "d1b1118008b14c8e02153d5bcab9e55d432535e1661475cbf2ca1545b8c47a54",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2336"
}

````
# @orchestra/sdk-next

Effect-native, in-process Orchestra host for embedded applications. It composes Client, Core and Server and runs Server's assembled HTTP router in memory: no listener, no network I/O, and the same routing, middleware, handlers, codecs and errors as the network client. Provider calls, tools and durable storage can still perform I/O.

This package is the only place that composes Client with Core and Server; Client itself never depends on them.

## Who uses it

Nothing else in the workspace imports it yet; it is the embedding entry point for outside consumers.

## Entry points

`@orchestra/sdk-next` is the single public entry. It exports `Orchestra` (`create()` and `layer`), the `Tool` namespace (`make`, `Failure`, `RegistrationError`), and Client types and schemas such as `Session`, `Prompt`, `Location`, `Model` and `OrchestraEvent`. The host exposes the Client session and event APIs, including `sessions.events({ sessionID, after })`, `sessions.interrupt(...)` and `sessions.message(...)`.
````

## REUSE-119-E119-033

{
  "id": "REUSE-119-E119-033",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/sdk-next/README.md",
    "git_blob_sha": "00a9aedf6f858019cf4d5e5a093a9b5685063ff2",
    "sha256": "076ff76af2dd5dcd98595614613a1d566ee8609acf379d55056905548736e550",
    "byte_length": 5114,
    "local_source_path": "_inputs/review119-current/packages/sdk-next/README.md"
  },
  "byte_start": 1601,
  "byte_end_exclusive": 3991,
  "byte_length": 2390,
  "sha256": "1b6108454f9e43eb61b72a4cf995f7fc0fb0602bab6da9de2a5436257a7a9feb",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2358"
}

````
`Orchestra.create()` needs an Effect Scope; closing it disposes the router, Location services, fibers and scoped tool registrations. Tools registered with `orchestra.tools.register` are shared across the host's Locations.

You can select a store and supply existing Core host contributions:

    yield* Orchestra.create({
      database: "/absolute/path/orchestra.sqlite",
      host: [contribution],
    })

Omitting `database` keeps the default filename captured when Core loaded. An explicit filename must be absolute; literal `:memory:` creates a separate private database for each host. Empty or relative filenames, `file:` URIs and named/shared memory are refused. Host contributions are trusted application code using the existing Core `Host.Contribution` contract. They can supply model resolvers and scoped resources; they cannot replace Database or the reserved Session execution services.

Only one live embedded host can own a physical file store within the same process and SDK module instance. Existing symlink, hardlink and filesystem case aliases identify that same store. A second create fails with `Orchestra.StoreInUseError`, leaving the first host running. Use separate files or separate private memory stores when hosts must coexist. Closing a host's Scope releases custody after its router, execution, database and retained file handle finish closing; await that teardown before reopening the store.

Store acquisition can create missing parents and an empty file before SQLite opens. Constructor failure closes its resources and releases custody even if the caller catches the failure in a still-live Scope. It retains the selected file for retry, including any valid SQLite data already initialized. An interruption waits for a filesystem operation already in progress to hand off its handle safely before returning. Invalid or unverifiable stores fail with `Orchestra.UnsupportedStoreError`. Both error classes are available from the `Orchestra` namespace and as named package exports.

The assembled router still initializes on its first request. A later request or router initialization failure does not release a successfully created host's custody; close its owning Scope when finished. Custody does not coordinate other processes, Workers or duplicated SDK bundles, and does not protect against an external actor replacing or renaming an active database file.
````

## REUSE-119-E119-034

{
  "id": "REUSE-119-E119-034",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/sdk-next/src/orchestra.ts",
    "git_blob_sha": "0a8009ba9ac8d51b0a0c27363786176479dc8532",
    "sha256": "9d85372836e38cf77d1b0ff9093a0bfa5ebfaed1dc0059c5a385ff917606e320",
    "byte_length": 2642,
    "local_source_path": "_inputs/review121-historical/packages/sdk-next/src/orchestra.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 2642,
  "byte_length": 2642,
  "sha256": "9d85372836e38cf77d1b0ff9093a0bfa5ebfaed1dc0059c5a385ff917606e320",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2381"
}

````
import { Orchestra } from "@orchestra/client/effect"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { PermissionSaved } from "@orchestra/core/permission/saved"
import { ApplicationTools } from "@orchestra/core/tool/application-tools"
import { createEmbeddedRoutes } from "@orchestra/server/routes"
import { Principal } from "@orchestra/server/principal"
import { CapabilityOperator } from "@orchestra/core/capability/operator/index"
import { Context, Effect, Layer, Scope } from "effect"
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/unstable/http"
import { makeOperatorTransport } from "./operator-transport"

export const create = Effect.fn("Orchestra.create")(function* () {
  const scope = yield* Scope.Scope
  const memoMap = yield* Layer.makeMemoMap
  const context = yield* Layer.buildWithMemoMap(
    AppNodeBuilder.build(LayerNode.group([ApplicationTools.node, PermissionSaved.node, ClaudeCodeAccount.node])),
    memoMap,
    scope,
  )
  const tools = Context.get(context, ApplicationTools.Service)
  const permissions = Context.get(context, PermissionSaved.Service)
  const account = Context.get(context, ClaudeCodeAccount.Service)
  const operator = yield* CapabilityOperator.make({ principal: Principal.account(),
    scope: { placements: "instance", actions: ["*"] } }).pipe(Effect.orDie)
  const web = yield* Effect.acquireRelease(
    Effect.sync(() =>
      HttpRouter.toWebHandler(
        createEmbeddedRoutes({ operator }).pipe(
          HttpRouter.provideRequest(
            Layer.mergeAll(
              Layer.succeed(PermissionSaved.Service, permissions),
              Layer.succeed(ClaudeCodeAccount.Service, account),
            ),
          ),
          Layer.provide(HttpServer.layerServices),
        ),
        { disableLogger: true, memoMap },
      ),
    ),
    (web) => Effect.promise(web.dispose),
  )
  const transport = yield* makeOperatorTransport(web.handler, operator).pipe(Effect.orDie)
  const client = yield* Orchestra.make({ baseUrl: "http://orchestra.local", headers: transport.headers }).pipe(
    Effect.provide(FetchHttpClient.layer),
    Effect.provideService(FetchHttpClient.Fetch, transport.fetch),
  )
  return {
    ...client,
    tools: { register: tools.register },
  }
})

export type Interface = Effect.Success<ReturnType<typeof create>>

export class Service extends Context.Service<Service, Interface>()("@orchestra/sdk-next/Orchestra") {}

export const layer = Layer.effect(Service, create())
````

## REUSE-119-E119-035

{
  "id": "REUSE-119-E119-035",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/sdk-next/test/embedded.test.ts",
    "git_blob_sha": "4c0d07f583290610ebabd92ad20989c39a7f52f9",
    "sha256": "000589d2df364e997d8d654b4cac8669aac907f8c569397c18bac29fcf5d2ffa",
    "byte_length": 10624,
    "local_source_path": "_inputs/review119-current/packages/sdk-next/test/embedded.test.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 10624,
  "byte_length": 10624,
  "sha256": "000589d2df364e997d8d654b4cac8669aac907f8c569397c18bac29fcf5d2ffa",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2447"
}

````
import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Capability } from "@orchestra/schema/capability"
import { ForbiddenError } from "@orchestra/protocol/errors"
import { Deferred, Effect, Latch, Option, Schema, Stream } from "effect"
import type { OrchestraEvent } from "../src"

// The first host boots the whole Core graph, and the test itself waits up to 10 seconds for the prompted event.
test("embedded client uses the real router and handlers", async () => {
  const directory = await mkdtemp(join(tmpdir(), "orchestra-embedded-"))
  const { AbsolutePath, Agent, Location, Model, Orchestra, Prompt, Provider, Session, Tool } = await import("../src")
  const sessionID = Session.ID.make(`ses_embedded_${crypto.randomUUID()}`)
  const model = Model.Ref.make({ id: Model.ID.make("embedded"), providerID: Provider.ID.make("test") })

  try {
    const program = Effect.gen(function* () {
      const orchestra = yield* Orchestra.create({ database: join(directory, "orchestra.sqlite") })
      expect(yield* Effect.promise(() => Bun.file(join(directory, "orchestra.sqlite")).exists())).toBe(true)
      const operator = yield* orchestra.operator.inspect({ location: { directory } })
      const nextOperator = yield* orchestra.operator.inspect({ location: { directory } })
      expect(operator.origin).toBe("sdk")
      expect(operator.requestID).not.toBe(nextOperator.requestID)
      expect(operator.scopeHash).toBe(nextOperator.scopeHash)
      expect(yield* orchestra.connections.list({ location: { directory } })).toEqual({ items: [], coverage: "live" })
      expect(Schema.encodeUnknownSync(ForbiddenError)(yield* orchestra.connections.get({ location: { directory },
        connectionID: Capability.ConnectionID.create() }).pipe(Effect.flip))).toEqual({
        _tag: "ForbiddenError", message: "Request denied",
      })
      yield* orchestra.tools.register({
        embedded_tool: Tool.make({
          description: "Embedded test tool",
          input: Schema.Struct({}),
          output: Schema.Struct({ ok: Schema.Boolean }),
          execute: () => Effect.succeed({ ok: true }),
        }),
      })

      const created = yield* orchestra.sessions.create({
        id: sessionID,
        agent: Agent.ID.make("maestro"),
        location: Location.Ref.make({ directory: AbsolutePath.make(directory) }),
      })
      yield* orchestra.sessions.switchModel({ sessionID, model })
      const selected = yield* orchestra.sessions.get({ sessionID })
      const page = yield* orchestra.sessions.list({ directory: AbsolutePath.make(directory) })
      const active = yield* orchestra.sessions.active()
      const admitted = yield* orchestra.sessions.prompt({
        sessionID,
        prompt: Prompt.make({ text: "Do not run" }),
        resume: false,
      })
      const context = yield* orchestra.sessions.context({ sessionID })
      const wake = yield* orchestra.sessions.prompt({
        sessionID,
        prompt: Prompt.make({ text: "Promote this input" }),
      })
      const prompted = yield* orchestra.sessions.events({ sessionID }).pipe(
        Stream.filter((event) => event.type === "session.next.prompted" && event.data.messageID === wake.id),
        Stream.runHead,
        Effect.timeout("10 seconds"),
        Effect.map(Option.getOrThrow),
      )
      const wakeContext = yield* orchestra.sessions.context({ sessionID })
      const events = yield* orchestra.sessions
        .events({ sessionID })
        .pipe(Stream.take(2), Stream.runCollect)
      const modelMessage = Option.fromNullishOr(context.find((message) => message.type === "model-switched")).pipe(
        Option.getOrThrow,
      )
      const message = yield* orchestra.sessions.message({ sessionID, messageID: modelMessage.id })
      yield* orchestra.sessions.interrupt({ sessionID })
      const other = yield* orchestra.sessions.create({
        location: Location.Ref.make({ directory: AbsolutePath.make(directory) }),
      })
      const missingSessionID = Session.ID.make(`ses_missing_${crypto.randomUUID()}`)
      const missing = yield* Effect.all(
        [
          orchestra.sessions.events({ sessionID: missingSessionID }).pipe(Stream.runHead, Effect.flip),
          orchestra.sessions.interrupt({ sessionID: missingSessionID }).pipe(Effect.flip),
          orchestra.sessions.message({ sessionID: missingSessionID, messageID: modelMessage.id }).pipe(Effect.flip),
        ],
        { concurrency: "unbounded" },
      )
      const missingMessage = yield* Effect.flip(
        orchestra.sessions.message({
          sessionID: other.id,
          messageID: modelMessage.id,
        }),
      )

      expect(created.id).toBe(sessionID)
      expect(selected.model?.id).toBe(model.id)
      expect(selected.model?.providerID).toBe(model.providerID)
      expect(page.data.some((session) => session.id === sessionID)).toBe(true)
      expect(active).toEqual({})
      expect(admitted.sessionID).toBe(sessionID)
      expect(prompted.type).toBe("session.next.prompted")
      expect(wakeContext).toContainEqual(expect.objectContaining({ id: wake.id, type: "user" }))
      expect(context.some((message) => message.type === "model-switched")).toBe(true)
      expect(Array.from(events)).toMatchObject([
        { type: "session.next.created", durable: { seq: 0 } },
        { type: "session.next.model.switched", durable: { seq: 1 } },
      ])
      expect(message).toEqual(modelMessage)
      expect(missing.map((error) => error._tag)).toEqual([
        "SessionNotFoundError",
        "SessionNotFoundError",
        "SessionNotFoundError",
      ])
      expect(missingMessage._tag).toBe("MessageNotFoundError")
    })
    await Effect.runPromise(Effect.scoped(program))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 10_000)

test("Location-owned runner events reach the ready global client", async () => {
  const directory = await mkdtemp(join(tmpdir(), "orchestra-embedded-events-"))
  const { AbsolutePath, Location, Orchestra, Prompt, Session } = await import("../src")
  const sessionID = Session.ID.make(`ses_embedded_${crypto.randomUUID()}`)

  try {
    const program = Effect.gen(function* () {
      const orchestra = yield* Orchestra.create({ database: join(directory, "orchestra.sqlite") })
      expect(yield* Effect.promise(() => Bun.file(join(directory, "orchestra.sqlite")).exists())).toBe(true)
      const connected = yield* Latch.make(false)
      const prompted = yield* Deferred.make<OrchestraEvent>()
      yield* orchestra.events.subscribe().pipe(
        Stream.runForEach((event) =>
          event.type === "server.connected"
            ? connected.open
            : event.type === "session.next.prompted" && event.data.sessionID === sessionID
              ? Deferred.succeed(prompted, event).pipe(Effect.asVoid)
              : Effect.void,
        ),
        Effect.forkScoped,
      )
      yield* connected.await
      yield* orchestra.sessions.create({
        id: sessionID,
        location: Location.Ref.make({ directory: AbsolutePath.make(directory) }),
      })
      yield* orchestra.sessions.prompt({ sessionID, prompt: Prompt.make({ text: "Observe this input" }) })

      const event = yield* Deferred.await(prompted).pipe(Effect.timeout("4 seconds"))
      expect(event.durable).toEqual(expect.objectContaining({ aggregateID: sessionID, seq: expect.any(Number) }))
    })
    await Effect.runPromise(Effect.scoped(program))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 10_000)

test("independent embedded file stores do not share live notifications", async () => {
  const directory = await mkdtemp(join(tmpdir(), "orchestra-embedded-hosts-"))
  const { AbsolutePath, Agent, Location, Orchestra, Session } = await import("../src")
  const sessionID = Session.ID.make(`ses_embedded_${crypto.randomUUID()}`)

  try {
    const program = Effect.gen(function* () {
      const first = yield* Orchestra.create({ database: join(directory, "first.sqlite") })
      const second = yield* Orchestra.create({ database: join(directory, "second.sqlite") })
      expect(yield* Effect.promise(() => Bun.file(join(directory, "first.sqlite")).exists())).toBe(true)
      expect(yield* Effect.promise(() => Bun.file(join(directory, "second.sqlite")).exists())).toBe(true)
      const firstReady = yield* Latch.make(false)
      const secondReady = yield* Latch.make(false)
      const firstEvent = yield* Latch.make(false)
      const secondEvent = yield* Latch.make(false)
      const observe = (ready: Latch.Latch, event: Latch.Latch) =>
        Stream.runForEach((notification: OrchestraEvent) =>
          notification.type === "server.connected"
            ? ready.open
            : notification.type === "session.next.agent.switched" && notification.data.sessionID === sessionID
              ? event.open
              : Effect.void,
        )

      yield* first.events.subscribe().pipe(observe(firstReady, firstEvent), Effect.forkScoped)
      yield* second.events.subscribe().pipe(observe(secondReady, secondEvent), Effect.forkScoped)
      yield* Effect.all([firstReady.await, secondReady.await], { discard: true })
      yield* first.sessions.create({
        id: sessionID,
        location: Location.Ref.make({ directory: AbsolutePath.make(directory) }),
      })
      yield* first.sessions.switchAgent({ sessionID, agent: Agent.ID.make("reviewer") })

      yield* firstEvent.await.pipe(Effect.timeout("2 seconds"))
      expect(Option.isNone(yield* secondEvent.await.pipe(Effect.timeoutOption("100 millis")))).toBe(true)
    })
    await Effect.runPromise(Effect.scoped(program))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 10_000)

test("embedded client is available as a Layer service", async () => {
  const directory = await mkdtemp(join(tmpdir(), "orchestra-embedded-layer-"))
  const { AbsolutePath, Location, Orchestra, Session } = await import("../src")
  const sessionID = Session.ID.make(`ses_embedded_${crypto.randomUUID()}`)

  try {
    const created = await Effect.runPromise(
      Effect.gen(function* () {
        const orchestra = yield* Orchestra.Service
        return yield* orchestra.sessions.create({
          id: sessionID,
          location: Location.Ref.make({ directory: AbsolutePath.make(directory) }),
        })
      }).pipe(Effect.provide(Orchestra.layer), Effect.scoped),
    )

    expect(created.id).toBe(sessionID)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
````

## REUSE-119-E119-036

{
  "id": "REUSE-119-E119-036",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/event.ts",
    "git_blob_sha": "fd237077e949ffd4d7453e1c1e09b6d3a833b380",
    "sha256": "2c9dced0b41d0ea55d97361273dd1f4bb6fc4d295c3927a2905c6a7deefe7e22",
    "byte_length": 2257,
    "local_source_path": "_inputs/review119-current/packages/protocol/src/groups/event.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 2257,
  "byte_length": 2257,
  "sha256": "2c9dced0b41d0ea55d97361273dd1f4bb6fc4d295c3927a2905c6a7deefe7e22",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2752"
}

````
import { Event } from "@orchestra/schema/event"
import { EventManifest } from "@orchestra/schema/event-manifest"
import { Location } from "@orchestra/schema/location"
import type { Definition } from "@orchestra/schema/event"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/unstable/httpapi"

const fields = {
  id: Event.ID,
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  durable: Schema.optional(Schema.Struct({ aggregateID: Schema.String, seq: Schema.Int, version: Schema.Int })),
  location: Schema.optional(Location.Ref),
}

const schema = <const Definitions extends ReadonlyArray<Definition>>(definitions: Definitions) =>
  Schema.Union([
    ...definitions,
    ...(definitions.some((definition) => definition.type === "server.connected")
      ? []
      : [
          Schema.Struct({
            ...fields,
            type: Schema.Literal("server.connected"),
            data: Schema.Struct({}),
          }).annotate({ identifier: "V2Event.server.connected" }),
        ]),
  ]).annotate({ identifier: "V2Event" })

const make = <const Definitions extends ReadonlyArray<Definition>>(definitions: Definitions) => {
  const EventSchema = schema(definitions)
  return {
    schema: EventSchema,
    group: HttpApiGroup.make("server.event")
      .add(
        HttpApiEndpoint.get("event.subscribe", "/api/event", {
          success: HttpApiSchema.StreamSse({ data: EventSchema }),
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "v2.event.subscribe",
            summary: "Subscribe to events",
            description: "Subscribe to native event payloads for the server.",
          }),
        ),
      )
      .annotateMerge(OpenApi.annotations({ title: "events", description: "Experimental event stream route." })),
  }
}

export const makeEventGroup = <const Definitions extends ReadonlyArray<Definition>>(definitions: Definitions) =>
  make(definitions).group

const event = make(EventManifest.ServerDefinitions)
export const EventGroup = event.group
export const OrchestraEvent = event.schema
export type OrchestraEvent = typeof OrchestraEvent.Type
export type OrchestraEventEncoded = typeof OrchestraEvent.Encoded
````

## REUSE-119-E119-037

{
  "id": "REUSE-119-E119-037",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/src/event.ts",
    "git_blob_sha": "21d0aceeaeb06247f4b2f2ceaeee53f81e1b9cf6",
    "sha256": "0542c9dedbd6f769cd95bb8624ff9449067b56b66c52d818bb7f11b78bcb75de",
    "byte_length": 4331,
    "local_source_path": "_inputs/review119-current/packages/schema/src/event.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 4331,
  "byte_length": 4331,
  "sha256": "0542c9dedbd6f769cd95bb8624ff9449067b56b66c52d818bb7f11b78bcb75de",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2815"
}

````
export * as Event from "./event"

import { Schema } from "effect"
import { optional } from "./schema"
import { ascending } from "./identifier"
import { Location } from "./location"
import { statics } from "./schema"

export const ID = Schema.String.check(Schema.isStartsWith("evt_")).pipe(
  Schema.brand("Event.ID"),
  statics((schema) => ({ create: () => schema.make("evt_" + ascending()) })),
)
export type ID = typeof ID.Type

export type Definition<
  Type extends string = string,
  DataSchema extends Schema.Codec<unknown, unknown> = Schema.Codec<unknown, unknown>,
> = Schema.Top & {
  readonly type: Type
  readonly durable?: {
    readonly version: number
    readonly aggregate: string
  }
  readonly data: DataSchema
}

export type Data<D extends Definition> = Schema.Schema.Type<D["data"]>

export type Payload<D extends Definition = Definition> = {
  readonly id: ID
  readonly type: D["type"]
  readonly data: Data<D>
  readonly durable?: {
    readonly aggregateID: string
    readonly seq: number
    readonly version: number
  }
  readonly location?: Location.Ref
  readonly metadata?: Record<string, unknown>
}

export function define<
  const Type extends string,
  const Fields extends Readonly<Record<PropertyKey, Schema.Codec<unknown, unknown>>>,
>(input: {
  readonly type: Type
  readonly durable?: {
    readonly version: number
    readonly aggregate: string
  }
  readonly schema: Fields
  /** Optional shared OpenAPI component name for data repeated in event envelopes. */
  readonly dataIdentifier?: string
}) {
  const data = Schema.Struct(input.schema).pipe((schema) =>
    input.dataIdentifier ? schema.annotate({ identifier: input.dataIdentifier }) : schema,
  )
  return Schema.Struct({
    id: ID,
    metadata: optional(Schema.Record(Schema.String, Schema.Unknown)),
    type: Schema.Literal(input.type),
    durable: optional(Schema.Struct({ aggregateID: Schema.String, seq: Schema.Int, version: Schema.Int })),
    location: optional(Location.Ref),
    data,
  })
    .annotate({ identifier: input.type })
    .pipe(
      statics(() => ({
        type: input.type,
        ...(input.durable === undefined ? {} : { durable: input.durable }),
        data,
      })),
    ) satisfies Definition<Type, typeof data>
}

export function inventory<const Definitions extends ReadonlyArray<Definition>>(...definitions: Definitions) {
  return Object.freeze(definitions)
}

export function latest(definitions: ReadonlyArray<Definition>) {
  return readonlyMap(
    definitions.reduce((result, definition) => {
      const existing = result.get(definition.type)
      if (!existing) {
        result.set(definition.type, definition)
        return result
      }
      if (definition.durable && existing.durable && definition.durable.version !== existing.durable.version) {
        if (definition.durable.version > existing.durable.version) result.set(definition.type, definition)
        return result
      }
      if (definition !== existing) throw new Error(`Duplicate latest event definition for ${definition.type}`)
      return result
    }, new Map<string, Definition>()),
  )
}

export function versionedType(type: string, version: number) {
  return `${type}.${version}`
}

export function durable<const Definitions extends ReadonlyArray<Definition>>(definitions: Definitions) {
  return readonlyMap(
    definitions.reduce((result, definition) => {
      if (!definition.durable) return result
      const key = versionedType(definition.type, definition.durable.version)
      if (result.has(key)) throw new Error(`Duplicate durable event definition for ${key}`)
      result.set(key, definition)
      return result
    }, new Map<string, Definitions[number]>()),
  )
}

function readonlyMap<Key, Value>(map: Map<Key, Value>): ReadonlyMap<Key, Value> {
  const result: ReadonlyMap<Key, Value> = Object.freeze({
    get size() {
      return map.size
    },
    entries: () => map.entries(),
    forEach: (callback: (value: Value, key: Key, map: ReadonlyMap<Key, Value>) => void, thisArg?: unknown) =>
      map.forEach((value, key) => callback.call(thisArg, value, key, result)),
    get: (key: Key) => map.get(key),
    has: (key: Key) => map.has(key),
    keys: () => map.keys(),
    values: () => map.values(),
    [Symbol.iterator]: () => map[Symbol.iterator](),
  })
  return result
}
````

## REUSE-119-E119-038

{
  "id": "REUSE-119-E119-038",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/src/event-manifest.ts",
    "git_blob_sha": "12c988bd667a781e53928fc86cf2e1af99c185cc",
    "sha256": "ab974f317880b2e6fdec70607a58da6c492dfd205fe9b275bfbe6ddd44d6430c",
    "byte_length": 2774,
    "local_source_path": "_inputs/review119-current/packages/schema/src/event-manifest.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 2774,
  "byte_length": 2774,
  "sha256": "ab974f317880b2e6fdec70607a58da6c492dfd205fe9b275bfbe6ddd44d6430c",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2951"
}

````
export * as EventManifest from "./event-manifest"

import { Board } from "./board"
import { Catalog } from "./catalog"
import { Durable } from "./durable-event-manifest"
import { Event } from "./event"
import { FileSystem } from "./filesystem"
import { FileSystemWatcher } from "./filesystem-watcher"
import { InstallationEvent } from "./installation-event"
import { Integration } from "./integration"
import { LspEvent } from "./lsp-event"
import { McpEvent } from "./mcp-event"
import { MaestroEvent } from "./maestro-event"
import { ModelsDev } from "./models-dev"
import { Permission } from "./permission"
import { Plugin } from "./plugin"
import { Project } from "./project"
import { ProjectDirectories } from "./project-directories"
import { Pty } from "./pty"
import { Question } from "./question"
import { Reference } from "./reference"
import { RelayHook } from "./relay-hook"
import { ServerEvent } from "./server-event"
import { SessionCompactionEvent } from "./session-compaction-event"
import { SessionEvent } from "./session-event"
import { SessionStatusEvent } from "./session-status-event"
import { SessionTodo } from "./session-todo"
import { TuiEvent } from "./tui-event"
import { VcsEvent } from "./vcs-event"
import { WorkspaceEvent } from "./workspace-event"
import { WorktreeEvent } from "./worktree-event"

const coreDefinitions = Event.inventory(
  ...SessionEvent.Definitions,
  ...MaestroEvent.Definitions,
)

const foundationDefinitions = Event.inventory(
  ...ModelsDev.Event.Definitions,
  ...Integration.Event.Definitions,
  ...Catalog.Event.Definitions,
  ...coreDefinitions,
)

const featureDefinitions = Event.inventory(
  ...Board.Event.Definitions,
  ...FileSystem.Event.Definitions,
  ...Reference.Event.Definitions,
  ...Permission.Event.Definitions,
  ...Plugin.Event.Definitions,
  ...ProjectDirectories.Event.Definitions,
  ...FileSystemWatcher.Event.Definitions,
  ...Pty.Event.Definitions,
  ...Question.Event.Definitions,
  ...RelayHook.Definitions,
)

export const ServerDefinitions = Event.inventory(
  ...foundationDefinitions,
  ...featureDefinitions,
  ...SessionTodo.Event.Definitions,
  // The server's HEAD watcher announces a branch switch.
  ...VcsEvent.Definitions,
)

export const Definitions = Event.inventory(
  ...foundationDefinitions,
  ...InstallationEvent.Definitions,
  ...featureDefinitions,
  ...SessionTodo.Event.Definitions,
  ...LspEvent.Definitions,
  ...TuiEvent.Definitions,
  ...McpEvent.Definitions,
  ...Project.Event.Definitions,
  ...SessionStatusEvent.Definitions,
  ...SessionCompactionEvent.Definitions,
  ...VcsEvent.Definitions,
  ...WorkspaceEvent.Definitions,
  ...WorktreeEvent.Definitions,
  ...ServerEvent.Definitions,
)
export const Latest = Event.latest(Definitions)
export { Durable }
````

## REUSE-119-E119-039

{
  "id": "REUSE-119-E119-039",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/src/durable-event-manifest.ts",
    "git_blob_sha": "5cae2642fa7997a9f845464c4073533bfe79390b",
    "sha256": "2e7387c7039c94f398e504fd2e53449d40e7ef614e73eb2c774b8619848410a6",
    "byte_length": 738,
    "local_source_path": "_inputs/review119-current/packages/schema/src/durable-event-manifest.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 738,
  "byte_length": 738,
  "sha256": "2e7387c7039c94f398e504fd2e53449d40e7ef614e73eb2c774b8619848410a6",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3041"
}

````
export * as DurableEventManifest from "./durable-event-manifest"

import { Event } from "./event"
import { MaestroEvent } from "./maestro-event"
import { RelayHook } from "./relay-hook"
import { ResearchEvent } from "./research-event"
import { SessionEvent } from "./session-event"
import { ReviewPrecisionEvent } from "./review-precision-event"

export const SessionDurable = {
  definitions: Event.durable(SessionEvent.DurableDefinitions),
  schema: SessionEvent.Durable,
} as const

export const Durable = Event.durable([
  ...SessionEvent.DurableDefinitions,
  ...MaestroEvent.Definitions,
  ...MaestroEvent.DurableOnlyDefinitions,
  ...RelayHook.Definitions,
  ...ResearchEvent.Definitions,
  ...ReviewPrecisionEvent.Definitions,
])
````

## REUSE-119-E119-040

{
  "id": "REUSE-119-E119-040",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/src/session-event.ts",
    "git_blob_sha": "3a4a13afdcadfca857415de1cbaa7efe1e4411e5",
    "sha256": "95e491153b00b10877eae4bbf980ba10a8501c6dccd3c9bb94e538e39240fd3e",
    "byte_length": 15647,
    "local_source_path": "_inputs/review119-current/packages/schema/src/session-event.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1585,
  "byte_length": 1585,
  "sha256": "8af4622530c7e376e3ea4c20e46a45dbb18aafae65a72b8dcd278e4d6daf989e",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3070"
}

````
export * as SessionEvent from "./session-event"

import { Schema } from "effect"
import { optional } from "./schema"
import { Event } from "./event"
import { ProviderMetadata, ToolContent } from "./llm"
import { Delivery } from "./session-delivery"
import { Model } from "./model"
import { DateTimeUtcFromMillis, NonNegativeInt, RelativePath } from "./schema"
import { FileAttachment, Prompt } from "./prompt"
import { SessionID } from "./session-id"
import { Location } from "./location"
import { SessionMessage } from "./session-message"
import { Revert } from "./revert"
import { PromptContext } from "./prompt-context"
import { SessionSubagentModels } from "./session-subagent-models"
import { Permission } from "./permission"
import { ProjectID } from "./project-id"

export { FileAttachment }

export const Source = Schema.Struct({
  start: NonNegativeInt,
  end: NonNegativeInt,
  text: Schema.String,
}).annotate({
  identifier: "session.next.event.source",
})
export interface Source extends Schema.Schema.Type<typeof Source> {}

const Base = {
  timestamp: DateTimeUtcFromMillis,
  sessionID: SessionID,
}
const PromptFields = {
  ...Base,
  messageID: SessionMessage.ID,
  prompt: Prompt,
  promptContext: PromptContext.Info.pipe(optional),
  delivery: Delivery,
}

const options = {
  durable: {
    aggregate: "sessionID",
    version: 1,
  },
} as const
const stepSettlementOptions = {
  durable: {
    aggregate: "sessionID",
    version: 2,
  },
} as const

export const UnknownError = SessionMessage.UnknownError
export type UnknownError = SessionMessage.UnknownError
````

## REUSE-119-E119-041

{
  "id": "REUSE-119-E119-041",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/src/session-event.ts",
    "git_blob_sha": "3a4a13afdcadfca857415de1cbaa7efe1e4411e5",
    "sha256": "95e491153b00b10877eae4bbf980ba10a8501c6dccd3c9bb94e538e39240fd3e",
    "byte_length": 15647,
    "local_source_path": "_inputs/review119-current/packages/schema/src/session-event.ts"
  },
  "byte_start": 5573,
  "byte_end_exclusive": 6439,
  "byte_length": 866,
  "sha256": "e6523da55d450643e165c126c459206d27720c213d07a02daf87c8edeb72623b",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3134"
}

````
  export const Ended = Event.define({
    type: "session.next.step.ended",
    ...stepSettlementOptions,
    schema: {
      ...Base,
      assistantMessageID: SessionMessage.ID,
      finish: Schema.String,
      cost: Schema.Finite,
      costSource: SessionMessage.CostSource.pipe(optional),
      /** Absent in historical events: billing availability was not captured. */
      usageKnown: Schema.Boolean.pipe(optional),
      tokens: Schema.Struct({
        input: Schema.Finite,
        output: Schema.Finite,
        reasoning: Schema.Finite,
        cache: Schema.Struct({
          read: Schema.Finite,
          write: Schema.Finite,
        }),
      }).annotate({ identifier: "SessionStepTokens" }),
      snapshot: Schema.String.pipe(optional),
      files: Schema.Array(RelativePath).pipe(optional),
    },
  })
  export type Ended = typeof Ended.Type
````

## REUSE-119-E119-042

{
  "id": "REUSE-119-E119-042",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/src/session-event.ts",
    "git_blob_sha": "3a4a13afdcadfca857415de1cbaa7efe1e4411e5",
    "sha256": "95e491153b00b10877eae4bbf980ba10a8501c6dccd3c9bb94e538e39240fd3e",
    "byte_length": 15647,
    "local_source_path": "_inputs/review119-current/packages/schema/src/session-event.ts"
  },
  "byte_start": 12290,
  "byte_end_exclusive": 13451,
  "byte_length": 1161,
  "sha256": "74ac6c299230f55cce08d805814102e651f86185a1c7c469798c107ccb825709",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3166"
}

````
export namespace Compaction {
  export const Started = Event.define({
    type: "session.next.compaction.started",
    ...options,
    schema: {
      ...Base,
      messageID: SessionMessage.ID,
      reason: Schema.Union([Schema.Literal("auto"), Schema.Literal("manual")]),
    },
  })
  export type Started = typeof Started.Type

  export const Delta = Event.define({
    type: "session.next.compaction.delta",
    schema: {
      ...Base,
      messageID: SessionMessage.ID,
      text: Schema.String,
    },
  })
  export type Delta = typeof Delta.Type

  export const Ended = Event.define({
    type: "session.next.compaction.ended",
    ...options,
    schema: {
      ...Base,
      messageID: SessionMessage.ID,
      reason: Started.data.fields.reason,
      text: Schema.String,
      recent: Schema.String,
    },
  })
  export type Ended = typeof Ended.Type

  export const Failed = Event.define({
    type: "session.next.compaction.failed",
    ...options,
    schema: {
      ...Base,
      messageID: SessionMessage.ID,
      reason: Started.data.fields.reason,
      error: UnknownError,
    },
  })
  export type Failed = typeof Failed.Type
}
````

## REUSE-119-E119-043

{
  "id": "REUSE-119-E119-043",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/src/session-event.ts",
    "git_blob_sha": "3a4a13afdcadfca857415de1cbaa7efe1e4411e5",
    "sha256": "95e491153b00b10877eae4bbf980ba10a8501c6dccd3c9bb94e538e39240fd3e",
    "byte_length": 15647,
    "local_source_path": "_inputs/review119-current/packages/schema/src/session-event.ts"
  },
  "byte_start": 13899,
  "byte_end_exclusive": 15647,
  "byte_length": 1748,
  "sha256": "fb934e3d9b76e0c4ec6066ac5f477da9170ca68d91a4d09e736dbcfe2f2aea1d",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3220"
}

````
export const DurableDefinitions = Event.inventory(
  Created,
  Renamed,
  Deleted,
  AgentSwitched,
  ModelSwitched,
  SubagentModelsChanged,
  PermissionChanged,
  ArchiveChanged,
  Moved,
  Prompted,
  PromptAdmitted,
  ContextUpdated,
  Synthetic,
  Shell.Started,
  Shell.Ended,
  Step.Started,
  Step.Ended,
  Step.Failed,
  Text.Started,
  Text.Ended,
  Tool.Input.Started,
  Tool.Input.Ended,
  Tool.Called,
  Tool.Progress,
  Tool.Success,
  Tool.Failed,
  Reasoning.Started,
  Reasoning.Ended,
  Retried,
  Compaction.Started,
  Compaction.Ended,
  Compaction.Failed,
  RevertEvent.Staged,
  RevertEvent.Cleared,
  RevertEvent.Committed,
)

export const Definitions = Event.inventory(
  Created,
  Renamed,
  Deleted,
  AgentSwitched,
  ModelSwitched,
  SubagentModelsChanged,
  PermissionChanged,
  ArchiveChanged,
  Moved,
  Prompted,
  PromptAdmitted,
  ContextUpdated,
  Synthetic,
  Shell.Started,
  Shell.Ended,
  Step.Started,
  Step.Ended,
  Step.Failed,
  Text.Started,
  Text.Delta,
  Text.Ended,
  Reasoning.Started,
  Reasoning.Delta,
  Reasoning.Ended,
  Tool.Input.Started,
  Tool.Input.Delta,
  Tool.Input.Ended,
  Tool.Called,
  Tool.Progress,
  Tool.Success,
  Tool.Failed,
  Retried,
  Compaction.Started,
  Compaction.Delta,
  Compaction.Ended,
  Compaction.Failed,
  RevertEvent.Staged,
  RevertEvent.Cleared,
  RevertEvent.Committed,
)

export const Durable = Schema.Union(DurableDefinitions, { mode: "oneOf" })
  .pipe(Schema.toTaggedUnion("type"))
  .annotate({ identifier: "SessionDurableEvent" })
export type DurableEvent = typeof Durable.Type

export const All = Schema.Union(Definitions, { mode: "oneOf" }).pipe(Schema.toTaggedUnion("type"))
export type Event = typeof All.Type
export type Type = Event["type"]
````

## REUSE-119-E119-044

{
  "id": "REUSE-119-E119-044",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/handlers/event.ts",
    "git_blob_sha": "6992b3105f23e77ff7997d7c61d6025eab4ddbdb",
    "sha256": "c7afc21f7b2b1697cc91856891fd875cc90fe18cab8b4c5bab17b046231f5adb",
    "byte_length": 3939,
    "local_source_path": "_inputs/review119-current/packages/server/src/handlers/event.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 3939,
  "byte_length": 3939,
  "sha256": "c7afc21f7b2b1697cc91856891fd875cc90fe18cab8b4c5bab17b046231f5adb",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3390"
}

````
import { EventV2 } from "@orchestra/core/event"
import { OrchestraEvent } from "@orchestra/protocol/groups/event"
import { Effect, Schema, Stream } from "effect"
import { HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import * as Sse from "effect/unstable/encoding/Sse"
import { Api } from "../api"

export const encodeEvent = (data: unknown) => JSON.stringify(Schema.encodeUnknownSync(OrchestraEvent)(data))

// The bus hands every subscriber the same payload object, so the encoded JSON is memoized on it: N open streams pay
// one schema encode and one stringify per event instead of N. The entry dies with the payload.
export const eventFrames = (encode: (data: unknown) => string = encodeEvent) => {
  const frames = new WeakMap<object, string>()
  return (data: object): Sse.Event => {
    const cached = frames.get(data)
    const json = cached ?? encode(data)
    if (cached === undefined) frames.set(data, json)
    return { _tag: "Event", event: "message", id: undefined, data: json }
  }
}

// The renderer reads this stream on its main thread. On a loaded machine it can fall seconds behind while a model
// streams token deltas, and a subscriber that overflows is cut and must resync everything. The capacity is large
// intended to ride out short stalls. This bounds queued items, not bytes: payload sizes vary, and large events can
// still retain substantial memory per slow subscriber.
export const subscriberCapacity = 4096

function eventType(data: object) {
  const type = "type" in data ? data.type : undefined
  return typeof type === "string" ? type : "unknown"
}

export const eventStream = (events: EventV2.Interface, frame = eventFrames()) => {
  const connected = {
    id: EventV2.ID.create(),
    type: "server.connected",
    data: {},
  }
  // Research, LSP and project events are published on this bus and are not in the public schema. Encoding
  // them used to throw and end every open subscription. Skip the event and say so once per type.
  const skipped = new Set<string>()
  const output = Stream.unwrap(
    Effect.gen(function* () {
      // Acquiring the bounded stream installs its listener before readiness is observable.
      const live = yield* EventV2.allBounded(events, subscriberCapacity)
      return Stream.make(connected).pipe(Stream.concat(live))
    }),
  ).pipe(
    Stream.mapEffect((data) =>
      Effect.try({
        try: () => frame(data),
        catch: () => eventType(data),
      }).pipe(
        Effect.catch((type) =>
          skipped.has(type)
            ? Effect.succeed(undefined)
            : Effect.logWarning("event stream skipped an event the public schema cannot name", { type }).pipe(
                Effect.andThen(Effect.sync(() => skipped.add(type))),
                Effect.as(undefined),
              ),
        ),
      ),
    ),
    Stream.filter((event): event is Sse.Event => event !== undefined),
    Stream.pipeThroughChannel(Sse.encode()),
  )
  // A comment frame keeps idle connections open and tells the client the server is alive.
  const heartbeat = Stream.tick("15 seconds").pipe(Stream.map(() => ": heartbeat\n\n"))
  return output.pipe(Stream.merge(heartbeat, { haltStrategy: "left" }), Stream.encodeText)
}

export const EventHandler = HttpApiBuilder.group(Api, "server.event", (handlers) =>
  Effect.gen(function* () {
    const events = yield* EventV2.Service
    // One memo for the whole server, so every subscriber reuses the first one's encode.
    const frame = eventFrames()
    return handlers.handleRaw("event.subscribe", () =>
      Effect.succeed(
        HttpServerResponse.stream(eventStream(events, frame), {
          contentType: "text/event-stream",
          headers: {
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
            "X-Content-Type-Options": "nosniff",
          },
        }),
      ),
    )
  }),
)
````

## REUSE-119-E119-045

{
  "id": "REUSE-119-E119-045",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/server/test/event-stream.test.ts",
    "git_blob_sha": "fbff2eb0f6d4e4affd069c662da7c61c4ead7a2a",
    "sha256": "fb7b290eab795201302829f1e2b78a7a836b0eec42af50a03c96e3dd68681be6",
    "byte_length": 3896,
    "local_source_path": "_inputs/review121-historical/packages/server/test/event-stream.test.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 3896,
  "byte_length": 3896,
  "sha256": "fb7b290eab795201302829f1e2b78a7a836b0eec42af50a03c96e3dd68681be6",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3488"
}

````
import { describe, expect, test } from "bun:test"
import { EventV2 } from "@orchestra/core/event"
import { Effect, Stream } from "effect"
import { encodeEvent, eventFrames, eventStream } from "../src/handlers/event"

type Subscriber = Parameters<EventV2.Interface["listen"]>[0]

// Only the event bus is a stand-in: it hands the stream's listener back so the test can publish while nothing reads.
function bus() {
  const listeners: Subscriber[] = []
  const service = {
    listen: (listener: Subscriber) =>
      Effect.sync(() => {
        listeners.push(listener)
        return Effect.void
      }),
  } as unknown as EventV2.Interface
  const publish = (count: number) =>
    Effect.forEach(
      Array.from({ length: count }),
      () =>
        Effect.forEach(
          listeners,
          (listener) => listener({ id: EventV2.ID.create(), type: "server.connected", data: {} } as never),
          { discard: true },
        ),
      { discard: true },
    )
  // The real bus hands every listener the same payload object.
  const broadcast = (id: string) => {
    const event = { id, type: "server.connected", data: {} } as never
    return Effect.forEach(listeners, (listener) => listener(event), { discard: true })
  }
  return { service, publish, broadcast }
}

describe("event stream", () => {
  test("keeps a reader that falls behind by a burst of events", () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const events = bus()
          const pull = yield* Stream.toPull(eventStream(events.service))
          const decoder = new TextDecoder()
          const frames = (chunk: ReadonlyArray<Uint8Array>) =>
            chunk
              .map((bytes) => decoder.decode(bytes))
              .join("")
              .split("data:").length - 1

          // The first pull installs the subscriber and delivers the connected event.
          let received = frames(yield* pull)
          // A slow renderer reads nothing while a model streams: the queue has to hold the whole burst.
          yield* events.publish(1000)
          while (received < 1001) received += frames(yield* pull)

          expect(received).toBe(1001)
        }),
      ),
    ))

  test("encodes an event once for every subscriber and gives them the same frame", () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const events = bus()
          // The real encoder behind a counter: how often each event id was encoded.
          const encoded = new Map<string, number>()
          const frame = eventFrames((data) => {
            const id = (data as { id: string }).id
            encoded.set(id, (encoded.get(id) ?? 0) + 1)
            return encodeEvent(data)
          })
          const pulls = yield* Effect.forEach([1, 2, 3], () => Stream.toPull(eventStream(events.service, frame)))
          const decoder = new TextDecoder()
          // Each subscriber first sees its own connected event and heartbeat; the frame under test is the one with `id`.
          const frameOf = Effect.fnUntraced(function* (pull: (typeof pulls)[number], id: string) {
            let text = ""
            while (!text.includes(id)) text += (yield* pull).map((bytes) => decoder.decode(bytes)).join("")
            return text.split("\n\n").find((part) => part.includes(id))
          })
          // Install every subscriber's listener before the event is published.
          yield* Effect.forEach(pulls, (pull) => frameOf(pull, "server.connected"))

          const id = EventV2.ID.create()
          yield* events.broadcast(id)
          const received = yield* Effect.forEach(pulls, (pull) => frameOf(pull, id))

          expect(received[0]).toContain(id)
          expect(received[1]).toBe(received[0])
          expect(received[2]).toBe(received[0])
          expect(encoded.get(id)).toBe(1)
        }),
      ),
    ))
})
````

## REUSE-119-E119-046

{
  "id": "REUSE-119-E119-046",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/session.ts",
    "git_blob_sha": "e1eb2c953daf8022322746dfa92c17d4691f4e3d",
    "sha256": "c3eda539c02b7bd3f363852298da9357b1b279b140e4a0d22608899ebb70e0eb",
    "byte_length": 30629,
    "local_source_path": "_work/review120-capture/current-protocol-session.source"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1553,
  "byte_length": 1553,
  "sha256": "f6ec40bb860f29de93525df7b8aad1e9c37b6e59336edfd637eaa06ad1073daf",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.session-contract"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3700"
}

````
import { SessionMessage } from "@orchestra/schema/session-message"
import { SessionInput } from "@orchestra/schema/session-input"
import { SessionRecovery } from "@orchestra/schema/session-recovery"
import { SessionSubagentModels } from "@orchestra/schema/session-subagent-models"
import { Permission } from "@orchestra/schema/permission"
import { PromptInput } from "@orchestra/schema/prompt-input"
import { Session } from "@orchestra/schema/session"
import { Project } from "@orchestra/schema/project"
import { AbsolutePath, NonNegativeInt, PositiveInt, RelativePath, statics } from "@orchestra/schema/schema"
import { Workspace } from "@orchestra/schema/workspace"
import { Context, Effect, Encoding, Result, Schema, SchemaGetter, Struct } from "effect"
import { HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware, HttpApiSchema, OpenApi } from "effect/unstable/httpapi"
import {
  ConflictError,
  InvalidCursorError,
  InvalidRequestError,
  MessageNotFoundError,
  ServiceUnavailableError,
  SessionNotFoundError,
  UnknownError,
} from "../errors"
import { Agent } from "@orchestra/schema/agent"
import { Model } from "@orchestra/schema/model"
import { Location } from "@orchestra/schema/location"
import { Revert } from "@orchestra/schema/revert"
import { SessionEvent } from "@orchestra/schema/session-event"
import { SessionTodo } from "@orchestra/schema/session-todo"

const SessionsQueryFields = {
  workspace: Workspace.ID.pipe(Schema.optional),
  limit: Schema.NumberFromString.pipe(Schema.decodeTo(PositiveInt), Schema.optional).annotate({
````

## REUSE-119-E119-047

{
  "id": "REUSE-119-E119-047",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/session.ts",
    "git_blob_sha": "e1eb2c953daf8022322746dfa92c17d4691f4e3d",
    "sha256": "c3eda539c02b7bd3f363852298da9357b1b279b140e4a0d22608899ebb70e0eb",
    "byte_length": 30629,
    "local_source_path": "_work/review120-capture/current-protocol-session.source"
  },
  "byte_start": 26483,
  "byte_end_exclusive": 28010,
  "byte_length": 1527,
  "sha256": "97008797ee755bb18dfba7f9b869e4dec2b34369c5a258cdfe4f1298c0b901e6",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.session-contract"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3738"
}

````
    .add(
      HttpApiEndpoint.get("session.history", "/api/session/:sessionID/history", {
        params: { sessionID: Session.ID },
        query: SessionHistoryQuery,
        success: Schema.Struct({
          data: Schema.Array(SessionEvent.Durable),
          hasMore: Schema.Boolean,
        }).annotate({ identifier: "SessionHistory" }),
        error: SessionNotFoundError,
      })
        .middleware(sessionLocationMiddleware)
        .annotateMerge(
          OpenApi.annotations({
            identifier: "v2.session.history",
            summary: "Get session history",
            description:
              "Read one finite page of public durable Session events after an exclusive aggregate sequence. Newly committed events may appear on later pages.",
          }),
        ),
    )
    .add(
      HttpApiEndpoint.get("session.events", "/api/session/:sessionID/event", {
        params: { sessionID: Session.ID },
        query: {
          after: Schema.NumberFromString.pipe(Schema.decodeTo(NonNegativeInt), Schema.optional),
        },
        success: HttpApiSchema.StreamSse({ data: SessionEvent.Durable }),
        error: SessionNotFoundError,
      })
        .middleware(sessionLocationMiddleware)
        .annotateMerge(
          OpenApi.annotations({
            identifier: "v2.session.events",
            summary: "Subscribe to session events",
            description: "Replay durable events after an aggregate sequence, then continue with new durable events.",
          }),
        ),
    )
````

## REUSE-119-E119-048

{
  "id": "REUSE-119-E119-048",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/server/src/handlers/session.ts",
    "git_blob_sha": "1ce1cd359f5c9bbfc12122fad3d4439655a1e5bb",
    "sha256": "8acca2bd207b45968d1540300fe7395a755249bd08ad1168d80a63863ded5b9e",
    "byte_length": 27133,
    "local_source_path": "_inputs/review121-historical/packages/server/src/handlers/session.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 987,
  "byte_length": 987,
  "sha256": "8f0c0c1b5c67094148035a74527e146e288085faaf0ab3c12d314d839a1d7141",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.session-contract"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3783"
}

````
import { SessionTodo, SessionV2 } from "@orchestra/core/session"
import { SessionProcess } from "@orchestra/core/session-process"
import { MoveSession } from "@orchestra/core/control-plane/move-session"
import { TaskBackground } from "@orchestra/core/tool/task-background"
import { SlashCommand } from "@orchestra/core/slash-command"
import { SessionSubagentModels } from "@orchestra/core/session/subagent-models"
import { DateTime, Effect, Stream } from "effect"
import { HttpApiBuilder, HttpApiSchema } from "effect/unstable/httpapi"
import { Api } from "../api"
import { SessionsCursor } from "@orchestra/protocol/groups/session"
import {
  ConflictError,
  InvalidCursorError,
  InvalidRequestError,
  MessageNotFoundError,
  ServiceUnavailableError,
  SessionNotFoundError,
  UnknownError,
} from "@orchestra/protocol/errors"
import { AbsolutePath } from "@orchestra/core/schema"
import { AppProcess } from "@orchestra/core/process"
import { FSUtil } from "@orchestra/core/fs-util"
````

## REUSE-119-E119-049

{
  "id": "REUSE-119-E119-049",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/server/src/handlers/session.ts",
    "git_blob_sha": "1ce1cd359f5c9bbfc12122fad3d4439655a1e5bb",
    "sha256": "8acca2bd207b45968d1540300fe7395a755249bd08ad1168d80a63863ded5b9e",
    "byte_length": 27133,
    "local_source_path": "_inputs/review121-historical/packages/server/src/handlers/session.ts"
  },
  "byte_start": 2181,
  "byte_end_exclusive": 2657,
  "byte_length": 476,
  "sha256": "3e05ced86a5b5e8b37ecc94ec222eaa050c564c68bc82207d2b2d785b20dd763",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.session-contract"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3812"
}

````
export const SessionHandler = HttpApiBuilder.group(Api, "server.session", (handlers) =>
  Effect.gen(function* () {
    const session = yield* SessionV2.Service
    const subagentModels = yield* SessionSubagentModels.Service
    const appProcess = yield* AppProcess.Service
    const sessionProcess = yield* SessionProcess.Service
    const fs = yield* FSUtil.Service
    const moveSession = yield* MoveSession.Service
    const taskBackground = yield* TaskBackground.Service
````

## REUSE-119-E119-050

{
  "id": "REUSE-119-E119-050",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/server/src/handlers/session.ts",
    "git_blob_sha": "1ce1cd359f5c9bbfc12122fad3d4439655a1e5bb",
    "sha256": "8acca2bd207b45968d1540300fe7395a755249bd08ad1168d80a63863ded5b9e",
    "byte_length": 27133,
    "local_source_path": "_inputs/review121-historical/packages/server/src/handlers/session.ts"
  },
  "byte_start": 24195,
  "byte_end_exclusive": 25215,
  "byte_length": 1020,
  "sha256": "d9ff7619ff355fd6e17230a6779c470119795e7d8ae3a839d4177070fe05d1fc",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.session-contract"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3828"
}

````
      .handle(
        "session.history",
        Effect.fn(function* (ctx) {
          return yield* session
            .history({
              sessionID: ctx.params.sessionID,
              after: ctx.query.after,
              limit: ctx.query.limit ?? DefaultSessionHistoryLimit,
            })
            .pipe(
              Effect.map((page) => ({
                data: page.events,
                hasMore: page.hasMore,
              })),
              Effect.catchTag(
                "Session.NotFoundError",
                (error) =>
                  new SessionNotFoundError({
                    sessionID: error.sessionID,
                    message: `Session not found: ${error.sessionID}`,
                  }),
              ),
            )
        }),
      )
      .handle(
        "session.events",
        Effect.fn((ctx) =>
          Effect.succeed(
            session.events({ sessionID: ctx.params.sessionID, after: ctx.query.after }).pipe(Stream.orDie),
          ),
        ),
      )
````

## REUSE-119-E119-051

{
  "id": "REUSE-119-E119-051",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated-effect/client.ts",
    "git_blob_sha": "841eb5ea3207fb66438e79be496b8a38ef98783f",
    "sha256": "c2b206c2500c701d46eb4ea3356fc1b47415397479faca6b7315dbdfdcf4fce3",
    "byte_length": 191588,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated-effect/client.ts"
  },
  "byte_start": 62649,
  "byte_end_exclusive": 62985,
  "byte_length": 336,
  "sha256": "0bdaa63a2213403272bbc5c7055748baaf1e001adf8caa1669bb063f5713b616",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3868"
}

````
const Endpoint19_0 = (raw: RawClient["server.event"]) => () =>
  Stream.unwrap(
    raw["event.subscribe"]({}).pipe(
      Effect.mapError(mapClientError),
      Effect.map((stream) => stream.pipe(Stream.mapError(mapClientError))),
    ),
  )

const adaptGroup19 = (raw: RawClient["server.event"]) => ({ subscribe: Endpoint19_0(raw) })
````

## REUSE-119-E119-052

{
  "id": "REUSE-119-E119-052",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated-effect/client-error.ts",
    "git_blob_sha": "b8731eec8a26bd7bb8a76d16c67666e6db5af3d1",
    "sha256": "0c1c3247f7e0661251a5b2ea1bbf3492cf78fa4a0728b486eba2781e6ce85969",
    "byte_length": 453,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated-effect/client-error.ts"
  },
  "byte_start": 0,
  "byte_end_exclusive": 256,
  "byte_length": 256,
  "sha256": "e4de39bf354af007ecd504af05a620a2991a0c24b92d96821787eecf6084c0a2",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3884"
}

````
import { Schema } from "effect"
import { Sse } from "effect/unstable/encoding"
import { HttpClientError } from "effect/unstable/http"

export class ClientError extends Schema.TaggedErrorClass<ClientError>()("ClientError", {
  cause: Schema.Defect(),
}) {}
````

## REUSE-119-E119-053

{
  "id": "REUSE-119-E119-053",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/revisions/b-l1-v3/review-domain-disposition.md",
    "git_blob_sha": "b25b8d836a3ccc00e7a2f0dbbc8067395fdf7753",
    "sha256": "95b17106dc5c26bb6d39c8d2d80b48fca8f75d35fe4f5f8ec3f232c7d71411c3",
    "byte_length": 65726,
    "local_source_path": "_inputs/review121-history/review-domain-disposition.md"
  },
  "byte_start": 0,
  "byte_end_exclusive": 1355,
  "byte_length": 1355,
  "sha256": "77bf60e3eccbe77b20a020e6b4d6bdf82b62d90b203ee6693e59b10078ee0693",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3902"
}

````
# B-v3 — domain need disposition for review

Source pin `1cde2ff7a71bcf7aecb5d030917b577165135d38`; protocol pin `ee2521a5b966bd505cc95bd1c733e09e12f33531`; scope `orchestra.s1`; L1 only.

This is the B3 review projection over the exact 190 historical G30/G39/G52/G57 members: 94 Schema, 44 Protocol, 51 Server and SDK tool.ts. The four historical groups and every member record remain verbatim in semantic-disposition.json; new read state is appended separately. Twenty-four domains connect the relevant layers. All 190 captured modules were read in full. This is source evidence awaiting judgment, not a semantic PASS.

The present mandatory need is purpose, observable contract and local ownership/delegation. The named conditional gaps block broader claims only; they are not a postponed current L1 reading. F02–F08 remain preserved in conditional-needs.json. The other 282 assigned entries retain their historical fixture/generated/test/documentation/support disposition.

Protocol was read by `/root/producer_b/protocol_triage`, Server by `/root/producer_c`, and Schema/SDK by `/root/producer_b`. The original native requests/responses, literal-read receipts and extensive observations remain in delegates/ and support/. Those additional notes are not all promoted to claims in this packet.

| Domain | Members | Current L1 source disposition |
````

## REUSE-119-E119-054

{
  "id": "REUSE-119-E119-054",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/coverage.json",
    "git_blob_sha": "0d0b5ee24aa23ff8c509ebcfb8ec90837ce3b9f3",
    "sha256": "1bc6b1d714b3dadf7cff70325b6c5bc5705cc9edec58a5242b00af78007e50c3",
    "byte_length": 454738,
    "local_source_path": "_work/review120-capture/hist-coverage.source"
  },
  "byte_start": 290629,
  "byte_end_exclusive": 291333,
  "byte_length": 704,
  "sha256": "a3c5bbb99314c9cc8c51b5600c2b60ecfd6e6bd9b83db9b15b745ba54f478ffe",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3969"
}

````
    {
      "path": "packages/sdk-next/test/operator-transport.test.ts",
      "git_blob_sha": "415c5665517b7994b2adc47be2a3b8c1386f6161",
      "inventory_byte_length": 2415,
      "family": "sdk-next.verification",
      "kind": "test",
      "depth": "inventory_only",
      "target_layer": 1,
      "justification": "Pinned verification/fixture membership recorded; no assertion or fixture behavior inferred from an unread file and no test executed.",
      "source_read_status": "inventory_only_not_read",
      "need": "entry",
      "artifact_key": "s1.api.surface-disposition",
      "related_artifact_keys": [],
      "semantic_acceptance": "unjudged",
      "execution_evidence": "none"
    },
````

## REUSE-119-E119-055

{
  "id": "REUSE-119-E119-055",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/coverage.json",
    "git_blob_sha": "0d0b5ee24aa23ff8c509ebcfb8ec90837ce3b9f3",
    "sha256": "1bc6b1d714b3dadf7cff70325b6c5bc5705cc9edec58a5242b00af78007e50c3",
    "byte_length": 454738,
    "local_source_path": "_work/review120-capture/hist-coverage.source"
  },
  "byte_start": 312041,
  "byte_end_exclusive": 312770,
  "byte_length": 729,
  "sha256": "56de28f3713df933194170e4b1e92b636d6314e28627136f54489f2fe3b7e0d7",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3992"
}

````
      "path": "packages/server/src/handlers/agent.ts",
      "git_blob_sha": "640c9a2368bbe9d60c5921545fc52e9a9c649ed9",
      "inventory_byte_length": 5780,
      "family": "server.domain-surfaces",
      "kind": "production",
      "depth": "L1_literal_surface",
      "target_layer": 1,
      "justification": "Handwritten production source captured; literal imports/exports/route or handler declarations indexed. Domain implementation internals not semantically reviewed.",
      "source_read_status": "captured_literal_surface_indexed",
      "need": "entry",
      "artifact_key": "s1.api.surface-disposition",
      "related_artifact_keys": [],
      "semantic_acceptance": "unjudged",
      "execution_evidence": "none",
````

## REUSE-119-E119-056

{
  "id": "REUSE-119-E119-056",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/coverage.json",
    "git_blob_sha": "0d0b5ee24aa23ff8c509ebcfb8ec90837ce3b9f3",
    "sha256": "1bc6b1d714b3dadf7cff70325b6c5bc5705cc9edec58a5242b00af78007e50c3",
    "byte_length": 454738,
    "local_source_path": "_work/review120-capture/hist-coverage.source"
  },
  "byte_start": 334032,
  "byte_end_exclusive": 334759,
  "byte_length": 727,
  "sha256": "9f54c9f98f4679f1cc90102c8314fded90fd04b825ff39d5f0a7e523deca6a0d",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:4013"
}

````
      "path": "packages/server/src/handlers/mcp.ts",
      "git_blob_sha": "70a6b0ba7d3b8a8ee71fb9ba42b55710d1b43a18",
      "inventory_byte_length": 3425,
      "family": "server.domain-surfaces",
      "kind": "production",
      "depth": "L1_literal_surface",
      "target_layer": 1,
      "justification": "Handwritten production source captured; literal imports/exports/route or handler declarations indexed. Domain implementation internals not semantically reviewed.",
      "source_read_status": "captured_literal_surface_indexed",
      "need": "entry",
      "artifact_key": "s1.api.surface-disposition",
      "related_artifact_keys": [],
      "semantic_acceptance": "unjudged",
      "execution_evidence": "none",
````

## REUSE-119-D119-01

{
  "id": "REUSE-119-D119-01",
  "kind": "PREVIOUSLY_DELIVERED_COMPLETE_FILE_DERIVED_DIFF",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/protocol/src/api.ts",
    "git_blob_sha": "40b5b5bd266b8a9bd3893f74d5429bf535dc01d7",
    "sha256": "9c15c2fa2c9fed1a636eca8f1a23ed00330a409b80514f548bef742fb38aa752",
    "byte_length": 7889,
    "local_source_path": "_inputs/review121-historical/packages/protocol/src/api.ts"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/api.ts",
    "git_blob_sha": "6cc658a87209de58667cd4ddf897134305646751",
    "sha256": "707ce39fb210ff5f9a9bfae826685a82cbe0412c2d22e1ef4859a691ca80fe02",
    "byte_length": 8652,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/api.ts"
  },
  "byte_length": 3444,
  "sha256": "0539fdd55374dafb5f62dcd67a7ee20cc6d3a8e504bfc8fe67b3766efd5739b3",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1755"
}

````
--- H119-01:packages/protocol/src/api.ts
+++ S119-01:packages/protocol/src/api.ts
@@ -18,6 +18,7 @@
 import type { Definition } from "@orchestra/schema/event"
 import { AgentGroup } from "./groups/agent"
 import { HealthGroup } from "./groups/health"
+import { ActivityGroup } from "./groups/activity"
 import { InstallationGroup } from "./groups/installation"
 import { PtyGroup } from "./groups/pty"
 import { makeQuestionGroup } from "./groups/question"
@@ -38,6 +39,7 @@
 import { RelayHookGroup } from "./groups/relay-hook"
 import { RelayRunGroup } from "./groups/relay-run"
 import { GuardrailGroup } from "./groups/guardrail"
+import { InboxGroup } from "./groups/inbox"
 import { MeetingGroup } from "./groups/meeting"
 import { PullRequestGroup } from "./groups/pull-request"
 import { ScheduleGroup } from "./groups/schedule"
@@ -61,11 +63,14 @@
   const Group extends HttpApiGroup.Any,
   LocationId extends HttpApiMiddleware.AnyId,
   LocationService,
+  InboxLocationId extends HttpApiMiddleware.AnyId,
+  InboxLocationService,
   SessionLocationId extends HttpApiMiddleware.AnyId,
   SessionLocationService,
 >(
   eventGroup: Group,
   locationMiddleware: Context.Key<LocationId, LocationService>,
+  inboxLocationMiddleware: Context.Key<InboxLocationId, InboxLocationService>,
   sessionLocationMiddleware: Context.Key<SessionLocationId, SessionLocationService>,
 ) =>
   HttpApi.make("server")
@@ -124,6 +129,8 @@
     .add(makeCapabilityArtifactsGroup(locationMiddleware))
     .add(makeCapabilitySchedulesGroup(locationMiddleware))
     .add(CapabilityContentGroup)
+    .add(InboxGroup.middleware(inboxLocationMiddleware))
+    .add(ActivityGroup)
     .annotateMerge(
       OpenApi.annotations({
         title: "orchestra HttpApi",
@@ -137,21 +144,38 @@
 export const makeApi = <
   LocationId extends HttpApiMiddleware.AnyId,
   LocationService,
+  InboxLocationId extends HttpApiMiddleware.AnyId,
+  InboxLocationService,
   SessionLocationId extends HttpApiMiddleware.AnyId,
   SessionLocationService,
 >(options: {
   readonly definitions: ReadonlyArray<Definition>
   readonly locationMiddleware: Context.Key<LocationId, LocationService>
+  readonly inboxLocationMiddleware: Context.Key<InboxLocationId, InboxLocationService>
   readonly sessionLocationMiddleware: Context.Key<SessionLocationId, SessionLocationService>
 }) =>
-  makeApiFromGroup(makeEventGroup(options.definitions), options.locationMiddleware, options.sessionLocationMiddleware)
+  makeApiFromGroup(
+    makeEventGroup(options.definitions),
+    options.locationMiddleware,
+    options.inboxLocationMiddleware,
+    options.sessionLocationMiddleware,
+  )
 
 export const makeDefaultApi = <
   LocationId extends HttpApiMiddleware.AnyId,
   LocationService,
+  InboxLocationId extends HttpApiMiddleware.AnyId,
+  InboxLocationService,
   SessionLocationId extends HttpApiMiddleware.AnyId,
   SessionLocationService,
 >(options: {
   readonly locationMiddleware: Context.Key<LocationId, LocationService>
+  readonly inboxLocationMiddleware: Context.Key<InboxLocationId, InboxLocationService>
   readonly sessionLocationMiddleware: Context.Key<SessionLocationId, SessionLocationService>
-}) => makeApiFromGroup(EventGroup, options.locationMiddleware, options.sessionLocationMiddleware)
+}) =>
+  makeApiFromGroup(
+    EventGroup,
+    options.locationMiddleware,
+    options.inboxLocationMiddleware,
+    options.sessionLocationMiddleware,
+  )
````

## REUSE-119-D119-02

{
  "id": "REUSE-119-D119-02",
  "kind": "PREVIOUSLY_DELIVERED_COMPLETE_FILE_DERIVED_DIFF",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/protocol/src/errors.ts",
    "git_blob_sha": "040460309fbd868f937b7511ddd378942c0c2ac9",
    "sha256": "a720613efbc90a62f91101e65199fab2570686ee5711cec235ec4fec2b1879d3",
    "byte_length": 3003,
    "local_source_path": "_inputs/review121-historical/packages/protocol/src/errors.ts"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/errors.ts",
    "git_blob_sha": "8598ac751b61ef957dbd34b00204a9b080a68c46",
    "sha256": "5f5fb43827eaaec694ee710051ea23db70e4014d81be340a966534f3565760f4",
    "byte_length": 3337,
    "local_source_path": "_inputs/review119-current/packages/protocol/src/errors.ts"
  },
  "byte_length": 577,
  "sha256": "5a205e196e7bd2692471c145667f0a12516e864c67f1c1625565b0123a56b7e9",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1845"
}

````
--- H119-02:packages/protocol/src/errors.ts
+++ S119-02:packages/protocol/src/errors.ts
@@ -47,6 +47,15 @@
   "ProviderNotFoundError",
   {
     providerID: Schema.String,
+    message: Schema.String,
+  },
+  { httpApiStatus: 404 },
+) {}
+
+export class ModelExecutionContextNotFoundError extends Schema.TaggedErrorClass<ModelExecutionContextNotFoundError>()(
+  "ModelExecutionContextNotFoundError",
+  {
+    reason: Schema.Literals(["session-missing", "parent-missing", "location-mismatch", "agent-missing"]),
     message: Schema.String,
   },
   { httpApiStatus: 404 },
````

## REUSE-119-D119-03

{
  "id": "REUSE-119-D119-03",
  "kind": "PREVIOUSLY_DELIVERED_COMPLETE_FILE_DERIVED_DIFF",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/protocol/src/groups/fs.ts",
    "git_blob_sha": "5702e0dc78bba10bedd25bb171cbf3edec70928a",
    "sha256": "bc14f8a8815ed668842142cca2424bce72f4e7774352eb20ba4b7427e605ddba",
    "byte_length": 2769,
    "local_source_path": "_inputs/review121-historical/packages/protocol/src/groups/fs.ts"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/protocol/src/groups/fs.ts",
    "git_blob_sha": "eccec0c8ed488b71958a7e93f9ab13450c1cfacd",
    "sha256": "ed0e8f1055b56d07e227c6218b6a46a9c5cbe559ea12f11b2229e0d78f558dbd",
    "byte_length": 2803,
    "local_source_path": "_inputs/review118-current/packages/protocol/src/groups/fs.ts"
  },
  "byte_length": 368,
  "sha256": "a83a5c553ac5ecf42e1f730eed60d2b2943abe652c5ffd8140b34b7de927bbe0",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1870"
}

````
--- H119-03:packages/protocol/src/groups/fs.ts
+++ S119-04:packages/protocol/src/groups/fs.ts
@@ -45,6 +45,7 @@
     HttpApiEndpoint.get("fs.list", "/api/fs/list", {
       query: ListQuery,
       success: Location.response(Schema.Array(FileSystem.Entry)),
+      error: InvalidRequestError,
     })
       .annotateMerge(locationQueryOpenApi)
       .annotateMerge(
````

## REUSE-119-D119-04

{
  "id": "REUSE-119-D119-04",
  "kind": "PREVIOUSLY_DELIVERED_COMPLETE_FILE_DERIVED_DIFF",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/server/src/location.ts",
    "git_blob_sha": "1881a570a893ec8c55aa436598db44ad19edde04",
    "sha256": "57032232ea6a37a046399f147479eef2ccdd21376a59c62de3fcfbfaae78953e",
    "byte_length": 3966,
    "local_source_path": "_inputs/review121-historical/packages/server/src/location.ts"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/location.ts",
    "git_blob_sha": "7803000eaf97ee24252755dae0eef91e9101fec5",
    "sha256": "e8132467eb9291380f2c10064e89305d2451563fe3a0e2cb50d2099cb3f33a0f",
    "byte_length": 4523,
    "local_source_path": "_inputs/review119-current/packages/server/src/location.ts"
  },
  "byte_length": 2188,
  "sha256": "5abe4c267f103c2a49d2b068335098d9646ab0d0730cebe3c88b0d3a44a9e309",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1887"
}

````
--- H119-04:packages/server/src/location.ts
+++ S119-19:packages/server/src/location.ts
@@ -4,7 +4,7 @@
 import { AbsolutePath } from "@orchestra/core/schema"
 import { WorkspaceV2 } from "@orchestra/core/workspace"
 import { InvalidRequestError } from "@orchestra/protocol/errors"
-import { Cause, Context, Effect, Layer } from "effect"
+import { Cause, Context, Effect, Layer, RcMap } from "effect"
 import { HttpServerRequest } from "effect/unstable/http"
 import { HttpApiMiddleware } from "effect/unstable/httpapi"
 
@@ -59,12 +59,7 @@
       directory: location.directory,
       cause: Cause.pretty(cause),
     })
-    const missing = yield* Effect.promise(() =>
-      stat(location.directory).then(
-        (info) => !info.isDirectory(),
-        (error: NodeJS.ErrnoException) => error.code === "ENOENT" || error.code === "ENOTDIR",
-      ),
-    )
+    const missing = yield* missingDirectory(location.directory)
     if (missing)
       return yield* new InvalidRequestError({
         message: `Directory not found: ${location.directory}`,
@@ -81,6 +76,15 @@
   })
 }
 
+function missingDirectory(directory: string) {
+  return Effect.promise(() =>
+    stat(directory).then(
+      (info) => !info.isDirectory(),
+      (error: NodeJS.ErrnoException) => error.code === "ENOENT" || error.code === "ENOTDIR",
+    ),
+  )
+}
+
 export const layer = Layer.effect(
   LocationMiddleware,
   Effect.gen(function* () {
@@ -89,6 +93,14 @@
       Effect.gen(function* () {
         const request = yield* HttpServerRequest.HttpServerRequest
         const location = ref(request)
+        // Preserve cached removals. This observation is not an atomic lease: entries may expire or paths change before get.
+        const cached = yield* RcMap.has(locations.rcMap, location)
+        if (!cached && (yield* missingDirectory(location.directory)))
+          return yield* new InvalidRequestError({
+            message: `Directory not found: ${location.directory}`,
+            kind: "location_not_found",
+            field: "location.directory",
+          })
         return yield* effect.pipe(Effect.provide(bootLocation(locations.get(location), location)))
       }),
     )
````

## REUSE-119-D119-05

{
  "id": "REUSE-119-D119-05",
  "kind": "PREVIOUSLY_DELIVERED_COMPLETE_FILE_DERIVED_DIFF",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/server/src/routes.ts",
    "git_blob_sha": "75b0f9753e4c879767ef186f5003519e2b681025",
    "sha256": "60dee30b7277f501a2713f223db365e290119dcfd03b9d0ec634c9c599686155",
    "byte_length": 6568,
    "local_source_path": "_inputs/review121-historical/packages/server/src/routes.ts"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/src/routes.ts",
    "git_blob_sha": "70ad073d310d48ddf01435807714645bf1650cf5",
    "sha256": "55a27e6fa89fa6972d9aac5d2b0eb9861c657968f53720e4499d8f3173a33ee3",
    "byte_length": 8332,
    "local_source_path": "_inputs/review119-current/packages/server/src/routes.ts"
  },
  "byte_length": 7395,
  "sha256": "063456aed6298109b8e44544eb1d6a31fa06c3e5f6e392b5c7827aa5f12a2e55",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:1950"
}

````
--- H119-05:packages/server/src/routes.ts
+++ S119-25:packages/server/src/routes.ts
@@ -1,4 +1,9 @@
+export type { HttpExtension } from "./http-extensions"
+export { isHttpExtensionMount } from "./http-extensions"
+import type { HttpExtension } from "./http-extensions"
+import { httpExtensionsLayer } from "./http-extensions"
 import { Database } from "@orchestra/core/database/database"
+import { ActivityWorktreeRegistry } from "./activity-worktree"
 import { LayerNode } from "@orchestra/core/effect/layer-node"
 import { httpClient, llmClient } from "@orchestra/core/effect/app-node-platform"
 import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
@@ -9,34 +14,40 @@
 import { FSUtil } from "@orchestra/core/fs-util"
 import { AppProcess } from "@orchestra/core/process"
 import { Npm } from "@orchestra/core/npm"
+import { Observability } from "@orchestra/core/observability"
 import { GitCli } from "@orchestra/core/git-cli"
 import { Global } from "@orchestra/core/global"
 import { Installation } from "@orchestra/core/installation/service"
 import { ProjectV2 } from "@orchestra/core/project"
 import { Host } from "@orchestra/core/host"
-import { PermissionSaved } from "@orchestra/core/permission/saved"
-import { PtyTicket } from "@orchestra/core/pty/ticket"
+import { PermissionSaved } from "@orchestra/core/permission"
+import { PtyTicket } from "@orchestra/core/pty"
 import { ScheduledTask } from "@orchestra/core/scheduled-task"
-import { SessionV2 } from "@orchestra/core/session"
+import { SessionRecoveryControl, SessionSubagentModels, SessionV2 } from "@orchestra/core/session"
 import { SessionProcess } from "@orchestra/core/session-process"
 import { MoveSession } from "@orchestra/core/control-plane/move-session"
 import { TaskBackground } from "@orchestra/core/tool/task-background"
-import { SessionSubagentModels } from "@orchestra/core/session/subagent-models"
 import { SessionExecution } from "@orchestra/core/session/execution"
 import { LocationServiceMap } from "@orchestra/core/location-service-map"
-import { SessionExecutionLocal } from "@orchestra/core/session/execution/local"
+import { SessionExecutionLocal } from "@orchestra/core/host/session-execution"
 import { ToolOutputStore } from "@orchestra/core/tool-output-store"
 import { ResearchArtifacts } from "@orchestra/core/research/artifacts"
-import { HttpRouter, HttpServer } from "effect/unstable/http"
-import { HttpApiBuilder } from "effect/unstable/httpapi"
-import { Layer, Option } from "effect"
+import { HttpRouter, HttpServer, HttpServerResponse } from "effect/unstable/http"
+import { HttpApiBuilder, OpenApi } from "effect/unstable/httpapi"
+import { Effect, Layer, Option } from "effect"
 import { Api } from "./api"
 import { ServerAuth } from "./auth"
+import { BodyLimit } from "./body-limit"
 import { corsLayer } from "./cors"
+import { hostPolicyLayer } from "./host-policy"
 import { handlers } from "./handlers"
+import { ArtifactWorktreeProvider } from "./handlers/capability-artifacts"
+import type { CapabilityArtifacts } from "@orchestra/core/capability/artifact/index"
 import { authorizationLayer } from "./middleware/authorization"
 import { schemaErrorLayer } from "./middleware/schema-error"
+import { layer } from "./middleware/node-request-cancellation"
 import { PtyEnvironment } from "@orchestra/core/host/pty-environment"
+import { layer as inboxLocationLayer } from "./inbox-location"
 import { layer as locationLayer } from "./location"
 import { WebUi } from "./web-ui"
 import { sessionLocationLayer } from "./middleware/session-location"
@@ -50,12 +61,14 @@
 const applicationServices = LayerNode.group([
   Database.node,
   EventV2.node,
+  Observability.metricsNode,
   httpClient,
   ToolOutputStore.cleanupNode,
   ResearchArtifacts.node,
   SessionV2.node,
   SessionExecution.node,
   SessionSubagentModels.node,
+  SessionRecoveryControl.node,
   SessionProcess.node,
   MoveSession.node,
   TaskBackground.node,
@@ -79,6 +92,8 @@
 ])
 
 export interface Options {
+  readonly artifact?: CapabilityArtifacts.WorktreeProvider
+  readonly httpExtensions?: readonly HttpExtension[]
   readonly password?: string
   /** Product contributions the application composes (apps/cli `CliHost.contributions`); sdk-next passes none. */
   readonly host?: ReadonlyArray<Host.Contribution>
@@ -86,6 +101,8 @@
   readonly webRoot?: string
   /** Extra origins the server answers cross-origin, besides the local and desktop ones. */
   readonly cors?: ReadonlyArray<string>
+  /** Allowed HTTP hostnames; omitted leaves host admission to the embedding application. */
+  readonly allowedHosts?: ReadonlyArray<string>
   /** Replaces the capability operator; tests and sdk-next embed their own. */
   readonly operator?: CapabilityOperatorContract.Interface
   /** Replaces the capability setup verifier; tests avoid vendor calls with it. */
@@ -101,7 +118,7 @@
   )
 }
 
-export function createEmbeddedRoutes(options: Pick<Options, "host" | "operator" | "verifier"> = {}) {
+export function createEmbeddedRoutes(options: Pick<Options, "host" | "operator" | "verifier" | "allowedHosts" | "httpExtensions"> = {}) {
   return makeRoutes(ServerAuth.Config.configLayer({ username: "orchestra", password: Option.none() }), options)
 }
 
@@ -120,10 +137,12 @@
     merged.locationNodes,
   )
 
-  const api = HttpApiBuilder.layer(Api, { openapiPath: "/openapi.json" }).pipe(
+  const api = HttpApiBuilder.layer(Api).pipe(
     Layer.provide(handlers),
+    Layer.provide(Layer.succeed(ArtifactWorktreeProvider, options.artifact)),
     Layer.provide(merged.references),
     Layer.provide(sessionLocationLayer),
+    Layer.provide(inboxLocationLayer),
     Layer.provide(locationLayer),
     Layer.provide(authorizationLayer),
     Layer.provide(capabilityAuthorizationLayer),
@@ -132,14 +151,25 @@
     Layer.provide(options.operator ? Layer.succeed(ServerOperator.Service, options.operator) : ServerOperator.layer),
     Layer.provide(ServerContentTicket.layer),
     Layer.provide(options.verifier ? Layer.succeed(ServerCapabilityVerification.Service, options.verifier) : ServerCapabilityVerification.layer),
+    Layer.provide(ActivityWorktreeRegistry.layer()),
     Layer.provide(serviceLayer),
     // The desktop renderer (`oc://renderer`) calls a desktop-owned server cross-origin, as the earlier runtime did.
     Layer.provide(corsLayer({ cors: options.cors })),
+    Layer.provide(BodyLimit.layer),
+    Layer.provide(layer),
   )
-  return Layer.merge(api, options.webRoot ? WebUi.layer(options.webRoot) : Layer.empty)
+  // The spec serializes every endpoint. Keep it available without building it before the listener starts.
+  let documentation: HttpServerResponse.HttpServerResponse | undefined
+  const openApi = HttpRouter.add("GET", "/openapi.json", Effect.sync(() =>
+    documentation ??= HttpServerResponse.jsonUnsafe(OpenApi.fromApi(Api)),
+  ))
+  return Layer.mergeAll(api, openApi, options.webRoot ? WebUi.layer(options.webRoot) : Layer.empty).pipe(
+    Layer.provide(httpExtensionsLayer(options.httpExtensions ?? [])),
+    Layer.provide(hostPolicyLayer(options.allowedHosts)),
+  )
 }
 
-export const routes = createRoutes()
+export const routes = Layer.suspend(() => createRoutes())
 
 export const webHandler = () =>
   HttpRouter.toWebHandler(routes.pipe(Layer.provide(HttpServer.layerServices)), { disableLogger: true })
````

## REUSE-119-D119-06

{
  "id": "REUSE-119-D119-06",
  "kind": "PREVIOUSLY_DELIVERED_COMPLETE_FILE_DERIVED_DIFF",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/sdk-next/test/embedded.test.ts",
    "git_blob_sha": "6fe30ce4ee65de629cbb63dbba7de447a0a2464c",
    "sha256": "a32e565a4bdaa2154208128e035c805577684b7d233f9f58b2ffe3c2f93932da",
    "byte_length": 10581,
    "local_source_path": "_inputs/review121-historical/packages/sdk-next/test/embedded.test.ts"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/sdk-next/test/embedded.test.ts",
    "git_blob_sha": "4c0d07f583290610ebabd92ad20989c39a7f52f9",
    "sha256": "000589d2df364e997d8d654b4cac8669aac907f8c569397c18bac29fcf5d2ffa",
    "byte_length": 10624,
    "local_source_path": "_inputs/review119-current/packages/sdk-next/test/embedded.test.ts"
  },
  "byte_length": 3635,
  "sha256": "0a8afae306d97e644fdae356b0610557cb76412049cf99e4d9ec8112236e85d3",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:2673"
}

````
--- H119-08:packages/sdk-next/test/embedded.test.ts
+++ S119-33:packages/sdk-next/test/embedded.test.ts
@@ -1,23 +1,12 @@
-import { afterAll, expect, test } from "bun:test"
+import { expect, test } from "bun:test"
 import { mkdtemp, rm } from "node:fs/promises"
 import { tmpdir } from "node:os"
 import { join } from "node:path"
-import { Flag } from "@orchestra/core/flag/flag"
 import { Capability } from "@orchestra/schema/capability"
 import { ForbiddenError } from "@orchestra/protocol/errors"
 import { Deferred, Effect, Latch, Option, Schema, Stream } from "effect"
 import type { OrchestraEvent } from "../src"
 
-// Core resolves the database path once, when the first test imports ../src, so every host in this file shares one
-// database. A per-test path would be ignored after the first import, and removing it would break the later tests.
-const database = await mkdtemp(join(tmpdir(), "orchestra-embedded-db-"))
-const previousDatabase = Flag.ORCHESTRA_DB
-Flag.ORCHESTRA_DB = join(database, "orchestra.sqlite")
-afterAll(async () => {
-  Flag.ORCHESTRA_DB = previousDatabase
-  await rm(database, { recursive: true, force: true })
-})
-
 // The first host boots the whole Core graph, and the test itself waits up to 10 seconds for the prompted event.
 test("embedded client uses the real router and handlers", async () => {
   const directory = await mkdtemp(join(tmpdir(), "orchestra-embedded-"))
@@ -27,7 +16,8 @@
 
   try {
     const program = Effect.gen(function* () {
-      const orchestra = yield* Orchestra.create()
+      const orchestra = yield* Orchestra.create({ database: join(directory, "orchestra.sqlite") })
+      expect(yield* Effect.promise(() => Bun.file(join(directory, "orchestra.sqlite")).exists())).toBe(true)
       const operator = yield* orchestra.operator.inspect({ location: { directory } })
       const nextOperator = yield* orchestra.operator.inspect({ location: { directory } })
       expect(operator.origin).toBe("sdk")
@@ -134,7 +124,8 @@
 
   try {
     const program = Effect.gen(function* () {
-      const orchestra = yield* Orchestra.create()
+      const orchestra = yield* Orchestra.create({ database: join(directory, "orchestra.sqlite") })
+      expect(yield* Effect.promise(() => Bun.file(join(directory, "orchestra.sqlite")).exists())).toBe(true)
       const connected = yield* Latch.make(false)
       const prompted = yield* Deferred.make<OrchestraEvent>()
       yield* orchestra.events.subscribe().pipe(
@@ -163,15 +154,17 @@
   }
 }, 10_000)
 
-test("independent embedded hosts do not share live notifications", async () => {
+test("independent embedded file stores do not share live notifications", async () => {
   const directory = await mkdtemp(join(tmpdir(), "orchestra-embedded-hosts-"))
   const { AbsolutePath, Agent, Location, Orchestra, Session } = await import("../src")
   const sessionID = Session.ID.make(`ses_embedded_${crypto.randomUUID()}`)
 
   try {
     const program = Effect.gen(function* () {
-      const first = yield* Orchestra.create()
-      const second = yield* Orchestra.create()
+      const first = yield* Orchestra.create({ database: join(directory, "first.sqlite") })
+      const second = yield* Orchestra.create({ database: join(directory, "second.sqlite") })
+      expect(yield* Effect.promise(() => Bun.file(join(directory, "first.sqlite")).exists())).toBe(true)
+      expect(yield* Effect.promise(() => Bun.file(join(directory, "second.sqlite")).exists())).toBe(true)
       const firstReady = yield* Latch.make(false)
       const secondReady = yield* Latch.make(false)
       const firstEvent = yield* Latch.make(false)
````

## REUSE-119-D119-07

{
  "id": "REUSE-119-D119-07",
  "kind": "PREVIOUSLY_DELIVERED_COMPLETE_FILE_DERIVED_DIFF",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/schema/src/session-event.ts",
    "git_blob_sha": "e314b7942bd0d7d56328a27d2cc11a0fa53da481",
    "sha256": "790f1b779fda44be41138208c7b855fcf2e5ab3ff84070307155d7025b6b855d",
    "byte_length": 15257,
    "local_source_path": "_inputs/review121-historical/packages/schema/src/session-event.ts"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/src/session-event.ts",
    "git_blob_sha": "3a4a13afdcadfca857415de1cbaa7efe1e4411e5",
    "sha256": "95e491153b00b10877eae4bbf980ba10a8501c6dccd3c9bb94e538e39240fd3e",
    "byte_length": 15647,
    "local_source_path": "_inputs/review119-current/packages/schema/src/session-event.ts"
  },
  "byte_length": 1210,
  "sha256": "aa1ae02cf6d66bf5256b5efe23e455b16ec8575131e069c1b6879e897a258ef8",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3315"
}

````
--- H119-09:packages/schema/src/session-event.ts
+++ S119-39:packages/schema/src/session-event.ts
@@ -225,6 +225,7 @@
       assistantMessageID: SessionMessage.ID,
       finish: Schema.String,
       cost: Schema.Finite,
+      costSource: SessionMessage.CostSource.pipe(optional),
       /** Absent in historical events: billing availability was not captured. */
       usageKnown: Schema.Boolean.pipe(optional),
       tokens: Schema.Struct({
@@ -492,6 +493,18 @@
     },
   })
   export type Ended = typeof Ended.Type
+
+  export const Failed = Event.define({
+    type: "session.next.compaction.failed",
+    ...options,
+    schema: {
+      ...Base,
+      messageID: SessionMessage.ID,
+      reason: Started.data.fields.reason,
+      error: UnknownError,
+    },
+  })
+  export type Failed = typeof Failed.Type
 }
 
 export namespace RevertEvent {
@@ -540,6 +553,7 @@
   Retried,
   Compaction.Started,
   Compaction.Ended,
+  Compaction.Failed,
   RevertEvent.Staged,
   RevertEvent.Cleared,
   RevertEvent.Committed,
@@ -581,6 +595,7 @@
   Compaction.Started,
   Compaction.Delta,
   Compaction.Ended,
+  Compaction.Failed,
   RevertEvent.Staged,
   RevertEvent.Cleared,
   RevertEvent.Committed,
````

## REUSE-119-D119-08

{
  "id": "REUSE-119-D119-08",
  "kind": "PREVIOUSLY_DELIVERED_COMPLETE_FILE_DERIVED_DIFF",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/schema/src/durable-event-manifest.ts",
    "git_blob_sha": "e9c9f78dd4defc0bf2299ac2f9214d45fd67ead9",
    "sha256": "2a0b5b89a473f63224587645033ec95124e684d31669ffe54d7de719bfa0cf1f",
    "byte_length": 635,
    "local_source_path": "_inputs/review121-historical/packages/schema/src/durable-event-manifest.ts"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/schema/src/durable-event-manifest.ts",
    "git_blob_sha": "5cae2642fa7997a9f845464c4073533bfe79390b",
    "sha256": "2e7387c7039c94f398e504fd2e53449d40e7ef614e73eb2c774b8619848410a6",
    "byte_length": 738,
    "local_source_path": "_inputs/review119-current/packages/schema/src/durable-event-manifest.ts"
  },
  "byte_length": 603,
  "sha256": "8106a1afe0279095b60362032ad9d4463f624021109208bbcf5067babb8e234e",
  "applies_to": [
    "s1.api.surface-disposition",
    "s1.api.schema-contracts"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3367"
}

````
--- H119-10:packages/schema/src/durable-event-manifest.ts
+++ S119-36:packages/schema/src/durable-event-manifest.ts
@@ -5,6 +5,7 @@
 import { RelayHook } from "./relay-hook"
 import { ResearchEvent } from "./research-event"
 import { SessionEvent } from "./session-event"
+import { ReviewPrecisionEvent } from "./review-precision-event"
 
 export const SessionDurable = {
   definitions: Event.durable(SessionEvent.DurableDefinitions),
@@ -17,4 +18,5 @@
   ...MaestroEvent.DurableOnlyDefinitions,
   ...RelayHook.Definitions,
   ...ResearchEvent.Definitions,
+  ...ReviewPrecisionEvent.Definitions,
 ])
````

## REUSE-119-D119-09

{
  "id": "REUSE-119-D119-09",
  "kind": "PREVIOUSLY_DELIVERED_COMPLETE_FILE_DERIVED_DIFF",
  "historical_source": {
    "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
    "path": "packages/server/test/event-stream.test.ts",
    "git_blob_sha": "fbff2eb0f6d4e4affd069c662da7c61c4ead7a2a",
    "sha256": "fb7b290eab795201302829f1e2b78a7a836b0eec42af50a03c96e3dd68681be6",
    "byte_length": 3896,
    "local_source_path": "_inputs/review121-historical/packages/server/test/event-stream.test.ts"
  },
  "current_source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/server/test/event-stream.test.ts",
    "git_blob_sha": "ea60b7b3fac020ce17078dea6b8884fa9b54a63e",
    "sha256": "7e59d84ec4b433a67b55dff46d0c447cd18290a0ddfbacc8c681df85bad66a66",
    "byte_length": 7056,
    "local_source_path": "_inputs/review119-current/packages/server/test/event-stream.test.ts"
  },
  "byte_length": 4165,
  "sha256": "986d79f10f889c352ea41b40482bef0218b1df8ea61d8a09796410d6ce4266e8",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-119/dispatch-packet.md:fence:3591"
}

````
--- H119-11:packages/server/test/event-stream.test.ts
+++ S119-41:packages/server/test/event-stream.test.ts
@@ -1,7 +1,11 @@
 import { describe, expect, test } from "bun:test"
 import { EventV2 } from "@orchestra/core/event"
-import { Effect, Stream } from "effect"
+import { testEffect } from "@orchestra/core/test/lib/effect"
+import { Deferred, Effect, Layer, Queue, Ref, Stream } from "effect"
+import { TestClock } from "effect/testing"
 import { encodeEvent, eventFrames, eventStream } from "../src/handlers/event"
+
+const it = testEffect(Layer.empty)
 
 type Subscriber = Parameters<EventV2.Interface["listen"]>[0]
 
@@ -31,10 +35,35 @@
     const event = { id, type: "server.connected", data: {} } as never
     return Effect.forEach(listeners, (listener) => listener(event), { discard: true })
   }
-  return { service, publish, broadcast }
+  const publishUnknown = () => {
+    const event = { id: EventV2.ID.create(), type: "research.record.committed", data: { sessionID: "ses_x" } } as never
+    return Effect.forEach(listeners, (listener) => listener(event), { discard: true })
+  }
+  return { service, publish, broadcast, publishUnknown }
 }
 
 describe("event stream", () => {
+  test("skips an event the public schema cannot name and keeps the subscription", () =>
+    Effect.runPromise(
+      Effect.scoped(
+        Effect.gen(function* () {
+          const events = bus()
+          const pull = yield* Stream.toPull(eventStream(events.service))
+          const decoder = new TextDecoder()
+          const text = (chunk: ReadonlyArray<Uint8Array>) => chunk.map((bytes) => decoder.decode(bytes)).join("")
+          // The first pull installs the subscriber and delivers the connected event.
+          expect(text(yield* pull)).toContain("server.connected")
+          yield* events.publishUnknown()
+          const id = EventV2.ID.create()
+          yield* events.broadcast(id)
+          let received = ""
+          while (!received.includes(id)) received += text(yield* pull)
+          expect(received).toContain(id)
+          expect(received).not.toContain("research.record.committed")
+        }),
+      ),
+    ))
+
   test("keeps a reader that falls behind by a burst of events", () =>
     Effect.runPromise(
       Effect.scoped(
@@ -93,4 +122,49 @@
         }),
       ),
     ))
+
+  it.effect("emits default heartbeat comments at the production 15-second cadence", () =>
+    Effect.gen(function* () {
+      const events = bus()
+      const decoder = new TextDecoder()
+      const connected = yield* Deferred.make<string>()
+      const heartbeats = yield* Queue.unbounded<void>()
+      const heartbeatCount = yield* Ref.make(0)
+      let buffer = ""
+
+      yield* Effect.forkScoped(
+        Stream.runForEach(eventStream(events.service), (bytes) =>
+          Effect.gen(function* () {
+            buffer += decoder.decode(bytes, { stream: true })
+            const frames = buffer.split("\n\n")
+            buffer = frames.pop()!
+            yield* Effect.forEach(frames, (frame) => {
+              if (frame.includes("server.connected")) return Deferred.succeed(connected, frame)
+              if (frame !== ": heartbeat") return Effect.void
+              return Ref.update(heartbeatCount, (count) => count + 1).pipe(
+                Effect.andThen(Queue.offer(heartbeats, undefined)),
+              )
+            }, { discard: true })
+          }),
+        ),
+      )
+
+      expect(yield* Deferred.await(connected)).toContain("server.connected")
+      yield* TestClock.adjust(0)
+      const baseline = yield* Ref.get(heartbeatCount)
+      expect(baseline === 0 || baseline === 1).toBe(true)
+
+      yield* TestClock.adjust(14_999)
+      expect(yield* Ref.get(heartbeatCount)).toBe(baseline)
+      yield* TestClock.adjust(1)
+      yield* Queue.take(heartbeats)
+      expect(yield* Ref.get(heartbeatCount)).toBe(baseline + 1)
+
+      yield* TestClock.adjust(14_999)
+      expect(yield* Ref.get(heartbeatCount)).toBe(baseline + 1)
+      yield* TestClock.adjust(1)
+      yield* Queue.take(heartbeats)
+      expect(yield* Ref.get(heartbeatCount)).toBe(baseline + 2)
+    }),
+  )
 })
````

## REUSE-120-HREADS-01

{
  "id": "REUSE-120-HREADS-01",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 336,
  "byte_end_exclusive": 426,
  "byte_length": 90,
  "sha256": "c4b0bd64679de90b88b3e37c28f69a4586bd7c2c184880a53488f1f74e436359",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X115:subrange"
}

````
"docs/architecture/phase-plans/70-90-briefs/EXP-PROTOCOL.md": "captured_full_source_read",
````

## REUSE-120-HREADS-02

{
  "id": "REUSE-120-HREADS-02",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 431,
  "byte_end_exclusive": 519,
  "byte_length": 88,
  "sha256": "c052252515499e4bacf3c7f39303860dd4404c8d741f1dab07ce018fd42ae5ed",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X116:subrange"
}

````
"docs/architecture/phase-plans/70-90-briefs/EXP-SCHEMA.md": "captured_full_source_read",
````

## REUSE-120-HREADS-03

{
  "id": "REUSE-120-HREADS-03",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 524,
  "byte_end_exclusive": 612,
  "byte_length": 88,
  "sha256": "65f3019741940882095bae76cf9a2d40f2d442c6916afcfe9d982b5fb5162fc2",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X117:subrange"
}

````
"docs/architecture/phase-plans/70-90-briefs/EXP-SERVER.md": "captured_full_source_read",
````

## REUSE-120-HREADS-04

{
  "id": "REUSE-120-HREADS-04",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 617,
  "byte_end_exclusive": 701,
  "byte_length": 84,
  "sha256": "a427a42ff3c60fe13900c38001aa892f9e5db4d14273a4075e7f0a9b543ecc80",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X118:subrange"
}

````
"docs/architecture/phase-plans/70-90-briefs/RN-SDK.md": "captured_full_source_read",
````

## REUSE-120-HREADS-05

{
  "id": "REUSE-120-HREADS-05",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 768,
  "byte_end_exclusive": 828,
  "byte_length": 60,
  "sha256": "93b09608152d04ce0f15efa6b542b55c99a45f5bf0e0efcba19c900538148c41",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X119:subrange"
}

````
"packages/client/package.json": "captured_full_source_read",
````

## REUSE-120-HREADS-06

{
  "id": "REUSE-120-HREADS-06",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 833,
  "byte_end_exclusive": 896,
  "byte_length": 63,
  "sha256": "29054c19ffda2446b69dbffabf21479dfa2d6b8ef4521acda24c9de91e51edae",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X120:subrange"
}

````
"packages/client/script/build.ts": "captured_full_source_read",
````

## REUSE-120-HREADS-07

{
  "id": "REUSE-120-HREADS-07",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 983,
  "byte_end_exclusive": 1054,
  "byte_length": 71,
  "sha256": "383a2a84485ae422ecb8ac11b65adfe7d540fb26a2575e243c6934236244b08d",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X121:subrange"
}

````
"packages/client/src/actions-transfer.ts": "captured_full_source_read",
````

## REUSE-120-HREADS-08

{
  "id": "REUSE-120-HREADS-08",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 1059,
  "byte_end_exclusive": 1122,
  "byte_length": 63,
  "sha256": "49469e856bd294a1de46bc565c76becac64c8a82ff0f19ba1b03bb10a3e994f8",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X122:subrange"
}

````
"packages/client/src/contract.ts": "captured_full_source_read",
````

## REUSE-120-HREADS-09

{
  "id": "REUSE-120-HREADS-09",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 1193,
  "byte_end_exclusive": 1283,
  "byte_length": 90,
  "sha256": "0a84498bcad6d9d487824deeb12798046a34f59e8b36642d9ebfbc6f3341ba89",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X123:subrange"
}

````
"packages/client/src/generated-effect/.httpapi-codegen.json": "captured_full_source_read",
````

## REUSE-120-HREADS-10

{
  "id": "REUSE-120-HREADS-10",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 1288,
  "byte_end_exclusive": 1372,
  "byte_length": 84,
  "sha256": "82bb4879fb37bd17c9b78a5fd2c6431ecea31d761c1af25b076b11404063489d",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X124:subrange"
}

````
"packages/client/src/generated-effect/client-error.ts": "captured_full_source_read",
````

## REUSE-120-HREADS-11

{
  "id": "REUSE-120-HREADS-11",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 1377,
  "byte_end_exclusive": 1467,
  "byte_length": 90,
  "sha256": "47ffd764713fec148f0b5a766ae80dfe7f9a42ab8bb09500995418c3b1890edf",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X125:subrange"
}

````
"packages/client/src/generated-effect/client.ts": "captured_representative_sections_read",
````

## REUSE-120-HREADS-12

{
  "id": "REUSE-120-HREADS-12",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 1472,
  "byte_end_exclusive": 1555,
  "byte_length": 83,
  "sha256": "bb7fdffe9d558f76045b869294be24e25cf518c09888ea39b058ee3307ef4e4a",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X126:subrange"
}

````
"packages/client/src/generated/.httpapi-codegen.json": "captured_full_source_read",
````

## REUSE-120-HREADS-13

{
  "id": "REUSE-120-HREADS-13",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 1560,
  "byte_end_exclusive": 1637,
  "byte_length": 77,
  "sha256": "0373910c9e0cd2331cba81174a6220bd5b95570760861b1f5f426630312d26dd",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X127:subrange"
}

````
"packages/client/src/generated/client-error.ts": "captured_full_source_read",
````

## REUSE-120-HREADS-14

{
  "id": "REUSE-120-HREADS-14",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 1642,
  "byte_end_exclusive": 1725,
  "byte_length": 83,
  "sha256": "3ded1bbfbf0ffb81d5891a93324ffcd4f1e02908c294ccfee037f4d4fd1fdc4b",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X128:subrange"
}

````
"packages/client/src/generated/client.ts": "captured_representative_sections_read",
````

## REUSE-120-HREADS-15

{
  "id": "REUSE-120-HREADS-15",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 1730,
  "byte_end_exclusive": 1806,
  "byte_length": 76,
  "sha256": "52495b0379d20449a9a65166ef1bb24116f1bd0990a22ccdc5043b1af4a0a7ea",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X129:subrange"
}

````
"packages/client/src/generated/errors.ts": "captured_not_semantically_read",
````

## REUSE-120-HREADS-16

{
  "id": "REUSE-120-HREADS-16",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 1811,
  "byte_end_exclusive": 1883,
  "byte_length": 72,
  "sha256": "9c3eb2e4078023857f83cc0f35de0f86b3fda82a6e82ec0c618852527d1d3126",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X130:subrange"
}

````
"packages/client/src/generated/request.ts": "captured_full_source_read",
````

## REUSE-120-HREADS-17

{
  "id": "REUSE-120-HREADS-17",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 1888,
  "byte_end_exclusive": 1963,
  "byte_length": 75,
  "sha256": "1ffec1dc3cbd993770a7be4819bec8df8f813561a751af9f44d250986f1f4394",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X131:subrange"
}

````
"packages/client/src/generated/types.ts": "captured_not_semantically_read",
````

## REUSE-120-HREADS-18

{
  "id": "REUSE-120-HREADS-18",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 2517,
  "byte_end_exclusive": 2577,
  "byte_length": 60,
  "sha256": "f81638210a5961b8157b6ce68a8ffeee7c37dc140a31098e09cac4b167fd02fb",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X132:subrange"
}

````
"packages/protocol/src/api.ts": "captured_full_source_read",
````

## REUSE-120-HREADS-19

{
  "id": "REUSE-120-HREADS-19",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 22970,
  "byte_end_exclusive": 23035,
  "byte_length": 65,
  "sha256": "dc38a06aed724a454ba96822f15d375d68ffc3ae54ca9e01d4cfd4363c7c52f6",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X133:subrange"
}

````
"tooling/httpapi-codegen/README.md": "captured_full_source_read",
````

## REUSE-120-HREADS-20

{
  "id": "REUSE-120-HREADS-20",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 23040,
  "byte_end_exclusive": 23108,
  "byte_length": 68,
  "sha256": "f8bdf26990558718618017f3c546f713f174a6c538cae3f4ff7223107fc4a4f4",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X134:subrange"
}

````
"tooling/httpapi-codegen/package.json": "captured_full_source_read",
````

## REUSE-120-HREADS-21

{
  "id": "REUSE-120-HREADS-21",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 23113,
  "byte_end_exclusive": 23190,
  "byte_length": 77,
  "sha256": "34af2f182e7a1f3406ad649814a0f65648b729711301f8357caa6d540361026a",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X135:subrange"
}

````
"tooling/httpapi-codegen/src/effect-headers.ts": "captured_full_source_read",
````

## REUSE-120-HREADS-22

{
  "id": "REUSE-120-HREADS-22",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 23195,
  "byte_end_exclusive": 23270,
  "byte_length": 75,
  "sha256": "596d08b3337614e97c3c4500143cccbc876fdce7cb4894f0b37c1c9ce7fe797a",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X136:subrange"
}

````
"tooling/httpapi-codegen/src/error-symbol.ts": "captured_full_source_read",
````

## REUSE-120-HREADS-23

{
  "id": "REUSE-120-HREADS-23",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 23275,
  "byte_end_exclusive": 23353,
  "byte_length": 78,
  "sha256": "87710366bc1358c7cd547a365d7fea50c68ff0fae2fd1a169cb477c37b15a92e",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X137:subrange"
}

````
"tooling/httpapi-codegen/src/imported-effect.ts": "captured_full_source_read",
````

## REUSE-120-HREADS-24

{
  "id": "REUSE-120-HREADS-24",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 23358,
  "byte_end_exclusive": 23426,
  "byte_length": 68,
  "sha256": "70531efb5e1731521292938afecbba02cd65bb8da23991ce0e7a4b7828dd7836",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X138:subrange"
}

````
"tooling/httpapi-codegen/src/index.ts": "captured_full_source_read",
````

## REUSE-120-HREADS-25

{
  "id": "REUSE-120-HREADS-25",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "d81a973d98ebe9b1f6db779bfc78af5152f14041",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json",
    "git_blob_sha": "4d8825b9905a31e42ea6eeca82c40955350ab883",
    "sha256": "b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032",
    "byte_length": 23506,
    "local_source_path": "_work/review120-capture/hist-reading-classification.source"
  },
  "byte_start": 23431,
  "byte_end_exclusive": 23499,
  "byte_length": 68,
  "sha256": "c227742b0c216131c7cac75a377247a8115da9fe66b676eaa41fc3bba9bd8bf2",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "s1-review-supplement-120.json:X139:subrange"
}

````
"tooling/httpapi-codegen/src/layout.ts": "captured_full_source_read"
````
