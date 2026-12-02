export * as ModernizationCapture from "./capture"

import path from "node:path"
import { isUtf8 } from "node:buffer"
import { Effect, Schema } from "effect"
import type { GitCli } from "@orchestra/core/git-cli"
import { ReviewBoundedFile } from "@orchestra/core/review-toolkit/index"
import { Tool } from "@orchestra/core/tool/tool"
import { ReviewEngagementEvidenceV2 } from "../v2/workflow/review-engagement-evidence"
import { ReviewEngagementSourceV2 } from "../v2/workflow/review-engagement-source"
import { ModernizationAssessment } from "./assessment"
import { ModernizationSchema } from "./schema"

const failure = (reason: string) => new Tool.Failure({
  message: `Modernization evidence acquisition refused: ${reason}`,
  metadata: { reason, scope: "retained-evidence-only", behavioralVerdict: "not-issued" },
})

/** Snapshot committed source and confined retained artifacts. No producer command is executed. */
export function read(input: {
  readonly git: GitCli.Interface
  readonly root: string
  readonly manifest: string
  readonly authorize: (file: string) => Effect.Effect<void, Tool.Failure>
}) {
  return Effect.gen(function* () {
    const manifestPath = yield* Schema.decodeUnknownEffect(ModernizationSchema.Path)(input.manifest).pipe(
      Effect.mapError(() => failure("manifest-path-invalid")),
    )
    yield* input.authorize(path.join(input.root, manifestPath))
    const document = yield* ReviewBoundedFile.read(input.root, manifestPath, ModernizationSchema.limits.manifest, () => Effect.void)
    if (!document.ok) return yield* failure(`manifest-${document.reason}`)
    if (!isUtf8(document.bytes)) return yield* failure("manifest-encoding")
    const manifest = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(ModernizationSchema.Manifest))(
      new TextDecoder().decode(document.bytes), { onExcessProperty: "error" },
    ).pipe(Effect.mapError(() => failure("manifest-invalid")))
    const declarations = new Map<string, ModernizationSchema.Artifact>()
    for (const file of ModernizationSchema.artifacts(manifest)) {
      const previous = declarations.get(file.path)
      if (!previous || previous.bytes < file.bytes) declarations.set(file.path, file)
    }
    if (declarations.size > ModernizationSchema.limits.files) return yield* failure("artifact-count-limit")
    const artifactBytes = [...declarations.values()].reduce((sum, file) => sum + file.bytes, 0)
    if (artifactBytes > ModernizationSchema.limits.total) return yield* failure("artifact-byte-limit")
    for (const file of new Set([...manifest.baseline.files, ...manifest.target.files].map((item) => item.path)))
      yield* input.authorize(path.join(input.root, file))
    const prepare = (source: ModernizationSchema.Manifest["baseline"], revision: string) => {
      const files = [...new Set(source.files.map((file) => file.path))]
      return ReviewEngagementEvidenceV2.prepare(input.git, { worktree: input.root, revision, paths: files, requiredFiles: files })
    }
    const baseline = yield* prepare(manifest.baseline, manifest.baseline.commit)
    // The manifest cannot select an old target and present it as the current checkout.
    const target = yield* prepare(manifest.target, "HEAD")
    const sources = [...baseline.files, ...target.files]
    if (sources.some((file) => file.size > ModernizationSchema.limits.file)) return yield* failure("source-file-limit")
    if (sources.reduce((sum, file) => sum + file.size, artifactBytes) > ModernizationSchema.limits.total)
      return yield* failure("capture-byte-limit")
    const captureSource = (prepared: ReviewEngagementEvidenceV2.Prepared) => Effect.gen(function* () {
      const files = new Map<string, Uint8Array>()
      for (const file of prepared.files)
        files.set(file.path, yield* ReviewEngagementSourceV2.blob(input.git, input.root, file))
      return { commit: prepared.commit, files }
    })
    const before = yield* captureSource(baseline)
    const after = yield* captureSource(target)
    const artifacts = new Map<string, ModernizationAssessment.CapturedFile>()
    for (const file of declarations.values()) {
      yield* input.authorize(path.join(input.root, file.path))
      const captured = yield* ReviewBoundedFile.read(input.root, file.path, file.bytes, () => Effect.void)
      artifacts.set(file.path, captured.ok ? { bytes: captured.bytes } : { reason: captured.reason })
    }
    yield* ReviewEngagementEvidenceV2.recheck(input.git, input.root, target)
    return ModernizationAssessment.assess(manifest, {
      baseline: before, target: after, artifacts, manifestSHA256: ModernizationAssessment.hash(document.bytes),
    })
  }).pipe(Effect.timeout("60 seconds"), Effect.mapError((error) => error instanceof Tool.Failure ? error : failure("capture-unavailable")))
}
