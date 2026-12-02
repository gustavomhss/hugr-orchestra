import { describe, expect, test } from "bun:test"
import type { Agent } from "@/v2-wire"
import { mixedEngineCatalog } from "@/testing/model-execution-fixture"

import {
  agentAvatar,
  agentDraft,
  agentFileInput,
  agentFileTarget,
  agentModels,
  agentRole,
  configurableAgent,
  editablePermissions,
  agentRoster,
  agentUnavailable,
  draftError,
  inheritedAction,
  isMaestro,
  mcpPermission,
  PERMISSION_TOOLS,
  permissionChoice,
  removeInput,
  restoreInput,
} from "./agents-roster"

const agent = (name: string, mode: Agent["mode"], hidden = false): Agent => ({
  name,
  native: false,
  mode,
  hidden,
  permission: [],
  options: {},
})

describe("Agents roster", () => {
  test("excludes hidden agents and marks subagents", () => {
    expect(
      agentRoster([agent("maestro", "primary"), agent("research", "subagent"), agent("secret", "all", true)]),
    ).toEqual([
      { agent: agent("maestro", "primary"), subagent: false, chat: true },
      { agent: agent("research", "subagent"), subagent: true, chat: false },
    ])
  })

  test("only maestro opens chat, whatever the other agents' modes; an empty roster stays empty", () => {
    expect(
      agentRoster([
        agent("build", "primary"),
        agent("maestro", "primary"),
        agent("review", "all"),
        agent("research", "subagent"),
      ]).map((item) => item.chat),
    ).toEqual([false, true, false, false])
    expect(agentRoster([])).toEqual([])
  })

  test("a renamed maestro still opens chat, and no other agent can take its name", () => {
    expect(
      agentRoster([
        { ...agent("Conductor", "primary"), id: "maestro" },
        { ...agent("maestro", "subagent"), id: "impostor" },
      ]).map((item) => item.chat),
    ).toEqual([true, false])
  })

  test("only missing or unsupported endpoints are unavailable", () => {
    expect(agentUnavailable(new Error("missing", { cause: { status: 404 } }))).toBe(true)
    expect(agentUnavailable(new Error("unsupported", { cause: { status: 405 } }))).toBe(true)
    expect(agentUnavailable(new Error("failed", { cause: { status: 500 } }))).toBe(false)
    expect(agentUnavailable(new Error("offline"))).toBe(false)
  })
})

