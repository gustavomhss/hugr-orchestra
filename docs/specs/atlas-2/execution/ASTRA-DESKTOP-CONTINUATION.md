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

| Jornada | Conflito | Correção preparada |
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
| Fixture sintética | Regressões determinísticas preparadas para as transições, os rótulos e a independência das fontes. O resultado Linux deve ser vinculado ao SHA efetivamente executado. |
| Corpus nativo isolado | O spec existente cria um projeto controlado no CI e usa leitores nativos. Isso comprova esse corpus e não o acervo operacional do responsável. |
| Acervo arquivado | A evidência anterior de 190 documentos e 2.178 observações, geração `4ae2d113b614db64c9c2c4bcd5ed40cd021ea7ca06aaf885b6fa315af5bee6cc`, permanece histórica. Não houve novo replay nesta retomada. |
| Dados ao vivo | Nenhuma nova comprovação de Genesis, projeção Fatos ou briefing Ownership do Desktop atual. A prévia antiga do mapa não fornece esse vínculo. |
| Uso humano | Nenhuma sessão realizada, nenhum convite enviado e nenhum aceite inferido. UX-FIND continua 0/5. |

## Qualificação do candidato

Em preparação. Os recibos finais devem registrar fonte, árvore, snapshot,
request, run, jobs, artefatos, resultados e limitações. A ausência local de Bun
e autenticação do `gh` impede usar diretamente o launcher. A alternativa
preserva seu contrato: árvore Git exata, único delta `.ci-run.json`, pai fixado,
workflow `test-ci.yml` intacto, ref `ci-run-linux-*`, seleção verificada pelo
workflow e acompanhamento pelo par SHA/ref. Nenhum teste é executado localmente.

O guardrail do incremento usa um PR empilhado com base `atlas-ux-redesign`.
Essa base será registrada explicitamente; não representa qualificação da
integração com `dev`. Merge em `dev`, release, deploy e ativação de produção
continuam fora desta execução.
