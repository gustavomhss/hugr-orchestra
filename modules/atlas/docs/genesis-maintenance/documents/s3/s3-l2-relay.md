# Relay — entendimento local L2: execução, recuperação e evidência

H: `1cde2ff7a71bcf7aecb5d030917b577165135d38` (corpo, decisões e oracle históricos). P: comparação estática `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Predecessores candidatos: `s3-l1-relay`, ainda não admitidos. Oracle H: `oracles/L2-all.json`, L2-B1/B2. Motor nativo, shell e Python; nenhum run declarado. Afirmações H salvo P explícito. IDs S3-R remetem a notas 18–24. Sem nova aprovação ou execução.

## 1. Modelo local: plano, controles, efeitos e estado

Sprint é o plano ordenado; WP é a unidade estável; checklist é o conjunto de controles daquela WP. O array decide a ordem. Um controle pode observar, julgar ou executar um comando, mas o resultado de um controle não equivale automaticamente ao estado durável do arm, ao settlement do workflow ou à validade de todos os artefatos atuais.

Quatro fatos devem ser mantidos separados:

1. **Efeito externo:** o comando pode ter alterado algo fora do Relay.
2. **Disposição do controle:** pass/fail/erro foi produzido para um oracle e uma proveniência.
3. **Recibo/ledger durável:** o caller conseguiu registrar a observação na cadeia correta.
4. **Aplicação de estado:** posição, retry, completion ou settlement foi persistido.

A ordenação feliz costuma ser efeito → disposição → registro → aplicação. Crash entre passos cria resultado incerto; integridade do ledger não volta no tempo nem desfaz o efeito.

## 2. Processo morreu depois do efeito — caso L2-B1

Não se pode afirmar rollback nem exactly-once. `release` registra a intervenção e permite refazer a mesma WP, mas não reverte um comando já executado. Repetição sem evidência pode duplicar publicação, mensagem, cobrança ou escrita externa.

Procedimento seguro:

1. Identificar arm/token/WP e conferir nomes seguros, lock e estado atual. Não apagar lock ou editar JSON por conveniência.
2. Ler ledger/receipts, stderr e artefatos atuais. Procurar disposição assinada/proveniente, receipt do caller e evento de aplicação separadamente.
3. Inspecionar o alvo externo por uma porta idempotente/observável quando o contrato permitir. Ausência de receipt não prova ausência de efeito.
4. Classificar: `observed-applied`, `observed-not-applied`, `stale-not-dispatched`, `unknown-effect` ou `corrupt/unavailable`.
5. Só repetir automaticamente quando o próprio contrato prova que o trabalho não foi despachado ou quando a operação é idempotente e a chave de idempotência foi realmente usada. `unknown-effect` bloqueia repetição automática.
6. H: workflow governado conclui pelo settlement do host, não `ArmEvaluate` isolado. P: Core Relay passa ambiente explícito à fronteira de comandos; parâmetros não são grants. Não prova isolamento completo nem settlement exercitado.
7. Registrar tentativa e desconhecidos. Contagem física, custo e billing permanecem `UNKNOWN` quando não expostos.

Lock repair precisa preservar o diagnóstico; arquivo de release, plan ou state editável pelo mesmo usuário do SO não é autenticação humana.

## 3. Policy compilou, judges são advisory e stdout está vazio — caso L2-B2

O que foi estabelecido é limitado:

- Compilar prova apenas o compilador correspondente. P: wrapper Python adiciona preflight de gates/topologia de approval antes da mutação do grafo, validação de outputs e cache por policy. Isso não prova suporte de todos os drivers/kinds nem autoridade ou settlement nativo.
- IDs de controles precisam continuar globalmente únicos depois do merge. Conflito preservado é defeito; compilar não o apaga.
- Judge com `blocking:false` é advisory. Falha semântica pode ser registrada sem bloquear avanço; maioria/independência não deve ser inferida do texto “independent auditor”.
- `stdout` vazio é ambíguo. O hook pode ter concluído, recusado, escalado, falhado antes do JSON ou simplesmente não produzido texto. Consulte `arm state`, stderr e `relay verify`.
- `relay verify`/audit exit 0 prova a integridade/consistência que o comando de audit realmente checou. Não executa os gates, não comprova artefatos atuais e não transforma `oracle_recheck.status=not-run` em `ok`.
- A distinção do recheck é estrutural. Com cadeia íntegra e registros utilizáveis, `not-run` significa que nenhum sprint atual foi fornecido ou descoberto; para cadeia/registro quebrado há outro `not-run` com nota explícita de que a comparação não rodou. Depois que existe um path de sprint alcançável, falha de leitura, UTF-8, JSON ou schema é `invalid` — o próprio código fixa que sprint alcançável ilegível é “invalid, never not-run”.
- Portanto, quando comparação do plano é exigida, `not-run` é evidência ausente e `invalid` é evidência negativa de sprint ilegível/malformado. Nenhum dos dois equivale a `ok`.
- Custo ausente também não é zero: o audit retorna `total: null` e a nota `this run recorded no cost data — not zero cost, unmeasured`. Billing, tokens e tentativas continuam `UNKNOWN` sem medição.
- YAML é fonte, JSON vizinho é compilado; fixtures/goldens são oracles. P: catálogo declara nove novos arquivos de regressão Python e package exporta harness de teste, não porta produtiva nem run verde. Não editar golden para fabricar aprovação.

## 4. Drivers não são intercambiáveis

| Superfície | Identidade/posição | Regressão e conclusão | Limite |
| --- | --- | --- | --- |
| Arm TS | token e WP ID | checklist e controles anteriores aplicáveis; `complete` remove HOLD | host checks/judge/locks seguem contratos nativos |
| Arm shell | token/marcador e WP ID | stdout/exit têm disposições próprias | mesmo usuário pode editar arquivos; sem auth por si |
| `relay-gate eval/check` | counter ou posição nomeada | `eval` inclui DoD/regressão; `check` não avança/registre | check ainda executa efeitos |
| Benchmark hook | counter | contrato próprio de DoD/regressão | evidência experimental, não runtime geral |
| LangGraph | edges instrumentadas e ledger externo | P: wrapper preflight, controle de output e cache por policy | ledger autorrelatado; separado do arm nativo e de aprovação autenticada |

Migrar de stop hook exige mapear posição, lifecycle, campos e receipt. P: skill adiciona rascunho inativo de hook por Archie e locators; rascunho não é owner approval, publicação ou instalação. AGENTS mudou orientação de terminal, sem delta Relay identificado.

## 5. Golden/fixtures e corpus de 3.700 entradas

A maioria das entradas serve a famílias de contrato: quoting/JSON, lifecycle, migration, audit, profiles/policies, spec/design/research tools, LangGraph e campanhas. Elas não são 3.700 necessidades semânticas independentes.

- **Fonte autoral:** TS/shell/Python, YAML de profiles/policies e specs.
- **Gerado/compilado:** JSON derivado de YAML e snapshots produzidos por ferramentas.
- **Fixture/golden:** input/output esperado de um contrato; mudança exige justificativa e revisão do oracle.
- **Evidência histórica:** benchmark/results/traces; data e ambiente importam.
- **Navegação:** docs/skills catalogam superfícies, mas não viram dependências de build automaticamente.

**Incremental merge delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410` (#2008).** Para um passo human, o diagnóstico atual distingue espera por decisão do dono de espera por resposta de modelo ou autorização de comando. Verificar plan revision, Task, token, posição e Location atuais. Uma aprovação salva não satisfaz workflow_approval; o pedido explícito expira em 15 minutos. Depois da resposta, revalidar a definição e origem/placement, aplicar os checks exigidos e assentar a decisão vinculada. Se houve interrupção após disposição assinada, reconciliar essa disposição/cursor; não emitir outra aprovação nem executar novamente efeitos por conveniência. A regra anterior de não aceitar kind desconhecido continua; o kind human só se torna admissível no boundary nativo de workflow.

Pinned sources: [modules/maestro/coordination/src/v2/workflow/host.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/v2/workflow/host.ts); [modules/maestro/coordination/src/v2/governance/workflow-admission.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/maestro/coordination/src/v2/governance/workflow-admission.ts); [modules/relay/src/arm/evaluate.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/relay/src/arm/evaluate.ts); [modules/relay/src/arm/settlement.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/relay/src/arm/settlement.ts); [packages/core/src/relay-workflow-transition.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/core/src/relay-workflow-transition.ts); [packages/core/src/relay-workflow-session.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/core/src/relay-workflow-session.ts); [docs/guides/workflows.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/guides/workflows.md). [Merged PR #2008](https://github.com/gustavomhss/hugr-orchestra/pull/2008). Existing evidence remains scoped to its own source; no fresh product test, semantic vote or native publication.

## 6. Diagnóstico mínimo

Para blank output ou aparente completion: localizar token/WP, conferir state, stderr, ledger/verify e a prova dos artefatos atuais. Para busy: não contornar lock. Para revision drift: comparar bytes/revisão vinculados. Para judge unavailable: registrar indisponibilidade; stub/calibração não substitui revisão. Para host_check ausente ou schema inválido: falha nomeada, não pass.

Este L2 é candidato estático; não executou arm, gate, audit, Python ou workflow. Runtime/CI `NOT_RUN`, custo não medido `UNKNOWN`, J1/J2 e binding pendentes. Preflight, catálogo e integridade não equivalem a aprovação.

## Native Board — scoped source maintenance (aggregate)

Native Task generation binds distinct retained child/worktree/arm and exact signed ledger. Scope/model/physical/drift checks and actual no-retry transport hold uncertain outcomes. Controlled prior signed grade/acceptance is verified read-only before separate official checkpoint; no missing sandbox bypass.

Consolidated native Board code slice, feature-gated; controlled host and local test evidence is distinct from real sandbox/provider, production rollout and native Genesis qualification. Source code tree `0322eedcb40dbbb9958bd20f6d6f8cf9977ab301`. Direct source anchors: `modules/maestro/coordination/src/v2/governance/workflow-admission.ts`; `modules/maestro/coordination/src/v2/workflow/host.ts`; `packages/core/src/relay-workflow-session.ts`; `packages/core/src/relay-workflow-transition.ts`; `packages/core/src/relay.ts`. The exact mode/blob stamps for all affected paths and direct keys are in [updates.json](../../updates.json). Prior historical claims, holds and generation receipts above retain their original scope.
