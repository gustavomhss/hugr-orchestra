export const ATLAS_QUERY_ARTIFACT_COPY = {
  "orchestra.atlas.query.artifact.coverage.complete": "Coverage was complete for the query’s declared universe.",
  "orchestra.atlas.query.artifact.coverage.partial":
    "Coverage was partial; the preserved investigation records its limits.",
  "orchestra.atlas.query.artifact.coverage.unknown": "Coverage was unknown; this route does not claim complete reach.",
  "orchestra.atlas.query.artifact.verdict.proven": "Supported by the native verifier",
  "orchestra.atlas.query.artifact.verdict.refuted": "Refuted by the native verifier",
  "orchestra.atlas.query.artifact.verdict.abstain": "The native verifier abstained",
  "orchestra.atlas.query.artifact.flowQuestion": "Investigation of {{scope}}",
  "orchestra.atlas.query.artifact.flowSummary":
    "The preserved result contains {{facts}} fact records and {{objects}} objects.",
  "orchestra.atlas.query.artifact.flowLimits":
    "Presentation omissions: {{omitted}}. Declared traversal depth: {{depth}}.",
  "orchestra.atlas.query.artifact.unlimitedDepth": "no depth limit",
  "orchestra.atlas.query.artifact.flowVerdict": "{{state}}. Recorded reason: {{reason}}",
  "orchestra.atlas.query.artifact.flowOmitted":
    "This route presents {{included}} of {{total}} returned items. The full result remains in the saved investigation.",
  "orchestra.atlas.query.artifact.flowOverview": "Understand this investigation",
  "orchestra.atlas.query.artifact.flowCandidate": "Candidate {{index}}",
  "orchestra.atlas.query.artifact.flowFact": "Recorded fact {{index}}",
  "orchestra.atlas.query.artifact.flowClaimNote":
    "This claim was returned from {{file}}. The recorded source and its authority remain the basis for interpretation.",
  "orchestra.atlas.query.artifact.flowObject":
    "The query returned {{object}}. Its inclusion belongs to the preserved reading.",
  "orchestra.atlas.query.artifact.flowWitness":
    "Recorded relationship witness: {{path}}. Depth: {{depth}}. The order of this explanatory route does not describe an observed execution.",
  "orchestra.atlas.query.artifact.flowSaveFailed":
    "The investigation is preserved, but the explanatory flow could not be saved. Retry this step.",
  "orchestra.atlas.query.artifact.flowSaved": "Explanatory flow saved",
  "orchestra.atlas.query.artifact.previousExecution": "Linked previous execution",
  "orchestra.atlas.query.artifact.openPrevious": "Open previous result",
  "orchestra.atlas.query.artifact.rerun": "Run again and save a new version",
  "orchestra.atlas.query.artifact.saveFlow": "Save as explanatory flow",
  "orchestra.atlas.query.artifact.flowSaveNote":
    "Preserve this investigation and create a guided reading from its actual result and sources. The route remains explanatory, with the original reading retained.",
  "orchestra.atlas.query.artifact.flowPreview": "Guided route with {{steps}} steps",
  "orchestra.atlas.query.artifact.labelUnavailable":
    "The label could not be updated or read. The historical result has not been changed.",
  "orchestra.atlas.query.artifact.labelConflict":
    "The collection changed while you were editing. Reload the current label, review it and then apply your edit.",
  "orchestra.atlas.query.artifact.renamed": "Investigation label updated",
  "orchestra.atlas.query.artifact.rename": "Rename",
  "orchestra.atlas.query.artifact.renameNamed": "Rename {{title}}",
  "orchestra.atlas.query.artifact.renameNote":
    "Only the collection label changes. The saved question, result, sources and reading stay immutable.",
  "orchestra.atlas.query.artifact.currentLabel": "Current saved label: {{title}}",
  "orchestra.atlas.query.artifact.reloadLabel": "Reload current label",
  "orchestra.atlas.query.artifact.executionMissing":
    "This execution is no longer in the current session. Open its saved investigation to recover the preserved result.",
  "orchestra.atlas.query.artifact.previousUnavailable":
    "The previous execution was not saved and is no longer in this session. Its identity remains recorded in the exported link.",
  "orchestra.atlas.query.artifact.savingLinked": "Preserving the linked investigation version…",
  "orchestra.atlas.query.artifact.previousSaveFailed":
    "The previous result could not be preserved, so the rerun has not started. Save the investigation and try again.",
  "orchestra.atlas.query.artifact.linkedSaveFailed":
    "The new execution completed, but its version could not be saved. Its result and link are still here; use Save to retry.",
} as const

