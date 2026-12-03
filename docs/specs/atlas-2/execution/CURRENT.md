# Atlas 2.0 — estado atual e encerramento

Contrato: **AT2-R1**. Continuação **R32**. Campanha: **IN_PROGRESS / NOT_GRANTED**.

A retomada concluiu a preparação técnica T1/T2, a integração isolada com o dev identificado, a coleta nativa completa e uma correção de trabalho duplicado em Ownership. **O aceite global continua pendente de desempenho e das cinco sessões humanas.** Estados históricos de WPs não representam 22 funcionalidades por implementar.

## O que foi concluído

| Frente | Resultado e evidência |
| --- | --- |
| Preparação nativa T1/T2 | [Run 47024733630](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47024733630): um cenário passou, 43 verificações de integridade, oito PNGs de 1440 × 900 revisados. Cinco fontes de T2 e a fonte de T1 correspondem ao GitHub. |
| Estímulo T2 | A captura corrigida recebe **PASS_FOR_T2_REFERENCE_IMAGE_ONLY**. Projeto, revisão e caminhos estão mascarados; navegação principal preservada. A imagem anterior continua rejeitada no seu registro. |
| Integração isolada | [PR #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836), em draft: composição com dev dadb67f, lock produzido oficialmente e cinco gates iniciais aprovados. O Client oficial reproduziu os 74 arquivos sem diferença. |
| Ownership | Removida a segunda derivação idêntica de hashes da hierarquia. Território reutiliza os valores da hierarquia espacial criada na mesma chamada, com estruturas independentes e sem cache entre builds. |
| Qualificação de Ownership | [Qualidade 47026202566](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47026202566): tipos, 13 guards e 4.602 testes aprovados; 17 skipped e três todo permanecem separados. [Produtor 47026207763](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47026207763): dois bundles oficiais, geração repetida idêntica. |
| Consumidores e regressões | [Consumidor 47027399774](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47027399774), [tipos 47027404734](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47027404734), [HTTP 47027410022](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47027410022) e [mutações 47028238950](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47028238950): aprovados. Os testes rejeitam alias indevido, hash errado e reutilização obsoleta, e passam antes/depois com os bytes originais restaurados. |

A fonte instalada de Ownership é [aa86de4](https://github.com/gustavomhss/hugr-orchestra/commit/aa86de4d203472da3dfe06d972c1925a54cdd77e). O mesmo módulo Atlas completo está na feature [1f93dc4](https://github.com/gustavomhss/hugr-orchestra/commit/1f93dc4e51a35ae1762467c1556c4547a5db6cc9): árvore 5a764da50094290cdf955e97ad2a296fe310c94f. A equivalência do módulo não transfere automaticamente corpus, manifesto ou desempenho entre checkouts.

## Desempenho: população completa, duas metas ainda não certificadas

O [benchmark 47023015198](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47023015198) pertence à fonte 7a0c00f e ao snapshot 9253bc4, **anteriores à otimização de Ownership**. Foram preservadas 306/306 observações, 102 por operação em três repetições, zero falhas, skips ou retries. As 204 observações de Event Timing têm vínculo qualificado com a ação e o estado; não houve ausência, filtragem de falhas ou substituição por zero.

P95 nearest-rank, com as metas originais:

| Operação | Meta | Recibo de bitmap | Observação DOM | Event Timing do navegador |
| --- | ---: | ---: | ---: | ---: |
| Primeiro mapa útil | 2.000 ms | 3.574,9 ms | 3.412,6 ms | Não aplicável à carga inicial |
| Escopo em cache | 500 ms | 462,2 ms | 241,9 ms | Intervalo de 212 a 220 ms |
| Seleção local | 100 ms | 510,9 ms | 275,7 ms | Intervalo de 188 a 196 ms |

**Escopo em cache tem suporte numérico dentro da meta. Seleção e primeiro mapa continuam NOT_CERTIFIED.** Event Timing exclui a entrega do screenshot, mas inclui o trabalho síncrono do próprio probe e possíveis layouts forçados. O resultado acima da meta não atribui automaticamente todo o excesso ao produto. O intervalo preserva o arredondamento de oito milissegundos; esses relógios não são apresentação física, INP ou uma medida isolada de paint.

O corpus observado contém 21.251 objetos, 69.809 arestas e 8.749 documentos indexados. O manifesto é idêntico nas três repetições; ausências de conhecimento e consistência mixed continuam explícitas. O [arquivo de evidência](evidence/r32-performance-evidence.tar.xz) restaura os 354 arquivos originais, incluindo todos os 306 PNGs, sem perda de bytes.

### Diagnóstico da seleção e do primeiro mapa

Na seleção, o p95 do intervalo de processamento foi 113,9 ms e o atraso anterior ao processamento foi 1,8 ms. Percentis não são aditivos. Uma inspeção identificou a varredura das arestas no componente de relações e o custo de reatividade como candidatos; o probe também faz leituras de geometria. A primeira coleta curta [47028665980](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47028665980) falhou antes das amostras: a resposta HTTP grande saiu do buffer padrão do inspector, e a configuração de produção abriu uma conexão paralela para 127.0.0.1:4096. Permanecem preservados zero amostras/zero perfis, 37 erros registrados e cleanup completo; zero amostras não significa latência zero.

O reparo [4f2bca0](https://github.com/gustavomhss/hugr-orchestra/commit/4f2bca05159a43401bcce28e06b3fa33c09fa09d) usa o observador CDP limitado já comprovado em T1/T2 e a configuração nativa de desempenho existente, sem alterar configs gerais ou allowlists. Os [tipos 47031243561](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47031243561) passaram. O [diagnóstico 47031238748](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47031238748) está em execução: três repetições reais, uma navegação e 12 seleções por repetição, preservando todos os casos. **Não há atribuição causal nem aprovação de desempenho a partir desse diagnóstico.**

Uma [alternativa local de seleção](evidence/r32-selection-candidate-analysis.md), com dois pareceres estáticos e três testes preparados, retira a travessia dos proxies de arestas mantendo o filtro XOR, a ordem, duplicatas e a atualização por novo snapshot. Ela está **PREPARED_NOT_EXECUTED / NOT_APPLIED**. Não deve ser incorporada só por inspeção: aguarda a atribuição do perfil e a qualificação focal.

No primeiro mapa, os 102 recursos de snapshot observados têm 21.250.701 bytes decodificados. O p95 de espera por headers é 1.485,7 ms; o término da resposta ocorre em 2.271,3 ms desde a navegação, e o intervalo até a observação DOM tem p95 de 1.343,0 ms. São diagnósticos do buffer de recursos observado, sem garantia de rede completa ou atribuição exclusiva a serialização, parsing, modelo ou layout.

### Ownership: trabalho redundante removido, ganho total não demonstrado

O perfil original [47023001124](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47023001124) mostrou dois caminhos de derivação de hash. Após o patch, o [perfil 47027414738](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47027414738) observou apenas um; território aparece em duas amostras. A participação inclusiva de foldNodeHash passou de 47,06% para 26,39% das amostras brutas.

**Não foi observada redução do tempo total nessa comparação:** handler 27.904,94 → 29.878,48 ms; cliente 28.461,25 → 30.541,81 ms. As execuções usam checkouts/corpora diferentes e têm somente uma leitura fria cada. Não são p95 ou um experimento de ganho causal. Ambas retornam HTTP 200 e exatamente os mesmos 7.322 bytes.

O segundo perfil identifica decodificação de SCIP em 45,10% das 5.472 amostras, com índice de 469.762.726 bytes e 10.772 documentos. A latência fria continua aberta; uma próxima intervenção precisa preservar frescor e evitar reter fortemente o índice bruto que motivou a correção R30.

## UX-FIND: preparação comprovada, humanos 0/5

A prova integrada pertence exclusivamente a 705de24/06ab42b. Os seis objetos C01–C06 foram enumerados; C05 tem zero fatos **somente no novo store vazio produzido oficialmente**. O histórico permanece factCount:null. A busca pelo store histórico foi encerrada por confirmação do responsável e não deve ser reaberta.

T1 começou em escopo amplo, sem seleção ou consulta. A busca por “Atlas” retornou 5.908 resultados; a automação avançou 18 páginas até C01. O objeto não tem finalidade declarada no novo store e a interface mostra honestamente essa ausência. Os bytes da fonte estão corretos, mas o percurso usa um oráculo de facilitador: **não comprova descoberta humana por finalidade nem conclusão em 240 segundos**.

T2 percorreu três relações até a implementação de Ownership. A [imagem revisada](evidence/r32-native-integrated/atlas-t2-stimulus-candidate.png) é adequada como referência estática da tela. Os PNGs de fonte mostram identidade e manifesto; o conteúdo completo é sustentado pelos bytes HTTP e assertions DOM.

O [roteiro](UX-FIND.md), a [preparação](UX-FIND.preparation-r31.md) e o [template de sessões](UX-FIND.sessions.template.json) foram atualizados. **Ambiente dos participantes ainda não vinculado; humanos 0/5.** O localhost de CI foi encerrado no cleanup e não serve como ambiente disponível às pessoas. Os critérios permanecem: duas tarefas por pessoa, objeto e evidência corretos, sem orientação, pelo menos quatro de cinco pessoas por tarefa em até 240 segundos.

## Integração e fila de encerramento

A integração inicial corrigiu conflitos reais e produziu o lock no Linux com os 58 manifests preservados. A geração canônica do Client, os testes do runner, tipos, APIs e tipos E2E passaram. Após a otimização instalada, os guards de destino [47028713511](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47028713511) passaram com 78 regras, 749 caminhos, zero gates, 100 warnings e zero erros. O [atlas-guard 47028713502](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47028713502) executou o detector; o teste funcional de Own foi **skipped**, pois não houve alteração em caminho ancorado. Não é uma nova prova funcional de Own.

| Frente restante | Próximo resultado necessário |
| --- | --- |
| Desempenho | Atribuir e tratar os custos demonstrados de seleção, primeiro mapa e leitura fria de Ownership; qualificar as metas originais com o corpus e a população contratados. |
| Rodada humana | Vincular um ambiente real e seu corpus/manifesto; aplicar as cinco sessões e revisar os resultados sem usar agentes como participantes. |
| Integração final | Manter a composição atualizada e qualificada após mudanças de produto; concluir o aceite antes da integração final da stack. PRs permanecem draft. |

Não houve merge em dev ou deploy. Não foram executados produto, testes, builds ou geradores localmente, nem jobs Windows/macOS, nem reinício do Orchestra do responsável.

## Como continuar sem repetir a campanha

Começar por este arquivo e pelas fontes/run IDs citados. Preservar os recibos históricos, inclusive a imagem rejeitada e a primeira tentativa do harness de mutações que falhou ao conferir o formato abreviado de uma mensagem; a correção desse harness não alterou o hash absoluto exigido pelo teste do produto.

Repetir apenas a qualificação necessária a uma mudança concreta. Atualizações documentais não exigem outra coleta de 306 amostras. O diagnóstico de 36 cliques e três navegações não substitui essa população nem concede aceite. Os resultados R30/R31 e os estados históricos permanecem no Git e em [RESUME.md](RESUME.md); nenhum deles é apagado ou promovido por esta consolidação.
