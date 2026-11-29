import { useLanguage } from "@/context/language"
import { usePlatform } from "@/context/platform"
import { useServer } from "@/context/server"
import { ActivityAttestationView } from "./attestation-view"

export function ActivityAttestationSection() {
  const language = useLanguage()
  const platform = usePlatform()
  const server = useServer()
  const scope = () => server.current?.type === "sidecar" && server.current.variant === "base" ? server.current.http.url : undefined
  return <ActivityAttestationView language={language} platform={platform} scope={scope} />
}
