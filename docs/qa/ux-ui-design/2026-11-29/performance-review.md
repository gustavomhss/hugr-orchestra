# Parecer independente de desempenho — campanha UX/UI/Design

## Qualificação atual

**7 jobs analisados; recibo final After5 disponível.** Na última rodada medida, os streams não mantêm os grandes atrasos observados em after1/after3. O resultado atende aos gates existentes de conclusão e coleta. A leitura comparativa continua limitada por runners não pareados, regiões diferentes e ausência de perfil de atribuição; não é uma prova de equivalência ou de melhoria causada pelas mudanças de UX.

Todos os valores intermediários permanecem neste parecer. O controle usa exatamente o commit do baseline e é uma referência adicional, sem substituir a medição original. Não executei testes ou aplicação localmente, não alterei produto nem criei thresholds. [Derivados e proveniência](performance-comparison.json) e [revisão estática](performance-source-review.json) permitem verificar as contas.

## Proveniência das execuções

| Rodada | Run / job oficial | Commit CI | Cloud/região | Início UTC em 30/11 | Duração do relatório, s | BENCHMARK + PAGE |
|---|---|---|---|---|---|---|
| Baseline | [46346129104](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46346129104/job/141608719001) | `42a8083efa10` | AWS/us-east-1 | 03:18:42.397 | 723,440 | 18+102 |
| After1 | [46354016076](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46354016076/job/141633778409) | `e0622dda1634` | Azure/centralus | 04:35:07.794 | 914,300 | 18+102 |
| After2 | [46356455850](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46356455850/job/141641571136) | `8b4bbcc07c19` | AWS/us-east-1 | 04:59:24.882 | 727,103 | 18+102 |
| Controle | [46357466940](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46357466940/job/141644802539) | `42a8083efa10` | AWS/us-east-1 | 05:08:39.608 | 695,461 | 18+102 |
| After3 | [46358724346](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46358724346/job/141648768488) | `14bd4dadcb5d` | Azure/eastus2 | 05:20:02.047 | 786,867 | 18+102 |
| After4 | [46360118487](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46360118487/job/141653136716) | `94b63ed56e6a` | AWS/us-west-2 | 05:32:58.015 | 649,694 | 18+102 |
| After5 | [46362703262](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46362703262/job/141661242135) | `5eac5fe2023d` | AWS/us-west-2 | 05:56:27.629 | 675,014 | 18+102 |

Todos os 7 jobs concluíram 18 execuções com zero falha, skip, flaky ou retry. Cada run emite 18 registros BENCHMARK e 102 BENCHMARK_PAGE. A duração do relatório acima inclui toda a suíte e não substitui métricas por cenário. Os hashes SHA-256 do ZIP, request, runtime e log completo estão no JSON. Cada log oficial registra cloud e região nas linhas 8–9, Worker ID na 7 e imagem na 18; os arquivos são `baseline-job.log, after1-job.log, after2-job.log, before-control-job.log, after3-job.log, after4-job.log, after5-job.log`. Finais de linha foram normalizados para LF ao salvar.

- Baseline: CI `42a8083efa107c91967685f12e89f4ca38da0c9b`, job `141608719001`, artefato `15344731916`; ZIP SHA-256 `2a3f2124c533e86fda4c920d7d8f5bc5d2cb919d1a09729cfd358f242bd9b265`.

- After1: CI `e0622dda163419a4bd53781c420a96da12ac6c1d`, job `141633778409`, artefato `15348377081`; ZIP SHA-256 `36c2d7dcf43324b6b8124663b1e6d557cdc44ac65116857cfd6751fe89e898c6`.

- After2: CI `8b4bbcc07c19a58799b78965bbf74a8a8ab2fc12`, job `141641571136`, artefato `15348937010`; ZIP SHA-256 `e86db32f6f185d73a7fdbd03ff96a5d37c40a710def8c96a89492ef1e1477e3f`.

