# UX-FIND — preparação técnica R31

Este registro complementa [UX-FIND.md](UX-FIND.md) e preserva o contrato AT2-R1, os seis casos, as duas tarefas e as metas. **Nenhuma sessão humana foi realizada.**

## Origem e limite do perfil

A busca pelo store histórico foi encerrada após confirmação de sua ausência. Os resultados R30 mantêm **C05 NOT_VERIFIABLE / factCount:null**. A rodada R31 prepara explicitamente um **NEW_EMPTY_EVALUATION_STORE**, sem representar recuperação histórica ou fatos do projeto.

A API pública `@atlas/adapter-io.createDiskStore.commitProjection` produz a primeira geração da projeção vazia. O produtor oficial define bytes, identidade, geração e revisão; a preparação não escreve JSON de projeção manualmente. O consumidor público instalado enumera o checkout e a projeção e vincula os seis objetos reais a seus hashes. Zero fatos é válido somente para essa fonte nova e legível.

O [run 47008145365](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47008145365) passou essa primeira preparação, na fonte `d319e06241278ff0ccac79a66220a7886a6e7dc7`, snapshot `254ec0c7acfcfbe16b531eee99407c1d1ace461e`. [Receipt](evidence/r31-c05-receipt.json) e [revisão](evidence/r31-c05-review.json) conservam projeção, manifesto, hashes, inventário e cleanup. Esse run lê o consumidor diretamente; não comprova HTTP/UI.

### Resultado HTTP/UI nativo

A [última coleta 47014378424](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47014378424), fonte `d1fa9895ca21a8682c41dd530c70cbaaeea9c6bf` e snapshot `f0bfe31d5563f766a610e4f5401d2275ce796662`, terminou **BLOCKED_OR_PARTIAL**. O snapshot original do navegador vinculou projeção, revisão, manifesto e seis objetos; Own respondeu HTTP 200 com escopo correto e sem recusa de leitura, e a tela renderizou. O cleanup nativo e da projeção foi concluído com preservação.

A asserção de manifesto selecionou dois elementos. O workspace interno contém o valor esperado; o seletor foi corrigido em `d99597a1e75590e980e0094c8f5314231ba3a0d0`, preservando a igualdade estrita. **A coleta nativa não foi reexecutada após a correção.** O gate de tipos da fonte corrigida passou, mas não substitui o percurso funcional.

Foram capturados 1 de 5 arquivos-fonte previstos, zero capturas planejadas e zero relações do percurso; o estímulo mascarado não foi produzido. A imagem automática é diagnóstico posterior à falha e contém caminhos/revisão. Portanto `humanEvaluationReady:false` e `participantEnvironmentBound:false` permanecem corretos. [Revisão](evidence/r31-native-final-evidence-review.json), [receipt](evidence/r31-native-final-ui-receipt-canonical.json) e [arquivo exato selecionado](evidence/r31-native-final-evidence.tar.xz).

A tentativa anterior ultrapassou o prazo preparatório com uma resposta Own de 50,4 s; a última observou 37,7 s. O prazo dessa coleta fria passou a 120 s, sem alterar metas de desempenho. Ambas as observações e falhas ficam preservadas. A causa interna da lentidão não foi estabelecida.

## Objetos e gabarito do facilitador

Os seis objetos permanecem em `UX-FIND.sessions.template.json.corpus.executionObjectList`. C01–C05 não foram substituídos. C06 segue a decisão técnica já aprovada de usar `packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx` na experiência padrão v2.

O encadeamento técnico é registro de capítulo → Atlas → workspace → workspace-content → ownership-document. Capturas de código, recibos, caminhos, IDs, nomes de unidade e este documento são material do facilitador; não devem ser entregues aos participantes como pistas.

O perfil deliberadamente vazio não afirma fatos ratificados, CAS, completude de conhecimento, inferência de modelos ou funcionalidade completa de Ownership. Cobertura e lacunas reais devem permanecer visíveis. A finalidade dos objetos no protocolo continua uma declaração curada, sem promoção automática a fato do sistema.

## Passo técnico ainda pendente

Executar uma vez a preparação nativa com o seletor corrigido, concluir a coleta de fontes/relações e produzir/revisar o estímulo. O request permanece o mesmo, registrado nas evidências; usar um snapshot com `.ci-run.json` compacto sem newline final. Não confundir o verde dos tipos ou os vínculos parciais já observados com sucesso do cenário completo.

## Passos operacionais da rodada existente

1. Abrir o candidato/perfil declarado em um ambiente que as pessoas possam acessar. O localhost do CI é efêmero e é encerrado no cleanup; não serve como endereço da avaliação.
2. Vincular a revisão efetiva do código, ReadManifest, projectId, digest da projeção, enumeração e C01–C06 naquele ambiente. Se a revisão ou os dados mudarem, registrar o vínculo novo; não transplantar o manifesto de outro checkout.
3. Revisar e congelar um estímulo reconhecível da tela, sem caminho, ID ou nome de unidade. A captura completa permanece com o facilitador; somente a versão revisada sem pistas pode ser usada na tarefa.
4. Preparar o estado inicial limpo e registrar facilitador/revisor, condições e roteiro na cópia do template da rodada. Os nomes não são presumidos.
5. Aplicar duas tarefas às cinco pessoas que não conheçam os caminhos e registrar tempo, intervenções, confusões, objeto e evidência encontrados.
6. Apurar cada tarefa separadamente: sucesso exige objeto e evidência corretos, até 240 segundos e nenhuma orientação; pelo menos quatro das cinco pessoas devem passar em cada tarefa.

Esses passos operacionalizam o gate existente. Não criam nova população, nova aprovação externa ou novos critérios. Agentes e testes de navegador não contam como participantes.

## Preservação e retomada

As provas são isoladas e recusam substituir conhecimento preexistente. A criação nova tem cleanup próprio, enquanto o fixture nativo deve encerrar seus processos e restaurar seus arquivos antes da remoção dos mirrors recém-publicados. Qualquer falha de publicação, vínculo ou cleanup impede qualificação técnica.

O registro corrente da campanha está em [CURRENT.md](CURRENT.md) e a proveniência consolidada em [r31-continuation-review.json](evidence/r31-continuation-review.json). Não reabrir a busca histórica nem apresentar a projeção nova como se fosse o store ausente.
