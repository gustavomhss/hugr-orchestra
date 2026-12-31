# Especialistas e integrações — entendimento local L2

H: `1cde2ff7a71bcf7aecb5d030917b577165135d38` (corpo, decisões e oracle históricos). P: comparação estática `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Predecessores candidatos: `s3-l1-integrations` e `s3-l1-maestro`, ainda não admitidos. Oracle H: `oracles/L2-all.json`, L2-C1/C2. Contratos locais; não ativa providers, presets, Dock ou Janitor. Afirmações H salvo P explícito. IDs S3-R remetem a notas 18–24. Sem nova aprovação ou execução.

## 1. Três tipos de coisa que não podem ser confundidos

1. **Assets de capacidade e skills:** texto, manifestos, presets e árvores embarcáveis. Podem descrever uma integração sem fornecer credencial, conexão ou grant.
2. **Adapters de execução:** traduzem turns e ferramentas entre Core e um provider, preservando Session, autorização e lifetime.
3. **Integrações de host/desktop:** dependem de transportes, canais, tokens e estado fornecidos pela composição real.

Um catálogo torna um item descobrível e preserva proveniência. Não o torna conectado, autenticado, qualificado ou aprovado ao vivo. Um adapter existente não dá autoridade ao modelo para atravessar tools. Um módulo com nome de desktop não prova que seu estado in-memory está ligado ao store do app.

## 2. Novo preset e tentativa de usar Claude Agent/Task — caso L2-C1

Adicionar um preset em `capability-assets` é uma mudança de dados. O item continua `source-qualified`/candidato até passar a qualificação e integração específicas. Não há conexão, credencial, live acceptance ou grant apenas porque o catálogo o lista.

Na execução Claude:

- H: `ExecutionHost` e Core possuem Session/turn e tools filtradas. P: interface amplia instruction/history, execução scoped, settlement hospedado e elegibilidade explícita do modelo. Disponibilidade estrutural não é chamada bem-sucedida ao provider.
- H: preset estrutural `claude_code`, contexto Orchestra por `additionalContext`. P: options/spec ampliam instruction sources, settings e runtime guidance; não inferir deduplicação real, prompt arbitrário autorizado ou comportamento efetivo a partir da descrição.
- H: Agent/Task, ListAgents, SendMessage, RemoteTrigger e PushNotification recusados; delegação Orchestra cria child Session durável. P: host extrai handlers, amplia elegibilidade e scoped tools. Comparação direcionada não prova todas as recusas em runtime P; ferramenta nativa não concede autorização alternativa.
- Built-ins passam por `turn.authorize`/ToolSafety. Tools Orchestra passam por `turn.execute` no registry. `ToolSearch` carrega schema; não autoriza a operação.
- H: `PreToolUse`/`canUseTool` compartilham decisão; allow rule local não substitui host. P: MCP altera registro/identidade efetiva e permission combina policy agent/session e rechecagem no settlement positivo. Comparação MCP direcionada; enforcement global e concorrência não demonstrados.
- H: tools `maestro_*` exigem load de `maestro-run-governed` na Session, com estado in-memory. P: host reorganiza tracking governado e declara limite; lifetime/escopo/exceções requerem evidência delegada, não presumir identidade.
- `maestro_arsenal_*` e `maestro_workflows` são exceções apenas ao pré-requisito de load; continuam sujeitos às próprias permissões e contratos.
- Carregar playbook não equivale a owner approval, reservation ou permission snapshot.

Catálogo não torna preset live, nem Agent/Task é caminho alternativo no contrato H. P: verificar elegibilidade, host, child Session e gates concretos; registro, schema e contexto não concedem grant.

**Manutenção por merge (dev @ `d373b3b5c59b17fafa49c4cc55e25a967c633052`):** o caso histórico L2-C1 não foi reexecutado nem reinterpretado. Para nova seleção Plugin Mode, consultar o registry efetivo: Claude Code, GLM e Gemini estão registrados. Verificar a identidade do host, modelo e instalação efetivamente escolhidos; credencial observada e seleção disponível não provam entitlement/aceitação do serviço. GLM exige conta e modelo elegíveis observados no ZCode; Gemini pode iniciar setup nativo com estado desconhecido ou signed-out, sem converter isso em sign-in bem-sucedido. Não generalizar preset `claude_code` ou seus eventos nativos aos outros hosts. Para todos, Session e ferramentas Orchestra continuam com autoridade do Core; catálogo ou configuração não cria grant. Ver o delta D de `s3-l1-integrations`, o [registry CLI](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/apps/cli/src/host.ts) e os [limites de entrega](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/docs/specs/plugin-mode/production-delivery.md). O histórico L2 e as provas de Dock/Janitor não são substituídos.

## 3. Dock incerto e Janitor indisponível — caso L2-C2

Dock distingue interfaces e authority. P: documentação nomeia AppDockTools e separa browser/native; registro inclui resultados texto/arquivo tipados e browser screenshot permission-gated descrito separadamente. Operação catalogada não é grant; resultado tipado não prova captura/replay ou compatibilidade.

- **Hooks diretos:** checam host/permission e handler na ordem definida pelo contrato da interface.
- **MCP/interface RPC:** depende de interface registrada, tool/capability permitida e do canal real. Não herda automaticamente a ordem ou a authority do hook direto.

H: Electron main e loopback WebSocket recebem configuração por launch; sem canal, integração indisponível. P: serve vira wrapper para runtime extraído, leitura direcionada. Não afirmar que toda composição anterior foi preservada. Verificar canal/ownership pelo host real.

Resultado de ação deve ser distinguido:

- `success/failure` observado: seguir o receipt.
- `stale-not-dispatched`: admite no máximo uma repetição automática, somente quando o erro é uma instância de `NativeRPCError`, com `code === "stale-ref"`, `outcome === "not-dispatched"` e `attempt < 1`; não se aplica a outros erros stale ou falhas.
- `unknown/uncertain`: a ação pode ter sido despachada; nunca repetir automaticamente.
- `channel-unavailable`: corrigir a composição/transport, não simular sucesso.

O reaper Linux ligado a Session deletion pertence ao lifetime do Dock; não concede a Janitor o poder de matar processos.

Janitor é scanner/read-only. Ele detecta órfãos/candidatos e emite report por sink fornecido pelo host. Não remove, mata, reinicia, limpa credenciais ou resolve ações Dock incertas. Falha de scanner é `unavailable`, não “nenhum órfão”. Há state/scheduler no módulo, mas o consumo pelo desktop/store precisa de composição observada; nome semelhante não é prova.

## 4. Especialistas e assets

`backend`, `archie` e `jimmy` têm IDs e perfis distintos. P: raízes `modules/specialists/<id>`; Jimmy tem seis locators de bytes exatos e um web-research alterado com guidance condicional; equivalência atual de verification-plan não provada. Archie declara hook draft; Lucy quatro roots e review card estruturado. Assets/descriptors não provam grant/instalação. Charter e handoffs permanecem H.

Capability assets reservam nomes/destinos e preservam fonte/licença. Até prova contrária:

- catálogo é data-only;
- provider/destination reservado não é conexão;
- texto adaptado não é autoridade executável;
- itens não carregados por um seat não estão disponíveis a ele;
- dependency integrity, conformance e live acceptance pendentes continuam pendentes;
- economia/custo não observado é `UNKNOWN`, não zero.

## 5. Lifetime e recuperação Claude

H: session ID, tails, background e process exit têm contratos distintos. P: SDK lazy/async e account status serializado com cache/geração alteram lifecycle; host comparado em trechos. Falha não prova sign-out; login explícito não é recuperação automática. Cleanup, autenticação e cancelamento requerem receipts reais.

SDK/executable e toolkit têm pins e targets próprios. P: toolkit acrescenta notice descriptors, integridade, env explícito e versão macOS para floors; win32-arm64 no tipo não prova artefato instalado. Build CLI declara companion e worker; sem instalação/licença verificada.

## 6. Checklist local de diagnóstico

1. Identifique Session, seat canônico, engine e owner real.
2. Confirme tool visível e qual porta a executa (`authorize`, `execute`, hook ou MCP).
3. Para governed tools, confirme load, aprovação e bindings separados no host efetivo; P: review e hook draft têm contracts próprios, não transferem authority de governança.
4. Para Dock, confirme desktop/channel/URL/token reais antes de qualquer ação.
5. Classifique resultado certo, failure, stale-not-dispatched, unknown ou unavailable.
6. Para Janitor, leia scanner/report/sink; nunca use-o como cleaner.
7. Preserve conflitos históricos e marque runtime/CI/live acceptance como `NOT_RUN` quando não exercitados.

Este L2 candidato mantém regras H de retry/unknown e limita deltas P ao estático. Provider, Dock, Janitor, presets, packaging e runtime enforcement não exercitados; J1/J2, binding e publicação pendentes.

## Evidência local de testes na revisão de PR

A revisão de PR só associa um teste ao código quando as árvores capturadas no início e no fim do turno coincidem com a árvore do commit. Isso cobre testes anteriores ao commit. Sem as duas capturas, a execução fica fora da evidência. [C:modules/maestro/coordination/src/v2/workflow/review-session-tests.ts, C:modules/maestro/coordination/test/lucy-session-tests.test.ts]

## Native Board — scoped source maintenance (aggregate)

Native contribution graph composes exact scoped preparation, retained-only reconciliation, immutable frozen Task candidate and candidate-specific Lucy. General assessment is native no-tools advisory and named package evidence is distinct; official WP closure is guarded by exact owner-pinned policy. These are controlled host qualifications, no dispatch authority from read path.

Consolidated native Board code slice, feature-gated; controlled host and local test evidence is distinct from real sandbox/provider, production rollout and native Genesis qualification. Source code tree `0322eedcb40dbbb9958bd20f6d6f8cf9977ab301`. Direct source anchors: `modules/maestro/coordination/src/v2/board-native-admission.ts`; `modules/maestro/coordination/src/v2/board-native-evidence.ts`; `modules/maestro/coordination/src/v2/board-native-insights.ts`; `modules/maestro/coordination/src/v2/board-native-integration.ts`; `modules/maestro/coordination/src/v2/board-native-mandate.ts`; `modules/maestro/coordination/src/v2/board-native-package.ts`. The exact mode/blob stamps for all affected paths and direct keys are in [updates.json](../../updates.json). Prior historical claims, holds and generation receipts above retain their original scope.


## Retained plan review currency — 2026-12-27

Post-diagnostic source specialization qualifies only reserved native retained plan review. The existing initial actual clean Git identity matches the selected grounded context. Checked plan/validation/context equal the selected rows; merge base and existing native actor/origin/latest reviewed identity are retained; complete current Atlas/Git currency is independently observed after the read-only review checks, followed by exact retained row rereads before real artifact proof. Standalone, historical, legacy and code review paths preserve their own evidence acquisition. No source cache, new authority, changed dispatch, or claim of identical timing of every transient state observation. Actual dedicated adversarial fixture checks clean different branch, dirty file preserved, read-time context ABA and changed retained validation refusal, positive exact replay and unchanged journal/inputs. No new plan, Task, review or official closure authority is introduced; original scoped state and resource gates remain. Exact source dispositions and local controlled evidence are in [updates.json](../../updates.json).

### Scoped native plan-repair continuation (2026-12-31)

Read-only native planning options validate the committed repair event and retained input without mutation. Execution consumes only the exact milestone; a promoted unknown input is never automatically retried. Completed plan replay returns the exact retained result.

### Scoped actionable hold evidence (2026-12-31)

Read-only planning options validate the real recorded admission before exposing clarification details; stale/forged authority still refuses. Task findings are read only after the existing review origin and native proof checks.

### Native admission clarification generation (2026-12-31)

The new generation is a native owner clarification journal action (not a second card or question). Old no-wake queued input remains immutable and is fenced by the current binding; explicit deterministic reserve/bind and frame staging reuse the existing authority, session and logical attribution mechanisms. No feature default changes.

### Native Task FIX_FIRST repair — 2026-12-31

The explicit native Task correction reuses the recorded child and Relay identity and rechecks the previously reviewed tree, delta digest, direct Git ref, physical placement and approved write scope through first transport. Only the active round can acquire the private run capability; past inputs, candidates and reviews cannot grant another tool or accept action.
