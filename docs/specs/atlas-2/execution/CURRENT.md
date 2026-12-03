# Atlas 2.0 — estado atual e caminho de encerramento

Atualização: 2026-12-02, horário de São Paulo. Contrato vigente: **AT2-R1**.

**A implementação está tecnicamente avançada; o aceite global continua NOT_GRANTED.**
Esta é a visão atual da campanha. Os registros R28/R29 e os arquivos de WP conservam suas evidências históricas; os respectivos estados globais não significam 22 funcionalidades por implementar.

## Entrega técnica consolidada

O candidato de produto é [d2a9be8](https://github.com/gustavomhss/hugr-orchestra/commit/d2a9be8849cc18f24cdfd6bcce18fd615c9348ed), descendente direto da fonte principal f326886. Dois commits alteram quatro arquivos: o cache raw SCIP passa a reter uma WeakRef, com leitura real quando expira; o teste cobre reutilização e expiração; os dois bundles são instalados dos bytes produzidos pelo gerador oficial. Nenhum gerado foi editado manualmente.

| Evidência Linux Actions | Resultado e alcance |
| --- | --- |
| [Tipos/unidades 46981676897](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46981676897) | SUCCESS na fonte 424b82f; tipos e 45 testes focados. |
| [Produtor oficial 46991913554](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46991913554) | SUCCESS; geração oficial dupla e check:generated. |
| [Consumidor instalado 46992962665](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46992962665) | SUCCESS; seis testes no runtime instalado, incluindo bytes frescos. |
| [T2 técnico 46993680202](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46993680202) | SUCCESS; identificação técnica da implementação. Não comprova funcionalidade completa de Ownership nem tarefa humana. |
| [Benchmark R30 46995945971](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46995945971) | SUCCESS; 306/306 observações, três repetições, zero falhas/retries e cleanup atestado nos três recibos. |

O snapshot medido é `e70e50ebcbf3c84318c2c12cfaba7e8638ff3d36`; a comparação com d2a9be8 contém somente a adição de `.ci-run.json`. A [revisão R30](evidence/r30-performance-review.json) vincula fontes, população, integridade, imagens e limites. O [pacote exato selecionado](evidence/r30-evidence.tar.xz) preserva receipts e permite restaurar os 306 PNGs sem duplicá-los.

## Desempenho: coleta encerrada, certificação ainda aberta

P95 nearest-rank sobre **102 observações por operação**, reunindo as três repetições:

| Operação | Meta | Recibo de bitmap | Observação DOM |
| --- | ---: | ---: | ---: |
| Primeiro mapa útil | 2.000 ms | 3.696,9 ms | 3.534,1 ms |
| Escopo em cache | 500 ms | 452,0 ms | 238,8 ms |
| Seleção local | 100 ms | 532,0 ms | 290,3 ms |

O escopo atende numericamente ao limite superior medido. Mapa e seleção permanecem **NOT_CERTIFIED**. O recibo inclui automação, assertions, captura e reinspeção; a observação DOM ainda inclui automação/assertions. Nenhum deles isola paint, apresentação física ou INP. O trecho posterior ao DOM custou pelo menos 161,9 ms em todas as seleções desta coleta; isso impede atribuir o excesso inteiro ao produto e não prova aprovação da seleção.

O próximo passo de desempenho é qualificar uma medição suplementar da interação no navegador, preservando o protocolo v1, população, corpus, resultados e metas de 100/500/2.000 ms. A medição inicial do mapa exige tratamento próprio. Não repetir o benchmark integral só para publicar documentação ou tentar compensar custos do instrumento com otimizações especulativas.

## Pendências finitas

| Frente | Estado | Condição de encerramento |
| --- | --- | --- |
| Desempenho representativo | NOT_CERTIFIED | Medidor adequado ao requisito, resultado no corpus fixado e correção apenas de violações demonstradas. |
| Preparação C05/C06 | C05 NOT_VERIFIABLE na coleta R30; C06 com prova técnica limitada | Projeção legível/enumerada e binding do corpus/estímulo. Uma fonte nova deve declarar sua origem; não pode ser apresentada como recuperação histórica. |
| Avaliação UX-FIND | 0/5 humanos | Cinco pessoas reais; duas tarefas; pelo menos 4/5 por tarefa em até 240 s, sem orientação, com objeto e evidência corretos. |
| Integração em dev | PENDING | Composição do candidato com o destino vigente, revisão e gates aplicáveis. PRs #1783/#1784 continuam draft; não houve merge nem deploy. |

## Trabalho encerrado que não deve ser reaberto sem nova evidência

- Recuperação da sessão e dos resultados R30: concluída.
- Busca pelo store histórico no GitHub/Mac: encerrada. O responsável confirmou sua inexistência; não pedir novamente o mesmo arquivo.
- Revisão da coleta R30: concluída. Há dez grupos de PNG/RGBA cobrindo as 306 identidades, todos inspecionados e vinculados aos receipts.
- Repetição do experimento suplementar de frames: não é gate adicional; precisa responder uma hipótese concreta para ser retomado.
- Reauditoria de todas as telas/WPs: não é necessária para avançar. Aceites técnicos existentes são preservados; só regressão ou violação concreta reabre o pacote afetado.
- Recuperação de um rascunho perdido de suporte: não é uma funcionalidade Atlas nem condição nova de aceite. As lacunas históricas continuam registradas; a evidência R30 necessária foi preservada.

## Limites preservados

Ausência de `.atlas/projection.json` não comprova zero fatos: **C05 permanece factCount:null no R30**. Uma projeção nova, produzida oficialmente e verificada em ambiente isolado, poderá preparar outra avaliação com proveniência explícita; não altera retroativamente R30. Agentes não contam como participantes humanos. Coleção bem-sucedida e guards verdes não equivalem a aceite global. Nenhuma meta, tarefa ou população foi reduzida.
