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

**Compilação documental concluída.** Esta compilação preserva os 36 achados, os 15 grupos primários, os pareceres originais C3 e o histórico negativo. A comparação final é **C3 → C6**, pelos mesmos cinco autores. Nenhum parecer C5 foi realizado. Os cinco autores classificaram os **36 achados como RESOLVED_IN_SAMPLE em C6**, sem novos resíduos registrados. A classificação cobre a amostra e não concede aceite global.

### C3 preservado

A fonte `55e204e7d6107d675be3dc1f7ddd941f99bcd167` passou 55/55 casos UI, 3/3 percursos nativos e tipos combinados de sete pacotes. A seleção unitária de 43 casos passou em C4 `fcf1121cb17af562aafd00aa9a331d5663cd1dc8`, com correção exclusiva do harness. Paletas passaram 16/16 e o coletor 1/1, com 12 entradas e sete saídas registradas. Os [recibos e vínculos](evidence/ux-agent-fixes/qualification.json) conservam as fontes, snapshots, runs, artifacts e hashes distintos.

Os cinco perfis fizeram uma leitura estática informada: **24 RESOLVED_IN_SAMPLE / 12 PARTIALLY_RESOLVED**. O resultado permanece na [matriz comparativa](evidence/ux-agent-fixes/FINDINGS-MATRIX.md) e nos [pareceres C3](evidence/ux-agent-fixes/reviews/c3/summary.json). Os 12 resíduos orientaram C5; aprovação automatizada não os converteu em resolvidos.

### C5: etapa falha preservada, sem revisão dos perfis

Fonte `2ce994f4ef27cf4924e67df0c6d595f580ffa749`, árvore `0df08a5b9a26f0c51944487bf1465027b5e422d4`, 35 caminhos verificados. A UI executou **57 casos: 50 pass / 7 fail**, sem skips, flaky ou retries. Os outros cinco recibos passaram. O [suplemento negativo C5](evidence/ux-agent-fixes/negative-history.c5.json) preserva a tentativa e a prova original: duas falhas reais de foco do conector do mapa em 1440 light/dark, quatro divergências do contrato do helper de relação em 1024/390 light/dark e uma expectativa antiga do disclosure de origem de Memória. Essa classificação reproduz o diagnóstico registrado; o compilador não executou o produto.

| Seleção | Estado | Fonte da execução | Resultado registrado | Run |
| --- | --- | --- | --- | --- |
| ui | FAIL | C5 | 50 pass / 7 fail | [47467879136](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467879136) |
| native | PASS | C5 | 3 pass / 0 fail | [47467885425](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467885425) |
| types | PASS | C5 | 1 pass / 0 fail; 7 pacotes, tipos E2E incluídos; 2 casos filtrados; 96.93s | [47467890727](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467890727) |
| unit | PASS | C5 | 43 pass / 0 fail; 5 arquivos, 1408 expect; 685.00ms | [47467897508](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467897508) |
| palette | PASS | C5 | 16 pass / 0 fail; 579.00ms | [47467910733](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467910733) |
| collector | PASS | C5 | 1 pass / 0 fail; 12 entradas e 7 saídas; 290.00ms | [47467903938](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467903938) |

O ajuste posterior do helper de Impacto foi identificado por leitura estática e **não é uma oitava falha executada**. C5 não é reclassificado como verde após C6 e não possui pareceres P01–P05.

### C6: fonte final e evidência recebida

Fonte `168e818b7be9ce0ecef67f03d2bfde4b3f498956`, árvore `5becbddbed0fcb0fc1527e2fbf898f375cd2e4f6`: **quatro caminhos sobre C5**, sendo um arquivo do produto e três helpers/specs, sem mudança de CSS. O conector preserva a identidade durante a atualização geométrica; os contratos de relação e de disclosures foram alinhados aos estados existentes. A seleção UI manteve 57 casos e os executou com sucesso; os três percursos nativos também passaram. Ambas as lanes registram zero falhas, skips, flaky e retries.

| Seleção | Estado | Fonte da execução | Resultado registrado | Run |
| --- | --- | --- | --- | --- |
| ui | PASS | C6 | 57 pass / 0 fail | [47469483592](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47469483592) |
| native | PASS | C6 | 3 pass / 0 fail | [47469483697](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47469483697) |
| types | PASS | C6 | 1 pass / 0 fail; 7 pacotes, tipos E2E incluídos; 2 casos filtrados; 96.68s | [47469488689](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47469488689) |
| unit | PASS | C6 | 43 pass / 0 fail; 5 arquivos, 1408 expect; 646.00ms | [47469493463](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47469493463) |
| palette | REUSED_PASS | C5 | 16 pass / 0 fail; 579.00ms | [47467910733](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467910733) |
| collector | REUSED_PASS | C5 | 1 pass / 0 fail; 12 entradas e 7 saídas; 290.00ms | [47467903938](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47467903938) |

Paleta e coletor mantêm as **execuções C5**, nos runs 47467910733 e 47467903938. A [prova de reaproveitamento](evidence/ux-agent-fixes/c6-palette-reuse.original.json) registra 12 entradas iguais, gerador, coletor, testes e fontes das sete saídas sem mudança entre C5 e C6. As sete saídas registradas também são iguais às de C3. **Não houve nova execução C6 desses dois escopos nem geração local.** As durações da tabela pertencem à automação e não medem T1/T2.

