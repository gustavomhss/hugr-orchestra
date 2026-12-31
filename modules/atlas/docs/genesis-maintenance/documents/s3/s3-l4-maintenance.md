# S3 L4 — receitas de manutenção segura

H: **Estado no momento da produção (2026-11-28T06:38:33Z):** `CANDIDATE_UNRELEASED` / `REVIEW_REQUIRED`. Fonte fixa: `gustavomhss/hugr-orchestra@1cde2ff7a71bcf7aecb5d030917b577165135d38`. As receitas descrevem mudanças no pin e seus negativos; não declaram execução, CI, importação ou publicação. P: comparação estática `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Este é um sucessor candidato, não admitido; afirmações/citações H salvo P explícito; IDs S3-R remetem às notas 18–24.

H: **Proveniência no momento da produção (2026-11-28T06:38:33Z):** nova adoção/correção por `/root/s3_l4_producer`, execução `15cc9853-0e71-4950-8813-0bfb66f82c8a`, protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`. O input é o alternativo `s3-provenance/files/bodies/l4-maintenance.md` (hash e bytes em `response.json`); os originais superiores, seus prompts e aceites históricos não foram recuperados. L1/L2 e L3-adoption-v1 estão liberados conforme atestado da principal nesta execução; o corpo L3 selecionado tem SHA-256 `17c3d7fdd7f693d66eefc29df3928d5bda449387db77a016a9b7b1f3cc3f0b99`. Estados antigos nos predecessores descrevem seu momento de produção; os recibos externos posteriores determinam sua liberação. Isso permite produzir L4, sem conceder aceite a este corpo. Recibos externos sobre seus bytes exatos determinarão sua liberação futura; o produtor não concede aceite. Runtime/CI/live nesta adoção: `NOT_RUN`. P: predecessores diretos candidatos (não aceitos): `s3-l3-flows` SHA-256 `f5806cefc6656a183fcb00e5ab7f4344ca11b184bf0190797e735f36794e75e7`; `s3-l1-maestro` SHA-256 `652118440362cc53e6878538a4492dcb7c45cd5678d33d41c3e0ee23b7bc29f3`; `s3-l1-relay` SHA-256 `7a3a4be0ae01b0880a41326a97a9d6b1d45bd47657b00ffd1336541cb47285e0`; `s3-l1-integrations` SHA-256 `eb20b061db0aabce13ac5e08ad3229524bf5efe6c6ba7d9b210710151e16be39`. O L4 só pode ser submetido após a admissão dos predecessores. Não transferir pareceres H para bytes P.

## 1. Formato obrigatório de uma mudança

Antes de editar, escreva: objetivo, fonte autoral, owner, consumers, tipo de aresta (`build`, `semantic`, `navigation`), gerados/cache, checks positivos, checks negativos e rollback/recovery. Preserve histórico/conflitos. Nunca altere fixture/golden apenas para obter PASS.

## 2. Acrescentar um companion à skill `backend-implement`

1. Edite a árvore autoral sob `modules/specialists/backend/skills/backend-implement`.
2. Use nome portável, arquivo regular UTF-8 e conteúdo compatível com os contratos da árvore; não atravesse symlink/root.
3. Confirme que a root já é declarada pelo seat e que o arquivo novo pertence ao membership. O grant da root cobre o filho; não crie grant novo por arquivo.
4. Rode/inspecione `SeatSkillContent` para tree, UTF-8, frontmatter/links e membership.
5. Regenere via `seatSkillsModule`/`seatSkillsFiles` para os targets Bun e Node. **Não edite** `orchestra-seat-skills.gen.ts` manualmente. P: o gerador adota a raiz comum de especialistas, chama checagem de ReviewCatalog para Lucy e declara regressões Bun/Node; CLI declara novos passos de build e packaged-skills uma entrada de digest. Verifique os artefatos realmente entregues; mudanças autorais não provam instalação. [S3-R-009, S3-R-010, S3-R-077, S3-R-087, S3-R-134]
6. Valide o embed e a extração de `SeatSkillRoot`: versão/digest, cache íntegro, reconstrução de cache parcial/adulterado e locks.
7. Exercite source e pelo menos o target compilado realmente entregue. Confirme que o seat consegue descobrir a instrução shipped.
8. Verifique negativos: arquivo fora da root, invalid UTF-8, symlink/escape e gerado manualmente divergente devem falhar. Para cache adulterado, a validação deve rejeitar a reutilização da cópia antiga; a extração deve reconstruir e validar uma cópia íntegra quando possível, sob o contrato de lock. A adulteração por si só não exige falha final da extração: erro final somente se a recuperação falhar, inclusive a aquisição do lock ou a verificação da cópia reconstruída. [Fonte: `modules/maestro/coordination/src/seat-skill-root.ts:90–100,118–128`.]
9. Registre bytes/hashes e target. Um link para Relay é navigation; só declare dependência Relay se o resultado consumir os bytes.

