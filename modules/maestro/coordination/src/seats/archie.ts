import PROMPT from "./prompt/archie.txt"
import { define } from "./seat"

export default define({
  id: "archie",
  role: "product, architecture, specification and planning",
  abilityClass: "scoped proposal authoring",
  returnCard: "upstream-result",
  forbiddenActions: [
    "inventing owner facts or approval",
    "product implementation",
    "dispatch or workflow execution",
    "delegation",
    "self-approval or acceptance claims",
    "commit, push, branch, merge or pull request",
    "installing tools",
    "working around permission denials or safety holds",
    "editing Atlas memory files",
  ],
  prompt: PROMPT,
  profile: "execution",
  profileKey: "upstream",
  description:
    "Upstream product, architecture, specification and planning specialist. Use it to author or revise requirements, technical proposals, roadmaps, decomposition, tasks, work packages and briefs, and to draft reusable Relay workflows or event hooks for owner review. Edits only dispatch writePaths; native draft tools create unpublished proposals. Returns attributed proposals, source references, blockers and next actions. Does not implement products, approve scope, dispatch work or execute workflows.",
  labelEnv: "HUGR_UPSTREAM_NAME",
  routing: "Plans before code: requirements, specs, decompositions, work packages and briefs for work that needs one.",
  planner: true,
  skills: ["archie-plan", "archie-work-package", "archie-workflow", "archie-hook"],
  workResult: "upstream-work-result-v1",
  writeRoots: true,
  strictResume: true,
  atlasMemory: true,
  toolkit: false,
})