- Controle: CI `42a8083efa107c91967685f12e89f4ca38da0c9b`, job `141644802539`, artefato `15349502307`; ZIP SHA-256 `4bac823c5144bcbcc82d9ede9ff6c34b0c939645bc634b6fc7d4b9e2067a4f3d`.

- After3: CI `14bd4dadcb5d4972387cc28c34b64b0ecb7e5a78`, job `141648768488`, artefato `15349039570`; ZIP SHA-256 `d061aacef7399bf1975eaabd7834c9cfb0f4eedd5172924e9cc1ec08be1e37bb`.

- After4: CI `94b63ed56e6adcba0edefb9a2353f209948229cb`, job `141653136716`, artefato `15349864694`; ZIP SHA-256 `025596fa5607e792f13784900f1d3adbdad2032534051a528c84cc36d3057639`.

- After5: CI `5eac5fe2023dedc87f58ba2e72f327f1cb95883d`, job `141661242135`, artefato `15352075180`; ZIP SHA-256 `8ea4cfd47f948de1227106f69f86c9df62757f527bcfba7032411fdb2060ebda`.

A imagem é ubuntu-24.04 `20261122.23.1`, runner `2.338.2`; Node no passo de teste `24.15.0`, Bun `1.3.14`, Playwright `1.59.1` e Chrome/headless shell `147.0.7727.15` (build 1217). Modelo/frequência de CPU, carga concorrente e condição térmica não são registrados. Mesma imagem e mesmo nome de runner não demonstram capacidade instantânea igual. Cloud/região são fatores de confusão observados, sem causalidade estabelecida.

Requests são idênticos exceto SHA, e a configuração efetiva Playwright coincide após excluir metadados de commit/run. Objetos Git coincidem para timeline/harness, benchmark, configuração de performance/base, mock server, transporte SSE, helpers de tracing, workflow e lockfile. A validação de fingerprint abrange todas as rodadas disponíveis. Os 18 registros de cada documento canônico performance-*.json foram conferidos com o artefato por identidade nome/repetição/retry; todos coincidem. Reconstruí os bytes dos 120 registros diagnósticos canônicos por concatenação: os hashes declarados são válidos e iguais ao stdout extraído independentemente para cada run.

O produto medido em After4 é `c4dc84c54b5e40d5e7f67951af8c9ba899954fe9`, equivalente local `1c36d2a18fb247338dde06fcea50e88cf9e721c9`, tree `55e2c29b30b49ab5db951f048e001173213b4ccf`. O SHA CI é distinto por conter o request de execução. Mudança posterior no produto exige seu próprio recibo; correção somente do teste de contraste não muda essa árvore.

O produto medido em After5 é `3f2e62b8735e8cf691db58f793408064444fcf3f`, equivalente local `6efbc330f47aaac9cbb861f2fe0d589d0f0003fd`, tree `6e322008e7be2b570f01a531095e255c91e38d9a`. O SHA CI é distinto por conter o request de execução. Mudança posterior no produto exige seu próprio recibo; correção somente do teste de contraste não muda essa árvore.

## Método de agregação e significado

Cada job seleciona seis testes e repete cada um três vezes: **18 execuções, não 18 cenários únicos**. Dois testes contêm os seis modos de troca de sessão; há três testes de streaming e um fluxo separado de review. Todos usam build de produção, renderer current, um worker, execução serial e zero retries. Não houve amostra descartada.

**Tabs: principal = mediana das três medianas por repetição.** Cada repetição contém cinco contextos isolados por modo; calculo a mediana de cada grupo de cinco e depois a mediana desses três valores. Também apresento a mediana agrupada dos quinze valores, chamada pooled15. A primeira descreve a repetição típica; a segunda descreve a observação típica do conjunto. Elas não são intercambiáveis. Quinze observações no mesmo job não equivalem a quinze runners independentes. O JSON preserva os quinze valores, os três grupos, as duas agregações e mínimo/máximo.

Streams e cada posição de arquivo têm uma observação por repetição: a mediana de três é a mesma nas duas agregações. No agregado opcional das nove trocas de arquivo, distingo pooled9 da mediana das três medianas; as posições individuais continuam separadas.

