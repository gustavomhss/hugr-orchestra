import { createEffect, createMemo, For, on, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import type { AtlasImpactInclusion, AtlasImpactReport } from "@orchestra/schema/atlas-impact"
import { readFileContent } from "@/context/file/read"
import { useLanguage } from "@/context/language"
import { useSDK } from "@/context/sdk"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { associateChangeIntent, CHANGE_INTENT_PATH } from "./change-intent-data"
import type { ChangeIntentAssociation } from "./change-intent-data"
import type { AtlasSourceReference } from "./types"
import "./change-intent.css"

export function AtlasChangeIntent(props: {
  report: AtlasImpactReport
  association?: ChangeIntentAssociation
  onAssociation: (association: ChangeIntentAssociation | undefined) => void
  onInspect: (kind: AtlasImpactInclusion["subjectKind"], id: string, detail: "reason" | "diff") => void
  onOpenSource: (source: AtlasSourceReference) => void
}) {
  const sdk = useSDK()
  const language = useLanguage()
  const [state, setState] = createStore({ loading: false, error: false, limits: {} as Record<string, number> })
  const request = { generation: 0 }
  onCleanup(() => request.generation++)
  createEffect(
    on(
      () => props.report.resultId,
      () => {
        request.generation++
        setState({ loading: false, error: false, limits: {} })
      },
    ),
  )
  const current = () => (props.association?.resultId === props.report.resultId ? props.association : undefined)
  const workPackages = createMemo(() => {
    const association = current()
    if (!association) return []
    return association.declaration.workPackages
      .map((wp) => ({ ...wp, objects: association.workPackages.find((item) => item.id === wp.id)?.objects ?? [] }))
      .sort((left, right) => Number(right.objects.length > 0) - Number(left.objects.length > 0))
  })

  async function associate() {
    if (state.loading) return
    const generation = ++request.generation
    const report = props.report
    setState({ loading: true, error: false })
    try {
      const file = await readFileContent(sdk(), CHANGE_INTENT_PATH)
      if (!file || file.type !== "text") throw new Error("campaign-declaration-unavailable")
      const association = await associateChangeIntent(file.content, report)
      if (!association) throw new Error("campaign-declaration-invalid")
      if (generation !== request.generation || props.report.resultId !== association.resultId) return
      props.onAssociation(association)
    } catch (error) {
      if (generation !== request.generation) return
      console.error("Atlas campaign association failed", error)
      setState("error", true)
    } finally {
      if (generation === request.generation) setState("loading", false)
    }
  }

  function openDeclaration() {
    const association = current()
    if (!association) return
    props.onOpenSource({
      id: association.source.textDigest,
      label: association.source.path,
      path: association.source.path,
      kind: "code",
    })
  }

  return (
    <section class="ati-intent" data-atlas-v2="change-intent" aria-busy={state.loading}>
      <header>
        <div>
          <span class="atw-eyebrow">{language.t("orchestra.atlas.impact.intentTitle")}</span>
          <h2 dir="auto">{current()?.declaration.title ?? language.t("orchestra.atlas.impact.associateIntent")}</h2>
          <p>{language.t("orchestra.atlas.impact.intentDescription")}</p>
        </div>
        <Show when={!current()}>
          <Btn
            icon="link"
            label={language.t(
              state.loading ? "orchestra.atlas.v2.read.loading" : "orchestra.atlas.impact.associateIntent",
            )}
            disabled={state.loading}
            onClick={() => void associate()}
          />
        </Show>
        <Show when={current()}>
          <Btn
            label={language.t("orchestra.atlas.impact.clearIntent")}
            onClick={() => props.onAssociation(undefined)}
          />
        </Show>
      </header>
      <Show when={state.error}>
        <p class="ati-intent-error" role="alert">
          {language.t("orchestra.atlas.impact.intentUnavailable")}
        </p>
      </Show>
      <Show when={current()}>
        {(association) => (
          <details class="ati-intent-declaration">
            <summary>
              {language.t("orchestra.atlas.impact.intentOrigin")}
              <code dir="ltr">{association().declaration.contractRevision}</code>
              <Icon name="chev" />
            </summary>
            <div class="ati-intent-source">
              <Icon name="fact" />
              <div>
                <strong>{language.t("orchestra.atlas.impact.intentOrigin")}</strong>
                <code dir="ltr">{association().source.path}</code>
                <details>
                  <summary>{language.t("orchestra.atlas.narrative.origin")}</summary>
                  <code dir="ltr">{association().source.digestAlgorithm}</code>
                  <code dir="ltr">{association().source.textDigest}</code>
                </details>
              </div>
              <Btn
                icon="external"
                label={language.t("orchestra.atlas.impact.intentSource")}
                onClick={openDeclaration}
              />
            </div>
            <p class="ati-intent-purpose" dir="auto">{association().declaration.purpose}</p>
            <div class="ati-intent-packages">
              <For each={workPackages()}>
                {(wp) => (
                  <details>
                    <summary>
                      <span>
                        <code dir="ltr">{wp.id}</code>
                        <strong dir="auto">{wp.title}</strong>
                      </span>
                      <small>
                        {language.t("orchestra.atlas.impact.intentObjectCount", { count: wp.objects.length })}
                      </small>
                      <Icon name="chev" />
                    </summary>
                    <div class="ati-intent-package-body">
                      <p dir="auto">{wp.intent}</p>
                      <Show when={wp.objects.length}>
                        <ul>
                          <For each={wp.objects.slice(0, state.limits[wp.id] ?? 20)}>
                            {(object) => (
                              <li data-impact-intent-kind={object.kind} data-impact-intent-id={object.id}>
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
                                    )[object.kind]
                                  }
                                />
                                <div>
                                  <small>{language.t(`orchestra.atlas.impact.kind.${object.kind}`)}</small>
                                  <code dir="ltr">{object.path}</code>
                                  <Show when={object.id !== object.path}>
                                    <small>
                                      {props.report.orientations?.find((entry) => entry.id === object.id)?.nativeId ??
                                        object.id}
                                    </small>
                                  </Show>
                                </div>
                                <Btn
                                  label={language.t("orchestra.atlas.impact.evidence")}
                                  onClick={() => props.onInspect(object.kind, object.id, "reason")}
                                />
                                <Show
                                  when={
                                    (object.kind === "code" || object.kind === "fact") &&
                                    props.report.diffs.some((diff) => diff.path === object.path)
                                  }
                                >
                                  <Btn
                                    label={language.t("orchestra.atlas.impact.diff")}
                                    onClick={() => props.onInspect("code", object.path, "diff")}
                                  />
                                </Show>
                              </li>
                            )}
                          </For>
                        </ul>
                      </Show>
                      <Show when={wp.objects.length > (state.limits[wp.id] ?? 20)}>
                        <Btn
                          label={language.t("orchestra.atlas.impact.more")}
                          onClick={() => setState("limits", wp.id, (state.limits[wp.id] ?? 20) + 20)}
                        />
                      </Show>
                      <nav aria-label={language.t("orchestra.atlas.narrative.origin")}>
                        <For each={wp.references}>
                          {(reference) => (
                            <Btn
                              icon="external"
                              label={reference.label}
                              onClick={() =>
                                props.onOpenSource({
                                  id: reference.id,
                                  label: reference.label,
                                  path: reference.path,
                                  revision: reference.revision ?? undefined,
                                  kind: "code",
                                })
                              }
                            />
                          )}
                        </For>
                      </nav>
                    </div>
                  </details>
                )}
              </For>
            </div>
            <footer>
              <p>{language.t("orchestra.atlas.impact.intentValidation")}</p>
              <nav aria-label={language.t("orchestra.atlas.impact.intentSource")}>
                <For each={association().declaration.references}>
                  {(reference) => (
                    <Btn
                      icon="external"
                      label={reference.label}
                      onClick={() =>
                        props.onOpenSource({
                          id: reference.id,
                          label: reference.label,
                          path: reference.path,
                          revision: reference.revision ?? undefined,
                          kind: "code",
                        })
                      }
                    />
                  )}
                </For>
              </nav>
            </footer>
          </details>
        )}
      </Show>
    </section>
  )
}
