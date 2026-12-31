# Relay — L1: superfícies, contratos e limites verificáveis

**L1-B, S3.** H: `1cde2ff7a71bcf7aecb5d030917b577165135d38`; protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`, execução `bdac971f-e4ee-40e5-ad9b-30d659303bab`. P: comparação estática `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Citações H salvo P; paths relativos a `modules/relay/`, ou raiz se packages/docs/guides/specs/.orchestra. `sources.json` e `review-evidence.md` são históricos; deltas P no intake 20. Sem novo aceite, teste, binding ou publicação.

## 1. O que existe e quem decide

Relay avalia checklists ordenados de work packages (WPs), decide avanço/repetição/escalada e registra fatos num ledger encadeado. O resultado vale para os controles efetivamente declarados e executados. Uma declaração do agente, um comando trivial, um hash íntegro ou um rótulo “review” não comprovam qualidade geral. Sprint é o plano; WP é uma unidade com ID estável; macro agrupa WPs planos. A ordem do array continua sendo a ordem de execução. Keep-best refaz controles anteriores aceitos; não congela arquivos nem restaura snapshots. [`README.md`; `SPEC.md:21–55`; `src/arm/round.ts:107–211`]

Há três superfícies que não se substituem:

| Superfície | Entrada e consumidor | Autoridade e limite |
|---|---|---|
| Motor nativo TS | `src/index.ts`, exports de `package.json`, Core/Server | Arm, Gate, Ledger, Audit, authoring, judge, hooks; Core injeta portas de processo, sandbox, Git, projeto e configuração. P acrescenta export de harness de teste, não entrada produtiva. |
| Drivers shell e ferramentas Python standalone | `bin/relay-arm-hook.sh`, `bin/relay-gate`, `lib/relay-gate.sh`, `bin/relay`, daemon e ferramentas | Contratos próprios, preservados como ferramentas e oracles de regressão. CLI não administra agentes; daemon usa o CLI. Existência dessas ferramentas não implica que a UI nativa as execute. |
| Python LangGraph | `lib/orchestra_relay.gated()` e CLI | Approval/check/retry, ledger externo SHA-256 autorrelatado; P amplia preflight e guardas de roteamento/cache. Separado do authoring Python antigo e do motor nativo. |

A cadeia nativa instalada usa Server `HttpApi`, `RelayDocuments` e o store de projeto `<Global.data>/relay/<projectID>/authoring.sqlite3`. O antigo par `bin/relay-api` / `lib/relay_authoring/cli.py` foi retirado; os módulos restantes de `relay_authoring` sustentam regressão/paridade, não as rotas instaladas. Não classificar todos os arquivos Python como aposentados. [`docs/python-runtime-disposition.md`; `packages/core/src/relay.ts:174–193`; `packages/server/src/handlers/relay-document.ts`]

## 2. Mapa contratual das famílias

`coverage.json` atribui todos os 3.700 caminhos a uma disposição, família e need do enum Atlas. Este mapa reúne necessidades; não transforma cada arquivo golden em uma necessidade nova.

