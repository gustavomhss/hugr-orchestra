import { render } from "solid-js/web"
import { ActivityAttestationView } from "../src/orchestra/chapters/activity/attestation-view"
import { ACTIVITY_COPY } from "../src/i18n/orchestra-chapters/activity"
import type { Platform } from "../src/context/platform"
import type { useLanguage } from "../src/context/language"

const platform = {
  platform: "web",
  openExternal: () => {},
  restart: async () => {},
  notify: async () => {},
  discoverActivityAttestation: (url, claim) => window.api.discoverActivityAttestation(url, claim),
  attestActivityCheckout: (url, request) => window.api.attestActivityCheckout(url, request),
} satisfies Platform
const language = { t: (key: keyof typeof ACTIVITY_COPY) => ACTIVITY_COPY[key] } as unknown as ReturnType<typeof useLanguage>
render(() => <ActivityAttestationView platform={platform} language={language} scope={() => new URL(location.href).searchParams.get("server") ?? undefined} />, document.getElementById("app")!)
