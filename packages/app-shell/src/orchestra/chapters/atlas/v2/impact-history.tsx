import { For, Show, Switch, Match } from "solid-js"
import type {
  AtlasImpactDelivery,
  AtlasImpactInclusion,
  AtlasImpactOrientation,
  AtlasImpactReport,
  AtlasImpactWitness,
} from "@orchestra/schema/atlas-impact"
import { useLanguage } from "../../../../context/language"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import type { AtlasSourceReference } from "./types"
import { AtlasIdentityValue, AtlasPathSummary } from "./exploration-identity"

function ImpactRecordFields(props: { rows: readonly (readonly [string, string | number | null | undefined])[]; identities?: boolean }) {
  const language = useLanguage()
  return (
    <dl class="ati-record-fields">
      <For each={props.rows}>
        {(row) => (
          <>
            <dt>{row[0]}</dt>
            <dd>
              <Show when={props.identities && row[1] !== null && row[1] !== undefined}
                fallback={<span>{row[1] ?? language.t("orchestra.atlas.impact.notRecorded")}</span>}>
                <AtlasIdentityValue label={row[0]} value={String(row[1])} />
              </Show>
            </dd>
          </>
        )}
      </For>
    </dl>
  )
}

function ImpactReadLimits(props: { values: readonly string[] }) {
  const language = useLanguage()
  return (
    <Show when={props.values.length}>
      <details class="ati-record-limits">
        <summary>{language.t("orchestra.atlas.host.limitations")}</summary>
        <ul>
          <For each={props.values}>
            {(value) => (
              <li>
                <code>{value}</code>
              </li>
            )}
          </For>
        </ul>
      </details>
    </Show>
  )
}

export function ImpactHistoryReads(props: {
  report: AtlasImpactReport
  onOpenSource: (source: AtlasSourceReference) => void
}) {
  const language = useLanguage()
  return (
    <section class="ati-history" aria-label={language.t("orchestra.atlas.impact.history")}>
      <For each={["orientation", "context"] as const}>
        {(layer) => {
          const records = () => (layer === "orientation" ? props.report.orientations : props.report.deliveries)
          const read = () => (records() === undefined ? undefined : props.report.layerReads?.[layer])
          const empty = () =>
            read()?.state === "absent" &&
            read()?.enumerated &&
            (layer === "context" || read()?.scanned === 0) &&
            read()?.matched === 0 &&
            records()?.length === 0
          return (
            <details class="ati-history-read" data-impact-layer={layer} data-read-state={read()?.state ?? "unreported"}>
              <summary>
                <span>{language.t(`orchestra.atlas.impact.history.${layer}`)}</span>
                <strong>
                  {language.t(
                    layer === "context" && read()?.state === "absent"
                      ? "orchestra.atlas.impact.history.noDeliveries"
                      : `orchestra.atlas.impact.history.${read()?.state ?? "unreported"}`,
                  )}
                </strong>
                <Icon name="chev" />
              </summary>
              <Show when={read()} fallback={<p>{language.t("orchestra.atlas.impact.history.unreportedNote")}</p>}>
                {(entry) => (
                  <>
                    <p>
                      {language.t(
                        empty()
                          ? layer === "context"
                            ? "orchestra.atlas.impact.history.noDeliveriesNote"
                            : "orchestra.atlas.impact.history.emptyNote"
                          : entry().state !== "available"
                            ? "orchestra.atlas.impact.history.limitedNote"
                            : entry().matched === 0
                              ? "orchestra.atlas.impact.history.noMatchNote"
                              : "orchestra.atlas.impact.history.availableNote",
                      )}
                    </p>
                    <ImpactRecordFields
                      rows={[
                        [language.t("orchestra.atlas.impact.scanned"), entry().scanned],
                        [language.t("orchestra.atlas.impact.matched"), entry().matched],
                        [
                          language.t("orchestra.atlas.impact.enumeration"),
                          language.t(
                            entry().enumerated
                              ? "orchestra.atlas.impact.enumerated"
                              : "orchestra.atlas.impact.notEnumerated",
                          ),
                        ],
                      ]}
                    />
                    <details class="ati-record-identities">
                      <summary>{language.t("orchestra.atlas.impact.historyIdentityDetails")}</summary>
                      <ImpactRecordFields identities rows={[[language.t("orchestra.atlas.impact.readIdentity"), entry().id]]} />
                      <div class="ati-record-sources">
                      <h4>{language.t("orchestra.atlas.impact.sourceReads")}</h4>
                      <For each={entry().sourceManifestIds}>
                        {(id) => (
                          <Show
                            when={[
                              props.report.manifests.base,
                              props.report.manifests.head,
                              props.report.hostManifest,
                            ].some((manifest) => manifest?.manifestId === id)}
                            fallback={<AtlasIdentityValue label={language.t("orchestra.atlas.impact.readIdentity")} value={id} />}
                          >
                            <Btn
                              label={language.t("orchestra.atlas.impact.openReading", { id })}
                              onClick={() => props.onOpenSource({ id, label: id, manifestId: id, kind: "manifest" })}
                            />
                          </Show>
                        )}
                      </For>
                      </div>
                    </details>
                    <ImpactReadLimits values={entry().limitations} />
                  </>
                )}
              </Show>
            </details>
          )
        }}
      </For>
    </section>
  )
}

