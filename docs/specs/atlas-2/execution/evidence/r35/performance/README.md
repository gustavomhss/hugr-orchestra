# Atlas R35 — medição representativa concluída e revisada

**A coleta foi completa e válida; o cumprimento global das metas não foi demonstrado.** Primeiro mapa e seleção permanecem acima das respectivas metas no limite primário de recebimento do bitmap. O escopo em cache tem suporte numérico abaixo de 500 ms. Performance **NOT_CERTIFIED**; RES-05 **OPEN**.

## Fonte, execução e população

[Run 47133493251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47133493251), tentativa 1, execução e cleanup SUCCESS. Fonte de produto `b96c055f5f416b246773cc05c07f6239d888f9e0`; snapshot executado `0bcf20c15fb5211da09fd0643662943881ab6c22`, árvore `ceeacfceee5b6e6f07c800783613d02407f4cba1`. O snapshot tem a fonte como único pai e acrescenta somente `.ci-run.json`.

Foram **306/306 observações**, 102 por operação, 34 por operação em cada um dos três repeats. Os três testes passaram, sem falhas, skips, retries ou flaky. A [auditoria inicial imutável](review.initial.json) tem **4.181/4.181 verificações PASS e zero FAIL**, incluindo os **204/204 vínculos Event Timing**. O [recibo final](review.json) agrega a revisão visual sem alterar os recibos originais.

O perfil observado é Linux x64, Chromium 147.0.7727.15, produção, um worker, 1440 × 900, escala 1, tema claro, UI pt-BR, rede loopback sem throttle, Intel Xeon 6975P-C, quatro CPUs lógicas e 16.464.269.312 bytes de memória. A preparação usa ambiente e credenciais isolados, sem mocks da API nativa. A indexação ocorre antes das aberturas medidas.

## Resultados

P95 por nearest-rank, posição 97 entre as 102 observações de cada operação. Não há média dos p95 de repeats, remoção de outliers, substituição de ausentes ou desconto de overhead.

| Operação | Meta | Bitmap p95 | DOM p95 | Event Timing p95 |
| --- | ---: | ---: | ---: | ---: |
| Primeiro mapa já indexado | 2.000 ms | **3.446,4 ms** | 3.307,3 ms | Não aplicável |
| Escopo em cache | 500 ms | **402,7 ms** | 156,5 ms | 124–132 ms |
| Seleção local | 100 ms | **428,6 ms** | 194,9 ms | 92–100 ms |

O bitmap é um limite conservador que inclui assertions, automação e captura; não é paint puro, apresentação física ou INP. Um limite superior acima do orçamento não mede, por si só, uma violação física de paint. Os três relógios continuam separados.

O escopo tem suporte numérico no limite primário. A seleção tem suporte suplementar no Event Timing, com extremo superior exatamente em 100 ms e sem margem; esse intervalo não substitui o bitmap primário de 428,6 ms. Primeiro mapa e performance global permanecem sem certificação.

## Corpus e limites preservados

Os três repeats têm o mesmo manifesto `09100f42c6a44538f81a7a0cdfe2b155d6c26ffe47797d7bb247edaee937e479`, **21.693 objetos / 71.120 arestas / 8.871 documentos indexados**, mesmo store original e mesmo artefato de índice. O corpo do snapshot tem **21.675.423 bytes**.

A consistência declarada pelo nativo permanece **mixed**, com leituras de domínios independentes, revisão de origem do índice indisponível e fontes de ownership/policy/projection ausentes. Igualdade entre repeats não transforma esse estado em prova de uma revisão única nem comprova conteúdo ausente. Os estados e limitações originais foram conservados.

## Revisão dos bitmaps

A [revisão final das imagens](images/final-review.json) vincula as **306 referências** a **11 classes de bytes e RGB**. Foram abertos diretamente **13 arquivos originais** em resolução integral, cobrindo todas as classes e as nove células operação/repeat. Um arquivo foi inspecionado por dois revisores, e dois dos arquivos planejados repetem uma classe já representada; isso não aumenta a quantidade de estados visuais distintos.

