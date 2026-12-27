# Maestro — base verificável L1

H: `1cde2ff7a71bcf7aecb5d030917b577165135d38`, L1-A/S3, execução `bdac971f-e4ee-40e5-ad9b-30d659303bab`. P: comparação estática `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Afirmações/citações H salvo P explícito. Sucessor candidato, sem execução, novo aceite ou publicação.

[C:x] = coordination; [A:x] = arsenal, ambos em modules/maestro; [B:path] = raiz. Capturas e coverage originais são H. IDs S3-R remetem às notas 18–24 no diretório de requalificação. Observação é leitura estática; intenção é guia/spec; lacuna é limite não comprovado.

## 1. Missão e fronteira

**Observação.** Maestro conduz e integra: conhece a equipe, roteia trabalho, mantém vínculos de plano/aprovação/execução, recebe resultados e participa da verificação. O roster proíbe autoaprovação, autorrevisão e implementação de produto como papel do conductor. O código permite microedições medidas; não se deve converter esse charter em uma afirmação de que toda escrita do conductor é impossível. O guia direciona planejamento a `archie` e investigação a `jimmy`. [C:roster; C:v2/conductor; C:v2/team-source; B:docs/guides/maestro.md]

| Componente | Contrato e porta | Fronteira observada |
| --- | --- | --- |
| `coordination`, pacote `@orchestra/maestro` | Camada `product`; exports explícitos; roster, definições de seats, V2, playbooks e contribuição de segurança Arsenal | Compõe serviços do host. Não é um segundo executor de Sessions nem dono de uma base de Sessions própria. |
| `arsenal`, pacote `@orchestra/maestro-arsenal` | Camada `module`; exports `.` e `./server`; catálogo de operações com schemas e efeitos | Produz operações/conselhos delimitados. Permissões, processos reais, observações nativas e avaliação de conclusão pertencem ao host. |

Manifests privados; H coordination depende de Core, Schema, LLM, Atlas boundary, Arsenal, Relay; P acrescenta engine-claude-code e atualiza parser XML. Fronteiras de camada são contrato, não checker executado. [C:package.json; A:package.json; S3-R-073]

H CLI compõe MaestroSeatsV2, Continuity, Claude e Dock condicional; Maestro registra governança, segurança e workflow/board, sem tomar execução/persistência central. P amplia composição de serviços para review, checks, hook draft, modernização e avaliação de skills. [C:v2/seats; C:v2/tools; B:apps/cli/src/host.ts; B:packages/core/src/host.ts; S3-R-117/120]

## 2. Identidades estáveis e disponibilidade

**Observação.** `maestro` é o ID do conductor e seu nome é fixo. Os demais seats usam o ID em roteamento, config `agent.<id>`, permissões e proveniência. Labels são apresentação; variáveis `labelEnv` podem sobrepor a config, com validação de tamanho, controles e colisões. `archie` roteia por esse ID; `upstream` é sua projeção de profile, não outro seat. O antigo ID de backend deriva de `BACKEND_DEFAULT_LABEL` e é canonicalizado para `backend` na leitura; escritas novas usam o ID canônico. O literal do label não é reproduzido aqui. [B:AGENTS.md; C:roster; C:seats/seat; C:v2/seats]

| ID | Trabalho e retorno | Perfil / disponibilidade no pin |
| --- | --- | --- |
| `maestro` | Conductor/integrator; recibo de transição/Project/merge | Agente default do Core, fora de `Seats.all`. |
| `backend` | Implementação backend; `backend-result`, schema `backend-work-result-v1` | `execution`; disponível; write roots e strict resume; toolkit backend; MCP declarado `hugr-composer`. |
| `archie` | Planejamento; `upstream-result`/`upstream-work-result-v1` | execution/upstream, strict resume; P declara drafts de workflow/hook para owner, sem publicação, despacho ou execução. |
| `jimmy` | Descoberta e pesquisa; `jimmy-result`, schema `discovery-work-result-v1` | `discovery`; research disponível; strict resume; produto somente leitura. |
| `lucy` | Review/audit; P `review-result`, `review-work-result-v1` | review, review:true, strict resume; leitura e verificação confinada declaradas, não edição/merge/auto-revisão. Runtime ainda não verificado. |
| `live` | Copiloto de reunião usado diretamente pelo owner; sem return card | `direct`; agente primary, não despachável por Task; sem edição, comandos ou delegação. |
| `patty` | Frontend; implementação/evidência sensorial/diff | `execution`; `staffed:false`. |
| `billy` | Segurança; verdict de ameaça/controles | `review`; `staffed:false`. |
| `rosie` | Documentação; cartão de evidência | `execution`; `staffed:false`. |
| `frankie` | Auditoria de processo/ledger; verdict | `review`; `staffed:false`. |

Fontes da tabela: [C:roster; C:seats/index; C:seats/backend; C:seats/archie; C:seats/jimmy; C:seats/lucy; C:seats/live; C:seats/patty; C:seats/billy; C:seats/rosie; C:seats/frankie].

**Fontes na entrada da revisão.** A Lucy indica o texto e a linha de origem de cada intenção, critério, invariante e premissa. Na entrada nativa de PR, as regras da base chegam com linhas numeradas e um campo sem evidência usa uma lista vazia. Na revisão rápida de PR, se o único erro for texto sem referência ou um marcador de ausência dentro de um objeto e ainda houver orçamento de entrada, o Maestro pede as fontes uma vez à mesma sessão. A correção precisa preservar o texto, o restante do contexto e a rota proposta. A Lucy pode declarar um bloqueio. Uma resposta ainda inválida impede o parecer. [C:src/seats/prompt/lucy.txt, C:src/v2/governance/review-result.ts, C:src/v2/workflow/review-fanout.ts]

**Revisão nativa de PR, parecer compacto.** A Lucy pode devolver um parecer compacto com as referências `"candidate":"host"` e `"checks":"host"`. O Maestro identifica a revisão pela sessão e pela mensagem final vinculadas ao candidato. Ele incorpora escopo, perfil, nível efetivo, sobreposições, roteamento e verificações do registro daquela revisão. A Lucy informa o que examinou, os riscos, os bloqueios e o parecer. A lista de riscos é obrigatória mesmo quando vazia. Um bloqueio impede a aprovação. A validação dos cartões completos continua em vigor. [C:src/seats/prompt/lucy.txt, C:src/v2/governance/review-result.ts, C:src/v2/workflow/review-card.ts, C:src/v2/tools/review-pr.ts]

Há nove definições mais o conductor. Ausência de `staffed` significa disponível, e no máximo um seat pode declarar cada papel `research`, `planner`, `approves`. Um dispatch novo para seat não staffed é recusado; uma continuação reservada, workflow ou resume pode atravessar essa barreira, preservando trabalho retido. Estar no roster não prova qualificação nem disponibilidade de runtime instalado: falha de carregamento deixa a Location abrir com warning, sem seats nativos e com denials. [C:seats/index; C:v2/governance; C:v2/seats-service; C:v2/seats]

**Identidade de autoridade.** A spec ratificada define `ComposedActor = projectId + sessionId + memberId`; label, modelo e Task ID não substituem essa identidade. A implementação percorre Sessions persistidas até a raiz, recusa ciclo, ausência, falha de leitura e projeto diferente. `LogicalTaskV2` mantém identidade `tsk_` ao lado da Session; no resume estrito exige trabalho retido do mesmo projeto/member e filho direto do caller. Compatibilidade histórica lê autoridade antiga do pai imediato sem reescrever o evento. [B:docs/specs/hugr-maestro/actor-identity-contract.md — intenção; C:session-authority; C:v2/governance/logical-task — observação]

**Incremental merge delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410` (#2008).** **A disponibilidade dos quatro seats na tabela histórica mudou.** Patty (frontend) e Rosie (documentação) agora são staffed executores com write roots explícitos e work cards distintos; ausência de paths não amplia acesso. Billy (security review) e Frankie (process audit) agora são staffed revisores consultivos read-only, sem commands, edits, aprovação, publicação ou delegação. Billy não executa probes vivos. Os quatro mantêm strictResume, toolkit/Atlas memory desabilitados e MCP vazio nas definições. Rosie não decide comportamento de produto. Resultados e evidências dos workers não são aceite. A condição staffed:false da tabela H continua apenas histórica; não descreve a composição atual. O guia de agentes distingue os dez papéis, o Live não dispatchável e os gates do host. Preservar as responsabilidades de Maestro e Lucy e as verificações de roster, placement e escopo.

Pinned sources: [modules/maestro/coordination/src/seats/billy.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/seats/billy.ts); [modules/maestro/coordination/src/seats/frankie.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/seats/frankie.ts); [modules/maestro/coordination/src/seats/patty.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/seats/patty.ts); [modules/maestro/coordination/src/seats/rosie.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/seats/rosie.ts); [docs/guides/agents.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/guides/agents.md). [Merged PR #2008](https://github.com/gustavomhss/hugr-orchestra/pull/2008). Existing evidence remains scoped to its own source; no fresh product test, semantic vote or native publication.

## 3. Portas que o consumidor deve reconhecer

| Porta | Contrato útil no L1 |
| --- | --- |
| Exports de coordenação | `./roster`, `./seats`, `./seats/seat`, `./session-authority`, `./governed-task`, `./approval`, `./task-hash`, `./work-contract`, helpers Arsenal/skills e `./v2/seats`, `./v2/seats-service`, `./v2/skill-sources`. O manifest contém a lista integral; não há export raiz livre. |
| Plugin/host | `maestro/seats` projeta definições como agentes da Location; `Host.Contribution.id = maestro` compõe a capacidade no produto. |
| Core `task` + TaskGovernance | `admit`, `beforeTurn`, `settle`; inputs adicionais `authorizationID`, `governed`, `writePaths`, `workflow`, `memoryUnit`, `effort`, `allowedDomains`, `card`, `background`. Core continua a executar a Session. |
| Conductor | Admissão, plano, contexto, validação, review, apresentação/aprovação, autorização, workflows, result decision. P registra preparação explícita de checks, evidência de review, modernização e avaliação de skills. |
| Seats | Review de Lucy e pesquisa de Jimmy; P compartilha leitura de código e declara ferramentas de review específicas. Archie draft workflow/hook; grants e gate efetivo exigem evidência própria. |
| Atlas | P leitor inclui Maestro, owners nativos e Lucy verificada; contexto não concede emissão/recall de memória. |
| Arsenal nativo | `maestro_arsenal_catalog` → `maestro_arsenal_describe` → `maestro_arsenal_execute`; Maestro nativo e upstream nativo, este restrito a operações puras de autoria. |
| Arsenal standalone | `createServer`/`start` em `./server`, MCP stdio; exige contexto explícito. CLI exige diretórios absolutos disjuntos, project ID e `--allow` para efeitos. Não abre servidor HTTP de Maestro. |
| Workflow | Publicação Relay da Location vincula definição, parâmetros, skills/âncoras e os checks finais `package-verification` e `cold-review`; host global resolve o binding durável, arm e placement. |

[C:package.json; C:v2/seats; C:v2/tools; C:v2/governance/input; C:v2/governance; C:v2/tools/gate; C:v2/atlas-source; C:v2/workflow/relay; C:v2/workflow/host; A:server; B:packages/core/src/tool/maestro-arsenal.ts]

**Persistência observada.** Os leitores `GovernanceRecordsV2` consultam eventos versionados pela tabela Core/EventV2; não escrevem essas linhas. Produtores de governança publicam via EventV2, como reservations e Task bindings. Campos e versões legadas são lidos explicitamente; revision V3 valida corpo fechado, hash e ID. O estado Arsenal fica sob `<stateDirectory>/<projectID>`, fora do repositório de produto; o host fornece e cerca esse root. Catálogo e describe não importam os handlers de I/O, que são carregados sob demanda. [C:v2/governance/records; C:v2/governance/dispatch; C:v2/governance/logical-task; A:registry; A:contract; A:governance/HOST-BINDINGS.md; B:packages/core/src/tool/maestro-arsenal.ts]

## 4. Autoridade não vem de texto ou de um ID copiado

H profiles nativos limitam permissões e gate exige identidade nativa. P deriva grants de review do descriptor, mantém Lucy sem edição e permite propostas/pedidos de movimento a seats não-review. Review confinado não equivale a shell geral. Permissões e limites de Session devem ser verificados no host; charter não é detector de intenção. [C:roster; C:v2/seats; C:v2/tools/gate; C:v2/governance/caller; S3-R-083/095/099/117/133]

**Escrita.** `writePaths` de seats com `writeRoots` é relativo ao worktree; ausente/vazio significa somente leitura. O host recusa paths absolutos, `..` e escape por symlink, canonicaliza os roots e guarda regras reservadas `tool_safety_write_root` no filho. ToolSafety relê esse vínculo a cada chamada e intersecta-o com os roots do projeto. Shell exige sandbox, scratch e ausência de fallback sem confinamento. O confinamento adicional de leitura dos seats é aplicado em macOS/Linux; o código não concede a mesma garantia de read sandbox no Windows. [C:v2/governance/write-roots]

H dispatch rastreado exige card e writePaths pertinentes; vínculo move trabalho para Building. P conductor reserva orçamento e autoridade de board durante operações, revalida observação concorrente; falha/interrupção tem tratamento explícito. Guia distingue propor, pedir movimento e mover. Não inferir corrida resolvida por inspeção. [C:v2/governance; C:v2/conductor; S3-R-017/018/104]

Governed é pedido explícito, distinto de tarefa normal; aprovação vincula apresentação, resposta do owner, contexto, revisão/policy/task e reservation. P verifica evidência corrente na reserva e uso, compondo validação/plano/contexto/Session. Playbook acrescenta preparação de checks separada da admissão, profiles/tiers e rereview delimitado; lanes não examinadas não são PASS. [H C:approval; C:governed-task; C:v2/governance/dispatch; P C:v2/governance/reservation; S3-R-075/111]

Arsenal exige contexto e autoridade efetiva; schema/descriptor não são grant. surfaceHash é drift FNV-1a, não segurança; digest de observação não autentica prosa, custo desconhecido permanece HOLD. P adiciona export lazy e caminho de perfil protegido para host autorizado; não comprova disponibilidade/enforcement. [A:contract; A:registry; A:governance/HOST-BINDINGS.md; B:packages/core/src/tool/maestro-arsenal.ts; S3-R-068/251]

## 5. Conhecimento distribuído e corpus do repositório

| Classe | Disposição no pin |
| --- | --- |
| Código compilado e nove prompts em `src/seats/prompt/*.txt` | Fazem parte do produto; cada definição importa o prompt. |
| `seat.skills` | P unifica fontes em `modules/specialists/<id>/skills`; team compartilhado; módulo virtual embed. Lucy declara quatro roots e catalog.check no build. |
| Playbooks | H 48 arquivos/cinco roots; P sete roots (+modernization, skill-evaluation), diagnostics e evidence-contract declarado. Validação do conteúdo, não teste de instalação. |
| `docs/**`, `.orchestra/skills/**`, AGENTS | Ficam no repositório. Guias de usuário ainda não são publicados; manutenção/ownership não deve ser adicionada a `seat.skills`. |
| `script/seat.ts`, testes e fixtures | Ferramentas/evidência para contribuidores. Scaffold escreve definição, prompt, barrel e árvore inicial, mas não qualifica um especialista nem é loader de plugins em runtime. |

[B:AGENTS.md; C:seats/seat; C:seat-skills-module; C:playbook-content; C:v2/skill-sources; C:script/seat; B:apps/cli/script/packaged-skills.ts]

H exige UTF-8, membership e conteúdo regulares, embed Bun/Node e cache por versão/digest. P valida catálogo de Lucy no build e oferece digest de packaged-skills. Testes declarados cobrem Lucy e layout novo. Nenhum binário instalado executado. [C:seat-skill-content; C:seat-skill-root; C:seat-skills-module; B:apps/cli/script/packaged-skills.ts; S3-R-087/134/010]

**Residual contract delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** A regra de staffing/card fica em CallerGateV2.seatFailure: aplica-se a novo dispatch; continuações passam pelos próprios checks de reserva/workflow/resume. No dispatch manual do Maestro, sem reserva ou workflow, um writer retomado com writeRoots tem os novos paths confrontados com as áreas atuais e recebe novo binding de roots; o guia declara que omitir paths torna a retomada read-only. Fresh writer fora dos seats deve informar writePaths, inclusive lista vazia para leitura. Card shipped/cut não pode ser reatribuído a outro seat/Session por uma continuação se já tem atribuição; o caso legado sem atribuição pode ser vinculado, e backlog/ready move a building. Para resultado de advisory reader (review profile sem review próprio), uma alegação de changes/checks invalida o card parseado; acceptance permanece pending e verification not-host-verified. Review de audit/diligence prende placement do parent e o runner de lead à localização/repositório capturados, recusando mudança observada; a prova é fonte delimitada, não execução de review, garantia de exclusão distribuída nem novo aceite. Somente Lucy registra o review governado conforme o guia; o guia não concede permissões.

Pinned sources: [modules/maestro/coordination/src/v2/governance.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/v2/governance.ts); [modules/maestro/coordination/src/v2/governance/caller.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/v2/governance/caller.ts); [modules/maestro/coordination/src/v2/governance/work-result.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/v2/governance/work-result.ts); [modules/maestro/coordination/src/v2/tools/review-engagement-runtime.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/v2/tools/review-engagement-runtime.ts); [modules/maestro/coordination/src/v2/tools/review-engagement.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/v2/tools/review-engagement.ts); [docs/guides/maestro.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/guides/maestro.md). Author-side supplement; no independent verdict, native binding or publication.

## 6. Limites e conflitos que o próximo nível deve preservar

- **Lacuna funcional comprovada:** `maestro_record_result_decision` sempre termina em `HOLD work-result-unavailable` após o gate. V2 carrega WorkResult no resultado estruturado de Task, mas não tem a identidade de tool-part e o registro necessários para essa decisão. Resultado do worker não é aceite durável. [C:v2/tools/result]
- **Continuação:** recusas H permanecem delimitadas; P aguarda registro de background e monta review estruturado/blocked. Workflow host delega transferência a `workflow/transfer.ts`; equivalência e recuperação não verificadas. [C:v2/governance; S3-R-105/127]
- **Conductor:** H limite 10 leituras por drain e microedições medidas, sem promessa de patch atômico. P reserva slots e usa geração/revisão para concorrência, contabiliza falha e foreground dispatch; sem prova de atomicidade distribuída. [C:v2/conductor; S3-R-104]
- **Compatibilidade:** alias histórico de backend, leitura de eventos de versões anteriores e projeções históricas de profiles continuam existentes. O rótulo “Legacy and compatibility: none” do README não é descrição suficiente dessas compatibilidades internas. [C:README.md; C:roster; C:v2/governance/records; C:v2/governance/logical-task]
- **Fronteira Atlas/seat:** conflito H de Memory somente backend não se resolve por guia. P adiciona Lucy como leitora de contexto e marca review separado de research; roots agora unificados. Scope/verification do filho são contrato de spec, não prova instalada. [S3-R-032/099/103]
- **Conflito de comentário:** `v2/seats.ts` menciona standalone sem árvores; o root reconhece `ORCHESTRA_SEAT_SKILLS_EMBEDDED` e o build standalone o define. A falha de carga é real, mas não autoriza concluir que todo standalone carece de seats. Nenhum binário foi executado neste L1. [C:v2/seats; C:seat-skill-root; B:apps/cli/script/build.ts]
- **Fronteira Claude:** pré-requisito de playbook H permanece histórico; P host declara memória governada limitada e novos helpers. Comparação direcionada; não transportar todas as garantias antigas. [S3-R-052/057/250]

**Residual guide/governance delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** Os prompts e skills dos quatro especialistas exigem o próprio pacote de orientação e distinguem trabalho concluído de bloqueio. Patty e Rosie declaram mudanças e checks somente dentro dos paths atribuídos; Rosie não decide comportamento. Billy e Frankie emitem avaliação consultiva fundamentada, sem alegar execução, edição ou aprovação, mantendo changes/checks vazios. O playbook exige cards para os dois writers, escopo explícito e retomada da child correspondente. O inventário de skills conta paths rastreados; packaging e loading têm provas próprias. Os fixtures atuais acrescentam asserções de roster, exclusividade de skills, validação de frontmatter e nomes, dispatch com card/roots, retomada e resultado sem verificação de host; a fixture de quota Lucy registra o compartilhamento do limite de descritores ao importar evidência anterior, não um novo orçamento. A alteração declarada da versão de fast-xml-parser é identidade de dependência, não equivalência comportamental. O teste de foco preserva a distinção entre retorno ao chat e intenção posterior. Estes são contratos/asserções de fonte, sem execução ou aprovação inferida.

Pinned source identities are enumerated in the accompanying residual-governance-guides-04 ledger. Author-side supplement; no independent verdict, native binding or publication.

## 7. Cobertura e ponto de partida para L2

Coverage H: 424 paths (325 Maestro, 99 associados): 175 implementações, 75 testes, 7 fixtures, 48 playbooks, 9 prompts, 6 configs, 2 READMEs, 2 licenças/attribution, 1 gerador; associados 10 skills, 84 docs, 5 mocks. Inspeção H: 73 paths da população e 7 fronteiras. Não é censo P. Antigo verification-plan.ts tem custódia H, mas sucessor equivalente não comprovado (S3-R-130).

**Uso:** identidade/roteamento em roster+seats; admissão/escopo em governance; aprovação em reservation; workflow na ponte Relay; Arsenal e packaging em seus donos. P guide acrescenta workspace de registros históricos, reports/evidência, modernização, skills e diagnóstico; não equivale a execução ou autorização. [S3-R-018/076]

**Lacunas:** revisão estática; testes/gerados/instalação, concurrency, review receipts, equivalência de transferência/verificação e consumidor independente pendentes. Pareceres H só valem para corpo H. Nenhum novo PASS/binding/publicação.


**Incremental merge delta — dev `d373b3b5c59b17fafa49c4cc55e25a967c633052` (#1959).** Delta de empacotamento: o verificador de conteúdo de skills compara as roots reais com as skills declaradas do seat/team; rejeita diretórios órfãos, colisões do nome achatado, metadados frontmatter inválidos, nome incompatível, profundidade acima de quatro e mais de dez filhos diretos. Nós internos exigem when/not-when não vazios. A qualificação de catálogo/seat do PR #1959 é delimitada; declarar, empacotar ou materializar uma skill não concede autorização de ferramentas. Preservar o ownership dos seats e o restante do contrato Maestro.

Sources: [modules/maestro/coordination/src/seat-skill-content.ts](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/modules/maestro/coordination/src/seat-skill-content.ts); [docs/audits/launch-readiness-final-2026-12-08.md](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/docs/audits/launch-readiness-final-2026-12-08.md). Existing exact-tree qualification: [#1959 / 48206777035](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48206777035), 103 applicable jobs successful and one applicability skip on the merged tree, non-sandbox scope only. Evidence is reused only for the stated scope; this draft has no new semantic vote or native admission.



## Evidência incremental — merge #2013

No alvo `bb503fc413e8356a83b57f2595d553df0b8a9ebf`, a implementação do Board e do registro de ferramentas não mudou neste merge. O novo teste de `board-tools.test.ts` exercita o registro real: cria duas issues, usa o `number` retornado por `board_issue` como número em `board_read`, confere id, number, ref, título e seat, e exige recusa do valor string. A prova em Linux no run 49333069122 (snapshot `3fa0d8b35037d26d1214837f288e48cad1520abb`) registra esse caso PASS, no conjunto de 10 PASS/0 fail, e o controle Omni isolado PASS. O teste qualifica o contrato no escopo sintético, não demonstra que Maestro realizará o handoff corretamente em um turno real. O histórico 47809572332 registra entradas inválidas repetidas, sem implementação ou review; não reinterpretá-lo como sucesso. O novo launcher separa o preflight sem modelo da tentativa futura, que não é evidenciada por este merge. Autoridade e guardas anteriormente descritos permanecem no alcance original; não há novo aceite semântico ou publicação.

## Board issue handoff after [#2017](https://github.com/gustavomhss/hugr-orchestra/pull/2017)

When `board_issue` returns an issue, its output includes `board_read` with the project key and integer issue number. The numeric form requires an integer, including on the subsequent read. Creating or updating the issue still leaves the read outstanding. The handoff grants no dispatch authority.

[Run 49438248322](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49438248322) recorded an integer on issue creation and a quoted number in the following read. The refusal ended the attempt before delegation. The session export does not retain the provider response bytes.

With [#2024](https://github.com/gustavomhss/hugr-orchestra/pull/2024), Maestro can reuse `issue.ref` as `board_read.card` and later as `task.card`. The Board tool resolves the key and number internally. Verify the returned card identity before dispatch. The numeric read remains available separately.

[Attempt 09](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49455080449) exposed a gap in the conductor. It rejected a task immediately after the Board returned the requested card. With [#2028](https://github.com/gustavomhss/hugr-orchestra/pull/2028), both components resolve the same selector. A successful card read records the exact project and issue for that session and drain. A project read alone cannot authorize a carded task. A write invalidates the read, and an overlapping read cannot restore it. [Hosted regression coverage](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49457083313) reproduced the denial on the prior conductor and passed on the corrected source.

## Entrada e encerramento da revisão da Lucy

Na [tentativa 10](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49458243905), a resposta de entrada não pôde ser interpretada e o cartão bloqueado continha um veredito nulo. O [PR #2031](https://github.com/gustavomhss/hugr-orchestra/pull/2031) inclui nas instruções de entrada os dois formatos válidos de `review-entry`. No encerramento, o host fornece o escopo exato e os resultados das verificações. Um cartão `blocked` precisa descrever o impedimento e omitir o campo `verdict`. A validação permanece estrita.

## Evidência local de testes na revisão de PR

Na revisão nativa de PR, o Maestro inclui comprovantes locais de testes executados por ele e pelos seus filhos diretos de backend. O identificador da revisão inclui esses comprovantes. A mesma solicitação com evidência diferente ganha identidade própria. A repetição sem mudanças usa os fatos retidos. [C:modules/maestro/coordination/src/v2/workflow/review-session-tests.ts, C:modules/maestro/coordination/test/lucy-session-tests.test.ts]

## Instruções do Maestro nativo

O prompt padrão reúne regras permanentes, catálogos das capacidades anunciadas, procedimentos aplicáveis e estado do turno. A sessão preserva a base inteira. Uma solicitação sem ferramentas pode omitir equipe, guia e skills sem apagar essas fontes. O usuário pode continuar substituindo o prompt. Os motores hospedados conservam o caminho próprio de entrega.

## Descoberta por seat

O Maestro começa com as operações elegíveis de cartão, despacho e skills. Uma delegação concluída expõe os atalhos de verificação. O pedido de revisão abre os de evidência e decisão. Um especialista começa com o subconjunto autorizado de leitura, busca, skills, alteração e execução. A ferramenta discover_tools aceita uma raiz, um caminho ou um nome exato. A seleção só altera as definições anunciadas. As operações preservam os controles originais e o catálogo respeita as restrições da sessão.

## Instruções progressivas por papel

O Maestro mantém as regras permanentes e os limites de delegação. O índice de skills e os procedimentos acompanham as ferramentas do turno. Uma consulta a /instructions em discover_tools recupera a orientação detalhada do próprio papel. O registro local associa os exemplos aos prompts nativos instalados. Uma substituição personalizada mantém o texto do dono. O backend recupera o exemplo completo na verificação e a revisão rápida usa o cartão da etapa de entrada antes do parecer final.

## Operações de planejamento (#2019, `93942453`)

`modules/maestro/arsenal/src/registry.ts` registra cinco operações com efeitos declarados vazios e imports explícitos. `plan-wind-tunnel` calcula impacto no grafo fornecido. `plan-revision-diff` preserva os caminhos de cada revisão separadamente. `plan-option-core` procura um conjunto mínimo de restrições que bloqueie todas as opções declaradas; uma matriz parcial não certifica o bloqueio. `plan-handoff` compõe uma proposta para Task ou Relay e `plan-proof-map` compara instruções e verificações com os critérios fornecidos, sem executá-las.

A lista de autoria em `packages/core/src/tool/upstream-arsenal.ts` passa de 13 para 18 operações. O host em `packages/core/src/tool/maestro-arsenal.ts` confere o resultado serializado das cinco novas operações contra os limites de linhas e bytes UTF-8 antes de chamar `afterExecute`. Se não couber, recusa o resultado em vez de admitir uma versão truncada.

## Orçamento de contexto por turno

O papel, a fase e os nomes admitidos orientam a seleção local de ferramentas; um pedido explícito por uma folha do navegador mantém os esquemas originais, mesmo acima da meta indicativa. O Maestro continua sujeito às regras de autorização, ferramentas da etapa e limites já existentes. A estimativa não amplia esses direitos nem impõe teto de geração. A tela fixa de uma revisão por etapas ou de um fluxo Relay não é substituída por uma navegação que gastaria a única chamada necessária. A expansão de instruções considera o catálogo realmente admitido, não apenas os cinco esquemas visíveis. Abrir uma página ampla garante os esquemas originais para a ação pedida; depois do uso, o foco volta a ser avaliado. A ausência de um nome em índice parcial não é uma recusa.

A expansão autenticada de /instructions no turno nativo com orçamento materializa também o schema original de skill se admitido, sem retirar a folha ou grupo aberto. Uma dependência de fase pequena pode evitar uma segunda navegação; identidades explícitas e correspondências MCP significativas conservam prioridade. A orientação fixa e a expandida conservam o layout compacto não limitado do catálogo admitido. Nenhuma dessas decisões mexe em permissão, regras do dono, aceite, identidade de recibos ou superfície fixa.

## Continuação de verificação tipada (desativada por padrão)

O Maestro nativo e de nível superior pode entregar a partir de um teste bash efetivamente concluído apenas se existir um plano independente, pré-admitido e durável. A fronteira opcional permite status e diff somente leitura com recibos do host, orçamento e custódia próprios. Não inventa etapas de inferência, não altera autorizações do Maestro, não faz add/commit e não publica candidato. Esta fase termina no candidato com evidências retidas: não dispara uma segunda inferência nem coloca referências em um prompt. A decisão posterior exige leitor autorizado e admissão própria, ainda não implementados. Ainda não existe adaptador produtivo habilitando essa continuação.

## Continuação P1b de custódia e decisão (opt-in, desativada por padrão)

Esta etapa implementa a composição opcional que faltava na fase anterior: perfil Linux de imagem selada, oráculo fixo que lê JSON como dados (não executa código do candidato), journal autenticado com testemunha monotônica fornecida pelo host e leitor do dono. O D1 exige a identidade do Bash genuíno e o recibo emitido pelo custódio; status/diff são leituras do host, cada uma com claim e publicação comprovadas. A decisão D2 não é disparada automaticamente: exige autorização explícita do dono, mesmo input original, tentativa nativa real e apenas o leitor efetivamente admitido. Páginas recuperam os bytes originais com hashes; falhas, revogações e incertezas mantêm HOLD. O perfil não cobre suites arbitrárias nem concede escrita, merge ou publicação. Nenhuma infraestrutura produtiva de confiança, key ou runtime é instalada. Economia de inferências e do payload é uma medição de fixture, não garantia universal nem faturamento.

## Delta incremental: fatos de controle registrados (default off)

O adaptador opcional de Frontier lê apenas registros já existentes, canônicos, com limite em SQL e vínculo ao input direto corrente do Maestro nativo: decisão de admission recalculada, plano PROPOSED unívoco e validação V3 ligada a plano/contexto/card/ator. O hash do contexto é vínculo registrado; não se recompõe evidência não persistida nem se consulta Git, Atlas ou FS. Estado VALID significa redução de checks registrados, não teste, revisão independente, Git atual, aprovação, grant ou autorização de dispatch. IDs, texto e bytes de evidência não entram no novo part. Token da ferramenta produtora precisa vir do objeto nativo canônico vigente, além de permissão somente leitura e revalidação do corte. Ausência/ambiguidade/revogação não cria autoridade. O mecanismo existente de Continuity continua único; não se cria retrieval, nova tool ou turno de inferência.

Smoke comportamental de composição: contribuições reais Maestro+Continuity em processo isolado, dados sintéticos, producer admission real, leitura nativa e compaction/recall reais; decisão scriptada condicionada ao wire atual (original, record fechado ou recuperação autorizada). Medidas de requests e bytes normalizados não constituem inferência/benchmark live ou billing. Recibo CI exato separado.

## Rivet identity consolidation

Rivet é a identidade pública única do ciclo de contexto e do estágio antes chamado Frontier. O fixture de runner usa a flag canônica e o prefixo Rivet; continua verificando o produtor real, permissões e resultado registrado. Fatos admissíveis continuam fechados, somente leitura e off por padrão. Nenhuma autorização, execução, nova coleta ou evidência original é inferida do nome.

## Rivet–Atlas: handoff privado delimitado

O handoff Rivet–Atlas não concede autoridade ao Maestro nem ao modelo: o host opta por identidade exata do Board, tentativa nativa e seat, policy configurada/live e destino privado. Um checkpoint de memória deve ter sido produzido/admitido pelo tool canônico e estar realmente no repositório landed. Preview e preparação não são prova de entrega. [docs/specs/rivet/atlas-handoff.md]

## Delta de robustez do Rivet

O Maestro continua dono da atribuição e fila do Board, não recebe nova autorização implícita do digest. A publicação candidata exige a visibilidade e grant atuais; o fechamento do base e a recuperação distinguem novo push de registro já landed. Um checkpoint origin-bound precisa ter sido deliberadamente incluído no commit privado da tarefa, sem staging automático de Memory pelo handoff.

## Qualificação da navegação nativa de Task

A jornada determinística do Task de planejamento não presume que a primeira seleção de tools exponha `task`. Quando ausente, usa o `discover_tools` realmente oferecido, abre o nome exato, verifica a página recebida e que o nome exato de Task foi anunciado no pedido seguinte, e só então executa o único Task. Os recibos nativos do pai, o filho único, as raízes de escrita vazias e a ausência de adoção ou dispatch indevido continuam exigidos. A projeção de fatos usa o mesmo `SessionEvent` reexportado pelo entrypoint público de Session; não muda a cadeia de evidência ou o catálogo de tools.

**Sucessor de custódia nativa (25-12-2026; candidato local `14c6ac22ee40cc337d694001a4a7d74285a31344`).** A identidade de Task não muda: `taskPromptID` aceita estruturalmente `sessionID`, `assistantMessageID`, `toolCallID` e a child Session, delegando ao mesmo hash JSON com domínio; o ajuste da assinatura não altera retry, dispatch ou autorização. Para memória tipada, a ligação do owner delegado exige o input admitido/promovido e seu evento/linha reais, mais a prova causal da chamada Task nativa do pai (progress, Called e journal correspondentes). Só `parentID`, um ID sintético ou nomes semelhantes não bastam. A saída Task validada precisa selecionar o filho direto no mesmo projeto/member. Quando o `task_id` lógico difere do filho efetivo escolhido pela governança, exige-se progress real do mesmo pai/assistente/call antes do terminal, admissão determinística da criança e timestamps coerentes `called <= progress <= admission <= terminal` (não se comparam seqs de Sessions distintas; promoção pode vir depois). O inventário advisory lê apenas estado escalar do filho atestado, remove a entrada do trabalho quando a observação nativa é idle, e revalida identidades e provas externas pela fence; não lê o prompt/bruto do filho nem aprova resultado, reabre trabalho ou concede novo dispatch. Fontes neste pin: `packages/core/src/tool/task.ts:445–450,596–604`, `packages/core/src/session/working-memory-receipts.ts:38–115,130–156,298–390,395–485`, `modules/continuity/src/v2/working-memory/native-inventory.ts:63–80`, `modules/continuity/src/v2/working-memory/native-projection.ts:52–95`.

Os fatos fechados de Frontier continuam opt-in/default off, distintos da memória de trabalho. O teste de composição nativa atual compara o mesmo caso Maestro com a memória tipada habilitada em ambos os braços (Facts OFF versus Facts ON) e um controle separado sem Rivet, sem empobrecer a memória para forçar um ganho. O part adicional não é nova autorização, execução, coleta Atlas ou prova de original. O checkpoint interno tipado da Session também não substitui o registro/checkpoint do handoff privado Atlas descrito acima. Fontes: `packages/core/src/flag/flag.ts` (`rivetDecisionContext`), `packages/core/src/session/runner/llm.ts:514–549`, `apps/cli/test/frontier-native-behavior.test.ts` e `apps/cli/test/fixture/frontier-native-behavior.ts`. A qualificação privada e os números delimitados estão em S4; nenhuma inferência paga, economia universal ou avanço de governança é atestado por este delta.

## Identidade física do review nativo Lucy — sucessor 2026-12-26

Em `a3437fbb1913568e9624522f1503dcf81882b007`, a captura/revalidação do repositório para o review histórico Lucy em `modules/maestro/coordination/src/v2/tools/review-engagement-runtime.ts:repository` usa o testemunho host BigInt de `FSUtil.physicalIdentity` nos cinco diretórios já vinculados (worktree, git-dir, common-dir, objects, cwd). O comparador forte recusava o antigo stat numérico mesmo para repositório idêntico; a assinatura tipada de `LocationMutation.sameIdentity` agora impede novo consumidor desse tipo no build, sem relaxamento em runtime. Origin, canonical paths, hold de placement e autoridade do runner/audit/diligence não se alteram; não se redefine Task, fila Board, handoff Atlas, ordem de execução, revisão de conteúdo ou grants.

Prova nativa privada direta: no source público anterior `942dff73d3f8c663dae2b4ad387989f4fc2377a2` / tree `fef13a0c03294fc96ec8ca581c075c77dfef653f` com somente o patch dos testes novos, cinco passaram e dois falharam no controle intacto pela razão `engagement-placement-changed`. No candidato `66d9b5c72334d16209e8c02eb6624b50980c0179` / tree `d769262b0180b03841ca3fc0b27515fcbf602195`, 7/7, 67 asserts, 103 execuções Omni reais, zero delegadas: recheck estável e HEAD legítimo positivo; substituição física de `.git` no caminho original mantendo graph/blob/placement Git recusada e fonte original restaurada; witness de tipo inválido, inode zero ou indisponível recusado na captura e revalidação. A qualificação dos seis grupos completos e o CI hospedado corrigido continuam pendentes. Fonte da prova: `modules/maestro/coordination/test/lucy-engagement-source.test.ts`; nenhuma nova autorização, aprovação de conteúdo ou prova de provider real.

## Native Board — scoped source maintenance (aggregate)

Maestro governs canonical WP/campaign authority and reviewed Task DAG. Archie authors exact five-axiom Task plan/workflow; independent Lucy review/grade and immutable artifact are evidence, not authority. Exact owner-pinned policy, General advisory and named package coverage are required for official WP closure; model claims cannot release dependencies.

Consolidated native Board code slice, feature-gated; controlled host and local test evidence is distinct from real sandbox/provider, production rollout and native Genesis qualification. Source code tree `0322eedcb40dbbb9958bd20f6d6f8cf9977ab301`. Direct source anchors: `modules/maestro/coordination/src/upstream-result.ts`; `modules/maestro/coordination/src/v2/board-native-admission.ts`; `modules/maestro/coordination/src/v2/board-native-evidence.ts`; `modules/maestro/coordination/src/v2/board-native-insights.ts`; `modules/maestro/coordination/src/v2/board-native-integration.ts`; `modules/maestro/coordination/src/v2/board-native-mandate.ts`. The exact mode/blob stamps for all affected paths and direct keys are in [updates.json](../../updates.json). Prior historical claims, holds and generation receipts above retain their original scope.

## Corrective Board module boundaries — 2026-12-27

The Board-origin admission, Task mandate, WP integration and planning host now import canonical public schema/Core facade exports rather than deep cohesive-module paths. The exact test-only Maestro facade supports the real controlled CLI qualification, not a new product API or alternative authority. Original retained-receipt, policy, generation, placement, review, grade and official closure checks remain. No live model, sandbox, production installation or full hosted qualification claimed. See the exact current source dispositions in [updates.json](../../updates.json). Prior historical claims and hosted receipts retain their original source scope.

## Windows native Board review custody — 2026-12-27

Legacy code-review binding now compares the physical canonical path of the absolute observed Git artifact root to the already canonical held worktree, rather than comparing two path spellings. The exact held base, tree, raw diff digest and changed-path list remain required; a missing, relative or different physical root refuses before binding. Signed review and historical replay still require the original native evidence. No change to Task-v3 frozen artifact identity, execution rights, approval or official closure. Controlled local legacy complete and revoke tests exercise the foreign/relative refusals and equivalent spelling of the same physical root. The prior hosted Windows failure remains historical, and corrected Windows qualification is pending. Source: `modules/maestro/coordination/src/v2/board-native-review.ts`; exact disposition in [updates.json](../../updates.json).

## Native Board current proof and independent qualification scenarios — 2026-12-27

Combined native mandate validation now performs one full current-context acquisition at its final physical boundary rather than repeating an earlier complete acquisition. It still reads actual clean Git evidence, retained plan/admission/validation, exact base and the final full Git/Atlas context after merge-base, comparing the same selected validation and context values actually checked and reread. Standalone current validation and historical proof keep their existing ordering. A dedicated real fixture refused post-merge-base dirty bytes, same-ID context and validation A/B/A substitutions and a standalone changed default reference, preserving Board state, journal, queued input and model drains. No cached proof, changed owner policy, weakened security boundary or production activation.

The former exhaustive long test is now partitioned into independent native admission/abandoned-generation and root-evidence matrices, and a fresh continuous two-Task actual native path. The continuous path officially accepts the root, pins the dependent to the actual accepted predecessor commit, accepts it, composes the exact chain and records General's advisory; the positive closure and stale-owner policy cases remain independent genuine lineages, not preaccepted seed state. The original negative controls remain in the discovered matrices and the dependent/integration tail. Actual local controlled admission matrix 351 assertions, root-evidence matrix 508, continuous official closure 679, stale-policy hold 676; all original deadlines and real Omni, zero delegated. Signed fixture grade remains controlled evidence, not real authored/package execution or live model qualification. The actual sandbox preflight still holds. Local compiler proof covers changed production files; full/focused spec compiler was resource-limited. Hosted Windows remains unqualified. Exact source dispositions in [updates.json](../../updates.json).

Subsequent exact scoped five-spec typecheck: the shared native Lucy callback explicitly declares its existing scoped effect requirement; the expected physical path uses the actual AbsolutePath constructor without changing the compared bytes. After these fixture-only type corrections the pinned one-checker compiler exited zero. Prior resource-limited whole-package attempts remain historical, not full-package qualification.

The full current Maestro compiler subsequently exited zero. After the fixture-only type fixes, the exact merged-base continuous journey without the profiler passed locally in 162.99416 seconds (679 assertions; 6083 actual Omni spawns, zero delegated). This is a single local controlled observation, not a hosted benchmark or live sandbox qualification; the earlier profile is historical.
