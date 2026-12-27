# Manutenção cumulativa de S4

Scope `atlas-continuity-rag-genesis`. Procedimento histórico sob predecessores `c4a2992369f2309cbb5ffb8f166abbd7c3b81a4c`; sucessor pendente. P = `modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s4`; F = runtime congelado; comparação do produto = baseline nos predecessores.

## Delimitar a mudança e preservar a revisão

Antes de produzir, registre necessidade, fonte/receita a mudar, efeito, critérios e unidade de controle. Fixe corpus, runtime e release pertinente separadamente; preserve pins herdados, inclusive o R2 usado pela L2. Guarde pedido, resposta integral, corpos, fontes, manifestos, decisões, correções e recibos originais. Correção gera revisão nova sem substituir o arquivo julgado.

Separe autoria, aceite semântico, binding e autorização. `supported` descreve sustentação, não concede publicação. Não reutilize binding anterior. Base: `S4:L2:genesis-governance`, “Finalidade e compromissos separados” e “Ler recibos sem transportar autoridade entre revisões”.

## Escolher a fonte que governa o comportamento

| Mudança | Ponto de manutenção documentado |
| --- | --- |
| Identidade e vínculos de ownership | `modules/atlas/packages/kernel/src/canonical.ts`; `packages/knowledge/src/ownership/shape.ts`, `read.ts`, `update-plan.ts` dentro de Atlas. |
| Observação e reconstrução | `modules/atlas/packages/adapter-io/src/ownership-input.ts` e `ownership-rebuild.ts`; preserve present/absent/unavailable. |
| Autoridade e ativação | `modules/atlas/packages/adapter-io/src/compose.ts`, `policy.ts`, `read-access.ts`, `governed-emit.ts` e `store.ts`, em conjunto. |
| Transporte nativo | `modules/atlas/scripts/genesis-native.ts` e `packages/adapter-io/src/genesis-native*.ts` dentro de Atlas. O piloto histórico continua com seu contrato próprio. |
| Integração Atlas no host | `packages/core/src/atlas.ts` e `packages/server/src/handlers/atlas.ts`; chamadas de modelo desse percurso não herdam automaticamente Session/Continuity. |
| Sessão e RAG | Percurso e localizadores de `S4:L2:continuity-rag-operations`, especialmente “Diagnóstico e percurso de manutenção”. |

Edite origem e regenere pela rota autorizada, não bundles manualmente. Atlas boundary/script/build.ts mapeia surface/mine/native-header/context; produto comparado acrescenta genesis-knowledge, build serial e declarações divididas. No boundary, `bun run generate` é o comando declarado. Compare outputs reais; não herde paridade histórica. [S4:L2:atlas-system § Fronteira externa e pontos de manutenção]

## Diagnosticar Continuity e RAG sem perder fronteiras

Default SessionCompaction: compacta, transform identidade, afterStep inerte. Continuity declara contribuição por Location, não instalação global. Hosted/generate históricos diferem; produto comparado reorganiza contexto/recovery/Memory. Verifique a porta e os helpers, sem transferir hooks.

Masking modifica a cópia enviada ao modelo. Exige recuperação disponível, economia estimada e archive-before-mask. Preserve os cinco passos de assistente da cauda normal; no urgente, exclua a mensagem mais recente. Resultados executados pelo provider ficam fora; erros mantêm vinte linhas iniciais ou o erro curto inteiro. As ferramentas protegidas são `skill`, `todowrite`, `todoread`, `context_recall`, `task`, `maestro_request_review` (`modules/continuity/src/masking-rules.ts`). Isso não prova recuperação universal.

RAG host hidrata Store, opera e regrava SQLite por Location canônica, incluindo pipeline/revisão/vetores. Fonte guarda caminho/hash/status; chunk texto/offset. NoteBytes não recorta; falha de leitura não comprova invalidação. Reparse/rechunk distintos. Canonicaliza e extrai antes de admit; recusa não demonstra ausência de leitura prévia. Ver handler, rag-studio-session.ts, core/rag-studio/sql.ts.

Separe corpus, snapshot e pipeline. Modelo nomeado habilita embedding sem gravar vetor; redo-numbers é separado e requer encoder. Comparação exige snapshots iguais e um campo permitido; flags não provam replay. Trace permanece aberto; IDs locais melhoraram sem prova de concorrência. [S4:L2:continuity-rag-operations]

## Interpretar affected e trabalho preciso

