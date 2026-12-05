export const ATLAS_HOST_V2_COPY = {
  "orchestra.atlas.host.destinationSummary": "Destination and effect",
  "orchestra.atlas.host.previewFiles.one": "{{n}} file in this preview",
  "orchestra.atlas.host.previewFiles.other": "{{n}} files in this preview",
  "orchestra.atlas.host.noFileDestinations": "This preview includes no file destinations.",
  "orchestra.atlas.host.emptyFilesRecovery":
    "Discard this preview, check the project and scope, then prepare a new preview.",
  "orchestra.atlas.host.newFiles.one": "{{n}} new file",
  "orchestra.atlas.host.newFiles.other": "{{n}} new files",
  "orchestra.atlas.host.replacedFiles.one": "{{n}} file to replace",
  "orchestra.atlas.host.replacedFiles.other": "{{n}} files to replace",
  "orchestra.atlas.host.reviewFile": "Review {{path}}",
  "orchestra.atlas.host.fullDestination": "Full destination",
  "orchestra.atlas.host.fullDestinationNamed": "Full destination for {{path}}",
  "orchestra.atlas.host.reviewDestinations": "Expand a destination to check its full path. Select a file name to review its content.",
  "orchestra.atlas.host.requestRefused": "Request refused",
  "orchestra.atlas.host.untranslatedReason": "The interface has no translation for this reason code.",
  "orchestra.atlas.host.reasonDetails": "Reason details",
  "orchestra.atlas.host.retryAfterReview": "Retry after review",
  "orchestra.atlas.host.retryReview":
    "Review the project, target, agent and rules. Retrying rechecks this preview's sources.",
  "orchestra.atlas.host.retryReviewFiles":
    "Review the project, target, file destinations and rules. Retrying rechecks this preview's sources.",
  "orchestra.atlas.host.blockedRecovery":
    "This recorded operation is blocked. Review its reason before discarding the preview and preparing from the current reading.",
  "orchestra.atlas.host.viewNextAction": "View next action",
  "orchestra.atlas.host.nextAction": "Next action",
  "orchestra.atlas.host.discardFilesNote":
    "Discarding removes only this preview. Files already written remain in the project.",
  "orchestra.atlas.host.discardSessionNote":
    "Discarding removes only this preview. It does not delete or stop the created session.",
  "orchestra.atlas.host.projectRoot": "Project root",
  "orchestra.atlas.host.reviewTarget": "Review the target",
  "orchestra.atlas.host.taskTarget": "Task to resume",
  "orchestra.atlas.host.scopeTarget": "Scope to prepare",
  "orchestra.atlas.host.reviewContent": "Prepared content",
  "orchestra.atlas.host.reviewFiles": "Files to review",
  "orchestra.atlas.host.fileDigests": "File hashes",
  "orchestra.atlas.host.reconcileEffect":
    "Resends the original request with the same operation identity. Returns the recorded result, or attempts the pending work after checking its sources again.",
  "orchestra.atlas.host.recoveryDescription":
    "Inspect the original preparation and recorded outcome. This view restores an existing operation without preparing a new one.",
  "orchestra.atlas.host.readUnavailable":
    "The current catalog is unavailable. This operation keeps its original sources. The host checks whether it can return the recorded result or continue the pending work.",
  "orchestra.atlas.host.openOperation": "Open recorded operation",
  "orchestra.atlas.host.operationUnavailable":
    "This operation could not be restored. Retry its recorded identity before creating another operation.",
  "orchestra.atlas.host.contextDescription":
    "Prepare the working context for a specific agent. Review the exact content and its sources before creating a session.",
  "orchestra.atlas.host.contextPurpose": "Preview for a new session",
  "orchestra.atlas.host.reopenPurpose": "Review the existing preparation",
  "orchestra.atlas.host.ownershipPurpose": "Review the responsibility files before writing them to this project.",
  "orchestra.atlas.host.ownershipDescription":
    "Prepare the local responsibility files for this object. Review their content before writing them to this project.",
  "orchestra.atlas.host.resumeDescription":
    "Review the selected memory, its original context and the current rules before continuing in a new session.",
  "orchestra.atlas.host.stages": "Preparation stages",
  "orchestra.atlas.host.stage.prepare": "Prepare",
  "orchestra.atlas.host.stage.review": "Review",
  "orchestra.atlas.host.stage.writeFiles": "Write files",
  "orchestra.atlas.host.stage.validate": "Validate",
  "orchestra.atlas.host.stage.deliver": "Deliver",
  "orchestra.atlas.host.member": "Agent receiving the context",
  "orchestra.atlas.host.originBound": "Resume from the selected checkpoint",
  "orchestra.atlas.host.currentMemory": "Start with current memory",
  "orchestra.atlas.host.stale":
    "The current reading has changed. This preview retains its original sources. Prepare a new preview to use the new reading.",
  "orchestra.atlas.host.ownershipReadingChanged":
    "The current reading has changed. This operation retains its original files and sources. Check and continue this same operation to confirm its result.",
  "orchestra.atlas.host.operationReadingChanged":
    "The current reading has changed. This operation retains its original content and sources. Check and continue this same operation to confirm its result.",
  "orchestra.atlas.host.refreshReading": "Prepare from the current reading",
  "orchestra.atlas.host.prepareBlocked": "The sources do not support this preparation. Review the reason below.",
  "orchestra.atlas.host.prepareFailed": "Could not prepare the context. Try again when the connection is available.",
  "orchestra.atlas.host.ownershipPrepareFailed":
    "Could not prepare the local files. Try preparing the preview again.",
  "orchestra.atlas.host.executeBlocked": "The operation was not confirmed. Review the reason before continuing.",
  "orchestra.atlas.host.blockedReceipt":
    "This receipt records a blocked operation. It does not confirm any changes.",
  "orchestra.atlas.host.uncertain":
    "The result could not be confirmed. Check and continue this same operation before starting another one.",
  "orchestra.atlas.host.reason": "Recorded reason",
  "orchestra.atlas.host.preparing": "Preparing preview…",
  "orchestra.atlas.host.preparePreview": "Prepare preview",
  "orchestra.atlas.host.preview": "Ready for review",
  "orchestra.atlas.host.materializationOnly":
    "This preview covers local files. Commit, branch publication and pull request are separate actions.",
  "orchestra.atlas.host.deliveryNote":
    "The content below will be delivered to a new session after current rules are checked again.",
  "orchestra.atlas.host.provenance": "Sources and identity",
  "orchestra.atlas.host.reading": "Source reading",
  "orchestra.atlas.host.governance": "Current governance",
  "orchestra.atlas.host.memory": "Memory reading",
  "orchestra.atlas.host.checkpoint": "Checkpoint event",
  "orchestra.atlas.host.previousSession": "Original session",
  "orchestra.atlas.host.operation": "Operation",
  "orchestra.atlas.host.contextContent": "Context to deliver",
  "orchestra.atlas.host.ownershipContent": "Responsibilities and rules",
  "orchestra.atlas.host.replaceFile": "Replace existing file",
  "orchestra.atlas.host.createFile": "Create file",
  "orchestra.atlas.host.before": "Before",
  "orchestra.atlas.host.after": "After",
  "orchestra.atlas.host.limitations": "Source limitations",
  "orchestra.atlas.host.limitationsNote": "These limits describe what Atlas could read from the sources used in this preview. The operation result is shown separately.",
  "orchestra.atlas.host.limitationsDetails": "View original source details",
  "orchestra.atlas.host.start": "Start the agent after delivery",
  "orchestra.atlas.host.startNote": "Allow the selected model to begin working with this context.",
  "orchestra.atlas.host.filesEffect": "The action below writes the listed files in this project.",
  "orchestra.atlas.host.startEffect": "Creates one session, delivers this context and starts the selected model.",
  "orchestra.atlas.host.sessionEffect": "Creates one session with this context, ready for you to continue.",
  "orchestra.atlas.host.executing": "Confirming operation…",
  "orchestra.atlas.host.reconcile": "Check and continue operation",
  "orchestra.atlas.host.materialize": "Write reviewed files",
  "orchestra.atlas.host.createAndStart": "Create session and start",
  "orchestra.atlas.host.createSession": "Create session with context",
  "orchestra.atlas.host.materialized": "Local files confirmed",
  "orchestra.atlas.host.operationRecorded": "Operation recorded",
  "orchestra.atlas.host.receiptIdentity": "Full operation identity",
  "orchestra.atlas.host.receiptFiles.one": "{{n}} file destination in the receipt",
  "orchestra.atlas.host.receiptFiles.other": "{{n}} file destinations in the receipt",
  "orchestra.atlas.host.receiptNoPaths": "This receipt records the operation without listing any file destinations.",
  "orchestra.atlas.host.delivered": "Context delivered",
  "orchestra.atlas.host.uncertainTitle": "Result not yet confirmed",
  "orchestra.atlas.host.started": "The session was created and its start was requested.",
  "orchestra.atlas.host.localFiles":
    "The receipt confirms that the files were written in this project. Git publication remains a separate step.",
  "orchestra.atlas.host.waitingSession": "The session is ready with the reviewed context.",
  "orchestra.atlas.host.openSession": "Open session",
  "orchestra.atlas.host.activityError":
    "Could not load operation receipts. The recorded memory remains available below.",
}

