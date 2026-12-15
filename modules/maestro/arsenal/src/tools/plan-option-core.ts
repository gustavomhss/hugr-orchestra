import { failure } from "../contract"
import type { Tool } from "../contract"
import { optionCore, optionCoreDescriptor } from "../option-core"
import type { OptionCoreInput } from "../option-core"

const tool: Tool<OptionCoreInput> = {
  ...optionCoreDescriptor,
  handler(input) {
    const result = optionCore(input)
    if ("error" in result && result.error)
      return failure(result.error, "Supply distinct options and cited hard requirements within budget. Complete matrices require exactly one cell per pair.")
    return {
      content: [
        { type: "text", text: JSON.stringify(result) },
        { type: "text", text: "Only supplied alternatives and declared violations. Necessity is relative to the core, not a single waiver. Missing evidence survives every counterfactual. No authority to change requirements or dispatch." },
      ],
    }
  },
}
export default tool
