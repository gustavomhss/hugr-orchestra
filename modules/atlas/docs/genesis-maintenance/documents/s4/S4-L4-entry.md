# Entrada S4: consultar e parar no ponto suficiente

Scope `atlas-continuity-rag-genesis`. Atlas: conhecimento governado; Continuity: recuperação; RAG: diagnóstico/provas. IDs, transações e autoridade distintos. Base candidata `S4:L3:system-flows`, ainda não aceita. F = runtime congelado; P = comparação estática nos predecessores.

## Comece pela porta real

Exemplos históricos da porta F, não do checkout P. Só executar em release autorizado com binding/publicação e raiz isolada confirmados. Sem isso, HOLD. Defina S4_REPO; em modules/atlas, grave queries no CWD:

```sh
bun scripts/genesis-native.ts index "$S4_REPO" entry-index.json
bun scripts/genesis-native.ts read "$S4_REPO" entry-read.json
```

`entry-index.json`:
```json
{"scope":"atlas-continuity-rag-genesis","need":"entry"}
```

`entry-read.json`:
```json
{"scope":"atlas-continuity-rag-genesis","need":"entry","maxBytes":5000}
```

Se esta entrada resolve a tarefa, responda e pare. A rotina não exige ler todo o grafo. Para aprofundar, use uma key exata; `section` é o título H2 sem `##`. Exemplo de outra consulta read:

```json
{"scope":"atlas-continuity-rag-genesis","key":"S4:L1:host-boundaries","section":"2. HTTP RAG → Store por requisição → SQLite","maxBytes":4000}
```

Não combine key/need; section omitida lê corpo; index sem campos extras. Histórico exige historical:true; corrente omite. Porta F usa ownership.index/read; Markdown não é consumo. P não comprova a mesma interface direta. Confirme release e porta antes de executar. [S4:L1:native-runtime-delta § Consumo e manutenção pela porta real]

## Orçamento público e rota profunda opcional

Limites: **2 index, 12 read, 62000 bytes de corpos devolvidos no total; raso <=6000; cada read maxBytes <=18000**. A primeira leitura acima cabe no raso. Um segundo index, se necessário, seleciona outro need; ele não devolve corpos. Contabilize chamadas e bytes efetivos; budget de corpos não mede IO do servidor, tokens ou custo. [S4:L2:atlas-system § O percurso até uma leitura utilizável]

Rota opcional dos candidatos: entrada + 11 = 12 read. Estimativa estática 50528B (H2 com título, trim final + LF), mais entrada <=5000B: 55528B. Não é tamanho retornado pela porta. Confirme bytes no index do release aceito; recalcule substituições. Pare quando suficiente.

| Key | Para quê | Seleção read | B estáticos |
|---|---|---|---:|
| `S4:L3:system-flows` | Fluxos/falhas | corpo completo | 8466 |
| `S4:L2:atlas-system` | Motor/identidade | corpo completo | 7119 |
| `S4:L2:genesis-governance` | Autoria/autoridade | corpo completo | 7528 |
| `S4:L2:continuity-rag-operations` | Contexto/RAG | corpo completo | 6510 |
| `S4:L1:ownership-boundaries` | Identidade | `What each identity means` | 2532 |
| `S4:L1:atlas-engine` | Forma/status | `Knowledge: shape, routing, human ratification, and ownership results` | 2996 |
| `S4:L1:atlas-host-genesis` | Publicar/rebuild | `Ownership publication, observation and rebuild` | 2275 |
| `S4:L1:continuity-rag` | Recuperação | `Continuity: recoverable request reduction around the Session core` | 7081 |
| `S4:L1:coverage-governance` | Recusas/leitura | `Observer limits are not scope limits` | 1913 |
| `S4:L1:host-boundaries` | Estado SQL | `2. HTTP RAG → Store por requisição → SQLite` | 2748 |
| `S4:L1:native-runtime-delta` | CLI/consumo | `Consumo e manutenção pela porta real` | 1360 |

**Delta de orçamento (#2008/#2009):** a tabela acima conserva a estimativa anterior. Nos sucessores preparados, flows = 8829 B, atlas-system = 7730 B e continuity-rag-operations = 6887 B; demais seleções iguais. Total estático: 51879 B + entrada <=5000 B = <=56879 B. Não é readback nativo; reconfirme no index aprovado. Library e mapa são independentes; cache não ratifica.

Os quatro needs L4 têm funções diferentes. Para ações, as chaves planejadas `S4:L4:ownership`, `S4:L4:maintenance` e `S4:L4:operational` são navegação; confirme disponibilidade e substitua consultas da rota, sem exceder limites. Outro L4 não é fonte nem dependência desta entrada.

## Pare diante de limite ou evidência insuficiente

Pare quando a resposta já tem sustentação, o orçamento acabar ou surgir HOLD/erro/gap material. Exit 2 conserva HOLD/recusa; exit 1 indica erro. Não conclua ausência a partir de indisponibilidade nem force leitura histórica como resposta corrente. Preserve diagnóstico e procure o responsável pela porta; não contorne seleção/publicação abrindo o CAS. [S4:L3:system-flows § Após falha, separar recuperação de nova publicação]

Uma leitura servida vale para scope/objetos/vínculos verificados; não prova instalação, autenticação ou custo. Intakes pendentes de J1/J2, binding, publicação e consumidor independente; holds herdados impedem tratar candidato como corrente. Tokens/cobrança não expostos: UNKNOWN.

## Delta de robustez do Rivet

O caminho explícito de retomada privada exige tarefa/seat/session real, checkpoint nativo e referências já presentes no record marcado landed, consentimento no lançamento do host e permissões atuais. A prévia, intenção persistida, admissão e wire são observações distintas; falta de prova ou capacidade não provoca reconstrução nem escolha silenciosa de modelo.
