import { createEffect, createUniqueId, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "../../../../context/language"
import { Icon } from "../kit/chips"
import { Btn } from "../kit/controls"
import { ExplorerNodeCard } from "./explorer"
import { FactList, ReadContext } from "./read-context"
import type { AtlasReadAnswerProps, AtlasReadMode } from "./types"
import "./atlas-v2.css"

const MODES: readonly AtlasReadMode[] = ["facts", "briefing", "dependents", "verify"]
const VERIFY_KINDS = ["dependency", "count", "definition", "negation"] as const
const LABELS = {
  facts: "orchestra.atlas.v2.queries.facts",
  briefing: "orchestra.atlas.v2.queries.briefing",
  dependents: "orchestra.atlas.v2.queries.dependents",
  verify: "orchestra.atlas.v2.queries.verify",
} as const

export function AtlasReadAnswer(props: AtlasReadAnswerProps) {
  const language = useLanguage()
  const formId = `atlas-query-${createUniqueId()}`
  const [view, setView] = createStore({ editing: false })
  let modeField: HTMLSelectElement | undefined
  let resultHeading: HTMLHeadingElement | undefined
  let focusAfterRead = false
  const location = (id: string) => props.objectLocation?.(id) ?? "incompatible-reading"
  const editor = () => {
    const result = props.result
    return (
      !result ||
      view.editing ||
      props.status !== "ready" ||
      props.query.mode !== result.mode ||
      props.query.scopeId !== result.scope.id ||
      props.query.text !== (result.inputText ?? result.question ?? "")
    )
  }
  createEffect(() => {
    if (!props.result) return
    setView("editing", false)
    if (focusAfterRead) {
      focusAfterRead = false
      queueMicrotask(() => resultHeading?.focus({ preventScroll: true }))
    }
  })
  const canRun = () =>
    props.status !== "loading" &&
    !!props.scopes.find((scope) => scope.id === props.query.scopeId) &&
    props.availableModes.includes(props.query.mode) &&
    (props.query.mode !== "verify" ||
      (props.query.scopeId !== "." && !!props.query.text.trim() &&
        (props.verification?.kind !== "count" ||
          (Number.isSafeInteger(props.verification.min) && props.verification.min! >= 0)))) &&
    (props.query.mode !== "dependents" ||
      props.maxDepth == null ||
      (Number.isSafeInteger(props.maxDepth) && props.maxDepth >= 0))

  return (
    <div class="atlas-v2 atv-query-page" classList={{ "has-result": !!props.result }} data-atlas-v2="read-answer">
      <Show when={editor()}>
        <header class="atv-page-head">
          <div class="atv-page-heading">
            <div class="atv-title-line">
              <span class="atv-page-icon">
                <Icon name="search" />
              </span>
              <div>
                <Show when={!props.result}>
                  <span class="atv-eyebrow">{language.t("orchestra.atlas.v2.queries.deterministic")}</span>
                </Show>
                <h1>{language.t("orchestra.atlas.v2.queries")}</h1>
              </div>
            </div>
            <Show when={!props.result}>
              <p class="atv-page-description">{language.t("orchestra.atlas.v2.queries.description")}</p>
            </Show>
          </div>
        </header>
      </Show>

      <Show when={!editor() && props.result}>
        {(result) => (
          <section class="atv-query-recap" aria-label={language.t("orchestra.atlas.v2.queries.executed")}>
            <div class="atv-query-recap-content">
              <span class="atv-eyebrow">{language.t("orchestra.atlas.v2.queries.executed")}</span>
              <div class="atv-query-recap-title">
                <strong>{language.t(LABELS[result().mode])}</strong>
                <span aria-hidden="true">·</span>
                <span title={result().scope.path || result().scope.id}>{result().scope.title}</span>
              </div>
              <Show when={result().question}>
                <details class="atq-question-details">
                  <summary>{language.t("orchestra.atlas.query.question")}</summary>
                  <p>{result().question}</p>
                </details>
              </Show>
            </div>
            <Btn
              label={language.t("orchestra.atlas.v2.queries.edit")}
              onClick={() => {
                setView("editing", true)
                queueMicrotask(() => modeField?.focus({ preventScroll: true }))
              }}
            />
          </section>
        )}
      </Show>
      <Show when={editor()}>
        <form
          class="atv-query-composer"
          onSubmit={(event) => {
            event.preventDefault()
            if (!canRun()) return
            focusAfterRead = true
            props.onRun()
          }}
        >
          <div class="atv-query-fields">
            <div class="atv-field">
              <label for={`${formId}-mode`}>{language.t("orchestra.atlas.v2.queries.mode")}</label>
              <select
                id={`${formId}-mode`}
                ref={modeField}
                value={props.query.mode}
                disabled={props.status === "loading"}
                onChange={(event) => {
                  const mode = MODES.find((value) => value === event.currentTarget.value)
                  if (mode) props.onChangeQuery({ mode })
                }}
              >
                <For each={MODES}>
                  {(mode) => (
                    <option value={mode} disabled={!props.availableModes.includes(mode)}>
                      {language.t(LABELS[mode])}
                    </option>
                  )}
                </For>
              </select>
            </div>
            <div class="atv-field atv-query-scope">
              <label for={`${formId}-scope`}>{language.t("orchestra.atlas.v2.queries.scope")}</label>
              <select
                id={`${formId}-scope`}
                value={props.query.scopeId}
                disabled={props.status === "loading" || !props.scopes.length}
                onChange={(event) => props.onChangeQuery({ scopeId: event.currentTarget.value })}
              >
                <Show when={!props.scopes.length}>
                  <option value="">{language.t("orchestra.atlas.v2.queries.noScopes")}</option>
                </Show>
                <For each={props.scopes}>
                  {(scope) => <option value={scope.id}>{scope.path || scope.title}</option>}
                </For>
              </select>
            </div>
            <Btn
              type="submit"
              primary
              icon={props.status === "loading" ? "clock" : "arrow"}
              label={language.t(
                props.status === "loading" ? "orchestra.atlas.v2.queries.running" : "orchestra.atlas.v2.queries.run",
              )}
              disabled={!canRun()}
            />
          </div>
          <Show when={props.query.mode === "facts" || props.query.mode === "verify"}>
            <div class="atv-field atv-query-text">
              <label for={`${formId}-text`}>
                {language.t(
                  props.query.mode === "facts"
                    ? "orchestra.atlas.v2.queries.filterText"
                    : "orchestra.atlas.query.target",
                )}
              </label>
              <input
                id={`${formId}-text`}
                type="text"
                value={props.query.text}
                placeholder={language.t(
                  props.query.mode === "facts"
                    ? "orchestra.atlas.v2.queries.filterPlaceholder"
                    : "orchestra.atlas.query.targetPlaceholder",
                )}
                disabled={props.status === "loading"}
                onInput={(event) => props.onChangeQuery({ text: event.currentTarget.value })}
              />
            </div>
          </Show>
          <Show when={props.query.mode === "verify" && props.verification}>
            {(verification) => (
              <div class="atq-verification-fields">
                <label class="atv-field">
                  <span>{language.t("orchestra.atlas.query.verificationKind")}</span>
                  <select
                    value={verification().kind}
                    disabled={props.status === "loading"}
                    onChange={(event) => {
                      const kind = VERIFY_KINDS.find((value) => value === event.currentTarget.value)
                      if (!kind) return
                      props.onChangeVerification?.({
                        kind,
                        target: props.query.text,
                        ...(kind === "count" ? { min: 1, exact: false } : {}),
                      })
                    }}
                  >
                    <option value="dependency">{language.t("orchestra.atlas.query.kind.dependency")}</option>
                    <option value="definition">{language.t("orchestra.atlas.query.kind.definition")}</option>
                    <option value="count">{language.t("orchestra.atlas.query.kind.count")}</option>
                    <option value="negation">{language.t("orchestra.atlas.query.kind.negation")}</option>
                  </select>
                </label>
                <Show when={verification().kind === "count"}>
                  <label class="atv-field">
                    <span>{language.t("orchestra.atlas.query.minimum")}</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={verification().min ?? 1}
                      disabled={props.status === "loading"}
                      onInput={(event) =>
                        props.onChangeVerification?.({ ...verification(), min: Number(event.currentTarget.value) })
                      }
                    />
                  </label>
                  <label class="atq-check">
                    <input
                      type="checkbox"
                      checked={verification().exact === true}
                      disabled={props.status === "loading"}
                      onChange={(event) =>
                        props.onChangeVerification?.({ ...verification(), exact: event.currentTarget.checked })
                      }
                    />
                    <span>{language.t("orchestra.atlas.query.exact")}</span>
                  </label>
                </Show>
                <Show when={verification().kind === "count" || verification().kind === "negation"}>
                  <label class="atv-field">
                    <span>{language.t("orchestra.atlas.query.world")}</span>
                    <input
                      value={verification().world ?? ""}
                      placeholder={language.t("orchestra.atlas.query.worldPlaceholder")}
                      disabled={props.status === "loading"}
                      onInput={(event) =>
                        props.onChangeVerification?.({
                          ...verification(),
                          world: event.currentTarget.value || undefined,
                        })
                      }
                    />
                  </label>
                </Show>
              </div>
            )}
          </Show>
          <Show when={props.query.mode === "verify" && props.query.scopeId === "."}><p class="atw-note" role="status">{language.t("orchestra.atlas.query.verifyScope")}</p></Show>
          <Show when={props.query.mode === "dependents" && props.onChangeDepth}>
            <label class="atv-field atq-depth">
              <span>{language.t("orchestra.atlas.query.depth")}</span>
              <select
                disabled={props.status === "loading"}
                value={props.maxDepth ?? "all"}
                onChange={(event) =>
                  props.onChangeDepth?.(event.currentTarget.value === "all" ? null : Number(event.currentTarget.value))
                }
              >
                <option value="all">{language.t("orchestra.atlas.query.depthAll")}</option>
                <For each={[1, 2, 3, 5]}>
                  {(value) => (
                    <option value={value}>{language.plural("orchestra.atlas.query.depthValue", value, { count: value })}</option>
                  )}
                </For>
              </select>
            </label>
          </Show>
        </form>
      </Show>

      <Show when={props.status === "idle" && !props.result}>
        <section class="atv-query-start">
          <span class="atv-query-start-icon">
            <Icon name="search" />
          </span>
          <h2>{language.t("orchestra.atlas.v2.queries.idle")}</h2>
          <p>{language.t("orchestra.atlas.v2.queries.idleDescription")}</p>
        </section>
      </Show>
      <Show when={props.status === "loading"}>
        <div class="atv-query-loading" role="status">
          <Icon name="clock" />
          {language.t("orchestra.atlas.v2.read.loading")}
          <Show when={props.onCancel}>
            <Btn label={language.t("orchestra.atlas.query.cancel")} onClick={props.onCancel} />
          </Show>
        </div>
      </Show>
      <Show when={props.status === "error" || props.status === "unavailable"}>
        <div class="atv-query-error" role="alert">
          <Icon name="warning" />
          <div>
            <h2>
              {language.t(
                props.status === "error" ? "orchestra.atlas.v2.read.error" : "orchestra.atlas.v2.queries.unavailable",
              )}
            </h2>
            <Show when={props.error}>
              <p>{props.error}</p>
            </Show>
          </div>
        </div>
      </Show>

      <Show when={props.result}>
        {(result) => (
          <section
            class="atv-answer"
            aria-label={language.t("orchestra.atlas.v2.queries.result")}
            aria-busy={props.status === "loading"}
            data-result-scope={result().scope.id}
          >
            <header class="atv-answer-head">
              <div>
                <Show when={editor()}>
                  <span class="atv-eyebrow">{language.t(LABELS[result().mode])}</span>
                </Show>
                <h2 ref={resultHeading} tabindex="-1">
                  {result().scope.title}
                </h2>
                <details class="atq-scope-details">
                  <summary>{language.t("orchestra.atlas.query.scopeIdentity")}</summary>
                  <code>{result().scope.path || result().scope.id}</code>
                </details>
              </div>
              <Show when={props.onPrepare}>
                <Btn
                  label={language.t("orchestra.atlas.v2.prepare")}
                  icon="stack"
                  ariaLabel={language.t("orchestra.atlas.v2.prepare.for", { name: result().scope.title })}
                  onClick={() => props.onPrepare?.(result().scope.id)}
                />
              </Show>
            </header>
            <Show when={editor() && result().question}>
              <p class="atv-answer-question">{result().question}</p>
            </Show>
            <Show when={result().summary}>
              <p class="atv-answer-summary">{result().summary}</p>
            </Show>
            <Show when={result().read.coverage.classification !== "complete"}>
              <p class="atq-known-results" data-atlas-query-coverage>{language.t("orchestra.atlas.query.knownResults")}</p>
            </Show>
            <Show when={result().verdict}>
              {(verdict) => (
                <div class="atv-answer-verdict" data-verdict={verdict().state}>
                  <Icon
                    name={verdict().state === "supported" ? "checkc" : verdict().state === "refuted" ? "xc" : "info"}
                  />
                  <div>
                    <h3>
                      {language.t(
                        verdict().state === "supported"
                          ? "orchestra.atlas.v2.verdict.supported"
                          : verdict().state === "refuted"
                            ? "orchestra.atlas.v2.verdict.refuted"
                            : "orchestra.atlas.v2.verdict.abstained",
                      )}
                    </h3>
                    <p>{verdict().reason}</p>
                  </div>
                </div>
              )}
            </Show>
            <ReadContext read={result().read} onOpenSource={props.onOpenSource} />
            <div
              class="atv-answer-board"
              classList={{ "has-objects": !!result().objects.length && result().mode !== "dependents" }}
            >
              <Show when={result().mode !== "dependents"}>
                <section class="atv-answer-facts">
                  <div class="atv-section-title">
                    <h3>{language.t("orchestra.atlas.v2.inspector.facts")}</h3>
                    <span>{result().facts.length}</span>
                  </div>
                  <FactList facts={result().facts} onOpen={props.onOpenFact} />
                  <p class="atv-note">{language.t("orchestra.atlas.v2.facts.note")}</p>
                </section>
              </Show>
              <Show when={result().objects.length}>
                <section class="atv-answer-objects">
                  <div class="atv-section-title">
                    <h3>{language.t("orchestra.atlas.v2.queries.related")}</h3>
                    <span>{result().objects.length}</span>
                  </div>
                  <For each={result().objects}>
                    {(node, index) => (
                      <div class="atw-impact-result">
                        <ExplorerNodeCard
                          node={node}
                          disabled={location(node.id) !== "available"}
                          describedBy={location(node.id) !== "available" ? `${formId}-location-${index()}` : undefined}
                          onSelect={(id) => { if (location(id) === "available") props.onSelect(id) }}
                        />
                        <Show when={location(node.id) !== "available"}>
                          <p class="atv-note" id={`${formId}-location-${index()}`} data-atlas-location-unavailable={location(node.id)}>
                            {language.t(location(node.id) === "missing-object"
                              ? "orchestra.atlas.workspace.mapObjectMissing" : "orchestra.atlas.workspace.mapReadingMismatch")}
                          </p>
                        </Show>
                        <Show when={result().paths?.find((item) => item.objectId === node.id)}>
                          {(witness) => (
                            <details class="atw-dependency-path">
                              <summary>{language.t("orchestra.atlas.workspace.dependencyPath")}</summary>
                              <ol>
                                <For each={witness().path}>
                                  {(path) => (
                                    <li>
                                      <code>{path}</code>
                                    </li>
                                  )}
                                </For>
                              </ol>
                            </details>
                          )}
                        </Show>
                      </div>
                    )}
                  </For>
                </section>
              </Show>
            </div>
            <footer class="atv-answer-footer">
              <Icon name="info" />
              <p>{language.t("orchestra.atlas.v2.queries.resultNote")}</p>
            </footer>
          </section>
        )}
      </Show>
    </div>
  )
}