Os **293 demais arquivos** estão ligados aos representantes por igualdade integral dos bytes, sem serem contados como inspeções diretas. O [inventário](images/image-inventory.json), a [revisão independente](images/independent-visual-review.json) e a [revisão da coordenação](images/root-visual-review.json) preservam paths, hashes, conteúdo esperado e observações. Os mapas, escopos e objetos selecionados correspondem aos estados úteis esperados; não houve tela vazia ou erro que os substituísse nas capturas revisadas.

A revisão verifica somente a utilidade dos estados capturados, na viewport/tema registrados. Não concede encontrabilidade humana, completude de Ownership ou tempo físico de apresentação. Os campos PENDING dos recibos e do inventário inicial permanecem intactos; o parecer posterior é um artefato separado.

## Comparação descritiva e próximo gargalo

A [comparação R33/R35](comparison-r33-r35.json) registra primeiro mapa bitmap p95 **3.497,3 → 3.446,4 ms**, diferença observada de −50,9 ms. Escopo: **384,9 → 402,7 ms**; seleção: **406,4 → 428,6 ms**. Essas diferenças não isolam o efeito de uma correção: fonte, corpus, preparação e hospedeiro nativo diferem.

Request, protocolos, spec, configuração e instrumento de medição são idênticos aos da execução R33 `fd09a085`. Dois arquivos do hospedeiro nativo retiram o perfil opcional de snapshot e seus ramos, desativados no baseline representativo. A [proveniência exata](exact-source-provenance.json) e os patches no reproducer registram os 10 blobs idênticos e os dois diferentes. Isso corrige a descrição ampla de harness inalterado no CURRENT intermediário `d38334b`.

O [parecer do próximo gargalo](../reviews/next-bottleneck.json) registra, por observação, snapshot TTFB p95 **1.500,3 ms**, transferência p95 **110,2 ms**, responseEnd p95 **2.366,2 ms desde a navegação** e responseEnd → DOM p95 **1.028,1 ms**, com **31/102** caudas acima de 800 ms. São distribuições separadas; seus percentis não são somados ou subtraídos.

A resposta de review termina antes do snapshot em **102/102** pares. Isso afasta uma cauda adicional de rede de review nessa coleta, sem medir decode, resolução do transporte ou contribuição de CPU concorrente. O corpo cabe no teto de 64 MiB; a contagem histórica de custo lógico também fica abaixo dos budgets. Isso não prova admissão ou hits reais da memo, porque o JSON não preserva todos os atributos do input JavaScript.

O próximo diagnóstico mínimo deve instrumentar uma coleta Linux curta: leitura/captura/hash/catálogo, decisão de admissão/hits, eligibility/equality/clone/serialize e trace correlacionada de recebimento → parse/modelo → DOM. A leitura fresca e o fingerprint continuam necessários. Não repetir a campanha completa antes de escolher uma nova alteração sustentada por esse diagnóstico.

## Preservação e reprodução offline

Artefato original **15744581072**, **102.623.017 bytes**, SHA-256 `794b600c90732162380429cd613ec9a640eeeaf4f9cc2adf1ebf42b96e985d8a`. Os **354 membros** têm CRC e bytes conferidos, e o ZIP completo foi preservado sem perda em uma parte XZ de **7.496.800 bytes**. A descompressão reproduziu exatamente o digest e o tamanho originais.

[Manifesto de preservação](preservation.json), [parte XZ](r35-performance-original.zip.xz.part01) e [script](preserve_artifact.py). Para restaurar o ZIP, concatenar as partes na ordem do manifesto e descomprimir XZ; verificar o digest antes de extrair. Nenhum receipt ou PNG original foi editado.

O [reproducer da auditoria](audit-reproducer.tar.xz) preserva 49 arquivos, incluindo código, fontes fixadas, contratos, patches, histórico R33, manifesto e resultado inicial, com bytes verificados no arquivo. Extrair em diretório separado e executar `python analyze_performance.py /CAMINHO/ARTEFATO_EXTRAIDO --output /CAMINHO/NOVO_RESULTADO.json`. O auditor usa a biblioteca padrão; o inventário visual separado usa Pillow. Análise offline não executa produto, teste, build ou gerador.

[Metadados e logs GitHub](github/README.md) conservam os jobs de execução/cleanup, request, artefato e summaries originais. A campanha permanece **IN_PROGRESS / NOT_GRANTED**, humanos **0/5** e C05 **CLOSED**. Esta coleta não é medição da latência fria de Ownership.
