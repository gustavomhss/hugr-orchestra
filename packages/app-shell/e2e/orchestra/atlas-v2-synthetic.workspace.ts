import { Schema } from "effect"
import { AtlasFlowDocument, AtlasProposalDocument } from "@orchestra/schema/atlas-narrative"
import { AtlasQueryResult, type AtlasQueryInput } from "@orchestra/schema/atlas-query"
import { AtlasHostPreview, AtlasHostReceipt, type AtlasHostPrepareInput } from "@orchestra/schema/atlas-host"
import { AtlasWorkspaceArtifact } from "@orchestra/schema/atlas-workspace"
import {
  SYNTHETIC,
  syntheticCoverage,
  syntheticManifest,
  syntheticNodes,
  syntheticSnapshot,
} from "./atlas-v2-synthetic.data"

// These responses exercise presentation and identity handling only. They are not native query or host evidence.
export function syntheticQuery(input: AtlasQueryInput, snapshot = syntheticSnapshot) {
  const scope = syntheticNodes.find((node) => node.id === input.operation.scope)
  if (!scope) throw new Error(`Unconfigured synthetic query scope: ${input.operation.scope}`)
  const dependent = input.operation.mode === "dependents"
  const facts = dependent
    ? []
    : snapshot.facts.filter(
        (fact) =>
          !fact.supersededBy &&
          (scope.id === "." || fact.file === scope.id || fact.file.startsWith(scope.id + "/")) &&
          (!input.operation.text || fact.claim.toLowerCase().includes(input.operation.text.toLowerCase())),
      )
  const objects = dependent
    ? syntheticNodes.filter((node) => [SYNTHETIC.consumer, SYNTHETIC.component].some((id) => id === node.id))
    : []
  return Schema.decodeUnknownSync(AtlasQueryResult)({
    state: "ok",
    executionId: input.executionId,
    operation: input.operation,
    scope,
    identity: {
      manifestId: SYNTHETIC.manifest,
      operationDigest: "synthetic-query-digest",
      cacheKey: "synthetic-query-cache",
      operation: {
        kind: `query:${input.operation.mode}`,
        scope: scope.id,
        granularity: "file",
        relations: dependent ? ["depends-on"] : [],
        direction: dependent ? "dependents" : "none",
        maxDepth: input.operation.maxDepth,
        quantifier: null,
        predicates: { text: input.operation.text },
        policy: { synthetic: true },
      },
    },
    manifest: syntheticManifest,
    coverage: {
      ...syntheticCoverage,
      traversal: {
        direction: dependent ? "dependents" : "none",
        maxDepth: input.operation.maxDepth,
        reached: objects.length,
        completed: true,
        reason: null,
      },
      presentation: { returned: facts.length + objects.length, aggregated: 0, omitted: 0, paginated: false },
    },
    facts,
    candidateKeys: [],
    objects,
    inclusions: objects.map((node) => ({
      objectId: node.id,
      originId: SYNTHETIC.anchor,
      manifestId: SYNTHETIC.manifest,
      path: [node.id, SYNTHETIC.anchor],
      depth: 1,
    })),
    verdict: null,
    sourceRefs: [SYNTHETIC.manifest, ...facts.map((fact) => fact.key)],
    elapsedMs: 0,
  })
}

const source = (path: string) => ({
  id: `synthetic-source:${path}`,
  kind: "code",
  path,
  label: path,
  revision: SYNTHETIC.head,
  manifestId: SYNTHETIC.manifest,
})
const sources = [source(SYNTHETIC.anchor), source(SYNTHETIC.component)]
const flow = Schema.decodeUnknownSync(AtlasFlowDocument)({
  schemaVersion: 1,
  title: "Da navegação à fonte · exemplo sintético",
  classification: "explanatory",
  origin: { producer: "synthetic-ui-fixture", version: "1" },
  manifest: syntheticManifest,
  sources,
  evidenceRefs: [],
  steps: [
    {
      id: "route",
      objectId: SYNTHETIC.anchor,
      title: "Preservar a intenção da leitura",
      explanation:
        "A rota mantém o escopo e o objeto selecionado de forma independente. Este fluxo explica um cenário sintético e não representa uma execução.",
      sourceRefs: [sources[0].id],
      next: ["workspace"],
      action: "queries",
    },
    {
      id: "workspace",
      objectId: SYNTHETIC.component,
      title: "Abrir o contexto e suas fontes",
      explanation: "O espaço de trabalho apresenta a origem da leitura, suas limitações e as referências disponíveis.",
      sourceRefs: [sources[1].id],
      next: [],
      action: "facts",
    },
  ],
})
const origin = {
  id: "synthetic-proposal-origin",
  kind: "working-tree",
  path: "docs/synthetic-atlas-intent.json",
  label: "Declaração sintética de intenção",
}
const proposal = Schema.decodeUnknownSync(AtlasProposalDocument)({
  schemaVersion: 1,
  title: "Contexto claro antes da execução · exemplo sintético",
  version: "1",
  owner: "synthetic-ui-reviewer",
  origin,
  assumptions: ["Cenário sintético de interface; nenhuma correspondência constitui aceite de implementação."],
  elements: [
    {
      id: "navigation",
      title: "Navegação com contexto preservado",
      intent: "Permitir inspecionar outra parte do sistema sem mudar a intenção de trabalho.",
      criteria: [{ id: "identity", text: "Escopo, objeto e alvo permanecem independentes." }],
    },
    {
      id: "source",
      title: "Fontes sempre alcançáveis",
      intent: "Cada afirmação relevante mantém sua origem disponível para inspeção.",
      criteria: [{ id: "source-visible", text: "A fonte expõe versão e leitura de origem." }],
    },
  ],
  relations: [{ from: "navigation", to: "source", label: "permite investigar" }],
  mappings: [
    {
      elementId: "navigation",
      objectId: SYNTHETIC.anchor,
      sourceRef: sources[0].id,
      manifestId: SYNTHETIC.manifest,
      state: "suggested",
      criteria: ["identity"],
      evidence: "Associação sintética para exercitar revisão visual; sem aceite.",
    },
  ],
  sources: [origin, ...sources],
  manifests: [syntheticManifest],
})
function artifact(id: string, kind: "flow" | "proposal", payload: unknown) {
  return Schema.decodeUnknownSync(AtlasWorkspaceArtifact)({
    schemaVersion: 1,
    projectId: SYNTHETIC.projectId,
    accessContextId: "synthetic-access",
    artifactId: id,
    kind,
    payload,
    sourceRefs: kind === "flow" ? flow.sources : proposal.sources,
    manifestRefs: [SYNTHETIC.manifest],
    provenance: { producer: "synthetic-ui-fixture", author: "synthetic-ui-reviewer", executionId: "synthetic-seed" },
  })
}
export const syntheticArtifacts = [
  artifact(SYNTHETIC.flow, "flow", flow),
  artifact(SYNTHETIC.proposal, "proposal", proposal),
]
export const syntheticEntries = [
  { artifactId: SYNTHETIC.flow, kind: "flow" as const, title: flow.title, updatedAt: SYNTHETIC.now },
  { artifactId: SYNTHETIC.proposal, kind: "proposal" as const, title: proposal.title, updatedAt: SYNTHETIC.now },
]