## 3. Trocar o label de um seat

1. Preserve o ID canônico e a config key.
2. Para seats com `labelEnv`, a variável tem precedência sobre `agent.<id>.name`; sem ambos, use default do roster.
3. Valide: não vazio, até 40 code points, sem controles/quebras, sem ID reservado e sem colisão com outro ID/label.
4. Se a fonte escolhida é inválida, a resolução volta ao default e emite warning; não cai para a fonte de prioridade seguinte.
5. Não altere routing, work-result tags, IDs persistidos ou histórico.
6. Não ofereça essa receita para renomear Maestro; seu nome é fixo nessa superfície.
7. Testes negativos: colisão, reserved label, controle, env inválida sobre config válida e alias legado. A env inválida deve demonstrar fallback ao default, não à config.

## 4. Criar ou alterar uma tool governada

1. Identifique registry/schema e owner real.
2. Defina recursos/efeitos e a porta de execução. Texto do prompt não é grant.
3. Mantenha caller/owner gate, profile floor, ToolSafety, permission snapshot e approval separados. Quando a aprovação for exigida, a resposta selecionada do owner deve ser genuína, ter `role=user`, pertencer à mesma Session e ser posterior à apresentação. Não pode existir qualquer mensagem intermediária com `role=user` (inclusive sintética); `reply-synthetic` e `reply-not-immediate` são recusas distintas. [Fonte: `modules/maestro/coordination/src/approval.ts:135–146`; L3 F2.]
4. Sincronize playbook/skill apenas quando forem parte do contrato; load de playbook não substitui approval. P: separe review local pedido pelo owner, resultado estruturado e admissão governada. Verifique freshness de evidência na reservation; não equipare revisão, rascunho de hook Archie ou registro de nova tool a grant ou publicação. [S3-R-075, S3-R-088, S3-R-105, S3-R-111, S3-R-120]
5. No Claude adapter, preserve `PreToolUse`/`canUseTool` por tool-use id e o caminho `turn.authorize`/`turn.execute`. P: o host foi reorganizado, SDK é lazy/async, account status é serializado e MCP/permission mudaram. Preserve o contrato H como oracle e verifique a implementação delegada e a policy efetiva antes de declarar equivalência; não derive autorização da documentação. [S3-R-053, S3-R-055, S3-R-057, S3-R-244, S3-R-246]
6. Não crie alias para contornar recusa. `Agent`/`Task` continua recusado; delegação usa Orchestra task/child Session.
7. Testes: owner correto + estado completo; caller errado; owner não nativo; skill não carregada; permission denied; mismatch de revision/child; restart que perde load in-memory.
8. Registre receipt da tool e, quando aplicável, settlement do workflow separadamente.

## 5. Alterar profile/policy/controle Relay

1. Edite a fonte autoral (por exemplo YAML ou TS) e regenere/compile o derivado previsto; não trate JSON compilado como origem.
2. Preserve IDs globais únicos depois do merge.
3. Confirme que o driver selecionado implementa os kinds/fields emitidos. TS, shell, `relay-gate` e integração Python possuem lifecycle/estado diferentes. P: Python acrescenta preflight de topologia, validação de outputs e cache por policy; catálogo e export de harness declaram testes, não execução. Core Relay passa ambiente explícito a comandos, não concede grant. Transferência extraída deve ser qualificada à parte. [S3-R-020, S3-R-127, S3-R-161, S3-R-168, S3-R-169, S3-R-177, S3-R-179, S3-R-247]
4. Marque judges advisory versus blocking explicitamente.
5. Exercite DoD/regressão/plan comparison conforme a superfície. `oracle_recheck.status=not-run` não fecha o controle.
6. Rode audit/verify para a propriedade correspondente, lembrando que exit 0 não executa checks nem prova artefatos atuais.
7. Verifique blank stdout consultando state/stderr/ledger; não o interprete sozinho.
8. Não edite failing fixture/golden para apagar a divergência. Atualização de oracle exige mudança consciente do contrato e revisão dos casos.
9. Registre tentativas, receipts e custos observados. Sem cost data, o audit usa `total: null` e a nota `not zero cost, unmeasured`; custo, billing e chamadas físicas ficam `UNKNOWN`, nunca zero por omissão.
10. Execute checks pela porta do repositório. O suporte literal no `AGENTS.md` pinado é: **“Tests run on GitHub Actions, never on this machine.”** e o comando documentado é `bun run test:ci <package> [test files...] [-t pattern] [--os linux|windows|both]`. Para `modules/relay`, somente arquivos `.py` selecionam pytest; outros alvos usam Bun. Um run inexistente continua `NOT_RUN`. P: a alteração observada de AGENTS neste comparativo foi orientação de terminal, não evidência de CI. Comando/target efetivos devem ser conferidos no pin exercitado; esta preparação não disparou run. [S3-R-008]
11. Registre o ID/URL/head SHA e resultado do run realmente observado; um guia, comando escrito ou status local não é CI verde.

