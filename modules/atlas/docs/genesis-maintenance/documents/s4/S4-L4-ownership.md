# Ownership S4: manter contratos e localizar impacto

Scope `atlas-continuity-rag-genesis`. Base candidata (sem novo aceite): L=`S4:L3:system-flows`, A=`S4:L2:atlas-system`, C=`S4:L2:continuity-rag-operations`, B=`S4:L1:host-boundaries`, N=`S4:L1:native-runtime-delta`. M=`modules/continuity/src/masking-rules.ts`; F/P como nos predecessores.

## Delimite a mudança antes de agir

Identifique comportamento, estado, origem e dono. Sob autorização, revise corpos/receitas/vínculos e origens próprias em `modules/atlas`, `modules/continuity` e `modules/rag-studio`. `packages/core`, `packages/server`, protocolo/schema são fronteiras: documente o contrato para o dono, sem propor correção aqui. Gerados seguem origem/gerador. [A § Fronteira externa e pontos de manutenção]

## Atlas separa identidade, autoridade e atualidade

Corpo conserva octetos. Resultado inclui corpo, autoridade, validade, gaps e evidência. Receipt liga contrato, inputs, resultados dos predecessores e reviews; manifest seleciona o scope. Prosa igual pode ter resultado diferente. SHA-256 de transporte, Git blob e versão de input do kernel não são intercambiáveis. Endereço estável não prova bytes atuais; FRESH não implica HOLDS; tier não autentica ratificador. [A § Por que texto igual pode exigir outro resultado; A § Responsabilidades do motor e do host]

Observe present(version) divergente, ausência corroborada ou indisponibilidade/HOLD; stale é comparação. Members observa paths; file conteúdo. Falha de Git/leitura não prova remoção. F amplia teto de input a 2 MiB, não transforma transporte em observação. [A § Como mudanças de fonte orientam a revisão]

CAS não publica. Em F, accessor seleciona carrier publicado único no scope/provenance; prepare é candidato, publish refaz e exige binding de dois juízes distintos e gates de política/ator/ratificação. Avaliação não é publicação. P muda composição/emissão; equivalência em HOLD. Declarações locais não autenticam. Não herdar approval ou autoridade de fixture. [A § O percurso até uma leitura utilizável; N § Binding separado e publicação governada]

## Propague pelo resultado e preserve o passado

Mude receita/input com fontes/deps reais, captura/reobservação e ordem afetada. Rebuild avalia/relê o candidato, sem ativar. **Inferência contratual:** resultado completo validado e igual pode parar reinterpretação em key/result se vínculos do dependente seguem válidos; preserve receipts/bindings afetados e gates. Navegação é consulta; unidades independentes preservam resultados/receipts, observando fontes compartilhadas. [L § Mudanças propagam por resultados e vínculos]

Leia seleção corrente primeiro. HOLD não prova perda do CAS; `historical:true` inspeciona passado, sem atualizar inputs antigos. Retome candidato/resultados duráveis com inputs/bindings atuais; correção tem identidade nova e preserva recibos antigos. Retornar à publicação anterior exige scope/seleção/inputs/contrato e gates compatíveis; sem autorização automática ou proibição cronológica universal. Isso não prova recuperação/concorrência universais. [L § Após falha, separar recuperação de nova publicação]

## Host e Session têm portas diferentes

Atlas host: handlers/atlas.ts → core/atlas.ts → boundary. Chamadas diretas não criam Session ou hooks. Rascunho/staging não ratificam. P acrescenta catálogo/manifest de leitura, verifyRead, workspace/query/Genesis e entrada genesis-knowledge no gerador. Origens: adapter-io/src/surface/index.ts, cli/src/surface-mine.ts, boundary/script/build.ts dentro de Atlas. Paridade e execução separadas. [B § 3. Atlas host → pacote boundary → origens de domínio]

Default compacta, transform identidade, afterStep inerte. Continuity declara substituição por Location. H normal: governança/ferramentas, compactação/stream, uso/custo antes de afterStep; hosted/generate diferem. P reorganiza hosted context/recovery/Memory, revisão direcionada. Confira porta, não herde hooks ou instalação. [C § Session define quais hooks existem]

