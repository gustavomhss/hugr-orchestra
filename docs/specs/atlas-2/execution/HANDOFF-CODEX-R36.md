# Atlas 2.0 — Handoff operacional Codex / R36

Checkpoint: 2026-12-03. Origem: sessões Atualização da rodada R33 → R34 → R35 → R36. Este é o ponto de entrada para assumir a frente, não uma nova campanha. Contrato AT2-R1. Campanha **IN_PROGRESS / NOT_GRANTED**. Performance **NOT_CERTIFIED**, RES-05 **OPEN**, C05 **CLOSED**, humanos AT2-UX-FIND **0/5**.

## 1. Mandato e guardrails

Assuma a coordenação e execução até concluir o trabalho técnico demonstrável. Use agentes paralelos com ownership de arquivos disjunto para backend, UI/harness, regressão e revisão independente; um coordenador integra e audita. KISS, nenhum refactor sem vínculo com um débito real, nenhum aumento artificial do escopo, nenhum ciclo infinito de documentação ou testes. A cada gate, registre resultado verificável e avance. Trabalhe no Mac em worktree limpo isolado para leitura/edição/Git/gh e análise offline de recibos; **todo teste, build, typecheck, geração e benchmark de qualificação roda exclusivamente no GitHub Actions Linux**. Não rode a aplicação do dono, não pare processos do dono, não use Desktop Commander nem runners macOS/Windows, não leia/imprima/cole secrets. Não force-push, não reescreva histórico compartilhado, não mexa em outras frentes. Não faça merge em dev, release ou deploy sem autorização explícita específica. O pedido atual autoriza continuar o trabalho, não o merge ou publicação. Deixe PRs em draft até evidência suficiente; preserve resultados negativos. Se encontrar impedimento externo, documente-o com evidência e prossiga nas frentes independentes. Não reabra C05 procurando store inexistente (o dono informou que se não está no GitHub/Mac, não existe).

## 2. Referências de retomada exatas

