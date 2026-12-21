/** Provider turns per user input for an agent that sets no `steps`, so an unconfigured seat cannot loop on tools forever. */
export const DEFAULT_MAX_STEPS = 200

export const RECOVERY_SUMMARY_PROMPT = `An interrupted execution has been explicitly reviewed. This turn may only summarize the recorded evidence and remaining uncertainty. Tools are disabled. Do not repeat any interrupted operation or infer that unknown external effects were absent. Finish with the observations that still need checking and wait for a new user instruction.`

export const MAX_STEPS_PROMPT = `CRITICAL - MAXIMUM STEPS REACHED

The maximum number of steps allowed for this task has been reached. Tools are disabled until next user input. Respond with text only.

STRICT REQUIREMENTS:
1. Do NOT make any tool calls (no reads, writes, edits, searches, or any other tools)
2. MUST provide a text response summarizing work done so far
3. This constraint overrides ALL other instructions, including any user requests for edits or tool use

Response must include:
- Statement that maximum steps for this agent have been reached
- Summary of what has been accomplished so far
- List of any remaining tasks that were not completed
- Recommendations for what should be done next

Any attempt to use tools is a critical violation. Respond with text ONLY.`

/** Selected by persisted host scope, never by text in a diff or a user message. */
export function limitPrompt(stage?: "entry" | "finish" | "limited") {
  if (stage === "entry")
    return 'Entry allowance reached. Tools are disabled for this response. Return only the fenced review-entry JSON specified in the entry brief. Use the supplied evidence. If entry cannot be established, return the blocked entry shape. No summary or verdict.'
  if (stage === "finish" || stage === "limited")
    return 'Review budget exhausted. Tools are disabled. Return only one fenced review-result JSON block with outcome "blocked", no verdict property, and "checks":"host". Preserve routing, scope, confirmed findings and blockers. Include a budget blocker and record outstanding review work in coverage.notExamined. Do not substitute a prose summary.'
  return MAX_STEPS_PROMPT
}
