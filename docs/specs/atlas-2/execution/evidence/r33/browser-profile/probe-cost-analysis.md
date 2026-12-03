# R32 — custo do probe na primeira repetição

**Conclusão: esta evidência não justifica uma intervenção adicional no probe semântico.** Nos 12 cliques da primeira repetição, seus callbacks ocuparam **10,495 ms dentro de 1.140,354 ms de dispatch observado: 0,920%**. O callback `bubble`, que faz `read()` e a verificação de geometria, custou **0,702–0,858 ms por seleção**. A medição continua instrumentalizada; esses valores não são uma estimativa contrafactual do ganho de remover o instrumento.

## População e vínculo

Artefato do [run 47031238748](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47031238748), ZIP SHA-256 `38fe56213de2619da9f2c6a9e36ce609020c2ad51b4e2397c703ccd688909f11`. Somente **repeatIndex=0**, com **12 perfis de seleção e uma navegação**, analisada separadamente. Repeats 1 e 2 foram excluídos. Os 777 arquivos referenciados de perfis, traces, snapshot, scripts e source maps conferem em tamanho e SHA-256 com os receipts. Os traces declaram `dataLossOccurred=false`.

O receipt identifica `sourceRevision=4e1905d3d6ed7b7f09ed30ed596c5226ea1befa7`, `sourceBase=21d883d9e09202ae7f69154dc3a6b1cad43580b0` e `productBase=aa86de4d203472da3dfe06d972c1925a54cdd77e`. Esta é evidência histórica anterior ao head de integração 1391; não certifica o comportamento posterior ao `unwrap(snapshot)`.

## Custo medido diretamente no trace

Os 12 scripts do probe têm o mesmo SHA-256: `2aed9e3bb10b94537c7ba1930f07a90388a04c2aa18164582c69beb0eddf5855`. A atribuição usa esse conteúdo capturado, e não apenas nome de função ou URL vazia.

| Callback | Chamadas | Duração no trace completo | Parcela dentro dos 12 dispatches de clique |
|---|---:|---:|---:|
| Capture | 12 | 0,362 ms | 0,362 ms |
| Bubble, incluindo `read()` e `geometry()` | 12 | 9,613 ms | 9,613 ms |
| MutationObserver | 36 | 13,871 ms | 0,520 ms |
| PerformanceObserver | 12 | 1,696 ms | 0 ms |
| **União dos callbacks** | **72** | **25,542 ms** | **10,495 ms** |

As chamadas não se sobrepõem entre si. Os 25,542 ms correspondem a **2,129 ms por seleção**, contando também callbacks posteriores ao dispatch. Essa soma inteira **não** deve ser dividida pelos 1.140,354 ms de processamento: as janelas são diferentes. Dentro de cada dispatch, a parcela do probe varia entre **0,769 e 0,953 ms**.

O primeiro MutationObserver de cada seleção roda antes de `dispatch` ter sido preenchido; a condição `dispatch?.ready` evita a leitura nessa chamada. Os demais 24 callbacks observam a árvore depois do dispatch. O trace não dá uma duração independente de cada helper `read`/`geometry`, nem expõe como callbacks separados todas as leituras de preparação e `finish`; essas parcelas aparecem no perfil amostrado abaixo.

O denominador acima é a união dos próprios `EventDispatch(type=click)` do trace, sem conversão entre relógios. Ele confere com os **1.140,4 ms** de processamento dos 12 EventTiming. A checagem independente usando `NavigationStart` encontra diferença máxima de **134 µs** entre as extremidades, compatível com a precisão desses registros.

## Geometria e layout: atribuição ao produto

Há **zero eventos `Layout` ou `UpdateLayoutTree` aninhados nos 72 callbacks do probe**. Os getters ainda têm custo, incluído nas durações dos callbacks; a observação é que eles não dispararam um layout/reestilização adicional registrado nesses callbacks.

Dentro dos mesmos 12 dispatches, o trace registra:

- **12 `Layout`: 22,644 ms**, com stacks de produto.
- **24 `UpdateLayoutTree`: 2,490 ms**, com stacks de produto.

As pilhas apontam para os bundles capturados `atlas-QboOXUeU.js`, `workspace-B-HvaMKU.js` e o runtime do produto. O `bubble` executa depois desse trabalho. Isso não autoriza atribuir todo o restante do dispatch ao produto: o restante contém também runtime, navegador e instrumentação não decomposta por esses eventos.

## CPU amostrada: contagens, inclusões e denominadores

| Grupo por ancestral da pilha | Seleção: 12 perfis / 8.483 amostras | Navegação: 1 perfil / 4.284 amostras |
|---|---:|---:|
| Bundles do produto | 1.572 | 1.629 |
| Snapshotter do Playwright | 1.108 | 143 |
| Probe semântico | 26 | 0 |
| Leitor do recibo bitmap identificado pelo hash | 9 | 1 |

São **contagens de amostras inclusivas**, em janelas que incluem espera, automação e coleta final; não são milissegundos nem frações da latência do clique. Nas seleções existem ainda 3.146 amostras `(idle)`, 2.294 `(program)` e 22 de GC.

Dentro das **26 amostras do probe**, `read` aparece em 25 e `geometry` em 18; `bubble` aparece em 8, MutationObserver em 9, `finish` em 8 e PerformanceObserver em 1. `read` e `geometry` são subconjuntos dos callbacks: **não somar essas linhas**. Não há sobreposição de amostras entre probe e bundles de produto. O JSON preserva a matriz de sobreposição.

Entre os getters amostrados como folha nas seleções, `getBoundingClientRect` aparece 103 vezes: 100 sob produto, uma sob probe, uma sob o leitor bitmap e uma sob o helper Playwright identificado. `scrollTop` aparece 488 vezes: 473 sob o snapshotter e 15 sob produto. Esses dados separam a leitura de geometria do probe da captura do DOM pelo Playwright; não medem o número real de chamadas dos getters.

O snapshotter, fonte SHA-256 `bacf3d7525a35b2174d5a8753849c2a7ceb3683e2f0a864f025778e67289b1c2`, tem presença material nos perfis completos. Essa presença **não** equivale a custo dentro do dispatch nem permite subtrair 1.108 ms das seleções. Na navegação, o trace identifica sob esse snapshotter dois layouts (2,041 ms) e duas atualizações de estilo (1,396 ms), separados do probe semântico, que não foi instalado nessa operação.

## Limite dos pesos temporais e decisão

Os 13 CPU profiles contêm `timeDeltas` negativos: **218 ocorrências nas seleções** e **95 na navegação**. A análise conserva os valores originais e os índices, sem truncar, normalizar ou tratar a soma assinada como duração física. O primeiro delta também inclui períodos grandes de inicialização do profiler. Por isso, a comparação temporal principal usa eventos completos do trace; o perfil fornece pilhas e contagens.

Os valores históricos de **467,313 ms inclusivos no filtro em 12 seleções** e **403,251 ms no grupo modelo/projeção inicial, com 244,295 ms abaixo de helpers de proxy**, permanecem no histórico. Eles pertencem a populações e grupos inclusivos distintos; não são aditivos e não foram promovidos aqui a um novo timing físico ou a uma medição do head 1391.

**Próxima ação recomendada:** manter o probe e suas verificações de visibilidade/semântica, concluir o diagnóstico de latência do snapshot em andamento e obter a comparação de produto na fonte qualificada. Alterar agora o probe não tem apoio como correção do gargalo de seleção ou mapa neste artefato. Preservar protocolo, metas e a população contratada; nenhum p95 foi recalculado, nenhuma latência teve overhead subtraído e nenhum aceite foi concedido.

Dados completos: `probe-cost-analysis.json`. Método reproduzível: `analyze_probe.py`. Entrada e arquivos extraídos: `input-manifest.json` e `repeat0/`.
