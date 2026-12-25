# Fronteiras do host: Session, RAG e Atlas

**Evidência estática.** H: `1cde2ff7a71bcf7aecb5d030917b577165135d38`; protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`. P: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. O censo histórico de 2.220 caminhos e 12 externos não muda. Código, inferência e intenção são distintos; sem aceite ou execução deste sucessor.

## Localizadores

Linhas H salvo prefixo P/. `artifact-v2.json`/`source-provenance-v2.json` vinculam evidência histórica; manifesto do sucessor vincula deltas P.

| Sigla | Caminho exato ou prefixo |
|---|---|
| S | `packages/core/src/session.ts` |
| C | `packages/core/src/session/compaction.ts` |
| L | `packages/core/src/session/runner/llm.ts` |
| I | `packages/core/src/session/runner/index.ts` |
| P | `packages/core/package.json` |
| D | `packages/core/src/rag-studio/sql.ts` |
| RS | `packages/server/src/handlers/rag-studio-session.ts` |
| RH | `packages/server/src/handlers/rag-studio.ts` |
| RP | `packages/protocol/src/groups/rag-studio.ts` |
| RT | `packages/schema/src/rag-studio.ts` |
| AH | `packages/server/src/handlers/atlas.ts` |
| AC | `packages/core/src/atlas.ts` |
| V/ | `modules/continuity/src/v2/` |
| R/ | `modules/rag-studio/src/` |
| A/ | `modules/atlas/packages/adapter-io/src/` |
| B/ | `modules/atlas/boundary/` |
| M | `modules/atlas/packages/cli/src/surface-mine.ts` |

## 1. Session → runner → compaction/Continuity

**Finalidade e admissão.** Registro, execução e contexto são distintos. H: `Session.prompt` aplica hooks, preserva identidade repetida, admite entrada e pode disparar `resume`; aceitação não é conclusão. `compact` exige exclusividade. P adiciona coordenação de arquivamento e erros explícitos de busy, recovery e execução indisponível; não prova recuperação. [H S:290–355,491–518,667–687; I:24–47; P S:489–496; I:14–22]

**Sequência histórica.** Runner verifica Location/governança antes de promover entradas, deriva ferramentas, transforma/compacta antes do stream normal e pode repetir iteração; overflow tem recuperação delimitada. Publica chamada antes do efeito, uso/custo antes de afterStep. P reorganiza contexto hosted e registra tentativa/dispatch antes de compactação/provider, com autorização e escopo separados. Revisão P é direcionada, não prova do ciclo inteiro. [H L:185–272,289–357,449–564,588–642; P L:151–155,190–195,230–267,348–354,586–589]

**Persistência e transformação.** H consulta mensagens/eventos e delega contexto ao Store. Compactação publica Started/Ended e limita resumo; prompt não garante fidelidade. P retira membro antigo `context` da interface Session e distingue resumo vazio/falha/interrupção de Ended; auto depende da configuração. Projetor, crash e recuperação integral não foram demonstrados. [H S:435–489,749–764; C:17–60,108–179,197–275; P C:267–359,373–382]

**Default:** `SessionCompaction.node` combina compact/compactIfNeeded/compactAfterOverflow com transform identidade e afterStep inerte em H e P. [H C:277–329; P C:431–432]

**Ligação com Continuity.** `V/index.ts:3–17` declara a substituição e ferramentas (exports P:340–357), sem demonstrar instalação global. Habilitada, a estratégia arquiva conteúdo antes de persistir máscaras e exige recall disponível para mascarar. A sumarização em segundo plano descarta resultado se o contexto mudou e limita falhas consecutivas. Os gatilhos dependem do modelo e da última entrada guardados pelos hooks. [V/strategy.ts:122–180,183–300]

O recall autoriza a ferramenta e chama `SessionHistory.loadAll` com a sessão do contexto; não recebe outra sessão e não procura arquivos de outra sessão por hash. Distingue busca sem resultado, referência ausente e arquivo indisponível; pagina em UTF-16 com limite de bytes. O arquivo local usa `<data>/continuity/<sha256(sessionID)>`, índice, Markdown por hash e máscaras em `memory.json`. O host liga o port opcional Rivet–Atlas ao commit de registro da fila; host grant exato, visibilidade privada conhecida, origem nativa atual, artefatos limitados/verificados e falha fechada são requisitos. Resume histórico no Atlas exige origem landed e checkpoint explícitos, não autoridade de preview/ID de hash. A opção low-level de metadado sem blob não é utilizada pelo novo caminho do produto. Sem ativação ou inferência adicional no turno normal. [V/tools.ts; V/archive.ts; packages/core/src/rivet-atlas.ts; docs/specs/rivet/atlas-handoff.md]

**Outros caminhos H.** Engine hospedada usa histórico sem os hooks normais de compactação; memory.archive emite evento sintético. afterStep isolado não comprova arquivo Continuity. generate não usa o ciclo de ferramentas; compact manual resolve modelo. P introduz contexto hosted e `createHostedMemory`; reavaliar seus helpers antes de herdar as garantias H. [H L:231–272,358–383,427–448,559–564,684–717; I:33–39; V/strategy.ts:257–300; P L:151–155,348–354]

**Manutenção:** S para admissão; L para governança/hooks; C para orçamento/resumo; V para recall/arquivo. Checklist H não substitui fluxo; P delega recuperação e Memory a helpers próprios, ainda não qualificados integralmente.

## 2. HTTP RAG → Store por requisição → SQLite

**Contrato.** RP declara rotas por Location. RH traduz erro rejected em recusa; H RT fixa embedding=false. P RT adiciona modelo, query, dimensão, tipo numérico, métrica, sense, texto de comparação e no_key. K/dimensão são inteiros no schema; não inferir validação completa. `setPipeline` nomeia modelo e altera hash; `enableEmbedding` legado ainda recusa. [H RP:9–155; RH:32–47; RT:48–70,178–182; P RT:23–48,78–83,122,181,197–200; R/revision.ts:68–88; R/embed-off.ts]

**Ciclo e dados.** H RS carrega Store por Location, relê arquivos, roda noteBytes/operação e regrava tabelas. P canonicaliza Location e adota aliases; fora de repo distingue raiz placeholder; carrega/salva configuração, revisão/modelo e vetores, além de fontes/chunks/perguntas/traces. SQL vetor usa chunk/model e índice de Location; fontes guardam caminho/hash/status, chunks texto/offset. [H RS:18–134,139–275; D:6–81; P RS:24–178,191–291,294–459; D:44,81–96]

**Inferência:** leitura pode atualizar/regravar dados. O ciclo explícito RS não demonstra transação abrangente ou isolamento de concorrência, alias e migração. SQLite é destino, não recibo de atomicidade.

**Admissão.** H extrai antes do gate; P `admitFile` canonicaliza antes de extrair, depois chama admit. Gate separa projeto/Location/permissão externa; não inferir ausência de leitura prévia ou autorização completa. [H RH:55–63; R/admit.ts:4–28; P RS:183–188; R/context.ts:19–80]

Bytes novos podem marcar fonte unread e excluir chunks stale. H falha de leitura não prova invalidação; P ainda precisa de recibo de indisponibilidade e permissão para declarar equivalência. Não confundir ausência, mudança e busca vazia. [H RS:77–99; R/reparse.ts:4–14; R/search.ts:4–26; P RS:79,176]

**Ligação de identidade.** H e P: ask grava por revisionId, proof procura questionId; RS salva traces de perguntas, sem demonstrar conversão. P aloca rev/q disponíveis no Store reidratado e há teste declarado de preservação de IDs; isso corrige a causa local H no código, não comprova isolamento entre Locations ou concorrência. [H R/ask.ts:29; R/trace.ts:3–6; R/proof.ts:4–25; D:34–70; P R/ask.ts:38; R/context.ts:252–260; RS:428–436; modules/rag-studio/test/proof.test.ts:143–165]

Persistir members não torna busca histórica: usa fontes/chunks vivos. P ask/compare podem usar pipeline atual, não prova de reprodução. RH injeta encoder de integração configurada; sem chamada real aqui. Manter trace/identidade/autoridade, transação, schema e configuração vinculados. [R/search.ts:4–26; P R/ask.ts:21–31; R/compare.ts:32–59; RH:42–46,117–148]

## 3. Atlas host → pacote boundary → origens de domínio

**Residual family delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** A opção de leitura `structuralWhenAbsent` permite catálogo estrutural read-only quando falta o store; o manifesto registra a limitação `atlas-store-missing` no bootstrap. O host de operação recusa quando o estado anterior não é ok **ou** esse marcador está presente (`store-unavailable`), portanto preview estrutural não autoriza mutação nem substitui setup. `trackedStore` pode reutilizar a população rastreada fornecida, e o ramo sem arquivos pendentes evita uma leitura vazia; `gitOut` aceita opções explícitas de ambiente, timeout e buffer, sem implicar que todos os consumidores as usem. O adaptador de índice chama `deriveEdges` diretamente; `compileTerritoryIndex` compila regexes uma vez, ordenadas por prefixo literal com desempate estável na ordem de declaração. São contratos de fonte delimitados, não garantia de equivalência de todo bundle gerado, desempenho, serving nativo ou admissão de conhecimento.

Pinned sources: [modules/atlas/packages/adapter-io/src/run-git.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/atlas/packages/adapter-io/src/run-git.ts); [modules/atlas/packages/adapter-io/src/surface/read-catalog-index.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/atlas/packages/adapter-io/src/surface/read-catalog-index.ts); [modules/atlas/packages/adapter-io/src/surface/read-git.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/atlas/packages/adapter-io/src/surface/read-git.ts); [modules/atlas/packages/adapter-io/src/surface/read-manifest.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/atlas/packages/adapter-io/src/surface/read-manifest.ts); [modules/atlas/packages/adapter-io/src/surface/types-read.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/atlas/packages/adapter-io/src/surface/types-read.ts); [modules/atlas/packages/index/src/territory.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/atlas/packages/index/src/territory.ts); [packages/core/src/atlas-host.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/core/src/atlas-host.ts); [modules/atlas/boundary/src/generated/surface-read.d.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/atlas/boundary/src/generated/surface-read.d.ts). Author-side supplement; no independent verdict, native binding or publication.


**Complemento de materialidade #2009 — host do file-index.** A presença de `.atlas/file-index.json` seleciona o ramo explícito após health não vazio. O host enumera `git ls-files --full-name -z` sem optional locks/fsmonitor, com timeout de 30 s, até 32 MiB de stdout e 64.000 bytes de stderr. Falha de processo, status não zero ou truncamento recusam a enumeração (`Cannot enumerate tracked files`); a decodificação UTF-8 é fatal e uma falha do update retorna o erro do ramo. A presença da configuração não autoriza fallback silencioso para o indexador de linguagem. Isso delimita a aquisição; não amplia a prova de cobertura, freshness ou autoridade. Evidência: #2009, `packages/core/src/atlas.ts` no pin atual e recibos originais. Sem novo aceite.


**Entrada efetiva.** H Core depende do boundary; AH resolve Location, AC abre a raiz, traduz exceção em Unavailable; ausência de .atlas é empty, não erro. P AC passa projectId/accessContextId e expõe verifyRead; AH acrescenta workspace/query/impact/Genesis por contexto de projeto. A origem captura manifest/operation/catalog e usa índice identificado na verificação; não prova execução empacotada. [H AC:103–147; AH:19–37; A/surface/index.ts:136–159; P AC:121–136; AH:46–137; A/surface/index.ts:163–176,188–245]

H AC importa surface/mine; B exporta gerados e mapeia suas origens com --check. P adiciona genesis-knowledge, builds seriais e declarações divididas. Ausência de caller interno não exclui host; paridade e build do bundle não foram provados aqui. [H AC:5–34; B/package.json:23–29; B/script/build.ts:16–19,29–81; P B/script/build.ts:9–32,77–103]

**Modelos e autoridade H.** AH chama modelo fora de Session; sessionID descritivo não prova hooks/permissões/arquivo. AC grava resposta drafted com modelo/motivo; origem não cria proposta desse rascunho. Resposta humana ainda exige decisão e runtime. P review encaminha expectedHash opcional; efeito concorrente não verificado. [H AH:40–71; AC:248–279; A/review-answer.ts:61–86; A/surface/review.ts:134–174; P A/surface/review.ts:141–144]

A origem resolve o ator por `ATLAS_ACTOR` ou git user.email e o chama de declaração, não autenticação. Territórios exigem token de ratificador e um ratificador específico para T0; a resposta manda comprometer o catálogo. Essas regras de domínio não demonstram autenticação HTTP. O middleware global, a instalação das rotas e a resolução de Location não foram capturados; não se conclui nem acesso anônimo nem autorização completa. [A/surface/review.ts:200–254; AH:19–37,73–114]

**Mineração e setup.** H AC usa dois passes advisory em torno de chamadas concorrentes; staging não é promoção nem snapshot imutável. P M passa claim/abstenção ao parser, não a coleção H; compatibilidade integral pendente (S4-R-048). P AC resolve Node gerenciado para TS e Bun para Python, com indisponibilidade explícita; não comprova ferramenta instalada/índice produzido. [H AC:318–341,152–196; M:1–7,43–86; P M:76–79; AC:181–244]

**Delta de primeira abertura Atlas (dev @ `d373b3b5c59b17fafa49c4cc55e25a967c633052`; #2006, #2007).** A superfície pode enumerar arquivos do índice Git local sem store de knowledge, fatos ou índice SCIP. `readCatalogCode(repoPath, "local")` enumera `ls-files --stage -z`, liga revisão/digest e verifica correspondência ao HEAD; o witness recaptura Git no fim, reutilizando digest somente se a entrada observada é idêntica. A superfície mantém estado de enumeração indisponível e ausência/cobertura incompleta do code index explícitos; lista de arquivos não é prova de conhecimento, dependency graph completo ou promoção. No primeiro read local usa Git sem optional locks/fsmonitor, sem protocolos e sem lazy fetch, com diretórios Git isolados da configuração ambiental listada. Em Bun/Windows, apenas ETIMEDOUT nessa operação read-only pode ser repetido uma vez com tempo restante do orçamento original de 2.000 ms; não ampliar timeout, não generalizar retry a writes ou operações de modelo. Setup, extração e writes governados continuam separados. O diff #2007 também regenerou o boundary e preservou o controle Windows idle; a entrega de instaladores completos tem gates próprios, não é atestada por este delta estático.

Fontes D: [surface/index.ts](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/modules/atlas/packages/adapter-io/src/surface/index.ts), [surface/read-catalog.ts](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/modules/atlas/packages/adapter-io/src/surface/read-catalog.ts), [teste bootstrap](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/packages/core/test/atlas-bootstrap.test.ts). Evidência existente: [#2006](https://github.com/gustavomhss/hugr-orchestra/pull/2006), [#2007](https://github.com/gustavomhss/hugr-orchestra/pull/2007), [regressão Windows](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49077038599). Sem novo teste nem aceite operacional global.

**Incremental merge delta — dev `660a1003649585d6c3130fc50d417b66b62de807` (#2009).** O indexador de arquivos é opt-in via `.atlas/file-index.json`; usa inventário local Git e fontes adicionais explícitas, sem instalar dependências do projeto. `index.scip` e o report privado são produzidos separadamente dos imports do produto; não sobrescreve índice de outro produtor sem digest de substituição explícito. Os resultados distinguem arquivos, destinos externos e ausências; a resolução de contexto informada pelo operador deve permanecer vinculada aos bytes. O PR #2009 relata 13.757 tracked files, cinco fontes adicionais e 27.139 edges no catálogo observado. É prova daquela cobertura estática, não garantia de cobertura semântica ou de todos os projetos.

Pinned sources: [packages/core/src/atlas-file-index.ts](https://github.com/gustavomhss/hugr-orchestra/blob/660a1003649585d6c3130fc50d417b66b62de807/packages/core/src/atlas-file-index.ts); [packages/core/src/atlas-module-resolver.ts](https://github.com/gustavomhss/hugr-orchestra/blob/660a1003649585d6c3130fc50d417b66b62de807/packages/core/src/atlas-module-resolver.ts); [packages/core/src/atlas-resource-links.ts](https://github.com/gustavomhss/hugr-orchestra/blob/660a1003649585d6c3130fc50d417b66b62de807/packages/core/src/atlas-resource-links.ts); [docs/guides/atlas-screen.md](https://github.com/gustavomhss/hugr-orchestra/blob/660a1003649585d6c3130fc50d417b66b62de807/docs/guides/atlas-screen.md). Original historical evidence and scope are preserved; no new approval or native publication.

**Manutenção:** AH para rotas/modelos; AC para raiz, falhas e processos; origens Atlas para revisão/mineração; B para empacotamento. A unidade sustenta essas ligações estáticas, preservando lacunas de composição, atomicidade, autenticação e paridade. Aceite independente e vinculação em runtime permanecem pendentes; este corpo não confere autoridade para publicar ou ratificar.

## Verification host boundary

The new location port is default-disabled and admits only a trusted native verification continuation, not an external execution host or model proxy. Its optional host status/diff receipts remain separate from provider messages and usage. A durable private state binder, independently exclusive read-only workspace custody, fresh authority and retained output proof are necessary; unresolved work holds the existing recovery attempt. A qualified candidate stops the automatic routine; no next provider request or prompt notice is emitted before the separately implemented authorized evidence reader. There is no write operation, live adapter or native activation claim.

## Optional P1b boundary

The successor provides host-only composition interfaces for a restricted sealed Linux JSON-data oracle, protected private journal, verified retained bytes and explicit owner-authorized manual decision. It does not install production trust, runtime, reader or decision admission; the existing default stays disabled. Protected state requires an external monotonic witness and key supplied outside SQLite, while actual receipt issuance comes from the live custodian. Sealed images and namespaces are not an assertion of isolation from the trusted host/OS administrator. A manual native D2 admission may recover exact original bytes only through the genuine bounded reader under the owner's current scope; no automatic provider wake, external route, P2 write or billing claim follows.

## Delta incremental: observação passiva no Continuity existente

SessionCompaction ganha capability opcional somente leitura de membership de máscara, implementada pela estratégia Continuity habilitada na Map da Session já carregada com sucesso. Ausência/erro/disabled devolvem desconhecido, sem criar Session, ler arquivo, chamar recall ou expor referência. Esse é o único mecanismo de compactação/arquivo/máscaras. O observador opcional de wire final não transforma membership em prova de original, presença/ausência por causa da máscara, retenção atual ou autorização. O original exato lido permanece qualificado quando comprovadamente visível mesmo com máscara histórica; sem novo engine ou native activation.

## Rivet identity consolidation

Rivet é a identidade pública do engine Continuity já existente, incluindo a observação final opcional. O resolver de settings reconhece `rivet` e `continuity` no documento prioritário; conflitos normalizados desabilitam a estratégia, preservando compactação simples. A ferramenta `context_compact` mantém ID, schema e política; apenas a mensagem de desabilitado usa Rivet. `context_recall`, archive, aliases, registro, storage e membership mantêm seus contratos. A decisão de mask persistida só é aplicada com recall disponível no wire; não é garantia de restore ou de visibilidade.

## Rivet–Atlas: handoff privado delimitado

O origin proof verifica ainda o marcador opaco e a mesma identidade do bundle Board merged; cada byte atual selecionado do log/chunk precisa corresponder ao objeto Git regular literal daquele commit. Consultas locais limitadas sem lazy fetch/replacement objects, recheck do grant/owner e checkpoint antes da exposição/admissão. Bytes locais coerentes mas substituídos não certificam origem. [docs/specs/rivet/atlas-handoff.md]

### Atribuição direta fora do watch histórico

- `apps/cli/test/fixture/rivet-atlas-native-behavior.ts`: `100644:9dbd3f3e782a1351c530c8df5c2e009b3e50874d`
- `apps/cli/test/rivet-atlas-native-behavior.test.ts`: `100644:7e8deb643c4725df765b422148354c18e1e56479`
- `docs/guides/atlas.md`: `100644:117919f43b19c887d3dcef6b071e76585c8995aa`
- `docs/guides/context.md`: `100644:785181fc1c31090d82918873b216fefbf3b0d304`
- `docs/specs/rivet/atlas-handoff.md`: `100644:aa3999321fb41d4721e56e2a13e1a4ea8bf38079`
- `modules/atlas/boundary/src/generated/context.d.ts`: `100644:7999d2b44b0c3df0ed9197922dc15f027d1c20f4`
- `modules/atlas/boundary/src/generated/context.js`: `100644:a7289e475719fd2f745d0e4dcbffff9fbe35d81c`
- `modules/atlas/boundary/src/generated/mine.js`: `100644:3bb5b0fdc89d73493bf2b3fd8710b4d7bf757b66`
- `modules/atlas/packages/adapter-io/src/respawn-brief.ts`: `100644:24e908b42415e84e739dd32b42737058b58a99d1`
- `modules/atlas/packages/adapter-io/test/context-log.test.ts`: `100644:e7d07a4edf5897f375c888695b9c630a26d69431`
- `modules/atlas/packages/adapter-io/test/respawn-brief.test.ts`: `100644:fef250d831edfebfb98add335fc722058a28e41a`
- `modules/continuity/src/v2/atlas-export.ts`: `100644:a6dbd63145b3246ae0a26b9a71777c8b80eb12a6`
- `modules/continuity/test/rivet-atlas-export.test.ts`: `100644:655ae82c181f6d1b6c050301fe1952912aea6010`
- `packages/core/src/atlas-host-memory.ts`: `100644:07df007d1b1f65d9e2e9caff5da8fa74c138674e`
- `packages/core/test/atlas-host-memory.test.ts`: `100644:d68b69eab9cc92ca31371d3694c5bc69b7308e8a`

R1 preserva os fatos da qualificação R0 e corrige diagnóstico tipado, isolamento explícito e prova estrita do wire, mantendo a preparação/limpeza do record no owner de queue-record. As falhas R0 permanecem registradas; a evidência de execução da revisão atual é separada.

## Delta de robustez do Rivet

O host vincula a autorização de origem ao mesmo head/marca landed, ao registro nativo de checkpoint exato no Git e no shard atual, às referências de contexto verificadas, à sessão nativa anterior e à permissão atual. O modelo/variante histórico integra o digest privado da preparação, não o digest material nem o prompt. O orçamento conservador em bytes e a intenção de destino são verificados na admissão/reconciliação opt-in. O consentimento é do lançamento do host; a retirada veda novas ações autorizadas, não apaga o histórico local ou material já publicado. O manifesto de leitura global e a fronteira single-owner existentes permanecem.

## Qualificação dos limites de composição

Os fixtures de CLI passam pelas fronteiras de pacote declaradas e por facades somente de teste que reexportam as implementações reais do host e do store. Os controles de autorização, checkpoint, byte exato no Git, variante de modelo, admissão durável e revogação por reinício continuam a usar o mesmo graph de execução. Não se cria porta pública de runtime, implantação, permissão ou caminho alternativo de recuperação.
O fixture de recall mantém a prova do blob de predecessor produzido pelo adaptador no repositório sintético POSIX, sem confundi-la com um commit Git ou um handoff landed. Em Windows, a tentativa real de publicação privada de baixo nível é recusada antes de criar `.atlas`. Em ambas as plataformas, o arquivo local de uma sessão estrangeira é verificável no seu próprio escopo e não pode ser recuperado pelo tool da sessão corrente; a recuperação local da própria sessão conserva os bytes exatos.
