import type {
  AtlasSnapshotInput,
  AtlasSnapshotOutput,
  AtlasReasoningInput,
  AtlasReasoningOutput,
  AtlasOwnInput,
  AtlasOwnOutput,
  AtlasHealthInput,
  AtlasHealthOutput,
  AtlasPromoteInput,
  AtlasPromoteOutput,
  AtlasDraftInput,
  AtlasDraftOutput,
  AtlasEmitInput,
  AtlasEmitOutput,
  AtlasLinkInput,
  AtlasLinkOutput,
  AtlasVerifyInput,
  AtlasVerifyOutput,
  AtlasReviewInput,
  AtlasReviewOutput,
  AtlasHoldInput,
  AtlasHoldOutput,
  AtlasReleaseInput,
  AtlasReleaseOutput,
  AtlasProposeInput,
  AtlasProposeOutput,
  AtlasDecideInput,
  AtlasDecideOutput,
  AtlasAnswerInput,
  AtlasAnswerOutput,
  AtlasMemoryDecideInput,
  AtlasMemoryDecideOutput,
  AtlasTerritoryInput,
  AtlasTerritoryOutput,
  AtlasDelegateInput,
  AtlasDelegateOutput,
  AtlasInstallInput,
  AtlasInstallOutput,
  AtlasIndexInput,
  AtlasIndexOutput,
  AtlasMineInput,
  AtlasMineOutput,
  AtlasGenesisKnowledgeInput,
  AtlasGenesisKnowledgeOutput,
  AtlasWorkspaceListInput,
  AtlasWorkspaceListOutput,
  AtlasWorkspaceReadInput,
  AtlasWorkspaceReadOutput,
  AtlasWorkspaceSaveInput,
  AtlasWorkspaceSaveOutput,
  AtlasWorkspaceLabelInput,
  AtlasWorkspaceLabelOutput,
  AtlasWorkspaceQueryPlanInput,
  AtlasWorkspaceQueryPlanOutput,
  AtlasWorkspaceQueryInput,
  AtlasWorkspaceQueryOutput,
  AtlasWorkspacePrepareInput,
  AtlasWorkspacePrepareOutput,
  AtlasWorkspaceExecuteInput,
  AtlasWorkspaceExecuteOutput,
  AtlasWorkspaceOperationInput,
  AtlasWorkspaceOperationOutput,
  AtlasWorkspaceActivityInput,
  AtlasWorkspaceActivityOutput,
  AtlasWorkspaceImpactInput,
  AtlasWorkspaceImpactOutput,
} from "./types"
import type { RequestOptions } from "./client"
import type { RequestDescriptor } from "./request"

