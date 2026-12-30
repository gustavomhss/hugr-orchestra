// Feature-owned copy uses the existing English fallback and reviewed Brazilian Portuguese overlay.
export const PROTECTED_CHECKPOINT_COPY = {
  "ui.messagePart.protected.title": "Protected context at checkpoint ({{count}})",
  "ui.messagePart.protected.historical": "Historical snapshot, not the current rule list.",
  "ui.messagePart.protected.ownerHuman": "Owner: user",
  "ui.messagePart.protected.ownerDelegator": "Owner: delegator",
  "ui.messagePart.protected.rule": "Rule",
  "ui.messagePart.protected.decision": "Owner decision",
  "ui.messagePart.protected.agreed": "Agreed decision",
  "ui.messagePart.protected.empty": "No protected rules or decisions in this checkpoint.",
  "ui.messagePart.protected.range": "{{from}}–{{to}} of {{count}}",
} as const

export const PROTECTED_CHECKPOINT_COPY_BR: Record<keyof typeof PROTECTED_CHECKPOINT_COPY, string> = {
  "ui.messagePart.protected.title": "Contexto protegido no checkpoint ({{count}})",
  "ui.messagePart.protected.historical": "Registro histórico, não é a lista de regras atual.",
  "ui.messagePart.protected.ownerHuman": "Responsável: usuário",
  "ui.messagePart.protected.ownerDelegator": "Responsável: delegador",
  "ui.messagePart.protected.rule": "Regra",
  "ui.messagePart.protected.decision": "Decisão do responsável",
  "ui.messagePart.protected.agreed": "Decisão acordada",
  "ui.messagePart.protected.empty": "Nenhuma regra ou decisão protegida neste checkpoint.",
  "ui.messagePart.protected.range": "{{from}}–{{to}} de {{count}}",
}
