import { createMemo } from "solid-js"
import { useLanguage } from "@/context/language"

export function ActivityTime(props: { value: string | number }) {
  const language = useLanguage()
  const date = createMemo(() => new Date(props.value))
  const valid = () => Number.isFinite(date().getTime())
  return (
    <time dateTime={valid() ? date().toISOString() : undefined} title={String(props.value)}>
      {valid()
        ? language.t("orchestra.atlas.activity.time", {
            day: new Intl.DateTimeFormat(language.intl(), {
              year: "numeric",
              month: "short",
              day: "numeric",
              timeZone: "UTC",
            }).format(date()),
            clock: date().toISOString().slice(11, 16),
          })
        : typeof props.value === "string"
          ? props.value
          : language.t("orchestra.atlas.workspace.unknown")}
    </time>
  )
}
