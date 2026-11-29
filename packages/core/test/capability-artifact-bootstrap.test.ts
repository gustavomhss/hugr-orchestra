import { expect, test } from "bun:test"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { ActivityStopBootstrap } from "../src/activity-stop-bootstrap"
import { ArtifactBootstrap } from "../src/capability/artifact/bootstrap"

test("private artifact bootstrap preserves Activity frames and rejects malformed paths and lengths", () => {
  const activityKey = crypto.getRandomValues(new Uint8Array(32))
  const artifactKey = crypto.getRandomValues(new Uint8Array(32))
  for (const frame of [ActivityPrivateChannel.frame(activityKey),
    ActivityPrivateChannel.frame(activityKey, "00000000-0000-4000-8000-000000000001", "operator")]) {
    const encoded = ArtifactBootstrap.encode(frame, artifactKey, "/run/orchestra/custody.sock")
    const decoded = ArtifactBootstrap.decode(encoded)
    expect(decoded?.activity).toEqual(frame)
    expect(decoded?.key).toEqual(artifactKey)
    expect(decoded?.socket).toBe("/run/orchestra/custody.sock")
    expect(() => ArtifactBootstrap.decode(encoded.subarray(0, encoded.length - 1))).toThrow()
  }
  expect(() => ArtifactBootstrap.encode(ActivityPrivateChannel.frame(activityKey), artifactKey, "/tmp/custody.sock")).toThrow()
  expect(() => ArtifactBootstrap.encode(ActivityPrivateChannel.frame(activityKey), artifactKey, "/run/orchestra/../custody.sock")).toThrow()
  expect(() => ArtifactBootstrap.encode(ActivityPrivateChannel.frame(activityKey), artifactKey, "/run/custody.sock")).toThrow()
  expect(ArtifactBootstrap.decode(ActivityPrivateChannel.frame(activityKey))).toBeUndefined()
})

test("preserves a Stop bootstrap inside the artifact envelope", () => {
  const frame = ActivityPrivateChannel.frame(new Uint8Array(32).fill(1), "00000000-0000-4000-8000-000000000001", "operator")
  const stop = ActivityStopBootstrap.encode({ frame, socketPath: "/run/orchestra/custody.sock", token: "a".repeat(64) })
  const encoded = ArtifactBootstrap.encode(stop, new Uint8Array(32).fill(2), "/run/orchestra/custody.sock")
  const raw = Buffer.from(encoded)
  const artifact = ArtifactBootstrap.decode(raw)
  raw.fill(0)
  expect(artifact).toBeDefined()
  expect(artifact!.key).toEqual(new Uint8Array(32).fill(2))
  expect(ActivityStopBootstrap.decode(artifact!.activity)?.frame).toEqual(frame)
})
