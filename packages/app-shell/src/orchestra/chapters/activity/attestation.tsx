import { useLanguage } from "@/context/language"
import { usePlatform } from "@/context/platform"
import { useServerSDK } from "@/context/server-sdk"
import { nativeActivityURL } from "./native-scope"
import { ActivityAttestationView } from "./attestation-view"

export function ActivityAttestationSection() {
  const language = useLanguage()
  const platform = usePlatform()
  const sdk = useServerSDK()
  const scope = () => nativeActivityURL(sdk().server)
  return <ActivityAttestationView language={language} platform={platform} scope={scope} />
}
