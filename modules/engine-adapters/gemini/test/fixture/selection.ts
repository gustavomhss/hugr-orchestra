import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"

export const ref = ModelV2.Ref.make({
  providerID: ProviderV2.ID.make("fixture-google"),
  id: ModelV2.ID.make("fixture-canonical-model"),
  variant: ModelV2.VariantID.make("fixture-canonical-variant"),
})
export const mapping = { canonical: ref, native: { model: "fixture-pro", thoughtLevel: "high" } }
