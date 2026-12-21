import { Schema } from "effect"
import { AtlasSnapshot, AtlasHealth, AtlasOwnResult } from "@orchestra/schema/atlas-screen"
import { AtlasReview } from "@orchestra/schema/atlas-review"
import type { AtlasReadManifest, AtlasCoverage, AtlasCatalogNode } from "@orchestra/schema/atlas-read"

// Deliberately synthetic UI data. No native reader, indexer, verification or delivery ran to create it.
// Every capture using this module must retain the synthetic provenance in its evidence manifest.
export const SYNTHETIC = {
  project: "Atlas · cenário sintético de interface",
  directory: "/synthetic/atlas-ui-corpus",
  projectId: "atlas-ui-synthetic",
  scope: "packages/app-shell/src/orchestra/chapters/atlas",
  anchor: "packages/app-shell/src/orchestra/chapters/atlas/atlas-route.ts",
  consumer: "packages/server/src/handlers/atlas.ts",
  removed: "packages/app-shell/src/orchestra/chapters/atlas/legacy.ts",
  registry: "packages/app-shell/src/orchestra/chapter-route.tsx",
  component: "packages/app-shell/src/orchestra/chapters/atlas/atlas.tsx",
  manifest: "synthetic-ui-manifest-head",
  baseManifest: "synthetic-ui-manifest-base",
  base: "1111111111111111111111111111111111111111",
  head: "2222222222222222222222222222222222222222",
  fact: "synthetic-fact-route-identity",
  noAuthority: "synthetic-fact-no-authority",
  staleNoDiff: "synthetic-fact-stale-no-diff",
  task: "synthetic-task-navigation",
  projectRule: "Uma referência preservada não deve ser renomeada como leitura atual.",
  otherProjectRule: "O escopo desta regra pertence ao segundo agente.",
  delivery: "Entrega registrada no diário do projeto.",
  governingWarning: "Confirme o vínculo do manifesto antes de usar o briefing.",
  flow: "synthetic-flow-inspect-source",
  proposal: "synthetic-proposal-context",
  now: "2026-12-01T12:00:00.000Z",
} as const

const available = (path: string) => ({ path, state: "available" as const, digest: `synthetic:${path}`, bytes: 128 })
const files = [
  SYNTHETIC.anchor,
  SYNTHETIC.component,
  SYNTHETIC.consumer,
  SYNTHETIC.registry,
  `${SYNTHETIC.scope}/v2/workspace.tsx`,
  `${SYNTHETIC.scope}/v2/query-workspace.tsx`,
  `${SYNTHETIC.scope}/v2/impact-workspace.tsx`,
  `${SYNTHETIC.scope}/v2/explorer.tsx`,
  "packages/app-shell/src/orchestra/chapters/workflows/index.tsx",
  "README.md",
]

export const syntheticManifest: AtlasReadManifest = {
  schemaVersion: 1,
  canonicalization: "atlas-read-tuples-v1",
  manifestId: SYNTHETIC.manifest,
  projectId: SYNTHETIC.projectId,
  code: {
    revision: SYNTHETIC.head,
    tree: "synthetic-tree",
    trackedDigest: "synthetic-tracked",
    mode: "git-index",
    enumeration: "complete",
    workingTreeConsumed: false,
  },
  index: {
    state: "partial",
    digest: "synthetic-index",
    sourceRevision: null,
    artifacts: [available("index.scip")],
    extractors: [],
  },
  knowledge: {
    projection: { ...available(".atlas/projection.json"), generation: 4, sourceRevision: SYNTHETIC.head },
    staging: { ...available(".atlas/staging.json"), generation: 2, sourceRevision: SYNTHETIC.head },
    casDigest: "synthetic-cas",
    casArtifacts: [],
    readMode: "inspection",
  },
  ownership: {
    catalogVersion: "1",
    catalogProjectId: SYNTHETIC.projectId,
    snapshot: "synthetic-own",
    sourceRevision: SYNTHETIC.head,
    artifacts: [available(".atlas/own/TERRITORY-CATALOG.json")],
    verification: "not-performed",
  },
  memory: {
    digest: "synthetic-memory",
    eventIds: [
      "synthetic-checkpoint-1",
      "synthetic-checkpoint-2",
      "synthetic-project-rule",
      "synthetic-other-project-rule",
      "synthetic-delivery",
    ],
    orientationEventIds: ["synthetic-orientation"],
    rejected: 0,
    unreadable: false,
  },
  policy: {
    digest: "synthetic-policy",
    artifact: available(".atlas/policy.json"),
    accessContextId: "synthetic-access",
  },
  observationDigest: "synthetic-observation",
  consistency: {
    state: "coherent",
    sources: ["synthetic-ui-fixture"],
    limitations: ["Synthetic UI fixture; no native observation or proof."],
  },
}

