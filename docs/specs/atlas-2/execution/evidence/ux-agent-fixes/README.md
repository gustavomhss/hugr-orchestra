# Evidências portáteis — correções dos cinco perfis

Este pacote compila a rodada de 36 achados originais, agrupados em 15 mudanças primárias, e a comparação das classificações dos mesmos cinco autores em C3 e C6. Não é um sexto parecer nem aceite do usuário. A fonte executável final é `168e818b7be9ce0ecef67f03d2bfde4b3f498956`; a árvore é `5becbddbed0fcb0fc1527e2fbf898f375cd2e4f6`.

## Entradas principais

| Registro | Conteúdo |
| --- | --- |
| [qualification.json](qualification.json) | Fontes, snapshots, runs, artifacts, hashes, contagens executadas, reaproveitamento e limites |
| [FINDINGS-MATRIX.md](FINDINGS-MATRIX.md) | Visão legível dos 36 achados e dos 15 grupos |
| [finding-status.json](finding-status.json) | Observações originais, severidades e grupos preservados, classificações C3/C6 e limites de cada autor |
| [matrix.plan.original.json](matrix.plan.original.json) | Planejamento histórico exato; seus estados originais não foram sobrescritos |
| [Resumo C3](reviews/c3/summary.json) / [Resumo C6](reviews/c6/summary.json) | Contagens por autor e referência aos cinco pares JSON/Markdown preservados em cada rodada |
| [Índice C3](captures/c3/index.json) / [Índice C6](captures/c6/index.json) | Origem, dimensões, SHA256, run, artifact e membro do ZIP de cada captura |
| [review-evidence-index.json](review-evidence-index.json) | Resolução das referências locais dos pareceres para arquivos deste pacote ou membros exatos dos artifacts |
| [Índice de proveniência UI](qualification/c6-ui/capture-provenance-index.json) | 51 JSONs originais do artifact, 378 capturas e oito registros de primeira leitura; a concatenação local extensa foi omitida |
| [Resumo auxiliar P04](reviews/c6/P04-evidence-ui-steps-summary.json) | Resultados de 31 casos já executados e os passos/assertions citados pela autora; hash e origem do bruto e do ZIP |
| [compilation-checks.json](compilation-checks.json) | Contagens, integridade, preservação histórica e limites da compilação |

Os pareceres JSON e Markdown e os manifestos originais são cópias exatas. Por isso conservam os caminhos locais usados durante a revisão. Para localizar a mesma evidência fora daquele ambiente, use o mapa de referências ou o índice de capturas. Cada registro aponta ao arquivo preservado ou ao artifact original e seu membro, com SHA256. PNGs, ZIPs, HTML, logs extensos e o índice bruto P04 de 5.939.811 bytes não fazem parte deste pacote. Ler os JSONs de evidência não exige executar o produto ou código do artifact.

## Execução e reaproveitamento

| Escopo | Fonte da execução | Resultado registrado | Run |
| --- | --- | --- | --- |
| UI | C6 | 57 pass / 0 fail | [47469483592](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47469483592) |
| Native | C6 | 3 pass / 0 fail | [47469483697](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47469483697) |
| Unit | C6 | 43 pass / 0 fail | [47469493463](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47469493463) |
| Types | C6 | 1 pass / 0 fail; sete pacotes, incluindo tipos E2E | [47469488689](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47469488689) |
| Palette | C5, reutilizada para C6 | 16 pass / 0 fail | [47467910733](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467910733) |
| Collector | C5, reutilizada para C6 | 1 pass / 0 fail | [47467903938](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467903938) |

A [prova de reaproveitamento](c6-palette-reuse.original.json) liga os escopos sem alteração de bytes às execuções C5. Não registra nova execução C6 de paleta ou coletor. Os recibos distinguem a fonte de produto do snapshot usado pela automação. O SHA e a conclusão dos guards do commit documental e o merge pertencem ao registro externo do PR: `RECORDED_IN_PR_METADATA`.

## Histórico preservado

O [histórico negativo original](negative-history.json) mantém oito registros, incluindo C1/C2, os runs unitários sem conclusão observada e a falha de infraestrutura do coletor antes dos testes. O [suplemento C5](negative-history.c5.json) conserva UI 50/57, as sete falhas executadas e seu diagnóstico. Não houve pareceres dos cinco perfis em C5. Versões preliminares de recibos depois completados estão preservadas por SHA em `qualification/*/revisions/` e identificadas por `receipt-revisions.json`.

## Resultado e limites

Os cinco autores classificaram 36/36 achados como `RESOLVED_IN_SAMPLE` em C6, com zero novos resíduos registrados. São julgamentos estáticos informados da amostra. Os cinco inventários somam 67 imagens distintas efetivamente abertas, entre as 90 da galeria; a conferência de hashes pelo compilador não acrescenta inspeção visual.

T1/T2 permanecem `NOT_VERIFIABLE`, com sucesso e tempo individuais `null`. Mantém-se a meta de pelo menos 4/5 agentes por tarefa, objeto/evidência corretos, até 240 segundos e sem orientação. O aceite visual permanece `USER_REJECTED / OPEN`; o global, `NOT_GRANTED`; C05, `CLOSED`; engenharia de desempenho, `CLOSED / NOT_CERTIFIED`; e a meta de 2 segundos, `PENDING_ACCEPTANCE`. Não houve release ou deploy. CSS200 não equivale a zoom nativo ou certificação WCAG; fonte atual não atesta revisão histórica; o mínimo de 14px é uma verificação específica de Memória, com override local de 13px no host.