Os streams usam **throttle de CPU 30×**, 320 turnos de histórico, 160 deltas, lote de um, viewport 1366×768. São condições artificiais de estresse, sem equivalência declarada com dispositivos do usuário. Tabs e review separado não recebem esse throttle. O produtor agenda um delta a cada 250 ms via timer Node; 160 intervalos correspondem a aproximadamente 40 s de alimentação. Completion perto desse patamar informa que o consumidor acompanha melhor o produtor neste cenário, não que uma resposta real de usuário demorará 40 s.

completionObservedMs termina ao observar o marcador final no DOM. A coleta rAF/long tasks continua até a coleta após estabilização geométrica; as janelas não são idênticas. rAF gaps são intervalos entre callbacks no main thread, não quadros efetivamente apresentados nem dropped frames do compositor. Long tasks não identificam funções ou seletores; um runner mais lento também pode fazer trabalho já existente cruzar o limite de duração do navegador. Perfis CPU, visual e selector estão desligados; não há Chrome trace nesses BENCHMARK_PAGE.

## Streaming: todas as rodadas preservadas

Mediana de três, segundos, menor é melhor. Estes são tempos de estresse CPU 30×.

| Cenário | Baseline | After1 | After2 | Controle | After3 | After4 | After5 |
|---|---|---|---|---|---|---|---|
| Review fechado, sem diffs | 43,604 | 51,425 | 45,072 | 42,116 | 44,956 | 40,375 | 40,502 |
| Review fechado, 72 diffs | 42,406 | 57,225 | 42,330 | 41,831 | 47,944 | 40,418 | 40,443 |
| Review aberto, 72 diffs | 52,699 | 70,826 | 51,610 | 46,958 | 57,085 | 40,761 | 47,164 |

After1 apresentou +17,94%, +34,95% e +34,40% frente ao baseline. Em cada cenário, todas as três amostras ficaram acima do máximo anterior. After2 não manteve essa separação frente ao baseline: +3,37%, −0,18%, −2,07%, com faixas sobrepostas. O controle repetiu o próprio código anterior e teve medianas −3,41%, −1,36%, −10,89% frente ao original, documentando variabilidade mesmo na mesma cloud/região. After3 voltou a registrar +3,10%, +13,06%, +8,32% frente ao original e +6,74%, +14,61%, +21,57% frente ao controle; todos os streams de after3 ficaram acima do máximo do controle. Esses resultados permanecem válidos como observações dos respectivos jobs.

| After5 | Mediana, s | Faixa, s | Vs original | Vs controle | Três observações, s |
|---|---|---|---|---|---|
| Review fechado, sem diffs | 40,502 | 40,352–40,518 | −7,11% | −3,83% | 40,502 / 40,518 / 40,352 |
| Review fechado, 72 diffs | 40,443 | 40,324–40,731 | −4,63% | −3,32% | 40,731 / 40,324 / 40,443 |
| Review aberto, 72 diffs | 47,164 | 40,967–47,341 | −10,50% | +0,44% | 47,164 / 47,341 / 40,967 |

Em After5, nenhum dos três streams mantém o atraso generalizado de after1/after3. Isso enfraquece a hipótese de uma regressão persistente daquela magnitude, mas não autoriza atribuir os números melhores ao código: o ambiente mudou e não há execução pareada no mesmo hardware. O resultado mais rápido não substitui as rodadas mais lentas. A observação é específica aos cenários e snapshots medidos.

No recibo final after5, as diferenças frente ao controle são −3,83%, −3,32% e +0,44%. A mediana de review aberto é 47,1644 s, acima do controle 46,9583 s; suas faixas 40,9670–47,3408 e 45,9397–52,2847 s se sobrepõem. Esse pequeno aumento observado permanece explícito. Não se toma after4, que foi mais rápido, como substituto do produto final.

### Diagnósticos do main thread