export const syntheticCoverage: AtlasCoverage = {
  classification: "partial",
  universe: {
    scope: ".",
    revisions: [SYNTHETIC.head],
    granularity: "file",
    relations: ["contains", "depends-on"],
    enumerated: true,
    accessContextId: "synthetic-access",
  },
  extraction: {
    trackedFiles: files.length,
    indexedFiles: files.length - 1,
    unindexedFiles: 1,
    unsupportedFiles: 1,
    failedArtifacts: 0,
    unresolvedReferences: 2,
    dynamicReferences: 1,
    unmappedReferences: 0,
    sourceRevisionKnown: false,
  },
  traversal: { direction: "none", maxDepth: null, reached: 0, completed: true, reason: null },
  presentation: { returned: files.length, aggregated: 0, omitted: 0, paginated: false },
  reasons: ["synthetic-ui-fixture", "unresolved-references", "index-source-revision-unknown"],
}

const paths = new Set<string>(["."])
for (const file of files) {
  const segments = file.split("/")
  for (let end = 1; end <= segments.length; end++) paths.add(segments.slice(0, end).join("/"))
}
export const syntheticNodes: AtlasCatalogNode[] = [...paths].map((path) => ({
  id: path,
  path,
  label: path === "." ? SYNTHETIC.project : path.split("/").at(-1)!,
  kind: path === "." ? "repo" : files.includes(path) ? "file" : "directory",
  parentId: path === "." ? null : path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".",
  tracked: true,
  indexed: files.includes(path) && path !== "README.md",
  dependencyId: files.includes(path) ? path : null,
  territoryIndex: path === SYNTHETIC.scope || path.startsWith(SYNTHETIC.scope + "/") ? 0 : null,
}))
const fact = (key: string, file: string, claim: string, extra: Record<string, unknown> = {}) => ({
  key,
  hash: "a".repeat(64),
  claim,
  file,
  family: "advisory",
  tier: "T2",
  scope: SYNTHETIC.scope,
  derivedAt: SYNTHETIC.head,
  subtree: "synthetic-subtree",
  obvious: null,
  promoted: true,
  why: null,
  kind: "advisory",
  authoring: "ADVISORY",
  storedFreshness: "FRESH",
  obviousBy: null,
  anchor: { kind: "file", qualifiedPath: file },
  slot: "definition",
  seal: null,
  supersededBy: null,
  sameAs: null,
  provenance: null,
  ...extra,
})

