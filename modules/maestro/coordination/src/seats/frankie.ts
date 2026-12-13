import PROMPT from "./prompt/frankie.txt"
import { define } from "./seat"

export default define({
  id: "frankie",
  role: "process audit",
  abilityClass: "read-only process/ledger audit",
  returnCard: "audit-result",
  forbiddenActions: ["edits or commands", "approval or self-review", "delegation", "publishing", "expanding scope"],
  prompt: PROMPT,
  profile: "review",
  description:
    "Process audit. Read and search project files only. Return the scope, traceable facts and missing or inconsistent evidence.",
  routing: "Read-only process audit of a decision, ledger or evidence trail. Advisory only.",
  skills: ["frankie-evidence"],
  workResult: "audit-work-result-v1",
  writeRoots: false,
  strictResume: true,
  atlasMemory: false,
  toolkit: false,
  mcp: [],
})