export function ImpactHistoryWitness(props: {
  witness: Extract<AtlasImpactWitness, { kind: "orientation" | "delivery" }>
  report: AtlasImpactReport
  onOpenSource: (source: AtlasSourceReference) => void
  onOpenOperation: (id: string) => void
  onInspect: (inclusion: AtlasImpactInclusion) => void
}) {
  const language = useLanguage()
  const prior = () => props.report.inclusions.find((entry) => entry.id === props.witness.viaInclusionId)
  return (
    <>
      <p class="ati-witness-relation">{language.t(`orchestra.atlas.impact.relation.${props.witness.relation}`)}</p>
      <details class="ati-record-identities" data-impact-witness-identity>
        <summary>{language.t("orchestra.atlas.impact.witnessIdentity")}</summary>
        <ImpactRecordFields identities
        rows={[
          [
            language.t("orchestra.atlas.impact.recordIdentity"),
            props.witness.kind === "orientation" ? props.witness.orientationRef : props.witness.deliveryRef,
          ],
          [language.t("orchestra.atlas.impact.sourceReference"), props.witness.sourceRef],
          [language.t("orchestra.atlas.impact.sourceVersion"), props.witness.sourceVersion],
          [language.t("orchestra.atlas.impact.viaInclusion"), props.witness.viaInclusionId],
          ...(props.witness.kind === "delivery"
            ? [[language.t("orchestra.atlas.impact.receiptRead"), props.witness.sourceManifestId] as const]
            : []),
        ]}
      />
      </details>
      <Show when={prior()} fallback={<p>{language.t("orchestra.atlas.impact.priorMissing")}</p>}>
        {(entry) => (
          <Btn label={language.t("orchestra.atlas.impact.priorEvidence")} onClick={() => props.onInspect(entry())} />
        )}
      </Show>
      <Switch>
        <Match when={props.witness.kind === "orientation" && props.witness}>
          {(witness) => (
            <Show
              when={props.report.orientations?.find((entry) => entry.id === witness().orientationRef)}
              fallback={<p>{language.t("orchestra.atlas.impact.recordMissing")}</p>}
            >
              {(entry) => (
                <ImpactOrientationRecord record={entry()} report={props.report} onOpenSource={props.onOpenSource} />
              )}
            </Show>
          )}
        </Match>
        <Match when={props.witness.kind === "delivery" && props.witness}>
          {(witness) => (
            <Show
              when={props.report.deliveries?.find((entry) => entry.id === witness().deliveryRef)}
              fallback={<p>{language.t("orchestra.atlas.impact.recordMissing")}</p>}
            >
              {(entry) => (
                <ImpactDeliveryRecord
                  record={entry()}
                  report={props.report}
                  onOpenSource={props.onOpenSource}
                  onOpenOperation={props.onOpenOperation}
                />
              )}
            </Show>
          )}
        </Match>
      </Switch>
    </>
  )
}

