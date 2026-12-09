import { dict } from "@orchestra/app/i18n/en"
import { listenForDeepLinks as listen } from "@orchestra/app/deep-link-ingress"
import { showToast } from "@orchestra/app/toast"

type ReportRejected = NonNullable<Parameters<typeof listen>[2]>

export function listenForDeepLinks(
  target: Parameters<typeof listen>[0],
  api: Parameters<typeof listen>[1],
  reportRejected: ReportRejected = () => showToast({ variant: "error", title: dict["common.requestFailed"] }),
) {
  return listen(target, api, reportRejected)
}