**Delta por merge (#2006, #2007, #2009).** Separe ownership de catálogo Git, geração SCIP e publicação/leitura Genesis. `.atlas/file-index.json` opt-in e report de byte ranges governam cobertura estática; contexto declarado precisa dos bytes correspondentes, índice de outro produtor exige digest explícito para substituir. Library não depende de mapa/Facts/review queue; cache/prefetch não ampliam scope. Owner de índice não herda ratificação/publicação; owner de renderização não certifica geração ativa. Evidência: ledger desta rodada; sem novo aceite.

## Continuity reduz o pedido e conserva recuperação

Antes de mascarar, confirme context_recall materializado e economia estimada. Arquive candidato antes da máscara; persista máscaras depois. Elas alteram cópias do pedido, não o histórico. Normalmente preserve os últimos cinco passos do assistente; urgência não pode ocultar a mensagem mais recente. Resultados executados pelo provedor e ferramentas protegidas ficam fora. Erros preservam 20 primeiras linhas; curtos ficam integrais. [C § Mascaramento preserva uma cauda recuperável; M:TAIL_STEPS/ERROR_LINES]

M protege: `skill`, `todowrite`, `todoread`, `context_recall`, `task`, `maestro_request_review`. Preserve a proteção. Stub aponta ao primeiro chunk; anexos ficam como nomes, sem seus binários. Índice, Markdown por hash e memory.json ficam em `<data>/continuity/<sha256(sessionID)>`. Hash/tamanho são conferidos; flush/rename/mutex não provam atomicidade da Session. Falha de carga deixa máscaras vazias e loaded definido, sem retentativa: não conclua que o arquivo recuperável está vazio. [M:PROTECTED; C § Mascaramento preserva uma cauda recuperável]

Recall exige permissão; busca/lista/referência ordinária são locais à sessão atual. Missing não equivale a “sem match”. Handoff privado e resume de checkpoint são caminhos explícitos do host, com prova da tentativa/tarefa/seat/sessão, não acesso implícito por hash. Mantenha `modules/continuity/src/v2/strategy.ts`, `masking.ts`, `archive.ts` e `tools.ts`; Atlas conserva a propriedade do log de contexto e a fila do commit. [C § Mascaramento preserva uma cauda recuperável; docs/specs/rivet/atlas-handoff.md]

## RAG separa fonte, chunk, revisão e prova

P host canonicaliza Location, hidrata Store e regrava SQLite, incluindo configuração e vetores. Fonte guarda caminho/hash/status; chunk texto/offset. NoteBytes marca mudança legível sem recut; reparse e rechunk separados; remoção deixa chunks. Falha de leitura não prova invalidação; transação/concorrência não demonstradas. [B § 2. HTTP RAG → Store por requisição → SQLite]

P pipeline inclui modelo/query/dimensão/tipo/métrica no hash; nomear modelo não grava vetores. Revisão/membership não congela corpus ou toda configuração. Comparar exige snapshots iguais e um campo entre parser/boundary/tokenizer/K/modelo; embedding exige vetores/sense fused. Perguntas e flags não provam replay, escopo ou uso pelo modelo. [C § Pipeline e revisão têm identidades distintas; C § Comparação exige uma mudança isolada]

P ask funde ranks quando disponível, mantém hits literais/K. Sense não prova uso. Trace revisionId versus questionId continua sem conversão comprovada. P aloca IDs livres após hidratação, sem prova de isolamento/concorrência. Canonicaliza antes de extrair, mas extrai antes de admitir; recusa não prova ausência de leitura. [C § Diagnóstico e percurso de manutenção; B § 2. HTTP RAG → Store por requisição → SQLite]

## Localize a implementação e feche com evidência

| Impacto | Origem |
|---|---|
| Identidade/ownership | `modules/atlas/packages/kernel/src/canonical.ts`; `modules/atlas/packages/knowledge/src/ownership/shape.ts` |
| Inputs/rebuild/consumo | Em `modules/atlas/packages/adapter-io/src/`: `ownership-input.ts`, `ownership-rebuild.ts`, `ownership-access.ts`, `governed-emit.ts` |
| RAG | Em `modules/rag-studio/src/`: `context.ts`, `revision.ts`, `compare.ts`, `ask.ts`, `trace.ts`, `proof.ts`, `admit.ts`, `extract.ts` |

Retrieval ativo histórico usa adapter-io/src/retrieval-model.ts; mudar só pack de referência pode não mudar comando. Memory filtra por owner sem confidencialidade; P compõe receipts conjuntos. [A § O percurso até uma leitura utilizável]

Fronteiras para o dono externo: em `packages/core/src/session/`, `compaction.ts` e `runner/llm.ts`; `packages/server/src/handlers/rag-studio-session.ts` e `packages/core/src/rag-studio/sql.ts`. [C § Diagnóstico e percurso de manutenção; B § Localizadores]

Fixe release/código/scope/recibos, sem transplantar R2. Porta CLI de F requer binding e publicação autorizados; HOLD não autoriza fallback bruto. Outro L4 é consulta. Dez holds herdados e J1/J2, binding e consumo pendentes; sem execução. Tokens/cobrança não expostos: UNKNOWN. [L § Manutenção e alcance da evidência]

## Delta de robustez do Rivet

Rivet e Atlas preservam a divisão: Board/host detêm publicação e admissão; Rivet conserva recuperação autorizada da sessão; Atlas comprova o checkpoint/arquivo já landed. A testemunha privada do modelo não muda o material nem a autoridade de tool. O leitor local continua no domínio de confiança do projeto single-owner e a retirada de grant não revoga retroativamente a leitura de uma prévia histórica pelo mesmo dono.