| Cenário | Diagnóstico | Original | Controle | After5 |
|---|---|---|---|---|
| Review fechado, sem diffs | rAF P50, ms | 233,3 | 116,7 | 83,4 |
| Review fechado, sem diffs | rAF P95, ms | 416,6 | 383,4 | 283,4 |
| Review fechado, sem diffs | long tasks, contagem | 299,0 | 290,0 | 280,0 |
| Review fechado, sem diffs | long tasks, s | 30,521 | 28,221 | 24,532 |
| Review fechado, sem diffs | conteúdo inicial, ms | 929,6 | 475,5 | 445,6 |
| Review fechado, 72 diffs | rAF P50, ms | 216,6 | 166,6 | 100,0 |
| Review fechado, 72 diffs | rAF P95, ms | 416,7 | 416,7 | 366,6 |
| Review fechado, 72 diffs | long tasks, contagem | 305,0 | 295,0 | 281,0 |
| Review fechado, 72 diffs | long tasks, s | 30,079 | 29,004 | 26,180 |
| Review fechado, 72 diffs | conteúdo inicial, ms | 424,4 | 438,2 | 927,6 |
| Review aberto, 72 diffs | rAF P50, ms | 316,6 | 266,7 | 250,1 |
| Review aberto, 72 diffs | rAF P95, ms | 550,0 | 516,7 | 483,3 |
| Review aberto, 72 diffs | long tasks, contagem | 366,0 | 338,0 | 321,0 |
| Review aberto, 72 diffs | long tasks, s | 42,839 | 39,217 | 37,441 |
| Review aberto, 72 diffs | conteúdo inicial, ms | 522,4 | 897,7 | 895,7 |

Os rAF gaps e long tasks menores acompanham a última execução mais rápida. O conteúdo inicial não segue uma direção uniforme; não há fator multiplicativo único que explique todas as operações. Esses agregados não separam scripting, style recalculation, layout ou pintura. A contagem bruta de callbacks/gaps também depende da duração e frequência da janela; não é uma taxa diretamente comparável de frames perdidos.

## Tabs: agregações explícitas

**Tabela principal: mediana das três medianas de cinco observações, milissegundos.** stableObservedMs usa o critério de estabilidade da sonda existente.

| Modo | Baseline | After1 | After2 | Controle | After3 | After4 | After5 |
|---|---|---|---|---|---|---|---|
| Base cold | 158,2 | 203,8 | 158,0 | 153,9 | 178,0 | 143,9 | 146,2 |
| Base hot | 115,6 | 142,1 | 117,6 | 115,2 | 130,3 | 104,4 | 112,9 |
| 72 diffs, fechado, cold | 150,7 | 182,2 | 155,0 | 149,1 | 166,6 | 152,4 | 148,1 |
| 72 diffs, fechado, hot | 114,8 | 138,2 | 115,4 | 114,8 | 125,7 | 99,5 | 108,4 |
| 72 diffs, aberto, cold | 222,3 | 249,8 | 203,4 | 203,9 | 231,9 | 193,1 | 195,4 |
| 72 diffs, aberto, hot | 137,4 | 155,6 | 114,4 | 114,5 | 147,9 | 129,3 | 112,9 |

**Tabela complementar: pooled15, mediana das quinze observações brutas, milissegundos.** Esta foi a agregação usada nas primeiras notas históricas da investigação; continua disponível, identificada, sem misturar porcentagens.

| Modo | Baseline | After1 | After2 | Controle | After3 | After4 | After5 |
|---|---|---|---|---|---|---|---|
| Base cold | 155,5 | 203,8 | 157,9 | 153,9 | 178,0 | 146,0 | 148,8 |
| Base hot | 114,8 | 142,1 | 117,6 | 116,6 | 134,1 | 104,4 | 112,9 |
| 72 diffs, fechado, cold | 156,3 | 184,1 | 152,3 | 150,7 | 166,6 | 151,8 | 148,5 |
| 72 diffs, fechado, hot | 114,9 | 138,2 | 116,1 | 114,0 | 125,7 | 99,7 | 108,5 |
| 72 diffs, aberto, cold | 219,1 | 249,8 | 203,4 | 203,8 | 231,9 | 194,1 | 195,4 |
| 72 diffs, aberto, hot | 137,4 | 155,6 | 114,4 | 122,8 | 148,1 | 125,4 | 112,9 |

