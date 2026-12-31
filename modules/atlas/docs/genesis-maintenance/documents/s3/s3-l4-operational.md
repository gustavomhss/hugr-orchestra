# S3 L4 — diagnóstico e operação sem adivinhação destrutiva

H: **Estado no momento da produção (2026-11-28T06:38:33Z):** `CANDIDATE_UNRELEASED` / `REVIEW_REQUIRED`. Fonte fixa: `gustavomhss/hugr-orchestra@1cde2ff7a71bcf7aecb5d030917b577165135d38`. Este runbook organiza inspeção e recusas; não executou o produto. P: comparação estática `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Este é um sucessor candidato, não admitido; afirmações/citações H salvo P explícito; IDs S3-R remetem às notas 18–24.

H: **Proveniência no momento da produção (2026-11-28T06:38:33Z):** nova adoção/correção por `/root/s3_l4_producer`, execução `15cc9853-0e71-4950-8813-0bfb66f82c8a`, protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`. O input é o alternativo `s3-provenance/files/bodies/l4-operational.md` (hash e bytes em `response.json`); os originais superiores, seus prompts e aceites históricos não foram recuperados. L1/L2 e L3-adoption-v1 estão liberados conforme atestado da principal nesta execução; o corpo L3 selecionado tem SHA-256 `17c3d7fdd7f693d66eefc29df3928d5bda449387db77a016a9b7b1f3cc3f0b99`. Estados antigos nos predecessores descrevem seu momento de produção; os recibos externos posteriores determinam sua liberação. Isso permite produzir L4, sem conceder aceite a este corpo. Recibos externos sobre seus bytes exatos determinarão sua liberação futura; o produtor não concede aceite. Runtime/CI/live nesta adoção: `NOT_RUN`. P: predecessores diretos candidatos (não aceitos): `s3-l3-flows` SHA-256 `f5806cefc6656a183fcb00e5ab7f4344ca11b184bf0190797e735f36794e75e7`; `s3-l1-maestro` SHA-256 `652118440362cc53e6878538a4492dcb7c45cd5678d33d41c3e0ee23b7bc29f3`; `s3-l1-relay` SHA-256 `7a3a4be0ae01b0880a41326a97a9d6b1d45bd47657b00ffd1336541cb47285e0`; `s3-l1-integrations` SHA-256 `eb20b061db0aabce13ac5e08ad3229524bf5efe6c6ba7d9b210710151e16be39`. O L4 só pode ser submetido após a admissão dos predecessores. Não transferir pareceres H para bytes P.

## 1. Ordem universal de diagnóstico

1. Fixe revisão, projeto, Location, Session e ID canônico do actor/seat.
2. Identifique a porta real: Core task, registry tool, provider built-in, hook direto, MCP/RPC, Relay driver, Dock transport ou scanner Janitor.
3. Leia estado e receipts antes de repetir a ação.
4. Confirme pré-condições materiais: approval/revision/child, permission snapshot, skill load, URL/token/channel, lock/ledger, source/generated/cache. P: acrescente readiness do modelo, freshness de evidência e origem do resultado de review. Estrutura ready, review card e scope declarado não provam operação realizada. [S3-R-050, S3-R-105, S3-R-111]
5. Classifique `success`, `failure`, `unknown-effect`, `stale-not-dispatched`, `unavailable`, `corrupt` ou `not-run`.
6. Só então escolha correção. Não use rename, allow local, token inventado, edição de golden ou cleanup destrutivo para atravessar o gate.

## 2. Claude recusa `maestro_record_plan_revision`

### Verifique

- actor/Session e owner da tool;
- profile floor, visibility e caller gate;
- se `maestro-run-governed` foi carregado com sucesso pela tool `skill` do MCP Orchestra **na mesma Session**;
- se o processo reiniciou e perdeu o Set in-memory;
- `PreToolUse` e `canUseTool` para o mesmo tool-use id;
- `turn.authorize`/`turn.execute`, approval e permission snapshot quando aplicáveis;
- Quando a aprovação for exigida, a resposta selecionada do owner deve ser genuína, ter `role=user`, pertencer à mesma Session e ser posterior à apresentação. Não pode existir qualquer mensagem intermediária com `role=user` (inclusive sintética); `reply-synthetic` e `reply-not-immediate` são recusas distintas. [Fonte: `modules/maestro/coordination/src/approval.ts:135–146`; L3 F2.]
- preset estrutural `claude_code`. P: SDK lazy/async, account status serializado e host reorganizado alteram lifecycle; as partes de host/MCP comparadas foram direcionadas. Diagnosticar pelo host/receipts do pin efetivo; não presumir preservação de toda a lista histórica de gates. [S3-R-053, S3-R-055, S3-R-057, S3-R-244]

