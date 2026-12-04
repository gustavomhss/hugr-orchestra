# Atlas 2.0 — continuidade da coerência de uso

## Direção e estado deste corte

O responsável informou que a interface continua sem acabamento e pediu mais
refino e sofisticação. A prioridade desta rodada é fazer os percursos funcionarem
com coerência de UX: seleção, conteúdo, origem, preparação e retorno devem
corresponder ao que a pessoa escolheu. O refino visual permanece pendente.
**O visual está NOT_ACCEPTED.** Uma revisão técnica sem bloqueador de geometria
não equivale à aprovação da aparência ou da experiência.

| Frente | Estado |
| --- | --- |
| Coerência funcional deste candidato | Primeira execução: **8 passes / 7 falhas**. Correções direcionadas integradas; **repetição Linux PENDING**. |
| Refino e sofisticação visual | **NOT_ACCEPTED**; permanece trabalho de produto. |
| C05 | **CLOSED**; sem reabertura da busca histórica. |
| Performance | Frente **CLOSED**, resultado **NOT_CERTIFIED**. |
| Meta de 2 s | **PENDING_ACCEPTANCE**; nenhum novo ajuste ou benchmark nesta rodada. |
| AT2-UX-FIND | **0/5** sessões; **NOT_GRANTED**. |
| Aceite global | **NOT_GRANTED**. |

O [handoff](HANDOFF-ASTRA-DESKTOP.md), a [continuidade anterior](ASTRA-DESKTOP-CONTINUATION.md)
e o [encerramento de performance](CURRENT.md) continuam como referências. Este
documento acrescenta a rodada de coerência; não recertifica as fontes anteriores.

## Fonte da execução inicial

