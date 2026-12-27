# Operar e manter Continuity e RAG

## Responsabilidades e base

Continuity reduz pedidos com recuperação; RAG diagnostica trechos/provas; sent não comprova uso. Histórico: CR/HB aceitos no payload `8a041ca66982dcc2b89aaed46ebe347cb3de57db`. Esta síntese usa seus sucessores 14 e RV/CP no baseline P, inspeção sem execução nem novo aceite.

## Session define quais hooks existem

Default de SessionCompaction: compacta, transform identidade, afterStep inerte. Continuity declara substituição por Location, não instalação global. H runner normal: governança/ferramentas, compactação/stream, uso/custo antes de afterStep. Estado por Session/Location; resumo stale descarta, três falhas suspendem fundo; compactação antecede máscara forçada. P distingue falha/interrupção/Ended. [HB-S; CR-C]

Historicamente hosted omite hooks normais e generate omite registro. P reorganiza contexto hosted e Memory/recovery; comparação direcionada, não garantia herdada. Ver runner/llm.ts e compaction.ts; admissão não é conclusão. [HB-S]

**Delta #2008 (runner).** Após `beforeTurn`, a tentativa não terminal pode reconciliar settlement pendente ou WP human ativo antes de selecionar agente; pode retornar sem turno de provider. Não generalize o percurso normal de compactação/stream/afterStep a esse retorno; ele não prova instalação de hook, recall ou uso de RAG. Claims históricos e limites permanecem.

## Mascaramento preserva uma cauda recuperável

Máscaras alteram cópias do pedido, não o histórico. Exigem `context_recall` materializado e economia estimada de tokens. A seleção normal protege os últimos cinco passos do assistente; alívio urgente pode alcançar resultados anteriores, mas exclui a mensagem mais recente. Resultados executados pelo provedor e ferramentas protegidas ficam fora. Erros preservam as primeiras 20 linhas; erros curtos ficam integrais. **Consequência:** alívio urgente não pode ocultar a última mensagem nem toda evidência de erro. [CR-C]

Cada candidato é arquivado antes da máscara; depois persistem-se máscaras. O stub aponta ao primeiro chunk; anexos viram nomes, sem binários. Seleção/formato em `modules/continuity/src/v2/masking.ts`, `strategy.ts`, `archive.ts` afeta economia e recuperação. Índice, Markdown por hash e `memory.json` ficam em `<data>/continuity/<sha256(sessionID)>`. Hash/tamanho são conferidos; flush/rename/mutex não provam atomicidade da Session. Falha na carga deixa máscaras vazias e `loaded` definido, sem retentativa. [CR-C; HB-S]

Recall exige permissão; busca/lista são locais/lexicais e referência ordinária é restrita à sessão atual, sem fallback por hash para outra sessão do mesmo seat. `missing` não equivale a ausência de match. O handoff Rivet–Atlas é opt-in do host para projeto/repositório/tarefa/tentativa/seat/sessão exatos. O registro da fila usa apenas a tentativa nativa selecionada e settleada, visibilidade privada conhecida e autorização atual; não exporta corpo nem metadado para público/desconhecido. Verifica arquivo existente, origem, hashes, bytes, limites e resultado nativo persistido; blob verificado precede o log visível. Erro incerto após escrita impede publicar o bundle. Resume histórico exige checkpoint/attempt landed explícito e lê somente a sessão selecionada, com permissão atual. Não há consulta Atlas no turno normal, engine/store novo ou promessa de apagar bytes já entregues/committed. [CR-C; CR-M; docs/specs/rivet/atlas-handoff.md]

## RAG cruza leitura e persistência por requisição

P embedding off até modelo nomeado; encoder configurado pode atuar em manutenção/consulta. Handler hidrata Store, noteBytes, operação e regrava Location SQLite; P adota aliases canônicos e guarda pipeline/revisão/modelo/vetores além dos metadados e chunks. Ler pode regravar; transação, concorrência e provider real não comprovados. [CR-R; HB-R]

P admitFile canonicaliza e extrai antes de admit; gate distingue projeto/Location/permissão externa. Recusa não prova ausência de leitura prévia. PDF dá texto extraído, não identidade bruta. Ver handler, contexto, admit/extract e autorização efetiva. [CR-R; HB-R]

## Pipeline e revisão têm identidades distintas

Portas em RV, com seus tipos declarados:

```typescript
readPipeline(locationId: string): Promise<Pipeline>
setPipeline(locationId: string, field: PipelineField, value: string | number): Promise<Pipeline>
openRevision(locationId: string): Promise<StoredRevision>
readRevision(revisionId: string): Promise<Revision>
```

