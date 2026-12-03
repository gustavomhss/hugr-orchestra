# Atlas 2.0 — estado atual e encerramento

Contrato: **AT2-R1**. Continuação **R33**. Campanha: **IN_PROGRESS / NOT_GRANTED**.

A retomada concluiu a preparação técnica T1/T2, a coleta nativa histórica, a correção de trabalho duplicado em Ownership e a leitura do snapshot sem reatividade profunda. A composição limpa R33 é [537eada](https://github.com/gustavomhss/hugr-orchestra/commit/537eadaecf6b72367f8d9ca7639dd04e130aeea7), funcionalmente qualificada, construída sobre o baseline `atlas-integration-r32` [1391ebf](https://github.com/gustavomhss/hugr-orchestra/commit/1391ebfa7da4ca2955155f164ada6999f3f69228), composto com `dev` [0802dd5](https://github.com/gustavomhss/hugr-orchestra/commit/0802dd57fc8fa8d1cb087591f833c24be07bc5e9). **O aceite global continua pendente de desempenho e das cinco sessões humanas.** Estados históricos de WPs não representam 22 funcionalidades por implementar.

R33 concluiu o diagnóstico HTTP nativo, a prova focal de frescor na página real com dados sintéticos e a análise do custo do probe. O candidato nativo [4d64c5d](https://github.com/gustavomhss/hugr-orchestra/commit/4d64c5d6bdd711bc3fec4d51de526ca7d18b7868), em `atlas-catalog-r33`, passou qualidade e produtor oficiais; o único bundle alterado foi verificado e instalado em [8b1fe45](https://github.com/gustavomhss/hugr-orchestra/commit/8b1fe45b195789ccc5f75b68c389c3eec844e94a). A [coleta representativa 47106624728](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47106624728) **concluiu com 306/306 observações**, 102 por operação, três testes aprovados e zero falhas, skips ou retries. Os resultados atuais estão na seção seguinte. Desempenho **NOT_CERTIFIED**, cinco sessões humanas pendentes e busca histórica de C05 **CLOSED**.

## O que foi concluído

| Frente | Resultado e evidência |
| --- | --- |
| Preparação nativa T1/T2 | [Run 47024733630](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47024733630): um cenário passou, 43 verificações de integridade, oito PNGs de 1440 × 900 revisados. Cinco fontes de T2 e a fonte de T1 correspondem ao GitHub. |
| Estímulo T2 | A captura corrigida recebe **PASS_FOR_T2_REFERENCE_IMAGE_ONLY**. Projeto, revisão e caminhos estão mascarados; navegação principal preservada. A imagem anterior continua rejeitada no seu registro. |
| Integração isolada | [PR #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836), em draft. Baseline `1391ebf` com `dev` `0802dd5`; composição limpa R33 `537eada`, qualificada funcionalmente. A composição inicial com `dadb67f`, o lock oficial, os cinco gates iniciais e a reprodução dos 74 arquivos do Client conservam os vínculos históricos; os gates atuais estão abaixo. |
| Ownership | Removida a segunda derivação idêntica de hashes da hierarquia. Território reutiliza os valores da hierarquia espacial criada na mesma chamada, com estruturas independentes e sem cache entre builds. |
| Qualificação de Ownership | [Qualidade 47026202566](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47026202566): tipos, 13 guards e 4.602 testes aprovados; 17 skipped e três todo permanecem separados. [Produtor 47026207763](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47026207763): dois bundles oficiais, geração repetida idêntica. |
| Consumidores e regressões | [Consumidor 47027399774](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47027399774), [tipos 47027404734](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47027404734), [HTTP 47027410022](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47027410022) e [mutações 47028238950](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47028238950): aprovados. Os testes rejeitam alias indevido, hash errado e reutilização obsoleta, e passam antes/depois com os bytes originais restaurados. |

A fonte instalada de Ownership é [aa86de4](https://github.com/gustavomhss/hugr-orchestra/commit/aa86de4d203472da3dfe06d972c1925a54cdd77e). O mesmo módulo Atlas completo está na feature [1f93dc4](https://github.com/gustavomhss/hugr-orchestra/commit/1f93dc4e51a35ae1762467c1556c4547a5db6cc9): árvore 5a764da50094290cdf955e97ad2a296fe310c94f. A equivalência do módulo não transfere automaticamente corpus, manifesto ou desempenho entre checkouts.

## Desempenho R33: coleta completa, certificação pendente

O [run 47106624728](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47106624728) executou a fonte instalada `8b1fe45b195789ccc5f75b68c389c3eec844e94a`, snapshot `fd09a085ed49ef77597b3d1c33173d2858f7190b`. A coleta preserva o request e os protocolos originais: **306/306 observações**, 102 por operação em três repetições, workers 1, retries 0; três testes passaram, sem skips ou flaky. As **204 ligações Event Timing** passaram a validação semântica e temporal, sem issues ou invalidações. O cleanup nativo terminou nas três repetições e o cleanup do workflow passou.

P95 agregado nearest-rank das 102 observações de cada operação:

| Operação | Meta | Recibo de bitmap | Observação DOM | Event Timing do navegador |
| --- | ---: | ---: | ---: | ---: |
| Primeiro mapa útil | 2.000 ms | 3.497,3 ms | 3.350,4 ms | Não aplicável à carga inicial |
| Escopo em cache | 500 ms | 384,9 ms | 144,1 ms | Intervalo de 116 a 124 ms |
| Seleção local | 100 ms | 406,4 ms | 188,5 ms | Intervalo de 92 a 100 ms |

**O primeiro mapa continua acima da meta.** O escopo tem suporte numérico dentro da meta, inclusive pelo limite superior do recibo de bitmap. A seleção tem suporte numérico suplementar pelo Event Timing, cujo intervalo superior está **exatamente em 100 ms**, sem margem. Isso não é uma certificação de apresentação física ou de aceite global: bitmap/DOM incluem a automação e coleta, enquanto Event Timing descreve o evento até a atualização do navegador, com a semântica observada no dispatch. A resolução de oito milissegundos permanece representada pelo intervalo; não subtrair overhead, trocar relógios ou somar percentis.

O corpus desta execução tem **21.511 objetos, 70.795 arestas e 8.852 documentos indexados**. O manifesto `25b736bd89e6197415731fbdd55834c505aad3c73723e73e1a5bd8df322caa27` é idêntico nas três repetições. Consistência mixed, fontes ausentes e a preparação nativa antes da medição permanecem explícitas. Esses números não descrevem uma sessão humana nem a inicialização fria de um store.

Os 102 recursos de snapshot ligados a essas navegações retornaram HTTP 200, com **21.543.120 bytes decodificados**. O p95 de espera por headers foi 1.456,8 ms, o término da resposta ocorreu em 2.208,9 ms desde a navegação, a transferência do corpo levou 90,5 ms e o intervalo de responseEnd até a observação DOM teve p95 de 1.349,0 ms. Cada intervalo foi calculado por observação antes do percentil; esses p95 não se somam nem se subtraem. A completude do buffer de recursos não foi registrada, portanto isso é diagnóstico dos recursos observados, sem alegação de trace de rede completo. O término da resposta já excede a meta total em parte da população e ajuda a localizar o próximo trabalho no primeiro mapa.

A [revisão numérica](evidence/r33/performance/review.json), a [revisão de imagens](evidence/r33/performance/image-review.json) e o [manifesto de preservação](evidence/r33/performance/preservation.json) conservam os limites. O [arquivo completo](evidence/r33/performance/r33-performance-originals.tar.xz) restaura **todos os 354 membros originais**, incluindo os 306 PNGs, com caminhos e bytes iguais aos do ZIP de CI.

A integridade dos 306 PNGs foi conferida. Foram vistos diretamente **22 arquivos**, cobrindo as **15 classes de bytes/RGB distintas**; os outros 284 estão vinculados por comparação integral de bytes, sem serem contados como 284 inspeções independentes. As classes mostram mapa, alvos, seleção e inspetor coerentes, com recortes de viewport documentados e ausências de finalidade/ownership explícitas. Os campos `bitmapReview` dos recibos originais permanecem inalterados; a revisão visual é um documento separado e não é aceite humano ou medição de apresentação física.

A comparação com R32 abaixo é descritiva: a seleção passou do intervalo Event Timing de 188–196 ms para 92–100 ms, e o escopo de 212–220 ms para 116–124 ms. Fontes e corpora mudaram e houve mais de uma intervenção; isso não isola a contribuição do memo de ancestrais nem demonstra speedup causal. A campanha permanece **IN_PROGRESS / NOT_GRANTED**, com desempenho **NOT_CERTIFIED**.

### Referência histórica R32 — população anterior às correções


O [benchmark 47023015198](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47023015198) pertence à fonte 7a0c00f e ao snapshot 9253bc4, **anteriores à otimização de Ownership**. Foram preservadas 306/306 observações, 102 por operação em três repetições, zero falhas, skips ou retries. As 204 observações de Event Timing têm vínculo qualificado com a ação e o estado; não houve ausência, filtragem de falhas ou substituição por zero.

P95 nearest-rank, com as metas originais:

| Operação | Meta | Recibo de bitmap | Observação DOM | Event Timing do navegador |
| --- | ---: | ---: | ---: | ---: |
| Primeiro mapa útil | 2.000 ms | 3.574,9 ms | 3.412,6 ms | Não aplicável à carga inicial |
| Escopo em cache | 500 ms | 462,2 ms | 241,9 ms | Intervalo de 212 a 220 ms |
| Seleção local | 100 ms | 510,9 ms | 275,7 ms | Intervalo de 188 a 196 ms |

**Naquela coleta R32, escopo em cache tinha suporte numérico dentro da meta; seleção e primeiro mapa não foram certificados.** Event Timing exclui a entrega do screenshot, mas inclui o trabalho síncrono do próprio probe e possíveis layouts forçados. O resultado acima da meta não atribui automaticamente todo o excesso ao produto. O intervalo preserva o arredondamento de oito milissegundos; esses relógios não são apresentação física, INP ou uma medida isolada de paint.

O corpus observado contém 21.251 objetos, 69.809 arestas e 8.749 documentos indexados. O manifesto é idêntico nas três repetições; ausências de conhecimento e consistência mixed continuam explícitas. O [arquivo de evidência](evidence/r32-performance-evidence.tar.xz) restaura os 354 arquivos originais, incluindo todos os 306 PNGs, sem perda de bytes.

### Diagnóstico da seleção e do primeiro mapa

Na seleção, o p95 do intervalo de processamento foi 113,9 ms e o atraso anterior ao processamento foi 1,8 ms. Percentis não são aditivos. Uma inspeção identificou a varredura das arestas no componente de relações e o custo de reatividade como candidatos; o probe também faz leituras de geometria. A primeira coleta curta [47028665980](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47028665980) falhou antes das amostras: a resposta HTTP grande saiu do buffer padrão do inspector, e a configuração de produção abriu uma conexão paralela para 127.0.0.1:4096. Permanecem preservados zero amostras/zero perfis, 37 erros registrados e cleanup completo; zero amostras não significa latência zero.

O reparo [4f2bca0](https://github.com/gustavomhss/hugr-orchestra/commit/4f2bca05159a43401bcce28e06b3fa33c09fa09d) usa o observador CDP limitado já comprovado em T1/T2 e a configuração nativa de desempenho existente, sem alterar configs gerais ou allowlists. Os [tipos 47031243561](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47031243561) passaram. O [diagnóstico 47031238748](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47031238748) **concluiu com sucesso**, incluindo o cleanup Linux: três navegações e 36 seleções, sem erros. A primeira repetição não incluiu os scripts da própria captura no catálogo; as duas seguintes os incluíram e permanecem separadas, sem agregado de desempenho.

A análise histórica registrou pesos amostrados de 467,313 no filtro de relações e 403,251 no grupo de modelo/projeção, com 244,295 sob helpers de proxy. A revisão R33 encontrou `timeDeltas` negativos nesses CPU profiles; por isso, essas somas históricas não são interpretadas como duração física válida em milissegundos. As pilhas identificam os caminhos investigados, mas não demonstram ganho de latência. As novas durações auditadas do probe vêm dos eventos completos de trace descritos abaixo.

**A correção de UI já foi aplicada na integração `1391ebf`.** O memo conserva a leitura da referência reativa do snapshot e entrega `unwrap(snapshot)` ao modelo, evitando a travessia profunda dos proxies. Preserva a substituição integral de leituras, comparação, caches, relações, ordem, duplicatas e paginação; o contrato depende de payloads usados de modo imutável. Um arquivo de produto mudou e dois arquivos de testes foram acrescentados. A [análise da alternativa local de seleção](evidence/r32-selection-candidate-analysis.md) continua como registro histórico; sua proposta isolada não deve ser confundida com a intervenção efetivamente adotada na entrada do modelo.

| Qualificação da correção de UI | Resultado e vínculo |
| --- | --- |
| [Funcional 47035592655](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47035592655) | 41 pass, 0 fail, cinco arquivos, 301 assertions. Snapshot `c69216daf94769edabf1bda4dd2a08e059983e7b`; pai `1391ebf`; único delta `.ci-run.json`. |
| [Tipos 47035597461](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47035597461) | PASS de tipos, sem inferir cobertura E2E pelo nome do workflow. Snapshot `375a8d81cdd7a5fd74cc6686ac1be48b332d8b77`; pai `1391ebf`; único delta `.ci-run.json`. |

Os dois workflows e seus cleanups Linux passaram. O harness inicial de frescor usa controlador e modelos reais, mas não monta AtlasPage. R33 acrescentou a prova focal da página de produção descrita abaixo, com dados HTTP explicitamente sintéticos. **A população representativa com o candidato instalado foi concluída em R33, com os resultados e limites apresentados acima; desempenho permanece NOT_CERTIFIED.**

Na navegação limpa do diagnóstico R32, `responseEnd` foi 2.292,5 ms, acima da meta total de 2.000 ms; uma navegação isolada não define p95 nem atribui esse custo a uma única etapa. A atribuição nativa R33 está abaixo. Preservar o protocolo, o corpus contratado e as 306 observações ao qualificar o candidato final.

No primeiro mapa, os 102 recursos de snapshot observados têm 21.250.701 bytes decodificados. O p95 de espera por headers é 1.485,7 ms; o término da resposta ocorre em 2.271,3 ms desde a navegação, e o intervalo até a observação DOM tem p95 de 1.343,0 ms. São diagnósticos do buffer de recursos observado, sem garantia de rede completa ou atribuição exclusiva a serialização, parsing, modelo ou layout.

### R33: resposta snapshot nativa e candidato de catálogo

O [diagnóstico 47101549099](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47101549099) passou na fonte de harness [3a52a01](https://github.com/gustavomhss/hugr-orchestra/commit/3a52a01cffbd38c2d7c162272c3c7ce1bdbd5e5d), snapshot `3c49bfd0ffa27e88153e605279a42db67be55ac1`, sobre a base de produto `1391ebf`. Foi uma preparação real e três leituras HTTP aquecidas, sem navegador, retries ou observações de benchmark. Todas retornaram HTTP 200 e os mesmos **21.541.294 bytes** da preparação, SHA-256 `37156ed4c205300b75cb83c29eb97bb445af68a001696295f4d1d4421b9422e2`; manifesto `f02472a25ad80b3979f856253aed617eb919bbec769a4b9f1f6621ba165c47fc`, 21.510 objetos, 70.789 arestas e 8.851 documentos indexados.

| Leitura aquecida | Handler observado | Cliente até corpo completo | Pilhas brutas |
| --- | ---: | ---: | ---: |
| 1 | 1.069,392 ms | 1.199,971 ms | 198 |
| 2 | 1.480,468 ms | 1.560,030 ms | 221 |
| 3 | 1.114,115 ms | 1.197,016 ms | 201 |

As **620 pilhas brutas** distribuem-se em grupos externos exclusivos: snapshot nativo 432 (69,68%), comparação integral da entrada 97 (15,65%), elegibilidade da entrada 75 (12,10%) e demais 16 (2,58%). Dentro do grupo nativo, `structuralCatalog` aparece em 99 pilhas; seu helper de caminhos ancestrais, em 30. Os grupos internos são inclusivos e não se somam aos externos. A participação nas pilhas não é participação no tempo decorrido; o relógio cliente inclui sampler e preservação de relatórios. Igualdade dos bytes isoladamente não prova hit de cache, mas as pilhas mostram o caminho real de elegibilidade/comparação do cache HTTP existente. **Nenhum cache HTTP adicional foi adotado.**

O cleanup preservou o store original e os bytes rastreados, removeu apenas o índice gerado e encerrou o processo com código 0, sem sinal. A [análise completa](evidence/r33/snapshot-profile/r33-snapshot-analysis.json), o [recibo nativo](evidence/r33/snapshot-profile/atlas-snapshot-diagnostic-receipt.json) e o [manifesto dos originais](evidence/r33/manifest.json) preservam todas as três leituras e perfis. Os corpos idênticos têm seus caminhos originais mapeados para os bytes únicos preservados. Não há p95, ganho causal ou qualificação de UI decorrente desse diagnóstico.

O candidato [4d64c5d](https://github.com/gustavomhss/hugr-orchestra/commit/4d64c5d6bdd711bc3fec4d51de526ca7d18b7868) reutiliza a decomposição determinística de caminhos ancestrais somente durante uma chamada de `structuralCatalog`. Não cria cache persistente, normalização de chave ou retenção do SCIP bruto. A oportunidade foi inferida do perfil; o custo de retenção e consulta também precisa entrar na medição final.

| Gate do candidato nativo | Resultado e vínculo |
| --- | --- |
| [Qualidade 47104967982](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47104967982) | SUCCESS, snapshot `94a42fa85f20aa1c52d178ce4e7d41acb573b70e`, fonte `4d64c5d`. Wrapper: 1 pass, 80 assertions, 21 spawns omni. Suíte nativa: 597 arquivos pass e 2 skipped; 4.602 testes pass, 17 skipped e 3 todo, de 4.622. Os limites de folding no Linux permanecem explícitos; não é cobertura de outras plataformas. |
| [Produtor 47104975630](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47104975630) | SUCCESS, snapshot `5800b09ae69903dc91b68bc5b7e3041a0e62adee`, fonte `4d64c5d`. 1 teste, 68 assertions, 7 spawns omni; jobs e cleanup aprovados. Proveniência oficial contém as duas gerações e 24 arquivos. |

O artefato oficial `15716254468`, 440.166 bytes, tem SHA-256 `d3e07c357d9b31fbe549b28ec438048c18fe6ea32c38298fd789ec1322f5f8aa`. A comparação verificada identifica somente `src/generated/surface.js` alterado: 638.015 bytes, SHA-256 `956b37e7dd6ba8e6a14116dfa2d7f843781cdee862bfb482086ea7d434f77987`. [Proveniência](evidence/r33/qualification/producer-provenance.json) e [verificação do delta](evidence/r33/qualification/producer-verified-changes.json) estão preservadas. O bundle oficial foi instalado no candidato [8b1fe45](https://github.com/gustavomhss/hugr-orchestra/commit/8b1fe45b195789ccc5f75b68c389c3eec844e94a), pai `4d64c5d`, tree `7ec4ae91bca19a2f4e2dd359bfdea882e33b953f`; blob `62940e1f8e544febdc905a90204d581859c4116e`. **Qualidade e reprodutibilidade do produtor não estabelecem ganho de latência.**

A [coleta completa 47106624728](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47106624728), snapshot `fd09a085ed49ef77597b3d1c33173d2858f7190b`, mediu essa fonte instalada `8b1fe45`. O request é exatamente o histórico de `9253bc4`/47023015198 e todas as 306 observações foram coletadas. Os p95 agregados estão na seção R33 acima; o resultado não isola ganho causal do memo. Uma composição documental posterior não herda um p95 de HEAD; a equivalência dos arquivos de produto fica registrada separadamente.

A revisão do fingerprint do índice não encontrou SHA duplicado dentro da mesma captura: a leitura inicial e os consumidores reutilizam o Buffer/digest pelo caminho exato em `createReadSources`. Uma captura nova relê e identifica os bytes para detectar substituições de mesmo tamanho/mtime. Nenhum patch de remoção de hash foi adotado; a [revisão de fonte e pilhas](evidence/r33/snapshot-profile/r33-index-fingerprint-review.json) preserva a distinção entre fingerprint dos bytes e identidade canônica do manifesto.

### R33: frescor da página e decisão sobre o probe

A prova [47101732775](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47101732775), fonte [b35f5e5](https://github.com/gustavomhss/hugr-orchestra/commit/b35f5e544c84d97cd36b494d30b8a769cd823ddf), snapshot `4c4a863197201fb2b7873d478ba1fdba842d4dbb`, passou com **um cenário Chromium/Linux**, zero falhas, skips, flaky ou retries. Monta AtlasPage real em bundle de produção e usa HTTP/SSE sintéticos: verifica leitura inicial, substituição visível mantendo seleção/HEAD/manifesto/URL e estabilidade visível após resposta idêntica. Nove solicitações esperadas, nenhuma inesperada e zero erros da página. Os [tipos combinados 47101742063](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47101742063) passaram no snapshot `27cd6b69f3be39fe2af47dadf7965dc85b91946b`, pai `b35f5e5`, **incluindo E2E**. O script real é `bun run typecheck:e2e && tsgo -b`; o log confirma `tsgo -p e2e/tsconfig.json`. Ler apenas o tsconfig de produto omite essa delegação. A [verificação E2E adicional 47107558910](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47107558910), snapshot `1dc22dcec439cff75e6fa418be286a4cdcb9e00c`, também passou: 1 pass, 0 fail e cleanup aprovado. Foi lançada após essa interpretação incompleta; é redundante e não representa gate que faltava em `b35f5e5`.

Os dois PNGs originais de 1440 × 900 sustentam a mudança visível do rótulo e a seleção. A composição das relações é comprovada pelas assertions DOM; os nomes individuais estão fora da área visível dos PNGs. A etapa idêntica não comprova identidade interna de objetos/memos ou ausência de render. A prova não usa repositório/store nativo, foco físico ou pessoas; não concede desempenho ou UX-FIND. A [revisão focal](evidence/r33/ui-refresh/r33-refresh-review.json), o [recibo](evidence/r33/ui-refresh/atlas-snapshot-refresh-receipt.json) e o [manifesto dos originais](evidence/r33/manifest.json) registram esses limites.

A análise offline do primeiro repeat limpo do diagnóstico R32 mediu **10,495 ms de callbacks do probe dentro de 1.140,354 ms de dispatch dos 12 cliques (0,920%)**. O `bubble`, incluindo `read` e geometria, custou 0,702–0,858 ms por seleção. Os callbacks completos somam 25,542 ms, incluindo trabalho posterior ao dispatch; não usar essa soma no denominador de processamento. Nenhum Layout/UpdateLayoutTree aparece dentro dos callbacks do probe. No mesmo dispatch, 12 layouts (22,644 ms) e 24 atualizações de estilo (2,490 ms) têm pilhas de produto.

Os CPU profiles contêm deltas negativos; a atribuição temporal acima usa eventos completos do trace, não a soma assinada desses deltas. As 26 amostras inclusivas sob o probe, 1.572 sob produto e 1.108 sob o snapshotter Playwright usam o denominador dos 8.483 registros dos 12 perfis completos, e não a latência do clique. Navegação e repeats contaminados permanecem separados. **Não há evidência para retirar ou alterar agora as verificações semânticas do probe.** [Análise](evidence/r33/browser-profile/probe-cost-analysis.md), [dados](evidence/r33/browser-profile/probe-cost-analysis.json) e [manifesto dos originais R32 em três partes](evidence/r33/browser-profile/r32-browser-profile-preservation.json) preservam fontes, sobreposição e limites. A concatenação restaura o tar.xz original byte a byte. Não subtrair overhead dos p95 históricos.

### Ownership: trabalho redundante removido, ganho total não demonstrado

O perfil original [47023001124](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47023001124) mostrou dois caminhos de derivação de hash. Após o patch, o [perfil 47027414738](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47027414738) observou apenas um; território aparece em duas amostras. A participação inclusiva de foldNodeHash passou de 47,06% para 26,39% das amostras brutas.

**Não foi observada redução do tempo total nessa comparação:** handler 27.904,94 → 29.878,48 ms; cliente 28.461,25 → 30.541,81 ms. As execuções usam checkouts/corpora diferentes e têm somente uma leitura fria cada. Não são p95 ou um experimento de ganho causal. Ambas retornam HTTP 200 e exatamente os mesmos 7.322 bytes.

O segundo perfil identifica decodificação de SCIP em 45,10% das 5.472 amostras, com índice de 469.762.726 bytes e 10.772 documentos. A latência fria continua aberta; uma próxima intervenção precisa preservar frescor e evitar reter fortemente o índice bruto que motivou a correção R30.

## UX-FIND: preparação comprovada, humanos 0/5

A prova integrada pertence exclusivamente a 705de24/06ab42b. Os seis objetos C01–C06 foram enumerados; C05 tem zero fatos **somente no novo store vazio produzido oficialmente**. O histórico permanece factCount:null. A busca pelo store histórico está **CLOSED**, por confirmação do responsável, e não deve ser reaberta.

T1 começou em escopo amplo, sem seleção ou consulta. A busca por “Atlas” retornou 5.908 resultados; a automação avançou 18 páginas até C01. O objeto não tem finalidade declarada no novo store e a interface mostra honestamente essa ausência. Os bytes da fonte estão corretos, mas o percurso usa um oráculo de facilitador: **não comprova descoberta humana por finalidade nem conclusão em 240 segundos**.

T2 percorreu três relações até a implementação de Ownership. A [imagem revisada](evidence/r32-native-integrated/atlas-t2-stimulus-candidate.png) é adequada como referência estática da tela. Os PNGs de fonte mostram identidade e manifesto; o conteúdo completo é sustentado pelos bytes HTTP e assertions DOM.

O [roteiro](UX-FIND.md), a [preparação](UX-FIND.preparation-r31.md) e o [template de sessões](UX-FIND.sessions.template.json) foram atualizados. **Ambiente dos participantes ainda não vinculado; humanos 0/5.** O localhost de CI foi encerrado no cleanup e não serve como ambiente disponível às pessoas. Os critérios permanecem: duas tarefas por pessoa, objeto e evidência corretos, sem orientação, pelo menos quatro de cinco pessoas por tarefa em até 240 segundos.

## Integração e fila de encerramento

A composição limpa R33 é [537eada](https://github.com/gustavomhss/hugr-orchestra/commit/537eadaecf6b72367f8d9ca7639dd04e130aeea7), com somente quatro arquivos: `read-catalog.ts`, o bundle oficial `generated/surface.js`, o spec de refresh e sua fixture sintética. O diagnóstico opt-in e seu spec permanecem em `atlas-profile-r33`. Os [guards 47107104369](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47107104369) e o [atlas-guard 47107104501](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47107104501) concluíram com sucesso; nesse atlas-guard, somente o detector executou; build e Own guard foram skipped, sem prova funcional adicional de Own.

A equivalência de produto entre `8b1fe45` e `537eada` foi vinculada pelas árvores idênticas de `modules/atlas` (`2ce9884e6a5c5b474871bfd35401641dc15c903a`) e `packages/app-shell/src` (`cf5c18dcb1eec90f71507d2f1c08cf8fcd82d7af`), com package/tsconfig idênticos. O benchmark continua identificado pela fonte executada `8b1fe45`, e não por um futuro HEAD documental.

A primeira tentativa de [consumidor 47107116736](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47107116736), snapshot `ab1fc44d48f6c566a7a36df2e28f9d3367511195`, falhou em **Setup Bun, antes dos testes**, com cleanup aprovado. É falha de infraestrutura e não resultado de testes do produto. A segunda tentativa do mesmo run passou: **3 pass, 0 fail, 61 assertions**, job `144257208065`. O gerador reproduziu os bytes instalados; os testes verificaram mismatch/ausência do output e a superfície empacotada com store vazio e real. No cleanup `144258944421`, a branch já removida pela primeira tentativa respondeu 422 `Reference does not exist`; o wrapper concluiu. A falha inicial HTTP 403 no download do Bun permanece registrada, sem resultado de testes. Os tipos E2E já estavam cobertos pelo gate combinado de `b35f5e5`; a execução específica adicional também passou e é redundante. A composição limpa está qualificada funcionalmente, sem aprovação de desempenho.

O baseline de integração qualificado antes de R33 é `1391ebfa7da4ca2955155f164ada6999f3f69228`, com `dev` `0802dd57fc8fa8d1cb087591f833c24be07bc5e9`. Seus [guards 47036401786](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47036401786) passaram. O [atlas-guard 47036401754](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47036401754) passou no detector, mas as etapas funcionais de Own foram **skipped**; não são uma nova prova funcional. A qualificação funcional e de tipos da alteração de UI tem os snapshots próprios identificados acima. Isso não constitui aprovação de toda a suíte nem aceite global.

A integração inicial corrigiu conflitos reais e produziu o lock no Linux com os 58 manifests preservados. A geração canônica do Client, os testes do runner, tipos, APIs e tipos E2E passaram. Após a otimização instalada, os guards de destino [47028713511](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47028713511) passaram com 78 regras, 749 caminhos, zero gates, 100 warnings e zero erros. O [atlas-guard 47028713502](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47028713502) executou o detector; o teste funcional de Own foi **skipped**, pois não houve alteração em caminho ancorado. Não é uma nova prova funcional de Own.

| Frente restante | Próximo resultado necessário |
| --- | --- |
| Desempenho | Reduzir o custo do primeiro mapa (bitmap p95 3.497,3 ms para meta 2.000 ms) preservando frescor, identidade e protocolo; manter explícitos o limite suplementar da seleção e a certificação ainda pendente. A leitura fria de Ownership continua aberta. Os consumidores e a coleta R33 já estão concluídos. |
| Rodada humana | Vincular um ambiente real e seu corpus/manifesto; aplicar as cinco sessões e revisar os resultados sem usar agentes como participantes. |
| Integração final | Reconciliar candidato/destino, revisão independente, gates aplicáveis e conflitos, conforme RES-07 e a autorização vigente. O gate humano externo permanece separado do fechamento técnico; PRs continuam draft e nenhum merge é concedido por este registro. |

O [contrato AT2-R1](../CONTRACTS.md) e [PLAN §18–19](../PLAN.md) exigem AT2-UX-FIND para declarar o aceite integral. [RESUME — RES-07 e gate externo](RESUME.md) distingue esse aceite do fechamento técnico da integração: sessões humanas pendentes não dispensam nem suspendem as correções, medições, revisão e gates executáveis. Essa distinção não altera metas, concede aceite ou substitui a autorização vigente para merge/deploy.

O checkpoint documental teve um finding de empacotamento por log solto em 5c8ff2e; o log foi arquivado com restauração exata em 9898d77. Os [guards 47110920794](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47110920794) e o [detector Atlas 47110920678](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47110920678) passaram. Nenhuma regra, ignore ou label de aprovação foi alterado.

Não houve merge em dev ou deploy. Não foram executados produto, testes, builds ou geradores localmente, nem jobs Windows/macOS, nem reinício do Orchestra do responsável.

## Como continuar sem repetir a campanha

Começar pela composição limpa `537eada`, pelo candidato medido `8b1fe45` e pelo [vínculo de fontes/gates R33](evidence/r33/source-and-gates.json). Diagnóstico, prova focal, qualidade/produtor, consumidor, tipos e a coleta representativa 47106624728 estão concluídos. A verificação E2E adicional passou, mas a cobertura já existia no gate combinado. O próximo trabalho de desempenho deve partir dos resultados R33 e focar o primeiro mapa; não repetir gates concluídos por mudanças documentais. Conservar o diagnóstico opt-in e seu spec em `atlas-profile-r33`. Atualizar somente os resultados novos, sem transferir resultados entre fontes, corpora ou populações. Preservar os recibos históricos, inclusive a imagem rejeitada e a primeira tentativa do harness de mutações que falhou ao conferir o formato abreviado de uma mensagem; a correção desse harness não alterou o hash absoluto exigido pelo teste do produto.

Repetir apenas a qualificação necessária a uma mudança concreta. Atualizações documentais não exigem outra coleta de 306 amostras. O diagnóstico de 36 cliques e três navegações não substitui essa população nem concede aceite. Os resultados R30/R31 e os estados históricos permanecem no Git e em [RESUME.md](RESUME.md); nenhum deles é apagado ou promovido por esta consolidação.
