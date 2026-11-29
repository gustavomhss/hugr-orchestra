import { render } from "solid-js/web"
import { ActivityMoveView } from "../src/orchestra/chapters/activity/move-view"
import { ACTIVITY_COPY } from "../src/i18n/orchestra-chapters/activity"
import type { Platform } from "../src/context/platform"
import type { useLanguage } from "../src/context/language"

const platform = {
  platform: "desktop",
  os: "linux",
  openExternal: () => {},
  restart: async () => {},
  notify: async () => {},
  activityMoveState: (url, cursor) => window.api.activityMoveState(url, cursor),
  activityMoveItem: (url, request) => window.api.activityMoveItem(url, request),
} satisfies Platform
const language = { t: (key: keyof typeof ACTIVITY_COPY, args?: Record<string, string | number>) =>
  Object.entries(args ?? {}).reduce((value, [name, replacement]) => value.replace(`{{${name}}}`, String(replacement)), ACTIVITY_COPY[key])
} as unknown as ReturnType<typeof useLanguage>
render(() => <ActivityMoveView query="" platform={platform} language={language} scope={() => new URL(location.href).searchParams.get("server") ?? undefined} />, document.getElementById("move-app")!)