Defaults plain/document/utf16, K=4, lexical on. P setPipeline inclui modelo/query/dimensão/tipo/métrica; hash cobre esses campos, nomear modelo não grava vetores. Parser/tokenizer não selecionam outra implementação inspecionada; tipos não comprovam domínio runtime completo. [RV:9–39,68–88; CR-R]

openRevision guarda ID, Location, parâmetros/hash/fill, membros ordenados com hashes e P embeddingModel. Fill detecta falha/stale; readRevision retorna id/snapshot/pipelineHash/fill. Busca lê corpus atual; ask usa pipeline atual. Revisão não congela texto/vetores nem toda configuração histórica. [RV:20–105; CR-R]

## Comparação exige uma mudança isolada

```typescript
compareRevisions(leftId: string, rightId: string, proofSetId: string):
  Promise<{ rejected: true } | { questions: CompareRow[] }>
```

CP exige revisões, proofSetId/snapshots iguais e exatamente um campo diferente entre parser/boundary/tokenizer/K e, em P, embeddingModel. Abrir esquerda, mudar um campo, recortar à parte se necessário, abrir direita. Comparação por embedding exige vetores e sense fused; não executa passe. [CP:14–59; RV:42–63]

Compara perguntas do Store, sem prova de escopo por revisão. P inclui texto salvo e flags de span/texto; mudança de embedding consulta configuração atual e modelo da revisão. Flags falsas não garantem equivalência/replay ou uso por modelo. [CP:21–103; CR-R]

## Diagnóstico e percurso de manutenção

| Sinal | Contrato a seguir |
|---|---|
| Fonte mudou ou sumiu | Novo conteúdo marca unread; noteBytes não recorta, reparse atualiza e rechunk exige marcador compatível. Falha de leitura não prova invalidação; indisponibilidade tem diagnóstico próprio. |
| Hits sem prova | Ask grava trace por revisionId, proof procura questionId; host salva traces de perguntas. Link público segue sem recibo; fixture manual não o fecha. |
| Revisão/pergunta substituída | P aloca rev/q livres após hidratação e declara teste de IDs preservados. Concorrência e colisão entre Locations não comprovadas. |

P ask combina ranks lexical/vetorial, mantém hits com texto literal e K; sense off/missing/fused não prova uso por modelo. Spans UTF-16; só line recorta por linhas. Passes separados; redo_numbers depende de modelo/encoder; legado enableEmbedding recusa. Prova histórica, trace, transação e autorização continuam abertas. [CR-R; CR-M; HB-R]

## Localizadores

CR=`S4:L1:continuity-rag`: CR-C “Continuity: recoverable request reduction around the Session core”; CR-R “RAG Studio: admitted-document diagnostics, optional named embeddings”; CR-M “Maintenance impact and evidence limits”. HB=`S4:L1:host-boundaries`: HB-S seção 1; HB-R seção 2. RV/CP=`modules/rag-studio/src/{revision,compare}.ts`: histórico `1cde2ff7a71bcf7aecb5d030917b577165135d38`; P `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Demais paths via L1.

## Delta incremental: visibilidade não é recuperação

O modo opcional default-off de Frontier reutiliza o Continuity habilitado, após o transform existente e a projeção final de ContextHistory. A observação consulta apenas membership de máscaras já carregadas; um resultado atual idêntico/qualificado tem precedência sobre membership, e um resultado não exato com máscara conhecida não prova recuperação/arquivo íntegro/uso pelo modelo. Nenhum recall ou compaction é disparado pela observação. As provas de emissão, identidade, acesso e digest do read nativo vêm da fronteira própria Core, não do alias ou stub. Fatos de controle registrados são um pequeno part opcional, sem grant e sem novo armazenamento. Economia, atenção do modelo ou billing não inferidos.

Smoke comportamental: Runner e estratégia/ferramentas Continuity reais, read local nativo, pressão real de contexto, páginas por referências realmente observadas, bytes/extent/hash do material sintético com scrub esperado, permissão revogada e interrupção/reabertura explícita sem replay. Não se substitui a implementação por fixtures de máscara no smoke; provedor scriptado e transporte inerte, métricas somente do ensaio. Recibo CI separado.

## Rivet identity consolidation

Rivet names the existing context lifecycle and optional previous Frontier stage; an old mask membership is not a guarantee of an observed mask in a request without permitted recall. Tool IDs, archive and policy remain stable. Naming/aliases do not install a new retrieval engine or change native activation.

## Rivet–Atlas: handoff privado delimitado

O export recebe somente conjunto inteiro válido do arquivo local; os recibos de objetos Git com tamanho e OIDs SHA-1/SHA-256 são conferidos contra stage e commit. A leitura selecionada do log/chunks em origin resume confere o commit Board efetivo, não apenas o hash fornecido em texto. O caminho novo é POSIX estrito; arquivo incompleto/host revogado abstém ou descarta scratch. [docs/specs/rivet/atlas-handoff.md]
