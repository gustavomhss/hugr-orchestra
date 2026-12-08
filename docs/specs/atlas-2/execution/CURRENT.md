# Atlas 2.0 — estado atual R36 e redesenho Desktop

## Fechamento nativo final — 2026-12-07 BRT

**Qualificação funcional nativa concluída: 9/9** na [matriz 47950805426](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426),
fonte `6fd538bb559c0bbb832065f6e5af94dd8026b09c`, árvore `5396ad2ff353af1451ad6f1098348f252cb79a61` (PR #1930 integrada).
O [registro terminal](NATIVE-FINAL-QUALIFICATION.md) contém as identidades dos nove
instaladores, recibos auditados, negativos anteriores e limites de confiança.
Os quatro formatos macOS estão assinados; Windows x64 e ARM64 são de avaliação sem
assinatura, Linux funcional. Nenhum release foi publicado. A validação de performance
continua NOT_CERTIFIED, e a revisão não implica aceite global ou aprovação independente.
Os checkpoints abaixo permanecem históricos; não há etapa de entrega nativa pendente
nesta fonte. Este fechamento é documental e não exige reconstruir os instaladores.

## Checkpoint integrado — 2026-12-07

O produto Atlas 2.0 está integrado em `dev`. A
[qualificação integrada de jornadas](INTEGRATED-JOURNEYS-2026-12-07.md)
vincula a distribuição semântica do Mapa, o acabamento das superfícies e
os instaladores de avaliação às suas respectivas fontes e execuções.

Este é o ponto de retomada mais recente. Os campos de integração/aceite de
`campaign-status.json` e as seções de R36 em `RESUME.md` permanecem
registros históricos; não são autorização para repetir uma etapa já integrada.
O responsável aprovou visualmente a entrega de 05/12 e respondeu positivamente
à nova distribuição apresentada em 07/12, autorizando a continuidade.
Isso não é aceite global, certificação de desempenho ou autorização de release.
C05 e engenharia de desempenho continuam encerrados. A nova rodada integrada
não reabre essas frentes nem modifica a instalação do responsável.

## Continuidade de cebola — conhecimento e jornadas assistivas — 2026-12-06

O aceite visual da entrega Cartografia com leitor, as dez tentativas originais
T1/T2 (**4/5 em cada tarefa**) e seus limites permanecem nos registros abaixo.
A [jornada K1](UX-KNOWLEDGE-LIVE.md) concluiu **5/5 primeiras tentativas**, com
nove critérios por agente, e as correções de clareza entre fonte registrada e
arquivo atual, além de Biblioteca → Fatos, foram integradas pela
[PR #1889](https://github.com/gustavomhss/hugr-orchestra/pull/1889), em
`a046b53a1b6ddb56085bf7e16262dbfed2abaa99`.

O [marco de qualificação assistiva](UX-ASSISTIVE-LIVE.md) é a
[tentativa 14](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47697143435),
fonte `606a14716e4f3776fb63cb33c28b8ccfeedec679`, árvore
`bc54c4d4c589e471673c36bcb5eefec1b038ae0d`: **7/7 casos**, zero skip, zero flaky
e zero retry, com typecheck aprovado. Os dois zooms nativos, os dois espaçamentos,
movimento reduzido, Orca com 13 checkpoints e o percurso completo de toque passaram
nessa fonte. A Lista devolveu o foco ao mesmo arquivo; após retornar ao Mapa,
a pinça, a leitura ampliada e o fechamento também devolveram o foco ao mesmo
objeto, preservando câmera (−627, 127, 1) e escala nativa aproximada 1,28.

O [registro assistivo](UX-ASSISTIVE-LIVE.md) preserva as quatorze tentativas,
incluindo as falhas anteriores de retorno à Lista e ao Mapa. A tentativa 13
mediu o título completo visível e a borda do botão parcialmente fora do mapa;
a correção de 14 limita o retorno à origem real retida e legível, sem deslocar
a câmera manual. O gesto rápido com inércia mantém seu resultado negativo:
a modalidade qualificada é o pan deliberado com parada, seguido do primeiro toque.

A [PR #1891](https://github.com/gustavomhss/hugr-orchestra/pull/1891), branch
`atlas-assistive`, acompanha a integração e seu commit efetivo. O marco acima
identifica a fonte executada e conserva sua validade como registro após o fechamento;
ele não antecipa um merge. A preparação incorpora a evolução de `dev` para
`6044861b622c1e498309ef592e4ae5566dac98fe`, com somente três arquivos externos ao
Atlas (`site-task-proof.yml` e os dois arquivos de godfile da PR #1894).
Produto e instrumento Atlas permanecem idênticos ao marco 14. A execução do
fechamento e seus guards são acompanhados na PR, sem passe antecipado.

Esta retomada recupera o relatório local que ainda não estava publicado junto
à fonte executada; o histórico de cada tentativa permanece atribuído ao SHA
original. Os três estudos mantêm seus critérios e fontes. Não há nova exigência
de participantes humanos, reabertura de C05/performance, release, deploy ou
qualificação da instância Desktop instalada. O trabalho concorrente de
reorganização do repositório na PR #1893 tem escopo independente.

## Aceite visual e continuidade de usabilidade — 2026-12-05

Gustavo concedeu o **aceite visual da entrega Cartografia com leitor**:
“tem meu aceite visual. sim.” O [recibo de aceite](OWNER-VISUAL-ACCEPTANCE-2026-12-05.md)
vincula a decisão à galeria apresentada e ao merge do PR #1887 em
`016c813d989599aed0c8b3788b795072be6db878`.

O responsável distinguiu esse aceite da avaliação de usabilidade e autorizou
a próxima rodada de jornadas e correções com “Vamos em frente. Good work”.
Na [rodada viva por cinco agentes novos](UX-USABILITY-LIVE.md), as dez tentativas
originais foram concluídas e adjudicadas: **T1 = 4/5 e T2 = 4/5**, atingindo a
meta predefinida de objeto e evidência corretos em até 240 s, sem orientação.
Dois timeouts permanecem no resultado, com suas falhas de instrumento registradas.
A coleta revelou duas perdas de continuidade de leitura/foco; sua correção passou
na regressão nativa [47588170591](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47588170591),
com foco, mesmo acionador, detalhes, rolagem, Escape/Fechar e atualização real
com restauração verificados. Tipos aprovados; recibos e integração na
[PR #1888](https://github.com/gustavomhss/hugr-orchestra/pull/1888).
Os 56 casos técnicos e os cinco pareceres anteriores
conservam as fontes e os limites abaixo. As rejeições visuais nas seções
históricas descrevem o estado de suas respectivas rodadas.

## Implementação R1/R2 — Cartografia com leitor — 2026-12-05

As seis frentes do plano aprovado foram **implementadas e qualificadas** na
[PR #1887](https://github.com/gustavomhss/hugr-orchestra/pull/1887).
Comece pelo [registro de implementação](UX-EXPERIENCE-IMPLEMENTATION.md), que reúne o
comportamento entregue, os resultados e seus limites. A
[recuperação de k11k11](RECUPERACAO-K11K11-2026-12-05.md) registra a cadeia de
sessões, o ponto de parada e o fechamento. As seções abaixo preservam a cronologia.

| Frente aprovada | Estado técnico |
| --- | --- |
| A. Destinos, identidade e preparação | Implementada e qualificada |
| B. Leitor consistente e retorno | Implementada e qualificada |
| C. Câmera legível e composição | Implementada e qualificada |
| D. Busca, fontes e evidência | Implementada e qualificada |
| E. Responsabilidade, consulta e comparação | Implementada e qualificada, incluindo PC-01 |
| F. Acabamento e responsividade | Implementada e revisada nos recortes registrados |

**56/56 cenários únicos de UI**: mapa 23/23 e fluxos 21/21 na fonte
`fbda53ccbaa9fcb027e3f896c766ff9e426f5b82`; captura/coerência 12/12 na fonte
`255fbe129b7bb2d42b3861f805210ea00866fde0`. A última alteração é apenas de teste;
a produção é idêntica. Tipos aprovados. As 100 unidades e sete paletas conservam
a fonte 7, com delta de reutilização explícito. Cinco perfis de agentes têm
parecer final. Consulte a [qualificação](evidence/ux-implementation-2026-12-05/qualification.json).

A última pendência da sessão era a contagem obsoleta de 12 imagens no caso
nativo, que produz 16. A execução final exige os nomes exatos e passou integralmente.
A integração foi confirmada na PR acima em 5 de dezembro, às 18h02 de Brasília.
O aceite visual posterior está registrado no recibo acima; T1/T2, performance
e evidência assistiva mantêm seus limites.
Esta qualificação não equivale a release, deploy ou execução do Desktop instalado.

## Aprofundamento de experiência e direção visual R2 — 2026-12-05

O [estudo aprofundado](UX-DESIGN-DEPTH.md) e a
[especificação visual e de interação](UX-VISUAL-SPEC.md) elevam a régua do
retrabalho: investigação completa, hierarquia editorial, objetos legíveis,
leitor sólido, fonte pertinente e continuidade de foco/retorno.
**Estudo R2 concluído; implementação proposta e aceite visual ainda abertos.**

Três agentes revisaram código/baseline, experiência e sistema; dois outros
criticaram pessoalmente os três renders. Os pareceres completos estão no
[índice da rodada](evidence/ux-design-depth-2026-12-05/manifest.json).
São revisões de agentes e análise estática, sem nova medida de tarefa ou execução
de produto. A fonte permanece `4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`;
as capturas R1 foram reaproveitadas, com origem e hashes preservados.

A hipótese recomendada é **Cartografia com leitor**. Ficha de investigação e
Panorama com leitura inferior são alternativas estudadas, não três novos modos
a implementar. Os conceitos têm desvios registrados de topologia, conteúdo,
marca e dimensões: os PNGs têm 1586×992 apesar do pedido de 1440×900. Não constituem
capturas do produto, prova de dependências, ensaio controlado ou aceite visual.

O R2 explicita foco conforme a origem, histórico de varredura e navegação
semântica, alvo escolhido antes da prévia e conteúdo efetivo da preparação.
Ler uma afirmação não prova inclusão automática no contexto. A referência da
finalidade já existente no produto deve ser preservada; os renders a
simplificaram excessivamente. A fonte pertinente ganha precedência na próxima
anatomia do leitor.

O [plano R1](UX-NAVIGATION-PLAN.md) continua como sequência detalhada; o R2
acrescenta os contratos e agrupa o trabalho em leitura/continuidade,
composição/câmera e material/acabamento. Nenhuma recomendação foi marcada como
implementada. Aceite visual segue **USER_REJECTED / OPEN**, global
**NOT_GRANTED**; metas de tarefa e performance conservam seus estados.
Sem release ou deploy.


## Estudo de navegação e experiência — 2026-12-05

O [novo estudo](UX-NAVIGATION-STUDY.md) examina a fonte atual
`4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`, que integra o canvas do
[PR #1884](https://github.com/gustavomhss/hugr-orchestra/pull/1884).
**Estudo concluído; implementação das recomendações proposta, ainda aberta.**
Esta rodada acrescenta documentação e evidências, sem alterar o produto.

Cinco agentes distintos revisaram primeiro contato, arquitetura, acabamento e
acessibilidade, clareza de decisão e simplicidade para uso experiente. Os pareceres
usam capturas novas e código fixado. Não são cinco participantes humanos nem
execuções espontâneas e cronometradas de T1/T2; essas metas não recebem um novo passe.
Recrutamento humano não é um bloqueio acrescentado à preferência autorizada por agentes.

A [coleta principal](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47545637532)
passou 29 verificações existentes. A [coleta complementar](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47546185469)
concluiu dois percursos e 23 estados instrumentados, incluindo comportamentos
problemáticos; sua conclusão não significa aprovação de UX ou acessibilidade.
Foram confirmados destinos incorretos na palette, foco encoberto no painel móvel,
microações de aproximadamente 21 px e a ambiguidade entre alvo B e prévia A.

O [plano de seis incrementos](UX-NAVIGATION-PLAN.md) define destinos canônicos,
uma leitura consistente de objeto, câmera legível, busca e retorno de evidência,
tarefas de responsabilidade/impacto e acabamento. O
[índice desta rodada](evidence/ux-navigation-2026-12-05/manifest.json)
preserva fontes, hashes, observações, pareceres e limites.

Aceite visual permanece aberto e global não concedido. Não há nova certificação
de performance, validação do Desktop instalado, release ou deploy. As classificações
de rodadas anteriores abaixo continuam históricas, com suas amostras e limites.

## Map — novo retrabalho em 2026-12-05

O responsável pediu um retrabalho do mapa após rejeitar cortes, bugs e acabamento.
A [rodada de Map](MAP-REFINEMENT.md) parte do `dev` já integrado pelo PR #1881 e
está com implementação e **qualificação Linux concluídas** na fonte
`48d6e325d01eee0708061049aa24c161a3fdc1b0`. A integração é acompanhada no
[PR #1883](https://github.com/gustavomhss/hugr-orchestra/pull/1883).
Ela preserva a conclusão dos 36 achados anteriores e trata composição, navegação
e legibilidade do mapa em uma nova frente.

O [agregado da qualificação](evidence/map-refinement/qualification.json) cobre
**67 casos de UI** com atribuição explícita: **10 executados e aprovados em V6**,
**12 aprovados em V5 e reutilizados** e **45 aprovados em V3 e reutilizados**.
Não houve nova execução dos 67 casos na fonte final. V4 e V5 tiveram 21 aprovações
e uma falha em 22 casos; a falha de retorno ao escopo denso foi corrigida em V6,
cuja rodada de Map passou 10/10. O histórico negativo e os limites de reutilização
permanecem nos recibos.

Os tipos combinados de sete pacotes e os guards passaram na fonte V6. A rodada V4
de unidades, paletas e coletor passou **60 testes e 1.509 asserções**, com sete
arquivos gerados idênticos; seus resultados são reutilizados após as duas mudanças
de DOM, pois o CSS e os módulos de unidade permaneceram iguais. O aceite visual
do responsável continua **USER_REJECTED / OPEN**; as capturas e a revisão desta
rodada têm registros próprios e não concedem esse aceite.

## Correções dos cinco perfis — C3 → C6 evidências compiladas

O [registro da rodada](UX-AGENT-FIXES.md) preserva os 36 achados originais, seus 15 grupos e os cinco pareceres C3. A leitura C3 resultou em **24 resolvidos na amostra / 12 parcialmente resolvidos**. C5 ficou em **50/57 na UI**, com sete falhas, e não recebeu pareceres dos cinco perfis. C6 contém quatro caminhos adicionais sobre C5, incluindo a correção do foco do conector e três helpers/specs.

**COMPILAÇÃO CONCLUÍDA:** Os cinco autores classificaram **36/36 achados como resolvidos na amostra C6**. 4/4 seleções executadas em C6 com recibo de aprovação; 2/2 seleções reutilizadas de C5 com prova de igualdade; 5/5 pareceres C6 preservados. A [matriz comparativa](evidence/ux-agent-fixes/FINDINGS-MATRIX.md) e o [agregado portátil](evidence/ux-agent-fixes/qualification.json) distinguem execução, reaproveitamento e revisão estática informada.

T1/T2 permanecem **NOT_VERIFIABLE**, com sucesso e tempo individual **null**; mantém-se a meta de pelo menos 4/5 agentes por tarefa, objeto e evidência corretos, até 240s e sem orientação. O compilador não é um sexto perfil. Aceite visual **USER_REJECTED / OPEN**, global **NOT_GRANTED**, C05 **CLOSED**, desempenho **CLOSED / NOT_CERTIFIED** e meta de 2s **PENDING_ACCEPTANCE**. Sem release ou deploy.

## UX-FIND R2 — cinco perfis concluídos

Por instrução explícita do usuário, cinco agentes distintos com perfis diferentes
substituem a exigência anterior de cinco participantes humanos nesta rodada.
A [revisão AT2-UX-FIND-R2](UX-AGENT-REVIEW.md) está
**AGENT_REVIEW_COMPLETED: 5/5, COMPLETE_WITH_FINDINGS**. Os
[registros da avaliação](evidence/ux-agent-review/evaluation.json) e o
[manifesto da galeria](evidence/ux-agent-review/gallery-manifest.json) vinculam
os cinco pareceres às amostras efetivamente inspecionadas.

O uso de capturas estáticas foi a adaptação operacional desta execução, e não uma
aprovação, pelo usuário, das tarefas T1/T2 ou de uma mudança de suas metas técnicas.
A galeria preserva 57 PNGs originais; P01/P02/P03/P04/P05 inspecionaram
19/21/25/32/23 imagens, respectivamente. Os dez resultados individuais de T1/T2
são **NOT_VERIFIABLE_FROM_STATIC_SAMPLE**: tempo, taxa de sucesso e sucesso
interativo permanecem sem resultado observado. A revisão de legibilidade/teclado
não comprova navegação por teclado nem ordem de foco.

A meta técnica permanece aplicada aos cinco agentes: pelo menos quatro devem
demonstrar individualmente objeto e evidência corretos por tarefa em até 240 s,
sem orientação. A conclusão dos pareceres estáticos não satisfaz essa meta;
o resultado interativo permanece sem comprovação.

O [protocolo humano original](UX-FIND.md) e o corpus nativo permanecem no histórico,
com **0/5 humanos**. Reunir cinco pessoas deixa de ser bloqueio ativo; os achados
dos agentes ficam abertos em registro próprio. O aceite visual de Gustavo permanece
**USER_REJECTED / OPEN**, e o global **NOT_GRANTED**. C05 e performance conservam
seus estados e limites. As fontes de cada captura, incluindo a evidência nativa
anterior reutilizada explicitamente, permanecem identificadas no manifesto.

## Usabilidade U1–U5 — continuidade em 2026-12-04

O [PR #1879](https://github.com/gustavomhss/hugr-orchestra/pull/1879) contém a
fonte `e3b0050a2fa32ab67408840557eb6129f59c5253`, sobre o `dev` que já incorpora
os PRs #1877 e #1878. A [continuidade de usabilidade](UX-USABILITY-FOLLOWUP.md)
registra navegação compacta, agente e filtros em 390 px, acesso por teclado à
próxima ação de preparação, explicações de descarte, linguagem EN/PT e
breadcrumb com escopo e alvo distintos.

A composição final preserva também os dois commits paralelos de automação de
publicação do Omni, até `437d3efb8c59afb096697fde32c97ffec1814d35`.
O [recibo de composição](evidence/ux-usability/integration-composition.json)
registra os dois caminhos sem sobreposição com Atlas, a igualdade das árvores
compostas nas duas direções e os limites de reutilização da qualificação.
Os guards da composição e o merge efetivo são registrados no PR.

A nova qualificação Linux passou **46/46 jornadas de UI** e **16/16 testes
de paletas**. A primeira rodada passou 45/46 e revelou uma interação incorreta
entre o atalho e a altura ilimitada do painel móvel; a correção remove uma
regra de CSS e mantém a asserção que falhou. A geração final retornou sete
arquivos de paleta idênticos aos já publicados.

Os **2/2 percursos nativos de 1440 px** e o **teste combinado de tipos de sete
pacotes** passaram na fonte `02b894…`; o [recibo](evidence/ux-usability/qualification.json)
explica a reutilização após a única alteração de CSS móvel. Não se declara
nova execução dessas duas lanes na fonte final. Os guards da fonte passaram
78 regras sobre 32 caminhos, sem gate, aviso ou erro; Own foi **NO_OP**.
O PR registra os guards do head documental final e o resultado do merge.

A [inspeção visual](evidence/ux-usability/VISUAL-REVIEW.md) mantém a amostra,
as origens e seus limites separados dos testes. O aceite visual do responsável
continua **USER_REJECTED / OPEN**, humanos **0/5** e aceite global
**NOT_GRANTED**. C05 e engenharia de performance permanecem encerrados com
os limites anteriores. Esta rodada não valida o Desktop instalado nem
constitui release, deploy ou nova medição de performance.


## Histórico — refinamento de 2026-12-04 e qualificação consolidada

O [PR #1877](https://github.com/gustavomhss/hugr-orchestra/pull/1877) contém
a fonte de interface `4be7b70609c36b08948a16fb94bfd283a4f0dc1a`: orientação
de entrada, seleção e alvo, confiança dos fatos, Memória, Atividade,
Ownership e preparação. A [anatomia implementada](UX-IMPLEMENTATION.md)
descreve o incremento.

A qualificação final dessa fonte passou em GitHub Actions Linux:
**45/45 jornadas de UI**, **2/2 percursos nativos**, **tipos combinados de
sete pacotes** e **16/16 testes de paletas**. Os guards executaram 78 regras
sobre 114 caminhos, sem gate, aviso ou erro; Own foi **NO_OP**, sem prova
funcional adicional. O [índice de qualificação](evidence/ux-refinement/qualification.json)
liga o [recibo final](evidence/ux-refinement/QUALIFICATION-FINAL-ROUND.md)
à [primeira rodada preservada](evidence/ux-refinement/qualification.initial.json),
que teve 34 aprovações e 11 falhas. Não se declara suíte inteira do monorepo verde.

A retomada produziu uma [nova revisão visual](evidence/ux-refinement/NOVICE-REVIEW-RESUME.md)
sobre originais da fonte final e uma
[revisão adversarial de código](evidence/ux-refinement/PR-1877-ADVERSARIAL-REVIEW.md).
Esses registros têm escopo e limites próprios. A nova revisão não reconstrói
como original o parecer mencionado na sessão anterior que não foi localizado
publicado. A impressão inicial e as imagens selecionadas foram preservadas.

O `dev` avançou separadamente para `ba79d1dd7c6e0c1679305a336c81eeb6a0f4803a`
com a integração do Omni. A composição `aded2449d02785077eaac7a2505d7930157dc853`
preserva integralmente esse dev e o delta de 114 caminhos do Atlas. A
[prova de composição](evidence/ux-refinement/INTEGRATION-COMPOSITION.md)
registra as árvores, os guards e a qualificação nativa da composição.
Este documento é o checkpoint preparado para integração; o estado e o
recibo do [PR #1877](https://github.com/gustavomhss/hugr-orchestra/pull/1877)
registram o resultado do merge em dev e o SHA efetivamente integrado.

O aceite visual do responsável permanece **USER_REJECTED / OPEN**,
humanos **0/5** e aceite global **NOT_GRANTED**. A qualificação não valida
o Desktop instalado nem concede aceite humano. C05 e engenharia de
performance continuam encerrados com seus limites; não houve release,
deploy ou nova medição de performance nesta retomada.

## Histórico — integração anterior e diagnóstico em 2026-12-04


O [PR #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836) foi
integrado em `dev` no commit `a95594df5bf64622c873348ba9b71f038f0d888f`.
A árvore de `packages/app-shell` é idêntica à fonte `e3c461cf` qualificada
abaixo. A integração não constitui aceite visual.

O responsável rejeitou a qualidade de UI/UX: hierarquia insuficiente,
conteúdo solto e falta de organização e profundidade nos cards. O trabalho
visual permanece **USER_REJECTED / OPEN**. O passe anterior dos agentes é
limitado à contenção e às jornadas observadas; não certifica estética ou
facilidade de primeiro uso.

O [relatório de primeiro uso](UX-FIRST-USE.md) registra uma avaliação nova,
por agente sem histórico de implementação, a partir de 32 capturas
originais. A [direção do redesenho](UX-DESIGN-DIRECTION.md) transforma os
achados em mudanças delimitadas de composição e hierarquia. Esta rodada
entrega diagnóstico e direção; não altera a interface nem constitui uma
sessão humana ou teste interativo do Desktop.

Humanos **0/5**, aceite global **NOT_GRANTED**, C05 **CLOSED**, engenharia
de performance **CLOSED / NOT_CERTIFIED** e meta de 2 s
**PENDING_ACCEPTANCE** permanecem. A tentativa anterior em
`http://localhost:3000` retornou `ERR_CONNECTION_REFUSED`; isso comprova
apenas a indisponibilidade daquele endpoint, não o estado do Desktop
nativo instalado. Release e deploy não foram executados nesta rodada.

## Checkpoint técnico anterior à integração, em 2026-12-04

O trecho seguinte preserva o estado do fechamento técnico antes do merge;
as referências a draft e autorização pendente são históricas.

A [rodada de fechamento](UX-CLOSEOUT.md) qualifica a fonte `e3c461cf`:
**41/41 jornadas de UI**, **dois percursos UI → HttpApi nativos** e tipos de
sete pacotes passaram em GitHub Actions Linux. O incremento corrige a origem
de retomadas históricas, conclui o acabamento delimitado de leitura e acrescenta
provas de reinício normal de host isolado, troca de projeto/servidor e inglês
padrão. A inspeção direta de 20 capturas finais não encontrou defeito novo
no recorte revisado; isso não concede aceite visual do responsável.

O candidato já contém o `dev` observado em `ac4f726c`, o produto R36 e o
antigo HEAD de #1836. Os guards passaram também contra `dev`. O draft de
integração [#1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836)
foi atualizado por fast-forward para representar essa composição. Não houve
merge em `dev`, release ou deploy.

Faltam validação no Desktop instalado, aceite visual do responsável, as
sessões humanas previstas e autorização explícita de integração. A tentativa
atual no Desktop retornou `ERR_CONNECTION_REFUSED`; a instância foi preservada.
Humanos **0/5**, aceite global **NOT_GRANTED**, C05 **CLOSED**, engenharia de
performance **CLOSED / NOT_CERTIFIED** e meta de 2 s **PENDING_ACCEPTANCE**.
O [recibo atual](evidence/ux-closeout/qualification.json) distingue as fontes,
os resultados, a inspeção de agentes e os limites. O encerramento histórico
R36 abaixo permanece como registro de sua própria fonte.

## Encerramento histórico R36

Contrato **AT2-R1**. **Execução técnica R33–R36 encerrada em 2026-12-03.** Aceite da campanha **NOT_GRANTED**. Performance **NOT_CERTIFIED**. **RES-05 pendente de aceite**. **C05 CLOSED**. **AT2-UX-FIND 0/5**.

O encerramento cobre a campanha R33–R36 do [handoff](https://github.com/gustavomhss/hugr-orchestra/blob/95f9bffce8ede2c5958e160e67da0c76331e5485/docs/specs/atlas-2/execution/HANDOFF-CODEX-R36.md). O [checkpoint R35 imutável](https://github.com/gustavomhss/hugr-orchestra/blob/6520c28842e705d4909fa76c96a21d2831e941e5/docs/specs/atlas-2/execution/CURRENT.md) documenta o baseline de 306 observações e o histórico anterior.

## Funcional e integração

O [baseline Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191108603) reproduziu a publicação indevida do snapshot antigo durante troca de owner. [R36](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191108912) passou 17 testes, e os [tipos](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191109061) passaram. A composição acrescenta proteção para review indisponível, abortos, e trocas acionadas reentrantemente no início e fim de refresh. O [gate de UI](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47192823501) passou 41 testes unitários e quatro testes de Solid real.

Os três conflitos do [PR principal #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836) foram resolvidos na composição `7754950fd5cf523824c581afa77915756bd62f2d` contra `dev` em `d0ba856b5a3d6c467f1c5dc916cbd5906b746f25`. [Geração e paridade do boundary](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191514115), [Atlas quality](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191514565) e revisão independente passaram nesse delta. O [incremental #1858](https://github.com/gustavomhss/hugr-orchestra/pull/1858) foi incorporado por ancestralidade na branch do draft #1836. O GitHub confirmou o draft sem conflito contra esse `dev`.

## Medições encerradas

A [coleta curta R36](evidence/r36/performance/) passou em GitHub Actions Linux. As três amostras aquecidas mostram 932–950 ms de leitura nativa, incluindo 436–448 ms para captura fresca do índice. Os caches de índice e resposta acertaram em todas. A elegibilidade e a comparação da resposta custaram 275–306 ms por amostra. JSON.parse levou 39–48 ms e o modelo, 0,6 ms. O review assentou antes do snapshot.

Os deltas qualificados evitam recalcular o digest da testemunha Git após duas capturas frescas idênticas, simplificam a prova de arrays densos e eliminam uma construção duplicada do índice reverso de Ownership da mesma leitura. Os bytes gerados são vinculados ao produtor no [ledger R36](evidence/r36/). O perfil de Ownership fria é separado das metas do mapa, escopo em cache e seleção.

A qualificação funcional do produto `3244dda728aba49cdc33338450d74ed4404ea0ac` passou em Linux. Foram 45 testes de UI, 17 do Server com 580 asserções, tipos combinados, E2E de produção e Atlas quality. As revisões independentes cobriram a troca de owner, a composição, as provas imutáveis e os recibos. A branch do PR incluiu apenas documentação adicional depois da fonte qualificada.

A [coleta representativa R36](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47199861725) passou as três repetições, com 306 observações. O p95 primário de bitmap foi **3.459,1 ms** no mapa já indexado, **342,7 ms** no escopo em cache e **402,1 ms** na seleção. O escopo cumpriu 500 ms. Mapa e seleção ficaram acima de 2.000 e 100 ms. A revisão visual abriu os 16 representantes das 306 imagens, vinculadas por igualdade integral. O Event Timing da seleção ficou em 84–92 ms no p95 suplementar. A [comparação com R35](evidence/r36/performance/) preserva os limites de CPU, corpus e relógios.

## Decisão e pendências de aceite

| Item | Estado no encerramento |
| --- | --- |
| **RES-05 — desempenho** | Em 2026-12-03 o responsável encerrou novos ajustes e medições de desempenho nesta campanha. O primeiro mapa já indexado permanece com **meta de p95 de 2.000 ms pendente de aceite**. A seleção também está fora da meta primária de 100 ms. O escopo em cache está dentro dos 500 ms. Os limites, o protocolo e o resultado **NOT_CERTIFIED** seguem vigentes. |
| **RES-06 — documentação e evidências** | O [recibo de continuação](evidence/continuation-qualification.json), o [registro da campanha](campaign-status.json) e o [registro de retomada](RESUME.md) vinculam as fontes, os testes e seus limites. O [inventário das 12 jornadas, 11 rotas e 18 ações](evidence/r22-source-reuse-audit.json) preserva o escopo das provas históricas de navegador, migração e acessibilidade. |
| **AT2-UX-FIND — revisão R2** | **5/5 agentes; AGENT_REVIEW_COMPLETED / COMPLETE_WITH_FINDINGS**. A [revisão vigente](UX-AGENT-REVIEW.md) substitui a obrigação de reunir cinco humanos. O histórico humano permanece **0/5**; T1/T2 são **NOT_VERIFIABLE_FROM_STATIC_SAMPLE** nesta execução estática. Achados e aceite visual continuam abertos. |
| **RES-07 — integração** | [PR #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836) aberto em draft, com #1858 incorporado na branch do PR. Composição qualificada sobre `d0ba856b5a3d6c467f1c5dc916cbd5906b746f25`. A verificação estática contra o `dev` observado em `4a5ffc84410a08639fa39fb1b00f293790d53d3b` ficou sem conflito. A qualificação Linux se refere à composição registrada. Merge em dev, release e deploy permanecem pendentes de autorização explícita. |

A [comparação local do Explorador](https://github.com/gustavomhss/hugr-orchestra/tree/a21b32dd267b1a7c37ef1ef6e4cc32a68d3abe3f/docs/specs/atlas-2/execution/evidence/r36/map-local) foi preservada na branch `atlas-map-latency`. A mediana após a resposta caiu de 2.609,8 para 2.181,3 ms, com cinco dos seis pares melhores. O candidato local `8b3c24b9b15d64366b02c217539aca5f572b124a` ficou na branch experimental. A referência de aceite continua a coleta representativa do produto já qualificado em Linux.

## Continuidade do redesenho Desktop

A [retomada das jornadas](ASTRA-DESKTOP-CONTINUATION.md) parte do handoff
`8f3d8c2499af7cd9537a062a05cd9a7a0887f105` em `atlas-ux-redesign`. Ela registra
a reconciliação dos três runs anteriores, os conflitos de origem e autoridade,
o bloqueio concreto de acesso ao Desktop atual e a qualificação própria do
incremento. O encerramento R36, C05 fechado e os critérios de aceite acima
permanecem. A nova fonte não herda automaticamente os passes de R36.

A [rodada de coerência de uso](UX-COHERENCE-CONTINUATION.md) continua a partir
de `650fe870`, com foco em Memória, Ownership, identidade das leituras e
recuperação explícita. O responsável mantém o acabamento visual rejeitado e
prioriza o funcionamento dos percursos. A qualificação desta rodada tem
fonte e recibos próprios; não altera os encerramentos nem o aceite humano.

A [continuidade da evidência à ação](UX-EVIDENCE-ACTION.md) parte de `557a1e89`.
Ela reproduz sete falhas em novos cenários sobre o produto anterior e corrige
busca e origem de Memória, ações de Ownership, relações de Fatos e fechamento/
descarte de preparação. Fonte, execução, imagens e limites têm recibos próprios
no PR #1869: **22/22 jornadas**, tipos de sete pacotes e guards aprovados na
fonte `3b3662eb`. Foram inspecionados 12 PNGs, incluindo dois diagnósticos do
baseline. A nomenclatura genérica da prévia Own ficou registrada como pendência
semântica; a qualificação permanece separada de uso humano e do aceite visual.

A [rodada de arquivos locais de Ownership](UX-OWNERSHIP-FILES.md) parte de
`740bcf88` e resolve essa pendência na fonte `96897fba`: entrada, título,
etapas e recibos distinguem gravação local, publicação e entrega. O baseline
reproduziu três falhas; a composição corrigida passou **25/25 jornadas**,
tipos de sete pacotes e um teste de materialização nativa isolada, com 30
asserções e nove spawns efetivos. O PR #1870 conserva fontes e recibos
separados para UI com fixture, corpus de leitura e backend nativo. A tentativa
de acesso pelo navegador retornou `ERR_CONNECTION_REFUSED` em
`http://localhost:3000`; não houve nova jornada no Desktop instalado. Visual
**NOT_ACCEPTED**, humanos **0/5**, C05 e performance mantêm seus estados.

A [continuidade da execução e integração nativa](UX-EXECUTION-CONTINUITY.md)
parte de `51b4ca99` e qualifica o produto `1ab5f4e3`. Seis falhas de UX foram
reproduzidas em baselines próprios: foco/rolagem ao executar, recuperação de
uma admissão recusada, instruções contraditórias em contexto e retomada
incertos, aviso fora do viewport e navegação por resposta tardia de um
workspace descartado. A composição final passou **32/32 jornadas** (31 com
fixture sintética e uma leitura nativa sobre corpus derivado), **uma jornada
UI → HttpApi nativa isolada** e tipos de sete pacotes. A prova nativa gravou
três arquivos uma única vez, recuperou o recibo em novo contexto de navegador
e preservou uma edição posterior; não certifica reinício do host. O PR #1871
preserva negativos de produto e da prova, fontes intermediárias, capturas e
uma errata explícita de classificação do corpus. Permanece dívida visual de
espaçamento em Atividade; acabamento **NOT_ACCEPTED**, uso humano **0/5** e
nenhuma nova jornada no Desktop instalado. C05 e performance continuam
encerrados, com a meta de 2 s pendente de aceite.



