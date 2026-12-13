import { batch, createSignal } from "solid-js"
import { createStore, unwrap } from "solid-js/store"
import { pathKey } from "@/utils/path-key"
import { createWarm } from "../../warm"
import { isAtlasEmpty, type AtlasTransport } from "./atlas-api"
import type { AtlasInput, AtlasOutput, AtlasReview, AtlasSnapshot } from "./atlas-types"

export type AtlasOwner = { server: string; directory: string; transport: AtlasTransport }
export type AtlasWrite =
  | "promote"
  | "draft"
  | "emit"
  | "link"
  | "verify"
  | "hold"
  | "release"
  | "propose"
  | "decide"
  | "answer"
  | "memoryDecide"
  | "territory"
  | "delegate"
  | "setup"
  | "mine"
export type AtlasController = ReturnType<typeof createAtlasController>
type State = {
  key?: string
  snapshot?: AtlasSnapshot
  // D34: the review log, read with the snapshot; undefined while the store is empty.
  review?: AtlasReview
  // D5: the instance worktree has no .atlas/.
  empty: boolean
  // The server has no `atlas` routes.
  unavailable: boolean
  loading: boolean
  storeMissing: boolean
  error?: string
  health?: AtlasOutput<"health">
  reasoning: Record<string, AtlasOutput<"reasoning">>
  own: Record<string, AtlasOutput<"own">>
  pending: AtlasWrite[]
}

type Held = { snapshot?: AtlasSnapshot; review?: AtlasReview; empty: boolean; storeMissing: boolean }
/** The last snapshot and review read per server and directory, painted at once when Atlas opens again. */
export const createAtlasWarm = () => createWarm<Held>(8)
const shared = createAtlasWarm()
// A window focus rereads only when the last read is older than this, so alt-tabbing does not hammer the server.
export const FOCUS_REFRESH_MS = 60_000

