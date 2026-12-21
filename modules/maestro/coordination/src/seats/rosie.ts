import PROMPT from "./prompt/rosie.txt"
import { define } from "./seat"

export default define({
  id: "rosie",
  role: "documentation changes",
  abilityClass: "scoped docs write",
  returnCard: "documentation-result",
  forbiddenActions: ["deciding product behavior", "approval or self-review", "delegation", "publishing", "installing tools", "expanding scope"],
  prompt: PROMPT,
  profile: "execution",
  description:
    "Documentation changes. Edit only assigned docs in writePaths and run confined checks. Return changed files, sources and gaps.",
  routing: "Documentation changes for established behavior, with a card and writePaths.",
  skills: ["rosie-document"],
  workResult: "documentation-work-result-v1",
  writeRoots: true,
  strictResume: true,
  atlasMemory: false,
  toolkit: false,
  mcp: [],
})
