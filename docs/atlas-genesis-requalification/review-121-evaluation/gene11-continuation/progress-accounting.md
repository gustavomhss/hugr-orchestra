# Contabilização corrigida do progresso acumulado

## Correção da interpretação

O número atual 9/69 mede corpos de S1 com novos pareceres documentais favoráveis nesta rodada. Ele não mede a autoria total, o trabalho de recuperação e atualização, as verificações mecânicas, a implementação do runtime ou o esforço restante da campanha. A estimativa verbal de que restaria necessariamente mais de 30% não é sustentada pelos registros; fica retirada, sem substituição por outro percentual inventado.

Há ainda um 9/69 anterior, no checkpoint 86, que contava autoria de candidatos API. Esse estado foi superado pelo checkpoint 117, com 69/69 candidatos S1 preparados e zero por preparar. O 9/69 atual resulta das revisões 118-R2, 119 e 121-R3, três corpos em cada grupo.

## Trabalho concluído que permanece aproveitável

| Frente | Evidência acumulada | Limite preservado |
|---|---|---|
| Acervo original | 190 corpos recuperados e reconciliados com os pacotes originais; roteamento incremental para preservação, alterações ou custódia/dependências | Recuperação não concede aceitação atual indiscriminada |
| S1 | 69/69 candidatos preparados; 361 patches exatos reproduzidos; 2.787 referências ordenadas reconciliadas; 1.896 grupos de fontes; 121 dependências conferidas | Nove corpos têm novos pareceres documentais favoráveis; os demais já existem e aguardam revisão aplicável |
| S2 | 13 candidatos preparados; pacote de evidências conferido; 131 testes selecionados aprovados, zero falhas | Testes de serviços e componentes com fixtures, nos commits e condições registrados; aceitação independente permanece necessária |
| S3 | 11 candidatos preparados e pacote de revisão verificado em CI; 2.030 referências e 23 dependências conferidas | Verificação do pacote não equivale à decisão semântica |
| S4 | 15 candidatos preparados e pacote de revisão verificado; 78 testes selecionados aprovados, zero falhas | Escopo dos testes e limitações de equivalência permanecem registrados |
| Runtime para o lote atual | Instalação/build em Linux, identidade de execução conferida, candidato de nove entradas preparado e armazenamento isolado inicializado | O candidato atual ainda não foi admitido nem executou seus 14 consumidores |

A soma de S1 a S4 é 108 candidatos preparados, em frentes distintas. É uma contagem de entregáveis com preparação conferida, sem equipará-la a uma porcentagem global ou a 108 aprovações finais. Os totais de testes de S2 e S4 pertencem a execuções e escopos próprios e não são apresentados como uma suite única do estado atual.

O roteamento incremental também já permitia conservar 17 corpos dentro de seus escopos históricos sem nova revisão semântica indiscriminada. O material existente não foi perdido e não deve ser refeito automaticamente. O handoff 117 determina revisar as alegações alteradas e dependências afetadas, preservando o conteúdo histórico apoiado e sua proveniência.

## Pendência real

- Concluir as decisões sobre alterações e dependências que ainda requerem revisão, mantendo os limites das provas existentes.
- Fechar os quatro critérios de admissão do candidato atual por ambos os revisores; depois executar a admissão isolada e os 14 casos previstos.
- Resolver somente falhas ou lacunas materiais que permaneçam e comprovar as obrigações operacionais aplicáveis.
- Aplicar o mesmo reaproveitamento às demais frentes. Os 60 corpos S1 sem novo parecer já estão preparados; não são 60 documentos a escrever do zero.

Os 51 itens PENDING_FINAL_EVIDENCE são critérios do fechamento atual. Seu estado não apaga os corpos, patches, fontes, testes e provas parciais já realizados, e não equivale a 51 novas funcionalidades por implementar. Publicação e ativação continuam fora da autorização desta campanha.

## Efeito desta conferência

Nenhuma prova de produto foi reexecutada, nenhum candidato ou critério foi alterado, nenhum parecer antigo foi descartado e nenhum novo PASS foi atribuído. O transporte B1 foi pausado somente para esta conferência após OTHER-WRITERS completo para os dois juízes e retomado, com o mesmo custodiante e a mesma dupla, a partir de maintenance-implementation. Os pedidos abertos permanecem preservados.

O relato de progresso passa a distinguir trabalho preparado e conferido, decisões de revisão, execução prática e aceitação final. Não há estimativa percentual confiável de esforço restante nesses registros.

## Fontes verificadas

- [Histórico consolidado e método incremental](https://github.com/gustavomhss/hugr-orchestra/blob/ee41610c3e412a2edc7fd702776a1a6aae707e80/docs/atlas-genesis-requalification/CURRENT.md)
- [S1 — verificação de preparação 117](https://github.com/gustavomhss/hugr-orchestra/blob/ee41610c3e412a2edc7fd702776a1a6aae707e80/docs/atlas-genesis-requalification/s1-preparation-verification-117.json)
- [S1 — handoff 117 e escopo incremental](https://github.com/gustavomhss/hugr-orchestra/blob/ee41610c3e412a2edc7fd702776a1a6aae707e80/docs/atlas-genesis-requalification/s1-review-handoff-117.json)
- [S2 — pacote com 13 candidatos](https://github.com/gustavomhss/hugr-orchestra/blob/ee41610c3e412a2edc7fd702776a1a6aae707e80/docs/atlas-genesis-requalification/s2-semantic-review-transport-receipt-53.json)
- [S2 — 131 testes selecionados](https://github.com/gustavomhss/hugr-orchestra/blob/ee41610c3e412a2edc7fd702776a1a6aae707e80/docs/atlas-genesis-requalification/s2-l1-review-evidence-completion-59.json)
- [S3 — pacote com 11 candidatos](https://github.com/gustavomhss/hugr-orchestra/blob/ee41610c3e412a2edc7fd702776a1a6aae707e80/docs/atlas-genesis-requalification/s3-semantic-review-transport-receipt-31.json)
- [S4 — pacote com 15 candidatos](https://github.com/gustavomhss/hugr-orchestra/blob/ee41610c3e412a2edc7fd702776a1a6aae707e80/docs/atlas-genesis-requalification/s4-semantic-review-transport-receipt-18.json)
- [S4 — 78 testes selecionados](https://github.com/gustavomhss/hugr-orchestra/blob/ee41610c3e412a2edc7fd702776a1a6aae707e80/docs/atlas-genesis-requalification/s4-hold-verification-receipt-09.json)
- [Runtime preparado em Linux](https://github.com/gustavomhss/hugr-orchestra/blob/ee41610c3e412a2edc7fd702776a1a6aae707e80/docs/atlas-genesis-requalification/review-121-r3/runtime-proof/result.json)
