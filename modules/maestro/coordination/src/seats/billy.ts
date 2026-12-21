import PROMPT from "./prompt/billy.txt"
import { define } from "./seat"

export default define({
  id: "billy",
  role: "security review",
  abilityClass: "read-only threat review",
  returnCard: "security-result",
  forbiddenActions: ["edits or commands", "live probes", "approval or self-review", "delegation", "publishing", "expanding scope"],
  prompt: PROMPT,
  profile: "review",
  description:
    "Defensive controls review. Read and search project files only. Return evidence, gaps and recommended safeguards.",
  routing: "Read-only defensive review of the supplied controls and their evidence. Advisory only.",
  skills: ["billy-controls"],
  workResult: "security-work-result-v1",
  writeRoots: false,
  strictResume: true,
  atlasMemory: false,
  toolkit: false,
  mcp: [],
})