O delta foi lido desde a base de `atlas-ux-redesign`
[`650fe870ac7345cd1ce05c5bf3c6bfc845111510`](https://github.com/gustavomhss/hugr-orchestra/commit/650fe870ac7345cd1ce05c5bf3c6bfc845111510)
até o candidato publicado
[`7e9d314cc0c748ee560d0e9b3d183fedcfef6ea7`](https://github.com/gustavomhss/hugr-orchestra/commit/7e9d314cc0c748ee560d0e9b3d183fedcfef6ea7),
árvore `fa59eb9a4485a694b4fb6b13658c5ed2308eb59d`, no
[PR incremental #1868](https://github.com/gustavomhss/hugr-orchestra/pull/1868),
com base exclusiva em `atlas-ux-redesign`.

As três frentes de produto foram integradas em worktree até o commit local
`5de149ff`; as adaptações centrais de specs, helper e guia produziram o commit
local `e3c2a2ee922f2ea4b427fee2853cd8697cc3e5d4`. A publicação pelo conector
GitHub gerou `7e9d314c` com **a mesma árvore integral** `fa59eb9a`. Todos os
14 blobs alterados foram conferidos pelo SHA, assim como a árvore remota,
antes da criação da branch. Os SHAs de preparação local não são referências
publicadas nem fontes alternativas de qualificação.

Os snapshots Linux partem de `7e9d314c` e acrescentam somente `.ci-run.json`.
O [registro de despacho](evidence/ux-coherence/dispatch.json) vincula a fonte,
árvores, requests e refs. A execução inicial terminou com falha; sua fonte e
seu resultado são preservados mesmo após as correções abaixo.

A implementação e esta nota foram preparadas em worktrees isolados. Testes,
builds e typechecks desta rodada pertencem ao GitHub Actions Linux. A nota não
registra execução local de produto, alteração da instância instalada,
merge em `dev`, release ou deploy. O SHA acima é a fonte publicada;
o snapshot efetivamente executado e seus recibos devem ser registrados no
fechamento da qualificação, inclusive se houver deltas posteriores.

## Conflitos localizados e mudanças

| Percurso | Conflito e evidência disponível | Mudança neste corte |
| --- | --- | --- |
| Fatos → link direto → fonte → fechar | A rota direta resolvia a chave contra o modelo atual sem exigir que `factRead` correspondesse à leitura. Uma chave ausente também podia sair do destino Fatos pelo fallback de conteúdo. Ao fechar a fonte, `factRead` era removido. São condições localizadas em `workspace-content.tsx` e `workspace.tsx`; a regressão ainda está pendente de execução. | A página direta permanece em Fatos. Uma leitura indisponível ou chave ausente mostra a identidade solicitada e o estado correspondente, sem substituí-la por um fato da leitura atual. Fechar a fonte conserva `factRead` da página direta. |
| Biblioteca sem catálogo → referência de operação fechada | `atlas.tsx` entrava na recuperação pela presença de `hostOperation`, mesmo com a preparação fechada. A referência preservada podia substituir uma Biblioteca independente do catálogo. | A recuperação exige também `preparationOpen=1`. Uma abertura explícita ainda pode recuperar a operação histórica sem catálogo; uma referência fechada não assume a tela. |
| Atividade → Atualizar leitura | Quando `onRetry` existia, o botão chamava apenas esse callback. Os recibos do host podiam ser atualizados sem renovar o snapshot que contém o diário do projeto. | O botão atualiza a leitura Atlas e solicita também a atualização dos recibos. O diário permanece em Atividade. |
| Memória → agente → tarefa → checkpoint → voltar | A observação anterior **VM-01**, em 390 px, mostrou o conteúdo selecionado abaixo da primeira dobra, depois dos cards de histórico e caminhos repetidos. No código, a seleção tinha apenas classe visual; abrir tarefa e voltar desmontava o botão de origem sem recuperação local de foco. | Histórico nativo expansível, inicialmente fechado, antes do registro. A escolha expõe `aria-pressed`, fecha o histórico e foca o título da tarefa. O trecho “Parou em” precede a nota de qualificação. Voltar recupera o foco na tarefa e conserva a busca. |
| Ownership → arquivo → área → arquivo | A observação anterior **VM-02** mostrou o basename cortado no seletor em 390 px. Além disso, o filtro de filhos em `workspace-content.tsx` oferecia diretórios e unidades, excluindo arquivos; após subir à área, o arquivo não podia ser escolhido por esse controle. | Tipo, nome e caminho completo aparecem fora do seletor. Os arquivos filhos diretos passam a integrar as opções. A leitura de Ownership continua distinta do alvo do contexto. |
| Preparação retida → ação da barra | A ação visível já se chamava **Reabrir prévia**, mas o tooltip podia anunciar uma preparação para o alvo atual da investigação. Isso criava duas descrições para a mesma ação. | O tooltip acompanha a ação de reabertura quando há preparação retida. Não foi implementado retarget automático. |

As duas observações visuais vêm da [amostra da rodada anterior](evidence/desktop-journeys/visual-review.json),
vinculada ao run `47245401859`. Elas motivam o trabalho, mas seus PNGs não
representam o candidato deste corte. O resultado visual e funcional das novas
mudanças deve ser interpretado junto dos limites da primeira execução abaixo.

## Hipóteses descartadas e contratos preservados

A hipótese de que o botão da barra deveria preparar automaticamente para o
novo objeto selecionado foi descartada para o estado examinado: o botão visível
era **Reabrir prévia**, associado à preparação já retida. Mudar silenciosamente
seu alvo reinterpretaria a ação. A correção se limita à coerência do tooltip;
seleção da investigação, escopo e alvo da preparação continuam explícitos.

Também permanece descartado o caminho de clicar diretamente na mesma tarefa
enquanto seu detalhe está aberto: a lista e o detalhe são estados alternativos.
O percurso verificável é **Voltar → lista → reabrir tarefa**. Esse descarte foi
registrado na continuidade anterior; não é uma nova falha atribuída à interface.

Em Memória, o agente continua sendo a primeira escolha. Trocar agente conserva
a aba de projeto ou tarefas e limpa a tarefa/checkpoint anterior. As mudanças
deste corte não ampliam o reset de retomada: a limpeza da base permanece
específica de `hostKind=resume` quando muda sua origem. Drafts e recibos do host
não são apagados. Um registro legado sem evento nativo continua legível, sem
se tornar elegível para retomada vinculada a uma origem inventada.

Em Ownership, declaração, política, briefing e evidência de publicação ou
entrega continuam separados. Nome e caminho legíveis não transformam uma
declaração em autorização. Em Fatos e Genesis, chave, leitura e fonte continuam
sendo identidades distintas; indisponibilidade de uma fonte não atesta ausência
de conteúdo na outra.

## Resultado negativo da primeira execução e correções

O [run `47254244578`](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47254244578)
executou os 15 casos no snapshot `9ccea5ad`: **8 passes, 7 falhas, 0 skips,
0 flaky e 0 retries**. Passaram o corpus nativo isolado, os três links diretos
de Fatos e os quatro cenários de Genesis. As seis variantes da matriz e o
caso de atualização de Atividade falharam. O
[registro inicial](evidence/ux-coherence/journeys-initial.json) conserva
seleção, fonte, resultado por caso, artefato e limites.

| Falha observada | Causa e correção direcionada |
| --- | --- |
| Memória, nas seis variantes: depois de **Voltar**, o campo de busca tinha valor vazio em vez de `synthetic-task-navigation`. | O efeito de limpeza usava um accessor que rastreava `props.route`, disparando em mudanças de tarefa ou query mesmo com o mesmo ID de agente. `member` passou a ser um `createMemo`, que estabiliza esse ID. A limpeza continua acontecendo na troca real de agente. O teste de busca preservada não foi relaxado. |
| Atividade: após iniciar as duas leituras, o botão de atualização desapareceu. | O trace mostra o fallback vazio `data-slot="orchestra-chapter-loading"` imediatamente após o clique (`after@call@688`). O controller conservava o snapshot; a leitura direta do resource de recibos acionava o Suspense do capítulo. Os consumidores passam a usar `hostActivity.latest`, sob a proteção de erro existente. A seção preserva os registros já resolvidos e informa `aria-busy`; o botão permanece desabilitado. Se os recibos terminam antes do snapshot, aparece o estado de atualização do diário. |

A regressão de Atividade foi fortalecida: mantém snapshot e recibos retidos,
exige a leitura anterior visível, libera primeiro os recibos, espera terminar
seu estado de carregamento e só então confere que o snapshot pendente ainda
mantém a seção ocupada. Ao liberar o snapshot, exige o novo conteúdo, botão
habilitado e `aria-busy=false`. Os tipos devem ser novamente qualificados
porque a correção altera produto e teste.

Os seis manifests incompletos preservam 14 capturas cada, 84 no total, até o
ponto alcançado. As asserções anteriores de checkpoint, origem, foco e
Ownership foram executadas, mas o restante dessas seis jornadas não foi
concluído. As capturas intermediárias não são promovidas a uma matriz verde.
O corpus nativo isolado continua identificado como `productionStore=false`;
seu passe não comprova a instância instalada ou a verificação nativa de Own.

O [gate inicial de tipos](evidence/ux-coherence/types-initial.json) passou
um teste combinado dos sete pacotes, incluindo tipos E2E, na fonte `7e9d314c`.
Os guards iniciais passaram 78 regras e 14 caminhos contra `atlas-ux-redesign`;
Own foi um no-op por ausência de caminho ancorado alterado. Esses resultados
não são registrados como nova execução da fonte corrigida.

## Critérios verificáveis da qualificação

O fechamento dos critérios abaixo está **PENDING** para a fonte corrigida.
Os passes e as falhas da primeira fonte estão separados acima; não são
substituídos por uma expectativa de sucesso da repetição.

| Jornada | Resultado exigido |
| --- | --- |
| Agente → memória do projeto/tarefa | Regras e checkpoints pertencem ao agente selecionado. Trocar agente conserva a aba, remove tarefa/checkpoint anteriores e não mostra o diário de entregas em Memória. |
| Tarefa → checkpoint → voltar | Abrir tarefa mostra o último checkpoint, histórico fechado e título focado. Enter abre o histórico e ativa a opção focada; a seleção atual tem `aria-pressed=true`. Escolher outro evento fecha o histórico, muda conteúdo/identidade e foca o título. Voltar recupera a tarefa com o filtro retido. Reabrir seleciona o último checkpoint. A sequência completa por Tab não é objeto da nova asserção. |
| Memória em viewport estreito | Em 390 px, o trecho selecionado “Parou em” fica no viewport inicial após abrir a tarefa, sem exigir percorrer previamente o histórico. A fonte completa continua acessível. Conferir também 1024/1440 px nos dois temas, com foco e ausência de sobreposição. |
| Checkpoint → preparação → outra origem | Evento, agente, tarefa e sessão da preparação correspondem ao registro escolhido. Mudar a origem fecha e desvincula somente a preparação de retomada anterior. Nenhuma chamada de execução é produzida pela navegação. |
| Ownership arquivo → área → arquivo | Nome e caminho completos identificam o alvo em 390 px. O seletor permite subir à área e voltar ao arquivo. `own` acompanha a leitura, enquanto objeto do mapa, escopo, origem de impacto e alvo do contexto retidos permanecem coerentes. |
| Fato direto atual | A chave e `factRead` identificam a mesma leitura. Abrir a fonte preserva chave, manifesto, revisão e caminho; fechar conserva `factRead`. |
| Fato direto indisponível | Leitura anterior indisponível ou chave ausente mostra o estado e a identidade solicitados dentro de Fatos. Não renderiza o fato atual como substituto, não abre fonte inexistente e oferece retorno à lista de Fatos. |
| Recuperação sem catálogo | Nos cenários 501/503 de projeção, a operação fechada não substitui a Biblioteca nem dispara leitura da operação. A abertura explícita recupera o registro; fechar devolve a Biblioteca. Não executa a operação. |
| Atualizar Atividade | A ação solicita snapshot e recibos do host. Uma nova entrada sintética do diário substitui a anterior na tela, os comprovantes continuam disponíveis e não ocorre execução. |
| Reabrir prévia | Tooltip acompanha a legenda de reabertura no código. Essa correção tem revisão estática; não foi acrescentada uma asserção E2E específica para o tooltip. A preparação retida e seu alvo não foram alterados. |

O contrato de Memória usa `.atk-checkpoint-history` com a propriedade nativa
`open`, `[data-memory-checkpoint]`, `aria-pressed`,
`.atk-memory-record[data-checkpoint-event]`, `#atk-memory-task-title`,
`[data-memory-stopped]` e `[data-memory-task]`. Esses identificadores permitem
assertar conteúdo e origem exatos, além de foco e geometria.

Na fonte inspecionada, `atlas-v2-coherence.spec.ts` acrescenta três cenários de
link direto de Fatos e um de atualização conjunta em Atividade.
`atlas-v2-genesis.spec.ts` amplia os dois cenários 501/503 com recuperação fechada
e abertura explícita. A adaptação central das jornadas compartilhadas de
Memória e Ownership está publicada em `7e9d314c`; sua execução inicial chegou
até a falha de busca retida e permanece incompleta nessa fonte.
A revisão estática
independente de Memória não encontrou bloqueador determinado; foco e restauração
de scroll, ambos com microtasks no aplicativo, precisam de prova Linux.

Dois problemas dos specs foram encontrados e corrigidos antes da execução:
`healthy()` exigia toda a matriz de capturas nos quatro casos individuais, e a
atualização do logbook espalhava `record.entry`, tipado como `unknown`. O helper
passou a aceitar a seleção exigida por cada caso, mantendo a matriz completa
como padrão, e o registro atualizado usa um payload explícito. Esses são
achados de revisão estática, não falhas observadas em um run.

## Proveniência e limites

| Classe de evidência | Alcance deste corte |
| --- | --- |
| Fixture sintética | Primeira execução: sete casos completos passaram (três Fatos e quatro Genesis); seis variantes de matriz e Atividade falharam. Correções com repetição pendente. |
| Corpus nativo isolado | Um caso passou na nova execução, em corpus controlado de 11 arquivos, com 12 capturas e dois painéis. `productionStore=false`; `ownReadManifest=null`. Não é prova do Desktop instalado nem de Own validado. |
| Acervo arquivado | Preservado como histórico, com os vínculos já documentados. Nenhum novo replay ou recertificação nesta rodada. |
| Dados ao vivo | Esta nota não contém nova prova das jornadas do candidato na instância instalada. O bloqueio de acesso documentado anteriormente não foi convertido em prova de funcionamento ou falha desta fonte. |
| Uso humano | **0/5**, **NOT_GRANTED**. A solicitação de melhorar o acabamento é direção de produto; não substitui as sessões do protocolo UX-FIND. |

O último acesso documentado ao navegador expôs a prévia antiga em
`http://127.0.0.1:61274/?baseline`, sem vínculo ao SHA deste candidato e sem
as jornadas atuais de Biblioteca e Memória. A entrada documentada
`http://localhost:3000` respondeu `ERR_CONNECTION_REFUSED`; a janela Electron
da instância instalada não estava exposta. Esses são limites concretos do
acesso disponível, registrados na continuidade anterior. Não houve nova prova
desse acesso nesta rodada, nem inicialização, reinício ou substituição da
instância instalada. O gate Linux usa um ambiente próprio e não elimina esse
limite de qualificação ao vivo.

## Fechamento pendente

| Registro | Estado a completar |
| --- | --- |
| Fonte final e snapshot enviado | Fonte `7e9d314c`, árvore `fa59eb9a`; snapshots e requests vinculados em `dispatch.json`. Deltas posteriores devem ser declarados. |
| Jornadas Linux e capturas | Primeira execução registrada, **8 passes / 7 falhas**; repetição da fonte corrigida pendente. |
| Tipos e guardrails pertinentes | Primeira fonte passou; nova qualificação da correção pendente. |
| Revisão visual técnica da nova fonte | **PENDING** — abrir PNGs, registrar paths/digests, achados e limitações. Não concede aceite visual. |
| Resultados negativos e repetições | Sete falhas preservadas acima, com duas causas concretas. A repetição se destina a essas correções e aos percursos que a matriz incompleta ainda não concluiu. |

Um workflow verde deve permanecer ligado à fonte e seleção que executou. O
fechamento técnico não altera **visual NOT_ACCEPTED**, **humanos 0/5 NOT_GRANTED**,
**C05 CLOSED**, **performance CLOSED/NOT_CERTIFIED** ou a meta de **2 s pendente
de aceite**.