| After5, principal | Vs original | Vs controle | Medianas dos três grupos | Faixa das 15 observações |
|---|---|---|---|---|
| Base cold | −7,59% | −5,00% | 149,9 / 146,2 / 146,1 | 133,6–166,5 |
| Base hot | −2,34% | −2,00% | 119,7 / 112,9 / 107,3 | 90,9–141,2 |
| 72 diffs, fechado, cold | −1,73% | −0,67% | 139,3 / 148,1 / 150,0 | 129,4–183,1 |
| 72 diffs, fechado, hot | −5,57% | −5,57% | 108,4 / 114,7 / 105,2 | 73,5–122,8 |
| 72 diffs, aberto, cold | −12,10% | −4,17% | 193,0 / 202,8 / 195,4 | 182,1–218,1 |
| 72 diffs, aberto, hot | −17,83% | −1,40% | 116,7 / 112,9 / 112,4 | 101,9–138,3 |

As faixas dos seis modos se sobrepõem às referências original e controle. A variação por agregação é material: em after4, diffs aberto/hot tem pooled15 125,4 ms frente a 122,8 ms do controle (+2,12%), mas mediana das três medianas 129,3 frente a 114,5 ms (+12,93%). Não omito a segunda leitura. Diffs fechado/cold em after4 também muda de −2,88% frente ao original pelo pooled15 para +1,13% pela principal. Por isso não há conclusão de que todas as operações ficaram mais rápidas.

Em after5, as seis medianas principais são 146,2 / 112,9 / 148,1 / 108,4 / 195,4 / 112,9 ms, todas menores que as medianas do controle: −5,00 / −2,00 / −0,67 / −5,57 / −4,17 / −1,40%. As mesmas faixas continuam sobrepostas; não há estimação causal ou garantia de ganho. Pooled15 resulta em 148,8 / 112,9 / 148,5 / 108,5 / 195,4 / 112,9 ms e continua disponível em tabela própria.

| Primeiro destino correto, principal, ms | Original | Controle | After5 |
|---|---|---|---|
| Base cold | 110,8 | 113,4 | 106,2 |
| Base hot | 64,9 | 61,8 | 64,3 |
| 72 diffs, fechado, cold | 111,8 | 105,6 | 106,5 |
| 72 diffs, fechado, hot | 62,0 | 74,5 | 64,6 |
| 72 diffs, aberto, cold | 128,1 | 115,1 | 105,8 |
| 72 diffs, aberto, hot | 85,2 | 77,7 | 69,5 |

wrongDestinationSamples, reviewFileHostMissingSamples e reviewFileHostReplacedSamples permanecem zero nas observações. Há estados transitórios vazios durante troca de abas no harness; não devem ser confundidos com blankSamples=0 da janela de streaming. Preservar identidade e alcançar destino correto é evidência funcional; estabilidade da sonda não certifica que cada pixel de todo o diff terminou de pintar.

## Review: abertura e posições de troca

Milissegundos; mediana de três por posição. No agregado, a principal é a mediana das medianas dos três switches em cada repetição; pooled9 aparece separadamente.

| Operação | Baseline | After1 | After2 | Controle | After3 | After4 | After5 |
|---|---|---|---|---|---|---|---|
| Abrir review | 331,6 | 380,3 | 361,5 | 338,8 | 372,6 | 304,6 | 306,5 |
| Trocar arquivo 1 | 174,5 | 171,6 | 163,1 | 151,9 | 164,9 | 138,3 | 143,5 |
| Trocar arquivo 2 | 144,2 | 168,0 | 136,7 | 162,3 | 171,1 | 149,0 | 146,3 |
| Trocar arquivo 3 | 182,2 | 218,2 | 182,9 | 169,2 | 194,3 | 147,0 | 144,3 |
| Agregado das trocas | 173,0 | 187,6 | 150,7 | 163,9 | 171,1 | 147,0 | 143,6 |

