# Atlas 2.0 — estado atual R36

Contrato **AT2-R1**. Campanha **IN_PROGRESS / NOT_GRANTED**. Performance **NOT_CERTIFIED**. **RES-05 OPEN**. **C05 CLOSED**. **AT2-UX-FIND 0/5**.

A frente continua a campanha R33–R36 do [handoff](https://github.com/gustavomhss/hugr-orchestra/blob/95f9bffce8ede2c5958e160e67da0c76331e5485/docs/specs/atlas-2/execution/HANDOFF-CODEX-R36.md). O [checkpoint R35 imutável](https://github.com/gustavomhss/hugr-orchestra/blob/6520c28842e705d4909fa76c96a21d2831e941e5/docs/specs/atlas-2/execution/CURRENT.md) documenta o baseline de 306 observações e o histórico anterior.

## Funcional e integração

O [baseline Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191108603) reproduziu a publicação indevida do snapshot antigo durante troca de owner. [R36](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191108912) passou 17 testes, e os [tipos](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191109061) passaram. A composição acrescenta proteção para review indisponível, abortos, e trocas acionadas reentrantemente no início e fim de refresh. O [gate de UI](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47192823501) passou 41 testes unitários e quatro testes de Solid real.

Os três conflitos do [PR principal #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836) foram resolvidos na composição `7754950fd5cf523824c581afa77915756bd62f2d` contra `dev` em `d0ba856b5a3d6c467f1c5dc916cbd5906b746f25`. [Geração e paridade do boundary](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191514115), [Atlas quality](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191514565) e revisão independente passaram nesse delta. O [incremental #1858](https://github.com/gustavomhss/hugr-orchestra/pull/1858) referencia a correção R36 de origem.

## Performance e pendências

A [coleta curta R36](evidence/r36/performance/) passou em GitHub Actions Linux. As três amostras aquecidas mostram 932–950 ms de leitura nativa, incluindo 436–448 ms para captura fresca do índice. Os caches de índice e resposta acertaram em todas. A elegibilidade e a comparação da resposta custaram 275–306 ms por amostra. JSON.parse levou 39–48 ms e o modelo, 0,6 ms. O review assentou antes do snapshot.

Os deltas em qualificação evitam recalcular o digest da testemunha Git após duas capturas frescas idênticas, simplificam a prova de arrays densos e eliminam uma construção duplicada do índice reverso de Ownership da mesma leitura. Os bytes gerados são vinculados ao produtor no [ledger R36](evidence/r36/). O perfil de Ownership fria é separado das metas do mapa, escopo em cache e seleção.

A referência representativa R35 permanece **3.446,4 ms** para primeiro mapa, **402,7 ms** para escopo em cache e **428,6 ms** para seleção, no p95 de recibo de bitmap. A seleção curta de R36 teve uma leitura inconclusiva e uma vinculada em 92–100 ms no Event Timing suplementar. A [atribuição R35 da seleção](evidence/r36/selection/) registra 102 intervalos DOM observado → recibo de bitmap acima de 100 ms. As observações curtas não substituem a métrica primária de 306 amostras nem medem apresentação física.

AT2-UX-FIND requer pessoas reais, duas tarefas por pessoa, sucesso de pelo menos 4/5 por tarefa em até 240 s sem orientação e com objeto e evidência corretos. O aceite continua 0/5. Merge em dev, release e deploy aguardam autorização explícita.