export function makeAtlas(
  request: <A>(descriptor: RequestDescriptor, options?: RequestOptions) => Promise<A>,
  sse: <A>(descriptor: RequestDescriptor, options?: RequestOptions) => AsyncIterable<A>,
) {
  return {
    snapshot: (input?: AtlasSnapshotInput, requestOptions?: RequestOptions) =>
      request<AtlasSnapshotOutput>(
        {
          method: "GET",
          path: `/api/atlas/snapshot`,
          query: { location: input?.["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    reasoning: (input: AtlasReasoningInput, requestOptions?: RequestOptions) =>
      request<AtlasReasoningOutput>(
        {
          method: "GET",
          path: `/api/atlas/reasoning/${encodeURIComponent(input.id)}`,
          query: { location: input["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    own: (input: AtlasOwnInput, requestOptions?: RequestOptions) =>
      request<AtlasOwnOutput>(
        {
          method: "GET",
          path: `/api/atlas/own`,
          query: { location: input["location"], scope: input["scope"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    health: (input?: AtlasHealthInput, requestOptions?: RequestOptions) =>
      request<AtlasHealthOutput>(
        {
          method: "GET",
          path: `/api/atlas/health`,
          query: { location: input?.["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    promote: (input?: AtlasPromoteInput, requestOptions?: RequestOptions) =>
      request<AtlasPromoteOutput>(
        {
          method: "POST",
          path: `/api/atlas/promote`,
          query: { location: input?.["location"] },
          body: { token: input?.["token"], nodeKeys: input?.["nodeKeys"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    draft: (input: AtlasDraftInput, requestOptions?: RequestOptions) =>
      request<AtlasDraftOutput>(
        {
          method: "POST",
          path: `/api/atlas/draft`,
          query: { location: input["location"] },
          body: {
            anchor: input["anchor"],
            slot: input["slot"],
            claim: input["claim"],
            supersede: input["supersede"],
            token: input["token"],
          },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    emit: (input: AtlasEmitInput, requestOptions?: RequestOptions) =>
      request<AtlasEmitOutput>(
        {
          method: "POST",
          path: `/api/atlas/emit`,
          query: { location: input["location"] },
          body: { fact: input["fact"], at: input["at"], token: input["token"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    link: (input: AtlasLinkInput, requestOptions?: RequestOptions) =>
      request<AtlasLinkOutput>(
        {
          method: "POST",
          path: `/api/atlas/link`,
          query: { location: input["location"] },
          body: { a: input["a"], b: input["b"], retract: input["retract"], token: input["token"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    verify: (input: AtlasVerifyInput, requestOptions?: RequestOptions) =>
      request<AtlasVerifyOutput>(
        {
          method: "POST",
          path: `/api/atlas/verify`,
          query: { location: input["location"] },
          body: {
            kind: input["kind"],
            target: input["target"],
            scope: input["scope"],
            world: input["world"],
            min: input["min"],
            exact: input["exact"],
          },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    review: (input?: AtlasReviewInput, requestOptions?: RequestOptions) =>
      request<AtlasReviewOutput>(
        {
          method: "GET",
          path: `/api/atlas/review`,
          query: { location: input?.["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    hold: (input: AtlasHoldInput, requestOptions?: RequestOptions) =>
      request<AtlasHoldOutput>(
        {
          method: "POST",
          path: `/api/atlas/hold`,
          query: { location: input["location"] },
          body: { nodeKey: input["nodeKey"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    release: (input: AtlasReleaseInput, requestOptions?: RequestOptions) =>
      request<AtlasReleaseOutput>(
        {
          method: "POST",
          path: `/api/atlas/release`,
          query: { location: input["location"] },
          body: { nodeKey: input["nodeKey"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    propose: (input: AtlasProposeInput, requestOptions?: RequestOptions) =>
      request<AtlasProposeOutput>(
        {
          method: "POST",
          path: `/api/atlas/propose`,
          query: { location: input["location"] },
          body: { nodeKey: input["nodeKey"], toTier: input["toTier"], reason: input["reason"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    decide: (input: AtlasDecideInput, requestOptions?: RequestOptions) =>
      request<AtlasDecideOutput>(
        {
          method: "POST",
          path: `/api/atlas/decide`,
          query: { location: input["location"] },
          body: {
            proposalId: input["proposalId"],
            verdict: input["verdict"],
            reason: input["reason"],
            token: input["token"],
            expectedHash: input["expectedHash"],
          },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    answer: (input: AtlasAnswerInput, requestOptions?: RequestOptions) =>
      request<AtlasAnswerOutput>(
        {
          method: "POST",
          path: `/api/atlas/answer`,
          query: { location: input["location"] },
          body: { questionId: input["questionId"], answer: input["answer"], drafted: input["drafted"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    memoryDecide: (input: AtlasMemoryDecideInput, requestOptions?: RequestOptions) =>
      request<AtlasMemoryDecideOutput>(
        {
          method: "POST",
          path: `/api/atlas/memory-decide`,
          query: { location: input["location"] },
          body: {
            proposalId: input["proposalId"],
            verdict: input["verdict"],
            rule: input["rule"],
            scope: input["scope"],
          },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    territory: (input: AtlasTerritoryInput, requestOptions?: RequestOptions) =>
      request<AtlasTerritoryOutput>(
        {
          method: "POST",
          path: `/api/atlas/territory`,
          query: { location: input["location"] },
          body: {
            name: input["name"],
            owner: input["owner"],
            tier: input["tier"],
            globs: input["globs"],
            token: input["token"],
          },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    delegate: (input: AtlasDelegateInput, requestOptions?: RequestOptions) =>
      request<AtlasDelegateOutput>(
        {
          method: "POST",
          path: `/api/atlas/delegate`,
          query: { location: input["location"] },
          body: { questionIds: input["questionIds"], providerID: input["providerID"], modelID: input["modelID"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    install: (input?: AtlasInstallInput, requestOptions?: RequestOptions) =>
      request<AtlasInstallOutput>(
        {
          method: "POST",
          path: `/api/atlas/install`,
          query: { location: input?.["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    index: (input?: AtlasIndexInput, requestOptions?: RequestOptions) =>
      request<AtlasIndexOutput>(
        {
          method: "POST",
          path: `/api/atlas/index`,
          query: { location: input?.["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    mine: (input: AtlasMineInput, requestOptions?: RequestOptions) =>
      request<AtlasMineOutput>(
        {
          method: "POST",
          path: `/api/atlas/mine`,
          query: { location: input["location"] },
          body: { providerID: input["providerID"], modelID: input["modelID"], ceiling: input["ceiling"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    genesisKnowledge: (input?: AtlasGenesisKnowledgeInput, requestOptions?: RequestOptions) =>
      request<AtlasGenesisKnowledgeOutput>(
        {
          method: "GET",
          path: `/api/atlas/genesis/knowledge`,
          query: { location: input?.["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    workspaceList: (input?: AtlasWorkspaceListInput, requestOptions?: RequestOptions) =>
      request<AtlasWorkspaceListOutput>(
        {
          method: "GET",
          path: `/api/atlas/workspace/artifacts`,
          query: { location: input?.["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    workspaceRead: (input: AtlasWorkspaceReadInput, requestOptions?: RequestOptions) =>
      request<AtlasWorkspaceReadOutput>(
        {
          method: "GET",
          path: `/api/atlas/workspace/artifacts/${encodeURIComponent(input.id)}`,
          query: { location: input["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    workspaceSave: (input: AtlasWorkspaceSaveInput, requestOptions?: RequestOptions) =>
      request<AtlasWorkspaceSaveOutput>(
        {
          method: "POST",
          path: `/api/atlas/workspace/artifacts`,
          query: { location: input["location"] },
          body: {
            kind: input["kind"],
            payload: input["payload"],
            sourceRefs: input["sourceRefs"],
            manifestRefs: input["manifestRefs"],
            normalizedOperation: input["normalizedOperation"],
            provenance: input["provenance"],
            title: input["title"],
            expectedRevision: input["expectedRevision"],
          },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    workspaceLabel: (input: AtlasWorkspaceLabelInput, requestOptions?: RequestOptions) =>
      request<AtlasWorkspaceLabelOutput>(
        {
          method: "PUT",
          path: `/api/atlas/workspace/artifacts/${encodeURIComponent(input.id)}/label`,
          query: { location: input["location"] },
          body: { title: input["title"], expectedRevision: input["expectedRevision"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    workspaceQueryPlan: (input: AtlasWorkspaceQueryPlanInput, requestOptions?: RequestOptions) =>
      request<AtlasWorkspaceQueryPlanOutput>(
        {
          method: "POST",
          path: `/api/atlas/workspace/query-plan`,
          query: { location: input["location"] },
          body: {
            question: input["question"],
            scope: input["scope"],
            expectedManifestId: input["expectedManifestId"],
            providerID: input["providerID"],
            modelID: input["modelID"],
          },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    workspaceQuery: (input: AtlasWorkspaceQueryInput, requestOptions?: RequestOptions) =>
      request<AtlasWorkspaceQueryOutput>(
        {
          method: "POST",
          path: `/api/atlas/workspace/query`,
          query: { location: input["location"] },
          body: {
            operation: input["operation"],
            expectedManifestId: input["expectedManifestId"],
            executionId: input["executionId"],
          },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    workspacePrepare: (input: AtlasWorkspacePrepareInput, requestOptions?: RequestOptions) =>
      request<AtlasWorkspacePrepareOutput>(
        {
          method: "POST",
          path: `/api/atlas/workspace/prepare`,
          query: { location: input["location"] },
          body: { request: input["request"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    workspaceExecute: (input: AtlasWorkspaceExecuteInput, requestOptions?: RequestOptions) =>
      request<AtlasWorkspaceExecuteOutput>(
        {
          method: "POST",
          path: `/api/atlas/workspace/execute`,
          query: { location: input["location"] },
          body: {
            operationId: input["operationId"],
            preparedDigest: input["preparedDigest"],
            destination: input["destination"],
            start: input["start"],
            model: input["model"],
          },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    workspaceOperation: (input: AtlasWorkspaceOperationInput, requestOptions?: RequestOptions) =>
      request<AtlasWorkspaceOperationOutput>(
        {
          method: "GET",
          path: `/api/atlas/workspace/operations/${encodeURIComponent(input.id)}`,
          query: { location: input["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    workspaceActivity: (input?: AtlasWorkspaceActivityInput, requestOptions?: RequestOptions) =>
      request<AtlasWorkspaceActivityOutput>(
        {
          method: "GET",
          path: `/api/atlas/workspace/activity`,
          query: { location: input?.["location"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
    workspaceImpact: (input: AtlasWorkspaceImpactInput, requestOptions?: RequestOptions) =>
      request<AtlasWorkspaceImpactOutput>(
        {
          method: "POST",
          path: `/api/atlas/workspace/impact`,
          query: { location: input["location"] },
          body: { executionId: input["executionId"], base: input["base"], head: input["head"], scope: input["scope"] },
          successStatus: 200,
          declaredStatuses: [503, 400, 401],
          empty: false,
        },
        requestOptions,
      ),
  }
}
