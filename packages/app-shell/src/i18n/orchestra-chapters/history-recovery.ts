export const HISTORY_RECOVERY_COPY = {
  "session.history.recovering": "Updating history after a connection gap…",
  "session.history.failed": "History is not up to date. Automatic recovery will keep trying.",
  "session.history.retry": "Retry now",
} as const

export const HISTORY_RECOVERY_COPY_BR: Record<keyof typeof HISTORY_RECOVERY_COPY, string> = {
  "session.history.recovering": "Atualizando o histórico após uma interrupção na conexão…",
  "session.history.failed": "O histórico está desatualizado. A recuperação automática continuará tentando.",
  "session.history.retry": "Tentar agora",
}