export const ATLAS_HOST_V2_COPY_PT_BR = {
  "orchestra.atlas.host.destinationSummary": "Destino e efeito",
  "orchestra.atlas.host.previewFiles.one": "Arquivos nesta prévia: {{n}}",
  "orchestra.atlas.host.previewFiles.other": "Arquivos nesta prévia: {{n}}",
  "orchestra.atlas.host.noFileDestinations": "Esta prévia não informa destinos de arquivos.",
  "orchestra.atlas.host.emptyFilesRecovery":
    "Descarte esta prévia, confira o projeto e o escopo e prepare uma nova prévia.",
  "orchestra.atlas.host.newFiles.one": "{{n}} arquivo novo",
  "orchestra.atlas.host.newFiles.other": "{{n}} arquivos novos",
  "orchestra.atlas.host.replacedFiles.one": "{{n}} arquivo a substituir",
  "orchestra.atlas.host.replacedFiles.other": "{{n}} arquivos a substituir",
  "orchestra.atlas.host.reviewFile": "Revisar {{path}}",
  "orchestra.atlas.host.fullDestination": "Destino completo",
  "orchestra.atlas.host.fullDestinationNamed": "Destino completo de {{path}}",
  "orchestra.atlas.host.reviewDestinations": "Expanda um destino para conferir o caminho completo. Selecione o nome do arquivo para revisar seu conteúdo.",
  "orchestra.atlas.host.requestRefused": "Solicitação recusada",
  "orchestra.atlas.host.untranslatedReason": "A interface não tem uma tradução para este código de motivo.",
  "orchestra.atlas.host.reasonDetails": "Detalhes do motivo",
  "orchestra.atlas.host.retryAfterReview": "Tentar novamente após a revisão",
  "orchestra.atlas.host.retryReview":
    "Confira projeto, alvo, agente e regras. A nova tentativa revalida as fontes desta prévia.",
  "orchestra.atlas.host.retryReviewFiles":
    "Confira projeto, alvo, destinos dos arquivos e regras. A nova tentativa revalida as fontes desta prévia.",
  "orchestra.atlas.host.blockedRecovery":
    "Esta operação registrada está bloqueada. Confira o motivo antes de descartar a prévia e preparar outra a partir da leitura atual.",
  "orchestra.atlas.host.viewNextAction": "Ver próxima ação",
  "orchestra.atlas.host.nextAction": "Próxima ação",
  "orchestra.atlas.host.discardFilesNote":
    "Descartar remove apenas esta prévia. Os arquivos já gravados permanecem no projeto.",
  "orchestra.atlas.host.discardSessionNote":
    "Descartar remove apenas esta prévia. Isso não exclui nem interrompe a sessão criada.",
  "orchestra.atlas.host.projectRoot": "Raiz do projeto",
  "orchestra.atlas.host.reviewTarget": "Confira o alvo",
  "orchestra.atlas.host.taskTarget": "Tarefa a retomar",
  "orchestra.atlas.host.scopeTarget": "Escopo a preparar",
  "orchestra.atlas.host.reviewContent": "Conteúdo preparado",
  "orchestra.atlas.host.reviewFiles": "Arquivos para revisão",
  "orchestra.atlas.host.fileDigests": "Hashes do arquivo",
  "orchestra.atlas.host.reconcileEffect":
    "Reenvia a solicitação original com a mesma identidade. Recupera o resultado registrado ou tenta concluir o trabalho pendente após verificar novamente suas fontes.",
  "orchestra.atlas.host.recoveryDescription":
    "Consulte a preparação de origem e o resultado registrado. Esta área restaura uma operação existente sem preparar outra.",
  "orchestra.atlas.host.readUnavailable":
    "O catálogo atual está indisponível. Esta operação mantém suas fontes de origem. O host verifica se pode retornar o resultado registrado ou continuar o trabalho pendente.",
  "orchestra.atlas.host.openOperation": "Abrir operação registrada",
  "orchestra.atlas.host.operationUnavailable":
    "Não foi possível restaurar esta operação. Consulte novamente sua identidade registrada antes de criar outra operação.",
  "orchestra.atlas.host.contextDescription":
    "Prepare o contexto de trabalho para um agente. Revise o conteúdo e suas fontes antes de criar uma sessão.",
  "orchestra.atlas.host.contextPurpose": "Prévia para uma nova sessão",
  "orchestra.atlas.host.reopenPurpose": "Revisar a preparação existente",
  "orchestra.atlas.host.ownershipPurpose": "Revise os arquivos de responsabilidades antes de gravá-los neste projeto.",
  "orchestra.atlas.host.ownershipDescription":
    "Prepare os arquivos locais de responsabilidades para este objeto. Revise o conteúdo antes de gravá-los neste projeto.",
  "orchestra.atlas.host.resumeDescription":
    "Revise a memória selecionada, seu contexto de origem e as regras atuais antes de continuar em uma nova sessão.",
  "orchestra.atlas.host.stages": "Etapas da preparação",
  "orchestra.atlas.host.stage.prepare": "Preparar",
  "orchestra.atlas.host.stage.review": "Revisar",
  "orchestra.atlas.host.stage.writeFiles": "Gravar arquivos",
  "orchestra.atlas.host.stage.validate": "Validar",
  "orchestra.atlas.host.stage.deliver": "Entregar",
  "orchestra.atlas.host.member": "Agente que receberá o contexto",
  "orchestra.atlas.host.originBound": "Retomar do checkpoint selecionado",
  "orchestra.atlas.host.currentMemory": "Iniciar com a memória atual",
  "orchestra.atlas.host.stale":
    "A leitura atual mudou. Esta prévia conserva suas fontes de origem. Prepare outra prévia para usar a nova leitura.",
  "orchestra.atlas.host.ownershipReadingChanged":
    "A leitura atual mudou. Esta operação conserva seus arquivos e fontes de origem. Verifique e continue esta mesma operação para confirmar o resultado.",
  "orchestra.atlas.host.operationReadingChanged":
    "A leitura atual mudou. Esta operação conserva seu conteúdo e fontes de origem. Verifique e continue esta mesma operação para confirmar o resultado.",
  "orchestra.atlas.host.refreshReading": "Preparar a partir da leitura atual",
  "orchestra.atlas.host.prepareBlocked": "As fontes não permitem esta preparação. Confira o motivo abaixo.",
  "orchestra.atlas.host.prepareFailed":
    "Não foi possível preparar o contexto. Tente novamente quando a conexão estiver disponível.",
  "orchestra.atlas.host.ownershipPrepareFailed":
    "Não foi possível preparar os arquivos locais. Tente preparar a prévia novamente.",
  "orchestra.atlas.host.executeBlocked": "A operação não foi confirmada. Confira o motivo antes de continuar.",
  "orchestra.atlas.host.blockedReceipt":
    "Este recibo registra uma operação bloqueada. Ele não confirma nenhuma alteração.",
  "orchestra.atlas.host.uncertain":
    "Não foi possível confirmar o resultado. Verifique e continue esta mesma operação antes de iniciar outra.",
  "orchestra.atlas.host.reason": "Motivo registrado",
  "orchestra.atlas.host.preparing": "Preparando prévia…",
  "orchestra.atlas.host.preparePreview": "Preparar prévia",
  "orchestra.atlas.host.preview": "Pronto para revisão",
  "orchestra.atlas.host.materializationOnly":
    "Esta prévia abrange arquivos locais. Commit, publicação da branch e pull request são ações separadas.",
  "orchestra.atlas.host.deliveryNote":
    "O conteúdo abaixo será entregue a uma nova sessão após uma nova verificação das regras atuais.",
  "orchestra.atlas.host.provenance": "Fontes e identidade",
  "orchestra.atlas.host.reading": "Leitura de origem",
  "orchestra.atlas.host.governance": "Governança atual",
  "orchestra.atlas.host.memory": "Leitura da memória",
  "orchestra.atlas.host.checkpoint": "Evento do checkpoint",
  "orchestra.atlas.host.previousSession": "Sessão de origem",
  "orchestra.atlas.host.operation": "Operação",
  "orchestra.atlas.host.contextContent": "Contexto a entregar",
  "orchestra.atlas.host.ownershipContent": "Responsabilidades e regras",
  "orchestra.atlas.host.replaceFile": "Substituir arquivo existente",
  "orchestra.atlas.host.createFile": "Criar arquivo",
  "orchestra.atlas.host.before": "Antes",
  "orchestra.atlas.host.after": "Depois",
  "orchestra.atlas.host.limitations": "Limitações das fontes",
  "orchestra.atlas.host.limitationsNote": "Estes limites descrevem o que o Atlas conseguiu ler das fontes usadas nesta prévia. O resultado da operação aparece separadamente.",
  "orchestra.atlas.host.limitationsDetails": "Ver detalhes originais das fontes",
  "orchestra.atlas.host.start": "Iniciar o agente após a entrega",
  "orchestra.atlas.host.startNote": "Permitir que o modelo selecionado comece a trabalhar com este contexto.",
  "orchestra.atlas.host.filesEffect": "A ação abaixo grava os arquivos listados neste projeto.",
  "orchestra.atlas.host.startEffect": "Cria uma sessão, entrega este contexto e inicia o modelo selecionado.",
  "orchestra.atlas.host.sessionEffect": "Cria uma sessão com este contexto, pronta para você continuar.",
  "orchestra.atlas.host.executing": "Confirmando operação…",
  "orchestra.atlas.host.reconcile": "Verificar e continuar operação",
  "orchestra.atlas.host.materialize": "Gravar arquivos revisados",
  "orchestra.atlas.host.createAndStart": "Criar sessão e iniciar",
  "orchestra.atlas.host.createSession": "Criar sessão com contexto",
  "orchestra.atlas.host.materialized": "Arquivos locais confirmados",
  "orchestra.atlas.host.operationRecorded": "Operação registrada",
  "orchestra.atlas.host.receiptIdentity": "Identidade completa da operação",
  "orchestra.atlas.host.receiptFiles.one": "Destinos de arquivos no comprovante: {{n}}",
  "orchestra.atlas.host.receiptFiles.other": "Destinos de arquivos no comprovante: {{n}}",
  "orchestra.atlas.host.receiptNoPaths": "Este comprovante registra a operação sem listar destinos de arquivos.",
  "orchestra.atlas.host.delivered": "Contexto entregue",
  "orchestra.atlas.host.uncertainTitle": "Resultado ainda não confirmado",
  "orchestra.atlas.host.started": "A sessão foi criada e seu início foi solicitado.",
  "orchestra.atlas.host.localFiles":
    "O comprovante confirma que os arquivos foram gravados neste projeto. A publicação no Git continua sendo uma etapa separada.",
  "orchestra.atlas.host.waitingSession": "A sessão está pronta com o contexto revisado.",
  "orchestra.atlas.host.openSession": "Abrir sessão",
  "orchestra.atlas.host.activityError":
    "Não foi possível carregar os recibos de operação. A memória registrada continua disponível abaixo.",
}
