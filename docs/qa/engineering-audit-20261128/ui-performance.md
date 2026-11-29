# Interface — comparação de desempenho da campanha

**A candidata final R28 concluiu 6/6 casos e 90/90 trials, com zero retries e veredito `clean`/`admitted`.** O focal de produção também passou em seus seis casos; a prova determinística do resize, os testes adjacentes e o typecheck App/E2E passaram em Linux e Windows. A baseline pareada R22 permanece com **5/6 casos e 70/90 trials**; os 20 trials ausentes e seu timeout não são convertidos em aprovação. O candidato anterior R22, com três falhas, continua registrado abaixo. A qualificação se aplica às fontes e aos cenários identificados, sem alegação de melhoria global de latência.

O candidato R6 concluiu **6/6 casos, com 90 medições e zero retries**, no build web de produção. A linha de base R6, com o mesmo harness de medição, concluiu **2/6 casos e reportou 20 medições**; os outros quatro casos excederam seus limites de tempo. O reporter de estabilidade classificou o candidato como `clean` e `admitted`. O transporte corrigido passou no typecheck e em seus dois testes na rodada R9. Os dados sustentam esses resultados por cenário; a linha de base incompleta não sustenta um percentual global de melhoria de latência.

Os registros `BENCHMARK` e `BENCHMARK_PAGE`, resultados individuais, SHA/árvore das fontes e snapshots, hashes do harness e metadados dos artefatos estão indexados em [ui-performance.json](evidence/ui-performance.json), com os dados históricos e links para os recibos completos das rodadas posteriores. Falhas e medições ausentes permanecem nesses registros. As medições de histórico Core/Claude têm escopo próprio em [performance.md](performance.md).

## Candidata final R28

