# Atlas — correções da revisão de cinco agentes

## Escopo autorizado

O usuário autorizou implementar todos os apontamentos da [revisão de cinco perfis](UX-AGENT-REVIEW.md). Esta rodada parte de `dev` em `db4b7894badbd705b116bf9501503e29cba9aacd` e integra as correções na branch `atlas-review-fixes`. Os cinco pareceres e a galeria original permanecem preservados; esta é uma rodada de implementação e qualificação posterior.

Os 36 apontamentos originais se sobrepõem em 15 grupos. A contagem de grupos não altera a contagem dos pareceres, sua severidade ou os resultados de T1/T2. A matriz de encerramento será vinculada às execuções Linux e às novas capturas do candidato efetivamente executado.

## Alterações

| Grupo | Resolução implementada | Verificação dirigida |
| --- | --- | --- |
| M01 — finalidade | Corrige dois fatos sintéticos classificados indevidamente como definição. O modelo continua selecionando somente definição admitida; ausência de finalidade tem mensagem e investigação de fonte. Autoridade ausente não invalida uma definição funcional legítima. | Model, inspector e captura do mapa/lista. |
| M02 — seção e implementação | Responsabilidades abre Código desta seção. Uma leitura limitada segue importações literais, JSX e chamada do adaptador no projeto selecionado, preservando texto e SHA-256. Renderer, adaptador e backend têm papéis distintos. Ausência/ambiguidade permanece lacuna. | Screen-data, nova screen-route e native-finding no corpus real isolado. |
| M03 — destino da ação | Projeto, alvo, agente fornecido, contagens de arquivos novos/substituições e revisão dos destinos ficam junto à decisão. Responsabilidades compara objeto em leitura e alvo do contexto, com ação explícita para mudar o alvo. Objeto inspecionado, escopo e prévia retida permanecem independentes. | Ownership write/flow, preparação e percursos nativos. |
| M04 — motivo e recuperação | Recusa conhecida apresenta motivo e primeiro detalhe visíveis, com tentativa posterior condicionada à revisão. Incerteza conserva reconciliação do mesmo intent. | Feedback, continuidade, race e activity-intent. |
| M05 — verbos de Memória | Ver prévia deste checkpoint e Ver prévia da memória atual descrevem a abertura da revisão; criação e início de sessão continuam ações posteriores. | Memory flow/navigation, histórico, inglês e teclado. |
| M06 — mapa e lista | Lista usa linhas comparáveis; nomes continuam visíveis nos níveis do mapa; seleção e identidades persistem. | Inspector e matriz de capturas. |
| M07 — leitura de fonte | Painel mais largo, código antes de metadados repetidos, fonte atual distinta da revisão registrada, identidades completas em disclosure acessível. | Inspector, relações de fatos, captura e native-finding. |
| M08 — metadados | Rótulos de confiança legíveis, caminhos/IDs completos por expansão/cópia, sem depender de hover; valores editáveis de impacto separados do resultado capturado. | Tipos, paletas, fonte/fato e teclado com ampliação CSS. |
| M09 — cobertura | Contagens do mapa, consulta, impacto e registro de telas qualificam o universo conhecido e as consequências de cobertura parcial. | Capturas e asserções próximas dos resultados. |
| M10 — primeira leitura | Filtros/estatísticas secundárias recolhidos, cabeçalho de Responsabilidades compacto, pergunta executada em disclosure, parada e ação de Memória antes dos detalhes. | Geometria e PNG inicial a 390×900 antes de ajustes de captura. |
| M11 — filtros vazios | Atividade diferencia ausência de correspondência e fonte vazia, mostra valores ativos e oferece Limpar filtros com retorno de foco. | Activity-intent em 390px. |
| M12 — idioma | Interface tipada EN/PT, troca real de idioma com persistência, rótulo de conteúdo original preservado sem inferir idioma. Tradução opcional exige modelo elegível, idioma e ação explícita. Usa sessão temporária própria e endpoint de texto sem ferramentas; saída separada conserva a origem e hash do texto enviado. Cancelamento, erro e mudança de contexto não substituem o original. | English, paridade, oito testes unitários de tradução e três percursos sintéticos com opt-in, identidade, elegibilidade, cancelamento, erro HTTP e retry. |
| M13 — vocabulário | Regras/orientação, explicações de checkpoint, prova e autoridade; códigos técnicos recuperáveis; nomes reais de agentes quando disponíveis. Chamadas retidas permanece separado da curadoria de fatos. | Revisão terminológica, tipos e estados EN/PT. |
| M14 — Atividade | Acesso direto em Memória e registros relacionados por agente/tarefa; relação por tarefa não afirma entrega de um checkpoint específico. | Memory-navigation e activity-intent. |
| M15 — teclado | Jornada somente por eventos de teclado após deep link inicial em 1440/claro e 390/escuro; navegação, agente, checkpoint, prévia, disclosures, Escape e foco de retorno. | Nova keyboard-review; ampliação CSS200% qualificada separadamente de zoom nativo. |