describe("Agent editor", () => {
  const plan: Agent = {
    ...agent("plan", "primary"),
    description: "Plans work",
    model: { providerID: "example", modelID: "reasoner" },
    steps: 7,
    prompt: "Resolved prompt",
    permission: [
      { permission: "*", pattern: "*", action: "allow" },
      { permission: "external_directory", pattern: "*", action: "ask" },
      { permission: "bash", pattern: "*", action: "ask" },
      { permission: "edit", pattern: "*", action: "deny" },
      { permission: "bash", pattern: "git *", action: "allow" },
    ],
  }
  const file = {
    path: "/repo/.orchestra/agent/plan.md",
    exists: true,
    revision: "r1",
    system: "File prompt",
    permission: { edit: "deny" as const, bash: { "git *": "allow" as const }, question: "allow" as const },
  }

  test("seeds from the project file before the resolved agent and marks pattern maps as custom", () => {
    const draft = agentDraft(plan, file)
    expect(draft).toMatchObject({
      name: "plan",
      mode: "primary",
      description: "Plans work",
      model: "",
      steps: "7",
      system: "File prompt",
    })
    expect(draft.permission.edit).toBe("deny")
    expect(draft.permission.bash).toBe("custom")
    expect(draft.permission.read).toBe("inherit")
    expect(Object.keys(draft.permission)).toEqual([...PERMISSION_TOOLS])
    expect(agentDraft(undefined, undefined)).toMatchObject({ name: "", mode: "subagent", model: "", steps: "" })
  })

  test("places changed actions last and keeps untouched patterns and unlisted tools in order", () => {
    const ordered = {
      ...file,
      permission: {
        "*": "ask" as const,
        edit: "deny" as const,
        bash: { "git *": "allow" as const },
        question: "allow" as const,
      },
    }
    const draft = agentDraft(plan, ordered)
    draft.permission.edit = "allow"
    draft.permission.read = "ask"
    expect(Object.entries(agentFileInput(draft, ordered, plan).permission ?? {})).toEqual([
      ["*", "ask"],
      ["bash", { "git *": "allow" }],
      ["question", "allow"],
      ["read", "ask"],
      ["edit", "allow"],
    ])
    draft.permission.edit = "inherit"
    draft.permission.bash = "deny"
    expect(Object.entries(agentFileInput(draft, ordered, plan).permission ?? {})).toEqual([
      ["*", "ask"],
      ["question", "allow"],
      ["read", "ask"],
      ["bash", "deny"],
    ])
  })

  test("a trailing wildcard cannot silently undo an explicit Deny selection", () => {
    const overridden = { ...file, permission: { bash: "deny" as const, "*": "allow" as const } }
    const draft = agentDraft(plan, overridden)
    expect(draft.permission.bash).toBe("custom")
    expect(Object.entries(agentFileInput(draft, overridden, plan).permission ?? {})).toEqual([
      ["bash", "deny"],
      ["*", "allow"],
    ])
    draft.permission.bash = "deny"
    expect(Object.entries(agentFileInput(draft, overridden, plan).permission ?? {})).toEqual([
      ["*", "allow"],
      ["bash", "deny"],
    ])
  })

  test("permission choices expose overridden scalars and retain late MCP file choices", () => {
    expect(permissionChoice({ bash: "deny", "*": "allow" }, "bash")).toBe("custom")
    expect(permissionChoice({ bash: "deny", "*": "deny" }, "bash")).toBe("deny")
    expect(permissionChoice({ "docs_*": "deny" }, "docs_*")).toBe("deny")
    expect(permissionChoice({ "docs_*": "deny", docs_search: "allow" }, "docs_*")).toBe("custom")
    expect(permissionChoice({ "docs_*": { "*": "ask" } }, "docs_*")).toBe("custom")
    expect(permissionChoice(undefined, "docs_*")).toBe("inherit")
  })

  test("question-mark overrides are explicit and a new Deny follows the preserved custom rule", () => {
    const overridden = { ...file, permission: { bash: "deny" as const, "b?sh": "allow" as const } }
    const draft = agentDraft(plan, overridden)
    expect(draft.permission.bash).toBe("custom")
    expect(agentFileInput(draft, overridden, plan).permission).toEqual(overridden.permission)
    draft.permission.bash = "deny"
    expect(Object.entries(agentFileInput(draft, overridden, plan).permission ?? {})).toEqual([
      ["b?sh", "allow"],
      ["bash", "deny"],
    ])
    expect(permissionChoice({ bash: "deny", "b?sh": "deny" }, "bash")).toBe("deny")
    expect(permissionChoice({ bash: "deny", "b??sh": "allow" }, "bash")).toBe("deny")
  })

  test("overlapping MCP families are custom until an explicit action follows them; disjoint rules stay intact", () => {
    const overridden = {
      ...file,
      permission: { "docs_*": "deny" as const, "*_search": "allow" as const, "other_*": { "*": "ask" as const } },
    }
    const draft = agentDraft(plan, overridden, ["docs"])
    expect(draft.permission["docs_*"]).toBe("custom")
    expect(agentFileInput(draft, overridden, plan).permission).toEqual(overridden.permission)
    draft.permission["docs_*"] = "deny"
    expect(Object.entries(agentFileInput(draft, overridden, plan).permission ?? {})).toEqual([
      ["*_search", "allow"],
      ["other_*", { "*": "ask" }],
      ["docs_*", "deny"],
    ])
    expect(permissionChoice({ "docs_*": "deny", "other_*": "allow" }, "docs_*")).toBe("deny")
    expect(permissionChoice({ "docs_*": "deny", "*_search": "deny" }, "docs_*")).toBe("deny")
  })

  test("Windows server folding is consistent while drafting, displaying and writing a permission change", () => {
    const windows = {
      ...file,
      path: "C:\\repo\\.orchestra\\agent\\plan.md",
      permission: { bash: "deny" as const, "B?SH": "allow" as const },
    }
    const draft = agentDraft(plan, windows)
    expect(draft.permission.bash).toBe("custom")
    expect(permissionChoice(windows.permission, "bash", windows.path)).toBe("custom")
    draft.permission.bash = "deny"
    expect(Object.entries(agentFileInput(draft, windows, plan).permission ?? {})).toEqual([
      ["B?SH", "allow"],
      ["bash", "deny"],
    ])
    expect(
      inheritedAction([{ permission: "B?SH", pattern: "*", action: "allow" }], "bash", undefined, windows.path),
    ).toBe("allow")
  })

  test("gives each configured MCP server one rule over all its tools, named as core names them", () => {
    expect(mcpPermission("hugr-composer")).toBe("hugr-composer_*")
    expect(mcpPermission("my server.v2")).toBe("my_server_v2_*")
    const withServer = { ...file, permission: { "hugr-composer_*": "deny" as const } }
    const draft = agentDraft(plan, withServer, ["hugr-composer", "docs"])
    expect(Object.keys(draft.permission)).toEqual([...PERMISSION_TOOLS, "hugr-composer_*", "docs_*"])
    expect(draft.permission["hugr-composer_*"]).toBe("deny")
    draft.permission["hugr-composer_*"] = "allow"
    draft.permission["docs_*"] = "deny"
    expect(agentFileInput(draft, withServer, plan).permission).toEqual({ "hugr-composer_*": "allow", "docs_*": "deny" })
    draft.permission["hugr-composer_*"] = "inherit"
    expect(agentFileInput(draft, withServer, plan).permission).toEqual({ "docs_*": "deny" })
    expect(agentFileInput(agentDraft(plan, withServer), withServer, plan).permission).toEqual({
      "hugr-composer_*": "deny",
    })
  })

  test("never freezes a resolved value the file does not set; the file's own values stay editable", () => {
    const untouched = agentDraft(plan, undefined)
    expect(agentFileInput(untouched, { path: file.path, exists: false, revision: "" }, plan)).toEqual({
      permission: {},
      revision: "",
    })
    const draft = agentDraft(plan, file)
    draft.description = "Plans carefully"
    draft.steps = " "
    draft.system = ""
    expect(agentFileInput(draft, file, plan)).toEqual({
      description: "Plans carefully",
      permission: { edit: "deny", bash: { "git *": "allow" }, question: "allow" },
      revision: "r1",
    })
    const created = { ...agentDraft(undefined, undefined), name: "new", description: "New", steps: "4" }
    expect(agentFileInput(created, undefined, undefined)).toEqual({
      mode: "subagent",
      description: "New",
      steps: 4,
      permission: {},
      revision: "",
    })
  })

  test("Maestro is found by its stable id, or by its name when the server sends no id", () => {
    expect(isMaestro(agent("maestro", "primary"))).toBe(true)
    expect(isMaestro({ ...agent("Conductor", "primary"), id: "maestro" })).toBe(true)
    expect(isMaestro({ ...agent("maestro", "primary"), id: "conductor" })).toBe(false)
    expect(isMaestro(agent("Maestro", "primary"))).toBe(false)
    expect(isMaestro(undefined)).toBe(false)
  })

  test("Maestro stays primary whatever its file or the server says, so a save writes it back as primary", () => {
    const maestro = { ...agent("maestro", "subagent"), id: "maestro" }
    const handEdited = {
      path: "/repo/.orchestra/agent/maestro.md",
      exists: true,
      revision: "m1",
      mode: "subagent" as const,
      disable: true,
    }
    const draft = agentDraft(maestro, handEdited)
    expect(draft.mode).toBe("primary")
    // `disable` is left out, so the save drops it from the file too.
    expect(agentFileInput(draft, handEdited, maestro)).toEqual({ mode: "primary", permission: {}, revision: "m1" })
    // An explicit primary override also repairs malformed lower-priority configuration.
    const missing = { path: handEdited.path, exists: false, revision: "" }
    expect(agentFileInput(agentDraft(maestro, missing), missing, maestro)).toEqual({
      mode: "primary",
      permission: {},
      revision: "",
    })
    // Other agents still take the file's mode first.
    expect(agentDraft(plan, { ...file, mode: "subagent" }).mode).toBe("subagent")
  })

  test("native and unknown ownership keep their resolved mode and cannot send lifecycle or policy edits", () => {
    const native = { ...plan, id: "future-native-seat", native: true, mode: "subagent" as const }
    const local = { ...file, mode: "primary" as const }
    const draft = agentDraft(native, local)
    expect(configurableAgent(native)).toBe(false)
    expect(editablePermissions(native)).toBe(false)
    expect(draft.mode).toBe("subagent")
    draft.mode = "all"
    draft.description = "Revised remit"
    draft.permission.edit = "allow"
    const payload = agentFileInput(draft, local, native)
    expect(payload).not.toHaveProperty("mode")
    expect(payload).not.toHaveProperty("disable")
    expect(payload.permission).toEqual(local.permission)
    expect(payload.description).toBe("Revised remit")
    const unknown = { ...native, native: undefined }
    expect(configurableAgent(unknown)).toBe(false)
    expect(editablePermissions(unknown)).toBe(false)
    expect(agentDraft(unknown, local).mode).toBe("subagent")
    expect(agentFileInput(draft, local, unknown)).not.toHaveProperty("mode")
    expect(configurableAgent(plan)).toBe(true)
    expect(editablePermissions(plan)).toBe(true)
    expect(configurableAgent(undefined)).toBe(true)
    expect(editablePermissions({ ...native, id: "maestro" })).toBe(true)
  })

  test("roles describe access without turning every primary or all-mode agent into a coordinator", () => {
    expect(agentRole({ ...plan, id: "maestro", name: "Renamed" })).toBe("coordinator")
    expect(agentRole({ ...plan, id: "direct-seat" })).toBe("primary")
    expect(agentRole({ ...plan, mode: "all" })).toBe("all")
    expect(agentRole({ ...plan, id: "other", name: "maestro", mode: "subagent" })).toBe("subagent")
  })

  test("model choices respect host execution without inferring an engine from a saved model", () => {
    const providers = [...mixedEngineCatalog().all.values()]
    const choices = (engine?: Agent["engine"]) =>
      agentModels(providers, engine).flatMap((group) => group.models.map((model) => model.value))
    expect(choices()).not.toContain("anthropic/claude-host")
    expect(choices("orchestra")).not.toContain("anthropic/claude-host")
    expect(choices("claude-code")).toContain("anthropic/claude-host")
    expect(choices("orchestra")).toContain("anthropic#api-key/claude-api")
    expect(choices("claude-code")).not.toContain("custom/host-only-model")
    expect(choices()).toContain("custom/api-model")
  })

  test("disabling keeps the file's own fields and its revision", () => {
    expect(removeInput(file)).toEqual({
      description: undefined,
      mode: undefined,
      model: undefined,
      steps: undefined,
      system: "File prompt",
      permission: file.permission,
      disable: true,
      revision: "r1",
    })
    expect(removeInput(undefined)).toMatchObject({ disable: true })
  })

  test("restoring writes the same definition without disable", () => {
    const restored = restoreInput({ ...file, disable: true })
    expect(restored).toEqual({ ...removeInput(file), disable: undefined })
    expect(JSON.parse(JSON.stringify(restored))).not.toHaveProperty("disable")
    expect(restored.revision).toBe("r1")
  })

  test("validates the name, duplicates on create and a positive whole turn allowance", () => {
    const draft = agentDraft(undefined, undefined)
    for (const name of ["../x", "con", "a".repeat(65), ""])
      expect(draftError({ ...draft, name }, [], true)).toBe("name")
    expect(draftError({ ...draft, name: "Plan" }, ["plan"], true)).toBe("duplicate")
    expect(draftError({ ...draft, name: "plan" }, ["plan"], false)).toBeUndefined()
    for (const steps of ["0", "-1", "1.5", "2e3", "x"])
      expect(draftError({ ...draft, name: "a", steps }, [], true)).toBe("steps")
    expect(draftError({ ...draft, name: "a", steps: "20" }, [], true)).toBeUndefined()
  })

  test("display names never become file targets or filename validation inputs", () => {
    const renamed = { ...plan, id: "backend", name: "Equipe de serviços / 后端" }
    const draft = agentDraft(renamed, file)
    expect(agentFileTarget(draft, renamed)).toBe("backend")
    expect(draftError(draft, ["backend"], false)).toBeUndefined()
    draft.name = "A new display label"
    expect(agentFileTarget(draft, renamed)).toBe("backend")
    expect(agentFileTarget({ ...draft, name: " new-seat " }, undefined)).toBe("new-seat")
  })

  test("inherits without a file model and retains an explicit choice equal to the resolved model", () => {
    const draft = agentDraft(plan, file)
    expect(draft.model).toBe("")
    draft.model = "example/reasoner"
    expect(agentFileInput(draft, file, plan).model).toBe("example/reasoner")
    const explicit = { ...file, model: "openrouter/team/reasoner" }
    expect(agentDraft(plan, explicit).model).toBe("openrouter/team/reasoner")
    expect(agentFileInput(agentDraft(plan, explicit), explicit, plan).model).toBe("openrouter/team/reasoner")
    draft.model = ""
    expect(agentFileInput(draft, explicit, plan).model).toBeUndefined()
  })

  test("an avatar is written only when chosen, and a seat without one shows its own portrait", () => {
    expect(agentFileInput(agentDraft(plan, file), file, plan).avatar).toBeUndefined()
    const picked = { ...agentDraft(plan, file), avatar: "lib:set2-07" }
    expect(agentFileInput(picked, file, plan).avatar).toBe("lib:set2-07")
    const chosen = { ...file, avatar: "lib:set2-07" }
    expect(agentDraft(plan, chosen).avatar).toBe("lib:set2-07")
    expect(removeInput(chosen).avatar).toBe("lib:set2-07")
    expect(agentFileInput({ ...agentDraft(plan, chosen), avatar: "" }, chosen, plan).avatar).toBeUndefined()
    expect(agentAvatar({ ...plan, id: "backend" })).toBe("lib:seat-backend")
    expect(agentAvatar({ ...plan, id: "backend", avatar: "lib:nova" })).toBe("lib:nova")
  })

  test("Maestro identity and primary mode are fixed even if a draft is tampered with", () => {
    const maestro = { ...plan, id: "maestro", name: "Renamed conductor" }
    const draft = agentDraft(maestro, file)
    expect(draft.name).toBe("maestro")
    draft.mode = "subagent"
    expect(agentFileInput(draft, file, maestro).mode).toBe("primary")
    expect(agentFileTarget(draft, maestro)).toBe("maestro")
  })

  test("the inherited action ignores only this agent's own override", () => {
    expect(inheritedAction(plan.permission, "edit", "deny")).toBe("allow")
    expect(inheritedAction(plan.permission, "edit", undefined)).toBe("deny")
    expect(inheritedAction(plan.permission, "bash", { "git *": "allow" })).toBe("ask")
    expect(inheritedAction(plan.permission, "external_directory", undefined)).toBe("ask")
    expect(inheritedAction(plan.permission, "read", undefined)).toBe("allow")
    expect(inheritedAction([], "read", undefined)).toBeUndefined()
  })
})
