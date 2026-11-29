import { useLanguage } from "@/context/language"
import { usePlatform } from "@/context/platform"
import { useServer } from "@/context/server"
import { ActivityMoveView } from "./move-view"

export function ActivityMoveSection(props: { query: string }) {
  const language = useLanguage()
  const platform = usePlatform()
  const server = useServer()
  const scope = () => server.current?.type === "sidecar" && server.current.variant === "base" ? server.current.http.url : undefined
  return <ActivityMoveView query={props.query} scope={scope} platform={platform} language={language} />
}
