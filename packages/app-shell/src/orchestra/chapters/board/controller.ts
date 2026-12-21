import { onCleanup } from "solid-js"
import { createStore, reconcile, unwrap } from "solid-js/store"
import type { useLanguage } from "@/context/language"
import type { useServerSDK } from "@/context/server-sdk"
import { encode } from "./parts"
import { createBoardExtras } from "./extras"
import {
  attachmentKind,
  credential,
  refusal,
  type Issue,
  type ExecutionReport,
  type Page,
  type Snapshot,
  type Trail,
} from "./model"
import type { IssueArea } from "./issue-tabs"
import type { createReplyDrafts } from "./reply-drafts"
import { boards, lists, trailBatch } from "./warm"

type Channel = "list" | "board" | "page"

// Attachments travel base64 in one JSON request, so large files are refused before they are read.
const attachLimit = 25 * 1024 * 1024

// The mounted Board owns this state and its request channels. DOM effects stay with the rendered page.
export function createBoardController(input: {
  sdk: ReturnType<typeof useServerSDK>
  t: ReturnType<typeof useLanguage>["t"]
  replies: ReturnType<typeof createReplyDrafts>
  focusSecret: () => void
  focus: (ref: string) => void
  focusCreate: () => void
}) {
  const sdk = input.sdk
  const t = input.t
  const replies = input.replies
  const api = () => sdk().orchestra["server.board"]
  const [store, setStore] = createStore({
    projects: lists.read(sdk().scope),
    listFailed: false,
    key: undefined as string | undefined,
    snapshot: undefined as Snapshot | undefined,
    boardFailed: false,
    fetchedAt: 0,
    trails: {} as Record<string, Trail>,
    focused: undefined as string | undefined,
    peek: undefined as string | undefined,
    full: false,
    page: undefined as Page | undefined,
    pageFailed: false,
    execution: undefined as ExecutionReport | undefined,
    executionFailed: false,
    issueArea: "overview" as IssueArea,
    busy: false,
    pendingWrite: undefined as { generation: number; ref: string } | undefined,
    failure: undefined as string | undefined,
    writeStatus: undefined as { ref: string; message: string } | undefined,
    detailGeneration: 0,
    draft: "",
    draftRevision: 0,
    caught: false,
    secret: undefined as { name: string; value: string } | undefined,
    secretRevision: 0,
    secretBlocked: false,
    drop: undefined as string | undefined,
    inbox: false,
    creating: false,
    createdTitle: undefined as string | undefined,
    newTitle: "",
    newBody: "",
    newRevision: 0,
    generation: 0,
  })
  const channels: Partial<Record<Channel, AbortController>> = {}
  const begin = (name: Channel) => {
    channels[name]?.abort()
    const controller = new AbortController()
    channels[name] = controller
    return controller
  }
  const extras = createBoardExtras({
    api,
    t,
    key: () => store.key,
    issue: (ref) => store.snapshot?.issues.find((item) => item.ref === ref),
    refresh: (key) => (void loadBoard(key), void loadList()),
    enter: () => {
      if (protectSecret()) return false
      closePeek()
      return true
    },
  })
  onCleanup(() => Object.values(channels).forEach((controller) => controller?.abort()))

  const loadList = () => {
    const controller = begin("list")
    return api()
      .list({}, { signal: controller.signal })
      .then(
        (result) => {
          if (controller.signal.aborted) return
          lists.write(sdk().scope, result)
          setStore({ projects: result, listFailed: false })
        },
        () => !controller.signal.aborted && setStore({ listFailed: true }),
      )
  }

  const warmKey = (key: string) => `${sdk().scope}\0${key}`
  const remember = (key: string) => {
    if (store.snapshot) boards.write(warmKey(key), { snapshot: unwrap(store.snapshot), trails: { ...unwrap(store.trails) } })
  }

  // Review cards show CI from the live git trail, which only the issue page carries. Each trail lands as it arrives.
  const loadTrails = async (key: string, board: Snapshot, controller: AbortController) => {
    if (controller.signal.aborted) return
    const review = board.issues.filter((issue) => issue.stage === "review" && issue.prNumber !== null)
    const refs = new Set(review.map((issue) => issue.ref))
    setStore("trails", reconcile(Object.fromEntries(Object.entries(unwrap(store.trails)).filter(([ref]) => refs.has(ref)))))
    const queue = [...review]
    const worker = async (): Promise<void> => {
      const issue = queue.shift()
      if (!issue || controller.signal.aborted) return
      await api()
        .issue({ key, number: String(issue.number) }, { signal: controller.signal })
        .then(
          (page) => !controller.signal.aborted && setStore("trails", issue.ref, reconcile(page.trail)),
          () => undefined,
        )
      return worker()
    }
    await Promise.all(Array.from({ length: Math.min(trailBatch, review.length) }, worker))
    if (!controller.signal.aborted) remember(key)
  }

  const loadBoard = (key: string) => {
    if (store.key !== key) return
    const scope = sdk().scope
    const controller = begin("board")
    return api()
      .get({ key }, { signal: controller.signal })
      .then(
        (result) => {
          if (controller.signal.aborted || store.key !== key || sdk().scope !== scope) return
          setStore("snapshot", reconcile(result, { key: "id" }))
          setStore({ boardFailed: false, fetchedAt: Date.now() })
          extras.sync(key)
          remember(key)
          // The CI trails come after the board has painted, a few at a time, so they never hold it back.
          setTimeout(() => void loadTrails(key, result, controller), 0)
        },
        () => !controller.signal.aborted && store.key === key && sdk().scope === scope && setStore({ boardFailed: true }),
      )
  }

  const loadPage = (ref: string) => {
    const issue = store.snapshot?.issues.find((item) => item.ref === ref)
    if (!issue || !store.key) return
    const controller = begin("page")
    void extras.loadProof(ref)
    void api().execution({ key: store.key, number: String(issue.number) }, { signal: controller.signal }).then(
      (execution) => {
        if (controller.signal.aborted) return
        setStore("execution", reconcile(execution, { key: "n" }))
        setStore("executionFailed", false)
      },
      () => !controller.signal.aborted && setStore({ executionFailed: true }),
    )
    return api()
      .issue({ key: store.key, number: String(issue.number) }, { signal: controller.signal })
      .then(
        (result) => !controller.signal.aborted && setStore({ page: result, pageFailed: false }),
        () => !controller.signal.aborted && setStore({ pageFailed: true }),
      )
  }

  // One owner write at a time. A refusal shows the server's own words; success refetches here, and board.changed
  // refetches every other window.
  const write = (run: (key: string) => Promise<unknown>, scope: "issue" | "project" = "issue", target?: string) => {
    const key = store.key
    if (!key || store.busy) return Promise.resolve(false)
    const generation = store.generation
    const detail = store.detailGeneration
    const ref = target ?? (scope === "issue" ? store.peek : undefined) ?? key
    setStore({ busy: true, pendingWrite: { generation, ref }, failure: undefined, writeStatus: undefined })
    return run(key).then(
      () => {
        setStore({ busy: false, pendingWrite: undefined })
        if (store.generation !== generation) return false
        void loadBoard(key)
        if (scope === "issue" && detail !== store.detailGeneration) {
          if (store.peek === ref) void loadPage(ref)
          return false
        }
        if (store.peek) void loadPage(store.peek)
        return true
      },
      (error: unknown) => {
        setStore({ busy: false, pendingWrite: undefined })
        console.error("Board write failed", { ref, error })
        if (store.generation !== generation || scope === "project" || detail !== store.detailGeneration || ref !== store.peek) {
          setStore("writeStatus", { ref, message: refusal(error) ?? t("orchestra.board.write.failed") })
          return false
        }
        setStore("failure", refusal(error) ?? t("orchestra.board.write.failed"))
        return false
      },
    )
  }
  const answer = (question: { id: string; text: string; issue?: number | null }, option: string) => {
    if (!store.key) return
    const sent = replies.capture(store.key, question.id)
    return write((key) => api().answer({ key, id: question.id, option, text: sent.text.trim() || undefined })
      .then(() => replies.acknowledge(sent)), "project", t("orchestra.board.write.answer", { ref: question.issue == null ? store.key : `${store.key}-${question.issue}`, question: question.text }))
  }
  const addNote = (issue: number) => {
    const body = store.draft.trim()
    const revision = store.draftRevision
    const ref = store.peek
    if (!body) return
    // A key never leaves as a note; the owner moves it into the vault first.
    if (credential(body)) return setStore("caught", true)
    return write((key) => api().note({ key, number: String(issue), body })).then((ok) => ok && store.peek === ref && store.draftRevision === revision && setStore("draft", ""))
  }
  const toSecret = () => {
    const token = credential(store.draft)
    if (!token) return setStore("caught", false)
    setStore({ caught: false, draft: store.draft.replace(token, "").trim(), draftRevision: store.draftRevision + 1, secret: { name: "", value: token }, secretRevision: store.secretRevision + 1, secretBlocked: false, issueArea: "overview" })
    input.focusSecret()
  }
  const saveSecret = (issue: number) => {
    const secret = store.secret ? { ...store.secret } : undefined
    const revision = store.secretRevision
    if (!secret?.name.trim() || !secret.value) return
    return write((key) =>
      api().attach({ key, number: String(issue), kind: "secret", name: secret.name.trim(), value: secret.value }),
    ).then((ok) => ok && store.secretRevision === revision && setStore({ secret: undefined, secretBlocked: false }))
  }
  const attach = (ref: string, issue: number, files: readonly File[]) => {
    if (!files.length) return
    const big = files.find((file) => file.size > attachLimit)
    if (big) {
      const message = t("orchestra.board.attach.tooBig", { name: big.name })
      if (store.peek === ref) setStore("failure", message)
      if (store.peek !== ref) setStore("writeStatus", { ref, message })
      return
    }
    return write(
      (key) => Promise.all(
        files.map(async (file) =>
          api().attach({
            key,
            number: String(issue),
            kind: attachmentKind(file.type),
            name: file.name,
            mime: file.type || undefined,
            data: await encode(file),
          }),
        ),
      ),
      "issue",
      ref,
    )
  }
  const undo = (id: string) => write((key) => api().undo({ key, id }))
  const toggleProject = () =>
    write((key) => (store.snapshot?.project.status === "paused" ? api().resume({ key }) : api().pause({ key })), "project")
  const toggleIssue = (issue: Issue) =>
    write((key) =>
      issue.paused
        ? api().resumeIssue({ key, number: String(issue.number) })
        : api().pauseIssue({ key, number: String(issue.number) }),
    )
  const hold = (issue: Issue, value: boolean) => write((key) => api().hold({ key, number: String(issue.number), hold: value }))
  const listen = () =>
    sdk().event.listen((event) => {
      const details = event.details as { type: string; properties?: { project?: unknown; issue?: unknown } }
      if (details.type !== "board.changed") return
      void loadList()
      if (!store.key) return
      if (!store.snapshot || details.properties?.project !== store.snapshot.project.id) return
      void loadBoard(store.key)
      const open = store.page?.issue
      if (store.peek && (details.properties?.issue === undefined || details.properties.issue === open?.id))
        void loadPage(store.peek)
    })

  // Unsaved credentials stay only in memory. Every navigation path shares this fence, not just Escape.
  const protectSecret = () => {
    if (!store.secret) return false
    setStore({ secretBlocked: true, issueArea: "overview" })
    input.focusSecret()
    return true
  }
  const openProject = (key: string) => {
    if (protectSecret()) return
    setStore("generation", (value) => value + 1)
    channels.page?.abort()
    const held = boards.read(warmKey(key))
    setStore({ key, snapshot: held?.snapshot, boardFailed: false, trails: held?.trails ?? {}, focused: undefined, peek: undefined, full: false, creating: false, newTitle: "", newBody: "", writeStatus: undefined, createdTitle: undefined, failure: undefined, draft: "", caught: false, secret: undefined, secretBlocked: false, page: undefined, execution: undefined, executionFailed: false, detailGeneration: store.detailGeneration + 1 })
    void loadBoard(key)
  }
  const closeProject = () => {
    if (protectSecret()) return
    setStore("generation", (value) => value + 1)
    channels.board?.abort()
    channels.page?.abort()
    setStore({ key: undefined, snapshot: undefined, peek: undefined, page: undefined, full: false, failure: undefined, writeStatus: undefined, createdTitle: undefined, draft: "", caught: false, secret: undefined, secretBlocked: false, execution: undefined, executionFailed: false, detailGeneration: store.detailGeneration + 1 })
    void loadList()
  }
  const openPeek = (ref: string) => {
    if (store.peek !== ref && protectSecret()) return
    if (store.peek !== ref) setStore({ detailGeneration: store.detailGeneration + 1, draft: "", caught: false, secret: undefined, failure: undefined, issueArea: "overview", execution: undefined, executionFailed: false })
    setStore({ peek: ref, focused: ref, page: store.page?.issue.ref === ref ? store.page : undefined, pageFailed: false })
    void loadPage(ref)
  }
  const closePeek = () => {
    if (protectSecret()) return
    channels.page?.abort()
    const ref = store.peek
    setStore({ detailGeneration: store.detailGeneration + 1, peek: undefined, full: false, page: undefined, draft: "", caught: false, secret: undefined, failure: undefined, execution: undefined })
    if (ref) input.focus(ref)
  }
  const createIssue = () => {
    if (!store.newTitle.trim()) return
    const revision = store.newRevision
    const title = store.newTitle.trim()
    void write((key) => api().create({ key, title: store.newTitle.trim(), body: store.newBody }), "project").then((ok) => {
      if (!ok) return
      setStore("createdTitle", title)
      if (store.newRevision !== revision) return
      setStore({ creating: false, newTitle: "", newBody: "", createdTitle: title })
      input.focusCreate()
    })
  }

  return {
    store,
    setStore,
    extras,
    loadList,
    loadBoard,
    loadPage,
    answer,
    addNote,
    toSecret,
    saveSecret,
    attach,
    undo,
    toggleProject,
    toggleIssue,
    hold,
    listen,
    protectSecret,
    openProject,
    closeProject,
    openPeek,
    closePeek,
    createIssue,
    accept: (number: number) => write((key) => api().accept({ key, number: String(number) }), "project", `${store.key}-${number}`),
    decline: (number: number) => write((key) => api().decline({ key, number: String(number) }), "project", `${store.key}-${number}`),
  }
}
