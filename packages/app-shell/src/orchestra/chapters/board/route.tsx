import { lazy } from "solid-js"
import { nativeBoardEnabled } from "./feature"

// One canonical lazy route for the static screen registry. Only the selected
// implementation loads; importing this entry (including sidebar preload) warms it.
const Page = nativeBoardEnabled ? lazy(() => import("./native-page")) : lazy(() => import("./board"))
void Page.preload().catch(() => undefined)
export default Page