// One selected owner (server + directory), like the Lean controller. The snapshot is read on select,
// on refresh, and again after every write; reasoning, own briefings and health are read on demand and cached.
export function createAtlasController(
  describe: (error: unknown) => { message: string; unavailable?: boolean },
  options: { warm?: ReturnType<typeof createAtlasWarm>; now?: () => number } = {},
) {
  const warm = options.warm ?? shared
  const now = options.now ?? Date.now
  // Snapshots are replaced whole; keep their payload out of the store's recursive input unwrapping.
  const [preview, setPreview] = createSignal<AtlasSnapshot>()
  const [snapshot, setSnapshot] = createSignal<AtlasSnapshot>()
  const [state, setState] = createStore<State>({
    get snapshot() {
      return snapshot()
    },
    empty: false,
    unavailable: false,
    loading: false,
    storeMissing: false,
    reasoning: {},
    own: {},
    pending: [],
  })
  const requests = new Set<AbortController>()
  const life = { disposed: false, sequence: 0, accepted: 0, readAt: 0, readVersion: 0 }
  let owner: AtlasOwner | undefined
  let read: AbortController | undefined

  const request = () => {
    const abort = new AbortController()
    requests.add(abort)
    return abort
  }
  const cancel = () => {
    read?.abort()
    requests.forEach((item) => item.abort())
    requests.clear()
  }
  const current = (active: AtlasOwner, abort: AbortController) =>
    !life.disposed && owner === active && !abort.signal.aborted
  const failure = (error: unknown) => {
    const result = describe(error)
    if (result.unavailable) {
      cancel()
      batch(() => {
        setPreview(undefined)
        setSnapshot(undefined)
        setState({
          review: undefined,
          empty: false,
          unavailable: true,
          loading: false,
          storeMissing: false,
          pending: [],
          error: undefined,
        })
      })
      return
    }
    setState("error", result.message)
  }
  // Runs one request against the selected owner; resolves undefined when it failed or was superseded.
  const run = async <T>(call: (transport: AtlasTransport, signal: AbortSignal) => Promise<T>, abort = request()) => {
    const active = owner
    if (!active || life.disposed || state.unavailable) return
    try {
      const value = await call(active.transport, abort.signal)
      if (current(active, abort)) return value
    } catch (error) {
      if (current(active, abort)) failure(error)
    } finally {
      requests.delete(abort)
    }
  }

  const refresh = async () => {
    if (!owner || life.disposed || state.unavailable) return
    read?.abort()
    const order = ++life.sequence
    const [data, review] = await batch(() => {
      const abort = request()
      read = abort
      setPreview(undefined)
      setState({ loading: true, error: undefined })
      // D34: both requests start under the same abort before loading observers can select another owner.
      return Promise.all([
        run((transport, signal) => transport.snapshot(signal), abort).then((data) => {
          // A first structural reading can render before the independent review log finishes.
          // Do not cache this provisional reading or pair it with a previous review.
          if (data !== undefined && !state.snapshot && !isAtlasEmpty(data) && order === life.sequence && !abort.signal.aborted) {
            setPreview(() => data)
          }
          return data
        }),
        run((transport, signal) => transport.review(signal), abort),
      ])
    })
    // A previous owner/refresh may have resolved its snapshot before abort while its review was pending.
    // Never publish that old snapshot after a newer refresh (including a new owner selection) starts.
    if (life.disposed || state.unavailable || order !== life.sequence) return
    // A loading observer can select another owner. Notify it after the accepted reading is published.
    batch(() => {
      setPreview(undefined)
      setState("loading", false)
      if (data === undefined || order < life.accepted) return
      life.accepted = order
      life.readAt = review === undefined ? 0 : now()
      if (isAtlasEmpty(data)) {
        life.readVersion++
        if (review !== undefined) warm.write(state.key!, { empty: true, storeMissing: true })
        setPreview(undefined)
        setSnapshot(undefined)
        setState({ review: undefined, empty: true, storeMissing: true, reasoning: {}, own: {}, health: undefined })
        return
      }
      const kept = review === undefined || isAtlasEmpty(review) ? undefined : review
      if (review !== undefined) {
        warm.write(state.key!, { snapshot: data, review: kept, empty: false, storeMissing: isAtlasEmpty(review) })
      }
      const changed = !same(state.snapshot, data)
      if (changed) {
        life.readVersion++
        setSnapshot(() => data)
      }
      // An unchanged read keeps the stored objects, so the model built from the snapshot is not rebuilt.
      setState({
        ...(changed ? { reasoning: {}, own: {}, health: undefined } : {}),
        ...(same(state.review, kept) ? {} : { review: kept }),
        empty: false,
        storeMissing: review !== undefined && isAtlasEmpty(review),
      })
    })
  }
  // The window-focus read: skipped while the last one is recent.
  const revalidate = async () => {
    if (now() - life.readAt < FOCUS_REFRESH_MS) return
    await refresh()
  }

  const reasoning = async (id: string) => {
    if (state.reasoning[id]) return state.reasoning[id]
    const version = life.readVersion
    const data = await run((transport, signal) => transport.reasoning(id, signal))
    if (version !== life.readVersion) return
    if (data !== undefined) setState("reasoning", id, data)
    return data
  }
  const own = async (scope: string) => {
    if (state.own[scope]) return state.own[scope]
    const version = life.readVersion
    const data = await run((transport, signal) => transport.own(scope, signal))
    if (version !== life.readVersion) return
    if (data !== undefined) setState("own", scope, data)
    return data
  }
  const health = async () => {
    const version = life.readVersion
    const data = await run((transport, signal) => transport.health(signal))
    if (version !== life.readVersion) return
    if (data !== undefined) setState("health", data)
    return data
  }

  // A write marks its kind pending, then rereads the snapshot and the review (D6, D34). `verify` saves nothing.
  const write = async <T>(kind: AtlasWrite, call: (transport: AtlasTransport, signal: AbortSignal) => Promise<T>) => {
    setState({ pending: [...state.pending, kind], error: undefined })
    const data = await run(call)
    if (life.disposed) return data
    setState("pending", state.pending.filter((item) => item !== kind))
    if (kind !== "verify") await refresh()
    return data
  }

  return {
    state,
    preview,
    refresh,
    revalidate,
    reasoning,
    own,
    health,
    promote: (input: AtlasInput<"promote">) => write("promote", (transport, signal) => transport.promote(input, signal)),
    draft: (input: AtlasInput<"draft">) => write("draft", (transport, signal) => transport.draft(input, signal)),
    emit: (input: AtlasInput<"emit">) => write("emit", (transport, signal) => transport.emit(input, signal)),
    link: (input: AtlasInput<"link">) => write("link", (transport, signal) => transport.link(input, signal)),
    verify: (input: AtlasInput<"verify">) => write("verify", (transport, signal) => transport.verify(input, signal)),
    hold: (input: AtlasInput<"hold">) => write("hold", (transport, signal) => transport.hold(input, signal)),
    release: (input: AtlasInput<"release">) => write("release", (transport, signal) => transport.release(input, signal)),
    propose: (input: AtlasInput<"propose">) => write("propose", (transport, signal) => transport.propose(input, signal)),
    decide: (input: AtlasInput<"decide">) => write("decide", (transport, signal) => transport.decide(input, signal)),
    answer: (input: AtlasInput<"answer">) => write("answer", (transport, signal) => transport.answer(input, signal)),
    memoryDecide: (input: AtlasInput<"memoryDecide">) =>
      write("memoryDecide", (transport, signal) => transport.memoryDecide(input, signal)),
    territory: (input: AtlasInput<"territory">) =>
      write("territory", (transport, signal) => transport.territory(input, signal)),
    delegate: (input: AtlasInput<"delegate">) =>
      write("delegate", (transport, signal) => transport.delegate(input, signal)),
    mine: (input: AtlasInput<"mine">) => write("mine", (transport, signal) => transport.mine(input, signal)),
    // D41: install, then index the code when install set Atlas up, then reread. One pending mark covers both, so the
    // empty state keeps showing progress until the store is read back.
    setup: async () => {
      setState({ pending: [...state.pending, "setup"], error: undefined })
      const installed = await run((transport, signal) => transport.install(signal))
      const indexed = installed?.installed ? await run((transport, signal) => transport.index(signal)) : undefined
      if (life.disposed) return { installed, indexed }
      setState("pending", state.pending.filter((item) => item !== "setup"))
      await refresh()
      return { installed, indexed }
    },
    async select(next: AtlasOwner) {
      if (life.disposed) return
      cancel()
      life.sequence++
      owner = { ...next }
      life.accepted = 0
      life.readAt = 0
      life.readVersion++
      const key = `${next.server}\0${pathKey(next.directory)}`
      // A directory read before shows its last snapshot while the fresh read runs.
      const held = warm.read(key)
      batch(() => {
        setPreview(undefined)
        setSnapshot(() => held?.snapshot)
        setState({
          key,
          review: held?.review,
          empty: held?.empty ?? false,
          unavailable: false,
          loading: false,
          storeMissing: held?.storeMissing ?? false,
          error: undefined,
          health: undefined,
          reasoning: {},
          own: {},
          pending: [],
        })
      })
      await refresh()
    },
    dispose() {
      life.disposed = true
      owner = undefined
      cancel()
      setPreview(undefined)
    },
  }
}

// Compare all snapshot content, including the compound read manifest when the backend supplies it. Each object is
// serialized only when another reading exists, then reused by later comparisons. The store only ever
// replaces these objects whole, so the remembered text cannot go stale.
const serialized = new WeakMap<object, string | undefined>()

function same(stored: unknown, next: unknown) {
  // With no previous reading there is nothing to compare; serialize only when both readings exist.
  if (stored === undefined || next === undefined) return stored === next
  return text(unwrap(stored)) === text(next)
}

function text(value: unknown) {
  if (typeof value !== "object" || value === null) return JSON.stringify(value)
  if (!serialized.has(value)) serialized.set(value, JSON.stringify(value))
  return serialized.get(value)
}
