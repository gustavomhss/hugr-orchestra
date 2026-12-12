## B1.COMPOSED-PORTS — observações de J1

Recebi `CODE-013` a `CODE-022` nas faixas declaradas, além da correção explícita da linha de comentário de `CODE-019`. Considero essa linha conforme a correção recebida, preservando a distinção entre a transcrição inicial e a correção. As faixas omitidas continuam sem leitura.

**Esta unidade esclarece pontos de aplicação do leitor e da composição; não decide células ADMIT nem obrigações finais.**

### Observações decisivas

**Os dois pontos de composição apresentados verificam o acesso de avaliação.** Tanto `composeRuntime` quanto o assembler público `assembleHandler` começam por `assertEvaluationComposition`. A composição termina em `constrainEvaluationRuntime`, cuja implementação já recebida restringe a superfície exposta a ownership, handler e check. Isso demonstra a aplicação da fachada no retorno da composição, além da verificação inicial no assembler direto.  
**Âncoras:** `CODE-014.composeRuntime`; `CODE-020.assembleHandler`; final de `CODE-017`; `AR-IMPL-04.constrainEvaluationRuntime`.

**O handler de avaliação restringe as ferramentas antes do despacho.** No trecho final de `assembleHandler`, todas as legs diferentes de `atlas-emit` são substituídas por recusas. A resolução direta de node também verifica o contexto de avaliação e retorna sem entregar o objeto. Nos caminhos genéricos ordinários apresentados, query e node usam `phaseFilteredStore`; node aplica adicionalmente `genericOwnershipVisible`. A conclusão permanece limitada a essas portas e ao caminho de despacho mostrado.  
**Âncoras:** `CODE-020`, construção de `readStore`, `legs`, `nodes.resolve` e substituição final das legs; `CODE-015`, construção de `readAccess`.

**O leitor composto agora mostra a seleção governada e a chamada obrigatória do binding.** `createOwnershipAccess.published` verifica política e escopo, exige uma projeção disponível, seleciona o claim de ownership correspondente ao candidato e exige uma única referência publicada. Antes de retornar o manifesto de avaliação, chama `evaluationManifestRefusal`. Os métodos read e index passam por essa seleção. Portanto, nesse caminho, `query.historical` não elimina a chamada que verifica as observações atuais do candidato. A cobertura dessas observações sobre todos os inputs continua dependendo da evidência de preparação e bindings.  
**Âncoras:** `CODE-021.published`, `read` e `index`; `CODE-010.evaluationManifestRefusal`; `CODE-017`, construção de `ownership`.

**A cobrança aparece antes da entrega.** Read cobra a chamada antes da seleção e, após obter um resultado disponível, cobra o tamanho UTF-8 do corpo antes de retorná-lo. Se essa cobrança falha, retorna recusa sem entregar o corpo calculado. Index verifica a operação e cobra sua chamada antes da seleção. A fonte mostra essa ligação com o ledger persistente anteriormente recebido; os resultados de execução continuam necessários para demonstrar seu comportamento efetivo.  
**Âncoras:** `CODE-021.read/index`; `AR-IMPL-04.charge`; `AR-IMPL-05.chargeEvaluationRead`.

**O helper de attachment aplica verificações de avaliação e de leitura a todas as entradas.** O ramo de avaliação exige a operação `admit`, carrier advisory no slot ownership, escopo e claim exatos, manifesto v2 íntegro e binding ao candidato. Em seguida, chama `readOwnership` para cada entrada, com contexto de avaliação e sem seleção histórica. O ramo operacional exige manifesto v1 e rejeita o claim de avaliação. Isso esclarece o comportamento do helper; sua presença obrigatória em todos os caminhos de escrita e check ainda precisa ser demonstrada pelos chamadores.  
**Âncoras:** `CODE-022.ownershipAttachmentRefusal`; `CODE-010`; `G11-READER-FULL`.

### Necessidades específicas restantes

1. **Gate efetivo de escrita e check.** Preciso dos trechos de `createGovernedEmit`, `buildCheckPort`/`runGateChain` e dos caminhos especiais de emit que demonstrem a chamada obrigatória de `ownershipAttachmentRefusal`, a autorização antes de persistir e a aplicação da identidade física do store. Nesta unidade, `atlas-emit` continua disponível e encaminha ao governed emit; a conclusão depende desse destino.  
   **Âncoras:** `CODE-015`, construção de `checkPort`; `CODE-020`, construção de `governedEmit` e leg `atlas-emit`; `CODE-022`.

2. **Origem do store e integridade do carrier selecionado.** Preciso dos trechos pertinentes de `buildReadAccess`, `prepareClaimReceipts`, `createDiskStore` e `withKnowledgeLog`. Eles devem esclarecer a relação entre projeção, fatos, proveniência e store físico, incluindo o registro e a conservação da identidade nas views. Os chamadores recebidos mostram quais objetos são passados, mas ainda não fornecem a implementação dessas relações.  
   **Âncoras:** `CODE-015`, construção de `disk`, `store` e `ownershipReadAccess`; `CODE-021.published`; `CODE-012`.

3. **Efeitos durante a construção do runtime.** A fachada restritiva é aplicada no retorno, enquanto a composição cria previamente componentes de memória, orientação, awareness e outros componentes operacionais. Preciso dos trechos decisivos de seus construtores e das faixas omitidas pertinentes de `compose.ts` — especialmente 181–236, 321–351 e 416–458 — para esclarecer eventuais leituras ou mutações executadas durante essa construção. A fonte recebida não permite concluir que construir esses componentes execute suas operações, nem permite excluir efeitos apenas pelos nomes das factories.  
   **Âncoras:** `CODE-016`, chamadas `createDurableMemory`, `createDurableOrientation` e `createAwarenessStore`; `CODE-017`, construção de componentes antes do retorno; omissões declaradas de `compose.ts`.

4. **Replay e demais portas.** Preciso da implementação de `assertNoOperationalEvaluationReplay` e dos caminhos pertinentes de replay. O ramo mostrado omite `replayKnowledge` quando há contexto de avaliação, mas isso não cobre sozinho as demais entradas de replay. Export/import, UI e manutenção permanecem fora da evidência desta unidade.  
   **Âncoras:** `CODE-014`; condição de replay em `CODE-015`; `AR-PROTOCOL / Runtime coverage and operational doors`.

5. **Resultados atribuídos.** Continuam pendentes os resultados aplicáveis aos controles apresentados, com identificação do runtime, asserts efetivos e limites. Comentários sobre testes ou comportamentos históricos não acrescentam uma execução observada nesta revisão.

Essas dependências permanecem abertas como necessidades de evidência. **B1.COMPOSED-PORTS encerra somente este subescopo; B1-ISOLATED-PLAN e a revisão global continuam sem decisão.**
