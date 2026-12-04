# Atlas 2.0 — continuidade das jornadas Desktop

Retomada de 3 de dezembro de 2026, horário de Brasília, a partir de
`8f3d8c2499af7cd9537a062a05cd9a7a0887f105` na branch `atlas-ux-redesign`.
O [handoff imutável](https://github.com/gustavomhss/hugr-orchestra/blob/8f3d8c2499af7cd9537a062a05cd9a7a0887f105/docs/specs/atlas-2/execution/HANDOFF-ASTRA-DESKTOP.md)
foi lido integralmente antes das edições. Os horários dos recibos são UTC.

## Escopo e estado

O percurso de uso orienta este incremento: Biblioteca → observação → trecho →
retorno; agente → memória do projeto ou por tarefa → checkpoint; Fatos e
Ownership com autoridade e origem explícitas. O diário permanece em Atividade.

A implementação foi preparada em worktrees isolados. Testes, builds e tipos
ficam exclusivamente no GitHub Actions Linux. O Desktop instalado não foi
alterado, reiniciado ou atualizado. C05 permanece **CLOSED**, a avaliação humana
**0/5**, o aceite **NOT_GRANTED** e performance **NOT_CERTIFIED**. A meta de
2 s permanece pendente de aceite; não há nova frente de performance.

## Reconciliação e resultados negativos anteriores

O [recibo do baseline](evidence/desktop-journeys/ci-baseline.json) conserva
SHAs, pais, refs, jobs, artefatos e limites da inspeção:

| Fonte | Resultado observado |
| --- | --- |
| `atlas-ux-redesign` | HEAD `8f3d8c2499af7cd9537a062a05cd9a7a0887f105`; último produto `bac4b36322d684e22dcd742b322583d129d20f1e`. |
| #1836 / #1858 | #1836 aberto em draft, HEAD `b612c570fe8fd4127f2d81c2f6334eefd5a0313d`; #1858 incorporado à branch `atlas-integration-r32`, sem merge desta retomada em `dev`. |
| [47239059521](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47239059521) | 6 falhas e 3 passes. A asserção da navegação secundária omitia a Biblioteca existente naquela fonte. |
| [47240171036](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47240171036) | 6 falhas e 3 passes. A asserção ainda esperava o mapa na barra secundária, após ele virar destino principal. |
| [47242045645](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47242045645) | Localizado para `d193ecb3c4ba7e37d1590cdc345572087bde58fd`; falhou na coleta Playwright antes dos testes. O envio anterior não foi repetido. |

A fixture do último run omitia `scope`, obrigatório e anulável, no registro do
diário. A correção acrescenta `scope: null`. Essa omissão é uma explicação
estática para a falha de coleta, não uma mensagem extraída do log: o workflow
não conservou o JSON de stdout da seleção que falhou. Os passes antigos de
Genesis e corpus nativo isolado não qualificam automaticamente a nova fonte.

## Conflitos tratados

| Jornada | Conflito | Correção implementada |
| --- | --- | --- |
| Biblioteca com projeção indisponível | A leitura Genesis era condicionada ao sucesso do snapshot de Fatos; a indisponibilidade de uma fonte bloqueava outra fonte independente. | Genesis conserva seu ciclo de leitura e retry. Biblioteca continua acessível sem catálogo; Fatos conserva sua própria falha, sem inferir zero fatos. |
| Lista → detalhe do fato | A lista compartilhada classificava tier ausente como governante, enquanto o detalhe informava autoridade ausente. | Uma classificação comum conserva candidato, substituído, STALE, T0/T1/T2 e autoridade não registrada. A origem da evidência permanece inspecionável. |
| Checkpoint → preparação → outra origem | A mudança de agente, tarefa ou checkpoint podia conservar `resumeMember`, `resumeEvent`, sessão e painel da origem anterior. | Somente preparações de retomada perdem o vínculo quando muda a origem. Aba, escopo e alvo da investigação permanecem; drafts e recibos do host não são excluídos. |
| Navegação capturada | A suíte ainda pressupunha a estrutura anterior e a barra de investigação em todas as telas. | Asserções distinguem destinos principais e investigações secundárias, mantendo foco, geometria e identidade. |

Hipótese descartada na revisão: clicar diretamente na mesma tarefa enquanto o
detalhe do checkpoint está aberto. A interface monta a lista ou o detalhe, e
esse botão não existe no segundo estado. A regressão cobre o percurso real
**Voltar → lista → reabrir tarefa**, sem atribuir um defeito a um caminho inacessível.

## Limite concreto do acesso Desktop

O Chrome conectado expôs `http://127.0.0.1:61274/?baseline`, uma prévia do mapa
sem Biblioteca, Memória e a navegação deste candidato. Sua fonte não estava
vinculada ao HEAD retomado. A entrada web documentada em `packages/app-shell/AGENTS.md`,
`http://localhost:3000`, retornou **net::ERR_CONNECTION_REFUSED**. A ferramenta
expõe abas do Chrome, não a janela Electron do Desktop instalado.

Foi feita inspeção de leitura, sem iniciar servidores, instalar versões ou
alterar a instância do responsável. Esse acesso não comprova as jornadas
Desktop da fonte atual. As frentes de implementação e qualificação Linux
prosseguem independentemente desse bloqueio.

## Proveniência da comprovação

| Classe | Alcance desta retomada |
| --- | --- |
| Fixture sintética | As seis variantes de jornadas passaram em 1440, 1024 e 390 px, nos temas claro e escuro. Foram capturadas 273 imagens; 20 receberam inspeção visual técnica. Os quatro casos Genesis passaram na segunda rodada; a falha inicial dos dois casos novos permanece registrada. |
| Corpus nativo isolado | Um caso passou usando 11 arquivos derivados do checkout do CI, `openSurface` e transporte HTTP real. Produziu 12 capturas e dois painéis. A autoridade T2 é declarada para o teste, `productionStore: false` e a verificação de Ownership não foi realizada. Isso comprova esse corpus controlado; não comprova publicação, entrega a agente ou o acervo operacional do responsável. |
| Acervo arquivado | A evidência anterior de 190 documentos e 2.178 observações, geração `4ae2d113b614db64c9c2c4bcd5ed40cd021ea7ca06aaf885b6fa315af5bee6cc`, permanece histórica. Não houve novo replay nesta retomada. |
| Dados ao vivo | Nenhuma nova comprovação de Genesis, projeção Fatos ou briefing Ownership do Desktop atual. A prévia antiga do mapa não fornece esse vínculo. |
| Uso humano | Nenhuma sessão realizada, nenhum convite enviado e nenhum aceite inferido. UX-FIND continua 0/5. |

## Qualificação do candidato

A fonte de produto é
[`b6b304b1f9665be79c1e44f31a816ecdee5dcd8a`](https://github.com/gustavomhss/hugr-orchestra/commit/b6b304b1f9665be79c1e44f31a816ecdee5dcd8a),
árvore `9c8bb498f7fb3946ca23f62cf184b1b20e806117`, descendente direto do
handoff. A fonte seguinte,
[`50c660e5e34c9a22abbd35a32fc3ce3f1b04a5c4`](https://github.com/gustavomhss/hugr-orchestra/commit/50c660e5e34c9a22abbd35a32fc3ce3f1b04a5c4),
muda exclusivamente o spec Genesis: seis adições e cinco remoções para
delimitar a região dos alertas. O produto, a suíte de capturas e o teste de
autoridade são idênticos entre essas duas fontes.

| Gate | Fonte / snapshot executado | Resultado |
| --- | --- | --- |
| [Jornadas — rodada 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245401859) | `b6b304b1` / `7d76a45f` | **FAIL: 9 passes, 2 falhas**, sem skip, retry ou flaky. Os sete casos da suíte de capturas passaram: seis variantes sintéticas e um corpus nativo isolado. Os dois casos Genesis anteriores passaram; os dois novos interromperam na asserção de alerta. |
| [Genesis — rodada 2](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247033633) | `50c660e5` / `bd956c97` | **PASS: 4 testes**, sem skip, retry ou flaky. Os cenários 503 e 501 completaram leitura, origem da evidência, retorno com foco e consulta, distinção de falhas de Fatos, indisponibilidade e recuperação próprias do Genesis. |
| [Autoridade](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245405557) | `b6b304b1` / `53c8a1f7` | **PASS: 6 testes, 35 asserções**. O controle Omni não é instrumentado para esta seleção unitária; não há certificação Omni. |
| [Tipos](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245407717) | `b6b304b1` / `36a541ee` | **PASS** no teste combinado de Schema, Core, Client, Server, app-shell, session-ui e ui, incluindo os tipos E2E. Controle Omni: `not applicable`, com nonce correspondente; não comprova spawn Omni. |
| [Guardrails da fonte seguinte](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246887925) | `50c660e5`, base `atlas-ux-redesign` em `8f3d8c24` | **PASS: 78 regras, 15 caminhos, zero achados e erros**. Não é qualificação contra `dev`. |
| [Own guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246887827) | `50c660e5` | Workflow bem-sucedido, **no-op**: nenhum caminho ancorado em Own foi alterado. Não representa nova verificação de snapshot Ownership. |

### Falha preservada e repetição delimitada

Os traces da rodada 1 mostram um único `<div role="alert">` vazio, pertencente
à região global de notificações, fora de `main.atw-main`. A asserção nova
contava esse elemento; não foi encontrado texto de falha da projeção vazando
para a Biblioteca. O ajuste delimita os alertas ao conteúdo, sem remover a
região acessível de notificações nem enfraquecer a distinção entre as falhas
de Genesis e Fatos.

Na primeira rodada, as etapas posteriores a essa asserção nos cenários 503 e
501 **não foram executadas**. Elas foram aprovadas na rodada 2. A composição
tem **11 casos de jornada distintos**: sete casos da suíte de capturas da
primeira rodada e quatro Genesis da segunda. Somar 9 + 4 contaria duas vezes
os dois casos Genesis anteriores. A primeira rodada continua registrada como
falha; tipos e autoridade foram executados sobre `b6b304b1`, não novamente
sobre `50c660e5`.

Durante o acompanhamento, a API e a interface ainda mostraram o job em
execução/“Starting job”, com logs parciais indisponíveis. A conclusão recebida
depois confirmou sucesso; os logs finais registram os quatro testes. Essa
defasagem de observação não é classificada como falha do produto ou diagnóstico
de infraestrutura. O run não foi cancelado nem repetido.

### Recibos e alcance da execução

Os [recibos de qualificação](evidence/desktop-journeys/qualification.json) e
o [detalhamento Linux](evidence/desktop-journeys/linux-ci.json) conservam
fonte, árvore, snapshot, request, run, jobs, artefatos, resultados e limites.
O [recibo Genesis](evidence/desktop-journeys/genesis-retest.json) preserva a
proveniência sintética, geração, digest, origem HTTP e diretório dos dois
cenários 501/503 extraídos dos anexos da rodada aprovada.
A ausência local de Bun e autenticação do `gh` impediu usar diretamente o
launcher. O transporte pelo conector preservou seu contrato: árvore Git exata
conferida por SHA, único delta `.ci-run.json`, pai fixado, workflow
`test-ci.yml` intacto, ref `ci-run-linux-*`, seleção verificada pelo workflow
e acompanhamento pelo par SHA/ref. Nenhum teste, build ou typecheck foi
executado localmente.

O Playwright executou em Linux, Chromium, um worker, sem retries, com build
web de produção recém-gerado. Esse build usa o app-shell, mas **não é um build
do pacote Desktop nem uma sessão na instância instalada**. Os manifests das
seis variantes registram zero violações geométricas e zero endpoints
inesperados. Há um erro de console deliberado no cenário de conflito de
renomeação da investigação; ele corresponde ao esperado pela suíte.

O [PR #1867](https://github.com/gustavomhss/hugr-orchestra/pull/1867) tem base
`atlas-ux-redesign`. Os recibos distinguem a fonte testada do fechamento
documental posterior. Merge em `dev`, release, deploy e ativação de produção
continuam fora desta execução.

## Revisão visual e trabalho restante

A [amostra visual](evidence/desktop-journeys/visual-review.json) contém os
paths no artefato e SHA-256 de 20 PNGs inspecionados: Fatos com autoridade
ausente, checkpoint, troca de agente, Ownership e Atividade, em 1440 e 390 px,
nos dois temas. Não foi observado defeito visual bloqueante nessa amostra.
Ela não concede aceite de usabilidade, acessibilidade ou desempenho.

| Observação | Evidência e consequência | Próximo passo |
| --- | --- | --- |
| VM-01 — densidade da Memória em 390 px | Agentes, abas e histórico com caminhos longos ocupam a primeira dobra; o conteúdo do checkpoint fica abaixo dela. Não foi observado corte horizontal. | Avaliar a prioridade do conteúdo selecionado e a densidade do histórico em uso de viewport estreito, mantendo a origem completa acessível. |
| VM-02 — identidade do arquivo em Ownership em 390 px | O seletor exibe o prefixo do caminho e corta o basename `atlas-route.ts`. Declaração e política seguem separadas e com origem legível. | Conferir o percurso de escolha do arquivo e expor seu nome final com caminho completo legível. O seletor aberto não foi inspecionado nesta amostra. |

Essas observações não foram comparadas a um baseline visual anterior, portanto
não são classificadas como regressões. As imagens de Atividade mostram os
comprovantes; o diário fica fora da amostra estática da primeira dobra. Sua
presença em Atividade e ausência em Memória foram verificadas pelas asserções
das seis jornadas sintéticas, não inferidas das imagens.

O artefato da primeira rodada tem SHA-256
`a30167b970318cac8b0dd713f6e97ee115f44a3e769135eddced6a2ff774bee2`
e expira em **11 de dezembro de 2026, 01:46:17 UTC**. A branch preserva os
resultados, identidades e hashes; os PNGs permanecem no artefato temporário do
GitHub Actions. A qualificação da instância Desktop atual e as sessões humanas
permanecem pendentes. Esse limite não reabre C05 nem a frente de performance.
