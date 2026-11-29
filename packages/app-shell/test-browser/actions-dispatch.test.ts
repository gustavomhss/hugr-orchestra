import { describe, expect, test } from "bun:test"
import { Actions } from "@orchestra/schema/actions"
import { createComponent } from "solid-js"
import { createStore } from "solid-js/store"
import { render } from "solid-js/web"
import { createActionsCommands } from "../src/orchestra/actions/commands"
import { fixture, located } from "../src/orchestra/actions/commands.fixture"
import { initial, type Dialog, type Model } from "../src/orchestra/actions/contract"
import { createRequestOwner } from "../src/orchestra/actions/requests"
import { DOMFormData } from "../happydom"
import { solidDom } from "./solid-dom"

const { Dialogs }: typeof import("../src/orchestra/actions/dialogs") = await import(solidDom("../src/orchestra/actions/dialogs", import.meta.dir))
const binding: Actions.Binding = { id: Actions.BindingID.make("ab_native"), revision: 7, remote: "origin", projectID: "1234",
  projectPath: "acme/widgets", directory: "/repo/native", provider: { kind: "github", hostname: "github.com", apiOrigin: "https://api.github.com" } }
const workflow: Actions.Workflow = { id: "42", bindingID: binding.id, name: "CI", path: ".github/workflows/ci.yml",
  defaultRef: "native-default", state: "active", dispatchable: true }
const graph = (ref = "native-default"): Actions.Graph => ({ source: { bindingID: binding.id, path: workflow.path, ref,
  version: "a".repeat(40), text: "native source", editable: false }, state: "complete", jobs: [], diagnostics: [],
  triggers: { workflow_dispatch: { inputs: { debug: { type: "boolean", default: false }, target: { type: "choice", options: ["linux", "windows"], default: "linux" } } } } })
const run: Actions.Run = { id: "101", bindingID: binding.id, workflowID: workflow.id, name: "CI", commit: "b".repeat(40), ref: "native-default",
  status: "completed", conclusion: "failure", attempt: 2, event: "workflow_dispatch" }

function deferred<T>() {
  const result: { resolve?: (value: T) => void } = {}
  const promise = new Promise<T>((resolve) => { result.resolve = resolve })
  return { promise, resolve(value: T) { result.resolve?.(value) } }
}

function unexpected(): never { throw new Error("Unexpected model boundary") }