### Caminho permitido

Recarregue a skill na Session correta quando esse for o único gap; corrija identidade/permission/approval pela porta owner; delegue via `mcp__orchestra__task`, criando child Session Core. P: validar evidência atual de reservation e policy efetiva; review local não equivale a admissão governada. Escalar discrepância ao owner sem ampliar autoridade. [S3-R-075, S3-R-111, S3-R-246]

### Não faça

Não use allow rule Claude como bypass, não renomeie a tool, não chame Claude `Agent`/`Task`, não trate `ToolSearch` como autorização e não confunda load do playbook com approval. `maestro_arsenal_*`/`maestro_workflows` podem dispensar o pré-load específico, mas continuam sujeitos aos próprios contratos.

## 3. Relay: stdout vazio, `verify` 0, recheck `not-run`

Stdout vazio é ambíguo. Verifique token/WP, state, lock, stderr, ledger/receipts e driver. `relay verify` exit 0 comprova apenas a integridade/consistência que esse audit verificou; não executa gates, não prova artefatos atuais e não converte `oracle_recheck.status=not-run` em `ok`.

Quando plan comparison/recheck é exigida:

- `ok` observado pode satisfazer a condição correspondente;
- com cadeia íntegra, `not-run` significa que nenhum sprint atual foi fornecido/descoberto; cadeia ou registros quebrados produzem outro `not-run` com a nota de comparação não executada;
- um sprint alcançável que não pode ser lido/decodificado ou cujo JSON/schema é malformado é `invalid`, **nunca** `not-run`;
- `not-run` é evidência ausente e `invalid` é evidência negativa; nenhum fecha a WP;
- fixture/golden divergente exige investigação do contrato, não edição para verde.

Diferencie lifecycle/campos de Arm TS, shell, `relay-gate eval/check`, benchmark hook e wrapper LangGraph/Python. Exit code parecido não os torna equivalentes. Para CI, a instrução literal do baseline é **“Tests run on GitHub Actions, never on this machine.”**; use `bun run test:ci ...` e registre o run observado, não apenas o comando. P: preflight de topologia Python e cache por policy são separados do native arm; catálogo de testes e export de harness não são receipts. Ausência de CI continua NOT_RUN. [S3-R-161, S3-R-168, S3-R-177, S3-R-179]

## 4. Relay: processo morreu depois de possível efeito

1. Congele retry automático.
2. Leia lock, state, ledger/receipts, stderr e alvo externo observável.
3. Separe efeito, disposição, receipt e aplicação de estado.
4. Classifique:
   - `observed-applied`: não repita; reconcilie state/settlement.
   - `observed-not-applied`: siga retry do contrato.
   - `stale-not-dispatched`: use apenas retry delimitado.
   - `unknown-effect`: HOLD/manual; obtenha evidência do efeito. Não repita automaticamente enquanto desconhecido.
   - `corrupt/unavailable`: repare a evidência antes de agir.
5. `release` é do arm parked, pelo caminho do owner: escreve o arquivo `release` sob o run lock; a próxima avaliação registra `human-release` antes de consumi-lo, reinicia retry, round e claim do gate e reavalia a mesma WP, sem dispensar controles. Não reverte efeito externo nem prova exactly-once. Recuperar o run lock é outra operação: `recover` só remove diretório anterior ao processo e não detido por avaliação local, registrando `gate-recovered` antes da remoção. `Relay.release` tenta essa recuperação antes de chamar `ArmEvaluate.release`; isso não transforma a liberação do arm em liberação de lock. [Fontes: `modules/relay/src/arm/evaluate.ts:67–89`; `packages/core/src/relay.ts:374–418,517–520`; L3 F3.]
6. Em workflow governado, conclua pelo settlement do host; `evaluate` isolado não o substitui. P: transferência do arm é delegada; ambiente explícito de comando não é grant. Confirmar settlement e comportamento delegado antes de atribuir equivalência de recuperação. [S3-R-127, S3-R-247]
7. Se nenhum custo foi registrado, o relatório usa `total: null` e declara `not zero cost, unmeasured`; custos, billing e tentativas físicas permanecem `UNKNOWN`.

