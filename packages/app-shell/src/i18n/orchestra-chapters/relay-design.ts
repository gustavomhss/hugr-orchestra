export const RELAY_DESIGN_COPY = {
  "orchestra.relay.design.workflowDescription": "Reusable workflows. A clear purpose and checks for every step.",
  "orchestra.relay.design.workflowGuide": "How workflows work",
} as const

export const RELAY_DESIGN_COPY_BR = {
  "orchestra.relay.design.workflowDescription":
    "Workflows reutilizáveis. Um objetivo claro e verificações em cada etapa.",
  "orchestra.relay.design.workflowGuide": "Como os workflows funcionam",
} satisfies Record<keyof typeof RELAY_DESIGN_COPY, string>