| Agregado complementar | Baseline | After1 | After2 | Controle | After3 | After4 | After5 |
|---|---|---|---|---|---|---|---|
| Pooled9 | 173,0 | 187,6 | 150,7 | 163,9 | 171,1 | 139,4 | 144,3 |

Os três arquivos não são novas repetições independentes do mesmo conteúdo. O agregado é descritivo e não substitui as linhas individuais. Por exemplo, after4 abre review em 304,6 ms e troca em 138,3 / 149,0 / 147,0 ms. A segunda posição fica +3,33% frente ao original, ainda que abaixo do controle; todas as operações não apontam a mesma direção.

After5 abre review em 306,5 ms e troca em 143,5 / 146,3 / 144,3 ms. A segunda posição é +1,46% frente ao baseline original e −9,86% frente ao controle; as demais posições e abertura têm medianas menores. O agregado final é 143,6 ms pela principal e 144,3 ms pelo pooled9. Estes números pertencem ao fluxo sem throttle 30×, separado do stream com review aberto.

## Integridade e diferença geométrica

Em todos os streams dos jobs examinados: 160 deltas entregues, zero pendentes, 3515 caracteres finais no DOM, rowReplaced=false e markdownReplaced=false. As sondas registram distância final/máxima ao fundo zero, zero transições de drift e zero amostras blank. Isso comprova integridade nos caminhos medidos; não cobre todo gesto de usuário nem todas as plataformas.

A altura útil da conversa muda de 519 px no baseline/controle para 503 px nas rodadas após as mudanças; header permanece 92 px. Essa diferença real de geometria deve acompanhar a comparação. After2, after4 e o recibo final mantêm 503 px e não repetem o grande atraso de after1. Logo, os 16 px, isoladamente, não são explicação suficiente para esse atraso; isso também não exclui interação mais sutil de layout.

## Fonte: hipóteses examinadas e contraprovas

A revisão estática está em [performance-source-review.json](performance-source-review.json), com SHAs, caminhos e linhas. Nenhuma dessas inferências substitui medição causal.

**Compositor/layout.** Altura automática, padding, flex-wrap, container queries e organização dos controles mudaram. A geometria observada confirma carga visual diferente. O diff não reconstrói o compositor a cada delta; ainda assim estilo/layout pode interagir com virtualização existente. Sem trace não é possível atribuir custo.

**Jump.** O novo createRenderEffect depende de flags de overflow/jump, lê document.activeElement e só move foco quando o botão focado fica oculto. Não depende do texto da resposta, não introduz leitura geométrica recorrente nem loop de mensagens. A contagem de execuções não foi medida.

**Motion, readonly, ResizeHandle.** O corpo de motion/getMedia foi movido sem novo comportamento por delta; os novos usos são de teclado. Readonly atua no click; resize atua em pointer/teclado e cleanup. Esses gestos não fazem parte do stream medido.

**Autocomplete/provider status/global sync.** Cálculo da opção ativa interrompe com popover fechado e depende do prompt/opções. Loading e getters de provider consultam a query já existente. Guard de seleção roda em troca efetiva de servidor/projeto. Os diffs lidos não alteram despacho SSE, reducer de mensagens, cache de histórico ou reconciliação por delta.

**Folhas geradas de paletas.** Foram adicionadas 21.766 linhas às cinco folhas de recoloração. import.meta.glob carrega essas folhas de modo lazy apenas para graphite/gruvbox/github/nord/amoled; system/dark/light não as injetam. Contextos novos do benchmark não gravam preferência de paleta e o preload conduz a system. Há um first-paint.css sempre inline, mas contém apenas scheme/background e seu blob 3bd6236d718f42d198acdaa44933e2408868aa2c é idêntico no baseline, after1 e after4. Não é correto tratar as 21,8 mil regras como CSS comprovadamente montado neste benchmark. Sem registro runtime da paleta/resources, isso é inferência de fonte, não captura de Light.

