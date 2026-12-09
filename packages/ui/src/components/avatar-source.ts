import { createEffect, createMemo, createSignal, on } from "solid-js"

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl
  ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
  : undefined

export function avatarInitial(value: string) {
  const text = value.trim()
  if (!text) return ""
  return segmenter?.segment(text)[Symbol.iterator]().next().value?.segment ?? Array.from(text)[0] ?? ""
}

// Image failure is scoped to the current source, not the avatar's identity.
// A subsequent source change can retry a previously unavailable image.
export function createAvatarSource(source: () => string | undefined) {
  const current = createMemo(() => source() || undefined)
  const [failed, setFailed] = createSignal<string>()
  createEffect(on(current, () => setFailed(undefined), { defer: true }))
  const src = createMemo(() => current() === failed() ? undefined : current())
  const fail = (value: string) => {
    if (current() === value) setFailed(value)
  }
  return { src, fail }
}