| Família / entradas | O que entra → o que sai; fronteira útil |
|---|---|
| Arm e estado — `src/arm/*`, hook shell | Token, sprint, metadados, estado e avaliação → posição, ledger, feedback e disposição. Identidade, lock, retries e release pertencem à avaliação. |
| Gate e JSON — `src/gate/*`, `src/json.ts`, `lib/relay-gate.sh` | Checklist selecionado, workdir e parâmetros → veredictos/falhas nomeadas. JSON estrito e writer compatível com jq têm regras próprias; não trocar serialização de bytes assinados por `JSON.stringify` casual. |
| Ledger e auditoria — `src/ledger/*`, `src/audit.ts`, `bin/relay`, `benchmark/verify_ledger.py`, `bin/relay-note` | Registro → cadeia; cadeia/plano → integridade, controles, drift, problemas e uso. `relay-note` pertence ao gate-core, não concede autoridade ao chamador. |
| Judge — `src/judge/*`, `benchmark/judge.py`, `calibrate_judge.py` | Critério/contexto → resposta/votação ou indisponibilidade. Stub e calibração não são revisão independente. |
| Authoring — `src/authoring/*`, `lib/relay_authoring/*` | Documento/skills → sprint ou snapshot hook, diagnósticos, versão publicada. Store nativo usa adaptadores SQLite Bun/Node; o Python fica como referência de regressão. |
| Hooks — `src/hook/*`, `src/authoring/hook.ts` | Instalações habilitadas + evento → ações ordenadas. Planejador puro; Core aplica efeitos e permissões. Hook não é o workflow que Maestro executa. |
| Profiles — `bin/relay-profile.py`, `profiles/*.yaml` → `*.sprint.json` | YAML é fonte; JSON vizinho é compilado. Critério sem mapping gera lacuna, não controle fictício. Compilar um campo/kind não prova suporte pelo driver. |
| Policies — `bin/relay-policy.py`, `policies/*` | Bundles → controles prependidos a cada WP. Preprocessamento é explícito, não obrigatório em todo harness. Há conflito real de IDs repetidos com lint/audit. |
| Spec library — `bin/relay-spec.py`, `specs/*` | `meta.json+sprint.json` parametrizados → instância, lint e comparação de emenda. Não executa os controles; atribuição `--signed-by` não é assinatura criptográfica. |
| Autodecompose — `bin/relay-autodecompose.py` | Coleta pytest → draft por arquivo/nodeid, com cap e rollup. Precisa revisão humana de cobertura; coleta não equivale a execução dos testes. |
| Daemon — `bin/relay-daemon.py` | HTTP eval/ask/answer → CLI e arquivos persistentes. Não é host nativo de authoring nem fronteira autenticada. |
| Telemetria — `bin/relay-corpus.py`, `relay-dash.py` | Traces retidos → registros/estatísticas e visão de frota. Corpus exclui cadeias quebradas; dashboard é leitor. Integridade não autentica autoria nem calcula cobrança real. |
| Planning — `tools/criterion`, `tools/edd/*` | Artefatos de plano → critérios mecânicos; graph sugere ordem/conflitos. `criterion` trata SKIP/ausência como falha, sem decidir mérito do plano. |
| Specification / design — `tools/spec/spec-check`, `tools/design/design-check` | Registries/rastreabilidade e mapa de intenção → checks estruturais, quotes e reconciliação. Não provam escolha dos requisitos, valor dos cenários ou ausência de steering sutil. |
| Research — `tools/research/*` | Captura datada/hasheada, registros, memo e comandos → verificações/replay. Snapshot prova os bytes recuperados; não a verdade da fonte. Replay compara saída stripped ou só exit quando isso foi explicitado. |
| LangGraph — `lib/orchestra_relay/*` | Builder + gates → grafo instrumentado e ledger externo. Limites específicos na seção 7. |
| Benchmark / exemplos | Drivers, campanhas, judge_cases, results; `demo/*`, `examples/fleet-chain/*` | Entradas e evidência de experimentos/scripted runs. Não demonstram qualidade de modelo, sigilo de holdout ou fan-out confiável por existência. |
| Governança/docs | `AGENTS.md`, `docs/skills.json`, skills, index, checkers | Ownership/testes/deps; checks estruturais. P amplia catálogo de testes LangGraph; revisão fria e execução exigem recibos próprios. |
| Empacotamento e compatibilidade | `package.json`, `bunfig.toml`, `tsconfig.json`, requirements, metadados | Superfícies públicas e ambiente de desenvolvimento. Dependências runtime diretas do pacote: Schema e Effect; `#sqlite` resolve por runtime. |

H: `docs/skills.json:3–30`, `docs/python-runtime-disposition.md`, contratos dos executáveis, `docs/spec-library.md:19–52`, `docs/guardrails.md:9–62`. Catálogo de ferramentas não é inventário completo TS. P: `docs/skills.json:30` acrescenta nove arquivos de testes, sem execução.

## 3. Entradas e semântica dos controles

Exigir IDs de WP estáveis e controles globalmente únicos ao autorar. `checklist` ausente/null/[] pode produzir avaliação sem controles; nonarray é defeito de extração. ID de controle vazio/NUL ou assert inválido interrompe antes desse controle; veredictos anteriores podem existir. Controles comuns rodam em ordem declarada, sem parar numa falha ordinária; falha de registro obrigatório interrompe a sequência. [`src/gate/control.ts:71–99,197–220`; `lib/relay-gate.sh:248–278`]

- **`cmd`:** não vazio prevalece sobre `judge`; o status final do programa inteiro decide. `false; true` pode passar. Tabs/LF internos e finais fazem parte do programa/oracle. `assert` é texto de relatório, não código decisor.
- **`judge`:** sem cmd válido, usa critério/contexto e opcional diff/paths. Falha semântica bloqueia apenas com `blocking:true`; default é advisory. Critério/scope declaradamente inválidos são falhas nomeadas. Falha de aquisição de diff em item advisory continua advisory.
- **`host_check` nativo:** o gate-core deixa ao arm; o dry check falha sem registrá-lo. Arm chama callback registrado, na ordem dos controles. Só status pass passa; callback ausente, erro, resposta fora do schema ou timeout de 60 s falham. Guarda `host_check`, revision e event_id da proveniência; oracle é hash de `host_check:<nome>`.
- Campos `type`, `model`, `rubric` e `output_contract` não instalam um avaliador tipado nos drivers shell. `self_check` só fornece perguntas. Review só lembra leitura fria; não cria outro contexto. `human` é aceito pelo compilador de profiles mas o arm o trata como kind desconhecido.
- Hash de oracle comum cobre cmd exato, ou critério mais paths brutos; não inclui `blocking`, contexto, modelo, base ref ou todo o plano. `artifact` opcional resume paths/conteúdo/ausência, não o diff completo.