**Janela baixa.** A media query <=500 px e o getter booleando de padding/header não acrescentam observer/loop por delta. O viewport do stream tem 768 px e não ativa a variante baixa. Mudanças de CSS comum e geometria continuam pertinentes.

**Home/smooth.** Após a falha real de teclado, ScrollView encaminha a navegação ao virtualizer já existente, após os mesmos guards. O callback só é invocado por keydown, não pela resposta em streaming. O benchmark não executa esse gesto; a estabilidade de teclado é um gate distinto.

**Tinta e ordem de pintura.** Os quatro wrappers NewSessionView/Not found/Retry/Loading recebem relative z-[1], alinhados aos slots já elevados sobre o ::before do glass. Não há alteração de estado, Retry/Close Tab, lifetime, leitura geométrica ou efeito por delta. Os caminhos de fallback/nova sessão não representam um loop de streaming. After4 cobre a árvore após essa mudança.

**Último ajuste VIS-04.** hasInlineRecovery é consultado somente nos dois ramos de falha de criação de PTY. Não acrescenta efeito, observer ou trabalho por delta. O benchmark não cria PTY, mas after5 mede a árvore final mesmo assim, conforme a regra de qualificação. O gate separado terminal-final passou 4/4, inclusive inline persistente após dismiss, resposta sem ID, falha tardia e consumidor legado.

A janela de streaming começa depois da montagem da página e conteúdo inicial. Aumento de bundle ou custo único de inicialização, sozinho, não explica a diferença nessa janela. Para atribuir custo de CSS seria preciso observar trabalho recorrente de estilo/layout; BENCHMARK_PAGE apenas identifica o contexto/lifecycle e o caminho opcional de trace, que não foi coletado.

## Critério de conclusão e limites

A regra existente em `packages/app-shell/e2e/performance/AGENTS.md:11–12` e no skill `session-sync-maintenance:57` usa conclusão dos cenários e coleta de métricas como gates, sem limiar temporal por máquina. Esses gates passaram em todos os jobs analisados. Percentuais, separação de faixas e medianas neste relatório são descrições, não novos gates.

O dado mais recente, After5, não sustenta a persistência do atraso generalizado dos streams de after1/after3. Isso permite encerrar a investigação daquele sinal sem afirmar desempenho garantido, equivalência estatística ou causa atribuída à cloud. As diferenças residuais de tabs e review continuam registradas, inclusive quando uma agregação produz variação maior que outra. Nenhum perfil adicional foi executado ou proposto como requisito automático; o recibo necessário é o da árvore final autorizada.

Se futuramente reaparecer uma diferença persistente em condição comparável, a contraprova adequada será parear baseline/candidato no mesmo hardware/ambiente/carga e preservar todas as repetições, alternando ordem quando possível. Somente se houver necessidade de atribuição, um par separado com Chrome Performance trace/CPU/selector opt-in poderá separar scripting, estilo/layout e stacks. Instrumentação altera o trabalho observado e não deve substituir as medições principais sem perfil.

A revisão de desempenho não certifica VoiceOver/macOS, zoom nativo, touch/caneta físicos, IME do sistema, OAuth externo ou todos os fluxos da auditoria. Também não declara merge concluído: os gates de integração e o recibo de dev pertencem ao fechamento da campanha pelo root.

## Registros canônicos completos

- Baseline: [performance-before.json](performance-before.json).
- After1: [performance-after-1.json](performance-after-1.json).
- After2: [performance-after-2.json](performance-after-2.json).
- Controle: [performance-before-control.json](performance-before-control.json).
- After3: [performance-after-3.json](performance-after-3.json).
- After4: [performance-after-4.json](performance-after-4.json).
- After5: [performance-after.json](performance-after.json).
