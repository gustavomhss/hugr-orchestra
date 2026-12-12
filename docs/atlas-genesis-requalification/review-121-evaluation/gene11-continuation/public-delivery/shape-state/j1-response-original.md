## B1.SHAPE-STATE — observações de J1

Recebi integralmente `CODE-008` a `CODE-012`. Esta unidade esclarece parte das lacunas anteriores no nível do código. **Nenhuma célula ADMIT foi decidida, e nenhuma obrigação final foi encerrada.**

### Observações decisivas

**As cardinalidades de autoridade agora estão explícitas.** `isEvaluationOwnershipReceipt` exige exatamente dois hashes de review distintos. Em conjunto com o leitor anteriormente recebido, que rejeita reviewers repetidos, isso exige dois identificadores de reviewer distintos. `isEvaluationOwnershipContract` exige exatamente os quatro critérios ADMIT, sem duplicatas. `isOwnershipManifest`, reutilizado na validação v2, exige entradas não vazias, chaves distintas e roots que apontem para entradas existentes. A lacuna anterior sobre essas verificações de forma está esclarecida; a independência e a autoria das decisões continuam dependendo da evidência correspondente.  
**Âncoras:** `CODE-008.isOwnershipReceipt`; `isEvaluationOwnershipReceipt`; `isEvaluationOwnershipContract`; `isOwnershipManifest`; `G11-READER-FULL.inspect`, loop de reviews.

**A validação v2 preserva a distinção de fase.** `evaluationPayload` cria uma cópia local para aplicar os validadores de campos exatos da forma v1. Antes disso, exige versão 2, autoridade de avaliação válida e os identificadores adicionais pertinentes. O trecho recebido não persiste essa cópia. O leitor verifica a identidade do objeto original carregado e suas relações com o contexto de avaliação. Os tipos de `CODE-009` documentam essas relações, mas a evidência de validação está nas funções executáveis de `CODE-008` e do leitor.  
**Âncoras:** `CODE-008.evaluationPayload` e validadores `isEvaluationOwnership*`; `CODE-009.EvaluationObject/EvaluationCandidateObject`; `G11-READER-FULL.load` e verificações de fase.

**Foi entregue a comparação concreta entre manifesto e candidato.** `evaluationManifestRefusal` verifica identidade do candidato, escopo, raiz, autoridade de avaliação e runtime; compara roots e quantidade de entradas; confere todas as observações atuais; e verifica metadados, resultado, contrato, inputs e dependências de cada entrada do manifesto. Com a unicidade das entradas garantida por `CODE-008`, a igualdade de cardinalidade e a exigência de correspondência por chave sustentam a igualdade entre os conjuntos de entradas do manifesto e de `candidate.entries`. A correspondência de `candidate.entries` com a população obrigatória de E ainda depende da evidência integral do candidato e de sua preparação.  
**Âncoras:** `CODE-010.evaluationManifestRefusal`; `CODE-008.isOwnershipManifest`.

**A verificação de observações de `CODE-010` independe de `query.historical`.** Isso fornece uma verificação adicional relevante para a lacuna anteriormente apontada no leitor. Falta demonstrar que ela é obrigatoriamente chamada antes da entrega e que as observações verificadas cobrem os inputs necessários. O comentário sobre execução no attachment e na seleção não substitui os pontos de chamada. Também permanece necessária a aplicação conjunta das verificações de fase e generation do leitor, pois `CODE-010` não concentra sozinho todas essas comparações.  
**Âncoras:** `CODE-010`, loop de `candidate.observations`; comentário inicial da função; `G11-READER-FULL.resolveOwnership` e condição `if (!query.historical)`.

**A leitura de estado tem restrições concretas.** `readEvaluationStateFile` aceita apenas os nomes previstos de marcador, política e ledger, limita a leitura a 16.384 bytes e compara identidades de raiz, diretório e arquivo antes e depois. Rejeita arquivo simbólico, não regular ou com múltiplos hardlinks. A parte relativa à abertura por descriptor e à estabilidade durante a leitura depende de `readNativeFile`, ainda não recebido.  
**Âncoras:** `CODE-011.readEvaluationStateFile`, validação de `name`, chamada a `readNativeFile` e verificações posteriores.

**A identidade do store considera CAS e diretório de estado.** `CODE-012` registra a origem do objeto e de métodos compartilhados, rejeita origens conflitantes e permite conservar a origem em views que preservem esses métodos. A verificação de avaliação exige uma única origem registrada e correspondência dos diretórios físicos de CAS e estado. A verificação operacional consulta marcadores por `lstatSync`, de modo que a presença de um marcador também é considerada quando ele está malformado ou é um symlink pendente.  
**Âncoras:** `CODE-012.registerDiskStoreIdentity`; `storePaths`; `assertOperationalStateDirectory`; `diskDirectories`; `assertEvaluationDiskStore`.

### Necessidades específicas restantes

- **Pontos de aplicação:** entregar os chamadores de `evaluationManifestRefusal`, `assertEvaluationDiskStore` e `assertOperationalDiskStore`, além do registro efetuado pelo construtor do store. A recusa operacional desse helper depende das origens registradas; preciso verificar como essa condição é assegurada nas portas suportadas.  
  **Âncoras:** `CODE-010.evaluationManifestRefusal`; `CODE-012.storePaths` e funções de assert.

- **Helpers de leitura e validação:** entregar `nativeRoot`, `readNativeFile` e os validadores pertinentes de `genesis-native-format.ts`, com o contexto necessário para verificar canonicalização, leitura por descriptor e validação estrita.  
  **Âncoras:** imports e chamadas de `CODE-010` e `CODE-011`.

- **Estado persistente e atualidade:** continuam necessários os trechos de `store.ts` referentes a construção, `loadProjection` e `commitStaging`, assim como `ownershipInput` e `evaluationRuntimeIdentity`. Sua implementação determina os efeitos da recaptura de política e o significado concreto das comparações de fonte e runtime.  
  **Âncoras:** `AR-IMPL-04.capture`; `CODE-010`; `CODE-012`.

- **Integração e resultados:** permanecem abertas a composição obrigatória dessas verificações com o leitor, a cobrança dos limites, as demais portas e os resultados de execução aplicáveis. Esta unidade entregou fontes, sem acrescentar recibos de execução desses controles.

Esses pontos permanecem como lacunas de evidência e integração. **O encerramento de B1.SHAPE-STATE não encerra B1-ISOLATED-PLAN nem autoriza admissão.**