function ImpactOrientationRecord(props: {
  record: AtlasImpactOrientation
  report: AtlasImpactReport
  onOpenSource: (source: AtlasSourceReference) => void
}) {
  const language = useLanguage()
  return (
    <section class="ati-history-record" data-impact-orientation={props.record.id}>
      <header>
        <h3>{language.t(`orchestra.atlas.impact.kind.${props.record.kind}`)}</h3>
        <span class="ati-record-status" data-status={props.record.status}>
          {language.t(`orchestra.atlas.impact.status.${props.record.status}`)}
        </span>
      </header>
      <p>{language.t(`orchestra.atlas.impact.statusNote.${props.record.status}`)}</p>
      <p class="ati-record-side">{language.t("orchestra.atlas.impact.capturedSide", { side: language.t(`orchestra.atlas.impact.${props.record.revisionSide}`) })}</p>
      <div class="ati-artifact-summaries">
        <For each={props.record.artifacts}>{(artifact) => <AtlasPathSummary value={artifact.path} />}</For>
      </div>
      <details class="ati-record-identities" data-impact-record-identity>
        <summary>{language.t("orchestra.atlas.impact.recordIdentityDetails")}</summary>
        <ImpactRecordFields identities
        rows={[
          [language.t("orchestra.atlas.impact.nativeIdentity"), props.record.nativeId],
          [language.t("orchestra.atlas.impact.versionDigest"), props.record.version],
          [language.t("orchestra.atlas.impact.capturedRevision"), props.report.revisions[props.record.revisionSide]],
          [language.t("orchestra.atlas.impact.sourceRevision"), props.record.sourceRevision],
          [language.t("orchestra.atlas.impact.readIdentity"), props.record.manifestId],
        ]}
      />
      </details>
      <details class="ati-record-sources">
        <summary>{language.t("orchestra.atlas.impact.artifacts")}</summary>
        <ul>
          <For each={props.record.artifacts}>
            {(artifact) => (
              <li>
                <span>{language.t(`orchestra.atlas.impact.artifact.${artifact.state}`)}</span>
                <AtlasIdentityValue label={language.t("orchestra.atlas.v2.identity.path")} value={artifact.path} sourcePath />
                <ImpactRecordFields identities
                  rows={[
                    [language.t("orchestra.atlas.impact.versionDigest"), artifact.digest],
                    [language.t("orchestra.atlas.impact.recordedBytes"), artifact.bytes],
                  ]}
                />
                <Btn
                  label={language.t("orchestra.atlas.impact.openArtifact", { path: artifact.path })}
                  icon="external"
                  onClick={() =>
                    props.onOpenSource({
                      id: artifact.path,
                      label: artifact.path,
                      path: artifact.path,
                      kind: props.record.kind === "own-pack" ? "ownership" : undefined,
                      revision: props.report.revisions[props.record.revisionSide],
                      manifestId: props.record.manifestId,
                    })
                  }
                />
              </li>
            )}
          </For>
        </ul>
      </details>
      <ImpactReadLimits values={props.record.limitations} />
    </section>
  )
}

