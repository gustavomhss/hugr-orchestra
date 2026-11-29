# Interface — comparação de desempenho da campanha

O candidato R6 concluiu **6/6 casos, com 90 medições e zero retries**, no build web de produção. A linha de base R6, com o mesmo harness de medição, concluiu **2/6 casos e reportou 20 medições**; os outros quatro casos excederam seus limites de tempo. O reporter de estabilidade classificou o candidato como `clean` e `admitted`. O transporte corrigido passou no typecheck e em seus dois testes na rodada R9. Os dados sustentam esses resultados por cenário; a linha de base incompleta não sustenta um percentual global de melhoria de latência.

Os registros completos `BENCHMARK` e `BENCHMARK_PAGE`, resultados individuais, SHA/árvore das fontes e snapshots, hashes do harness e metadados dos artefatos estão em [ui-performance.json](evidence/ui-performance.json). Falhas e medições ausentes permanecem no arquivo. As medições de histórico Core/Claude têm escopo próprio em [performance.md](performance.md).

## Desenho da comparação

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

Os requests foram validados pelo validador canônico antes da publicação. O arquivo JSON associa a fonte a cada run, job e artefato, verifica a identidade de commit registrada pelo Playwright e compara os hashes dos ZIPs baixados com os digests da API. O request contém apenas o cenário escolhido, configuração de performance, canal de produção e renderer atual. Não houve testes locais.

## Limites

Esta medição usa builds de produção em Chromium com dados e backend simulados. Ela não qualifica Electron empacotado, rede de produção, trabalho de provedor ou duração de turnos. As duas variantes rodam em jobs distintos da mesma classe de runner; não há alegação de identidade da máquina física. Três repetições e quinze trials por linha descrevem essas execuções e não estimam, sozinhas, um SLO de produção.

Asserções do benchmark verificam conclusão do cenário e coleta de métricas. Não foi criado ou relaxado um limite de latência para aceitar os números. Testes normais da interface continuam responsáveis pela cobertura funcional. Casos que excedem seus limites permanecem falhas e não entram na média/mediana dos casos completos.