A fonte local `3828f8dfe81aa1be5d3436541e7eb84d9a5c383f`, publicada como [`7e4abbbf262d03e1e52433a087ca274a23a890b8`](https://github.com/gustavomhss/hugr-orchestra/commit/7e4abbbf262d03e1e52433a087ca274a23a890b8), tem árvore `dbaec606b39e2a5b281520fde26757d53e3d38b9`. Ela inclui a integração posterior de `dev`, as extrações de módulos e a correção da aplicação duplicada da variação de altura da última linha, descrita no diagnóstico abaixo. A rodada final não reaproveita a aprovação R6 ou os resultados de uma execução diagnóstica.

| Execução | Run / job | Resultado observado | Repetições / retries |
| --- | --- | --- | --- |
| Benchmark pareado final | [46235715623](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46235715623) / `141261170070` | **6 passaram, 90 trials reportados, 0 ausentes, 0 skipped/fail/flaky**, `clean`, `admitted: true`, `unapproved: []` | Três repetições, cinco trials por modo, zero retries |
| Follow e smoke de produção | [46235730251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46235730251) / `141261216054` | **6 passaram, 0 skipped/fail/flaky**, `clean`, `admitted: true`, `unapproved: []` | Uma repetição, zero retries |
| Virtualizador e testes adjacentes, Linux | [46235591234](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46235591234) / `141260782284` | **11 unidades + 9 testes browser, 0 skipped/fail; typecheck App/E2E passou** | Limite original de 30 s, sem novo retry |
| Virtualizador e testes adjacentes, Windows | Mesmo run / `141260782038` | **11 unidades + 9 testes browser, 0 skipped/fail; typecheck App/E2E passou** | Mesmo request e asserções |

As três execuções têm attempt 1. Os cleanups `141262444061`, `141262249831` e `141261754401` passaram. O benchmark registrou 231.985 s e o focal de produção 182.645 s no relatório Playwright. São durações do conjunto executado, não latências de troca de sessão.

O focal de produção preserva `session-timeline-follow.spec.ts` e `session-timeline.spec.ts`, na configuração de produção R28 original, sem overlays de código. Ele verifica seguir uma resposta em crescimento, parar após a rolagem manual e retomar no fundo; preservar a mensagem visível ao carregar histórico anterior; conservar o espaço acima do compositor; abrir tabs cold e cached no último item; e manter a ordem ao paginar histórico. Seus prazos e asserções não foram alterados.

Na seleção Bun, os onze testes de offset/reconexão e overscan geram 18 asserções por host. `solid-virtual.test.ts` mantém os cinco testes anteriores e adiciona quatro casos, totalizando nove testes e 25 asserções por host: shrink de 45 pixels seguido de grow antes do evento de scroll, e recusa da microtask após gesto, troca de owner ou cleanup. O controle Omni registra `not applicable`, com zero spawn/delegação; não é apresentada uma prova de spawn inexistente.

### Comparabilidade com a baseline R22

Os **61 blobs efetivos do harness final são idênticos aos da baseline R22**. Houve um único overlay no snapshot do benchmark: `packages/app-shell/playwright.config.ts` volta do blob R28 `588ed489cca8ec4d55f97d27c8b24dd5bb0b56bd` para o blob R22 `d935c68f5b996c0e53195ec832b969c217fcf858`. A diferença acrescentava `compliance/**` ao `testIgnore` do config pai; o config de performance já define seu próprio `testIgnore: "unit/**"`. A restauração garante identidade de bytes e não altera o produto R28, probes, dados ou critérios. A captura diagnóstica de dois segundos está ausente.

O workflow canônico R28 foi mantido. Ele difere do R22 somente pelos outputs de fixtures C03, setup Java condicional e três variáveis `ORCHESTRA_TEST_C03_*`: os predicados são falsos para o request App/Playwright, e o setup Java não é selecionado. Essa diferença fica registrada, sem declarar workflows inteiramente idênticos. O setup Bun, `package.json` da raiz, manifest web e `bun.lock` têm os mesmos bytes. Os valores observados nos jobs também coincidem: runner `2.338.2`, Ubuntu `24.04`/imagem `20261122.23.1`, Bun `1.3.14`, Node `v24.15.0`, Playwright `1.59.1` e Chromium `147.0.7727.15`.

A baseline R22 foi reutilizada com esse escopo explícito: **cinco casos concluídos, um timeout e 70/90 trials reportados**. Não houve nova execução da baseline, preenchimento dos trials ausentes ou conversão dos timeouts em métricas. A diferença de reporter histórico da baseline, já descrita na rodada R6, permanece declarada.

### Medições concluídas, baseline R22 → candidata final R28

Valores em milissegundos; `n` conta trials completos. As medianas são calculadas sobre os valores reportados de cada cenário/modo. As linhas de review comparam dez observações da baseline com quinze da candidata; por isso, a tabela descreve os subconjuntos e não prova uma taxa global de melhoria.

| Cenário / modo | Baseline n | Baseline correto, mediana | Baseline estável, mediana | R28 n | R28 correto, mediana | R28 estável, mediana |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Troca básica / cold | 15 | 108.4 | 156.4 | 15 | 116.3 | 162.3 |
| Troca básica / hot | 15 | 61.7 | 118.3 | 15 | 63.8 | 114.1 |
| Review fechado / cold | 10 | 110.95 | 152.75 | 15 | 115.3 | 159.3 |
| Review fechado / hot | 10 | 60.75 | 112.75 | 15 | 62.5 | 117.5 |
| Review aberto / cold | 10 | 108.0 | 206.75 | 15 | 110.2 | 206.0 |
| Review aberto / hot | 10 | 91.95 | 146.45 | 15 | 87.5 | 135.1 |

Nos 90 trials R28, os contadores de destino incorreto, origem, estado desconhecido e host de review ausente/substituído são zero. Há amostras intermediárias vazias: 27/25/24/26/29/23, na ordem das seis linhas. Isso não significa zero frames vazios: o probe observa DOM em rAF, não os frames apresentados pelo compositor. Os máximos de conclusão estável por linha foram 174.6/131.5/173.2/152.4/235.8/153.7 ms; são medidas desta execução, sem orçamento de latência criado para aprová-las.

### Recibos finais

| Evidência | SHA-256 do recibo | Artefato / digest do ZIP verificado |
| --- | --- | --- |
| [ui-performance-r28.json](evidence/ui-performance-r28.json) | `c49af91d65fb506f99b3040d6ca75341def6332b53f6608338aed894d6f684bb` | `15300266463`, 257,724 bytes; `c30f138e88c060a1c094da98c1a88b216ac77755d798fc15fea986a12506cafb` |
| [ui-follow-r28.json](evidence/ui-follow-r28.json) | `de573f1bfc437828b9a8103fe908735c09156c114bc40f2cd91e7402c7fdeaf4` | `15299946495`, 263,218 bytes; `fde2ea79a5c8187ef884d6b989fcc05f47ed65d29d8392f72753e845bc098de3` |
| [ui-anchor-r28.json](evidence/ui-anchor-r28.json) | `4e507cdfee79fe75ec511cc300818a20934c5544d811be0455c333e66a983f16` | Logs, requests e metadados dos dois hosts; inclui typecheck e cleanup |

Os recibos verificam commit, árvore do snapshot, request, attempt, runtime e digests dos artefatos. Os JSONs completos preservam os seis registros `BENCHMARK`, todos os `BENCHMARK_PAGE`, resultados individuais e samples dos 90 trials. Nenhuma execução local foi usada como qualificação.

## Rodada R22 após a integração de `dev`

As mudanças posteriores de interface incluem o tratamento de âncoras fora do DOM no timeline, a identidade dos memos de partes da projeção e a redução de eventos de sessão no cliente. Por isso, a campanha executou novamente baseline e candidato em vez de estender a aprovação R6. A fonte candidata é `c18967f811035f6a70038aa4f654f52020701449`, publicada como [`b66159465105580613fb8384eb786e26d2a0aa24`](https://github.com/gustavomhss/hugr-orchestra/commit/b66159465105580613fb8384eb786e26d2a0aa24), árvore `1cbc104cd2f15f22517b700878b70c518779bd57`, após a integração de `dev` até `c314d610a56dd01c547c8688e7a4ed3e79227d35`.

O recibo completo está em [ui-performance-r22.json](evidence/ui-performance-r22.json), com SHA-256 `654276229155d9349f86fef9eab59674744b730b882b4c16d72f3041396f9d74`. Ele preserva os doze registros `BENCHMARK`, os registros de página, todos os resultados de caso, as fontes, os snapshots, os requests, os hashes do harness, os metadados das execuções e os digests dos ZIPs. Há seis registros por variante, inclusive os registros de falha com `metrics: null`.

### Identidade do harness e do runtime

Os **61 arquivos de medição são idênticos entre as duas variantes R22**. A baseline usa novamente o código real de `ad1190f33675b7dab05b526c2135263869336ad5`, agora com sete overlays de harness: os seis da comparação R6 e `timeline/session-timeline-stress.fixture.ts`, sob `packages/app-shell/e2e/performance/`. O sétimo arquivo incorpora somente os IDs literais e a união discriminada de tipos já qualificados; sua presença garante identidade de bytes, sem alterar os dados.

Em relação ao harness R6, a rodada inclui também o fechamento de respostas SSE corrigido e qualificado em R9 e o teste correspondente. Essa diferença ficou explícita antes de executar a nova baseline; os dados R6 não foram reaproveitados como se viessem desse harness. O reporter histórico da baseline e o reporter que rejeita instabilidade do candidato continuam diferentes, como documentado em R6. Ambos executam com retries zero.

| Campo observado nos novos jobs | Baseline R22 e candidato R22 |
| --- | --- |
| Runner | `2.338.2`, Linux x64, `ubuntu-24.04` |
| Imagem do runner | `20261122.23.1` |
| Bun | `1.3.14` |
| Node selecionado pelo setup | `v24.15.0` |
| Playwright | `1.59.1` |
| Chromium instalado | `147.0.7727.15` |
| Política de medição | Um worker, três repetições, cinco trials por modo, zero retries |
| Limites de caso | 180 s para troca básica; 360 s para review fechado/aberto |

Não houve mudança de resolução de pacotes no lockfile entre o candidato R6 e o R22; a alteração de workspace nesse intervalo adiciona `@orchestra/schema` ao CLI. Entre a baseline real e o candidato R22 há uma resolução adicional, `undici-runtime` em `8.3.0`, pertencente à fronteira HTTP de Core. Os manifests e as diferenças de resolução estão no recibo. A identidade observada das ferramentas de medição não afirma identidade da máquina física ou de todo o produto.

### Resultado e cobertura real

| Variante | Run / job | Resultado | Trials reportados / previstos | Trials ausentes nos registros completos | Retries |
| --- | --- | --- | ---: | ---: | ---: |
| Baseline R22 | [46231361112](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46231361112) / `141247673596` | **5 passaram, 1 falhou, 0 skipped** | **70 / 90** | **20** | **0** |
| Candidato R22 | [46231373014](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46231373014) / `141247711774` | **3 passaram, 3 falharam, 0 skipped** | **40 / 90** | **50** | **0** |

| Caso | Repetição 0, baseline → candidato | Repetição 1, baseline → candidato | Repetição 2, baseline → candidato |
| --- | --- | --- | --- |
| Troca básica cold/hot | Passou → passou | Passou → timeout 180 s | Passou → passou |
| Review fechado/aberto × cold/hot | Timeout 360 s → passou | Passou → timeout 360 s | Passou → timeout 360 s |

O Playwright registrou 545.048 segundos na baseline e 1,066.300 segundos no candidato. O reporter do candidato informa `result: failed`, `admitted: false`, seis tentativas, zero retries e zero casos classificados como flaky. `flaky: 0` não converte os três timeouts em aprovação. Ambos os runs têm attempt 1; os jobs de cleanup `141250353442` e `141252885865` terminaram com sucesso.

Um caso só emite métricas completas depois de concluir todos os seus modos e trials. Assim, os 20/50 trials ausentes podem incluir trabalho parcial anterior ao timeout, mas não são reconstruídos nem contados como medições completas. Os tempos-limite não viram latências imputadas.

### Valores dos subconjuntos concluídos

Valores em milissegundos. `n` conta apenas trials reportados; são previstos quinze por linha. As medianas abaixo descrevem subconjuntos diferentes e sujeitos a seleção por conclusão. Não sustentam uma taxa global de melhoria nem isolam a causa de uma diferença de latência.

| Cenário / modo | Baseline n | Baseline correto, mediana | Baseline estável, mediana | Candidato n | Candidato correto, mediana | Candidato estável, mediana |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Troca básica / cold | 15 | 108.4 | 156.4 | 10 | 180.65 | 229.5 |
| Troca básica / hot | 15 | 61.7 | 118.3 | 10 | 97.2 | 169.3 |
| Review fechado / cold | 10 | 110.95 | 152.75 | 5 | 201.1 | 265.6 |
| Review fechado / hot | 10 | 60.75 | 112.75 | 5 | 96.3 | 156.3 |
| Review aberto / cold | 10 | 108.0 | 206.75 | 5 | 166.3 | 287.8 |
| Review aberto / hot | 10 | 91.95 | 146.45 | 5 | 117.9 | 160.2 |

Nos registros completos, os contadores de destino incorreto, conteúdo da origem, estado desconhecido e host de review ausente/substituído são zero nas duas variantes. Há amostras intermediárias vazias: 23/26/13/14/16/17 nas seis linhas da baseline e 17/20/9/9/9/9 no candidato. Os números são contagens de amostras, não de falhas nem de frames apresentados pelo compositor.

### Artefatos e diagnóstico das falhas

| Variante | Artifact | Bytes do ZIP | SHA-256 conferido contra a API |
| --- | ---: | ---: | --- |
| Baseline R22 | `15298143442` | 7,170,787 | `d61ac9e92175bb520de3c5130ab6b8b3e20d37e81c958e876ccb1aa8460f3718` |
| Candidato R22 | `15298876536` | 28,350,893 | `eeb9960dc29b7adb42ff9447ad550c506467656db8dbd26667c230eab12369ce` |

Os quatro traces de falha param no `waitForFunction` do probe, que exige três amostras consecutivas com destino presente, origem ausente, último item visível e erro de âncora inferior de no máximo um pixel. O erro posterior em `page.evaluate` vem do `finally` que tenta parar o probe após o timeout fechar a página; ele não identifica a causa inicial.

Os três hangs do candidato ocorreram ainda nos trials cold, antes de abrir o painel de review. Seus traces contêm respectivamente duas, quatro e uma páginas, com dois, quatro e um `GET /api/event`. O trace da baseline tem uma página e um `GET /api/event`. A tempestade de reconexão SSE antiga não reaparece. Os snapshots de DOM já apontam para `ses_smoke_target` e contêm o último usuário esperado, `msg_user_smoke_0071`; os três screenshots finais do candidato são idênticos. Essas observações não provam, sozinhas, qual cláusula do probe permaneceu falsa: os samples não eram anexados quando um caso expirava.

A rodada [46233968927](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46233968927), snapshot `e38e4b8c8e7c2745d4f6b2a8ea88af64c2794270`, executou **somente para diagnóstico** sobre o produto R22. Seu único overlay de código adiciona uma captura dos samples e da geometria por um timer de dois segundos, apenas se o mesmo predicado continuar falso. Polling, asserções, limites, repetições e retry zero permanecem intactos. O job `141255746726` concluiu **5 casos com sucesso e 1 com timeout de 180 s**, na repetição 1 da troca básica; reportou 80/90 trials e nenhuma nova tentativa. O cleanup `141257746453` passou. Nenhum desses resultados é usado como qualificação pareada.

O recibo [ui-performance-diagnostic-r22.json](evidence/ui-performance-diagnostic-r22.json), SHA-256 `1389802ca1b4668712dbe263d44883d32f8cde3b6fb03a2f4871a7b8d852e1a0`, conserva os resultados completos e a captura original extraída do trace. O ZIP `15299366672`, com 12,793,677 bytes, tem digest verificado `fb7de437ddd908c7eb6e1b56453280bdc36ff8a7c6ecad76cf98bf3a3467ff76`.

A captura encontrou o probe iniciado, 87 samples e a sessão correta. O último item estava visível, sem conteúdo da origem. A cláusula que impedia a conclusão era a âncora inferior:

| Amostra após o clique | Destino / último item | Conteúdo da origem | Erro da âncora inferior |
| --- | --- | --- | ---: |
| 154.8 ms | Presente / visível | Ausente | 0 px |
| 177.1 ms | Presente / visível | Ausente | 45 px |
| Seis últimas amostras, de 1,718.3 a 1,801.6 ms | Presente / visível em todas | Ausente em todas | 45 px em todas |

Na captura, `scrollHeight=4096`, `clientHeight=471` e `scrollTop=3580`: faltavam exatamente 45 pixels para o fundo. A análise do código pinado encontrou uma aplicação duplicada da variação de altura: `Virtualizer.resizeItem` já corrige a rolagem quando a lista está ancorada e atualiza `scrollOffset`; o branch do último item em `MessageTimeline` somava a mesma variação novamente. Um encolhimento de 45 pixels corrige primeiro a posição de 3670 para 3625, depois a segunda aplicação a leva para 3580. Essa sequência é uma reprodução determinada pelo código; o trace captura seu efeito geométrico, não os callbacks internos de resize.

O reparo publicado na fonte R28 [`7e4abbbf262d03e1e52433a087ca274a23a890b8`](https://github.com/gustavomhss/hugr-orchestra/commit/7e4abbbf262d03e1e52433a087ca274a23a890b8) remove a segunda aplicação. Depois do lote de resize, uma única microtask resolve o fundo pela geometria atual através do virtualizador. Antes de escrever, ela verifica novamente o DOM conectado, a sessão proprietária, a política de seguir o fundo, a ausência de gesto e o ciclo de vida Solid. O teste determinístico usa o `Virtualizer` real para shrink/grow e para gesto, troca de owner e cleanup antes da microtask. Os casos anteriores permanecem intactos; a qualificação no Actions e a execução final no navegador são registradas separadamente.

## Desenho da comparação R6

A linha de base usa o código real de [`ad1190f33675b7dab05b526c2135263869336ad5`](https://github.com/gustavomhss/hugr-orchestra/commit/ad1190f33675b7dab05b526c2135263869336ad5), com seis arquivos de infraestrutura de benchmark sobrepostos. O candidato usa a fonte local `f48fd76170faf527a630af2bd7c4a3fbf256d6eb`, publicada como [`4efe874edf4d99b3c6ffc703c1078aa92f02f4c5`](https://github.com/gustavomhss/hugr-orchestra/commit/4efe874edf4d99b3c6ffc703c1078aa92f02f4c5), árvore `00d96be5263605d343fd15317ecb315396b393c6`.

Foram verificados 61 arquivos idênticos entre o harness da linha de base sobreposta e a fonte fixada do candidato. A verificação inclui os probes, dados, cenários, configurações Playwright e auxiliares usados na medição. Os seis arquivos sobrepostos são `benchmark.ts`, `page-resources.ts`, `timeline/persistent-event-stream.ts`, `timeline/timeline-test-helpers.ts`, `unit/persistent-event-stream.test.ts` sob `e2e/performance/`, e `e2e/utils/mock-server.ts`. O JSON preserva os caminhos completos, hashes SHA-256 e blobs Git.

O workflow também injeta `e2e/utils/flaky-reporter.ts`. Esse reporter **difere**: a linha de base mantém a implementação histórica; o candidato usa o guard de estabilidade com baseline vazia. Portanto, a identidade declarada cobre o caminho de medição, e não todo o caminho de veredito. Ambas as execuções têm retries configurados em zero; o candidato mantém seu guard atual.

| Propriedade | Configuração preservada |
| --- | --- |
| Cenário | `e2e/performance/timeline/session-tab-switch-benchmark.spec.ts` |
| Build | Produção, `ORCHESTRA_CHANNEL=prod`, renderer `current` |
| Runner | GitHub Actions Linux x64, `ubuntu-24.04` |
| Versões observadas em ambas as variantes | Bun 1.3.14; Playwright 1.59.1; Chromium 147.0.7727.15; imagem 20261122.23.1 |
| Execução | Um worker, três repetições, zero retries |
| Medições | Cinco trials por modo em cada repetição |
| Primeiro caso | Troca de aba cold/hot; limite de 180 segundos |
| Segundo caso | Review fechado/aberto × cold/hot; limite de 360 segundos |
| Review | 72 diffs gerados |
| Dados completos esperados | Seis casos e 90 trials por execução |

Cold começa na sessão de origem. Hot visita primeiro o destino, volta à origem e só então mede a troca. Os tempos são observações do DOM amostrado pelo probe: primeiro destino observado, primeiro destino correto e destino estável. Os valores não medem apresentação do compositor, latência de provedor ou duração de um turno.

## Resultado R6

| Variante | Run / job | Resultado | Trials reportados | Retry |
| --- | --- | --- | ---: | ---: |
| Linha de base com harness igual | [46220496308](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220496308) / `141213839317` | **2 passaram, 4 falharam, 0 skipped** | **20** | **0** |
| Candidato | [46220500300](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220500300) / `141213851139` | **6 passaram, 0 falharam, 0 skipped** | **90** | **0** |

O candidato registrou seis tentativas, uma por caso, e concluiu a execução Playwright em 244.271 segundos. Cada um dos 90 scopes de página passou pelo fechamento de recursos e pela verificação de uma única conexão SSE. A linha de base registrou seis tentativas e duração Playwright de 1,363.073 segundos. Essas durações de execução são distintas das latências por trial.

| Caso | Repetição 0, baseline → candidato | Repetição 1, baseline → candidato | Repetição 2, baseline → candidato |
| --- | --- | --- | --- |
| Troca básica cold/hot | Passou → passou | Timeout 180 s → passou | Passou → passou |
| Review fechado/aberto × cold/hot | Timeout 360 s → passou | Timeout 360 s → passou | Timeout 360 s → passou |

As quatro falhas da linha de base não produzem registros completos de métricas. Seus limites de 180/360 segundos não são convertidos em latências de troca de aba. As repetições 0 e 2 do caso básico produzem dez medições por modo; o candidato produz quinze por modo. A comparação dos subconjuntos concluídos é descritiva e sofre seleção por conclusão.

### Valores reportados por variante

Valores em milissegundos. `n` conta trials presentes nos registros completos, de quinze previstos por linha. O intervalo é mínimo–máximo observado. A mediana usa todos os valores reportados no respectivo subconjunto; o JSON mantém cada repetição e cada amostra sem arredondamento. `—` indica ausência de dados, não zero.

| Cenário / modo | Baseline n | Baseline correto, mediana | Baseline estável, mediana [mín–máx] | Candidato n | Candidato correto, mediana | Candidato estável, mediana [mín–máx] |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Troca básica / cold | 10 | 176.6 | 232.9 [208.7–302.9] | 15 | 119.7 | 171.9 [145.0–253.8] |
| Troca básica / hot | 10 | 89.05 | 156.0 [123.3–171.3] | 15 | 70.9 | 124.1 [73.3–154.3] |
| Review fechado / cold | 0 | — | — | 15 | 119.6 | 161.3 [137.9–182.1] |
| Review fechado / hot | 0 | — | — | 15 | 68.6 | 124.0 [96.2–152.3] |
| Review aberto / cold | 0 | — | — | 15 | 120.9 | 220.3 [204.1–264.9] |
| Review aberto / hot | 0 | — | — | 15 | 96.5 | 156.3 [123.2–177.5] |

Nos trials reportados de ambas as variantes, os contadores de destino incorreto, estado desconhecido, conteúdo da origem e host de review ausente/substituído foram zero. Houve amostras iniciais sem linhas visíveis: 20 cold/18 hot no subconjunto da baseline; 28, 21, 26, 25, 30 e 22 nas seis linhas do candidato. Esses contadores permanecem no JSON; um resultado `passed` não implica ausência de qualquer quadro intermediário vazio.

Os quatro traces de falha R6 contêm doze contextos de página. Cada contexto mostra exatamente um `GET /api/event` e dois `GET /message`: a tempestade de reconexão não se repetiu nesses traces. A chamada pendente é o `waitForFunction` que exige destino estável no probe. Os erros de página/contexto já fechado aparecem no encerramento após o timeout. Esta evidência localiza a falha na conclusão do cenário; não atribui uma causa única de produto nem converte a baseline em aprovação.

## Rodadas anteriores preservadas

| Rodada | Run / job | Resultado observado | Trials em registros completos | Restrição de interpretação |
| --- | --- | --- | ---: | --- |
| R1, linha de base original | [46216440993](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216440993) / `141201529086` | **4 passaram; 2 excederam 180 s** | 70 | Mock SSE finito; não é 6/6. |
| R2, candidato com mock ausente | [46217371855](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217371855) / `141204414535` | **6 passaram** | 90 | Sem resposta válida para `GET /api/session/:id/recovery`; SSE finito. Não qualifica a comparação final. |
| R3, candidato com recovery idle válido | [46218656213](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218656213) / `141208318040` | **0 passaram; 6 falharam** | 0 | Três timeouts de 180 s e três de 360 s; SSE finito. |

Em R1, as repetições 1 e 2 do primeiro caso excederam 180 segundos. O primeiro caso da repetição 0 e as três repetições com review concluíram. Os dois registros incompletos têm `metrics: null`, não zeros nem latências imputadas. A duração Playwright foi 567.964 segundos. R2 concluiu em 232.717 segundos, mas a falta do mock de recovery altera o caminho exercitado; seu resultado verde é mantido apenas como resultado histórico.

R3 emitiu os seis registros `BENCHMARK` com `metrics: null` e `Benchmark did not report metrics`, e o log final informa seis falhas. O artefato de R3 tem 1,035,254,574 bytes; foram preservados seus metadados e digest publicados pela API, além dos registros do log. Esse ZIP não foi baixado integralmente nem é marcado como verificado por hash local.

### Evidência da simulação SSE finita

O mock geral responde ao stream com `route.fulfill`, encerrando a resposta após o evento `server.connected`. O SDK recebe esse evento, zera o contador de falhas e reconecta depois de 250 ms quando encontra EOF. Cada conexão renovada pode provocar a atualização do histórico. A diretiva SSE `retry` não controla esse laço manual do SDK.

Os traces de R1 confirmam a repetição de chamadas:

| Trace R1 | `GET /api/event` | `GET /api/session/ses_smoke_target` | `GET /api/session/ses_smoke_target/message` |
| --- | ---: | ---: | ---: |
| Primeiro caso, repetição 1 | 703 | 703 | 700 |
| Primeiro caso, repetição 2 | 693 | 697 | 685 |

Os hashes dos traces e a contagem de todos os paths estão no JSON. `/message` é o endpoint contado; a tabela não o renomeia como um path `/history`.

## Correção do transporte de benchmark

O helper de timeline agora encaminha somente os endpoints de eventos para um listener HTTP real, local e exclusivo da página. A resposta envia `server.connected`, permanece aberta e recebe comentários de heartbeat a cada 15 segundos, como o transporte do servidor. O fechamento do scope cancela os timers, encerra conexões e sockets e espera o fechamento do listener. O helper falha se a página tiver usado zero ou mais de uma conexão SSE.

A alteração não modifica reconexão do produto, probes, dados, prazos, número de repetições ou retries. O mock geral e os cenários adversos de transporte continuam separados. Entre a fonte de R3 (`aeadb608a2a4f01adb6f85f11de871a03ae80373`) e a fonte R6 (`f48fd76170faf527a630af2bd7c4a3fbf256d6eb`), o diff de `packages/app-shell/src`, `packages/client`, `packages/ui` e `apps/web` é vazio. R6 mede o mesmo código da interface com o transporte de benchmark corrigido.

### Qualificação do helper e do typecheck

| Rodada | Run / job | Resultado |
| --- | --- | --- |
| SSE R6 | [46220504286](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220504286) / `141213862113` | Falhou antes dos testes: TS6307, novo `page-resources.ts` ausente da lista explícita do projeto E2E. |
| SSE R7 | [46221004437](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221004437) / `141215459302` | Falhou antes dos testes: seis erros de tipagem antigos do fixture, agora incluído no typecheck. |
| SSE R8 | [46221548168](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221548168) / `141217145616` | Typecheck passou; **0/2 testes passaram**. `close()` retornava antes de observar o fechamento das respostas (`active=1/2`), embora sockets, timers e listener estivessem fechados. |
| SSE R9 | [46222049097](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222049097) / `141218721635` | **Typecheck passou; 2 testes passaram, 0 falharam**, após correção do fechamento das respostas. |

O primeiro ajuste inclui o grafo exato do benchmark no projeto E2E. O segundo preserva os IDs literais e expressa as partes do fixture como união discriminada, mantendo texto obrigatório em partes text/reasoning. São mudanças de tipos; os valores gerados, os critérios de renderabilidade e os probes permanecem iguais aos usados em R6. Não foram removidos arquivos do typecheck para obter um resultado verde.

Os testes de transporte exercitam um corpo HTTP real, leitura de múltiplos heartbeats sem EOF, CORS/preflight, fechamento idempotente de todos os handles e rejeição de conexões duplicadas. A emissão manual de heartbeat sincroniza esses testes; eles não aguardam o relógio de 15 segundos.

R8 expôs uma fronteira adicional de lifecycle: aguardar o fechamento de socket/server não equivale a aguardar `ServerResponse.close`. A correção seguinte registra o fechamento de cada resposta, solicita sua destruição e aguarda respostas, sockets e servidor. O teste de cancelamento mantém abort seguido de close; o teste de conexões duplicadas passa a fechar os clientes vivos pelo próprio scope. Os asserts de zero recursos continuam presentes. Essa correção de cleanup ocorre depois da janela de medição e é qualificada separadamente; os registros R6 continuam atribuídos à fonte e ao harness que os produziram.

R9 usa Bun 1.3.14 e o mesmo request unitário das rodadas anteriores, incluindo `--timeout 120000`, precedido por `bun run typecheck:e2e`. Sua fonte publicada é `cacefeb65106d99a257c2d72eefde9a05bccbd19`, árvore `3009198c79c206c6767099256b710a00c1099c2d`; snapshot `bf608882e65e7429fdcab370365abd85b697e33a`, árvore `0cb861b7bb6dd64951f15aa19458716ffceb7eeb`. O source ID R9 não substitui os source IDs R6 das medições do navegador.

### Cobertura no gate regular

O script normal `test` do AppShell inclui `test:benchmark-transport`, que executa os dois testes do listener SSE real com os preloads existentes do pacote e sem adicionar timeout. Ele roda entre `test:unit` e `test:browser`; os comandos desses dois scripts permanecem iguais, incluindo o encaminhamento de argumentos ao comando final. O gate regular Linux chama esse `test`. A lane específica de unidades no Windows continua chamando `test:unit`, cujo escopo é `src`.

O script normal `typecheck` executa também `typecheck:e2e`. O comando original `tsgo -b` permanece por último para conservar o destino de argumentos adicionais de typecheck. Esses vínculos tornam as provas parte dos comandos regulares; a qualificação R9 acima continua atribuída ao request explícito que a produziu. A execução integral desses comandos após a integração é registrada separadamente pela campanha.

## Proveniência das fontes

| Medição | Fonte publicada | Snapshot executado | Árvore do snapshot |
| --- | --- | --- | --- |
| R1 baseline | `ad1190f33675b7dab05b526c2135263869336ad5` | `fcf4f18e531cd17052ecf2ac3d06de405742d352` | `1ea5653fd83956d2d5bb34c8ef57bd87c69d407d` |
| R2 candidato | `de1cd6fd3e8aca724b988aa3ee0cc557f555c351` | `1ea6bd4c39400320b9409cb5119bbd8080580ae8` | `83d03a19d6d4139dee6953371fc6ec868de4af9e` |
| R3 candidato | `fe9367880034fa56a252e7f8640a7b31f8282b92` | `cc348e73e8388ef22a66d57595e5ecdc8b1831ce` | `8ae922beee2f7b46dab0ecf9a6e1b0eba71c456f` |
| R6 baseline sobreposto | `ad1190f33675b7dab05b526c2135263869336ad5` | `569ec3cbc96ce025d8c923ec0f745008d326c4ac` | `9616accc20b9d0d4936fb04e81b7b23d8d5c2efa` |
| R6 candidato | `4efe874edf4d99b3c6ffc703c1078aa92f02f4c5` | `d7c65c782fbdb2fc32828a4280d9bf3cabb550b1` | `35b9037731dd389da1c2fd42909fd05957a06ca4` |
| R22 baseline sobreposto | `ad1190f33675b7dab05b526c2135263869336ad5` | `23fb60ee1fb4c80b115f6bbdf488dbef12aa0422` | `837d9ab335b81aae072a1d04d728429fc41f0009` |
| R22 candidato | `b66159465105580613fb8384eb786e26d2a0aa24` | `c7ed29617fa63d4a8ded65bafff484bfaed2c96e` | `a6d7fee9b4a384b2858b00de0f306d874851514e` |
| Diagnóstico R22, não qualificante | `b66159465105580613fb8384eb786e26d2a0aa24` | `e38e4b8c8e7c2745d4f6b2a8ea88af64c2794270` | `4624dc5c98038cd78eeaa00e1746aa2a79b91b0c` |
| R28 benchmark final sobreposto | `7e4abbbf262d03e1e52433a087ca274a23a890b8` | `29128f2254773c4eb755b44b61960d354df8009c` | `f186f3b36f571d96358cde7c92a0d2f92490df42` |
| R28 follow/smoke de produção | `7e4abbbf262d03e1e52433a087ca274a23a890b8` | `f2d1c4fd941c9152cc17c5210021bff169ff35c8` | `0c6845447e7b4748cd4bc6de10b73b00561cc59f` |
| R28 virtualizador/adjacentes + typecheck | `7e4abbbf262d03e1e52433a087ca274a23a890b8` | `9a271ccd5fc164781f5479b686832bf79afa7c5c` | `b8b34db0dbde4b37656de7987e447b9384926ee3` |

Os requests foram validados pelo validador canônico antes da publicação. Os recibos associam a fonte a cada run, job e artefato, verificam a identidade de commit registrada pelo Playwright e comparam os hashes dos ZIPs baixados com os digests da API. Os requests de benchmark contêm apenas o cenário escolhido, configuração de performance, canal de produção e renderer atual; o focal funcional seleciona os dois arquivos originais na configuração de produção. A seleção Bun de resize/reconexão/overscan e seu typecheck têm recibo próprio. Não houve testes locais.

## Limites

Esta medição usa builds de produção em Chromium com dados e backend simulados. Ela não qualifica Electron empacotado, rede de produção, trabalho de provedor ou duração de turnos. As duas variantes rodam em jobs distintos da mesma classe de runner; não há alegação de identidade da máquina física. Três repetições e quinze trials por linha descrevem essas execuções e não estimam, sozinhas, um SLO de produção.

Asserções do benchmark verificam conclusão do cenário e coleta de métricas. Não foi criado ou relaxado um limite de latência para aceitar os números. Testes normais da interface continuam responsáveis pela cobertura funcional. Casos que excedem seus limites permanecem falhas e não entram na média/mediana dos casos completos.
