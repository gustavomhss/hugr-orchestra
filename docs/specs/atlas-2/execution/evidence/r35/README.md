# Atlas R35 — continuação do primeiro mapa

R35 dá continuidade ao diagnóstico recuperado de R34. A fonte de produto é [b96c055f5f416b246773cc05c07f6239d888f9e0](https://github.com/gustavomhss/hugr-orchestra/commit/b96c055f5f416b246773cc05c07f6239d888f9e0), sobre a composição R34 `1dd9750` e dev fixado em `528d34c`. O checkpoint R34 foi publicado em `5e7d184`; a composição intermediária com código e evidências foi publicada no mesmo PR #1836 em `d38334b`. Não houve merge em dev ou deploy.

**Coleta representativa concluída:** 306/306 observações, 4.181 verificações aprovadas e zero falhas de auditoria. O mapa registra bitmap p95 de 3.446,4 ms para meta de 2.000 ms; escopo 402,7/500 ms; seleção 428,6/100 ms. O intervalo suplementar da seleção é 92–100 ms. A [medição completa revisada](performance/README.md) mantém performance **NOT_CERTIFIED** e RES-05 **OPEN**. Treze arquivos PNG foram inspecionados diretamente, cobrindo as 11 classes visuais; os demais são vinculados por igualdade integral.

## Alteração e propósito

O servidor reaproveita provas de folhas primitivas congeladas que já passaram pela validação completa. Cada prova pertence à entrada atual do cache, e o reuso da comparação exige o mesmo objeto e a mesma captura imutável previamente comparada. Leituras nativas frescas, contexto mutável, budgets por ocorrência, profundidade, invalidação e proteção contra encoders antigos permanecem. O primeiro percurso acrescenta bookkeeping; o efeito líquido precisa ser lido na medição, sem atribuir ganho por inspeção estática.

Na interface, a comparação inicial termina imediatamente quando não existe snapshot anterior. Um signal dedicado conserva o snapshot fora da adoção recursiva do store, e quatro publicações usam batch para agrupar os campos correspondentes. Templates SVG são memorizados por documento e produzem clones independentes; o caminho SSR conserva o markup. A API de leitura `state.snapshot` permanece, com a diferença de reflexão documentada de que a propriedade passa a ser um getter sempre presente, possivelmente com valor undefined.

Os sete caminhos alterados incluem as regressões e o include explícito de `icons.ts` na configuração E2E. Protocol, APIs públicas, outputs gerados e o módulo nativo Atlas não mudaram neste candidato. As [revisões estáticas](reviews/independent-static.json), a [revisão independente do signal](reviews/signal-independent.json) e a [proposta do servidor](reviews/server-proposal.md) delimitam os respectivos escopos.

## Qualificação focal Linux

| Gate | Resultado | Evidência |
| --- | --- | --- |
| Server | 16 pass, 0 fail, 521 assertions; execução e cleanup SUCCESS | [Qualificação Server](qualification/server/README.md); run [47131498375](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47131498375). Fonte ed4a63c com blobs Server idênticos em b96c055. |
| UI e modelo real | 37 testes/132 assertions e 2 testes/41 assertions no harness Solid; zero falhas | [Qualificação combinada](qualification/combined/README.md); run [47132373967](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132373967). |
| Tipos combinados | 1 pass, 0 fail, 2 filtrados pelo seletor intencional; inclui E2E | Run [47132383743](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132383743). |
| Página de produção | 1 pass, 9 GETs, zero erros de página, retries, skips ou flaky | Run [47132394330](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132394330), HTTP/SSE sintéticos explícitos. |
| Guards da composição intermediária | 78 regras, 0 gates, 0 errors, 151 warnings no PR inteiro | [Recibo d38334b](qualification/guards-interim/README.md); runs [47134278156](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47134278156) e [47134278124](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47134278124). Atlas detector passou; execução funcional Own foi skipped. |

O [vínculo da fonte e composição](source-bindings.json) e os vínculos específicos dos gates preservam pais, árvores, blobs, requests e checkout. Todos os testes, builds, typechecks e geradores usados na qualificação ocorreram em Linux GitHub Actions. Verificações locais foram somente leitura, análise de dados, hashing, compressão e inspeção de imagens.

As falhas iniciais permanecem registradas: TS6307 pela ausência do include E2E de `icons.ts`, e rejeição do request que combinava um spec funcional com config de performance. Os sucessos posteriores identificam seus snapshots; não alteram a classificação histórica das falhas. Os 14 logs completos dos sete runs de UI/tipos/página e o ZIP final original estão preservados no pacote combinado.

Foram inspecionados diretamente os dois PNGs únicos do E2E, antes e depois do refresh. O [parecer visual](reviews/page-visual.json) registra o mapa, seleção, rótulo atualizado e ícones observados. Não é prova de store nativo, de todos os layouts ou de encontrabilidade humana.

## Desempenho e proveniência

A execução representativa [47133493251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47133493251) usa a fonte b96c055 e o snapshot `0bcf20c15fb5211da09fd0643662943881ab6c22`. Seu único delta é `.ci-run.json`, blob `0244aaa826addf58860689d37a160e8164205124`, idêntico ao request R33. O [relatório de desempenho](performance/README.md) registra o resultado observado, os recibos originais, as revisões e os limites.

Request, protocolos, spec e instrumento de medição têm os mesmos bytes da referência R33. Dois arquivos do hospedeiro nativo diferem: retiram o perfil opcional de snapshot, desativado no baseline representativo, e seus ramos de dispatch. Essa distinção corrige a descrição ampla de harness inalterado no CURRENT intermediário d38334b. Comparações numéricas entre as revisões não isolam causalidade ou corpus. Bitmap, DOM e Event Timing conservam relógios e significados distintos; nenhum overhead é descontado.

## Limite adicional encontrado na revisão

A revisão do signal identificou uma [intercalação estática preexistente de troca de owner](reviews/preexisting-stale-owner.json): um snapshot antigo pode já ter resolvido enquanto sua review ainda espera, e o agregado pode ser admitido após selecionar outro owner. O fluxo está presente também na base anterior ao signal. A inferência tem uma sequência explícita e proposta de regressão, mas não foi reproduzida em execução nesta rodada. A otimização não é apresentada como correção desse fluxo; o próximo teste deve isolar essa sequência antes de ampliar alegações sobre cancelamento. O parecer de ausência de regressão é restrito ao delta examinado.

## Continuidade e aceite

Os guards finais aplicáveis são os vinculados ao HEAD efetivamente publicado no [PR #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836); o recibo intermediário não os substitui. O merge sintético observado para d38334b inclui dev b2437db, enquanto o produto medido conserva a base fixada. Igualdade de arquivos de produto entre composição e candidato não transfere automaticamente corpus, manifesto ou números entre checkouts.

Campanha **IN_PROGRESS / NOT_GRANTED**; sessões humanas **0/5**. O aceite exige cinco pessoas reais e duas tarefas, pelo menos 4/5 por tarefa em até 240 segundos sem orientação. C05 permanece **CLOSED**. A abertura já indexada e a latência fria de Ownership são frentes distintas; screenshots, testes e agentes não substituem o protocolo humano.
