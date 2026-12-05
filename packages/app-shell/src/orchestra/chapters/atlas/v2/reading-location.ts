// A fact/query reading includes knowledge as well as code. Equal paths or code
// revisions do not establish that two manifests are interchangeable.
export function atlasObjectLocation(
  readingId: string | undefined,
  currentReadingId: string | undefined,
  objectPresent: boolean,
) {
  if (!readingId || !currentReadingId || readingId !== currentReadingId) return "incompatible-reading"
  return objectPresent ? "available" : "missing-object"
}

export type AtlasObjectLocation = ReturnType<typeof atlasObjectLocation>
