# R34 — diagnóstico atual do primeiro mapa

**DIAGNOSTIC_ONLY_NOT_A_PERFORMANCE_VERDICT.** Esta coleta observa três primeiras navegações com profiler na composição atual. Não substitui a população de 306 observações R33, não qualifica p95 e não demonstra ganho de produto.

## Fonte e protocolo

| Referência | Identidade |
| --- | --- |
| Produto composto | `1dd9750e2698020ba2c7b4c49f14a02303f8d4a0` |
| Fonte isolada do diagnóstico | [02525d3](https://github.com/gustavomhss/hugr-orchestra/commit/02525d3cfdf4d4b6a7ebd1ab46160cf9a13f4c7d), branch `atlas-profile-r34` |
| Único acréscimo à fonte | `packages/app-shell/e2e/performance/atlas/atlas-navigation-profile.spec.ts` |
| Spec | 25.574 bytes; SHA256 `6d0a4302ed9cf208e786b685b31fbeae8eb7716b6e20ea490919f5911d5bc31d`; blob `713986c317c729c243557f7a68f38133dfc5bb16` |
| Snapshot executado | `da05126944a4f4a6cd1f19eebe0f24e20a2d37a0`; único pai `02525d3`, único acréscimo `.ci-run.json` |
| Run Linux | [47120442714](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47120442714) |

O request usa o config de performance existente, canal de produção, renderer `current`, um worker, zero retries e três repetições reais. Cada repetição inicia o backend/índice nativo e captura uma navegação com o mesmo scope e os mesmos helpers de readiness e bitmap do benchmark. Não há seleção ou warmup de seleção. O spec permanece isolado da branch de integração.

Os payloads próprios são preparados fora do checkout, com conferência de realpath, comprimidos em gzip sem perdas e exportados após a tentativa de fechamento nativo. A comparação posterior dos três corpora é necessária: a extensão gzip, por si só, não prova ausência de contaminação.

O [manifesto de preparação](source-manifest.json) e os [bindings de preparação](source-bindings.json) são registros históricos estáticos; seus campos `PREPARED_STATIC_REVIEW_ONLY_NOT_EXECUTED` não foram reescritos como se já contivessem o resultado posterior. A [revisão independente do harness](harness-review.json) examina o spec final e os contratos antes da execução. Os vínculos executados e resultados posteriores estão nos [metadados GitHub](github-evidence-metadata.json), na [auditoria original](independent-audit.json.gz) e no [suplemento de reconciliação](audit-reconciliation.json).

## Gate de tipos do novo spec

[Run 47120408410](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47120408410), snapshot `9042b1a94244e96c630c84ce1fc0dfc5dfb5b3d5`, único pai `02525d3`: **1 pass, 0 fail**, execução e cleanup aprovados no Linux. Esse gate cobre o spec acrescentado depois dos tipos da composição.

[Metadados](e2e-types-metadata.json) e [log gzip](e2e-types-workflow.log.gz) preservam request, fonte, jobs, tamanhos e hashes dos bytes UTF-8 retornados pela API de logs. Omni não se aplica ao gate de tipos.

<!-- R34-NAVIGATION-RESULT: BEGIN -->
## Captura e integridade observadas

O run `47120442714` terminou **SUCCESS**: **3 pass, zero falhas, skips, retries ou flaky**. O job de execução `144302707722` e o cleanup `144319238639` passaram. A listagem estática dos testes contém três skips de enumeração; ela não é a execução real, cujo relatório registra três aprovações. O [request](request.json), os [metadados GitHub](github-evidence-metadata.json) e o [log comprimido](workflow.log.gz) conservam esses vínculos.

O artefato `15729494693` tem **22.530.727 bytes**, SHA256 `046a28c8aba588e5f30dd03b68fae996ddc6261b607d10f08c284c6af15c3dfa`, igual ao digest publicado pelo GitHub. A preservação restaura **todos os 319 arquivos originais, 26.204.772 bytes**, mantendo nomes e bytes. As duas partes do arquivo comprimido, seus hashes e o inventário estão em [preservation.json](preservation.json).

As três repetições conservaram o manifesto `edf70312134bdb09ef12c36286562e413b836e92bdfd8e090c9150bc6c41ca28`, **21.694 objetos / 71.121 arestas / 8.872 documentos indexados**. Os corpos HTTP originais completos têm **21.676.202 bytes** e SHA256 `88b5ff4ef0ff8bd13ade47e0f2d76fe9098526239c29f7514786f75dcda3df6a`. Também são iguais os bytes integrais do manifesto, catálogo, nodes, edges e coverage; não houve normalização de arrays ou campos. Os caminhos gerados da captura não entraram no catálogo. Conhecimento ausente, zero fatos no store produzido e cobertura parcial continuam explícitos, sem inferência sobre o store histórico C05.

| Repetição | responseEnd desde navegação | Observação DOM | Recibo de bitmap | responseEnd → DOM | CPU samples / deltas negativos |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0 | 2.476,0 ms | 3.166,7 ms | 3.306,1 ms | 690,7 ms | 4.035 / 95 |
| 1 | 2.365,6 ms | 3.030,9 ms | 3.170,7 ms | 665,3 ms | 3.863 / 82 |
| 2 | 2.445,5 ms | 3.114,5 ms | 3.251,6 ms | 669,0 ms | 3.974 / 90 |

São observações individuais com instrumentação; nenhum percentil foi calculado. Os três traces têm `streamComplete:true` e `dataLossOccurred:false`. O observador de snapshot foi desconectado; staging removido; store original e fontes preservados; somente o índice gerado removido; processos nativos encerrados com código 0, sem sinal. O fechamento da sessão CDP principal e do contexto do navegador é sustentado pelo fluxo concluído sem falhas, sem um booleano independente emitido para cada fechamento.

## Revisão das imagens e da auditoria

A [revisão visual](bitmap-review.json) inspecionou diretamente o PNG da repetição 0; as repetições 1 e 2 são integralmente iguais em bytes. Os três PNGs têm 313.853 bytes e SHA256 `6c991b33f2a864533aa2fcf4680ee497c6c2b2f3a534e9df496edd102e286fcf`. [first-map.png](first-map.png) é uma cópia exata de preview. O mapa, o card `kit`, relações e o indicador de cobertura parcial estão visíveis, sem placeholder de carregamento ou erro no viewport. Decisão **PASS_FOR_DIAGNOSTIC_FIRST_USEFUL_MAP**, limitada a essa imagem; não são três inspeções independentes ou aceite de encontrabilidade.

A [auditoria independente original](independent-audit.json.gz) conserva **2.719 verificações: 2.716 PASS e 3 FAIL**, resultado original `FAIL_OR_INCOMPLETE`. As três falhas são `original_diff_empty`: cada preparação já tinha o mesmo diff de `.ci-run.json`. O [suplemento](audit-reconciliation.json) confere o SHA256 completo `107c618dd3d7d9df3dac1476d3ddcfd76657c89ff00cf8846e4f5b72d21bd9fd` e vincula o diff à compactação feita por `Read request` no workflow do snapshot. Os requests antes/depois têm a mesma estrutura e os bytes compactos foram reproduzidos sem executar o runner. O baseline não era vazio; os três FAILs não foram apagados ou promovidos.

Os [inputs e hashes da auditoria](analysis-preservation.json), seu [contrato](audit-contract.json), [código de análise](audit_navigation.py), [bindings executados](github-execution-bindings.json) e [diff original](runner-request-baseline.diff) permitem revisar essa distinção. Os bindings capturados enquanto o run ainda estava em andamento permanecem históricos; o estado final está em `github-evidence-metadata.json`. Nas repetições 1/2, dois scripts CDP de URL vazia ficaram indisponíveis para `getScriptSource`; as lacunas constam na auditoria, sem afirmação de cobertura integral de todo script.

## Atribuição de UI e próximo delta

A [análise atual de CPU, trace e source maps](ui-diagnosis.json) separa contagens de amostras de duração. No intervalo responseEnd → DOM, os eventos completos `RunMicrotasks` ocupam união por thread de **387,212 / 373,160 / 386,925 ms**; `EvaluateScript`, **93,605 / 94,169 / 92,917 ms**. As categorias são inclusivas e não devem ser somadas como parcelas independentes.

A compilação explicitamente identificada do workspace termina cerca de 44,6 ms após responseEnd na repetição 0, mas cerca de 1,58/1,60 s antes dele nas outras duas; o intervalo posterior de 665–691 ms persiste. Portanto, a leitura desses traces não justifica atribuir todo esse intervalo ao download ou à compilação do workspace. As folhas de CPU incluem montagem de ícones/chips, DOM/templates, `unwrap` do store e serialização de comparação no controller; são contagens estatísticas, não durações físicas por função.

O candidato [3cacd3d](https://github.com/gustavomhss/hugr-orchestra/commit/3cacd3d8c31f15797de957a522f9f14e84f7e30d), branch `atlas-first-map`, evita comparar por serialização o primeiro snapshot sem anterior e reutiliza templates SVG por documento com filhos independentes. A regressão de página cobre markup/namespace, classes, atributos, clones e troca de glyph. Gates iniciados: regressões `47130026918`, tipos `47130035870`, página `47130046718`. **Neste checkpoint seus resultados não são afirmados e nenhum ganho foi medido.** Preservar a comparação de atualizações posteriores, identidade, frescor e protocolo; recuperar gates e executar medição própria no candidato concreto. A leitura fria de Ownership continua um resíduo distinto.

Para restaurar os arquivos originais, concatenar as partes na ordem registrada em `preservation.json`, verificar o hash do arquivo resultante e extrair o tar xz. Os arquivos originais, inclusive `bitmap.review:PENDING`, permanecem inalterados. O [script de preservação](preserve_artifact.py) documenta o empacotamento sem perdas; a análise e revisão posteriores são documentos separados.
<!-- R34-NAVIGATION-RESULT: END -->

## Limites de interpretação

- Debugger, CPU sampling, trace e captura de bitmap alteram a carga. As três latências observadas pertencem a este diagnóstico e não devem ser comparadas como speedup com as 102 navegações R33.
- CPU fornece contagens estatísticas de stacks. `timeDeltas` negativos permanecem íntegros; não são somados, truncados ou usados para reconstruir durações físicas.
- Durações de trace pertencem somente a eventos completos. Eventos inclusivos podem se sobrepor; categorias e threads não devem ser somadas como parcelas independentes.
- O fim da transferência dos bytes não equivale ao fim de compilação, avaliação ou montagem. Uma correlação de espera de JS com snapshot não identifica, sozinha, bloqueio do event loop do servidor ou da fila de conexões.
- Readiness DOM, recibo de bitmap, apresentação física e tempo de uma pessoa são medidas distintas. Os recibos originais continuam inalterados, incluindo seus campos de revisão inicial.
- C05 permanece CLOSED. A coleta não constitui sessão de AT2-UX-FIND nem qualificação de latência fria do backend/Ownership.
