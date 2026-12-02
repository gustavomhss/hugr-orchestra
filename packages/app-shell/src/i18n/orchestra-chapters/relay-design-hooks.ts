// Hook library and rule-editor copy. Terminology follows the existing Hooks dictionary;
// search/filter and state terms were cross-checked with Mozilla pt-BR and Microsoft Learn pt-BR.
export const RELAY_DESIGN_HOOKS_COPY = {
  "orchestra.hooks.library.description":
    "Rules that watch agent activity. Publish a hook, then install it in this project.",
  "orchestra.hooks.library.search": "Search hooks",
  "orchestra.hooks.library.results": "Showing {{shown}} of {{total}}",
  "orchestra.hooks.filter.label": "Filter hooks",
  "orchestra.hooks.filter.all": "All hooks",
  "orchestra.hooks.filter.active": "Active",
  "orchestra.hooks.filter.paused": "Paused",
  "orchestra.hooks.filter.draft": "Drafts",
  "orchestra.hooks.filter.attention": "Needs attention",
  "orchestra.hooks.filter.emptyTitle": "No hooks match",
  "orchestra.hooks.filter.emptyBody": "Try a different name or show all hooks.",
  "orchestra.hooks.filter.clear": "Clear filters",
  "orchestra.hooks.head.state": "Project status",
  "orchestra.hooks.head.activity": "Last activity",
  "orchestra.hooks.rule.whenHint": "Choose the event this hook listens for.",
  "orchestra.hooks.rule.thenHint": "Actions run in the order shown.",
  "orchestra.hooks.rule.conditionEmpty": "Every matching event continues to the actions.",
}

export const RELAY_DESIGN_HOOKS_COPY_BR: Record<keyof typeof RELAY_DESIGN_HOOKS_COPY, string> = {
  "orchestra.hooks.library.description":
    "Regras que acompanham a atividade dos agentes. Publique um hook e instale neste projeto.",
  "orchestra.hooks.library.search": "Pesquisar hooks",
  "orchestra.hooks.library.results": "Mostrando {{shown}} de {{total}}",
  "orchestra.hooks.filter.label": "Filtrar hooks",
  "orchestra.hooks.filter.all": "Todos os hooks",
  "orchestra.hooks.filter.active": "Ativos",
  "orchestra.hooks.filter.paused": "Pausados",
  "orchestra.hooks.filter.draft": "Rascunhos",
  "orchestra.hooks.filter.attention": "Precisam de atenção",
  "orchestra.hooks.filter.emptyTitle": "Nenhum hook encontrado",
  "orchestra.hooks.filter.emptyBody": "Tente outro nome ou mostre todos os hooks.",
  "orchestra.hooks.filter.clear": "Limpar filtros",
  "orchestra.hooks.head.state": "Estado no projeto",
  "orchestra.hooks.head.activity": "Última atividade",
  "orchestra.hooks.rule.whenHint": "Escolha o evento que este hook observa.",
  "orchestra.hooks.rule.thenHint": "As ações são executadas na ordem mostrada.",
  "orchestra.hooks.rule.conditionEmpty": "Todo evento correspondente segue para as ações.",
}
