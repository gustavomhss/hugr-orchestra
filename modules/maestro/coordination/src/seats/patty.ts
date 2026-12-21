import PROMPT from "./prompt/patty.txt"
import { define } from "./seat"

export default define({
  id: "patty",
  role: "frontend execution",
  abilityClass: "scoped repository write",
  returnCard: "frontend-result",
  forbiddenActions: ["approval or self-review", "delegation", "publishing", "installing tools", "expanding scope"],
  prompt: PROMPT,
  profile: "execution",
  description:
    "Frontend execution. Edit only dispatch writePaths and run confined checks. Return changed files, evidence and gaps.",
  routing: "Interface changes in the assigned components, with a card and writePaths.",
  skills: ["patty-interface"],
  workResult: "frontend-work-result-v1",
  writeRoots: true,
  strictResume: true,
  atlasMemory: false,
  toolkit: false,
  mcp: [],
})