export const syntheticSnapshot = Schema.decodeUnknownSync(AtlasSnapshot)({
  state: "ok",
  project: SYNTHETIC.project,
  head: SYNTHETIC.head,
  builtAt: SYNTHETIC.head,
  gen: 4,
  stagingGen: 2,
  identity: "synthetic-identity",
  casObjects: 5,
  policy: { [SYNTHETIC.scope]: ["atlas-ui-reviewer"] },
  t0Keywords: ["invariant"],
  scip: true,
  tracked: { projection: false, cas: 0, staging: false, policy: true, memory: false },
  sealed: 0,
  casAudit: { objects: 5, referenced: 5, missing: 0, orphan: 0 },
  generations: ["projection.json", "staging.json"],
  abstained: 0,
  langs: { ts: 9, md: 1 },
  readManifest: syntheticManifest,
  catalog: {
    schemaVersion: 1,
    manifestId: SYNTHETIC.manifest,
    rootId: ".",
    nodes: syntheticNodes,
    edges: [
      ...syntheticNodes.flatMap((node) =>
        node.parentId ? [{ from: node.parentId, to: node.id, relation: "contains", source: "git-index" }] : [],
      ),
      { from: SYNTHETIC.consumer, to: SYNTHETIC.anchor, relation: "depends-on", source: "code-index" },
      { from: SYNTHETIC.component, to: SYNTHETIC.anchor, relation: "depends-on", source: "code-index" },
      {
        from: `${SYNTHETIC.scope}/v2/workspace.tsx`,
        to: SYNTHETIC.component,
        relation: "depends-on",
        source: "code-index",
      },
    ],
    coverage: syntheticCoverage,
  },
  facts: [
    fact(
      SYNTHETIC.fact,
      SYNTHETIC.anchor,
      "A navegação preserva escopo, seleção e leitura como identidades independentes.",
      { tier: "T1", slot: "invariant" },
    ),
    fact(
      "synthetic-fact-purpose",
      SYNTHETIC.component,
      "O Atlas conecta o mapa de código às fontes de conhecimento e às decisões.",
    ),
    fact(
      "synthetic-fact-drifted",
      SYNTHETIC.anchor,
      "A rota de origem precisa ser revisada quando o contrato de navegação muda.",
      {
        storedFreshness: "STALE",
        slot: "gotcha",
        drift: {
          hunks: [
            {
              at: "-12,1 +12,2",
              lines: ["-const scope = selection", "+const scope = route.scope", "+const selected = route.object"],
            },
          ],
          stat: "1 arquivo alterado, 2 inserções",
          commits: [[SYNTHETIC.head, "Cenário sintético: separar escopo e seleção"]],
        },
      },
    ),
    fact("synthetic-fact-retired", SYNTHETIC.anchor, "A seleção anterior era usada como escopo implícito.", {
      authoring: "SUPERSEDED",
      supersededBy: SYNTHETIC.fact,
    }),
    fact(SYNTHETIC.noAuthority, SYNTHETIC.anchor, "A fonte deste fato não registra autoridade.", { tier: "", slot: "gotcha" }),
    fact(SYNTHETIC.staleNoDiff, SYNTHETIC.anchor, "A leitura ficou desatualizada sem um diff disponível.", {
      slot: "gotcha",
      storedFreshness: "STALE",
    }),
  ],
  candidates: [
    fact(
      "synthetic-candidate",
      `${SYNTHETIC.scope}/v2/workspace.tsx`,
      "A preparação deve manter o alvo ao inspecionar outro objeto.",
      { promoted: false, slot: "invariant" },
    ),
    fact(
      "synthetic-candidate-refused",
      `${SYNTHETIC.scope}/v2/query-workspace.tsx`,
      "A fonte deve ser revista antes da aceitação.",
      { promoted: false, slot: "invariant" },
    ),
  ],
  dependents: {
    [SYNTHETIC.anchor]: [SYNTHETIC.consumer, SYNTHETIC.component],
    [SYNTHETIC.component]: [`${SYNTHETIC.scope}/v2/workspace.tsx`],
  },
  dependentCount: { [SYNTHETIC.anchor]: 2, [SYNTHETIC.component]: 1 },
  children: Object.fromEntries(
    syntheticNodes
      .filter((node) => node.kind !== "file")
      .map((parent) => [
        parent.id,
        syntheticNodes.filter((child) => child.parentId === parent.id).map((child) => child.label),
      ]),
  ),
  own: null,
  memory: {
    backend: [
      {
        eventId: "synthetic-checkpoint-1",
        seq: 1,
        member: "backend",
        kind: "task",
        text: "Preservar o contexto antes de retomar a implementação.",
        scope: SYNTHETIC.scope,
        at: "2026-11-30T10:00:00Z",
        refs: [SYNTHETIC.anchor],
        entry: {
          taskId: SYNTHETIC.task,
          attemptId: "1",
          previousSessionId: "synthetic-session-1",
          attempted: ["Revisão do estado da URL"],
          failedWith: ["Seleção ainda alterava o alvo de preparação"],
          stoppedAt: "Aguardar revisão do contrato",
        },
      },
      {
        eventId: "synthetic-checkpoint-2",
        seq: 2,
        member: "backend",
        kind: "task",
        text: "Escopo, seleção e preparação precisam de referências independentes.",
        scope: SYNTHETIC.scope,
        at: SYNTHETIC.now,
        refs: [SYNTHETIC.anchor, SYNTHETIC.manifest],
        entry: {
          taskId: SYNTHETIC.task,
          attemptId: "2",
          previousSessionId: "synthetic-session-2",
          attempted: ["Separação das identidades", "Leitura das fontes"],
          failedWith: [],
          stoppedAt: "Pronto para revisão visual",
        },
      },
      {
        eventId: "synthetic-project-rule",
        seq: 3,
        member: "backend",
        kind: "project",
        text: SYNTHETIC.projectRule,
        scope: SYNTHETIC.scope,
        at: SYNTHETIC.now,
        refs: [SYNTHETIC.manifest],
        entry: {},
      },
    ],
    jimmy: [
      {
        eventId: "synthetic-other-project-rule",
        seq: 1,
        member: "jimmy",
        kind: "project",
        text: SYNTHETIC.otherProjectRule,
        scope: SYNTHETIC.scope,
        at: SYNTHETIC.now,
        refs: [SYNTHETIC.manifest],
        entry: {},
      },
    ],
    orch: [
      {
        eventId: "synthetic-delivery",
        seq: 1,
        member: "orch",
        kind: "logbook",
        text: "",
        scope: null,
        at: SYNTHETIC.now,
        refs: [],
        entry: { prId: "48", shipped: SYNTHETIC.delivery },
      },
    ],
  },
  orientation: [
    {
      eventId: "synthetic-orientation",
      seq: 1,
      channel: "mission",
      label: "Tornar o Atlas compreensível sem ocultar a origem das afirmações.",
      supersedes: [],
    },
  ],
  territories: [{ name: "Atlas", owner: "atlas-ui-reviewer", tier: "T1", globs: [SYNTHETIC.scope + "/**"] }],
})