| Referência | Valor observado |
| --- | --- |
| Repositório | gustavomhss/hugr-orchestra |
| Branch de implementação R36 | `atlas-r36-diagnostics` |
| HEAD R36 verificado | `0a86e5176ae273fdb4448cc2563e50a21562d0ff` |
| PR incremental R36 | [#1858](https://github.com/gustavomhss/hugr-orchestra/pull/1858), draft/open, base `atlas-integration-r32`, clean/mergeable na consulta |
| PR principal | [#1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836), draft/open, base dev, head `atlas-integration-r32` em `6520c28842e705d4909fa76c96a21d2831e941e5` |
| Branch R35 de produto | `atlas-first-map`, fonte medida `b96c055f5f416b246773cc05c07f6239d888f9e0`, árvore `ec8785f3547da4436ff30a27d9d33bfaffde2215` |
| Evidência final R35 | `6520c28842e705d4909fa76c96a21d2831e941e5` |
| Recibos dos guards R35 finais | `atlas-guards-r35` em `7d791b0ab7238b000d0e2d5343bd5bc1c204f394` |
| Referência dev histórica | `528d34c0873a1286f9d7b18ca2bebe6dd16982bb`; depois observado b2437db |
| dev lido na preparação deste handoff | `d0ba856b5a3d6c467f1c5dc916cbd5906b746f25` |
| Branch deste handoff | `atlas-r36-handoff` (documentação de transição, não branch de produto) |

**Alerta novo:** #1836 retornou `mergeable=false`, `mergeable_state=dirty`; o base.sha do payload do PR era 528d34c, diferente do dev lido diretamente. Não presumir causa ou resolver às cegas. Reconsultar refs/PRs e reproduzir a integração contra o dev atual em worktree separado, identificar arquivos conflitantes, proprietários e mudanças concorrentes. Preservar as evidências históricas exatamente como eram. Qualificar qualquer nova composição pelo SHA efetivo; não propagar resultados do candidato histórico para código diferente. #1858 estava clean contra sua base R35. Não consolidar por force-push, nem sobrescrever trabalho concorrente. Um plano seguro é integrar por commits/merge normal em branch isolada de composição e, somente com permissão apropriada e gates verdes, atualizar a cadeia de PRs.

### Bootstrap sugerido (Git, sem execução de testes locais)

```sh
git fetch origin dev atlas-integration-r32 atlas-r36-diagnostics atlas-r36-handoff
git worktree list
git rev-parse origin/atlas-r36-diagnostics
git rev-parse origin/atlas-integration-r32
git rev-parse origin/dev
gh pr view 1858 --repo gustavomhss/hugr-orchestra --json state,isDraft,headRefOid,baseRefName,mergeable,mergeStateStatus,statusCheckRollup
gh pr view 1836 --repo gustavomhss/hugr-orchestra --json state,isDraft,headRefOid,baseRefName,mergeable,mergeStateStatus,statusCheckRollup
git show origin/atlas-r36-handoff:docs/specs/atlas-2/execution/HANDOFF-CODEX-R36.md
```

Em checkout existente, use diretório novo e branch local exclusiva baseada em origin/atlas-r36-diagnostics, por exemplo `git worktree add -b atlas-r36-codex-local ../atlas-r36-codex origin/atlas-r36-diagnostics` se nome/path livres. Não faça reset/checkout destrutivo da árvore do usuário. Se o SHA remoto avançou, audite a diferença e reconcilie em vez de sobrescrever. Consulte os AGENTS.md aplicáveis antes de editar.

## 3. Leitura obrigatória (ordem)

Os caminhos abaixo existem na fonte R36 fixada acima. Use `git show <SHA>:<path>` quando quiser leitura imutável.

1. `docs/specs/atlas-2/execution/CURRENT.md` — checkpoint R35, contrato, histórico. **É histórico, não foi atualizado para fingir fechamento de R36.**
2. `docs/specs/atlas-2/execution/evidence/r36/README.md` — delta R36, escopo e plano de medição.
3. `docs/specs/atlas-2/execution/evidence/r35/reviews/next-bottleneck.json` — diagnóstico causal ainda aberto.
4. `docs/specs/atlas-2/execution/evidence/r35/performance/README.md` — protocolos, métricas, integridade.
5. `docs/specs/atlas-2/execution/evidence/r35/reviews/preexisting-stale-owner.json` — condição de corrida.
6. `docs/specs/atlas-2/execution/evidence/r35/qualification/combined/README.md` e `.../server/README.md` — gates focais e requests.
7. `docs/specs/atlas-2/execution/evidence/r34/navigation/README.md` — diagnóstico curto anterior; spec de profiling na fonte isolada `02525d3cfdf4d4b6a7ebd1ab46160cf9a13f4c7d`. Não confundir as 3 observações instrumentadas com qualificação.
8. `packages/app-shell/e2e/performance/AGENTS.md`, `.../README.md`, `.../atlas/atlas-performance.spec.ts`; `.github/workflows/test-ci.yml`, `script/test-ci-request.ts`, `script/test-ci.ts`. Resolver os contratos e selectors do CI existentes antes de criar novo harness.

## 4. O que já está entregue e o que não está

R35: cache de resposta reutiliza provas de folhas primitivas congeladas na mesma entrada, com leitura fresca, validação de dados mutáveis e limites intactos. UI usa signal de snapshot fora da adoção recursiva do store, publicações batched e curto-circuito de igualdade inicial; ícones reutilizam templates/clones SVG independentes. API/protocolo/outputs gerados preservados. Evidências:

| Gate | Run | Resultado histórico |
| --- | --- | --- |
| Server | [47131498375](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47131498375) | 16 pass, 521 assertions, sem falhas; blobs do server iguais na fonte R35 |
| UI / Solid real | [47132373967](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132373967) | 39 pass, 173 assertions |
| Tipos combinados | [47132383743](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132383743) | 1 gate pass, 2 filtrados intencionalmente |
| Página prod sintética | [47132394330](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132394330) | 1 pass, 9 GETs, sem erros, sem retries |
| Performance representativa | [47133493251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47133493251) | 306/306 observações, 4181 checks de auditoria PASS, não certificada nas metas |
| Guards finais R35 | [47144045500](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144045500) | 78 regras, 0 gates, 0 erros, 176 warnings |
| Atlas detector R35 | [47144045458](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144045458) | success, execução Own skipped |

R36 já commitada: `76654a6797a6d6933b5d199a43fd6c9588c97294` corrige refresh obsoleto; `e53de1e078a725729bdf1754b85b4cb62e44d46f` acrescenta regressão; `0a86e5176ae273fdb4448cc2563e50a21562d0ff` registra plano. Três arquivos alterados: controller, controller.test, README R36. O delta rejeita `order !== life.sequence` antes de alterar loading/warm/publicação. O teste simula snapshot de A resolvido, review de A pendente, troca para B e conclusão A enquanto B ainda lê.

**Qualificação R36 observada agora:** [guards 47184078947](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47184078947), job 144531042039, SUCCESS. [Atlas guard 47184078912](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47184078912), job 144531042138, SUCCESS somente detector; Setup Node, install, build Own contract e Run Own guard SKIPPED. Os dois checks verdes **não executaram o teste funcional específico**. Não alegar reprodução executada, regressão confirmada ou nova performance. A instrumentação descrita em R36 **ainda não foi implementada nem executada**. Esta é a principal tarefa que o Codex assume.

## 5. Métricas e limites de interpretação

| Operação | Meta primária | Bitmap p95 R35 | DOM p95 | Event Timing p95 |
| --- | ---: | ---: | ---: | ---: |
| Primeiro mapa já indexado | 2000 ms | 3446,4 ms — NOT_CERTIFIED | 3307,3 ms | n/a |
| Cached scope | 500 ms | 402,7 ms — dentro da meta primária | 156,5 ms | 124–132 ms |
| Seleção local | 100 ms | 428,6 ms — NOT_CERTIFIED | 194,9 ms | 92–100 ms, sem margem |

102 amostras por operação, 3 repeats x 34; nearest-rank p95 posição 97/102. Bitmap é limite conservador de recebimento, com captura e automação, **não paint físico nem INP**; Event Timing suplementar não substitui a métrica primária. Nenhum overhead subtraído; não somar/subtrair percentis de distribuições diferentes. Comparação R33 3497,3 → R35 3446,4 é descritiva, não causal: corpus e preparação mudaram. R35 corpus 21.693 objetos / 71.120 arestas / 8.871 docs indexados, manifesto `09100f42c6a44538f81a7a0cdfe2b155d6c26ffe47797d7bb247edaee937e479`, consistência **mixed**. Não mascarar ausência de fontes ownership/policy/projection. Arquivo original 102.623.017 bytes SHA256 794b600c90732162380429cd613ec9a640eeeaf4f9cc2adf1ebf42b96e985d8a, 354 membros; preservação lossless e auditoria em evidence/r35/performance.

Dados por linha R35: snapshot TTFB p95 1500,3 ms; transferência p95 110,2 ms; responseEnd desde navegação p95 2366,2 ms; responseEnd→DOM p95 1028,1 ms, 31/102 >800 ms. Review termina na rede antes de snapshot em 102/102, não priorizar retirar espera de review sem evidência de settlement. Snapshot 21.675.423 bytes, SCIP 433.581.859 bytes. Teto wire 64 MiB, input lógico 128 MiB, membros 2M, depth 128, proofs 65.536. O tamanho cabe, mas **não prova admission/hit**. read() sempre antecede cache.

## 6. Fila executável (ordem, paralelismo e DoD)

| WP | Owner sugerido | Dependência | Saída e critério |
| --- | --- | --- | --- |
| R36-A | QA / UI | nenhuma | Reproduzir o teste novo em baseline sem fix (falha esperada precisa ser a asserção correta), qualificar candidato com teste passando; cobrir owner switch, same-owner refresh concorrente, abort/unavailable e warm isolation quando aplicável. Verificar tipos. |
| R36-B | Backend | nenhuma | Implementar instrumentação opt-in exclusivamente diagnóstica: read integral, readFile/stat/fresh hash/canonical digest; catalog capture/key/hit/deserialize/build; response eligibility, motivo de rejeição, identity, equality, proof hit/limite, clone/freeze, serialize, bytes, generation. |
| R36-C | UI / perf harness | nenhuma | Correlacionar 3–6 leituras/navegações aquecidas com browser resource timing, decode/parse/schema, settlement snapshot/review, publication, model e DOM. Reaproveitar harness R34/perf AGENTS. |
| R36-D | Integração | nenhuma (análise) | Reconciliar conflito #1836 em branch separada, sem integrar outros WPs desordenadamente; registrar base efetiva, conflitos e owners. Não mexer no head principal sem evidência/review. |
| R36-E | Coordenador + reviewer independente | B+C | Uma coleta Linux curta com preparação equivalente, pelo menos 3 e no máximo 6 amostras válidas; validar raw receipts, vínculo source/manifest/request, ausência de payload sensível e invariantes. Não prometer p95 de 3–6 linhas. |
| R36-F | Backend/UI conforme evidência | E | Escolher menor fix que ataca custo medido; preservar frescor, contexto/identidade, policy/coverage, codec e bytes quando aplicável. Se mais de uma causa, separar correções e teste. |
| R36-G | QA + reviewer | A+F + composição | Gates focais Linux, typecheck, E2E prod e revisão adversarial independente. Só então nova coleta representativa (306 observações) se necessária. Comparar sob corpus equivalente; não certificar seleção se bitmap acima da meta. |
| R36-H | Coordenação | G | Consolidar CURRENT, recibos, PR, status RES-05 e demais gates. Resolver ou registrar restante técnico concreto, sem declarar AT2-R1 aceito com pendências. Preparar para autorização de merge, não efetuar merge/release/deploy por conta própria. |

### Arquivos prioritários para B/C

- `packages/server/src/atlas-snapshot-response.ts` (blob R35 6b9d250c58d58b113df93567db7c3a746702b3b0): `makeAtlasSnapshotResponse`, `eligibleInput`, `eligibleIdentity`, `plainData`, `sameData`, `freeze`.
- `packages/server/src/handlers/atlas.ts`: integração read/handler.
- `modules/atlas/packages/adapter-io/src/surface/read-source.ts` (blob f00dc7637a4bdb34ec86874f0a58628649da71eb): captura e fingerprint; cache privado de 32 digests, não guarda bytes.
- `modules/atlas/packages/adapter-io/src/surface/read-catalog-index.ts` (blob 19ed77008e13fa7f3ced93479c52c9132193b808): catálogo compacto uma geração, captura antes de key.
- `packages/app-shell/src/orchestra/chapters/atlas/atlas-controller.ts`, `atlas-controller.test.ts`, `atlas-api.ts`, `atlas-wire.ts`, `atlas-model.ts`, `atlas.tsx` e componentes v2.
- `packages/app-shell/e2e/performance/atlas/`: spec, helpers, native host. Consulte perfil R34 na referência fixa, sem copiar cegamente o antigo host/profiler removido.

Instrumentação restrita a flags/ambiente CI validados e sem alteração do contrato público: somente tempos monotônicos, contadores, categorias finitas, identificadores anônimos de amostra, bytes; não logar conteúdos, tokens, diretórios/paths privados nem secrets. Não alterar leitura fresca, hash ou garantias para acelerar. Não aumentar budgets sem prova. Não usar telemetria para substituir a qualificação primária. Registrar custo da instrumentação e comparar amostras sem ela quando apropriado. Separar clock server/browser, correlacionar request por amostra, não somar fases inclusivas. Conservar inclusive failed/invalid/miss e ausências.

## 7. CI Linux — caminho exato já usado e como não desperdiçar ciclos

A workflow `.github/workflows/test-ci.yml` dispara em push `ci-run-*`. Usar exclusivamente `ci-run-linux-*`, que seleciona ubuntu-24.04; **não** adicionar label epic nem disparar suites que incluam Windows/macOS. O workflow lê/valida `.ci-run.json`, executa e remove branch temporária. Use o script existente `script/test-ci.ts` conforme contrato ou crie um commit snapshot que tenha **único pai igual ao SHA candidato** e único delta `.ci-run.json`, em branch CI exclusiva. Evitar request solto na branch de implementação. O push é a operação de CI, não rodar o produto no Mac. Se o helper local gerar/testar código, usar Git para criar o snapshot em worktree temporário, sem build. Nunca misturar árvore suja. Não apagar branches alheias; validar cleanup do próprio CI.

Requests históricos exatos:
- `docs/specs/atlas-2/execution/evidence/r35/qualification/combined/inputs/combined-ui.ci-run.json`
- `.../combined-types.ci-run.json` e `.../combined-page.ci-run.json`
- `docs/specs/atlas-2/execution/evidence/r35/performance/github/request.json`
- `docs/specs/atlas-2/execution/evidence/r34/navigation/request.json` para perfil isolado.

Request focal sugerido, a validar contra script/test-ci-request.ts (baseado no request UI que funcionou, removendo outros selectors apenas para o primeiro gate):
```json
{"package":"app","directory":"packages/app-shell","packageSelector":"packages/app","runner":"bun","args":["src/orchestra/chapters/atlas/atlas-controller.test.ts","--timeout","120000"],"env":{}}
```
Types (request histórico):
```json
{"package":"app","directory":"packages/app-shell","packageSelector":"packages/app","runner":"bun","args":["./test-browser/lean-types.test.ts","-t","^combined Schema/Core/Client/Server/app/session-ui/ui types in CI$"],"env":{}}
```
O request histórico de benchmark completo tem args `e2e/performance/atlas/atlas-performance.spec.ts`, runner playwright, config `e2e/performance/playwright.config.ts`, env ORCHESTRA_CHANNEL=prod, benchmarkRenderer=current. **Não disparar agora a campanha completa.** Usar spec diagnóstico separado e config de performance compatível com o validator; nunca parear spec funcional com config performance (falha histórica). Validar novos env flags/selector sem relaxar allowlists gerais. O perfil R34 mostra como reusar a preparação nativa, um worker, zero retries, produção. Se não houver suporte a parâmetro curto, criar spec opt-in separado em vez de enfraquecer o benchmark de aceitação.

Monitorar `gh run list --workflow test-ci.yml --branch <CI_BRANCH> --repo gustavomhss/hugr-orchestra`, `gh run view <ID> --json jobs,headSha,conclusion,status,url`, `gh run view <ID> --log` e `gh run download <ID> --dir <diretorio-isolado>`. Preservar source SHA, snapshot SHA/parent, request exato, run ID/attempt, jobs/cleanup, resultado real de testes (pass/fail/skipped), artifacts/checksums, recibos e limites. Nunca presumir sucesso porque detector pulou teste. Para baseline negativo, preservar falha como falha esperada da regressão, não reclassificar históricos.

## 8. Saída exigida e regras de parada

Use um ledger simples com WP, owner, SHA, estado (NOT_STARTED / IN_PROGRESS / BLOCKED / PASS / FAIL), evidência e próxima ação. Mantenha `docs/specs/atlas-2/execution/evidence/r36/` como índice de trabalho; após novas provas, atualize CURRENT e o PR efetivo sem adulterar evidências R35. Não repita 306 observações por docs/guards somente. Use revisão independente com findings acionáveis e aceite objetivo; não repetir reviews sem delta ou nova evidência.

Débitos técnicos explícitos: qualificar correção stale-owner; instrumentar e escolher fix baseado em custo; primeiro mapa e seleção ainda não certificados; latência fria de Ownership é frente distinta, verificar o contrato original e evidências antes de definir qualquer novo alvo; reconciliar a integração suja. Não confundir C05 CLOSED com disponibilidade de dados ausentes nem com Ownership aceito. Não inventar percentual de conclusão.

Gate externo: AT2-UX-FIND 0/5 pessoas reais; 2 tarefas por pessoa, pelo menos 4/5 por tarefa em até 240 s sem orientação, com objeto/evidência corretos. Agentes, CI, screenshots não substituem humanos. Continue todo trabalho técnico independente. Quando apenas gates externos/autorização restarem, reporte precisamente e pare: sem novas rodadas artificiais.

Ao final, reporte (a) source SHA/PRs, (b) gates e links CI, (c) métricas comparáveis e limitações, (d) débitos/owners e gates externos, (e) estado real de integração. Não declare COMPLETE se qualquer DoD obrigatório estiver sem evidência. Sem merge ou deploy não autorizado.
