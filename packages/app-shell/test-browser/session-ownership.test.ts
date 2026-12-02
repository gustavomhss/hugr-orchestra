import { describe, expect, test } from "bun:test"
import { createComponent, createMemo, createResource, createRoot, createSignal, startTransition, Suspense } from "solid-js"
import { createSessionOwnership } from "@/pages/session/session-ownership"

describe("createSessionOwnership", () => {
  test("invalidates captured work when its Solid owner is disposed", () => {
    let current = true
    createRoot((dispose) => {
      const owner = createSessionOwnership(() => "A").capture()
      dispose()
      current = owner.current()
    })

    expect(current).toBe(false)
  })

  test("does not run a continuation after navigation", () => {
    createRoot((dispose) => {
      const [session, setSession] = createSignal("A")
      const owner = createSessionOwnership(session).capture()
      let ran = false

      setSession("B")
      owner.run(() => {
        ran = true
      })

      expect(ran).toBe(false)
      dispose()
    })
  })

  test("does not revive a continuation after A to B to A navigation", () => {
    createRoot((dispose) => {
      const [session, setSession] = createSignal("A")
      const owner = createSessionOwnership(session).capture()

      setSession("B")
      setSession("A")

      expect(owner.current()).toBe(false)
      dispose()
    })
  })
})

test("a prepared destination does not retire the committed owner before its transition commits", async () => {
  const fixture = suspendedOwnership()
  const source = fixture.ownership.capture()
  const transition = fixture.navigate("B")
  const calls: string[] = []

  try {
    const destination = await fixture.prepared
    expect(fixture.session()).toBe("A")
    expect(fixture.ownership.key()).toBe(source.key)
    expect(source.current()).toBe(true)
    expect(destination.current()).toBe(false)
    source.run(() => calls.push("source"))
    destination.run(() => calls.push("pending destination"))
    expect(calls).toEqual(["source"])

    fixture.release()
    await transition
    expect(fixture.session()).toBe("B")
    expect(source.current()).toBe(false)
    expect(destination.current()).toBe(true)
    source.run(() => calls.push("retired source"))
    destination.run(() => calls.push("destination"))
    expect(calls).toEqual(["source", "destination"])

    // These are two completed navigations, unlike cancelling a prepared destination.
    await fixture.navigate("A")
    expect(fixture.session()).toBe("A")
    expect(source.current()).toBe(false)
    expect(destination.current()).toBe(false)
    expect(fixture.ownership.capture().key).not.toBe(source.key)
  } finally {
    await fixture.close()
  }
})

test("cancelling a prepared destination preserves the source and gives a later visit a new owner", async () => {
  const fixture = suspendedOwnership()
  const source = fixture.ownership.capture()
  const transition = fixture.navigate("B")
  const calls: string[] = []

  try {
    const abandoned = await fixture.prepared
    expect(fixture.session()).toBe("A")
    await fixture.navigate("A")
    await transition
    expect(fixture.session()).toBe("A")
    expect(source.current()).toBe(true)
    expect(fixture.ownership.key()).toBe(source.key)
    expect(abandoned.current()).toBe(false)
    source.run(() => calls.push("source"))
    abandoned.run(() => calls.push("abandoned"))
    expect(calls).toEqual(["source"])

    await fixture.release()
    expect(fixture.session()).toBe("A")
    expect(source.current()).toBe(true)
    expect(abandoned.current()).toBe(false)

    await fixture.navigate("B")
    const destination = fixture.ownership.capture()
    expect(fixture.session()).toBe("B")
    expect(destination.current()).toBe(true)
    expect(destination.key).not.toBe(abandoned.key)
    expect(source.current()).toBe(false)
    expect(abandoned.current()).toBe(false)
  } finally {
    await fixture.close()
  }
})

test("a superseded destination cannot reclaim ownership when its resource settles late", async () => {
  const fixture = suspendedOwnership()
  const source = fixture.ownership.capture()
  const transition = fixture.navigate("B")
  const calls: string[] = []

  try {
    const abandoned = await fixture.prepared
    expect(fixture.session()).toBe("A")
    await fixture.navigate("C")
    await transition
    const destination = fixture.ownership.capture()
    expect(fixture.session()).toBe("C")
    expect(source.current()).toBe(false)
    expect(abandoned.current()).toBe(false)
    expect(destination.current()).toBe(true)

    await fixture.release()
    expect(fixture.session()).toBe("C")
    expect(fixture.ownership.key()).toBe(destination.key)
    expect(abandoned.current()).toBe(false)
    expect(destination.current()).toBe(true)
    abandoned.run(() => calls.push("abandoned"))
    destination.run(() => calls.push("destination"))
    expect(calls).toEqual(["destination"])
  } finally {
    await fixture.close()
  }
})

function suspendedOwnership() {
  return createRoot((dispose) => {
    const [session, setSession] = createSignal("A")
    const ownership = createSessionOwnership(session)
    const history = Promise.withResolvers<string>()
    const prepared = Promise.withResolvers<ReturnType<typeof ownership.capture>>()
    const transitions: Promise<void>[] = []
    // A and C settle synchronously; only B can keep the already-resolved Suspense pending.
    const [resource] = createResource(session, (key) => (key === "B" ? history.promise : key))

    createComponent(Suspense, {
      fallback: "Loading",
      get children() {
        return createMemo(() => {
          const value = resource()
          if (session() === "B") prepared.resolve(ownership.capture())
          return value
        })
      },
    })

    return {
      session,
      ownership,
      prepared: prepared.promise,
      navigate(key: string) {
        const transition = startTransition(() => setSession(key))
        transitions.push(transition)
        return transition
      },
      release() {
        history.resolve("B")
        return history.promise
      },
      async close() {
        // RED assertions must not strand Solid's shared Transition for the next test in this file.
        history.resolve("B")
        try {
          await Promise.allSettled(transitions)
        } finally {
          dispose()
        }
      },
    }
  })
}