export const syntheticReview = Schema.decodeUnknownSync(AtlasReview)({
  state: "ok",
  unreadable: false,
  held: [],
  memoryProposals: [],
  proposals: [
    {
      id: "synthetic-ratification",
      nodeKey: SYNTHETIC.fact,
      toTier: "T1",
      reason: "Exemplo de decisão pendente para inspeção visual.",
      by: "synthetic-reviewer",
      at: SYNTHETIC.now,
    },
  ],
  interview: { batch: [], deferred: 0 },
})
export const syntheticHealth = Schema.decodeUnknownSync(AtlasHealth)({
  state: "ok",
  actor: "synthetic-reviewer@example.invalid",
  provenance: "trusted",
  readRefusal: null,
  readAdvisory: null,
  cas: { objects: 5, corrupt: [], unreadable: [], missing: [], orphan: 0, referenced: 5, sound: true },
  proofs: { sealedProven: 0, reProven: 0, broken: 0, unverifiable: 0, dangling: 0 },
  index: { scipRel: "index.scip", scip: { kind: "present", documents: 9 }, configured: [], holes: [] },
  hotSet: 4,
})
export const syntheticOwn = (scope: string) =>
  Schema.decodeUnknownSync(AtlasOwnResult)({
    state: "ok",
    scope,
    tool: "synthetic-ui-briefing",
    readRefusal: null,
    pack: {
      unit: scope,
      shape: { owner: "atlas-ui-reviewer", tier: "T1" },
      invariants: [{ nodeId: SYNTHETIC.fact, tier: "T1", claim: syntheticSnapshot.facts[0].claim, freshness: "FRESH" }],
      gotchas: [{ nodeId: "synthetic-own-warning", tier: "T1", claim: SYNTHETIC.governingWarning }],
      advisory: [{ nodeId: "synthetic-fact-purpose", claim: syntheticSnapshot.facts[1].claim, freshness: "FRESH" }],
      edges: { dependents: [SYNTHETIC.consumer] },
      tokenEstimate: 340,
    },
  })

export const syntheticRegistry = `// SYNTHETIC UI FIXTURE. These bytes are not a repository observation.
import { lazy } from "solid-js"
export const chapterPages = {
  atlas: lazy(() => import("./chapters/atlas/atlas")),
  workflows: lazy(() => import("./chapters/workflows/index")),
}
`