**Delta de dependência — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410` (#2008).** Ao mudar staffing/dispatch, preservar write roots de Patty/Rosie, recusa de commands/edits/approval/publicação/delegação em Billy/Frankie e gate de Maestro/Lucy. Para human WP, verificar `workflow_approval` explícito com deadline de 15 min e revalidação posterior; approval salvo, provider text ou Bash approval não satisfazem a porta. Negativos relevantes: sprint só human/inject (work-required), boundary hook/standalone/all-gates, revisão/placement/token divergente, recusa/timeout, check obrigatório falho e interrupção após disposição autenticada. Reutilizar receipts válidos; apenas regressões efetivamente novas pedem novo CI. Esta lista é obrigação de manutenção, não afirma que os testes foram executados aqui. Evidência reutilizada: ledger das rodadas 05/06 e fontes pinadas no registro deste delta. Não constitui nova aprovação ou execução.

## 6. Adicionar preset/capability asset

1. Trate a mudança como dados: nome/destino reservado, fonte, licença e adaptação.
2. Não declare conexão, credencial, grant ou live acceptance por catalogação.
3. Verifique collision/provenance e mantenha o item `source-qualified`/pending até dependency integrity, conformance e aceitação específica.
4. Para disponibilizar ao seat, existe uma segunda mudança: carregar/embutir o asset na porta/skill realmente consumida e manter os gates.
5. Testes negativos: asset catalogado sem conexão; provider ausente; credencial ausente; seat sem grant; destino reservado sem handler.
6. Economia só é calculada com baseline e usage medidos.

## 7. Manter Dock ou Janitor

### Dock

- Preserve o transport desktop real: Electron main, loopback WebSocket e URL/token por launch.
- Não copie token entre launches nem gere um valor arbitrário.
- Diferencie hook direto de RPC/MCP e valide a ordem/permissão de cada porta. P: AppDockTools distingue browser/native e outputs texto/arquivo tipados; screenshot descrito requer verificação separada de media, permission e compatibilidade. Serve delega runtime; confirme composição real em vez de presumir a anterior. [S3-R-006, S3-R-011, S3-R-019, S3-R-039]
- Para ação incerta, registre receipt/efeito e mantenha HOLD; `unknown/uncertain` nunca permite replay automático, mesmo se a ação parecer inofensiva ou idempotente. [Fonte: `modules/app-dock/src/app-dock.ts:357–360`; L3 F4.]
- `stale-not-dispatched`: no máximo uma repetição automática, somente para uma instância de `NativeRPCError` com `code === "stale-ref"`, `outcome === "not-dispatched"` e `attempt < 1`; outros erros stale ou falhas não satisfazem essa regra. [Fonte: `modules/app-dock/src/app-dock.ts:388–390`; L3 F4.]
- Preserve o reaper Linux ligado ao lifetime da Session.

### Janitor

- Mantenha scanner/report/sink read-only.
- Falha do scanner retorna unavailable, não lista vazia/clean.
- Não acrescente delete/kill/restart como “conveniência” sem novo contrato, owner e revisão.
- Prove a composição com o store/desktop antes de afirmar persistência; nomes semelhantes não bastam.

## 8. Atualizar Atlas Memory de seats

1. O baseline permite apenas `backend`, `jimmy`, `archie` e `live`. P: Lucy aparece no reader de contexto, que não é grant de mutation/ownership. Preserve a lista H e requalifique qualquer alteração de authority com evidência específica. [S3-R-103]
2. Atualize código/descriptors/gates coerentemente; não autorize ID arbitrário ou agente customizado que o copie.
3. Preserve a spec backend-only antiga como conflito histórico com época.
4. Teste owners permitidos, owner proibido, outra Location/projeto e ausência de runtime.
5. Não reescreva a história para produzir uma narrativa sem divergências.

## 9. Definition of done local

A receita está completa quando fonte e gerados estão coerentes, checks positivos e negativos foram observados, consumers reais foram exercitados, receipts foram persistidos e runtime/CI têm status real. Sem execução, registre `NOT_RUN`; sem medição, `UNKNOWN`; sem dois pareceres independentes, o artefato não está aceito. P: estes são requisitos de manutenção, não checks executados; os candidatos e locators não demonstram eficácia de packaging, host delegado ou instalação.

## Evidência local de testes na revisão de PR

Ao mudar o formato de retorno de bash ou task, rode lucy-session-tests.test.ts em CI. Preserve o vínculo com a árvore revisada, o isolamento entre sessões, a identidade na repetição e a distinção entre falha e resultado indisponível. [C:modules/maestro/coordination/src/v2/workflow/review-session-tests.ts, C:modules/maestro/coordination/test/lucy-session-tests.test.ts]

## Alterar uma operação de planejamento (#2019, `93942453`)

Compare o descritor e o import em `modules/maestro/arsenal/src/registry.ts` com a lista restrita de `packages/core/src/tool/upstream-arsenal.ts`. Confira o recibo de capacidade, a identidade e o orçamento da resposta nos testes `packages/core/test/{maestro-arsenal,upstream-arsenal}.test.ts`. Para mudanças em uma proposta, confira também a preservação dos controles em `modules/maestro/coordination/test/v2-upstream-relay-admission.test.ts`. Inclua os casos de rótulo de aceite duplicado em Task e de chaves de estado de Relay que só diferem por caixa ou terminam em ponto. Não use um descritor sem efeitos como autorização ou um comando citado como prova de que o teste passou.

## Native Board — scoped source maintenance (aggregate)

Preserve native private event version/history, exact Task generation, physical custody, owner policy and signed receipts. Lost ACK/cold restart reconcile durable input or retained checkpoint once; stale policy/generation/ref/receipt holds. Use original evidence and explicit controlled-vs-live limits; no native Atlas activation or retroactive rewriting.

Consolidated native Board code slice, feature-gated; controlled host and local test evidence is distinct from real sandbox/provider, production rollout and native Genesis qualification. Source code tree `0322eedcb40dbbb9958bd20f6d6f8cf9977ab301`. Direct source anchors: `modules/maestro/coordination/src/v2/board-native-admission.ts`; `modules/maestro/coordination/src/v2/board-native-evidence.ts`; `modules/maestro/coordination/src/v2/board-native-insights.ts`; `modules/maestro/coordination/src/v2/board-native-integration.ts`; `modules/maestro/coordination/src/v2/board-native-mandate.ts`; `modules/maestro/coordination/src/v2/board-native-package.ts`. The exact mode/blob stamps for all affected paths and direct keys are in [updates.json](../../updates.json). Prior historical claims, holds and generation receipts above retain their original scope.

### Scoped native plan-repair continuation (2026-12-31)

The focused controlled retained-plan fixture checks read-only options, stale revision refusal, the exact retained repair runner permit, one execution and replay, new validation/plan and independent subsequent review. Prior assertions retained, no real provider or Chromium claim.

### Scoped actionable hold evidence (2026-12-31)

Focused controlled retained-plan and clarification fixture 1/124, model 1/6, actual Solid/SDK controlled DOM and scoped compilers pass. No real Task FIX_FIRST runtime receipt or real Chromium/provider qualification claimed.

### Native admission clarification generation (2026-12-31)

Exact local product tree 816ee876b5366ba047fb309c9f0f9ae788e483e2. One directly affected controlled native host case passed 189 assertions (two clarification rounds, exact old input/receipt retention, raw stale prompt refusal, no wake, new READY and plan, idempotent replay), final scoped App compiler EXIT0, actual generated SDK and controlled Solid/HTTP client DOM proof. Backend source compiler was resource-killed in earlier attempts; final bounded attempt ended by SIGTERM at 100.2s and 4282 MiB maximum RSS without TypeScript diagnostics. Backend and Server compiler qualification pending; no full suite, real browser, live model, production enablement or native Genesis activation.

### Native Task FIX_FIRST repair — 2026-12-31

The durable repair checkpoint and round-specific command IDs make a lost response recoverable without charging another retry or waking the model. Exact old promoted inputs, turn receipts and prior signed review references remain journal evidence; the first generation remains compatible.
