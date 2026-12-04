// PT-BR terminology follows the existing Atlas copy, GitHub Docs dependency graph,
// and Microsoft Learn's scope-of-query documentation. Native IDs and paths remain unchanged.
export const ATLAS_WORKSPACE_COPY = {
  "orchestra.atlas.workspace.know": "Understand",
  "orchestra.atlas.workspace.operate": "Operate",
  "orchestra.atlas.workspace.operations": "Operations",
  "orchestra.atlas.workspace.facts": "Facts",
  "orchestra.atlas.workspace.factsDescription": "Statements, evidence and responsibility in the current scope.",
  "orchestra.atlas.workspace.source": "Source reference",
  "orchestra.atlas.workspace.currentFile": "Current project file",
  "orchestra.atlas.workspace.currentFileNote":
    "These are the current file contents. The recorded reference belongs to revision {{revision}}.",
  "orchestra.atlas.workspace.readCurrent": "Read current file",
  "orchestra.atlas.workspace.binary": "This source is not a text file.",
  "orchestra.atlas.workspace.sourceError": "The source could not be read. Try again.",
  "orchestra.atlas.workspace.reference": "Recorded reference",
  "orchestra.atlas.workspace.close": "Close",
  "orchestra.atlas.workspace.unknown": "Not recorded",
  "orchestra.atlas.workspace.noCatalog": "This server has not returned a structural catalogue for this read.",
  "orchestra.atlas.workspace.unavailableScope":
    "This scope is absent from the current catalogue. Return to the repository or refresh the sources.",
  "orchestra.atlas.workspace.repository": "Open repository",
  "orchestra.atlas.workspace.legacy": "Open previous exploration",
  "orchestra.atlas.workspace.querySummary": "{{count}} matching facts in the recorded scope.",
  "orchestra.atlas.workspace.consumerSummary":
    "{{count}} consumers reached through the resolved dependencies in this read.",
  "orchestra.atlas.workspace.universe": "{{files}} tracked files in the declared repository.",
  "orchestra.atlas.workspace.extraction":
    "{{indexed}} indexed; {{unindexed}} not indexed; {{unresolved}} unresolved references.",
  "orchestra.atlas.workspace.traversal": "{{count}} objects reached; {{depth}} dependency steps.",
  "orchestra.atlas.workspace.noTraversal": "Catalogue reading; no transitive impact calculation.",
  "orchestra.atlas.workspace.presentation": "{{count}} objects presented in this scope.",
  "orchestra.atlas.workspace.ownUnbound":
    "This live briefing has no source manifest. Its publication and delivery have not been verified.",
  "orchestra.atlas.workspace.ownError": "The ownership briefing could not be read.",
  "orchestra.atlas.workspace.preparation": "Context preparation",
  "orchestra.atlas.workspace.preparationDescription":
    "Review the target and the native briefing before handing work to an agent.",
  "orchestra.atlas.workspace.preparationDraft": "Draft preserved from its original scope",
  "orchestra.atlas.workspace.preparationChanged":
    "The sources changed after this draft was opened. Read the briefing again before proceeding.",
  "orchestra.atlas.workspace.preparationRead": "Read target briefing",
  "orchestra.atlas.workspace.preparationHost":
    "Agent delivery is not connected in this profile. This preview has not started a session or delivered context.",
  "orchestra.atlas.workspace.preparationRaw": "Native briefing returned by Atlas",
  "orchestra.atlas.workspace.resultChanged":
    "Sources have changed since this result. Its original evidence is preserved below.",
  "orchestra.atlas.workspace.queryError": "The reading could not be completed. Try again.",
  "orchestra.atlas.workspace.readOnly": "Read only",
  "orchestra.atlas.workspace.referenceMissing":
    "This recorded read is no longer available in this session. Its identity is preserved; refresh the investigation to read current sources.",
  "orchestra.atlas.workspace.factContext": "A statement attached to code",
  "orchestra.atlas.workspace.factFreshness": "Source freshness",
  "orchestra.atlas.workspace.factAuthorityCore": "T0 · Core fact",
  "orchestra.atlas.workspace.factAuthorityRule": "T1 · Rule",
  "orchestra.atlas.workspace.factAuthoritySuggestion": "T2 · Suggestion",
  "orchestra.atlas.workspace.factConfidenceNote":
    "Authority tier and authoring state are separate. Up-to-date sources do not imply recorded proof.",
  "orchestra.atlas.workspace.selectedObject": "Inspecting",
  "orchestra.atlas.workspace.targetSelection": "Target selection",
  "orchestra.atlas.workspace.targetUnchanged": "Selecting an object keeps this preparation target. Use the target action to change it.",
  "orchestra.atlas.workspace.factAnchor": "Code anchor",
  "orchestra.atlas.workspace.factStatus": "Recorded state",
  "orchestra.atlas.workspace.factIdentity": "Fact identity",
  "orchestra.atlas.workspace.factEvidence": "Read identity and evidence",
  "orchestra.atlas.workspace.factLocate": "Locate in the map",
  "orchestra.atlas.workspace.unlinkedAdvisory":
    "Returned by this briefing; not linked to a fact in the current snapshot.",
  "orchestra.atlas.workspace.dependencyPath": "Dependency path",
  "orchestra.atlas.workspace.preparationReopen": "Reopen preview",
  "orchestra.atlas.workspace.preparationDiscard": "Discard preview",
}