// happydom.ts restores Bun's FormData, which cannot read a Happy DOM form; dialogs read the form synchronously on submit.
function submit(host: Element) {
  const native = globalThis.FormData
  globalThis.FormData = DOMFormData
  try { control<HTMLFormElement>(host, "form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })) }
  finally { globalThis.FormData = native }
}

/** Render real dialogs; inject only native reads and command submission, never Solid or eligibility. */
function dialogFixture(options: { dialog?: Dialog; deferred?: boolean; provider?: Actions.ProviderKind; conclusion?: string
  deny?: "run.retry" | "run.retryFailed"; dir?: "ltr" | "rtl"; dispatchRef?: string; workflow?: Actions.Workflow; api?: ReturnType<typeof fixture>["api"] } = {}) {
  const selected = options.workflow ?? workflow
  const [state, setState] = createStore({ ...initial(), binding: { ...binding, provider: options.provider === "gitlab"
    ? { kind: "gitlab" as const, hostname: "gitlab.com", apiOrigin: "https://gitlab.com" } : binding.provider } })
  setState({ workflows: { status: "ready", value: { items: [{ ...selected, defaultRef: options.dispatchRef ?? selected.defaultRef }], capturedAt: 1 } },
    capabilities: { status: "ready", value: (["run.retry", "run.retryFailed"] as const)
      .map((operation) => ({ operation, state: operation === options.deny ? "unavailable" as const : "available" as const, observedAt: 1 })) },
    run: { status: "ready", value: { ...run, conclusion: options.conclusion ?? run.conclusion } },
    dialog: options.dialog ?? { kind: "dispatch", workflowID: selected.id } })
  const requests: { workflowID: string; ref: string; signal: AbortSignal; response: ReturnType<typeof deferred<Actions.Graph>> }[] = []
  const submitted: unknown[] = []
  const owner = createRequestOwner()
  const commands = options.api && createActionsCommands({ api: options.api, owner, state: () => state, update: (patch) => setState(patch) })
  commands?.dialog(state.dialog)
  let submission: Promise<void> | undefined
  const model = {
    state,
    dialog(dialog?: Dialog) {
      if (commands) commands.dialog(dialog)
      else setState({ dialog })
    },
    submit(payload: unknown) {
      submitted.push(payload)
      submission = commands?.submit(payload) ?? Promise.resolve()
      return submission
    },
    inspectWorkflow(workflowID: string, ref: string, signal: AbortSignal) {
      const response = deferred<Actions.Graph>()
      requests.push({ workflowID, ref, signal, response })
      if (!options.deferred) response.resolve(graph(ref))
      return response.promise
    },
    async resourceScopes(): Promise<Actions.ResourcePage> { return { items: [], capturedAt: 1 } },
    navigate: unexpected, filter: unexpected, selectBinding: unexpected, refresh: unexpected, more: unexpected,
    connect: unexpected, removeBinding: unexpected, download: unexpected, previewLog: unexpected, editSource: unexpected,
    validateSource: unexpected, discardSource: unexpected, resourceAction: unexpected, workflowState: unexpected, dispose: unexpected,
  } satisfies Model
  const host = document.body.appendChild(document.createElement("div"))
  host.dir = options.dir ?? "ltr"
  const dispose = render(() => createComponent(Dialogs, {
    model,
    t: (key, params) => params?.name ? `${key}(${params.name})` : key,
  }), host)
  return {
    state, setState, host, model, requests, submitted,
    get submission() { return submission },
    [Symbol.dispose]() { dispose(); commands?.dispose(); owner.dispose(); host.remove() },
  }
}

function control<T extends Element>(host: Element, selector: string) {
  const element = host.querySelector<T>(selector)
  if (!element) throw new Error(`Missing rendered control: ${selector}`)
  return element
}

function editRef(host: Element, value: string) {
  const ref = control<HTMLInputElement>(host, 'input[name="ref"]')
  ref.value = value
  ref.dispatchEvent(new Event("input", { bubbles: true }))
}

describe("Actions dispatch DOM", () => {
  ;(["github", "gitlab"] as const).forEach((provider) => test(`${provider} dispatch submits the reviewed workflow once and closing the confirmation submits nothing`, async () => {
    const selected = provider === "github" ? workflow : { ...workflow, id: "gitlab:project:1234:pipeline", path: ".gitlab-ci.yml", state: "configured" }
    const ref = "main"
    const dispatchPath = `/api/actions/workflow/${binding.id}/${encodeURIComponent(selected.id)}/dispatch`
    using http = fixture(provider, (request) => {
      if (request.method !== "POST" || new URL(request.url).pathname !== dispatchPath) return
      const prepared = http.receipts.at(-1)
      if (!prepared) throw new Error("Missing prepared dispatch receipt")
      return located({ operation: { ...prepared, state: "accepted", result: { runID: "9101" } } })
    })
    using scope = dialogFixture({ provider, workflow: selected, deferred: true, dispatchRef: ref, api: http.api })
    const dialog = control<HTMLDialogElement>(scope.host, "dialog")
    const review = async (index: number) => {
      await Bun.sleep(0)
      expect(scope.requests).toHaveLength(index + 1)
      const inspection = scope.requests[index]
      expect(inspection).toMatchObject({ workflowID: selected.id, ref })
      inspection.response.resolve({ ...graph(ref), source: { ...graph(ref).source, path: selected.path },
        ...(provider === "github" ? { triggers: { workflow_dispatch: {} } } : { header: { spec: { inputs: {} } } }) })
      await Bun.sleep(0)
      expect(dialog.open).toBe(true)
      expect(control(dialog, "#actions-dialog-title").textContent).toBe(provider === "github"
        ? "orchestra.actions.dispatchWorkflow(CI)" : "orchestra.actions.dispatchPipeline")
      expect(control(dialog, "#actions-dialog-detail").textContent).toBe(`orchestra.actions.dispatchDetail.${provider}`)
      expect(control<HTMLInputElement>(dialog, 'input[name="ref"]').value).toBe(ref)
      expect(control<HTMLButtonElement>(dialog, 'button[type="submit"]').disabled).toBe(false)
      expect(http.requests).toEqual([])
    }

    await review(0)
    control<HTMLButtonElement>(dialog, 'footer button[type="button"]').click()
    await Bun.sleep(0)
    expect(scope.state.dialog).toBeUndefined()
    expect(dialog.open).toBe(false)
    expect(scope.submitted).toEqual([])
    expect(http.requests).toEqual([])
    expect(http.intents).toEqual([])
    expect(http.receipts).toEqual([])

    scope.model.dialog({ kind: "dispatch", workflowID: selected.id })
    await review(1)
    submit(scope.host)
    submit(scope.host)
    expect(scope.submitted).toHaveLength(1)
    await scope.submission
    const target = { workflowID: selected.id, path: selected.path, ref }
    expect(http.intents).toHaveLength(1)
    expect(http.intents[0]).toMatchObject({
      kind: "workflow.dispatch",
      binding: { id: binding.id, revision: binding.revision },
      target,
      expected: { commit: "a".repeat(40), sourceVersion: "b".repeat(40) },
    })
    expect(http.requests.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
      ["GET", `/api/actions/workflow/${binding.id}/source`],
      ["POST", `/api/actions/operation/${binding.id}`],
      ["POST", dispatchPath],
    ])
    expect(await http.requests[2].json()).toMatchObject({ id: "aop_native", input: { provider, ref } })
    expect(scope.state.operation).toMatchObject({ id: "aop_native", target, state: "accepted", result: { runID: "9101" } })
    expect(scope.state.dialog).toBeUndefined()
  }))

  ;(["ltr", "rtl"] as const).forEach((dir) => test(`${dir}: whitespace-only ref edit preserves typed controls, choices and submitted values`, async () => {
    using scope = dialogFixture({ dir })
    await Bun.sleep(0)
    const debug = control<HTMLInputElement>(scope.host, 'input[name="input:debug"]')
    const target = control<HTMLSelectElement>(scope.host, 'select[name="input:target"]')
    debug.checked = true
    target.value = "1"
    editRef(scope.host, " native-default  ")
    await Bun.sleep(0)
    expect(scope.requests).toHaveLength(1)
    expect(scope.requests[0].signal.aborted).toBe(false)
    expect(control(scope.host, 'input[name="input:debug"]')).toBe(debug)
    expect(control(scope.host, 'select[name="input:target"]')).toBe(target)
    expect(debug.checked).toBe(true)
    expect(target.value).toBe("1")
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(false)
    submit(scope.host)
    await Bun.sleep(0)
    expect(scope.submitted).toEqual([{ provider: "github", ref: "native-default", inputs: { debug: true, target: "windows" } }])
  }))

  test("real ref ABA aborts both old generations; ignored late reads cannot install fields", async () => {
    using scope = dialogFixture({ deferred: true })
    await Bun.sleep(0)
    editRef(scope.host, "other-ref")
    await Bun.sleep(0)
    editRef(scope.host, "native-default")
    await Bun.sleep(0)
    expect(scope.requests.map((item) => item.ref)).toEqual(["native-default", "other-ref", "native-default"])
    expect(scope.requests[0].signal.aborted).toBe(true)
    expect(scope.requests[1].signal.aborted).toBe(true)
    scope.requests[0].response.resolve(graph())
    await Bun.sleep(0)
    expect(scope.host.querySelector('input[name="input:debug"]')).toBeNull()
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(true)
    scope.requests[2].response.resolve({ ...graph(), triggers: { workflow_dispatch: { inputs: { fresh: { type: "string", default: "new-definition" } } } } })
    await Bun.sleep(0)
    const fresh = control<HTMLInputElement>(scope.host, 'input[name="input:fresh"]')
    expect(fresh.value).toBe("new-definition")
    scope.requests[1].response.resolve(graph("other-ref"))
    await Bun.sleep(0)
    expect(control(scope.host, 'input[name="input:fresh"]')).toBe(fresh)
    expect(scope.host.querySelector('input[name="input:debug"]')).toBeNull()
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(false)
  })
})

describe("Actions retry modes DOM", () => {
  test("denied run.retry leaves failed-only retry requestable and denies tampered all-mode submit", async () => {
    using scope = dialogFixture({ dialog: { kind: "retry", runID: run.id }, deny: "run.retry" })
    await Bun.sleep(0)
    const mode = control<HTMLSelectElement>(scope.host, 'select[name="mode"]')
    expect(mode.value).toBe("failed")
    expect(control<HTMLOptionElement>(mode, 'option[value="failed"]').disabled).toBe(false)
    expect(control<HTMLOptionElement>(mode, 'option[value="all"]').disabled).toBe(true)
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(false)
    submit(scope.host)
    await Bun.sleep(0)
    expect(scope.submitted).toEqual([{ provider: "github", mode: "failed" }])
    mode.value = "all"
    mode.dispatchEvent(new Event("change", { bubbles: true }))
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(true)
    submit(scope.host)
    await Bun.sleep(0)
    expect(scope.submitted).toEqual([{ provider: "github", mode: "failed" }])
    expect(scope.requests).toEqual([])
  })

  ;[{ deny: "run.retryFailed" as const }, { conclusion: "success" }].forEach((options) => test(`native-valid default selects all when failed-only mode unavailable: ${JSON.stringify(options)}`, async () => {
    using scope = dialogFixture({ ...options, dialog: { kind: "retry", runID: run.id } })
    await Bun.sleep(0)
    const mode = control<HTMLSelectElement>(scope.host, 'select[name="mode"]')
    expect(mode.value).toBe("all")
    expect(control<HTMLOptionElement>(mode, 'option[value="failed"]').disabled).toBe(true)
    expect(control<HTMLOptionElement>(mode, 'option[value="all"]').disabled).toBe(false)
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(false)
    submit(scope.host)
    await Bun.sleep(0)
    expect(scope.submitted).toEqual([{ provider: "github", mode: "all" }])
  }))

  test("revoking selected mode disables submit and forced submission cannot call command boundary", async () => {
    using scope = dialogFixture({ dialog: { kind: "retry", runID: run.id } })
    await Bun.sleep(0)
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(false)
    scope.setState("capabilities", { status: "ready", value: [{ operation: "run.retryFailed", state: "unavailable", observedAt: 2 }] })
    expect(control<HTMLSelectElement>(scope.host, 'select[name="mode"]').value).toBe("failed")
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(true)
    submit(scope.host)
    await Bun.sleep(0)
    expect(scope.submitted).toEqual([])
  })

  test("historical attempt blocks both retry modes", async () => {
    using scope = dialogFixture({ dialog: { kind: "retry", runID: run.id } })
    await Bun.sleep(0)
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(false)
    scope.setState("route", { view: "run", runID: run.id, attempt: 1 })
    const mode = control<HTMLSelectElement>(scope.host, 'select[name="mode"]')
    expect(control<HTMLOptionElement>(mode, 'option[value="failed"]').disabled).toBe(true)
    expect(control<HTMLOptionElement>(mode, 'option[value="all"]').disabled).toBe(true)
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(true)
  })

  test("GitLab failed mode maps to native run.retry capability, never run.retryFailed", async () => {
    using scope = dialogFixture({ provider: "gitlab", dialog: { kind: "retry", runID: run.id }, deny: "run.retryFailed" })
    await Bun.sleep(0)
    const mode = control<HTMLSelectElement>(scope.host, 'select[name="mode"]')
    expect(mode.value).toBe("failed")
    expect(mode.querySelector('option[value="all"]')).toBeNull()
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(false)
    scope.setState("capabilities", { status: "ready", value: [{ operation: "run.retry", state: "unavailable", observedAt: 2 }] })
    expect(control<HTMLOptionElement>(mode, 'option[value="failed"]').disabled).toBe(true)
    expect(control<HTMLButtonElement>(scope.host, 'button[type="submit"]').disabled).toBe(true)
    submit(scope.host)
    await Bun.sleep(0)
    expect(scope.submitted).toEqual([])
  })
})