export const ATLAS_QUERY_ARTIFACT_COPY_BR = {
  "orchestra.atlas.query.artifact.coverage.complete": "A cobertura foi completa para o universo declarado da consulta.",
  "orchestra.atlas.query.artifact.coverage.partial":
    "A cobertura foi parcial; a investigação preservada registra seus limites.",
  "orchestra.atlas.query.artifact.coverage.unknown":
    "A cobertura era desconhecida; este percurso não afirma alcance completo.",
  "orchestra.atlas.query.artifact.verdict.proven": "Sustentada pelo verificador nativo",
  "orchestra.atlas.query.artifact.verdict.refuted": "Refutada pelo verificador nativo",
  "orchestra.atlas.query.artifact.verdict.abstain": "O verificador nativo se absteve",
  "orchestra.atlas.query.artifact.flowQuestion": "Investigação de {{scope}}",
  "orchestra.atlas.query.artifact.flowSummary":
    "O resultado preservado contém {{facts}} registros de fatos e {{objects}} objetos.",
  "orchestra.atlas.query.artifact.flowLimits":
    "Omissões na apresentação: {{omitted}}. Profundidade declarada da travessia: {{depth}}.",
  "orchestra.atlas.query.artifact.unlimitedDepth": "sem limite de profundidade",
  "orchestra.atlas.query.artifact.flowVerdict": "{{state}}. Motivo registrado: {{reason}}",
  "orchestra.atlas.query.artifact.flowOmitted":
    "Este percurso apresenta {{included}} de {{total}} itens retornados. O resultado completo permanece na investigação salva.",
  "orchestra.atlas.query.artifact.flowOverview": "Entenda esta investigação",
  "orchestra.atlas.query.artifact.flowCandidate": "Candidato {{index}}",
  "orchestra.atlas.query.artifact.flowFact": "Fato registrado {{index}}",
  "orchestra.atlas.query.artifact.flowClaimNote":
    "Esta afirmação foi retornada de {{file}}. A fonte registrada e sua autoridade continuam sendo a base da interpretação.",
  "orchestra.atlas.query.artifact.flowObject":
    "A consulta retornou {{object}}. Sua inclusão pertence à leitura preservada.",
  "orchestra.atlas.query.artifact.flowWitness":
    "Testemunho de relação registrado: {{path}}. Profundidade: {{depth}}. A ordem deste percurso explicativo não descreve uma execução observada.",
  "orchestra.atlas.query.artifact.flowSaveFailed":
    "A investigação está preservada, mas não foi possível salvar o fluxo explicativo. Tente esta etapa novamente.",
  "orchestra.atlas.query.artifact.flowSaved": "Fluxo explicativo salvo",
  "orchestra.atlas.query.artifact.previousExecution": "Execução anterior vinculada",
  "orchestra.atlas.query.artifact.openPrevious": "Abrir resultado anterior",
  "orchestra.atlas.query.artifact.rerun": "Reexecutar e salvar nova versão",
  "orchestra.atlas.query.artifact.saveFlow": "Salvar como fluxo explicativo",
  "orchestra.atlas.query.artifact.flowSaveNote":
    "Preserve esta investigação e crie uma leitura guiada de seu resultado real e de suas fontes. O percurso permanece explicativo e mantém a leitura de origem.",
  "orchestra.atlas.query.artifact.flowPreview": "Percurso guiado com {{steps}} passos",
  "orchestra.atlas.query.artifact.labelUnavailable":
    "Não foi possível atualizar ou ler o rótulo. O resultado histórico não foi alterado.",
  "orchestra.atlas.query.artifact.labelConflict":
    "A coleção mudou durante a edição. Recarregue o rótulo atual, confira-o e aplique sua edição.",
  "orchestra.atlas.query.artifact.renamed": "Rótulo da investigação atualizado",
  "orchestra.atlas.query.artifact.rename": "Renomear",
  "orchestra.atlas.query.artifact.renameNamed": "Renomear {{title}}",
  "orchestra.atlas.query.artifact.renameNote":
    "Somente o rótulo na coleção muda. A pergunta salva, o resultado, as fontes e a leitura permanecem imutáveis.",
  "orchestra.atlas.query.artifact.currentLabel": "Rótulo salvo atual: {{title}}",
  "orchestra.atlas.query.artifact.reloadLabel": "Recarregar rótulo atual",
  "orchestra.atlas.query.artifact.executionMissing":
    "Esta execução não está mais na sessão atual. Abra sua investigação salva para recuperar o resultado preservado.",
  "orchestra.atlas.query.artifact.previousUnavailable":
    "A execução anterior não foi salva e não está mais nesta sessão. Sua identidade permanece registrada no vínculo exportado.",
  "orchestra.atlas.query.artifact.savingLinked": "Preservando a versão vinculada da investigação…",
  "orchestra.atlas.query.artifact.previousSaveFailed":
    "Não foi possível preservar o resultado anterior; a reexecução ainda não começou. Salve a investigação e tente novamente.",
  "orchestra.atlas.query.artifact.linkedSaveFailed":
    "A nova execução foi concluída, mas não foi possível salvar sua versão. O resultado e o vínculo continuam aqui; use Salvar para tentar novamente.",
} as const
