# Plano de remediação — uma única PR

## Reconciliação de continuidade — 1 de dezembro de 2026

O estado de integração da campanha original mudou depois dos checkpoints preservados abaixo. A leitura foi fixada em `dev` **`b93b5163afa98296b3682cbdac7159d5cd2df70c`**. O [recibo desta reconciliação](evidence/recovery-reconciliation-20261201.json) registra as fontes, os casos executados e os limites de cada conclusão.

- **Implementação e integração:** o [ledger](remediation-status.json) registra **65/65** achados encerrados — 64 correções e um item já corrigido na base. As PRs [#1634](https://github.com/gustavomhss/hugr-orchestra/pull/1634) e [#1463](https://github.com/gustavomhss/hugr-orchestra/pull/1463) foram integradas em `dev` em 27/11, às 22h21 de Brasília. Os trechos antigos que dizem `63/65`, `draft` ou integração pendente são checkpoints históricos.
- **Execução posterior ao merge:** o run [46314541054](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46314541054/attempts/2), na fonte **`8e87cdbf1410ef3685fe8865b679401dc0f6a0b3`**, terminou com sucesso na segunda tentativa. Os quatro casos Desktop Windows que falharam em 13/11 passaram individualmente na primeira tentativa desse run; o shard Bun 1/3 foi cancelado depois de seu caso-alvo passar e concluiu na segunda tentativa. O recibo distingue resultado do caso, do job e do workflow.
- **Cassandra/broker:** o arquivo do caso original foi executado no [shard Linux Core 4/16](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46314541054/job/141509168313), na primeira tentativa do mesmo run, com cache miss e resultado **393 pass / 2 skip / 0 fail**. O caso está ativo no source e não toma o retorno reservado ao Windows. Sua aprovação é inferida do código e da execução do arquivo em um shard sem falhas; `--only-failures` não fornece uma linha nominal de PASS nem a duração individual. O objeto desse job na segunda tentativa reutiliza o resultado original.
- **Causalidade histórica:** o [parecer independente de 13/11](evidence/independent-review-final-qualification.json) continua sendo um registro **INCOMPLETE** daquele candidato. As causas originais do Cassandra/broker e dos quatro casos Desktop permanecem desconhecidas. A prova posterior não transforma a falha antiga em sucesso, não identifica uma correção causal e não cumpre retroativamente a exigência causal daquele parecer.
- **Limite do candidato:** o `dev` observado está 15 commits à frente da fonte qualificada em 29/11. A identidade dos arquivos pertinentes está no novo recibo; componentes compartilhados e outros arquivos mudaram. O resultado de 29/11 não é anunciado como uma suíte integral executada no `dev` de 1/12.

Esta retomada conclui a reconciliação documental de integração e evidências. Nenhuma falha vigente que justifique um patch de produto foi demonstrada nesta leitura. Não há novo aceite global ou dispensa dos limites anteriores. Os recibos originais, as tentativas falhas, os skips e o diagnóstico inconclusivo permanecem intactos.

## Diagnóstico de novas ocorrências — PR #1791

A [PR #1791](https://github.com/gustavomhss/hugr-orchestra/pull/1791) acrescenta a fase observada da falha de inicialização do broker e diagnósticos nos dois harnesses Desktop. Preserva o READY exato, os prazos existentes, as interrupções e os oráculos dos quatro casos originais. O stderr só pode fornecer texto após captura completa e sanitização; encerramento pelo pai não torna uma captura parcial publicável. No Desktop, o limite de 16 KiB aplica-se à nova cópia diagnóstica, mantendo os buffers integrais usados nas assertions.

Os controles novos e a qualificação focada em Linux ficam vinculados ao candidato e aos resultados registrados na PR. Este complemento melhora a observação de uma futura recorrência; as causas históricas e o parecer original permanecem como documentados acima.

## Continuação do cold review — PR #1797

A [PR #1797](https://github.com/gustavomhss/hugr-orchestra/pull/1797) conclui os seis followups demonstrados na revisão posterior à PR #1791: ancestralidade CLI após falha transitória; entrega e encerramento de auto-reply TUI; identidade literal de arquivos POSIX; cancelamento da geração protegida Desktop; completude física dos diagnósticos Core/Desktop; e aprovação Relay diante de rotas dinâmicas e cache compartilhado. O [recibo desta continuação](evidence/cold-review-followup-20261201.json) preserva os REDs, as correções intermediárias, os snapshots de cada GREEN, a revisão independente e os hashes dos arquivos qualificados.

A qualificação é focada em **Linux**: CLI 14 passes, TUI 38, App 79, Core 35 e um skip específico de Darwin, diagnósticos Desktop 12, lifecycle Desktop 22, confirmação protegida final 2 e Relay 106. Os grupos se sobrepõem e não devem ser somados como casos únicos. Os comandos `bun typecheck` dos cinco pacotes afetados passaram nas execuções registradas; um config suplementar também qualificou explicitamente os quatro testes/fixtures Desktop alterados, que o config normal exclui. Os guards da PR verificam a publicação final. Não se afirma uma nova suíte integral de todos os pacotes no commit documental.

O fechamento histórico dos **65 achados originais** permanece separado destes seis followups. As causas históricas de Cassandra/broker e Desktop continuam **UNKNOWN**. A recuperação posterior de **G3** corrigiu uma omissão deste levantamento: a [PR #1653](https://github.com/gustavomhss/hugr-orchestra/pull/1653) já havia requalificado os três asserts Windows, com 142 passes em cada sistema antes e depois do merge. O [recibo de recuperação do G3](evidence/g3-qualification-recovery-20261201.json) registra os PASSs nominais, a identidade do pacote com o `dev` observado e os limites dessa evidência histórica. O planner mantém sua seleção Linux para esse pacote; não houve nova execução Windows nesta reconciliação. O inventário H1–H14/N1–N2 estabelece cobertura documental, sem certificação global nova.

## Planejamento e checkpoints históricos

Autorização do owner: delegar simples em quatro partes; planejar complexos antes da implementação; uma única PR. Base de implementação: `74bfb2f4474e3c8a2657af6730edbfd90504816c` (`origin/dev` no despacho). Integração: branch `audit-remediation`, worktree `orchestra-fixes`. O snapshot auditado antigo e sua evidência permanecem separados e não serão tratados como prova de falha atual sem revalidação.

### Histórico da qualificação antes da integração

O primeiro epic cold [43427741510](https://github.com/gustavomhss/hugr-orchestra/actions/runs/43427741510), no SHA `0a38c2078c6f6fa65b9fdfa54bb6ad6d7ab87964`, terminou com falha. Os reparos subsequentes abrangem a admissão privada de Location, fixtures de promoção/Windows, geração oficial de configuração, extrações para cumprir os limites de tamanho e divisão do Desktop por runtime. O browser43445796579 terminou Linux612P/32F e Windows641P/3F; os quatro pacotes de reparo estão congelados em [remediation-browser-fixture-plan.md](remediation-browser-fixture-plan.md). O boundary43446942835 passou74 casos/725 assertions em cada OS. O schema oficial43445799130 foi conferido e recuperado do artefato14047658645, sem geração local. A segunda execução completa cold [43453802489](https://github.com/gustavomhss/hugr-orchestra/actions/runs/43453802489) terminou com falha no SHA `9ab7680cc512bfc6f4e44a77f7056eb723e2b74e`:49 jobs verdes,11 falhos e3 cancelados. Os reparos seguintes mantêm os limites de tempo, os controles e os oráculos; a terceira execução completa cold [43479893813](https://github.com/gustavomhss/hugr-orchestra/actions/runs/43479893813) terminou no SHA `c9ffb56cb19050f65946b54ff9c5f799d0e6becb`:63 jobs verdes,7 falhos e0 cancelados. Os reparos e seus limites estão em [remediation-third-cold-repairs.md](remediation-third-cold-repairs.md); não houve fechamento antecipado. Os65 achados não estão todos encerrados.

O gate focado43476825941 passou25 dos26 casos: todos os14 controles de bytes, Draft e Chat. O caso novo falhou em uma corrida de observação do ledger;43478143602 expôs uma expectativa incorreta de editor visível durante envio de Session existente. O contrato preservado limpa o editor em voo e restaura na falha, conforme os controles E1 existentes. As correções de fixture mantêm projeção, identidade e payload; o teste de projeção/ACK perdido ainda aguarda qualificação final. O plano de produção está em [remediation-existing-session-send-plan.md](remediation-existing-session-send-plan.md). O BEFORE/AFTER de navegação passou seis execuções por lado;53 de54 medianas foram maiores no AFTER. O benchmark não exercita Send e não atribui causalidade nem declara desempenho saudável; os dados completos estão em [existing-session-send-benchmark.json](evidence/existing-session-send-benchmark.json).

## Checkpoint histórico da execução — 63/65

A única entrega externa continua sendo a [PR draft1463](https://github.com/gustavomhss/hugr-orchestra/pull/1463), para `dev`. O ledger registra **63/65 encerrados** (62 resolvidos nesta campanha e um controle de correção existente); **2 permanecem abertos**: E10 e M13. Ambos estão implementados e revisados; permanecem abertos até a qualificação final. E10 passou 47 casos em cada OS e os 18 casos do provider em macOS ARM e Intel. M13 passou 47 casos Node em cada OS e 34 casos da UI em cada OS, com o import puro de IPC qualificado separadamente em 16 casos por sistema. A integração atual incorpora `dev` em `5804b4f794ba31f49890b79565cff62b65e37725` (merge `2712582d1b`); a resolução e a identidade dos artefatos Atlas estão em [dev-sync-third-cold.json](evidence/dev-sync-third-cold.json). Consulte [remediation-status.json](remediation-status.json) para a disposição por ID e [remediation-complex-contracts.md](remediation-complex-contracts.md) para decisões, recusas e limites de prova. Esta é uma execução em andamento, sem aprovação de merge ou suíte épica verde.

As quatro frentes Sol executaram os pacotes simples e agora concluem isolamento CodeMode, captura/Loop, IPC/export e interface/evidências de recuperação. Evidência de setup não é RED de produto; source/typecheck/revisão estática não é runtime GREEN. O CodeMode341 teve seu gate rejeitado por travamento ordinário e somente o nosso run amplo foi cancelado, documentadamente; a reprodução original permanece separada. Contratos de store/outbox, causas e publicação de Memory foram planejados antes de qualquer implementação dependente. A canonical continua preservada.

## Fluxo e limites

Quatro agentes Sol, cada um em worktree/branch privada e com arquivos de escrita exclusivos. Nenhum abre PR, faz push de branch de trabalho, altera manifest/lock ou modifica a canonical. O lead integra commits, mantém este registro e abre somente a PR agregadora para dev. Branches temporárias criadas por test:ci são infraestrutura de teste, não PRs adicionais. A exigência de uma única PR prevalece sobre a recomendação genérica de dividir PRs por tamanho; commits e revisão serão divididos por responsabilidade.

Todos os 65 IDs receberão disposição no dev atual: reproduzido, já corrigido com evidência, hipótese rejeitada ou correção com teste. Não basta relatório estático antigo. Não haverá fechamento silencioso nem falsa declaração de todos corrigidos.

Testes só em GitHub Actions por test:ci. Typecheck local somente por `bun typecheck` no pacote. Sem restart de app/servidor. Quando dependências faltarem: bun install frozen e ignore-scripts, sem alterar lock. Sem mocks globais novos; testar implementação por API/serviço real e usar seams existentes quando estritamente necessários.

## Primeira onda: 23 critérios simples em quatro frentes

Cada critério deve ganhar regressão primeiro e evidência hosted red→green; se já passar no dev, registrar o caminho que neutraliza o cenário. Rodar teste de regressão sem patch antes de implementar quando aplicável. Alteração de teste por si não é prova. Plan-check e conflict-map mecânicos passaram: cobertura total/disjunta, nenhum site compartilhado de escrita.

### A — Segurança e configuração

Worktree `orchestra-audit-security`, branch `audit-security`. Modelo Sol. Critérios:

- H11: frontmatter JavaScript e aliases recusados antes de efeitos; YAML/JSON suportados continuam dados; fallback YAML preservado. Sobrescrever engine YAML apenas não resolve seleção de linguagem; usar parser de dados/engines explicitamente não executáveis.
- H13: cada AGENTS descoberto passa por containment físico antes da leitura. Instruções globais legítimas continuam autorizadas; alvo externo textual não aparece no baseline nem request.
- H3: controle ToolSafety reconhece path de write/edit reais e filePath do host; caminho permitido passa, proibido continua recusado. Não afrouxar writeRoots/protected paths.
- H9: written→config novo preserva OAuth false, cliente/scope/callback e timeouts; troca de transporte remove campos exclusivos obsoletos. Não substituir referências env não editadas. Upgrade lê timeout numérico legado ou objeto V2; número vira request, objeto preserva startup/request; writer grava objeto completo.
- H2: fs.read devolve conteúdo de projeto com sandbox CSP e nosniff; nunca executar HTML/SVG como documento com autoridade da API. Manter fetch/preview de bytes e não interpolar filename remoto em header. O dev já inclui ambos os headers: exigir regressão da resposta real e registrar já corrigido se passar; não impor attachment sem necessidade.

Escrita: core config/markdown, config/upgrade/mcp e conversão de upgrade, instruction-context, tool-safety, mcp/project-config; server handlers/fs e suas regressões. Guias exclusivos: skills.md e mcp-project-trust.md. Sem mudanças em Protocol; se se tornarem necessárias, voltar ao lead para preservar a fronteira gerada.

### B — Desktop e lifecycle pontual

Worktree `orchestra-audit-desktop`, branch `audit-desktop`. Modelo Sol. Critérios:

- M1: primeiro crash após estabilidade agenda tentativa válida; crash loop mantém limite/backoff; shutdown não reinicia.
- M4: polling/deadline são cancelados no fim de startup ou stop, sem novos fetches após encerramento; preservar readiness rápida de spawn failure já existente no dev.
- M8: falha de transação de draft mantém buffer recuperável; remover somente writes confirmados, preservando updates mais novos. Retry depois da falha grava valor/blobs corretos.
- M12: fim da janela STT fecha socket e encerra entrega tardia/reconnect; finals dentro da janela ainda podem fazer flush. Não afirmar que este defeito mantém microfone ativo.
- M14: capturas concorrentes restauram opacity original única em qualquer ordem de conclusão; usar ownership/contagem/serialização sem snapshots concorrentes inconsistentes.
- M15: perfil default reservado não pode ser tombstonado pelo delete; ou bootstrap usa identidade nova segura. Decisão desta onda: recusar exclusão de default antes de markDeleting, sem ressuscitar partitions antigas.

Escrita: owned-serve, draft-store, live-transcriber, live-frame, ipc-app-dock e testes correspondentes, incluindo novo ipc-app-dock.test.ts na fixture Electron existente. Guard no registry também autorizado se necessário para a mesma fronteira; não duplicar políticas. Código técnico existente de erro pode representar default reservado sem nova string de UI. Guias exclusivos: desktop-startup.md e live-meetings.md. Nenhuma nova string visível não localizada.

### C — CLI e geração de cliente

Worktree `orchestra-audit-clients`, branch `audit-clients`. Modelo Sol. Critérios:

- E3: runTurn sempre encerra stream/poller em finally após erro em submit/wait/history/callback; sinal propagado às operações pendentes; não deixar futuras perguntas depois da falha.
- E4: guardar decisão de permissão até confirmação de entrega; repetir reply após falha transitória sem perguntar de novo nem marcar answered cedo. Tratar request já resolvido sem loop infinito.
- E5: continue pagina até encontrar raiz ou esgotar cursor, sem create indevido depois de primeira página só de filhos.
- E14: import aceita formato nativo e export UI info/parts, preservando texto prometido; shape inválido falha antes de criar Session. Não executar conteúdo durante normalização.
- T3: restauração usa resume:false em toda synthetic, zero provider/host/tool calls, todas as mensagens admitidas antes de concluir. Não mudar a política de execução normal.
- G1: renderer omite campos optionalKey ausentes no payload como faz na query; false/zero permanecem; obrigatórios ausentes continuam inválidos. Corrigir gerador e rodar bun run generate em packages/client; nunca editar generated manualmente.

Escrita: cli turn/run/import e testes; acp/agent apenas para propagar AbortSignal do submit; tooling/httpapi-codegen/effect-headers e testes; generated/generated-effect somente pela rotina do Client. Guias exclusivos: instructions-and-tui.md e session-import.md. Sem alteração na forma do export da UI; o importador é quem suporta ambos os formatos existentes.

### D — Estado de interface e TUI

Worktree `orchestra-audit-ui`, branch `audit-workflows`. Modelo Sol. Critérios:

- E12: invalidação force durante inflight marca geração dirty ou substitui request; depois de liberar resposta A ocorre leitura que publica B. Abranger conteúdo e árvore como uma causa. Não alterar escopo/cancelamento de outras Locations.
- E13: path real preserva #/?/% literal; parsing/decoding ocorre uma vez somente em URI. Round-trip tab→path→read deve selecionar exatamente o arquivo escolhido, inclusive vizinho de nome semelhante e Windows válido.
- E15: escolha explícita de workspace persiste por draft e é restaurada depois de alternância/reload, validando existência. Preservar flag de canal e defaults quando nunca houve escolha.
- T1: formulário sem definição de inputs omite inputs no dispatch GitLab; campos reais continuam tipados e sujeitos à capacidade adequada. Não mexer no transport nativo.
- X1: hidratar perguntas/permissões pendentes no store usado pela tela, reconciliando eventos concorrentes para não ressuscitar request respondido; preservar auto mode e família da Session.
- X2: falha temporária de messages não marca sync completa; reabrir/sync posterior refaz consulta e recupera histórico. Não apagar mensagens live válidas durante recuperação.

Escrita: app-shell file context/tree/path e testes, new-session-workspace-controller/test, actions dialogs/input definitions/test; TUI sync e regressões. Guias exclusivos: hugr-composer.md, workflows.md e session-requests.md. DraftTab.worktree já existe no baseline: consumir contrato atual, sem alterar tabs.tsx. Não alterar timeline/renderers. Antes de qualquer mudança de Session/UI, baseline de produção hosted foi executado: run 43109842284, seis testes passaram; repetir configuração após integração.

## Disciplina de entrega

Antes do código: cada agente confronta seu critério e um pacote vizinho, reporta lacunas e escreve regressões. O lead resolve qualquer fork de design. Commits convencionais pequenos por subtema, sempre sobre baseline pinado; retorno inclui SHAs, arquivos, teste red, teste green, typecheck e findings não aplicáveis. Não abrir PR individual. Scope novo ou critério complexo volta ao lead antes de implementar.

Relay arms foram criados para as quatro worktrees (baseline e diff-check). Sem prova da integração do hook neste host, não se usa o arm como garantia de execução automática; o lead reproduz gates e confere evidência hosted. Guardrail é obrigatório antes de declarar pronto. Um resultado local não será chamado de CI verde.

## Crítica independente e autorização de código

As quatro críticas cruzadas (A→B, B→C, C→D, D→A) foram recebidas antes do GO. Refinamentos: aborto também no settle e não só stop; deadline perdedor cancelado; buffer verificável antes de retry e blobs após reopen; STT stop idempotente e final no limite; opacity com rejeição concorrente; nenhuma mutação antes da recusa do default. CLI exige ausência de unhandled rejection, retry de ACK perdido sem reprompt e import integral validado antes de criar. Gerador preserva null, false e zero e obrigatórios. UI exige interleavings reais, single decode, workspace removido e preservação de eventos live. Segurança exige aquisição real, containment antes de read e chamadas reais de write/edit.

GO enviado aos quatro agentes após essas decisões e baseline de benchmark verde. Produção só depois de snapshot red; comportamento já neutralizado no dev recebe evidência passing e disposição própria. Cada agente confirma a segunda leitura dos critérios refinados.

## Complexos: contratos antes de implementação

Os 42 IDs restantes estão fora da escrita dos agentes desta onda. A análise abaixo é o desenho inicial; cada grupo exige revalidação no dev, regressões e contrato congelado antes de código. Não se implementará um lock, mudança de trust, migração ou protocolo por tentativa.

### C1 — Ownership e efeitos concorrentes: L1, L2, L8, L9, X3, G2

Invariante: um owner por storage+Session; destruição/revert/move obtêm exclusividade antes de ler estado; cleanup não apaga bytes posteriores à captura. Não promover serviço Location-scoped a global levando permissões/fs junto. Separar coordenador global de recursos locais; FileMutation usa mutex global por canonical/storage e mantém formatter/autoridade da Location.

Remoção: fence de admissão/criação e enumeração estável da árvore, interrupção+join de todos os owners, depois remoção. Revert: adquirir ownership antes de carregar Session/snapshot; definir busy/espera sem deadlock. Move: barreira de execução mais CAS de bytes capturadas; escritor externo continua exigindo detecção. Arm: exclusividade/fencing do holder anterior antes de rebind. Embedded: compartilhar coordinator por store ou rejeitar hosts sobrepostos, com lifetime/refcount explícitos.

Prova: testes de barreira para cada interleaving, Sessions distintas continuam concorrentes, teardown de um host não cancela outro, cleanup falho mantém dados recuperáveis. Não introduzir clustering ou recovery de provider pós-crash.

### C2 — Autorização e identidade: H1, H4, H6, H7, H8, H12

Invariante: mesma política efetiva no catálogo e execução; segredo só viaja para origem autorizada; binding revogado não atravessa commit. H1 combina agente+Session com precedência existente, sem saved allow superar deny. H4 usa resolução canônica e external_directory no host; não duplicar política SDK. H6 exige namespace MCP injetivo/reservado e vinculação de origem, com compatibilidade de nomes/políticas planejada. H7 preserva issuer e invalida campos acoplados ao trocar URL; dados legados unstamped precisam migração/reauth explícitas, sem perder todas conexões. H8 leva binding até commit e revalida depois de esperas. H12 separa configuração de projeto de autorização de destino/fonte de segredo, sem bloquear custom providers globais aprovados.

Prova: deny específico, symlink externo, colisões e refresh, dois issuers/endpoints fictícios, revogação em barreira e endpoint de projeto sem credencial transmitida. Rollback de política nunca restaura envio inseguro silencioso.

### C3 — Intenção e reconciliação: E1, E2, E6, E7, E8, E9, T2

E1 exige identidade durável da intenção ambígua por draft/Session/delivery, invalidada apenas por nova intenção. E2 exige snapshot+fence de eventos para transcript/status na reconexão sem sobrescrever live updates. E6 publica disponibilidade por engine; E7 representa opções canônicas da variante antes do lowering. E8 stream exige terminal/falha durável. E9 overflow é erro explícito ou fluxo controlado, nunca perda silenciosa. T2 divide frames antes do bound e alinha limites de admissão/evento; não escolher teto arbitrário incompatível com mídia admitida.

Prova: ACK perdido, reconexão com status omitido, protocolo suportado por engine, variante até prepare, EOF truncado, burst WS e mesmo SSE em chunkings diferentes. Preservar um stream por turno e histórico recarregado em continuação.

### C4 — Projeções, prova e memória: L3, L4, L5, L6, L7, L11

L3 redefine epoch atomicamente com revert sem perder fontes indisponíveis. L4 reconstrói identidade/claims/carriers pelos fatos reprovados, respeitando tier e scopes; acumuladas exigem evidência própria. L5 ordem do log deriva do commit causal, não horário posterior; distinguir replay de clone de regressão de estado local. L6 publica CAS completo atomicamente e verifica dedup existente; restore confirma leitura e trata miss. L7 valida atualidade no reserve/consume como dispatch. L11 usa identidade de operação e journal recuperável para aplicação+decisão, com recovery serial determinístico antes de aceitar descarte.

Prova: A→B→revert, adulteração isolada de row, escritor atrasado após commit, CAS parcial, HEAD alterado pós-aprovação e I/O entre arquivos. Plano de migração/compatibilidade de logs deve preceder qualquer formato novo; não editar snapshots históricos para esconder divergência.

### C5 — Recuperação, distribuição e lifecycle: M2, M3, M5, M6, M7, M9, M10, M11, M13

Process adapter precisa settlement exatamente uma vez para start/error/exit/close e supervisor perdido, respeitando reapers atuais. Migrações precisam ponto de recuperação por lote, validação integral e conversão atômica de journal, sem alterar migrations shipped. Releases são retomáveis por identidade verificada de bytes já publicados, sem sobrescrever conteúdo divergente; feed tem finalização segura. Live startup usa geração/cancelamento de recursos tardios; finalização de meeting tem entrega recuperável de pendências e fim explícito de retries impossíveis.

Prova: start fail e wait rejection, quatro startups em lote parcialmente falho, journal legado misto, falhas intermediárias de publicação por transport simulado, Stop em barreira de startup e append pendente ao finalizar. Nenhuma publicação/instalação real será usada como teste.

### C6 — Execução limitada e fontes externas: H5, H10, H14, E10, E11, N1, N2

H5 precisa reescrever join preservando fan-in ou recusar formato antes de mutar grafo. H10 é asset manual: nome remoto vira basename segura e criação exclusiva. H14 tem orçamento por fonte/arquivo/catálogo e deadline; permissões filtram antes de rede quando possível. E10 requer regex limitada ou worker terminável, não timeout cooperativo falso; E11 aloca estado por execução Effect e entrega snapshots. N1 vincula run à vida do Env sem matar host principal; N2 distingue erro recuperável de inventário de morte definitiva e conserva deadline/cap.

Prova: grafo real com join/checkpointer, nomes absolutos/symlink, servidor sem EOF, regex em isolamento externo, reuso concorrente do Effect, terminate Worker com host vivo e uma falha List recuperável. Biblioteca/asset sem consumer produtivo não recebe falsa atribuição à instalação padrão.

### C7 — Agenda e defaults: L10

Resolver agente efetivo do owner pela mesma Location usada no runtime, incluindo default configurado e mudança posterior de default. Não hardcode de seat nem persistência oportunista de agente em toda Session. Testar criação via ferramenta e primeiro slot em Session com agent omitido.

## Gate único de integração

Uma única branch/PR agrega commits revisáveis e evidência por ID. Cada unidade tem hosted testes change-scoped e typecheck local; ao final, suite/epic uma vez e benchmark de produção comparável. Guardrail, boundaries, spawn imports e regeneração devem passar no SHA final aplicável. Não publicar release, não fazer merge sem aprovação do owner e não usar labels de bypass. As disposições e SHAs serão registradas em remediation-status.json conforme cada entrega.

## Contrato executável C6/E11 — congelado antes do patch

O lead revalidou executeWithLimits no dev: ToolRuntime e logs são alocados na construção do Effect. A correção envolve toda alocação por execução em Effect.suspend e publica cópias da lista de toolCalls em todos os resultados (success, parse/host failure e timeout). Validação síncrona de opções públicas permanece no construtor. Sem nova API, dependência, scope ou consumer produtivo atribuído.

Regressão nova execution-isolation.test.ts usa ferramentas reais descritas por Schema: mesmo Effect via execute e make().execute duas vezes com orçamento1 e logs isolados; execução ilimitada posterior preserva JSON do primeiro resultado; duas execuções concorrentes encontram barreira com budgets próprios. Empty-code, interruption, timeout e host failure continuam cobertos por codemode.test.ts existente, incluído no gate green. Crítica independente solicitada ao agente Sol de modelos antes do patch.

## Fechamento L4/L5: source, runtime e distribuição

O binder completo e o replay causal estão qualificados: Linux38 casos; Windows34 mais quatro focados, com a mesma produção (não uma execução única Windows38). CAS7 casos/144 assertions por sistema. Atlas isolado43402056638 passou em tipos, 13 guards e Vitest4529 casos; 17 skips e 3 TODO existentes continuam explícitos. A geração oficial43402139621 produziu duas vezes os mesmos18 outputs, com354 inputs e dois locks conferidos independentemente; Root recuperou os bytes exatos do artefato14025502919. A extração coesa de binding resolveu o limite de603 linhas; duas expectativas antigas de mensagem foram alinhadas sem mudar as recusas. O histórico Git completo restaurou a prova de ancestralidade Own no harness isolado. Falhas anteriores não foram apagadas. E10 e M13 continuam abertos. A primeira execução épica cold43427741510 terminou com falha; os reparos de integração e suas novas qualificações estão em andamento, sem alegação de suíte completa verde.

## Sincronização final com dev

A base atual é22d326d58f6cbb9fdc46b55620194c5d434a7444, integrada por2117a6d498. Foram53 arquivos upstream; os quatro cruzamentos (.github/workflows/test-ci.yml, bun.lock, server-session.ts e Core package.json) foram combinados automaticamente. A qualificação anterior continua histórica; o lock alterado exige recibos finais de geração, e o novo harness Core entra no epic final. A canonical permanece intocada. Nenhum conflito ou merge de PR está pendente.

## Fechamento da campanha original

Os65 achados originais estão encerrados:64 corrigidos e um já corrigido na base. O cold43492035272, source46530d548a6a7713231d9f30bc9bd1bc0321c01f, concluiu verde na segunda tentativa. A primeira teve68 jobs verdes e dois falhos; apenas esses dois foram repetidos, com execução real, sem alterar código, limites ou assertions. As causas originais do HOLD de aquisição do proxy e do EBUSY Windows permanecem desconhecidas e registradas. E2E teve570 pass, um flaky e três skips. A única alteração de código após esse snapshot foi o observador de permission reply, qualificado por quatro testes sem retry no43496472513 e typecheck E2E0; seu blob atual confere com o snapshot hospedado. Não se afirma full green no HEAD documental posterior.

E10 e M13 fecham dentro dos contratos e limites já definidos: não se reivindica preempção geral de CPU parental, captura física, diálogos nativos ou bootstrap completo de Main. O benchmark registra53/54 medianas maiores no lote AFTER, sem atribuição causal. A única PR1463 segue para revisão, sem merge ou release. Evidências consolidadas em evidence/fourth-cold-requalification.json e remediation-status.json.

## Revisão independente F1 — encerramento durante o startup do Desktop

Após o fechamento histórico acima, a revisão do HEAD `33466a9dbd944c3b190b981b397cddd8484f9ab4` identificou um bloqueio de Quit enquanto a resolução/verificação do CLI ou a descoberta do serviço aguardava um subprocesso sem cancelamento. O commit `317f85533614a4c73de2e31e27d84fe6e9600236` propaga o sinal do fence, mantém a aquisição até o fechamento do helper, aplica deadline e escalada TERM/KILL, junta as consultas paralelas e conserva falhas de término não confirmado. A vida independente do daemon compartilhado permanece explícita.

A reprodução RED `43508401847` preservou o fence original e falhou nos dois cenários reais em Linux e Windows, depois do handshake e antes de conseguir concluir Quit. A primeira qualificação `43508580024` aprovou os testes de subprocesso, supervisão e os gates, mas teve uma única falha por sistema em um oráculo textual que ainda exigia dois argumentos em `resolveCliBinary`: Linux 90 pass/1 fail; Windows 88 pass/2 skip/1 fail. A correção desse oráculo exige o state home e o terceiro argumento `signal`, além de verificar sua passagem a `startBackgroundCli`; nenhuma asserção foi removida e nenhum timeout foi aumentado.

O follow-up `43510345140`, source `2ffd7e50d6d1e7a7a00a010175fa462a35278699`, passou sem retries: Linux 22 pass/0 fail; Windows 20 pass/2 skip/0 fail. Ele executou somente `desktop-startup.test.ts` e `cli-cache.test.ts`, com produção idêntica à primeira qualificação. Typecheck passou nos dois sistemas; guards, boundaries e spawn imports passaram no Linux. Os skips Windows cobrem controles POSIX de SIGTERM ignorado e permissões de diretório. Os seis testes anteriores de startup foram preservados integralmente; oito controles foram acrescentados.

Esta é qualificação de escopo, não nova execução integral da suíte nem bootstrap completo de Electron Main. O harness temporário de CI não integra a PR. SHAs, blobs, comandos, contagens, falha inicial conhecida e limites estão em [evidence/desktop-startup-cancellation.json](evidence/desktop-startup-cancellation.json). A evidência histórica dos 65 achados, inclusive flakes, benchmark e limites físicos/nativos, permanece sem reinterpretação.

## Revisão independente — integração com dev e cobertura executável

A leitura e os gates posteriores ao F1 não confirmaram o fechamento global apenas pelo ledger anterior. O primeiro epic desta revisão, [43514304929](https://github.com/gustavomhss/hugr-orchestra/actions/runs/43514304929), executou o merge sintético `46402cb5345aae9d333d2f93c5aabdc81b5d4172` de `dev` em `5e0807b5ff953508f792b8a965883985b05a7066` com o HEAD `756edb7888f4c1b6931ce2968e21a224893bc5c5`. Foram 66 jobs aprovados, três falhos e um cancelado, em uma única tentativa. O workflow de tipos falhou separadamente. Os oito shards E2E passaram com 571 testes, três skips e nenhum retry/flaky registrado; os oito jobs Desktop também passaram. Isso não apaga as falhas históricas do cold original.

A integração com o dev atual acrescentou um recurso com lifetime de Scope ao review de PR do Maestro. A operação completa agora possui esse scope até o encerramento de seus filhos. A fixture de MoveSession ganhou reconciliação de READY/release além de notificações de filesystem; controles que silenciam notificações confirmam as duas esperas, sem mudar a produção nem os oráculos de movimento. O teste TUI aguarda o texto live completo antes de provocar a nova hidratação, mantendo as verificações de texto e número de consultas.

A seleção Turbo da lane de outros pacotes incluía o nome do Maestro, mas não havia tarefa de teste registrada para ele. A tarefa passou a existir. Sua execução integral revelou fixtures incompatíveis com o estado atual do código e com recusas explícitas de plataforma. As correções preservam os positivos suportados, mantêm recusas Windows com verificações de ausência de efeitos, isolam o banco dos testes duráveis e corrigem scanner, imports e caminhos do ambiente de teste. Os guias embarcados foram alinhados às unidades e ferramentas realmente disponíveis. As falhas de cada rodada permanecem no recibo; passar no nome de uma lane nunca foi usado como prova de execução de um pacote omitido.

A execução real do Maestro também revelou uma falha de produção no snapshot de código: no Linux, copiar o índice Git com um timestamp novo pode fazer uma alteração recente de mesmo tamanho parecer inalterada. A correção conserva um timestamp seguro do índice original antes de `read-tree -m`, preserva o índice real e recusa falhas de cópia/timestamp. A reprodução compara o produtor antigo e o corrigido, sem transformar um baseline Windows que já passa em uma falsa prova RED. O formato de artifacts e receipts não mudou. Um teste novo inicialmente exigia um comportamento de staged divergente que o contrato preservado recusa; essa expectativa foi corrigida, com a falha inicial registrada e controles do produtor antigo e novo.

O planner separa os 92 arquivos Maestro Windows em currency e seu complemento, e reserva uma lane para o runtime AppContainer. As medições históricas não foram substituídas por estimativas: o piso de 240 segundos e o fator de planejamento Windows são reservas declaradas. Limites de job e de teste foram preservados. O planner qualificado em Linux e Windows cobre 703 arquivos Core Windows, sem duplicação, e produz 75 jobs totais. A prova focada de AppContainer não determina a causa do cancelamento anterior; a execução final precisa alcançar os arquivos que ficaram sem rodar naquele job.

As qualificações dirigidas usam GitHub Actions. Nenhum teste foi executado localmente e nenhum job falho foi simplesmente repetido. Os snapshots seguintes correspondem a mudanças explícitas de código, fixture ou harness, conservando cada resultado anterior. A leitura complementar é uma amostragem orientada aos riscos solicitados, com arquivos, chamadores e testes identificados; não é nova certificação exaustiva dos 65 achados.

Os sources, blobs, contagens e limites ficam em [evidence/independent-review-integration.json](evidence/independent-review-integration.json). A qualificação completa do conjunto consolidado permanece um gate explícito; resultados posteriores serão registrados com o SHA realmente executado. Hardware físico, diálogos nativos, bootstrap integral do Electron Main, desempenho saudável e aprovação do Grok não são reivindicados.


## Revisão independente — resultado consolidado e pendências de merge

O [epic 43529329253](https://github.com/gustavomhss/hugr-orchestra/actions/runs/43529329253), tentativa 1, concluiu com **72 jobs aprovados, dois falhos e um cancelado, em 75 jobs**. O HEAD era `1ff367925fb59b0985bab2f76fb4f30751603b14`, e o checkout real foi o merge sintético `959e6f612320112a16c5ed56df61cc80079b7e59`, com `dev` em `5e0807b5ff953508f792b8a965883985b05a7066`. HEAD e checkout têm a mesma árvore `f27d504e8f6aaf3da71589ca88441db0c459c980`. Foi uma execução normal, com cache elegível, não um cold completo. O epic permaneceu na tentativa 1; os diagnósticos posteriores são runs separados, descritos abaixo.

O workflow de tipos concluiu 31 tarefas, sem cache de resultados. Guards passaram com 78 regras, 780 paths, zero gates e zero erros; os 28 warnings permanecem registrados, sem bypass. E2E executou 571 testes aprovados, três skips e nenhum flaky/retry. O Maestro agora foi realmente executado: Linux 713 pass/4 skip, Windows 692 pass/26 skip, cobrindo os mesmos 92 arquivos. As 15 lanes Core Windows passaram e alcançaram os 703 arquivos planejados, inclusive os 28 não alcançados no cancelamento anterior. Dois desses arquivos encerram em HOLD/unsupported e não fornecem resumo Bun; não foram convertidos em passes ou prova de enforcement. A lane dedicada AppContainer executou seu controle real e passou dentro do limite original. Isso não explica o cancelamento histórico.

Permanecem duas falhas materiais sem causa estabelecida. No Core Linux 4/15, o caso de cache Cassandra falhou ao adquirir o broker TCP, com `sandbox-tcp-proxy-listen-acquisition`. O erro público reúne timeout, saída do processo e erro de readiness, e o log original não permite distingui-los. O [diagnóstico 43532079002](https://github.com/gustavomhss/hugr-orchestra/actions/runs/43532079002), com observação temporária e os limites/oráculos originais, passou em 12 testes, com um skip Darwin, e observou 12 aquisições reais. A leitura limitada dos predecessores não demonstrou vazamento de estado. O teste e o proxy são idênticos ao dev, mas isso não exclui a infraestrutura Omni alterada pela PR. A causa original continua desconhecida; não foi criada uma correção especulativa.

No Desktop Windows Bun 1/3, três esperas do manager nativo e o controle de morte abrupta do outbox falharam. O job registrou 420 pass/10 skip/4 fail. O [diagnóstico 43536328355](https://github.com/gustavomhss/hugr-orchestra/actions/runs/43536328355), source `2d662ecc4bb73bc42e0e04e9e484083720c82d6f`, executou os mesmos 56 arquivos e a mesma ordem, com as mesmas versões de Node/Bun, ambiente e prazos. Somente quatro arquivos de teste/fixture receberam observação temporária. O resultado foi 424 pass/10 skip/0 fail, com asserções de IDs, digest, conteúdo pendente, ausência de encaminhamento e encerramento preservadas. A restauração dos quatro arquivos foi verificada por bytes, hash e diff. Esse verde instrumentado não identifica a causa das quatro falhas anteriores, não demonstra perda de dados e não constitui uma correção de produto.

O cancelamento restante foi da lane Windows Atlas Boundary 1/2: o teste passou com uma aprovação e 43 asserções, mas o job excedeu dez minutos durante os post-actions. O commit `9ca458fb5606a420ba1cee0c4e9792193650c1e5` usa checkout raso somente nessa lane; sua fixture de geração não depende do histórico Git. Limites de dez minutos no job e oito no step foram preservados. A [qualificação 43534862899](https://github.com/gustavomhss/hugr-orchestra/actions/runs/43534862899), source `13a7db21e7c641fbddabe6b20d3b1176c9988c0d`, executou uma aprovação/43 asserções sem cache de resultado e concluiu todos os post-actions em 6min13s. A identidade do checkout, dos 15 objetos esperados e do blob `test.yml:c190fb4802ebd4ed93a65473f4cb2df03184be65` foi conferida. O commit limpo difere desse snapshot apenas pelo harness temporário `test-ci.yml`. O checkout caiu de 28 para dez segundos; a instalação e o teste também foram mais rápidos, sem atribuição dessas outras diferenças ao patch ou garantia de duração futura.

O parecer independente permanece **INCOMPLETE**. As correções confirmadas de código, integração, fixtures e seleção de testes estão commitadas na mesma PR; o ajuste Atlas foi qualificado separadamente. A evidência não autoriza declarar o conjunto inteiramente verde nem as duas falhas restantes como infraestrutura ou flake. Antes do merge, é necessário identificar e resolver as causas de Cassandra e Desktop, preservar seus oráculos e obter um gate integrado coerente com as correções e o dev aplicável. Não se solicita nova campanha de auditoria dos 65 itens.

O recibo desta rodada é [evidence/independent-review-final-qualification.json](evidence/independent-review-final-qualification.json). Ele distingue os defeitos confirmados já corrigidos, os gaps de validação e os limites da amostragem. Os resultados históricos não foram reclassificados: benchmark com 53/54 medianas AFTER maiores, causas antigas desconhecidas, limites físicos/nativos/Main e ausência de aprovação do Grok permanecem explícitos. Não houve merge ou publicação de release.