[`SPEC.md:64–113,192–207,327–336`; `src/gate/control.ts:246–290`; `src/gate/check.ts:74–96`; `src/arm/round.ts:252–293`]

O judge TS lê somente `relay.judge.*`, com backend stub/api; não herda credenciais do provider nem oferece CLI. API não segue redirects; timeout de uma chamada é 60 s. Voto exige maioria estrita; empate falha e amostra indisponível aborta o ballot. Truncamento é voto com evidência parcial. O prompt que diz “independent auditor” não comprova independência: registros levam `non-independent`. Python standalone conserva stub/api/cli e seleção por ambiente; não transportar esse contrato para o nativo. [`src/judge/config.ts:8–65`; `src/judge/api.ts:45–82`; `src/judge/ballot.ts:43–69`; `SPEC.md:265–309`]

## 4. Drivers, execução e estado

| Driver | Controles atuais e regressões | Estado/saída |
|---|---|---|
| Arm TS | Checklist; anteriores cmd e host_check com pass registrado, sem repetir host check já capturado na mesma avaliação. Sem DoD legado. | Token explícito; posição por ID. Outcomes estruturados, incluindo busy/refused/defect/parked/noop/revision-drift. `all-gates` pode percorrer gates sob o mesmo lock. Só `complete` remove o HOLD de conclusão. |
| Arm shell | Checklist; cmd anteriores com pass registrado. | Prefere agent_transcript_path existente; token explícito ou marcador único. `position` é ID; counter é espelho. Bloqueio JSON pede continuação; stdout vazio e exit 0 também podem ser recusa, defeito, conclusão ou escalada. Lock ocupado: exit 3. |
| `relay-gate eval` | Checklist atual, depois DoD; depois todos os cmd/checklist e DoD anteriores. | Counter inteiro; 0 advance/complete, 1 gate-fail, 2 escalate, 3 busy. Escalada não cria latch awaiting-human do arm. Erro de entrada pode não ter JSON. |
| `relay-gate check` | Só checklist selecionado; sem regressão. | Não registra veredictos, avança ou cobra retry; ainda executa efeitos dos comandos/judge e cria/adquire lock. Posição nomeada sobrepõe counter. |
| Benchmark hook | DoD atual, depois checklist; regressão só DoD anteriores. | Counter inteiro; `RELAY_GATE=off` avança sem controles. Não generalizar seus dados ao runtime nativo. |

Com stdout vazio, confira arm `state`, stderr e `relay verify`; runner parado não comprova conclusão. [`README.md:110–117`]

[`src/arm/evaluate.ts:24–63,116–126,222–254`; `src/arm/round.ts:107–211`; `SPEC.md:39–55,385–391`; `bin/relay-gate:183–325`; `bin/relay-arm-hook.sh:40–100,583–608`; `benchmark/relay_hook.sh`]

**Porta instalada.** H: AppProcess/ToolSafetySandbox, ambiente delimitado; timeout workflow 15 min/check, hook Verify/Test now 60 s, host_check/judge API 60 s; shell standalone não promete timeout. P passa ambiente do comando explicitamente à fronteira sandbox; params não são grants. Isolamento completo não comprovado. [H `packages/core/src/relay.ts:38–48,219–257`; `src/gate/shell.ts:14–28`; `SPEC.md:98–101`; P `packages/core/src/relay.ts:235–244,445`]

ArmCreate cria por staging+rename e aceita repetição idêntica, recusando conflito do mesmo token. Rebind nativo exige arm ainda não avaliado, bytes iguais, execução compatível e run lock; não é migração arbitrária de um run. Loader recusa symlink/tipo/tamanho acima de 512 KiB e mudança de tamanho/mtime durante a leitura. ArmState resolve ID completo primeiro, depois sufixo após primeiro ponto, depois compatibilidade sem LF final; CR permanece identidade. Não confundir esse resolver com autenticação. [`src/arm/create.ts:26–88,96–136`; `src/arm/load.ts:9–46`; `src/arm/state.ts:28–65`]