Capture inputs reais: bytes, versões de kernel, ordem e declarações. SHA-256/Git blob não substituem `OwnershipInput.version`. Indisponível exige HOLD; não significa ausência comprovada ou conjunto vazio. `affected` é o fechamento conservador de build; o trabalho preciso pode ser menor após comparar inputs e resultados de predecessores. Links de navegação não são arestas de build.

Preserve o resultado completo: corpo, autoridade, validade, gaps e evidência. Alterar autoridade com a mesma prosa muda o resultado e pode propagar. Já uma nova avaliação, sob receita/inputs atuais, pode renovar receipt e vínculos e validar exatamente o mesmo resultado completo. Nesse caso, a propagação por resultado pode parar, desde que os inputs próprios, contrato e demais dependências do sucessor continuem válidos. Não basta igualdade de Markdown. Unidades independentes preservam resultados/receipts somente enquanto seus próprios vínculos seguem válidos; fonte compartilhada declarada continua relevante. Fonte: `S4:L3:system-flows`, “Mudanças propagam por resultados e vínculos”; `S4:L2:atlas-system`, “Como mudanças de fonte orientam a revisão”.

**Delta por merge (#2006, #2007, #2009).** Para manutenção file-index, fixar inventário Git, fontes adicionais, bytes SHA-256, report e produtor de SCIP; preservar índice alheio sem digest explícito de substituição. Resolver externos/ausências sem inferir subpath runtime ou cobertura semântica. Para Genesis, sucesso do cache de identidade exige fingerprint exato e read/decode novos; não inferir hit por timestamp/tamanho. Reutilize evidência de merges, propague só claims/resultados afetados e preserve contratos/inputs dos demais. Library sem mapa não significa que a publicação esteja incorreta. Evidência: ledger desta rodada; sem novo aceite.

## Preparar outputs aceitos e reconstruir candidato privado

Produza revisão, obtenha dois julgamentos reais pertinentes e preserve originais. Prepare pacote completo e vincule candidato/contrato/critérios/result/input. Atualmente só há drafts, não approvals: não execute ativação. Mudança exige conferir novo candidato.

Driver histórico `P/runtime/maintenance-operation.mjs` via rebuildOwnershipUpdate: entries com driver/protocolo file:, input_keys ordenados. Mesmo scope/roots/keys/layout/contrato/deps; não migra topologia/membership. Receita deriva versão observada, não SHA de transporte. Verifique compatibilidade com F antes de usar; não presumir no produto comparado.

No driver histórico, run retorna output aceito do CAS; evaluate retorna reviews persistidas apenas para scope/result/arrays/input-deps exatos. Não são chamadas de modelo. Divergência pode dar HOLD; não contorne planner. Preserve recibo completo de affected/calls/candidato/capturas/avaliações. [P/producers/maintenance-driver/usage.md]

## Ativar e verificar pela porta servida

Rebuild histórico produz candidato privado. Ativação exige porta correspondente, baseline publicado, estado isolado, política/ator/ratificação e binding válidos. Produto comparado tem holds de equivalência; sem autorização ou prova atual, não publicar. Não usar autoridade de fixture.

Abra outro leitor sobre o mesmo estado publicado. Use `ownership.index/read` via CLI; confirme manifesto/result/receipt e corpo ou H2 solicitada, preservando HOLD e histórico explícito. CAS durável sem carrier publicado não é consumo corrente; raw Markdown não substitui a leitura Atlas. Compare efeito e intenção; registre independentes preservados. Fonte: `S4:L1:native-runtime-delta`, “Binding separado e publicação governada” e “Consumo e manutenção pela porta real”; `S4:L3:system-flows`, “Após falha, separar recuperação de nova publicação”.

## Classificar evidência e encerrar o registro

CI histórica 43094387837/1b5a4801: 220 casos, 22 mutações, 18 outputs, dois WARN; driver NOT_RUN. CI 48223255006: typecheck e 78 testes focados verdes, scanner só sintaxe. Nenhuma comprova novo binding ou operação. Dez holds/limites herdados continuam; custo/modelo/tokens/tentativas físicas não expostos UNKNOWN. [P/producers/ci-c1/receipt.json; L3 § Manutenção e alcance da evidência]

## Delta de robustez do Rivet

Na manutenção do Rivet, diferencie controles de resumo automático, máscara de pressão e recuperação explícita. Verifique o conteúdo nativo ou a série de arquivo por identidade exata; compare o checkpoint escolhido com o blob landed e o shard válido atual. Leituras selecionadas e joins de validação foram estreitados, mas a composição do manifesto Atlas ainda observa todo o projeto. Para comparar desempenho, separe bytes/tokens estimados, chamadas, SQL, I/O e latência medida; não deduza cobrança ou qualidade a partir de fixtures.