export const ATLAS_WORKSPACE_COPY_BR: Record<keyof typeof ATLAS_WORKSPACE_COPY, string> = {
  "orchestra.atlas.workspace.know": "Conhecer",
  "orchestra.atlas.workspace.operate": "Operar",
  "orchestra.atlas.workspace.operations": "Operação",
  "orchestra.atlas.workspace.facts": "Fatos",
  "orchestra.atlas.workspace.factsDescription": "Afirmações, evidências e responsabilidade no escopo atual.",
  "orchestra.atlas.workspace.source": "Referência da fonte",
  "orchestra.atlas.workspace.currentFile": "Arquivo atual do projeto",
  "orchestra.atlas.workspace.currentFileNote":
    "Este é o conteúdo atual do arquivo. A referência registrada pertence à revisão {{revision}}.",
  "orchestra.atlas.workspace.readCurrent": "Ler arquivo atual",
  "orchestra.atlas.workspace.binary": "Esta fonte não é um arquivo de texto.",
  "orchestra.atlas.workspace.sourceError": "Não foi possível ler a fonte. Tente novamente.",
  "orchestra.atlas.workspace.reference": "Referência registrada",
  "orchestra.atlas.workspace.close": "Fechar",
  "orchestra.atlas.workspace.unknown": "Não registrado",
  "orchestra.atlas.workspace.noCatalog": "O servidor não retornou um catálogo estrutural para esta leitura.",
  "orchestra.atlas.workspace.unavailableScope":
    "Este escopo não consta no catálogo atual. Volte ao repositório ou atualize as fontes.",
  "orchestra.atlas.workspace.repository": "Abrir repositório",
  "orchestra.atlas.workspace.legacy": "Abrir exploração anterior",
  "orchestra.atlas.workspace.querySummary": "{{count}} fatos encontrados no escopo registrado.",
  "orchestra.atlas.workspace.consumerSummary":
    "{{count}} consumidores alcançados pelas dependências resolvidas nesta leitura.",
  "orchestra.atlas.workspace.universe": "{{files}} arquivos rastreados no repositório declarado.",
  "orchestra.atlas.workspace.extraction":
    "{{indexed}} indexados; {{unindexed}} não indexados; {{unresolved}} referências não resolvidas.",
  "orchestra.atlas.workspace.traversal": "{{count}} objetos alcançados; {{depth}} passos de dependência.",
  "orchestra.atlas.workspace.noTraversal": "Leitura do catálogo, sem cálculo de impacto transitivo.",
  "orchestra.atlas.workspace.presentation": "{{count}} objetos apresentados neste escopo.",
  "orchestra.atlas.workspace.ownUnbound":
    "Este briefing atual não possui manifesto das fontes. Sua publicação e entrega não foram verificadas.",
  "orchestra.atlas.workspace.ownError": "Não foi possível ler o briefing de ownership.",
  "orchestra.atlas.workspace.preparation": "Preparação de contexto",
  "orchestra.atlas.workspace.preparationDescription":
    "Confira o alvo e o briefing nativo antes de entregar trabalho a um agente.",
  "orchestra.atlas.workspace.preparationDraft": "Rascunho preservado com seu escopo de origem",
  "orchestra.atlas.workspace.preparationChanged":
    "As fontes mudaram desde a abertura deste rascunho. Leia o briefing novamente antes de prosseguir.",
  "orchestra.atlas.workspace.preparationRead": "Ler briefing do alvo",
  "orchestra.atlas.workspace.preparationHost":
    "A entrega a agentes não está conectada neste perfil. Esta prévia não iniciou uma sessão nem entregou contexto.",
  "orchestra.atlas.workspace.preparationRaw": "Briefing nativo retornado pelo Atlas",
  "orchestra.atlas.workspace.resultChanged":
    "As fontes mudaram desde este resultado. Suas evidências originais estão preservadas abaixo.",
  "orchestra.atlas.workspace.queryError": "Não foi possível concluir a leitura. Tente novamente.",
  "orchestra.atlas.workspace.readOnly": "Somente leitura",
  "orchestra.atlas.workspace.referenceMissing":
    "Esta leitura registrada não está mais disponível nesta sessão. Sua identidade foi preservada; atualize a investigação para ler as fontes atuais.",
  "orchestra.atlas.workspace.factContext": "Uma afirmação ligada ao código",
  "orchestra.atlas.workspace.factFreshness": "Atualização da fonte",
  "orchestra.atlas.workspace.factAuthorityCore": "T0 · Fato central",
  "orchestra.atlas.workspace.factAuthorityRule": "T1 · Regra",
  "orchestra.atlas.workspace.factAuthoritySuggestion": "T2 · Sugestão",
  "orchestra.atlas.workspace.factConfidenceNote":
    "O nível de autoridade e o estado de autoria são independentes. Fontes em dia não significam prova registrada.",
  "orchestra.atlas.workspace.selectedObject": "Em inspeção",
  "orchestra.atlas.workspace.targetSelection": "Escolha do alvo",
  "orchestra.atlas.workspace.targetUnchanged": "Selecionar um objeto mantém este alvo de preparação. Use a ação de alvo para alterá-lo.",
  "orchestra.atlas.workspace.factAnchor": "Âncora no código",
  "orchestra.atlas.workspace.factStatus": "Estado registrado",
  "orchestra.atlas.workspace.factIdentity": "Identidade do fato",
  "orchestra.atlas.workspace.factEvidence": "Identidade da leitura e evidências",
  "orchestra.atlas.workspace.factLocate": "Localizar no mapa",
  "orchestra.atlas.workspace.unlinkedAdvisory":
    "Retornado por este briefing; sem vínculo com um fato do snapshot atual.",
  "orchestra.atlas.workspace.dependencyPath": "Caminho de dependência",
  "orchestra.atlas.workspace.preparationReopen": "Reabrir prévia",
  "orchestra.atlas.workspace.preparationDiscard": "Descartar prévia",
}
