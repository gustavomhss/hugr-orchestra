import { createEffect, createMemo, createUniqueId, For, on, onCleanup, Show, Switch, Match } from "solid-js"
import { createStore } from "solid-js/store"
import type { AtlasImpactInclusion, AtlasImpactReport } from "@orchestra/schema/atlas-impact"
import { useLanguage } from "../../../../context/language"
import { useAtlas } from "../atlas-context"
import type { AtlasRoute } from "../atlas-route"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { exportNarrative } from "./narrative-storage"
import { AtlasChangeIntent } from "./change-intent"
import type { ChangeIntentAssociation } from "./change-intent-data"
import type { createWorkspaceModel } from "./model"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import type { AtlasSourceReference } from "./types"
import { ImpactHistoryReads, ImpactHistoryWitness } from "./impact-history"
import { ImpactRevisionWitness } from "./impact-witness"
import { AtlasIdentityValue, AtlasPathSummary } from "./exploration-identity"
import { atlasObjectLocation } from "./reading-location"
import "./impact.css"

const CAUSES = [
  "direct-change",
  "removal",
  "reverse-dependency",
  "knowledge-change",
  "composition-ancestor",
  "orientation-composition",
  "context-delivery",
] as const

export function AtlasImpactWorkspace(props: {
  active: boolean
  route: AtlasRoute
  workspace: NonNullable<ReturnType<typeof createWorkspaceModel>>
  api: AtlasWorkspaceAPI
  onSelect: (id: string) => void
  onOpenSource: (source: AtlasSourceReference) => void
  onOpenOperation: (id: string) => void
  onRead: (manifest: AtlasImpactReport["manifests"]["base"]) => void
}) {
  const atlas = useAtlas()
  const language = useLanguage()
  const locationReasonId = `atlas-impact-location-${createUniqueId()}`
  const [state, setState] = createStore({
    base: props.route.query.base ?? "",
    head: props.route.query.head ?? "HEAD",
    scope: props.route.query.impactScope ?? props.route.query.scope ?? ".",
    loading: false,
    error: "",
    reason: "",
    cancelled: false,
    result: undefined as AtlasImpactReport | undefined,
    filter: "all",
    search: "",
    selected: "",
    limit: 40,
    detail: "reason",
    missingResult: false,
    intent: undefined as ChangeIntentAssociation | undefined,
  })
  const retained = new Map<string, AtlasImpactReport>()
  const retainedIntent = new Map<string, ChangeIntentAssociation>()
  const focus = { heading: undefined as HTMLHeadingElement | undefined }
  const request = { controller: undefined as AbortController | undefined }
  const navigation = { restored: "" }
  onCleanup(() => request.controller?.abort())
  createEffect(() => {
    if (!props.active) {
      request.controller?.abort()
      setState("loading", false)
    }
  })
  createEffect(
    on(
      () =>
        JSON.stringify([
          props.active,
          props.route.query.comparison,
          props.route.query.base,
          props.route.query.head,
          props.route.query.impactScope,
        ]),
      () => {
        if (!props.active) return
        const key = JSON.stringify([
          props.route.query.comparison,
          props.route.query.base,
          props.route.query.head,
          props.route.query.impactScope,
        ])
        if (navigation.restored === key) return
        navigation.restored = key
        request.controller?.abort()
        const id = props.route.query.comparison
        const result = id ? retained.get(id) : undefined
        setState({
          base: props.route.query.base ?? "",
          head: props.route.query.head ?? "HEAD",
          scope: props.route.query.impactScope ?? props.route.query.scope ?? ".",
          result,
          missingResult: !!id && !result,
          loading: false,
          error: "",
          reason: "",
          cancelled: false,
          selected: "",
          detail: "reason",
          filter: "all",
          search: "",
          limit: 40,
          intent: id ? retainedIntent.get(id) : undefined,
        })
      },
    ),
  )
  const groups = createMemo(() => {
    const grouped = new Map<
      string,
      { id: string; ref: string; kind: AtlasImpactInclusion["subjectKind"]; inclusions: AtlasImpactInclusion[] }
    >()
    for (const inclusion of state.result?.inclusions ?? []) {
      const id = `${inclusion.subjectKind}:${inclusion.subjectRef}`
      const value = grouped.get(id) ?? { id, ref: inclusion.subjectRef, kind: inclusion.subjectKind, inclusions: [] }
      value.inclusions.push(inclusion)
      grouped.set(id, value)
    }
    return [...grouped.values()].sort((a, b) => {
      const rank = (value: typeof a) =>
        Math.min(...value.inclusions.map((inclusion) => CAUSES.indexOf(inclusion.cause)))
      return rank(a) - rank(b) || a.ref.localeCompare(b.ref)
    })
  })
  const shown = () =>
    groups().filter(
      (group) =>
        (state.filter === "all" || group.inclusions.some((inclusion) => inclusion.cause === state.filter)) &&
        [group.ref, subjectLabel(group.kind, group.ref)].some((value) =>
          value.toLowerCase().includes(state.search.trim().toLowerCase()),
        ),
    )
  const selected = () => shown().find((group) => group.id === state.selected) ?? shown()[0]
  const node = () =>
    selected()?.kind === "code" ? state.result?.nodes.find((node) => node.id === selected()?.ref) : undefined
  const objectLocation = (id: string) => atlasObjectLocation(
    state.result?.manifests.head.manifestId,
    props.workspace.manifest.manifestId,
    props.workspace.nodes.has(id),
  )
  const diff = () =>
    selected()?.kind === "code" ? state.result?.diffs.find((diff) => diff.path === selected()?.ref) : undefined
  const subjectLabel = (kind: AtlasImpactInclusion["subjectKind"], ref: string) =>
    kind === "own-pack" || kind === "memory-record"
      ? (state.result?.orientations?.find((entry) => entry.id === ref)?.nativeId ?? ref)
      : (ref.split("/").at(-1) ?? ref)

  async function run() {
    if (!state.base.trim() || !state.head.trim() || !state.scope.trim() || state.loading) return
    request.controller?.abort()
    const controller = new AbortController()
    request.controller = controller
    const input = {
      base: state.base.trim(),
      head: state.head.trim(),
      scope: state.scope,
      executionId: crypto.randomUUID(),
    }
    setState({ loading: true, error: "", reason: "", cancelled: false })
    try {
      const result = await props.api.impact(input, controller.signal)
      if (controller.signal.aborted || request.controller !== controller || !props.active) return
      if (result.state !== "ok")
        return setState({ error: language.t("orchestra.atlas.impact.unavailable"), reason: result.reason })
      retained.set(result.resultId, result)
      setState({
        result,
        selected: "",
        limit: 40,
        filter: "all",
        search: "",
        detail: "reason",
        missingResult: false,
        intent: undefined,
      })
      props.onRead(result.manifests.base)
      props.onRead(result.manifests.head)
      if (result.hostManifest) props.onRead(result.hostManifest)
      atlas.setQuery({ base: input.base, head: input.head, impactScope: input.scope, comparison: result.resultId })
    } catch (error) {
      if (controller.signal.aborted) return
      console.error("Atlas revision comparison failed", error)
      setState("error", language.t("orchestra.atlas.impact.failed"))
    } finally {
      if (request.controller === controller) setState("loading", false)
    }
  }

  function source(inclusion: AtlasImpactInclusion) {
    const result = state.result!
    const factVersion = inclusion.witness.kind === "fact" ? inclusion.witness.version : undefined
    const factPath =
      factVersion && /^[0-9a-f]{3,}$/.test(factVersion)
        ? `.atlas/cas/${factVersion.slice(0, 2)}/${factVersion}`
        : undefined
    const codePath =
      inclusion.subjectKind === "code" &&
      result.nodes.some((node) => node.id === inclusion.subjectRef && node.kind === "file")
        ? inclusion.subjectRef
        : undefined
    const path = inclusion.witness.kind === "composition" ? undefined : (factPath ?? codePath)
    props.onOpenSource({
      id: path ? inclusion.subjectRef : inclusion.manifestId,
      label: path ?? inclusion.manifestId,
      path,
      kind: path ? (inclusion.subjectKind === "code" ? "code" : "knowledge") : "manifest",
      revision: result.revisions[inclusion.revisionSide],
      manifestId: inclusion.manifestId,
    })
  }

  function inspect(kind: AtlasImpactInclusion["subjectKind"], id: string, detail: "reason" | "diff") {
    const selected = `${kind}:${id}`
    setState({
      selected,
      detail,
      filter: "all",
      search: "",
      limit: Math.max(40, groups().findIndex((group) => group.id === selected) + 1),
    })
    queueMicrotask(() =>
      focus.heading?.focus({ preventScroll: (focus.heading?.closest(".ati-layout")?.clientWidth ?? 0) > 900 }),
    )
  }

  return (
    <section class="atlas-v2 atn-page ati-page" data-atlas-v2="impact-workspace" hidden={!props.active}>
      <header class="atn-header">
        <div>
          <span class="atw-eyebrow">{language.t("orchestra.atlas.impact.eyebrow")}</span>
          <h1>{language.t("orchestra.atlas.impact.title")}</h1>
          <p>{language.t("orchestra.atlas.impact.description")}</p>
        </div>
        <span class="atn-header-mark">
          <Icon name="branch" />
        </span>
      </header>
      <form
        class="ati-form"
        onSubmit={(event) => {
          event.preventDefault()
          void run()
        }}
      >
        <label class="atv-field">
          <span>{language.t("orchestra.atlas.impact.base")}</span>
          <input
            value={state.base}
            dir="ltr"
            disabled={state.loading}
            placeholder={language.t("orchestra.atlas.impact.basePlaceholder")}
            onInput={(event) => setState("base", event.currentTarget.value)}
          />
        </label>
        <Icon name="arrow" />
        <label class="atv-field">
          <span>{language.t("orchestra.atlas.impact.head")}</span>
          <input
            value={state.head}
            dir="ltr"
            disabled={state.loading}
            onInput={(event) => setState("head", event.currentTarget.value)}
          />
        </label>
        <label class="atv-field ati-scope">
          <span>{language.t("orchestra.atlas.impact.scope")}</span>
          <input
            aria-label={language.t("orchestra.atlas.impact.scope")}
            value={state.scope}
            dir="ltr"
            disabled={state.loading}
            list="atlas-impact-scopes"
            onInput={(event) => setState("scope", event.currentTarget.value)}
          />
          <Show when={state.scope.trim()}>
            <span class="ati-scope-summary" data-impact-scope-summary><AtlasPathSummary value={state.scope} /></span>
          </Show>
          <datalist id="atlas-impact-scopes">
            <For
              each={[...props.workspace.nodes.keys()]
                .filter((id) => id.toLowerCase().includes(state.scope.toLowerCase()))
                .slice(0, 80)}
            >
              {(id) => <option value={id} />}
            </For>
          </datalist>
        </label>
        <Btn
          primary
          icon="relations"
          label={language.t(state.loading ? "orchestra.atlas.impact.running" : "orchestra.atlas.impact.compare")}
          disabled={state.loading || !state.base.trim() || !state.head.trim() || !state.scope.trim()}
          onClick={() => void run()}
        />
      </form>
      <details class="ati-input-identities">
        <summary>{language.t("orchestra.atlas.impact.inputDetails")}</summary>
        <p>{language.t("orchestra.atlas.impact.inputNote")}</p>
        <dl>
          <div><dt>{language.t("orchestra.atlas.impact.base")}</dt><dd><AtlasIdentityValue label={language.t("orchestra.atlas.impact.base")} value={state.base} /></dd></div>
          <div><dt>{language.t("orchestra.atlas.impact.head")}</dt><dd><AtlasIdentityValue label={language.t("orchestra.atlas.impact.head")} value={state.head} /></dd></div>
          <div><dt>{language.t("orchestra.atlas.impact.scope")}</dt><dd><AtlasIdentityValue label={language.t("orchestra.atlas.impact.scope")} value={state.scope} sourcePath /></dd></div>
        </dl>
      </details>
      <p class="atn-muted ati-scope-note">{language.t("orchestra.atlas.impact.scopeNote")}</p>
      <Show when={state.loading}>
        <div class="ati-progress" role="status">
          <span class="atv-status-dot" />
          <div>
            <strong>{language.t("orchestra.atlas.impact.preparingRevisions")}</strong>
            <p>{language.t("orchestra.atlas.impact.progressNote")}</p>
          </div>
          <Btn
            label={language.t("orchestra.atlas.query.cancel")}
            onClick={() => {
              request.controller?.abort()
              setState({ loading: false, cancelled: true })
            }}
          />
        </div>
      </Show>
      <Show when={state.cancelled}>
        <p class="atn-origin-note" role="status">
          {language.t("orchestra.atlas.impact.cancelled")}
        </p>
      </Show>
      <Show when={state.missingResult}>
        <p class="atn-origin-note" role="status">
          {language.t("orchestra.atlas.impact.resultUnavailable")}
        </p>
      </Show>
      <Show when={state.error}>
        <div class="ati-error" role="alert">
          <p dir="auto">{state.error}</p>
          <Show when={state.reason}>
            <details>
              <summary>{language.t("orchestra.atlas.host.reason")}</summary>
              <code dir="auto">{state.reason}</code>
            </details>
          </Show>
        </div>
      </Show>
      <Show when={state.result}>
        {(result) => (
          <>
            <Show when={state.base !== props.route.query.base || state.head !== props.route.query.head || state.scope !== props.route.query.impactScope}>
              <p class="atn-origin-note" role="status" data-atlas-comparison-unexecuted>
                {language.t("orchestra.atlas.impact.editedResult")}
              </p>
            </Show>
            <header class="ati-result-head">
              <div>
                <span class="atw-eyebrow">{language.t("orchestra.atlas.impact.result")}</span>
                <div class="ati-revisions">
                  <code dir="ltr" title={result().revisions.base}>{result().revisions.base.slice(0, 10)}</code>
                  <Icon name="arrow" />
                  <code dir="ltr" title={result().revisions.head}>{result().revisions.head.slice(0, 10)}</code>
                </div>
                <p class="atn-muted" data-atlas-comparison-result-scope>
                  {language.t("orchestra.atlas.impact.scope")}: <code dir="ltr">{props.route.query.impactScope ?? "."}</code>
                </p>
              </div>
              <div class="ati-summary-group">
                <p class="ati-known-totals">{language.t("orchestra.atlas.impact.knownTotals")}</p>
                <div class="ati-summary">
                  <span>
                    <strong>{result().delta.changedUnits.length}</strong>
                    {language.t("orchestra.atlas.impact.changed")}
                  </span>
                  <span>
                    <strong>{result().delta.removedUnits.length}</strong>
                    {language.t("orchestra.atlas.impact.removed")}
                  </span>
                  <span>
                    <strong>
                      {
                        new Set(
                          result()
                            .inclusions.filter((entry) => entry.cause === "reverse-dependency")
                            .map((entry) => entry.subjectRef),
                        ).size
                      }
                    </strong>
                    {language.t("orchestra.atlas.impact.consumers")}
                  </span>
                </div>
                <Show when={result().coverage.comparison.classification !== "complete"}>
                  <p class="ati-coverage-consequence" data-atlas-impact-coverage>
                    <strong>{language.t(`orchestra.atlas.v2.coverage.${result().coverage.comparison.classification}`)}</strong>
                    <span>{language.t("orchestra.atlas.impact.incompleteTotals")}</span>
                  </p>
                </Show>
              </div>
              <Btn
                icon="download"
                label={language.t("orchestra.atlas.query.export")}
                onClick={() => {
                  try {
                    exportNarrative(
                      "comparison",
                      state.intent ? { ...result(), declaredIntent: state.intent } : result(),
                    )
                  } catch (error) {
                    console.error("Atlas comparison export failed", error)
                    setState("error", language.t("orchestra.atlas.query.exportFailed"))
                  }
                }}
              />
            </header>
            <details class="ati-captured-identities">
              <summary>{language.t("orchestra.atlas.impact.capturedDetails")}</summary>
              <dl>
                <For each={["base", "head"] as const}>
                  {(side) => <div><dt>{language.t(`orchestra.atlas.impact.${side}`)}</dt><dd>
                    <AtlasIdentityValue label={language.t(`orchestra.atlas.impact.${side}`)} value={result().revisions[side]} />
                  </dd></div>}
                </For>
              </dl>
            </details>
            <details class="ati-coverage">
              <summary>
                <span class="atv-status-dot" data-coverage={result().coverage.comparison.classification} />
                <strong>
                  {language.t(`orchestra.atlas.v2.coverage.${result().coverage.comparison.classification}`)}
                </strong>
                <span>{language.t("orchestra.atlas.impact.coverageNote")}</span>
                <Icon name="chev" />
              </summary>
              <div class="ati-coverage-sides">
                <For each={["base", "head"] as const}>
                  {(side) => (
                    <section>
                      <h3>{language.t(`orchestra.atlas.impact.${side}`)}</h3>
                      <code>{result().revisions[side]}</code>
                      <p>
                        {language.t("orchestra.atlas.workspace.universe", {
                          files: result().coverage[side].extraction.trackedFiles,
                        })}
                      </p>
                      <p>
                        {language.t("orchestra.atlas.workspace.extraction", {
                          indexed: result().coverage[side].extraction.indexedFiles,
                          unindexed: result().coverage[side].extraction.unindexedFiles,
                          unresolved:
                            result().coverage[side].extraction.unresolvedReferences +
                            result().coverage[side].extraction.dynamicReferences +
                            result().coverage[side].extraction.unmappedReferences,
                        })}
                      </p>
                      <p>
                        {language.t("orchestra.atlas.impact.traversalSummary", {
                          count: result().coverage[side].traversal.reached,
                        })}
                      </p>
                      <Btn
                        label={language.t("orchestra.atlas.v2.read.manifest")}
                        onClick={() =>
                          props.onOpenSource({
                            id: result().manifests[side].manifestId,
                            label: result().manifests[side].manifestId,
                            kind: "manifest",
                            manifestId: result().manifests[side].manifestId,
                          })
                        }
                      />
                    </section>
                  )}
                </For>
              </div>
              <p>{language.t("orchestra.atlas.impact.coverageLimits")}</p>
              <p>{language.t("orchestra.atlas.impact.primitiveCoverage", { value: result().primitiveCoverage })}</p>
              <p>
                {language.t("orchestra.atlas.impact.diffSummary", {
                  returned: result().diffPresentation.returnedFiles,
                  total: result().diffPresentation.totalFiles,
                  files: result().diffPresentation.maxFiles,
                  kib: result().diffPresentation.maxBytes / 1024,
                })}
              </p>
              <ul>
                <For each={result().limitations}>
                  {(limit) => (
                    <li>
                      <code>{limit}</code>
                    </li>
                  )}
                </For>
              </ul>
            </details>
            <ImpactHistoryReads report={result()} onOpenSource={props.onOpenSource} />
            <AtlasChangeIntent
              report={result()}
              association={state.intent}
              onOpenSource={props.onOpenSource}
              onInspect={inspect}
              onAssociation={(intent) => {
                setState("intent", intent)
                if (intent) retainedIntent.set(intent.resultId, intent)
                else retainedIntent.delete(result().resultId)
              }}
            />
            <div class="ati-toolbar">
              <label class="atv-field">
                <span>{language.t("orchestra.atlas.impact.filter")}</span>
                <select
                  aria-label={language.t("orchestra.atlas.impact.filter")}
                  value={state.filter}
                  onChange={(event) => setState({ filter: event.currentTarget.value, selected: "", limit: 40 })}
                >
                  <option value="all">{language.t("orchestra.atlas.impact.allCauses")}</option>
                  <For each={CAUSES}>
                    {(cause) => <option value={cause}>{language.t(`orchestra.atlas.impact.cause.${cause}`)}</option>}
                  </For>
                </select>
              </label>
              <label class="atv-field">
                <span>{language.t("orchestra.atlas.impact.search")}</span>
                <input
                  value={state.search}
                  dir="auto"
                  onInput={(event) =>
                    setState({ search: event.currentTarget.value, selected: "", detail: "reason", limit: 40 })
                  }
                />
              </label>
              <span role="status">
                {language.t("orchestra.atlas.impact.showing", {
                  shown: Math.min(state.limit, shown().length),
                  total: groups().length,
                })}
              </span>
            </div>
            <p class="atn-muted ati-scope-note">{language.t("orchestra.atlas.impact.filterNote")}</p>
            <div class="ati-layout">
              <div class="ati-results">
                <div role="list" aria-label={language.t("orchestra.atlas.impact.objects")}>
                  <For
                    each={shown().slice(0, state.limit)}
                    fallback={
                      <div role="listitem">
                        <p class="atn-empty" role="status">
                          {language.t(
                            groups().length ? "orchestra.atlas.impact.noMatch" : "orchestra.atlas.impact.empty",
                          )}
                        </p>
                      </div>
                    }
                  >
                    {(group) => (
                      <div role="listitem">
                        <button
                          type="button"
                          class="ati-row"
                          aria-current={selected()?.id === group.id ? "true" : undefined}
                          onClick={() => {
                            setState({ selected: group.id, detail: "reason" })
                            queueMicrotask(() =>
                              focus.heading?.focus({
                                preventScroll: (focus.heading?.closest(".ati-layout")?.clientWidth ?? 0) > 900,
                              }),
                            )
                          }}
                        >
                          <Icon
                            name={
                              (
                                {
                                  code: "code",
                                  fact: "fact",
                                  "own-pack": "stack",
                                  "memory-record": "memory",
                                  session: "chat",
                                } as const
                              )[group.kind]
                            }
                          />
                          <span>
                            <strong dir="auto" title={subjectLabel(group.kind, group.ref)}>{subjectLabel(group.kind, group.ref)}</strong>
                            <code dir="ltr" title={group.ref}>{group.ref}</code>
                            <Show when={group.kind !== "code" && group.kind !== "fact"}>
                              <small>{language.t(`orchestra.atlas.impact.kind.${group.kind}`)}</small>
                            </Show>
                            <small>
                              {[
                                ...new Set(
                                  group.inclusions.map((inclusion) =>
                                    language.t(`orchestra.atlas.impact.cause.${inclusion.cause}`),
                                  ),
                                ),
                              ].join(" · ")}
                            </small>
                          </span>
                          <Icon name="chev" />
                        </button>
                      </div>
                    )}
                  </For>
                </div>
                <Show when={shown().length > state.limit}>
                  <Btn
                    label={language.t("orchestra.atlas.impact.more")}
                    onClick={() => setState("limit", state.limit + 40)}
                  />
                </Show>
              </div>
              <Show when={selected()}>
                {(group) => (
                  <aside class="ati-detail" aria-label={language.t("orchestra.atlas.impact.explanation")}>
                    <header>
                      <span class="atw-eyebrow">{language.t("orchestra.atlas.impact.whyIncluded")}</span>
                      <h2
                        ref={(element) => {
                          focus.heading = element
                        }}
                        tabIndex={-1}
                      >
                        {subjectLabel(group().kind, group().ref)}
                      </h2>
                      <details class="ati-record-identities" data-impact-object-identity>
                        <summary>{language.t("orchestra.atlas.v2.identity.reference")}</summary>
                        <AtlasIdentityValue label={language.t("orchestra.atlas.impact.sourceReference")} value={group().ref} sourcePath={group().kind === "code"} />
                      </details>
                      <Show when={group().kind !== "code" && group().kind !== "fact"}>
                        <span class="ati-object-kind">{language.t(`orchestra.atlas.impact.kind.${group().kind}`)}</span>
                      </Show>
                      <Show when={node() && !node()!.head}>
                        <p class="ati-removed">
                          <Icon name="minus" />
                          {language.t("orchestra.atlas.impact.removedInHead")}
                        </p>
                      </Show>
                      <Show when={group().kind === "code"}>
                        <button
                          type="button"
                          class="mx-btn"
                          disabled={objectLocation(group().ref) !== "available"}
                          aria-describedby={objectLocation(group().ref) !== "available" ? locationReasonId : undefined}
                          onClick={() => {
                            if (objectLocation(group().ref) === "available") props.onSelect(group().ref)
                          }}
                        >
                          <Icon name="eye" />
                          {language.t("orchestra.atlas.narrative.inspect")}
                        </button>
                        <Show when={objectLocation(group().ref) !== "available"}>
                          <p class="atv-note" id={locationReasonId} data-atlas-location-unavailable={objectLocation(group().ref)}>
                            {language.t(objectLocation(group().ref) === "missing-object"
                              ? "orchestra.atlas.workspace.mapObjectMissing" : "orchestra.atlas.workspace.mapReadingMismatch")}
                          </p>
                        </Show>
                      </Show>
                    </header>
                    <nav class="ati-detail-tabs" aria-label={language.t("orchestra.atlas.impact.detailTabs")}>
                      <button
                        type="button"
                        aria-current={state.detail === "reason" ? "page" : undefined}
                        onClick={() => setState("detail", "reason")}
                      >
                        {language.t("orchestra.atlas.impact.evidence")}
                      </button>
                      <Show when={group().kind === "code" || group().kind === "fact"}>
                        <button
                          type="button"
                          aria-current={state.detail === "diff" ? "page" : undefined}
                          disabled={!diff()}
                          onClick={() => setState("detail", "diff")}
                        >
                          {language.t("orchestra.atlas.impact.diff")}
                        </button>
                      </Show>
                    </nav>
                    <Show
                      when={state.detail === "diff" && diff()}
                      fallback={
                        <For each={group().inclusions}>
                          {(inclusion) => (
                            <section class="ati-witness">
                              <div class="ati-witness-label">
                                <strong>{language.t(`orchestra.atlas.impact.cause.${inclusion.cause}`)}</strong>
                                <span>{language.t(`orchestra.atlas.impact.${inclusion.revisionSide}`)}</span>
                              </div>
                              <code class="ati-witness-revision">
                                {result().revisions[inclusion.revisionSide].slice(0, 12)}
                              </code>
                              <Switch>
                                <Match
                                  when={
                                    inclusion.witness.kind !== "orientation" &&
                                    inclusion.witness.kind !== "delivery" &&
                                    inclusion.witness
                                  }
                                >
                                  {(witness) => (
                                    <ImpactRevisionWitness
                                      witness={witness()}
                                      report={result()}
                                      revisionSide={inclusion.revisionSide}
                                    />
                                  )}
                                </Match>
                                <Match
                                  when={
                                    (inclusion.witness.kind === "orientation" ||
                                      inclusion.witness.kind === "delivery") &&
                                    inclusion.witness
                                  }
                                >
                                  {(witness) => (
                                    <ImpactHistoryWitness
                                      witness={witness()}
                                      report={result()}
                                      onOpenSource={props.onOpenSource}
                                      onOpenOperation={props.onOpenOperation}
                                      onInspect={(entry) => inspect(entry.subjectKind, entry.subjectRef, "reason")}
                                    />
                                  )}
                                </Match>
                              </Switch>
                              <Show
                                when={inclusion.witness.kind !== "orientation" && inclusion.witness.kind !== "delivery"}
                              >
                                <Btn
                                  label={language.t("orchestra.atlas.narrative.source")}
                                  icon="external"
                                  onClick={() => source(inclusion)}
                                />
                              </Show>
                              <details class="ati-witness-identity">
                                <summary>{language.t("orchestra.atlas.narrative.origin")}</summary>
                                <code>{inclusion.manifestId}</code>
                                <code>{inclusion.coverageRef}</code>
                              </details>
                            </section>
                          )}
                        </For>
                      }
                    >
                      {(patch) => (
                        <div class="ati-diff">
                          <Show when={patch().binary}>
                            <p>{language.t("orchestra.atlas.impact.binary")}</p>
                          </Show>
                          <Show when={patch().truncated}>
                            <p class="atn-origin-note">{language.t("orchestra.atlas.impact.diffTruncated")}</p>
                          </Show>
                          <pre dir="ltr" tabindex="0">{patch().patch}</pre>
                        </div>
                      )}
                    </Show>
                  </aside>
                )}
              </Show>
            </div>
          </>
        )}
      </Show>
    </section>
  )
}