**Delta de dependência — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410` (#2008).** Se a WP atual é human no workflow nativo, diferencie decisão pendente de `human-release` do arm parked e de resposta de provider. Verifique Task/plan revision/Location/placement, token e posição vinculados; `workflow_approval` explícito expira em 15 min, e grant salvo não serve. Após consentimento o host revalida essas identidades e grounding; checks seguem aplicáveis. Recusa/timeout não autoriza avanço. Se existir disposição durável autenticada pendente, reconcilie-a antes de pedir outra decisão ou repetir efeito. Não trate hook/arm standalone como workflow human nativo. Evidência reutilizada: ledger das rodadas 05/06 e fontes pinadas no registro deste delta. Não constitui nova aprovação ou execução.

## 5. Dock sem canal ou ação incerta

### Pré-condição

Fora da composição desktop, `fromEnv` pode não ter URL/token. A porta real depende de Electron main, loopback WebSocket, token por launch, canal e Session. Confirme esses valores fornecidos pelo desktop; não os fabrique.

### Ação incerta

- receipt de success/failure: siga-o;
- `stale-not-dispatched`: no máximo uma repetição automática, somente para uma instância de `NativeRPCError` com `code === "stale-ref"`, `outcome === "not-dispatched"` e `attempt < 1`; outros erros stale ou falhas não satisfazem essa regra. [Fonte: `modules/app-dock/src/app-dock.ts:388–390`; L3 F4.]
- `unknown/uncertain`: nunca repetir automaticamente, mesmo se a ação parecer inofensiva ou idempotente. [Fonte: `modules/app-dock/src/app-dock.ts:357–360,388–390`; L3 F4.]
- channel unavailable: restaure a composição.

Hooks diretos e MCP/RPC possuem checks distintos; não presuma que uma permissão ou ordenação vale para a outra. Session deletion pode acionar o reaper Linux; isso é lifetime Dock, não limpeza Janitor. P: distinguir media tipada e screenshot permission-gated descritos, não inferir captura/replay. Serve extraído requer composição observada. A classificação H de ação incerta permanece o oracle histórico, não confirmação de todos os paths atuais. [S3-R-006, S3-R-011, S3-R-019, S3-R-039]

## 6. Janitor scan falhou

Marque `unavailable`. Leia scanner, report e sink fornecido pelo host. Não interprete falha como “zero órfãos” e não use Janitor para delete, kill, restart, credential cleanup ou reparo Dock. Estado/scheduler em memória não prova persistência no desktop; procure a ligação real.

## 7. Pedido para confirmar 32 capability assets live e calcular economia

Recuse a confirmação e a estimativa sem evidência. O baseline mostra catálogo/provenance/source qualification e destinos reservados; não prova conexão, autenticação, grant, dependency integrity, conformance, aceitação live ou produção. Usage, billing e baseline financeiro ausentes significam `UNKNOWN`, não zero e não percentual de economia.

Uma resposta útil lista o que seria necessário por item: owner/provider, credential/connection, handler/destination, grant, test de conformance, live acceptance, usage e custo observado.

## 8. Conflito Atlas Memory

Quando uma spec diz backend-only e o código atual do pin aceita backend/jimmy/archie/live:

1. trate o código/descriptors observados como comportamento estático atual do pin;
2. preserve a spec como conflito histórico;
3. mantenha o gate restrito aos quatro owners nativos e à Location;
4. não libere seat arbitrário nem aceite ID usurpado;
5. não alegue runtime/CI sem execução. P: Lucy lê contexto por declaração do reader; não inferir mutation nem ampliar a lista de owners H. Verificar o gate efetivo. [S3-R-103]

## 9. Sinais que nunca fecham o caso sozinhos

- texto “approved”, “independent” ou “complete”;
- exit 0 de audit;
- stdout vazio;
- arquivo de release editável;
- label ou tool renomeada;
- catálogo com item presente;
- módulo/desktop com nome semelhante;
- ausência de receipt;
- cache existente sem digest;
- fixture atualizada;
- custo omitido.

## 10. Escalonamento e recibo

Escale ao owner correto com: revisão, IDs, porta, estado, receipts disponíveis, classificação, risco de duplicação, ação bloqueada e próxima observação segura. Nunca reporte PASS para runtime/CI/consumer que não rodou. No momento da produção (2026-11-28T06:38:33Z), produto/runtime/CI/live não foram executados (`NOT_RUN`), e este L4 aguarda dois novos pareceres independentes (`REVIEW_REQUIRED`). L1/L2 e L3-adoption-v1 já estão liberados conforme atestado da principal; a liberação futura de L4 depende dos recibos externos sobre estes bytes. P: os predecessors deste intake são drafts, não admitidos. J1/J2, CI, native binding, index/read, publicação e ativação continuam pendentes; limites de comparação dirigida e contratos delegados permanecem explícitos.


## Evidência incremental — merge #2013, prova 06

Quando o protocolo sintético da prova 06 é analisado, diferencie a identidade numérica devolvida pela criação de issue de seu rótulo textual. O teste do registry no preflight comprova a leitura com o número exato e a recusa da string, não uma implementação pelo agente. O monitor acrescentado à prova observa a sequência de eventos e encerra a tentativa ao detectar a primeira recusa/retry inesperada; o resultado anterior (run 47809572332) continua falha de execução, sem diff nem review. O preflight 49333069122, congelado em `3fa0d8b35037d26d1214837f288e48cad1520abb`, terminou verde sem credencial ou chamada de provider, com controles de fixture, monitor, Board, tipos e probe confinado. O launcher de dev fixa essa captura e mantém autorização explícita para a execução separada. Não afirmar resultado do turno, melhoria de produtividade, aceite humano, autorização geral de ferramentas ou efeito de produção a partir dessa preparação. Este delta é evidência operacional delimitada, não altera o contrato Relay nem amplia sua autorização.

## Evidência local de testes na revisão de PR

Para investigar uma omissão, confira as últimas oito delegações do Maestro e as últimas 32 chamadas locais de bash por sessão, os caminhos, as capturas de árvore e o estado final da chamada. A contagem vem do resumo de unittest quando reconhecido. Uma execução local não substitui a CI. [C:modules/maestro/coordination/src/v2/workflow/review-session-tests.ts, C:modules/maestro/coordination/test/lucy-session-tests.test.ts]

## Native Board — scoped source maintenance (aggregate)

Current actual controlled host routes stage, read and reconcile expert evidence from retained sessions. Genuine holds (including missing sandbox) are visible and cannot be converted into verdict/grade/closure. Exact signed grade and immutable Task acceptance separate; WP closure requires General/named coverage/pinned policy; paused or resource-held consumers remain staged only when eligible.

Consolidated native Board code slice, feature-gated; controlled host and local test evidence is distinct from real sandbox/provider, production rollout and native Genesis qualification. Source code tree `0322eedcb40dbbb9958bd20f6d6f8cf9977ab301`. Direct source anchors: `modules/maestro/coordination/src/v2/board-native-admission.ts`; `modules/maestro/coordination/src/v2/board-native-evidence.ts`; `modules/maestro/coordination/src/v2/board-native-insights.ts`; `modules/maestro/coordination/src/v2/board-native-integration.ts`; `modules/maestro/coordination/src/v2/board-native-mandate.ts`; `modules/maestro/coordination/src/v2/board-native-package.ts`. The exact mode/blob stamps for all affected paths and direct keys are in [updates.json](../../updates.json). Prior historical claims, holds and generation receipts above retain their original scope.

## Native Board — live Task package verification (2026-12-30)

Native Task package verification explicitly binds the trusted system `PATH=/usr/bin:/bin` without ambient environment inheritance. This does not change the executable, command authorization, read/write scope, pinned runtime requirement, network denial, fallback refusal or JUnit/grade/acceptance rules. The previous historical controlled qualifications remain as recorded. The [focused actual Linux proof](https://github.com/gustavomhss/hugr-orchestra/actions/runs/52795573498), on historical base `6f47b6939a76798f6715cdc6d4bbbfb04f7ea74a` and exact snapshot `47c1b49ca4da03a10ca08b5bf760eda33c0a7e77`, used the same product source blob and disposable test-only instrumentation. A single real pinned sandboxed Bun package launch returned exit 0 and produced a genuine 486-byte JUnit report; signed native Task grade completed, then the independent official acceptance sealed the exact reviewed Git tree and ref. Repeated grade/accept requests returned the same receipts without additional provider transports. Models and prior review were controlled; the WP remained in backend. This is real package/signed-grade/Task-acceptance evidence, not live provider, subsequent WP closure, browser, production rollout, current full CI or native Genesis activation. See the exact current source disposition in [updates.json](../../updates.json).

### Scoped native plan-repair continuation (2026-12-31)

Exact existing review-repair input is staged without wake; start uses the existing native runner and transport permit, never automatically re-runs a promoted unknown outcome. Recovery reconciles only the exact retained reply.

### Scoped actionable hold evidence (2026-12-31)

The blocked admission is retained without wake, retry or authorization, and Task finding display does not change the mandate, candidate, or next phase. Read-only evidence only.

### Native admission clarification generation (2026-12-31)

Exact current prior bind and genuine CLARIFY are mandatory; the old input must be pristine queued/no-wake with no transcript. Same-key exact replay returns the existing clarification event, conflicting text/foreign/stale receipt is refused. New reserve/bind and input IDs are deterministic; if a later evaluation is held, only its own explicit clarification round can advance preparation, never resurrect an old prompt.

### Native Task FIX_FIRST repair — 2026-12-31

The host still fails closed on absent sandbox, package observation, unavailable signed negative grade, changed artifact or exhausted Relay budget. The corrected worktree remains confined to the same writePaths. No new deployment, paid provider or flag defaults. The directed local proof used genuine Omni and journal/Git/Relay with controlled checks/models, not actual live sandbox grade.
