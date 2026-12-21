// The host prepares the pinned review dependency before the isolated model turn.
// Lucy's locator remains read-only. Exercise it again in a fresh process.
import { Effect } from "effect"
import { BackendToolkit } from "../src/backend-toolkit"
import { ReviewPackGitleaks } from "../src/review-toolkit/packs/gitleaks"

const mode = process.argv[2]
if (process.env.OPENROUTER_API_KEY || !process.env.BACKEND_TOOLKIT_ROOT)
  throw new Error("Expected a private toolkit root and no model credential")
if (mode === "prepare") {
  const cold = await Effect.runPromise(ReviewPackGitleaks.locate())
  if (cold.absent !== "gitleaks absent") throw new Error("Expected a fresh review cache")
  const ready = await Effect.runPromise(BackendToolkit.ensure("gitleaks"))
  const review = await Effect.runPromise(ReviewPackGitleaks.locate())
  if (!review.executable || ready.executable !== review.executable) throw new Error("Review pack did not resolve the pinned installation")
} else if (mode === "verify") {
  const review = await Effect.runPromise(ReviewPackGitleaks.locate())
  if (!review.executable) throw new Error(review.absent)
} else throw new Error("Expected prepare or verify")

console.log(JSON.stringify({ mode, engine: "gitleaks", version: ReviewPackGitleaks.manifest.version, status: "ready" }))