export function syntheticPreparation(input: AtlasHostPrepareInput) {
  return Schema.decodeUnknownSync(AtlasHostPreview)({
    preparedDigest: "synthetic-prepared-context",
    kind: input.kind,
    mode: input.kind === "resume" ? input.mode : null,
    target: input.kind === "resume" ? input.taskId : input.scope,
    member: input.kind === "ownership" ? null : input.member,
    manifestId: input.expectedManifestId,
    memoryManifestId: input.kind === "resume" ? "synthetic-memory" : null,
    governanceManifestId: "synthetic-governance",
    origin: {
      taskId: input.kind === "resume" ? input.taskId : null,
      member: input.kind === "ownership" ? null : input.member,
      attempt: input.kind === "resume" && input.mode === "origin-bound" ? (input.attempt ?? 2) : null,
      previousSessionId:
        input.kind === "resume" && input.mode === "origin-bound"
          ? (input.previousSessionId ?? "synthetic-session-2")
          : null,
      eventId:
        input.kind === "resume" && input.mode === "origin-bound" ? (input.eventId ?? "synthetic-checkpoint-2") : null,
      contentHash: input.kind === "resume" && input.mode === "origin-bound" ? "synthetic-memory-content" : null,
      contextRefs: input.kind === "resume" && input.mode === "origin-bound" ? [SYNTHETIC.manifest] : [],
    },
    prompt:
      "# Contexto sintético para revisão da interface\n\nObjetivo: tornar a navegação do Atlas compreensível.\n\nEscopo, seleção e alvo de preparação são independentes. Revise as fontes e os limites antes de criar uma sessão.\n\nNenhum agente recebeu este conteúdo; esta é uma fixture visual.",
    files: [],
    limitations: ["Prévia sintética. Nenhuma preparação nativa, sessão ou entrega foi executada."],
  })
}
export const syntheticReceipt = Schema.decodeUnknownSync(AtlasHostReceipt)({
  operationId: "synthetic-recorded-operation",
  preparedDigest: "synthetic-recorded-preview",
  kind: "context",
  state: "unknown",
  sessionId: null,
  messageId: null,
  started: false,
  paths: [],
  reason: "Cenário sintético: resultado ainda não confirmado; sem prova de entrega.",
  recordedAt: SYNTHETIC.now,
})

export const syntheticIntent = JSON.stringify(
  {
    schemaVersion: 1,
    kind: "campaign-intent",
    campaignId: "synthetic-atlas-campaign",
    title: "Atlas 2.0 · declaração sintética",
    authority: "declared-campaign-intent",
    contractRevision: "AT2-R1",
    contractCommit: SYNTHETIC.base,
    purpose:
      "Exercitar a associação explícita entre intenção e objetos apresentados. Este documento não atesta implementação.",
    references: [
      { id: "synthetic-plan", label: "Plano sintético", path: "docs/synthetic-atlas-intent.json", revision: null },
    ],
    workPackages: [
      {
        id: "synthetic-navigation",
        title: "Preservar contexto",
        intent: "Separar as identidades da navegação.",
        scopePrefixes: [SYNTHETIC.scope],
        references: [
          { id: "synthetic-plan", label: "Plano sintético", path: "docs/synthetic-atlas-intent.json", revision: null },
        ],
      },
    ],
  },
  null,
  2,
)