Os dois guards da fonte C6 passaram. Os guards do futuro commit documental e seu merge pertencem ao registro externo do PR e ao recibo final da root (`RECORDED_IN_PR_METADATA`); este conteúdo não tenta registrar o próprio SHA futuro e não afirma esse resultado antecipadamente.

### Revisão dos mesmos cinco autores

Pareceres C6 preservados: **5/5**, cobrindo **36/36** achados. Os 12 parciais de C3 passaram a resolvidos na amostra; os 24 já resolvidos mantiveram sua classificação. Não houve sexto perfil de avaliação nem transformação dos critérios de tarefa em resultados de teste.

| Perfil original | Achados | C3: resolvidos / parciais | C6: resolvidos / parciais / outros | PNGs abertos pelo autor |
| --- | --- | --- | --- | --- |
| P01 — Negócio | 7 | 4 / 3 | 7 / 0 / 0 | 32 |
| P02 — Desenvolvedor | 7 | 5 / 2 | 7 / 0 / 0 | 33 |
| P03 — Liderança técnica | 6 | 5 / 1 | 6 / 0 / 0 | 23 |
| P04 — Acessibilidade | 8 | 3 / 5 | 8 / 0 / 0 | 43 |
| P05 — Internacional | 8 | 7 / 1 | 8 / 0 / 0 | 36 |

O [resumo dos cinco autores](evidence/ux-agent-fixes/reviews/c6/summary.json) registra 67 PNGs distintos efetivamente abertos por pelo menos um perfil, entre os 90 disponíveis; cada parecer mantém seu inventário próprio. O [JSON comparativo](evidence/ux-agent-fixes/finding-status.json) conserva severidade original, grupo primário M01–M15, observação, recomendação, limites e evidências de cada autor. Nenhum parecer é criado pelo compilador.

Os resíduos tratados abrangem vocabulário de entrada e confiança, decisão de gravação em prévia vazia e positiva, orientação para recusa sem inventar causa, nomes enquadrados no mapa, primeira regra substantiva de Responsabilidades e hierarquia de nomes antes das identidades de Impacto e Atividade. Os pareceres conservam ressalvas de enquadramento, fonte atual versus revisão histórica e ausência de round-trip de clipboard na lane nativa; essas limitações não são convertidas em novos defeitos nem em certificação ampla.

A galeria C6 contém 90 PNGs originais com integridade conferida: R01–R87 preservam a ordem C3; R88 mostra prévia positiva de Ownership em 390; R89 e R90 mostram resultado vazio incerto e reconciliado, vinculados a V05. Todos os 90 arquivos correspondem aos hashes e tamanhos registrados no manifesto. O [índice portátil](evidence/ux-agent-fixes/captures/c6/index.json) retém origem, dimensões, SHA256, run, artifact e membro do arquivo; os PNGs e ZIPs não são copiados ao repositório. O [mapa de referências](evidence/ux-agent-fixes/review-evidence-index.json) resolve caminhos locais dos pareceres para arquivos preservados ou membros exatos dos artifacts.

A evidência auxiliar [P04-evidence-ui-steps-summary.json](evidence/ux-agent-fixes/reviews/c6/P04-evidence-ui-steps-summary.json) preserva os resultados dos 31 casos já executados e somente passos/assertions citados pela autora, com hash e origem do bruto e do ZIP. São 73.614 bytes; SHA256 `ee1612c555323ccfa9329129fd692529865a41c907ca3092fae69d33e344e227`. O bruto de 5.939.811 bytes permanece fora do repositório. Esse resumo não acrescenta testes, jornadas ou um sexto relatório.

Limite de tipografia: a base compartilhada de identidade de 14px não é um mínimo universal. O host mantém override local de 13px para IDs abertos; a verificação de Memória de pelo menos 14px é específica desse estado. A avaliação visual pertence aos pareceres dos cinco perfis, conforme as imagens efetivamente abertas.

### Histórico negativo e limites permanentes

O [histórico negativo original](evidence/ux-agent-fixes/negative-history.json) preserva oito registros: falhas C1/C2, runs unitários sem conclusão observada por espera circular no harness Bun e falha de infraestrutura do coletor antes dos testes. A prova e a correção do harness continuam separadas do produto; o coletor que não chegou aos testes mantém contagens null. A tentativa C5 é um suplemento, sem apagar ou reclassificar esses oito registros. Versões preliminares de recibos depois completados permanecem arquivadas por SHA256 em `qualification/*/revisions/`.

Esta é compilação documental, sem sexto perfil. T1/T2 permanecem **NOT_VERIFIABLE**, sucesso e tempo individuais **null**; meta de pelo menos 4/5 agentes por tarefa, objeto e evidência corretos, em até 240s e sem orientação. Revisão estática informada não demonstra descoberta independente e não cria nova exigência de participantes humanos. Aceite visual **USER_REJECTED / OPEN**, global **NOT_GRANTED**, C05 **CLOSED**, engenharia de desempenho **CLOSED / NOT_CERTIFIED**, meta de 2s **PENDING_ACCEPTANCE**. Sem release, deploy ou validação do Desktop instalado.
