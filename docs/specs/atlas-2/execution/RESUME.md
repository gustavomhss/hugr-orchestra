# Atlas 2.0 — retomada da sessão pudim2

## Estado da retomada

A autorização explícita do usuário (**“autorizo sim”**) foi aplicada. As correções
foram publicadas na [PR #1784](https://github.com/gustavomhss/hugr-orchestra/pull/1784)
em `atlas-foundation`, preservando os avanços concorrentes. A fonte R4 qualificada
é `68db7c608257eb729f5e8d29a776049b50337115` (árvore
`fb9400ac898a198567f1bf801a360b117b19649f`). O ajuste posterior de visibilidade e
retorno de foco dos painéis `b0ae1b5407ef88c2fa731863d38321867bccbbe6` também foi
conciliado; requer qualificação própria junto da integração histórica abaixo.

### Comportamento concluído e evidência

| Verificação               | Resultado e alcance                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Atlas nativo              | R2: **4.583 testes PASS**, 595 arquivos, tipos e 13 guards; 17 skips e 3 todos mantidos.                                                                                        |
| Fronteira gerada e Client | Produtores oficiais determinísticos; gerações e hashes conferidos nas respectivas fontes.                                                                                       |
| Own e host                | C21: **14/14 PASS, 147 assertions**. Fechamento nativo dos auxiliares, persistência estável da prévia, gravação/releitura, admissão em Session e retry sem duplicação.          |
| Rotas e contexto          | R2: **19/19 PASS**. Links antigos e `experience=1` abrem a interface2 preservando IDs, filtros, histórico e alvo.                                                               |
| Migração                  | R1 contém a prova real de escrita UI2 → leitura na UI anterior → UI2. R2 prova a compatibilidade de URLs após retirar o renderer anterior; não reexecuta UI1.                   |
| Tipos R4                  | **3/3 PASS**: App/Lean, Schema/Core/App/SessionUI/UI e E2E.                                                                                                                     |
| Visual R4                 | **7/7 PASS**, 209 hashes de PNG conferidos e 13 imagens inspecionadas nesta rodada. As seis variantes preservam pergunta não salva após navegação SPA e retorno pelo histórico. |
| Desempenho R4             | **100 amostras aprovadas**: p95 de 1.750,129 ms na abertura, 85,475 ms na seleção e 43,207 ms no escopo em cache; limites 2.000/100/500 ms.                                     |

A interface passa a carregar em paralelo com o par nativo snapshot/review; esse
par continua publicado junto. As sete áreas ocultas são montadas na primeira
visita e mantêm seu estado depois. A validação usa o bundle de produção no
GitHub Actions/Linux. Nenhum teste foi executado localmente.

O desempenho é relativo ao corpus declarado de **133 fontes reais, 159 objetos e
991 relações**, Chromium 147, 1440×900, tema claro e movimento reduzido. A máquina R4 usa
Xeon Platinum 8573C; R2 e R3 usaram outras CPUs. A melhora não é atribuída
exclusivamente à otimização. R3 continua uma **falha histórica real**, com
p95 inicial de **2.114,093 ms**; nenhuma amostra foi excluída e nenhum limite
mudou. R4 não reteve trace de rede em PASS, portanto não se afirma o horário
observado do request antecipado. O recibo conserva marcas e Paints verificáveis.

### Trabalho em curso e aceite

A [auditoria de critérios](evidence/criteria-audit-r4.json) relaciona sete gates
e as doze jornadas às suas fontes. Os gates técnicos G01–G04, UX-TARGET e
MIG-WRITE têm suporte no perfil declarado; isso não encerra a campanha.

- **Impacto histórico:** integrar a orientação afetada e as sessões que receberam
  versões relevantes, previstas em PLAN §6/§19. A leitura usará pacotes de cada
  revisão e bytes capturados de recibos, sem reconstruir o passado a partir do
  HEAD atual. Comparações antigas permanecem legíveis e não ganham um histórico
  vazio fabricado. A integração nova ainda não está qualificada.
- **Checkout completo:** R2 e C22 sofreram shutdown do runner/SIGTERM/143 sem
  artefatos. A causa raiz não foi estabelecida; essas tentativas não fornecem
  p95, preservação do store ou confirmação de C05. R4 está executando o mesmo
  protocolo com marcos de preparação/indexação/auditoria para localizar qualquer
  interrupção. Não recebe certificação a partir do corpus menor.
- **UX-FIND:** continuam **zero sessões humanas**. Permanecem exatamente as cinco
  pessoas e duas tarefas previstas no contrato, com ao menos 4/5 sucessos por
  tarefa em até 240 s sem orientação. A preparação técnica de C05/corpus não é
  substituída por sucesso automatizado.

Os registros [R1](evidence/r1-qualification.json),[R2](evidence/r2-qualification.json),
[R3](evidence/r3-qualification.json) e [R4](evidence/r4-qualification.json) preservam
cada source/snapshot/request, falha, correção e limite. O console de conflito
intencional é identificado como esperado; “zero erros” refere-se apenas aos
inesperados. O contrato **AT2-R1**, os aceites da BASE e suas metas permanecem
inalterados. A PR continua draft, sem merge ou deploy de produção.

## Histórico recuperado

**Este é um corte histórico de recuperação de C16, não um checkpoint global da
branch atual.** Em `2026-12-01T05:06:28Z`, a leitura do checkout original mostrou
HEAD `0e5a82dfaf4359494a3432959be1cf1516ace5da` (C17), avançado pela sessão
original em paralelo. Os resíduos abaixo precisam ser reconciliados com esse
delta e seus recibos antes de novo despacho ou publicação. Os aceites e falhas
históricos continuam ligados às suas próprias revisões.

## Corte recuperado

Registro de recuperação em **1 de dezembro de 2026, 01:50 America/Sao_Paulo**
(`2026-12-01T04:50:19Z`). Este documento registra execução e pendências; não altera
o contrato **AT2-R1** de `5feb6851cada9e1a763cb6cb4c71c99bd8339391`.

| Identidade            | Estado verificado                                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Contrato              | [PR #1783](https://github.com/gustavomhss/hugr-orchestra/pull/1783), `atlas-contract-r1` → `dev`, aberta em rascunho              |
| Implementação         | [PR #1784](https://github.com/gustavomhss/hugr-orchestra/pull/1784), `atlas-foundation` → `atlas-contract-r1`, aberta em rascunho |
| Fonte publicada C16   | `c5a871372acacf1b842c9b6b9282e8a0c3f55d36`                                                                                        |
| Árvore C16            | `7d7ad2c2e013d3f6d0572e6b1d5f9d5a555ee0c5`                                                                                        |
| Fonte anterior C15    | `6bb71d3e9e2581167ff69a1ef61fd8e6c369065b`                                                                                        |
| BASE aceita           | Produto `68242195f8f411e70b02247a550315c215c4e6b7`; fechamento documental `63a39556ca5d54dc5a0f881853eb26b4d54dbc9f`              |
| Aceite visual de BASE | Produto `270aba42b96295e46b47143cc329df74ae242d7e`, CI `5e0ae3b734b22d54d3cf65960bf570f1e20d9df8`; 14 PNGs aceitos                |

O texto da PR #1784 ainda descrevia predominantemente a BASE. A fonte C16 já
contém a continuação dos seis outros épicos: consultas, persistência,
comparação, narrativas, conhecimento, operação, memória e integração do host.
Os estados `PENDING` e `IMPLEMENTED_AWAITING_REVIEW` nos JSONs dos WPs não foram
reconciliados com todos os resultados C11–C16. Eles não significam que esse
código ainda precise ser escrito.

Preservar os aceites de [BASE.md](BASE.md), [base-status.json](base-status.json)
e [evidence/qualification.json](evidence/qualification.json). Os workflows
históricos que falharam continuam falhos; uma requalificação dirigida é
registrada separadamente. Esta recuperação não reabre BASE nem mistura a
campanha com as frentes de auditoria geral, Lucy ou Genesis.

## Evidência reutilizável

Os links abaixo identificam execuções reais. PASS se restringe ao código,
ambiente e comportamento exercitados por cada execução. Um resultado sintético
de UI complementa um produtor nativo qualificado; não comprova por si só um
efeito nativo. Uma aprovação parcial de testes não muda a conclusão de um
workflow que falhou.

| Referência                                                                                                                                                                   | Fonte do produto                           | Resultado e alcance                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [C11 nativo](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46569556028)                                                                                         | `d40ac161ecf1ab6f14fd17b640a65e2a6f33730f` | Typecheck nativo, 13 guards e Vitest: 595 arquivos e 4.578 testes aprovados. Inclui manifestos, verificação, impacto, Own e escrita governada.                                                   |
| [C11 Core](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46569541747)                                                                                           | `d40ac161ecf1ab6f14fd17b640a65e2a6f33730f` | 24 testes em seis arquivos: artefatos, arquivos do host, memória, execução, consulta e dependências.                                                                                             |
| [C11 Client](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46569551241)                                                                                         | `d40ac161ecf1ab6f14fd17b640a65e2a6f33730f` | 27 testes: API e adaptadores Promise/Effect; não representa entrega positiva ao host.                                                                                                            |
| [C12 Core](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46572052743)                                                                                           | `037f3408f34b73ad388e6d1d9e152741bb4148e3` | 18 testes: artefatos imutáveis, leitor nativo após escrita, reconciliação de Session/SQLite e composição/cancelamento de consulta.                                                               |
| [C12 HTTP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46572056807)                                                                                           | `037f3408f34b73ad388e6d1d9e152741bb4148e3` | 11 cenários HTTP reais; inclui salvar proposta. Preparação e execução observam recusas, não entrega positiva.                                                                                    |
| [C13 App unit](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46574122615)                                                                                       | `bbbc814bb69f654e3c45e88bca857e606e624088` | 40 testes em sete arquivos: modelo, exploração, conhecimento, telas, intenção e navegação.                                                                                                       |
| [C13 App browser](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46574128309)                                                                                    | `bbbc814bb69f654e3c45e88bca857e606e624088` | 22 testes Happy DOM: diálogo, consultas, narrativa e recuperação do host. Não é uma execução Playwright.                                                                                         |
| C14 amplo nativo                                                                                                                                                             | `6179a01689a2d9c2292015a4ebab3fdb78986fc1` | 23 requisições Linux concluídas com sucesso: 18 Core, Server, Client, Schema, Protocol e Boundary. Recibo original `broad-c14-native-status.json` verifica árvore e requisição de cada snapshot. |
| C14 amplo App                                                                                                                                                                | `6179a01689a2d9c2292015a4ebab3fdb78986fc1` | Unit/transport: 2.529 PASS, uma expectativa de `eventId` falhou; browser-1: 248 PASS, três type gates falharam; browser-2 e browser-3: 287 e 282 PASS. Resíduos foram encaminhados a C15/C16.    |
| [C16 App unit](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577952956)                                                                                       | C16                                        | 18/18 PASS. Inclui os **quatro guias e 16 passos ligados ao catálogo nativo de arquivos reais**. Essa pendência anterior de NARRAR está demonstrada.                                             |
| [C16 Core](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577980147)                                                                                           | C16                                        | 13/13 PASS, 117 asserções. Preserva `proven/refuted/abstain` e comprova Own nativo → preparação → admissão exata em Session real, com `start:false`, sem duplicação.                             |
| [C16 Server](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577965478)                                                                                         | C16                                        | 48/48 PASS, incluindo os 11 cenários HTTP Atlas e a composição das extensões.                                                                                                                    |
| [C16 SDK](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577971945)                                                                                            | C16                                        | 4/4 PASS com roteador e handlers reais.                                                                                                                                                          |
| [C16 App browser](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577959386)                                                                                    | C16                                        | Workflow FAIL: oito testes PASS e dois type gates FAIL. Os quatro casos de decisão contra observação alterada, três casos de diálogo e o typecheck E2E passaram.                                 |
| [C16 layout](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577993513)                                                                                         | C16                                        | 1/1 PASS; artefato visual enviado. Mantém a comparação limitada atual/ELK; não mede p95 ou escala geral.                                                                                         |
| [C16 typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46578209295)                                                                                      | C16                                        | FAIL, 17 de 18 tarefas concluídas: `packages/core/test/atlas-query.test.ts:118`, TS2769 por nó possivelmente ausente.                                                                            |
| [C16 visual](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577987032)                                                                                         | C16                                        | `Run tests` ainda em andamento neste corte; nenhum aceite antecipado.                                                                                                                            |
| [C16 guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577851105) / [Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577851059) | C16                                        | Ambos concluídos com sucesso; não substituem qualificação funcional.                                                                                                                             |

Os snapshots de `test-ci` têm SHA próprio e acrescentam `.ci-run.json` à fonte
publicada. A consolidação final deve preservar a ligação entre SHA da fonte,
árvore, snapshot, requisição e resultado, sem atribuir imagens antigas ao
candidato posterior.

## Adendo de recuperação dos artefatos C16

Em `2026-12-01T04:57:18Z`, a revisão dos artefatos concluídos confirmou
**um cenário nativo PASS e seis sintéticos FAIL**. Os dois casos 1440 pararam
no nome acessível do seletor de agente do host; os quatro casos 1024/390
pararam na seleção cortada após lista → mapa. O resultado em andamento na
tabela acima permanece o registro do corte original.

Os manifestos preservam êxitos anteriores à falha. Em 1440 claro foram
observados exploração/fato/fonte/retorno, promoção com recibo misto,
consulta/plano/resultado/salvar, conflito de rótulo/reexecução ligada/fluxo e
impacto/witness/diff/fonte. Em 1440 escuro foram observados exploração,
consulta e impacto. Reaproveitar essas observações nos limites sintéticos
declarados; não voltar a tratá-las como inexistentes nem promover o workflow
inteiro a PASS.

A revisão independente leu os **90 PNGs em oito contact sheets** e **nove
imagens em tamanho integral**, com hashes e limites em
[evidence/c16-visual-review.json](evidence/c16-visual-review.json).
Encontrou um defeito adicional localizado: as três fontes distintas do
primeiro passo do percurso gerado da investigação apresentam botões iguais
“Abrir fonte”, sem identificação do destino. O critério é distinguir cada
referência no rótulo visível e no nome acessível, preservando a composição.
Nenhum novo defeito de hierarquia foi identificado nas outras oito imagens
ampliadas. Isso não aceita as variantes interrompidas, os estados posteriores
ou a campanha inteira.

Os quatro guias/16 passos já constam como PASS no recibo C16 App unit; não
permanecem como pendência de vinculação a fontes. A aceitação de execução das
operações narradas, o p95, a migração e AT2-UX-FIND conservam evidências e
estados próprios.

## Os sete épicos no ponto de retomada

| Épico      | O que já existe                                                                                                                                        | Resíduo objetivo                                                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BASE       | B01–B08 aceitos nos limites documentados.                                                                                                              | Nenhum novo gate de BASE.                                                                                                                                                                                                 |
| EXPLORAR   | Catálogo independente de fatos, mapa/lista, três níveis semânticos, pesquisa recursiva, relações e inspector; testes nativos e de modelo.              | Qualificar as jornadas e composição final em 1440/1024/390, inspecionar imagens e medir o orçamento contratado. Encontrabilidade humana permanece externa.                                                                |
| CONHECER   | Biblioteca, detalhe e origem dos fatos, ownership, revisão individual/lote e formulários governados; proteção de observação alterada já passou em C16. | Fechar tipos da integração, observar promoção parcial e revisar documento/tabela/formulário finais. Reutilizar as provas nativas de decisão e promoção.                                                                   |
| INVESTIGAR | Planejamento de consulta, leitura com manifesto, impacto por revisão, witnesses, artefatos imutáveis, rótulos com revisão e linhagem de reexecução.    | Fechar tipos Schema/wire, executar salvar/reabrir/conflito/reexecução/exportação e inspeção de impacto já escritas; registrar G01–G03 com as evidências existentes e complementares.                                      |
| NARRAR     | Mapa de telas, fluxos, quatro guias reais, mudança por intenção, proposta/código e aceites declarados.                                                 | Observar navegação de tela/fluxo e aceitar/salvar/reabrir proposta; revisar layout final. A vinculação dos quatro guias às fontes já passou.                                                                              |
| ORQUESTRAR | Revisão, memória, atividade, operação, descoberta, preview/publicação Own, entrega e recuperação idempotente.                                          | Observar o ciclo de UI do host e fechar a revisão da composição dos modos de retomada/publicação com produtores já qualificados; registrar G04/UX-TARGET. Admissão durável não deve ser rotulada como execução concluída. |
| CONCLUIR   | Inventário de 11 rotas/18 ações, V2 como entrada normal, leitura anterior de formatos preservada, provas Core de migração.                             | Qualificar retorno de UI após escrita, destino final do caminho legado coberto, acessibilidade e desempenho, recibo final da campanha e integração revisada com CI válido.                                                |

## As doze jornadas: preservar prova e completar apenas a lacuna

| Jornada                           | Prova já aproveitável                                                                                       | Complemento finito                                                                                                                                                                           |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Encontrar unidade e aprofundar | C13 unit; navegação e identidade nativas; C16 layout.                                                       | Confirmar a jornada mapa → fato → fonte → retorno nas capturas finais, incluindo 1024.                                                                                                       |
| 2. Entender ownership             | Own nativo em C11; documento/cobertura em BASE; C16 preparação/admissão.                                    | Revisão final do documento e da distinção entre preparar, materializar e entregar.                                                                                                           |
| 3. Investigar impacto             | `workspace-impact.test.ts`, dependências Core e modelo de apresentação qualificados.                        | Executar a jornada existente com intermediário oculto, witness e painel de cobertura.                                                                                                        |
| 4. Comparar mudança               | Comparação Git nativa, caminhos por lado e intenção declarada qualificados.                                 | Executar a jornada existente de removido/base, delta, diff e fonte histórica.                                                                                                                |
| 5. Consultar regra                | Consulta nativa com fato/fonte, Core, Client e HTTP; plano e salvar observados parcialmente em C13.         | Concluir a jornada de resposta/fonte e reabertura; conferir visualmente o primeiro quadro de resposta.                                                                                       |
| 6. Verificar afirmação            | Oráculo nativo e identidade C11; os três resultados preservados pelo adaptador Core em C16.                 | Compor o recibo de native → Core → transporte/UI existente; escrever teste adicional somente se a revisão identificar uma ligação sem prova ou defeito concreto.                             |
| 7. Revisar e ratificar            | Escritas governadas nativas C11; proteção de observação alterada e diálogo C16.                             | A extensão `promotionMixedReceipt` já escrita deve mostrar um admitido, um recusado e o motivo preservado.                                                                                   |
| 8. Partir de tela                 | Extrator lê registro real; validação de fonte/digest e persistência qualificadas.                           | Observar tela → componente/fonte e lacuna não suportada na jornada existente; encontrabilidade humana é separada.                                                                            |
| 9. Seguir fluxo                   | Quatro guias/16 passos reais C16; classificação e integridade C13.                                          | Observar pausa, inspeção e retorno/próximo no percurso de navegador já escrito.                                                                                                              |
| 10. Comparar código e proposta    | Integridade de narrativa Core, recusas e salvar proposta por HTTP.                                          | A extensão `proposalAcceptanceSave` já escrita deve comprovar fonte, ator, motivo, critério, salvar e reabrir sem alterar o original.                                                        |
| 11. Entregar e retomar contexto   | Own, arquivos, seleção de origem, Session/SQLite, reconciliação C11/C12 e preparação nativa → admissão C16. | Executar `hostOperationLifetime`; revisar a composição das modalidades com as provas nativas. Preservar `start:false` como admissão e separar materialização local de Git/publicação remota. |
| 12. Retomar investigação salva    | Imutabilidade, CAS, leitor nativo e linhagem C12/C13.                                                       | A extensão `queryArtifactLifecycle` já escrita deve confirmar conflito/reload/retry, execução ligada, JSON exportado, fluxo explicativo e retorno ao resultado anterior.                     |

As jornadas podem ser comprovadas pela composição de produtor nativo, contrato
Core/HTTP e consumidor UI. Não se exige uma nova suíte monolítica nem uma
matriz cartesiana por modalidade. O que importa é que a composição sustente
exatamente o efeito e a identidade anunciados.

## Resíduos executáveis

### RES-01 — tipos e integração do candidato

**Estado no corte: FAIL com diagnóstico localizado.** Corrigir e requalificar:

- Core: `test/atlas-query.test.ts:118` passa `catalog.nodes[0]` potencialmente
  ausente à expectativa tipada. O caso funcional já passou; falta preservar
  a precondição de presença na tipagem.
- App i18n: falta `orchestra.atlas.query.verifyScope` no registro pt-BR.
- Diálogo: ref de título `HTMLElement` precisa corresponder ao heading real.
- `flow-native.test.ts`: compatibilidade de snapshot nativo/wire e tipo do ID
  do passo; a prova comportamental dos quatro guias já passou.
- `proposal-workspace.tsx`: accessor permite `"" | Proposal`; os vários
  diagnósticos de propriedades derivam dessa união.
- `query-workspace.tsx`: resultado Schema pode conter `null` onde o modelo
  wire espera ausência, especialmente proveniência de fatos.
- `workspace.tsx`: manifesto readonly para consumidor mutável e duas chamadas
  a `FactReasoning` ainda fornecem props anteriores (`model`).

**Concluir quando:** typecheck completo aplicável e o grupo de tipos App
passarem no candidato corrigido. Não relaxar schemas, asserts ou gates para
admitir estruturas incompatíveis. Reexecutar apenas os testes necessários ao
delta até a qualificação final da campanha.

### RES-02 — jornadas de navegador e aceite visual

**Estado no corte: execução C16 em andamento, aceite visual PENDING.**
Recuperar primeiro o resultado e artefatos de C16. Corrigir falhas observadas
e reexecutar o recorte afetado. O spec já contém as extensões de promoção,
artefato/reexecução e proposta; não recriá-las.

**Concluir quando:** as jornadas acima tiverem observação válida, sem erro de
JavaScript inesperado, e uma revisão independente aceitar as referências
finais de mapa/inspector, documento, tabela, resposta e formulário. Preservar
as variantes já fixadas, com largura menor e dois temas. A avaliação deve
examinar legibilidade, densidade, hierarquia, alinhamento, corte de conteúdo,
ações visíveis, foco e retorno; aprovação de teste não aprova a imagem.

### RES-03 — migração e caminho legado

**Estado: formatos preservados em Core; fechamento de UI pendente.**
[MIGRATION.md](MIGRATION.md) já mapeia as 11 rotas e 18 ações. Os testes puros
preservam ID, escopo, origem, alvo, manifesto e operação entre links. O leitor
nativo e Session/SQLite após escrita já foram exercitados.

**Concluir quando:** houver observação do retorno à UI anterior após escrita
representativa, com dados/IDs preservados e sem duplicação, composta com os
recibos Core existentes; todos os destinos inventariados forem reconciliados;
e o caminho antigo coberto receber o destino final previsto em PLAN §17.
`experience=1` é uma compatibilidade temporária da prova, não um segundo
produto em desenvolvimento. Remover somente superfícies substituídas cuja
cobertura tenha sido comprovada; formulários compartilhados que continuam
autoritativos não são duplicação.

### RES-04 — acessibilidade e comportamento compartilhado

**Estado: evidência parcial válida; revisão final pendente.** A proteção de
rascunho/operação e retorno de foco do diálogo passou em C16. BASE e os specs
de navegador já exercitam seleção por teclado, Escape e retorno ao mapa.

**Concluir quando:** as superfícies finais de referência preservarem ordem
de leitura, nomes acessíveis, foco visível, contraste e redução de movimento;
ações não dependerem apenas de hover; e o fluxo essencial funcionar na
largura pequena. Reutilizar os componentes e cenários existentes, adicionando
prova somente para lacuna concreta da implementação final.

### RES-05 — desempenho contratado

**Estado: PENDING real.** O baseline existente mede enumeração/modelo nativo
em cinco amostras. As observações de captura incluem transporte e espera
Playwright. A comparação de layout mede uma projeção rasa. Nenhuma dessas
provas certifica os percentis de interação ou pintura.

**Concluir quando:** medir, no corpus indexado representativo acordado,
seleção local **p95 ≤100 ms**, escopo em cache **p95 ≤500 ms** e primeiro mapa
útil já indexado **p95 ≤2 s**. Instrumentação deve começar na interação e
terminar no estado útil/pintura definidos, registrar repetições, cache,
hardware, versões, tamanhos e limitações. Separar indexação de abertura.
Conservar progresso/cancelamento em operações prolongadas. As metas foram
fixadas em BASE e não serão recalibradas depois para converter falha em PASS.
Um corpus indisponível recebe impedimento explícito; não é substituído por
uma alegação de escala baseada somente em oito nós.

### RES-06 — recibos e vínculo de aceite

**Estado: consolidação pendente.** Publicar o recibo de continuação previsto
em `evidence/continuation-qualification.json`, atualizando os vínculos dos
WPs e de `campaign-status.json`. Incluir fonte, snapshot, comando/requisição,
corpus, ambiente, resultados, imagens/hashes, revisão e limites.

**Concluir quando:** G01–G04, UX-TARGET e MIG-WRITE apontarem a evidência
compatível e revisada; as doze jornadas e o inventário tiverem decisão
explícita; e a descrição da PR refletir o código realmente incluído. Manter
AT2-R1 imutável. Não promover automaticamente um antigo `PENDING` a PASS sem
examinar a evidência, nem tratar estado documental antigo como código ausente.

### RES-07 — integração final

**Estado: sem merge.** Reconciliar a base atual de `dev` e o encadeamento das
PRs #1783/#1784 depois de estabilizar o candidato. Reutilizar CI anterior
apenas quando a árvore e o escopo continuarem aplicáveis; executar os gates
finais exigidos pelo repositório e revisar o delta integrado.

**Concluir quando:** candidato e destino estiverem identificados, revisão
independente concluída, verificações aplicáveis verdes, conflitos resolvidos
e merge registrado. Esse fechamento não implica deploy nem troca do runtime
do dono. O aceite humano externo abaixo permanece identificado enquanto
não houver sua evidência.

## Gate externo separado: AT2-UX-FIND

O contrato exige **cinco sessões com pessoas** que não conheçam os caminhos
escolhidos, usando o corpus já fixado de seis objetos heterogêneos. São duas
tarefas sem caminho, ID ou unidade fornecidos: encontrar pela finalidade e
partir de uma tela até a implementação. Em cada tarefa, pelo menos quatro
das cinco pessoas devem encontrar objeto e evidência em até 240 segundos,
sem orientação. Registrar tempos, intervenções e confusões.

**Estado: PENDING_EXTERNAL_SESSIONS.** Revisão por agentes, automação,
screenshots ou conhecimento prévio do autor não substituem essa prova. A
ausência dessas sessões impede declarar o aceite integral contratado; não
impede concluir as correções, medições, revisões e documentação executáveis
acima. Nenhum pedido ao usuário deve interromper esse trabalho antes de
produzir um candidato concreto e revisável.

## Ordem de retomada e condição de parada

1. Corrigir RES-01 enquanto se recuperam C16 visual/layout e seus artefatos.
2. Fechar RES-02–RES-04 reaproveitando as jornadas e provas nativas existentes.
3. Produzir a medição que falta em RES-05; corrigir somente violações observadas.
4. Consolidar RES-06, validar o candidato integrado e concluir RES-07 conforme
   a autorização vigente. Registrar separadamente o gate humano externo.

Não há outra rodada aberta de planejamento geral. Ideias novas pertencem a
uma versão posterior. Reabrir um item aceito exige regressão, contradição ou
violação demonstrada de um critério AT2-R1. Quando os sete resíduos estiverem
resolvidos, o restante deve ser apenas a evidência externa identificada,
caso ela ainda não tenha sido produzida.
