import { useLanguage } from "@/context/language"
import { usePlatform } from "@/context/platform"
import { useServerSDK } from "@/context/server-sdk"
import { nativeActivityURL } from "./native-scope"
import { ActivityMoveView } from "./move-view"

export function ActivityMoveSection(props: { query: string }) {
  const language = useLanguage()
  const platform = usePlatform()
  const sdk = useServerSDK()
  const scope = () => nativeActivityURL(sdk().server)
  return <ActivityMoveView query={props.query} scope={scope} platform={platform} language={language} />
}
