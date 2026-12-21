import { resolveTemplate } from "@solid-primitives/i18n"
import type { useLanguage } from "@/context/language"

export const SESSION_RECOVERY_COPY = {
  "common.retry": "Retry",
  "session.archive.unavailable": "Archive unavailable on this server",
  "session.restore.unavailable": "Restore unavailable on this server",
  "session.restore.title": "Restore session",
  "session.archived.title": "Archived sessions",
  "session.archived.description": "Restore archived sessions in this directory.",
  "session.archived.empty": "No archived sessions in this directory.",
  "session.archived.loadFailed": "Could not load archived sessions.",
  "session.subagentModels.loadFailed": "Could not load subagent models.",
  "session.subagentModels.unsupported": "Subagent models unavailable on this server",
  "session.subagentModels.denyAll": "No models allowed. Subagent delegation is disabled.",
  "session.review.detailFailed": "Could not load changes for {{file}}.",
  "session.review.noVcs.createGit.confirm": "Create a Git repository in {{directory}}? Existing sessions will stay available as history. To continue working in the Git project, start a new session.",
  "session.review.noVcs.createGit.created": "Git repository created",
  "session.review.noVcs.createGit.unconfirmed": "Orchestra could not confirm the new Git project.",
  "session.review.noVcs.createGit.newSession": "Start a new session in {{directory}}. Your existing session history is still available.",
} as const

// Feature-owned English fallback; registered locale translations take precedence.
export function sessionRecoveryLanguage(language: ReturnType<typeof useLanguage>) {
  return {
    ...language,
    t: (key: Parameters<typeof language.t>[0] | keyof typeof SESSION_RECOVERY_COPY, params?: Record<string, string | number | boolean>) => {
      const translated = language.t(key as Parameters<typeof language.t>[0], params)
      if (translated && translated !== key) return translated
      const fallback = SESSION_RECOVERY_COPY[key as keyof typeof SESSION_RECOVERY_COPY]
      return fallback ? resolveTemplate(fallback, params ?? {}) : translated
    },
  }
}

export const SESSION_RECOVERY_COPY_BR: Record<keyof typeof SESSION_RECOVERY_COPY, string> = {
  "common.retry": "Tentar de novo",
  "session.archive.unavailable": "Arquivamento indisponível neste servidor",
  "session.restore.unavailable": "Restauração indisponível neste servidor",
  "session.restore.title": "Restaurar sessão",
  "session.archived.title": "Sessões arquivadas",
  "session.archived.description": "Restaure as sessões arquivadas neste diretório.",
  "session.archived.empty": "Nenhuma sessão arquivada neste diretório.",
  "session.archived.loadFailed": "Não foi possível carregar as sessões arquivadas.",
  "session.subagentModels.loadFailed": "Não foi possível carregar os modelos de subagentes.",
  "session.subagentModels.unsupported": "Modelos de subagentes indisponíveis neste servidor",
  "session.subagentModels.denyAll": "Nenhum modelo permitido. A delegação para subagentes está desativada.",
  "session.review.detailFailed": "Não foi possível carregar as alterações de {{file}}.",
  "session.review.noVcs.createGit.confirm": "Criar um repositório Git em {{directory}}? As sessões existentes continuarão disponíveis para consulta. Para continuar trabalhando no projeto Git, inicie uma nova sessão.",
  "session.review.noVcs.createGit.created": "Repositório Git criado",
  "session.review.noVcs.createGit.unconfirmed": "O Orchestra não conseguiu confirmar o novo projeto Git.",
  "session.review.noVcs.createGit.newSession": "Inicie uma nova sessão em {{directory}}. O histórico das sessões existentes continua disponível.",
}