Budget 3 permite três reblocks e escala na próxima falha; regressão isolada no arm tem budget separado. Rodadas idênticas podem ser compactadas como gate-fail-repeat sem cancelar cobrança de retries. Release com motivo registra human-release antes de consumir o arquivo/resetar; refaz o mesmo WP, sem dispensar controles. No standalone, o mesmo usuário do SO pode editar release/plano/estado: texto de motivo não autentica aprovação. [`SPEC.md:223–257`; `src/arm/evaluate.ts:67–89,267–276`]

**Incremental merge delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410` (#2008).** O passo human deixou de ser uma espécie genericamente não executável na composição nativa de workflow. O host adquire a Task/arm/plan/Location vinculados, revalida a revisão e solicita ao dono uma decisão explícita de workflow_approval; não usa provider message, grant salvo, aprovação de Bash ou texto do agente. O pedido tem limite de 15 minutos. Após consentimento, revalida owner/child placement, revisão mais recente, source grounding e posição. A transição só aceita o objeto de aprovação nativo vinculado ao token/binding/settlement (ou reconcilia disposição assinada pendente). Arm evaluate admite human apenas em workflow com boundary human do host e fora de all-gates. Checks, inclusive host_check obrigatório, continuam aplicáveis. Recusa/timeout mantém decisão pendente; resume exige decisão atual, salvo reconciliação de uma disposição durável já autenticada. A regra não habilita aprovação humana arbitrária em hook/standalone arm.

Pinned sources: [modules/maestro/coordination/src/v2/workflow/host.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/v2/workflow/host.ts); [modules/maestro/coordination/src/v2/governance/workflow-admission.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/v2/governance/workflow-admission.ts); [modules/relay/src/arm/evaluate.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/relay/src/arm/evaluate.ts); [modules/relay/src/arm/settlement.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/relay/src/arm/settlement.ts); [packages/core/src/relay-workflow-transition.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/core/src/relay-workflow-transition.ts); [packages/core/src/relay-workflow-session.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/core/src/relay-workflow-session.ts); [docs/guides/workflows.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/guides/workflows.md). [Merged PR #2008](https://github.com/gustavomhss/hugr-orchestra/pull/2008). Existing evidence remains scoped to its own source; no fresh product test, semantic vote or native publication.

## 5. Auditoria, persistência e recuperação

A cadeia acrescenta `gen/prev/seq/mac/h`, com h no último membro raiz. Verificador lê os bytes assinados sem reserializar, exige sequência e links, rejeita chaves duplicadas inclusive escapadas/aninhadas, Números especiais lexicais inválidos e downgrade de modo. Writer tem gramática/normalização própria; não presumir que aceitar append equivale a verificar toda a cadeia anterior. `.chain.lock` serializa append; `.run.lock` serializa avaliação daquele diretório. Nenhum protege arquivos de trabalho contra escritores externos. [`src/json.ts:53–80`; `src/ledger/chain.ts:35–115`; `src/ledger/verify.ts:60–131`]

SHA-256 simples pode ser refeito por quem controla o diretório. HMAC exige chave correta e ajuda apenas quando chave/escritor confiável ficam separados do produtor. Core mantém chave de projeto fora do ambiente dos checks; não inferir isolamento contra todo processo do mesmo usuário. Remover a cauda pode deixar prefixo válido em ambos os modos; completude exige âncora externa do último head. [`SPEC.md:338–367`; `packages/core/src/relay.ts:568–604`]

| Pergunta | Porta e interpretação correta |
|---|---|
| “Os registros formam cadeia íntegra?” | `LedgerVerify` / `benchmark/verify_ledger.py`: 0 inclusive ledger vazio/prefixo não terminal; 1 quebrado/recusado; 2 ausente. |
| “Há aprovação auditável dos controles registrados?” | `RelayAudit.verify` / `bin/relay verify --json`: 0 para conjunto determinístico final pass, terminal completo e sem defeitos/drift detectados; 1 integridade quebrada; 2 íntegro porém não auditável. |
| “Corresponde ao plano alcançável?” | Exigir também `oracle_recheck.status == "ok"`. Sem sprint, not-run pode acompanhar exit 0; sprint fornecido/descoberto ilegível é invalid. IDs adicionados/removidos e oracles alterados produzem diverged; legado sem oracle produz unverified. |
| “Qual o problema ou uso registrado?” | `problems` e `cost` não verificam integridade. Ausência de uso medido resulta `total:null`, não custo zero. Saída ausente/ilegível é falha de execução. |

O relatório de controles usa o último checklist-item, não o último regression-item; drift observa ambos. Judge não decide sozinho o exit do audit. No TS, workflow-disposition só herda evento terminal anterior quando sourceSeq coincide com seq imediatamente anterior. Auditoria não refaz checks nem prova artefatos atuais, independência do revisor, conclusão de cada WP, DoD ou cada campo do plano. [`src/audit.ts:119–194,277–290,779–787`; `SPEC.md:393–422`]

Registros obrigatórios precedem estado/counter/retry correspondentes, mas efeitos de comandos podem já ter ocorrido; append parcial ou falha posterior de escrita permanecem possíveis. Shell ainda tolera falha de alguns registros auxiliares/archives; TS endureceu esses caminhos para defect. Não há promessa geral de transação, fsync ou rollback. `ArmSettlement.Boundary` deixa identidade/recibos duráveis com o chamador: before pode devolver avaliação já salva; disposição precede writes; repair exige lock e nomes seguros. Isso não prova “exactly once” de efeitos arbitrários. [`SPEC.md:368–383`; `src/arm/settlement.ts:13–69`; `test/golden/PARITY-EXCEPTIONS.md` WP6-5]

Recuperação nativa de lock exige diretório de lock anterior ao processo, não detido por avaliação local; registra gate-recovered antes de remover. Não remove lock jovem nem resolve automaticamente conflito de identidade/planos. `Relay.evaluate` recusa arm ligado a workflow com WORKFLOW_NATIVE_SETTLEMENT_REQUIRED; progressão deve atravessar transição nativa governada. Recuperar lock, liberar arm e reparar disposição são operações diferentes. [`packages/core/src/relay.ts:374–418,491–519`]

## 6. Authoring, hooks e material gerado

Graph compile transforma cadeia ordenada em WPs planos e fases contíguas em macros; start não vira WP e fica fora das fases. Budget de authoring é inteiro 0–99. IDs de controles são únicos no workflow, controle vazio é recusado, skill pode combinar/substituir instruções com binding de hash. Parâmetros de tools viram `tools` do WP; enforcement pertence ao host. Atlas knowledge conserva seleções globais/por WP; limites e autoridade não nascem do texto importado. [`src/authoring/graph.ts:111–231`; `SPEC.md:434–458`]

Draft guarda diagnóstico; publish congela versão, não arma/agenda. Atualização exige identidade de versão, stale dá 409; check público exige Maestro. Instalação fixa snapshot, não acompanha edição. P skill declara Archie draft inativo vinculado à Location, sem publicar/instalar; teste/revisão do owner separados. [H `src/authoring/store.ts:125–214`; `packages/server/src/handlers/relay-document.ts:68–89,158–165`; `SPEC.md:424–442`; P `.orchestra/skills/relay-usage/SKILL.md:59–63`]

HookEvaluate planeja installs habilitados por ordem, condições/ações; Verify distingue Pass/Fail. Hook não é revisor frio ou WP human. P skill aponta `narrowStepTools` e `FlowPhase.description`; grants/execução dependem do host. [H `src/hook/evaluate.ts:7–8,41–107`; P `.orchestra/skills/relay-usage/SKILL.md:21–25`]

Nove profiles são embarcados. `bugfix, feature-launch, safe-refactor, tdd_feature, wp-execute` estão habilitados; `design, planning, research-v2, spec-decompose` são editáveis mas admission retorna 409 profile-tools-missing porque suas ferramentas não foram portadas. YAML descarta campos como protected/output_contract/loop; lint não mede completude de critérios. Bundles de policy repetem IDs em WPs: lint rejeita duplicate-control-id e audit do sprint pode retornar SPRINT-INVALID. É conflito preservado, não coverage validada. Quoting do spec renderer não torna seguro interpolar params arbitrários em Python embutido ou shell já entre aspas. [`src/authoring/store.ts:253–339`; `docs/profiles.md:26–48,66–92`; `docs/guardrails.md:29–35`; `docs/spec-library.md:24–52`]

**Claim-level maintenance — #1977, current dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** A apresentação de authoring possui uma fronteira de interação própria: o combobox filtra entradas, restringe a navegação a opções habilitadas e limita o índice quando o conjunto muda. Mantém a opção ativa visível ajustando apenas o scroll da lista; Escape limpa busca antes de fechar, Enter não aceita repetição, e fechar restaura foco ao opener ou canvas somente se o drawer ainda possui o foco. O menu de canvas seleciona controles habilitados e mantém navegação por teclado, com fallback ao menu. Selecionar uma opção de authoring não autoriza despacho nem altera por si o contrato de execução; persistência, publicação, aprovação humana e settlement continuam no host/Relay. Reaproveitar os 44 casos da lane Relay no CI de #1977 em seu alcance original.

Pinned current sources: [packages/app-shell/src/orchestra/relay/add-panel.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/app-shell/src/orchestra/relay/add-panel.tsx); [packages/app-shell/src/orchestra/relay/canvas-menu.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/app-shell/src/orchestra/relay/canvas-menu.tsx). Original integrated evidence [48239404389](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48239404389) remains at its exact candidate; no new product test or semantic vote.

**Residual contract delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** A composição do editor oferece human no catálogo normal; o linter do grafo exige ao menos um step que não seja inject/human, preservando a topologia linear. Detalhes exibem status/alerta, conteúdo e saídas com rótulos e direção de leitura próprios, sem atribuir autoridade ao UI. A declaração de sprint mantém a exceção native: human não é avaliado pelo ARM standalone. Na porta Core currentstep, human carrega instructions (ou WP id quando ausente); WorkflowCheckpoint.settlement distingue WorkflowSettlement de WorkflowApproval (request de permissão e posição esperada) e RecordedKind inclui human. A avaliação native identifica o tipo de settlement, exige binding, exclui modo all-gates nessa transição e preserva as verificações de materialização/posição e a custódia de disposição; os helpers de estado tipam falhas de I/O e distinguem file/directory. A SPEC e os guias registram decisão one-time, recusa/interrupção/timeout sem avanço, checks restantes e reanudação explícita; são contrato, não execução. Cinco dos nove templates são declarados executáveis pelo guia atual; não confundir oferta do editor com disponibilidade de todos os templates.

Pinned sources: [modules/relay/SPEC.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/relay/SPEC.md); [modules/relay/docs/authoring-sprints.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/relay/docs/authoring-sprints.md); [docs/guides/relay.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/guides/relay.md); [modules/relay/src/arm/state.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/relay/src/arm/state.ts); [packages/core/src/relay-workflow-currentstep.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/core/src/relay-workflow-currentstep.ts); [packages/core/src/relay-workflow-evaluator.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/core/src/relay-workflow-evaluator.ts); [packages/schema/src/relay-arm.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/schema/src/relay-arm.ts); [packages/schema/src/relay-ledger.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/schema/src/relay-ledger.ts); [packages/schema/src/relay-sprint.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/schema/src/relay-sprint.ts); [packages/app-shell/src/orchestra/relay/catalog.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/app-shell/src/orchestra/relay/catalog.ts); [packages/app-shell/src/orchestra/relay/details-workflow.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/app-shell/src/orchestra/relay/details-workflow.tsx); [packages/app-shell/src/orchestra/relay/graph.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/app-shell/src/orchestra/relay/graph.ts). Author-side supplement; no independent verdict, native binding or publication.

## 7. Integrações externas e evidência preservada

Daemon recebe exatamente sprint_path ou sprint inline, workdir/state_dir; delega ao CLI. Eval retorna HTTP 200/409/423 por advance/fail/escalate; busy sem outcome utilizável dá 500. Ask/answer possui pré-check e estado próprios, não deduplicação de todo efeito. Default loopback não cria autenticação, TLS ou confinamento de caminhos. [`docs/daemon.md:9–34,79–94`; `bin/relay-daemon.py:14–37`]

LangGraph gated insere approval/check/retry; H ledger por thread/node/attempt/event, relê decisões; retomada exige checkpointer durável. Check 600 s; judge advisory, sem aprovação autenticada/HMAC. P preflight e guarda de control outputs reforçam aprovação/check; cache por política não compartilha decisões entre instalações. Não inferir rollback de efeitos, equivalência nativa ou cobertura universal. GUIDE/SPEC/README declaram contrato, não teste. PLAN/EXPERIENCE não instala canvas export, app approval, middleware, gate isolado ou CrewAI. [H `lib/orchestra_relay/__init__.py:28–88,95–183,215–259`; `specs/relay-langgraph/PLAN.md:11–19`; P `__init__.py:32–34,77–109`, README:41–47, SPEC:426–445, `docs/guides/relay.md:98–100`]

**Residual guide/governance delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** Os playbooks Relay/workflows e as skills arm-hook, authoring, blast-radius e design agora registram a separação entre decisão explícita em workflow native e recusa de human no standalone. A orientação mantém pacote-verificação/cold-review no último passo e relata cinco templates executáveis entre nove; o design continua limitado por ferramentas ausentes. O índice docs atualizado é uma declaração de hashes da documentação, não execução. Os fixtures acrescentam proposta/transfer, aprovação explícita mesmo sob policy allow, preservação de bytes na recusa e nova solicitação, ausência de avanço standalone, publicação de human junto a trabalho, identidade dos controles finais e rejeição de identidade de aprovação sem vínculo. A fixture de hook declara recusa antes de admissão/wake se a identidade do projeto mudar. As provas são descrições de código de teste, não resultado executado nesta manutenção. Nem o guia, nem uma fixture, nem o índice de documentação conferem autoridade de owner ou aceitação de workflow.

Pinned source identities are enumerated in the accompanying residual-governance-guides-04 ledger. Author-side supplement; no independent verdict, native binding or publication.

### Cobertura e profundidade

População H: 3.700 entradas reconciliadas. 3.330 golden: arm 1.255, audit 692, authoring 393, check 211, judge 211, ledger 543, JSON 6, external 9, generate 6, raiz 4. 66 fixtures; 304 outros paths. Coverage preserva blob, família e profundidade. Não representa execução atual, censo P ou 3.330 interpretações. [`population-B.json` → `coverage.json`; `test/golden/FORMAT.md`]

O ORACLE do **repositório** fixa 14 fontes Python/shell, com metadados de ferramentas/geração. Conferência SHA-256 dos 14 arquivos capturados: **14/14 correspondem**; recibo `oracle-pins-static-check.json`. Isso não é executar geradores nem a suíte. Goldens, fixtures, judge_cases e resultados não foram alterados. PARITY-EXCEPTIONS documenta divergências TS: tokens explícitos, ausência de archive, host checks, JSON mais estrito e mudanças de authoring/store, entre outras. [`test/golden/ORACLE`; `test/golden/PARITY-EXCEPTIONS.md`]

RESULTS histórico: agregado N500 M não é sweep/comparação R/D ou first-pass. TS/Python/fixtures/geradores são rotas de teste; nenhum rodou aqui. AGENTS exige CI; P altera só orientação de terminal, não Relay. Docs guard/index prova estrutura, não semântica. EXP-RELAY é migração histórica. [`benchmark/RESULTS.md:1–8,65–107`; `bin/check-docs.py`; `bin/gen-doc-index.py`; P `AGENTS.md:192`]

**Uso:** localizar família na coverage, capturas H e contrato do driver; aplicar só deltas P sustentados, atualizar SPEC/skill/testes pertinentes, preservar evidência. Julgamento independente e consumo seguem pendentes.

## Catálogo no passo publicado

O vínculo Relay avalia a resposta terminal válida do assistente, não cada turno do provedor. Quando um turno válido executa ferramentas locais e publica duravelmente todos os seus resultados com sucesso, o runner continua no mesmo work package antes de chamar o settlement do Relay; vale para `tool-calls` e também para `stop` acompanhado dessas ferramentas. Steer por si só não adia a avaliação. Uma falta de resultado local bem-sucedido, um `tool-calls` sem continuação local ou um término inválido não autoriza a avaliação de sucesso; erro ou interrupção conserva o caminho de recusa/interrupção. O runner entrega diretamente o conjunto de ferramentas permitido pelo passo, sem uma resposta intermediária de navegação. As verificações de ferramentas, comandos e permissões continuam no caminho de execução.

## Limite da continuação nativa

A continuação de verificação tipada não se aplica a etapas de workflow Relay, sessões de escopo fixo, sessões filhas ou execution hosts. A entrega, a autorização, o conjunto de ferramentas por etapa e os recibos do Relay não são reinterpretados como atos mecânicos do Maestro.

## Exclusões do P1b

A composição opcional de custódia Linux e o leitor de decisão do dono permanecem restritos ao Maestro nativo e de nível superior, fora de workflows Relay publicados, sessões filhas, escopos fixos e execution hosts. Uma admissão explícita e restrita para D2 não reinterpreta o contrato do passo Relay, seus recibos, regras, orçamento ou permissões. Nenhuma ativação produtiva ou ampliação da superfície Relay foi adicionada.

## Rivet identity consolidation

Rivet unifica a identidade de continuidade e contexto de decisão, sem alterar o workflow Relay, sua autoridade, passos, guardas, recibos ou exclusão de execução protegida. Um fato registrado recuperável não é uma autorização nem conclusão do Relay.

## Rivet–Atlas: handoff privado delimitado

O handoff privado não é novo hook Relay nem fase de workflow. Histórico protegido de WorkflowBound é excluído deste perfil; nenhum turno normal chama Atlas, e os gates governados do Relay permanecem separados. [docs/specs/rivet/atlas-handoff.md]

## Delta de robustez do Rivet

O record e os gates existentes de Relay/Board continuam separados de uma futura origem Atlas: um gate verde não concede o handoff; a prova privada e a permissão atual são verificadas nas fronteiras. A falta de objeto do candidato local pode ser reconciliada somente pela prova do base canônico com ancestralidade/marca exatas; nenhum marcador inválido ou candidato desconhecido ganha nova publicação.

## Native Board — scoped source maintenance (aggregate)

Relay stays backend-only linear signed execution/grade custody. Actual Task binding includes exact generation, logical Task/mandate, physical placement and retained Session. Controlled signed grade and exact ledger replay do not rerun commands; native acceptance uses immutable artifact separately. Actual sandbox unavailable remains held.

Consolidated native Board code slice, feature-gated; controlled host and local test evidence is distinct from real sandbox/provider, production rollout and native Genesis qualification. Source code tree `0322eedcb40dbbb9958bd20f6d6f8cf9977ab301`. Direct source anchors: `modules/maestro/coordination/src/v2/governance/workflow-admission.ts`; `modules/maestro/coordination/src/v2/workflow/host.ts`; `packages/core/src/board/metric-facts.ts`; `packages/core/src/board/metric-period.ts`; `packages/core/src/board/native-session.ts`; `packages/core/src/board/native.ts`. The exact mode/blob stamps for all affected paths and direct keys are in [updates.json](../../updates.json). Prior historical claims, holds and generation receipts above retain their original scope.

## Signed-grade and accepted-artifact boundary — 2026-12-27
The immutable Git object/ref verification now batches only exact retained content-addressed observations with literal native Git and unchanged direct-reference/CAS, physical repository and signed-grade authority. No Relay grading, arm holder, capability, ledger, sandbox, provider or evaluation rule changes. Actual SHA-1/SHA-256 object custody local tests passed; existing controlled grade and live sandbox HOLD distinction retained. Current actual local 19/4062, hosted Windows unqualified.

## Integrated Board and Relay continuation evidence — 2026-12-28

Exact integrated source d7e7bcc01c60301e32a31235f7225ad363ba6c2d preserves all 21 upstream functional added/removed lines in exact order and the distinct Board-specific early return and transport checks. Actual local upstream continuation and Relay evaluator/binding tests passed 51/431, including all 12 new continuation cases; this focused group made no Omni spawns and does not qualify Omni. Actual native retained Board stage and runner plus complete two-Task formal journey passed 3/945 with 3504 real Omni spawns and zero delegated; stage 3.507 s, retained runner 18.488 s, formal journey 183.489 s at original 600-second limit. Actual missing-socat shell gate remained HOLD and controlled signed acceptance/official closure proof remained separate. No fresh hosted Windows or production qualification. The direct actual Node planner automatically discovered the additional Core file (106 unit jobs, 13 E2E); existing seven Windows Maestro budget lanes and all test/scheduler deadlines are unchanged. Actual planner/cache contract 34/566.

## Native Board Workbench consolidation — 2026-12-29

No change to Relay dispatch, placement, reservation, generation, execution, grading or custody predicates. The UI-facing WP mandate indicator applies only to legacy WPs without the canonical Task graph; Task-specific evidence and existing raw WP mandate refusal are unchanged. Actual focused local Core 5 cases / 34 assertions, App Shell Board 51 / 379, and native controlled v2/v3 2 cases / 517 assertions (74.37574 s root evidence, 3.57168 s v2 grant, 79.80 s total; Omni 2525 native, 0 delegated) passed on this source. Real sandbox preflight remained HOLD for missing socat; controlled signed grade/acceptance fixture is not a real package execution claim.

## Explicit native owner decision answer — 2026-12-31

Owner question resolution uses the existing Board event and canonical decision in one transaction, outside Relay. It introduces no Task mandate, holder, permission, worktree, package verification, grade, accepted artifact, integration or official closure authority and does not dispatch a Task. The existing Relay predicates and prior receipts remain unchanged.

### Scoped actionable hold evidence (2026-12-31)

The additive Board read exposes verified non-approval Task findings, not a new Relay generation, grant, candidate basis or grade. Existing Task authorization/custody remains unchanged.

### Native admission clarification generation (2026-12-31)

This admission-only continuation is before a plan or Task exists. No Relay grant, Task correction generation, workflow reservation, execution, grade, candidate acceptance, WP integration or official closure predicate changes. Existing independent Task findings remain read-only and bound to their actual review.

### Native Task FIX_FIRST repair — 2026-12-31

A verified Task FIX_FIRST must grade cold-review FAIL on the existing exact Relay arm, with its real checklist and package/permission/sandbox requirements, before another queue can be recorded. The actual signed gate-fail advances attempt/ledger exactly once; exhausted or unavailable evaluation stays held. No rearm, retry-budget reset or cold-review pass substitution. The later signed grade binds the fresh independent review and actual cursor; official accepted Git parent remains the original authorized base.
