# Atlas 2.0 — estado atual e encerramento

Atualização: 2026-12-02, horário de São Paulo. Contrato: **AT2-R1**. Campanha: **IN_PROGRESS / NOT_GRANTED**.

Esta é a visão atual. RESUME e os arquivos de WP preservam o histórico; os seus estados globais não significam 22 funcionalidades por implementar. As três frentes abaixo agregam os mesmos requisitos existentes, sem eliminar a preparação C05/C06, a avaliação humana ou qualquer gate.

## Trabalho e evidência desta retomada

O produto R30 foi incorporado à feature: correção da retenção do índice SCIP, testes focados e os dois bundles produzidos oficialmente. Fonte de produto: [d2a9be8](https://github.com/gustavomhss/hugr-orchestra/commit/d2a9be8849cc18f24cdfd6bcce18fd615c9348ed). O incremento R31 acrescenta apenas testes, preparação e evidência; não muda o runtime do produto, metas ou protocolo histórico.

| Evidência Linux Actions | Resultado e alcance |
| --- | --- |
| [Tipos/unidades 46981676897](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46981676897) | SUCCESS; tipos e 45 testes focados do R30. |
| [Produtor oficial 46991913554](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46991913554) | SUCCESS; geração dupla e check:generated. |
| [Consumidor 46992962665](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46992962665) | SUCCESS; seis testes no runtime instalado, incluindo leitura fresca. |
| [T2 nativo 46993680202](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46993680202) | SUCCESS; percurso técnico até a implementação de Ownership, sem aceite humano. |
| [Benchmark R30 46995945971](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46995945971) | SUCCESS na coleta; 306/306 observações, três repetições, zero falhas/retries, cleanup atestado. Performance NOT_CERTIFIED. |
| [Nova projeção 47008145365](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47008145365) | SUCCESS; produtor e consumidor públicos, seis objetos reais, C05 sem fatos somente no novo store, cleanup e preservação. Leitura direta, sem HTTP/UI neste run. |
| [Event Timing 47008819675](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47008819675) / [tipos 47008849962](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47008849962) | SUCCESS; quatro ações sintéticas vinculadas ao evento e estado semântico, imagens revisadas e cleanup. Qualificação do instrumento nesse cenário; não é benchmark nativo. |

## Última coleta nativa: observações válidas, cenário ainda parcial

O [run 47014378424](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47014378424) terminou **BLOCKED_OR_PARTIAL**. A projeção nova, o snapshot HTTP, o manifesto e C01–C06 foram vinculados; C05 tem zero fatos somente nessa fonte nova. O GET de Ownership retornou HTTP 200, escopo correto e `readRefusal:null`; a tela real foi renderizada. Cleanup do runtime e da projeção preservou store/fontes e removeu apenas os arquivos criados.

A interrupção veio de um seletor do teste que encontrou o frame externo e o workspace interno. O manifesto esperado estava no workspace. A correção de uma linha está em [d99597a](https://github.com/gustavomhss/hugr-orchestra/commit/d99597a1e75590e980e0094c8f5314231ba3a0d0): seleciona explicitamente o workspace que possui `data-manifest-id`, mantendo a igualdade exigida, sem `.first()` ou `.nth()`. **PREPARED_NOT_RERUN:** não há nova execução nativa após essa correção. Os [tipos da fonte corrigida, 47016848992](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47016848992), passaram.

Ainda faltam completar a coleta das fontes/relações e produzir/revisar o estímulo sem pistas. A imagem automática pós-falha contém identificadores e serve somente como diagnóstico do facilitador. [Revisão final](evidence/r31-native-final-evidence-review.json), [receipt original](evidence/r31-native-final-ui-receipt-canonical.json) e [pacote exato](evidence/r31-native-final-evidence.tar.xz) preservam esse resultado sem convertê-lo em sucesso.

As falhas anteriores de precondição/newline, tipagem de diretório e prazo da leitura fria também permanecem registradas. Nenhuma delas foi apagada por uma qualificação posterior de escopo diferente.

A [consolidação R31](evidence/r31-continuation-review.json) vincula cada resultado à sua fonte, snapshot e alcance. O [pacote R30](evidence/r30-evidence.tar.xz) conserva os receipts e restaura os 306 PNGs. O [pacote do instrumento R31](evidence/r31-timing-evidence.tar.xz) conserva as quatro imagens e o receipt exato.

## Por que a campanha se alongou

O benchmark já havia terminado, mas o ponto de retomada ainda descrevia uma coleta em andamento. Estados globais dos WPs ocultavam aceites técnicos existentes. A busca por um store histórico inexistente continuava parecendo uma dependência. Além disso, o recibo usado contra metas de interação inclui o custo da própria automação e da captura. Repetir a coleta ou otimizar o produto sem separar esses custos não resolve o critério de aceite.

Na coleta R30, a etapa posterior à observação DOM consumiu no mínimo **161,9 ms em todas as seleções**, acima da meta de **100 ms** antes de atribuir qualquer custo ao produto. Isso não aprova a seleção e tampouco permite atribuir o excesso inteiro ao produto.

## Desempenho preservado, sem aceite por inferência

P95 nearest-rank sobre 102 observações por operação, snapshot `e70e50ebcbf3c84318c2c12cfaba7e8638ff3d36`:

| Operação | Meta | Recibo de bitmap | Observação DOM |
| --- | ---: | ---: | ---: |
| Primeiro mapa útil | 2.000 ms | 3.696,9 ms | 3.534,1 ms |
| Escopo em cache | 500 ms | 452,0 ms | 238,8 ms |
| Seleção local | 100 ms | 532,0 ms | 290,3 ms |

Escopo atende numericamente ao limite superior. Mapa e seleção continuam **NOT_CERTIFIED**. Os dois relógios incluem automação/assertions; o recibo inclui também captura/reinspeção. Não representam isoladamente apresentação física, paint ou INP. A [revisão R30](evidence/r30-performance-review.json) conserva os limites completos.

O novo instrumento observa eventos confiáveis do navegador e verifica a identidade/visibilidade do estado durante a ação; a captura não compõe o seu relógio. Os quatro valores individuais no cenário sintético foram 88, 72, 96 e 104 ms. **Não são p95, não têm comparação válida com a população R30 e não aprovam metas.** O primeiro mapa requer uma medida própria; Event Timing não substitui a medição de carregamento.

### Leitura fria de Ownership observada no R31

A [tentativa nativa 47011553078](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47011553078) vinculou a projeção nova e C01–C06, mas terminou **BLOCKED_OR_PARTIAL**: o GET correto de Ownership retornou HTTP 200 após **50.402,381 ms**, ultrapassando o prazo de 30 s usado naquele passo preparatório. O [trace e os bytes preservados](evidence/r31-native-attempt2-evidence.tar.xz) demonstram a resposta tardia; a [revisão](evidence/r31-native-attempt2-evidence-review.json) distingue a captura automática pós-falha do estímulo planejado, que não foi produzido naquela tentativa.

Esta é uma observação fria em CI, sem p95 ou extrapolação para a máquina do usuário. A causa do timeout foi estabelecida; a causa da lentidão ainda exige investigação. A coleta seguinte recebe até 120 s **somente para essa leitura preparatória**, registra o timing original e mantém 30 s para ações/navegação, os prazos existentes das assertions (10 s na asserção de manifesto observada) e 25 min para o cenário completo. Permitir a conclusão da coleta não corrige desempenho, não reduz metas e não transforma a tentativa anterior em sucesso. A última execução observou outro GET Own em **37.682,514 ms**. São duas observações individuais, sem p95; os artefatos não fornecem spans internos para atribuir essa espera a uma etapa do backend.

## Três frentes para encerrar

| Frente | O que falta | Condição de encerramento |
| --- | --- | --- |
| Desempenho representativo | Aplicar medição adequada ao corpus nativo, tratar o primeiro mapa e investigar a leitura fria de Ownership observada; resolver violações demonstradas. | Evidência válida para as metas originais de 100/500/2.000 ms, com população, revisão e corpus explícitos. |
| Rodada UX-FIND, incluindo sua preparação | Concluir a coleta nativa após a correção do seletor, revisar o estímulo sem pistas, vincular o ambiente dos participantes e aplicar cinco sessões. | Duas tarefas por pessoa; pelo menos 4/5 por tarefa em até 240 s, sem orientação, com objeto e evidência corretos. **0/5 humanos realizados.** |
| Integração final | Reconciliar o candidato final com o dev vigente e executar os gates de destino. | Fonte composta qualificada, revisão e integração da stack. PRs #1783/#1784 permanecem draft; não houve merge em dev ou deploy. |

O [preflight R31](evidence/r31-integration-preflight.json) distingue a mergeabilidade indicada para a stack da qualificação real contra o dev vigente. A integração isolada do R28 não foi promovida e não certifica automaticamente o destino atual.

## Regras para a próxima continuação

- Começar por este arquivo e os receipts referenciados; não reconstruir toda a campanha a partir dos estados globais históricos.
- A busca pelo store histórico foi encerrada por confirmação do responsável. Não pedir novamente o mesmo arquivo. **C05 continua factCount:null no R30**; zero pertence somente à projeção nova comprovada.
- O perfil novo usa o produtor oficial e tem origem declarada. Não representa conhecimento histórico recuperado nem autoriza inventar fatos.
- Não repetir 306 observações por uma atualização documental, nem reabrir todos os WPs sem regressão ou requisito concreto.
- O experimento de frames é suplementar, sem novo gate. Os quatro cliques do instrumento R31 não são desempenho nativo certificado.
- Agentes não contam como humanos. O CI isolado e seus screenshots não estabelecem um ambiente disponível aos participantes.
- Manter execução do produto/testes/build/geração no Linux Actions. Não reiniciar o Orchestra do responsável. Nenhuma meta, tarefa ou população foi reduzida.