function ImpactDeliveryRecord(props: {
  record: AtlasImpactDelivery
  report: AtlasImpactReport
  onOpenSource: (source: AtlasSourceReference) => void
  onOpenOperation: (id: string) => void
}) {
  const language = useLanguage()
  return (
    <section class="ati-history-record" data-impact-delivery={props.record.id}>
      <header>
        <h3>{language.t("orchestra.atlas.impact.receipt")}</h3>
        <span class="ati-record-status" data-status={props.record.receipt.state}>
          {language.t(`orchestra.atlas.impact.receiptState.${props.record.receipt.state}`)}
        </span>
      </header>
      <p>{language.t("orchestra.atlas.impact.receiptNote")}</p>
      <ImpactRecordFields
        rows={[
          [language.t("orchestra.atlas.impact.receiptKind"), language.t(
            props.record.receipt.kind === "ownership"
              ? "orchestra.atlas.knowledge.operationOwnership"
              : props.record.receipt.kind === "resume"
                ? "orchestra.atlas.knowledge.operationResume"
                : "orchestra.atlas.knowledge.operationContext",
          )],
          [language.t("orchestra.atlas.impact.recipient"), props.record.member],
          [language.t("orchestra.atlas.impact.recordedAt"), props.record.receipt.recordedAt],
        ]}
      />
      <details class="ati-record-identities" data-impact-delivery-identity>
        <summary>{language.t("orchestra.atlas.impact.deliveryIdentityDetails")}</summary>
        <ImpactRecordFields identities
        rows={[
          [language.t("orchestra.atlas.host.operation"), props.record.operationId],
          [language.t("orchestra.atlas.impact.preparedDigest"), props.record.preparedDigest],
          [language.t("orchestra.atlas.impact.kind.session"), props.record.receipt.sessionId],
          [language.t("orchestra.atlas.impact.message"), props.record.receipt.messageId],
        ]}
      />
      </details>
      <p>
        {language.t(
          props.record.receipt.started
            ? "orchestra.atlas.impact.startRequested"
            : "orchestra.atlas.impact.startNotRequested",
        )}
      </p>
      <Btn
        label={language.t("orchestra.atlas.host.openOperation")}
        icon="external"
        onClick={() => props.onOpenOperation(props.record.operationId)}
      />
      <details class="ati-record-sources">
        <summary>{language.t("orchestra.atlas.impact.sourceReads")}</summary>
        <ImpactRecordFields identities
          rows={[
            [language.t("orchestra.atlas.impact.receiptRead"), props.record.sourceManifestId],
            [language.t("orchestra.atlas.impact.originalManifest"), props.record.originalManifestId],
            [
              language.t("orchestra.atlas.impact.receiptKind"),
              language.t(
                props.record.receipt.kind === "ownership"
                  ? "orchestra.atlas.knowledge.operationOwnership"
                  : props.record.receipt.kind === "resume"
                    ? "orchestra.atlas.knowledge.operationResume"
                    : "orchestra.atlas.knowledge.operationContext",
              ),
            ],
            [language.t("orchestra.atlas.impact.recipient"), props.record.member],
          ]}
        />
        <Show when={props.report.hostManifest?.manifestId === props.record.sourceManifestId}>
          <Btn
            label={language.t("orchestra.atlas.impact.openReading", { id: props.record.sourceManifestId })}
            onClick={() =>
              props.onOpenSource({
                id: props.record.sourceManifestId,
                label: props.record.sourceManifestId,
                manifestId: props.record.sourceManifestId,
                kind: "manifest",
              })
            }
          />
        </Show>
      </details>
      <details class="ati-record-sources">
        <summary>{language.t("orchestra.atlas.impact.deliveredSources")}</summary>
        <ul>
          <For each={props.record.sourceRefs}>
            {(source) => (
              <li>
                <span>
                  {language.t(
                    `orchestra.atlas.impact.kind.${source.kind === "pack" ? "own-pack" : source.kind === "memory" ? "memory-record" : source.kind}`,
                  )}
                </span>
                <AtlasIdentityValue label={language.t("orchestra.atlas.impact.sourceReference")} value={source.id} />
                <Show when={source.version} fallback={language.t("orchestra.atlas.impact.notRecorded")}>
                  {(version) => <AtlasIdentityValue label={language.t("orchestra.atlas.impact.sourceVersion")} value={version()} />}
                </Show>
              </li>
            )}
          </For>
        </ul>
      </details>
      <Show when={props.record.receipt.reason}>
        <p>{props.record.receipt.reason}</p>
      </Show>
      <ImpactReadLimits values={props.record.limitations} />
    </section>
  )
}
