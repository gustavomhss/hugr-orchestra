import { Schema } from "effect"

export class Unavailable extends Schema.TaggedErrorClass<Unavailable>()("AtlasSurface.Unavailable", {
  message: Schema.String,
}) {}
