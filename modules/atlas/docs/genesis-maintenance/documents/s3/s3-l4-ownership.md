# S3 L4 — ownership e fronteiras de mudança

H: **Estado no momento da produção (2026-11-28T06:38:33Z):** `CANDIDATE_UNRELEASED` / `REVIEW_REQUIRED`. Fonte fixa: `gustavomhss/hugr-orchestra@1cde2ff7a71bcf7aecb5d030917b577165135d38`. Este artefato atribui responsabilidade no pin; não cria grants, não substitui CODEOWNERS/owner approval e não prova composição em runtime. P: comparação estática `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Este é um sucessor candidato, não admitido; afirmações/citações H salvo P explícito; IDs S3-R remetem às notas 18–24.

H: **Proveniência no momento da produção (2026-11-28T06:38:33Z):** nova adoção/correção por `/root/s3_l4_producer`, execução `15cc9853-0e71-4950-8813-0bfb66f82c8a`, protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`. O input é o alternativo `s3-provenance/files/bodies/l4-ownership.md` (hash e bytes em `response.json`); os originais superiores, seus prompts e aceites históricos não foram recuperados. L1/L2 e L3-adoption-v1 estão liberados conforme atestado da principal nesta execução; o corpo L3 selecionado tem SHA-256 `17c3d7fdd7f693d66eefc29df3928d5bda449387db77a016a9b7b1f3cc3f0b99`. Estados antigos nos predecessores descrevem seu momento de produção; os recibos externos posteriores determinam sua liberação. Isso permite produzir L4, sem conceder aceite a este corpo. Recibos externos sobre seus bytes exatos determinarão sua liberação futura; o produtor não concede aceite. Runtime/CI/live nesta adoção: `NOT_RUN`. P: predecessores diretos candidatos (não aceitos): `s3-l3-flows` SHA-256 `f5806cefc6656a183fcb00e5ab7f4344ca11b184bf0190797e735f36794e75e7`; `s3-l1-maestro` SHA-256 `652118440362cc53e6878538a4492dcb7c45cd5678d33d41c3e0ee23b7bc29f3`; `s3-l1-integrations` SHA-256 `eb20b061db0aabce13ac5e08ad3229524bf5efe6c6ba7d9b210710151e16be39`. O L4 só pode ser submetido após a admissão dos predecessores. Não transferir pareceres H para bytes P.

## 1. Regra central

Ownership acompanha a fonte autoral e a fronteira que aplica o contrato. Maestro coordena e mantém vínculos, mas não absorve implementação de produto, persistência Core, autoridade do owner, adapters, Relay, Dock ou Janitor. Um fluxo transversal deve manter vários owners explícitos em vez de escolher um “dono global”. P: propostas/pedidos de movimento são responsabilidades declaradas dos seats não-review; Maestro mantém movimento/atualização do plano. Lucy declara papel próprio de review e Archie de hook draft inativo. Não transferir grants, execução ou aceite a partir de descriptor/guia. [S3-R-017, S3-R-083, S3-R-088, S3-R-095, S3-R-117]

## 2. Matriz de ownership

| Superfície | Owner/fonte de verdade | Responsabilidade | Não possui |
| --- | --- | --- | --- |
| identidade/roster/seat profiles | Maestro coordination + composição Core | IDs canônicos, charters, staffing, floors, gates e projeção de seats | credenciais de provider, Sessions paralelas ou autoaprovação |
| aprovação e Task governada | objetos/governance Maestro sobre Session Core | revisão/hash, reply do owner, reservation, permission snapshot, admit/beforeTurn/settle | permissão genérica ou bypass de ToolSafety |
| Session e execução | Core/ExecutionHost | criar/retomar Session, turns, tool execution e lifecycle | semântica autoral de skills ou settlement Relay |
| skills de especialistas | owner da árvore `modules/specialists/<seat>/skills` ou package correspondente | conteúdo autoral e compatibilidade do seat | módulo virtual gerado ou grants externos |
| embed/extraction de skills | owner do gerador/runtime Maestro/CLI/desktop | membership, bytes, virtual module, targets, digest/cache | conteúdo de domínio da skill |
| adapter Claude | `modules/engine-adapters/claude-code` sob contratos Core | tradução do Turn, hooks, provider lifecycle e refusas provider-specific | criar autoridade, permitir Agent/Task ou substituir Session Core |
| Relay | `modules/relay` e workflow host que o compõe | profiles/policies, arms/WPs, gates, ledger/receipts e settlement | Sessions provider, credenciais Dock ou rollback de efeitos externos |
| Dock | `modules/app-dock` + composição desktop | transport/interface, canal, token por launch, lifetime/reaper | credenciais inventadas ou limpeza genérica de processos |
| Janitor | `modules/janitor` + sink do host | scan/report read-only | remover, matar, reiniciar ou resolver efeito Dock incerto |
| capability assets | `modules/capability-assets` | catálogo, provenance, source qualification e destinos reservados | conexão, autenticação, grant, conformance/live acceptance |
| Atlas Memory de seats | código Maestro/Core para owners permitidos | gates para backend/jimmy/archie/live e contexto/memória | autorização de seat arbitrário ou prova de runtime por spec |