## Terminologia

Foram consultados novamente dois corpora mantidos: [VS Code pt-BR](https://github.com/microsoft/vscode-loc/blob/main/i18n/vscode-language-pack-pt-BR/translations/main.i18n.json), blob `3e4c746290abe00635cb6564ffdcb2dac53f7c7c`, e [Firefox pt-BR](https://github.com/mozilla-l10n/firefox-l10n/blob/main/pt-BR/browser/browser/browser.ftl), blob `0b21944084532cf6320ab01271ec081f124dbc47`. Eles sustentam o vocabulário de cópia, limpeza e prévia. A documentação [Microsoft Learn em pt-BR](https://learn.microsoft.com/pt-br/defender-office-365/submissions-admin) também confirma Limpar filtros.

As frases completas do Atlas são propostas editoriais orientadas pelo comportamento observado. Checkpoint permanece como empréstimo técnico acompanhado de explicação. `T0/T1/T2`, `ADVISORY`, IDs, caminhos, hashes e nomes de símbolos permanecem códigos de origem. Holds, no fluxo de Atividade, designa chamada de agente retida e não fato guardado. Não se declara revisão por falante nativo nem certificação de qualidade das traduções geradas.

## Tradução opcional

A capacidade usa os contratos existentes de avaliação de modelo, criação de sessão, geração de texto e arquivamento. A seleção precisa estar pronta no engine Orchestra e corresponder ao modelo e diretório solicitados. A sessão é nova, sem id/parent emprestado; `generate` recebe somente o texto composto exibido pelo componente e não grava mensagens. A criação executa os hooks de início de sessão configurados, conforme o comportamento normal do servidor. O arquivamento alcança somente a sessão criada pela tentativa e pode parar essa sessão; nenhum histórico do usuário é reutilizado ou apagado.

O SHA-256 da tradução corresponde aos bytes UTF-8 do texto enviado, separado do digest/CAS nativo. Nenhuma tradução é promovida a fato, memória, documento de responsabilidade ou prova. Os testes usam respostas sintéticas determinísticas: verificam integração, isolamento e estados de interface, sem declarar qualidade linguística ou disponibilidade de um provedor real.

## Qualificação e limites

**Estado deste checkpoint: candidato em qualificação.** Nenhum resultado novo é presumido por esta documentação. Os pedidos exatos e os resultados serão registrados em `evidence/ux-agent-fixes/` após a execução.

Testes, build, tipos e geração de paletas ocorrem exclusivamente em GitHub Actions Linux. A fonte de cada snapshot será registrada com seus runs, seleção real, contagens, artefatos e hashes. Testes sintéticos de produção e percursos nativos isolados terão proveniência separada. Uma captura enquadrada não substituirá a medição do quadro inicial.

O protocolo T1/T2 de quatro em cinco agentes por tarefa, sem orientação e em até 240s, não é medido pelos testes dirigidos. Os cinco pareceres anteriores continuam estáticos e seus resultados não são promovidos a sucesso interativo. Não há nova obrigação de reunir cinco humanos. O aceite visual permanece `USER_REJECTED / OPEN` e o global `NOT_GRANTED` até decisão real do responsável. C05 continua `CLOSED`; engenharia de desempenho permanece `CLOSED / NOT_CERTIFIED`, com a meta de 2s em `PENDING_ACCEPTANCE`. Esta rodada não é release, deploy nem validação do Desktop instalado.
