# Atlas 2.0 — estado atual R35

Contrato: **AT2-R1**. Campanha: **IN_PROGRESS / NOT_GRANTED**. Performance: **NOT_CERTIFIED**. Humanos: **0/5**. C05: **CLOSED**.

**R35 concluiu o candidato funcional, a coleta de 306 observações e a revisão das evidências. O primeiro mapa continua acima da meta e RES-05 permanece aberto.** A fonte medida é [b96c055](https://github.com/gustavomhss/hugr-orchestra/commit/b96c055f5f416b246773cc05c07f6239d888f9e0), branch `atlas-first-map`, árvore `ec8785f3547da4436ff30a27d9d33bfaffde2215`. A composição com documentação está no mesmo [PR #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836), em draft.

## O que foi recuperado e implementado

O ponto recuperado já havia avançado da R33 para a composição R34 `1dd9750`, com dev fixado em `528d34c`. O checkpoint R34 e seus 47 arquivos foram publicados em [5e7d184](https://github.com/gustavomhss/hugr-orchestra/commit/5e7d18488aa77a89840e800289779b3925cc71bb). Seus gates, três navegações diagnósticas, originais e limites estão no [índice R34](evidence/r34/README.md); o [CURRENT R34](https://github.com/gustavomhss/hugr-orchestra/blob/5e7d18488aa77a89840e800289779b3925cc71bb/docs/specs/atlas-2/execution/CURRENT.md) permanece imutável. O histórico anterior está preservado literalmente em [RESUME.md](RESUME.md).

O [candidato R35](evidence/r35/README.md) tem sete caminhos alterados: reuso de provas de folhas primitivas congeladas no cache de resposta; curto-circuito quando não existe snapshot anterior; snapshot em signal com publicações agrupadas por batch; templates SVG por documento com clones independentes; regressões de limites, concorrência, identidade, atomicidade e glyphs; include E2E explícito de icons.ts. Não há mudança de API pública, Protocol ou outputs gerados.

## Qualificação funcional concluída em Linux Actions

| Gate | Resultado e vínculo |
| --- | --- |
| [Server 47131498375](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47131498375) | **16 pass, 0 fail, 521 assertions**. Fonte ed4a63c; blobs Server idênticos em b96c055. |
| [UI/modelo 47132373967](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132373967) | **39 pass, 0 fail, 173 assertions**: 37/132 nas unidades e 2/41 no harness Solid real. Fonte b96c055. |
| [Tipos combinados 47132383743](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132383743) | **1 pass, 0 fail**, dois filtrados intencionalmente; inclui E2E pelo script real do app. |
| [Página de produção 47132394330](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132394330) | **1 pass**, nove GETs, sem erro de página, skips, retries ou flaky. HTTP/SSE sintéticos explícitos. Dois PNGs únicos revisados. |

Execuções e cleanups passaram. Requests, pais, árvores, blobs, logs e ZIP estão na [qualificação combinada](evidence/r35/qualification/combined/README.md) e no [Server](evidence/r35/qualification/server/README.md). As falhas iniciais TS6307 e request/config E2E foram corrigidas e continuam preservadas como falhas históricas, sem serem reclassificadas.

A [revisão independente](evidence/r35/reviews/signal-independent.json) não encontrou regressão no delta examinado. Registrou separadamente uma [intercalação preexistente de troca de owner](evidence/r35/reviews/preexisting-stale-owner.json), ainda não reproduzida em execução: snapshot antigo já resolvido e review pendente podem alcançar a continuação após selecionar outro owner. O signal não é apresentado como correção dessa sequência.

## Coleta representativa concluída

[Run 47133493251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47133493251), fonte b96c055, snapshot `0bcf20c15fb5211da09fd0643662943881ab6c22`: **306/306 observações, 102 por operação, três repeats**, sem falhas, skips, retries ou flaky. [Auditoria e resultado](evidence/r35/performance/README.md): **4.181 checks PASS / zero FAIL**, **204/204 vínculos Event Timing** e bitmaps úteis revisados.

| Operação | Meta | Bitmap p95 R35 | DOM p95 R35 | Event Timing p95 R35 |
| --- | ---: | ---: | ---: | ---: |
| Primeiro mapa já indexado | 2.000 ms | **3.446,4 ms** | 3.307,3 ms | Não aplicável |
| Escopo em cache | 500 ms | **402,7 ms** | 156,5 ms | 124–132 ms |
| Seleção local | 100 ms | **428,6 ms** | 194,9 ms | 92–100 ms |

O escopo tem suporte numérico no limite primário. A seleção tem suporte suplementar no Event Timing até 100 ms, sem margem; esse relógio não substitui o bitmap de 428,6 ms. Primeiro mapa e performance global permanecem **NOT_CERTIFIED**. Os limites incluem automação/captura e não certificam apresentação física; nenhum overhead foi descontado.

Corpus dos três repeats: **21.693 objetos / 71.120 arestas / 8.871 documentos**, manifesto `09100f42c6a44538f81a7a0cdfe2b155d6c26ffe47797d7bb247edaee937e479`. A consistência nativa continua declarada mixed, com as ausências e limitações originais. Os 354 membros do artefato e o ZIP original foram preservados sem perda; 13 arquivos PNG foram abertos diretamente, cobrindo todas as 11 classes de bytes/RGB, e os outros 293 estão ligados por igualdade integral.

A [comparação descritiva](evidence/r35/performance/comparison-r33-r35.json) registra mapa bitmap R33 **3.497,3 → 3.446,4 ms**. Fontes, corpus e preparação diferem; isso não demonstra ganho causal. Request, protocolos e instrumento de medição são idênticos. Dois arquivos do hospedeiro nativo retiram um perfil opcional desativado no baseline; portanto o harness integral não tem bytes idênticos. Esta formulação corrige a afirmação ampla do checkpoint intermediário d38334b.

## Próximo trabalho técnico concreto

O [diagnóstico dos 102 pares](evidence/r35/reviews/next-bottleneck.json) localiza snapshot TTFB p95 **1.500,3 ms**, responseEnd p95 **2.366,2 ms desde a navegação** e intervalo por linha responseEnd → DOM p95 **1.028,1 ms**, com 31 caudas acima de 800 ms. Não somar ou subtrair percentis. Review termina antes do snapshot em todos os 102 pares; não há cauda adicional de rede atribuível à sua conclusão nesta coleta.

O corpo de 21.675.423 bytes cabe no teto de cache; isso não comprova admissão ou hits. Próximo passo: uma coleta Linux curta com tempos de leitura/captura/hash/catálogo, decisões reais de admissão/hits, eligibility/equality/clone/serialize e trace correlacionada de recebimento → parse/modelo → DOM. Escolher a próxima correção somente após atribuir os custos. Conservar leitura fresca e fingerprint; não repetir esta campanha por mudanças documentais.

Em separado, o roteiro de regressão da troca de owner está registrado para confirmar a intercalação antes de ampliar alegações sobre cancelamento. A latência fria de Ownership permanece distinta da abertura já indexada. C05 não deve ser reaberto.

## Integração e aceite

A composição intermediária `d38334b` passou [Guards 47134278156](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47134278156): 78 regras, zero gates/erros e 151 warnings do PR inteiro; o [Atlas detector 47134278124](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47134278124) passou com execução funcional Own skipped. O [recibo](evidence/r35/qualification/guards-interim/README.md) fixa o escopo. Os guards finais exigidos são os do HEAD efetivo, identificados na descrição e checks do [PR #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836); o recibo intermediário não os substitui.

Dev foi observado em `b2437db`, cinco commits após a base medida fixada; o merge sintético GitHub foi limpo. Isso não incorpora esses commits à medição. Igualdade de produto em composições documentais não transfere corpus ou números. Não houve merge em dev ou deploy nesta rodada.

AT2-UX-FIND continua **0/5 pessoas reais**: duas tarefas por pessoa, pelo menos quatro de cinco concluindo cada tarefa em até 240 s, sem orientação, com objeto e evidência corretos. Agentes, imagens e CI não substituem as sessões. O gate externo permanece separado do trabalho técnico executável; campanha **IN_PROGRESS / NOT_GRANTED**.