## 3. Mudança transversal: dispatch Maestro → Claude → Relay

A mudança deve ser decomposta:

1. **Maestro/governance:** identidade, revisão, approval, reservation e caller/owner gates.
2. **Core:** child Session e lifecycle.
3. **Claude adapter:** tradução e refusas específicas; `Agent`/`Task` continua proibido.
4. **Tool owner:** schema/handler e `authorize`/`execute`.
5. **Relay/workflow:** definição, checks, receipts e settlement.
6. **Owner/reviewer:** decisão humana e revisão independente.

Nenhum desses passos autoriza o seguinte por inferência. Um playbook carregado não concede approval; uma approval não executa tool; uma tool concluída não fecha workflow; settlement não substitui revisão semântica. P: reservation inclui checagem delegada de freshness de plano/contexto/validação/binding. Review local solicitado pelo owner não é admissão governada, e structured review result não é settlement. Transferência do arm e serve foram extraídos; preservar seus owners e verificar módulos delegados antes de afirmar comportamento equivalente. SDK/host/MCP têm mudanças de lifecycle/identidade e comparação parcial. [S3-R-011, S3-R-053, S3-R-057, S3-R-075, S3-R-105, S3-R-111, S3-R-127, S3-R-244]

**Delta de dependência — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410` (#2008).** Os quatro especialistas agora são staffed: Patty/Rosie executam com write roots atribuídos (ausência de paths não amplia acesso); Billy/Frankie revisam de modo consultivo read-only, sem commands, edição, approval, publicação ou delegação. Rosie não decide comportamento de produto. O roster não transfere o gate de Maestro/Lucy ao worker. No workflow human, owner decide via `workflow_approval`; o host Maestro/Core vincula e revalida Task/plan/placement/posição, e Relay aplica checks e settlement. Nenhum desses owners herda a autoridade do outro; Atlas Memory não se amplia por staffing. Evidência reutilizada: ledger das rodadas 05/06 e fontes pinadas no registro deste delta. Não constitui nova aprovação ou execução.

## 4. Mudança de skill

- O owner da árvore autoral mantém texto e estrutura.
- O owner de `SeatSkillContent`/gerador mantém validação e captura.
- O owner de `SeatSkillRoot`/packaging mantém embed, extraction e cache.
- O owner do seat/profile mantém grants e compatibilidade de execução.
- Relay só participa quando um resultado Relay consome os bytes como input real. Link de navegação não lhe transfere ownership nem invalidação.

Editar o `*.gen.ts` diretamente cruza a fronteira errada. Colocar a orientação apenas em `.orchestra/skills` atende contribuidores, não o seat shipped. P: root comum `modules/specialists/<id>`, validação de catálogo de Lucy e regressões declaradas Bun/Node pertencem à fronteira de packaging; novos passos CLI e saída digest não provam binário instalado. Jimmy tem seis realocações exatas, um documento alterado e um contrato histórico sem sucessor atual demonstrado. [S3-R-009, S3-R-010, S3-R-077, S3-R-087, S3-R-099, S3-R-134]

## 5. Labels, assets e autoridade

### Label

O owner pode alterar a apresentação do backend por `labelEnv` (precedência maior) ou `agent.backend.name`; o ID `backend`, routing, config key e proveniência permanecem. Valor inválido cai para o default do roster. Maestro não é renomeável nessa superfície.

### Capability assets

Os 32 itens catalogados podem ser avaliados individualmente, mas o catálogo é data-only. Ownership do asset cobre provenance e conteúdo adaptado, não credenciais, conexão, autorização, conformance, produção ou economia. Uma pergunta que peça confirmar tudo live e estimar dólares deve receber abstention: usage/custo são `UNKNOWN` sem baseline e medição.

## 6. Atlas Memory e conflito documental

O baseline de código aceita Atlas Memory apenas para `backend`, `jimmy`, `archie` e `live`; o gate continua restrito a owner nativo/localidade. Uma spec antiga backend-only é evidência histórica/conflito documental, não motivo para apagar os três owners atuais nem para liberar qualquer seat. A manutenção correta preserva: P: leitura de contexto Atlas inclui Lucy na declaração do reader; isso não estabelece que Lucy tenha mutation/ownership Memory, nem que todos os entrypoints aplicam o mesmo gate. A lista histórica de quatro owners fica H, sem nova certificação de runtime. [S3-R-103]

- código observado e descriptors atuais;
- spec/path antigo com sua época;
- limite dos quatro IDs;
- ausência de prova runtime/CI.

## 7. Handoff mínimo

Cada mudança deve registrar:

- fonte autoral e owner;
- consumidores reais e se a aresta é build, semântica ou navegação;
- IDs/Session/permission snapshot relevantes;
- gerados/cache afetados;
- checks positivos e negativos;
- receipts e estado de runtime/CI;
- conflitos históricos preservados;
- desconhecidos (`UNKNOWN`/`NOT_RUN`).

Não transfira ownership porque um diretório tem muitos arquivos, um documento o menciona ou Maestro coordenou o trabalho. P: Dock acrescenta resultados tipados e documentação de browser/native/screenshot; autoridade e compatibilidade permanecem separadas de catálogo/registro. Relay Python preflight e cache têm owner no wrapper e não substituem settlement nativo. Nenhuma fronteira foi exercitada neste intake. [S3-R-006, S3-R-019, S3-R-039, S3-R-168, S3-R-179]

## Evidência local de testes na revisão de PR

O Core mantém os comprovantes. O Maestro seleciona os que pertencem à revisão e a Lucy avalia a evidência. A verificação local registra o resultado de um comando anterior. Os controles obrigatórios do repositório mantêm autoridade própria. [C:modules/maestro/coordination/src/v2/workflow/review-session-tests.ts, C:modules/maestro/coordination/test/lucy-session-tests.test.ts]

## Native Board — scoped source maintenance (aggregate)

Project owner supplies explicit campaign scope and versioned acceptance policy; one Maestro controls each acquired canonical WP. Archie plans, independent Lucy reviews, backend specialist Relay executes/grades, General advisory does not close. Exact Maestro official Task/WP acceptance and resource/predecessor gates govern successor preparation; no default human decision or duplicated execution.

Consolidated native Board code slice, feature-gated; controlled host and local test evidence is distinct from real sandbox/provider, production rollout and native Genesis qualification. Source code tree `0322eedcb40dbbb9958bd20f6d6f8cf9977ab301`. Direct source anchors: `modules/maestro/coordination/src/v2/board-native-admission.ts`; `modules/maestro/coordination/src/v2/board-native-evidence.ts`; `modules/maestro/coordination/src/v2/board-native-insights.ts`; `modules/maestro/coordination/src/v2/board-native-integration.ts`; `modules/maestro/coordination/src/v2/board-native-mandate.ts`; `modules/maestro/coordination/src/v2/board-native-package.ts`. The exact mode/blob stamps for all affected paths and direct keys are in [updates.json](../../updates.json). Prior historical claims, holds and generation receipts above retain their original scope.

### Scoped native plan-repair continuation (2026-12-31)

The implementation uses existing owner-gated native start and the independently recorded review receipt, not a direct owner approval of the plan. No new authority, scheduler, model or cost policy; no change to default feature activation.

### Scoped actionable hold evidence (2026-12-31)

Owner clarification and Task correction remain distinct from approval. These read projections reveal needed information and independent findings without granting execution or changing feature defaults.

### Native admission clarification generation (2026-12-31)

Owner clarification is an explicit statement of missing facts, not an admission outcome, owner approval, or direct permission to execute. The same canonical WP and Maestro retain ownership; only an unstarted no-wake Archie generation can be superseded, and native Maestro re-evaluation plus fresh independent review govern the next step. Prior history and all Task/Relay authority remain intact.

### Native Task FIX_FIRST repair — 2026-12-31

The correction cannot originate from a human grade, generic revoke/new mandate, REJECT or missing analyzer. The current Maestro-scoped Task context and actual signed FIX_FIRST authorization remain authoritative, and neither repair nor independent APPROVE is official closure.
