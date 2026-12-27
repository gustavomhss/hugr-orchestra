# Operação governada de S4

Scope `atlas-continuity-rag-genesis`. Exemplos do driver/CLI históricos, NOT_RUN na revisão original. F = runtime congelado; P = `modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s4`. Sucessor não aceito; só usar após comprovar versão/compatibilidade e autoridade.

## Fixar ambiente, corpus e autoridade

Fixe runtime Atlas autorizado, corpus isolado e diretório de controle fora das fontes. Preserve pins/release; sem checkout, HEAD pode ser null. Não confundir F com checkout atual. Enquanto J1/J2, binding ou holds estiverem abertos, não publicar.

CAS/projeção/política isolados e autorizados. Identidade/ratificação declaradas não autenticam; binding não cria autorização. Provenance e gates da porta histórica são distintos; produto comparado requer equivalência verificada. Não usar store bruto para contornar recusa. [S4:L1:atlas-host-genesis; S4:L1:native-runtime-delta]

## Preparar e vincular o candidato exato

`S4_PACKAGE` é relativo ao corpus; `S4_CANDIDATE` é arquivo absoluto novo em `S4_CONTROL`:

```sh
cd "$S4_RUNTIME_ATLAS"
bun scripts/genesis-native.ts prepare "$S4_CORPUS" "$S4_PACKAGE" "$S4_CANDIDATE"
bun scripts/genesis-native.ts publish "$S4_CORPUS" "$S4_CANDIDATE" "$S4_APPROVAL"
```

Comandos acima são referência histórica, não instrução para executar agora. Prepare grava objetos/candidato sem ativação, arquivo novo em controle; queries/candidato no CWD da CLI, use absolutos; approval relativo ao corpus. Publicação requer autorização e binding próprios.

Preserve candidato e respostas integrais dos dois juízes reais distintos. Approval histórico cobre candidate_id, contrato, critérios e result/input; IDs não autenticam. Response-sha256 identifica bytes, não telemetria. Publish re-prepara; drift exige novas decisões/binding. Não assumir equivalência de emissão do produto comparado. [S4:L2:genesis-governance]

Fontes: `modules/atlas/scripts/genesis-native.ts`; `S4:L2:genesis-governance`, “Da produção nativa à porta de consumo”.

## Consultar índice e corpo

Grave queries JSON nos arquivos de controle e use:

```sh
cd "$S4_RUNTIME_ATLAS"
bun scripts/genesis-native.ts index "$S4_CORPUS" "$S4_INDEX_QUERY"
bun scripts/genesis-native.ts read "$S4_CORPUS" "$S4_READ_QUERY"
```

Índice, exatamente scope e need:

```json
{"scope":"atlas-continuity-rag-genesis","need":"entry"}
```

Root inicial:

```json
{"scope":"atlas-continuity-rag-genesis","need":"entry","maxBytes":5000}
```

H2 aceita:

```json
{"scope":"atlas-continuity-rag-genesis","key":"S4:L3:system-flows","section":"Mudanças propagam por resultados e vínculos","maxBytes":6000}
```

`read` aceita somente scope, exatamente um de key/need, maxBytes inteiro positivo seguro, section opcional e historical opcional exclusivamente `true`. Corrente omite historical; `false` é recusado. Need pertence ao enum; key/section são NFC não vazios. Use H2 exata do índice. Limite insuficiente gera HOLD, não truncamento útil.

Em F index descreve seções/bytes, verifica corpos sem retorná-los; não implica zero IO. Ready inclui identidade/resultado/receipt, corpo, autoridade/validade/gaps e indicação histórica. Preserve JSON; CAS não basta. Verifique porta efetivamente instalada. [S4:L1:ownership-boundaries; S4:L2:atlas-system]

Protocolo histórico: 2 index, 12 read, 62000B total, raso 6000, maxBytes 18000. Candidatos da entrada têm estimativa recalculada, não recibo de consumo. Confirme catálogo servido, bytes e orçamento; pare quando suficiente. Bytes não medem IO/tokens/custo.

**Delta por merge (#2006, #2007, #2009).** Diagnóstico da Library: ausência de code map, Facts ou fila de review não impede por si leitura Genesis aprovado. Confirme geração/scope/result/receipt/body pela porta; cache e prefetch não são publicação. O reader relê bytes limitados e decodifica novo valor, reutiliza apenas fingerprint de identidade já verificada. Catálogo de arquivos sem SCIP e SCIP file-level sem semântica de linguagem são estados válidos e distintos; indisponível não é vazio. Isso não altera comandos históricos F, budgets ou gates. Evidência: ledger desta rodada; sem novo aceite.

## Saídas e códigos de saída

| Porta | Saída e exit |
| --- | --- |
| CLI prepare | JSON do prepared; exit 0 prova preparação, não publicação. |
| CLI publish | JSON completo; exit 2 para HOLD, emission recusada ou `emitted` diferente de true. Exit 0 ainda exige leitura para demonstrar consumo. |
| CLI index/read | JSON da porta; exit 2 para HOLD. |
| Erro de entrada/execução da CLI | JSON `{kind:"error",error:...}` em stderr; exit 1. |
| Driver rebuild | JSON `kind:candidate`, `stage:private-candidate`; exit 0 não ativa. |
| Driver publish | `kind:publication-attempt`; exit 0 exige emissão positiva e readback do manifesto candidato. HOLD/erro/divergência usam exit 1. |

Guarde stdout/stderr/check/emission/readback de execução autorizada; tentativa/erro não exclui efeitos. Tabela descreve driver histórico, não comportamento confirmado em novo release. [P/runtime/maintenance-operation.mjs; usage]

## Manutenção pelo driver

`S4_DRIVER`: bytes autorizados de `P/runtime/maintenance-operation.mjs`; `S4_BASELINE`: ID kernel/CAS de 64 hex do manifesto; `S4_TARGET`: prepared atualizado; `S4_BINDING`: approval relativo ao corpus. Exatamente seis argumentos, incluindo modo:

```sh
bun "$S4_DRIVER" rebuild "$S4_RUNTIME_ATLAS" "$S4_CORPUS" "$S4_BASELINE" "$S4_TARGET" "$S4_BINDING"
bun "$S4_DRIVER" publish "$S4_RUNTIME_ATLAS" "$S4_CORPUS" "$S4_BASELINE" "$S4_TARGET" "$S4_BINDING"
```

Target é absoluto ou relativo ao corpus, não ao CWD. Baseline não é candidate_id. Primeira publicação: porta nativa. Driver publish exige baseline ainda selecionado como publicado; rebuild aceita baseline CAS sem certificar publicação.

Driver histórico exige file: do driver/protocolo ordenados, bytes executados iguais aos observados; scope/roots/keys/layout/contrato/ordem de deps fixos. Não migra topologia/membership. Teto histórico 256000 bytes; F amplia a 2 MiB, mas compatibilidade do driver com F deve ser verificada. Não reduzir cobertura para caber.

Registry histórico usa versão observada, inputs/deps e captura/reobservação. Run recupera output aceito, evaluate reviews vinculadas, não novos juízos/modelos. Planner decide reúso; driver exige candidato/target iguais. Publish revalida e lê de novo após emissão. Esta revisão não executou nem autorizou esses passos; preserve recibos exatos. [P/producers/maintenance-driver/usage.md]

## Drift, retomada e histórico

Indisponível é incerteza, não ausência; corrija acesso/estabilidade. Após drift, current pode ficar HOLD com objetos antigos íntegros. Consulta ao passado exige `"historical":true` preservado na resposta, sem restaurar validade corrente. Markdown direto não substitui consumo recusado.

CAS/candidato duráveis permitem retomar sem repetir autoria; prepare/binding/guards atuais seguem necessários. Se a ativação falhar, um leitor separado deve observar HOLD ou a seleção antiga ainda válida; após drift, não sirva stale como corrente. Confira manifesto selecionado antes de repetir publish; transporte/approval antigos não substituem candidato novo. Rollback compatível é nova decisão governada com inputs e autoridade válidos; não há banimento cronológico universal de produtor nem transferência de aprovação anterior.

Atomicidade/retries são os existentes. Driver não cria lock global, transação de todo filesystem, fence de época ou compare-and-swap adicional sobre baseline. Leitor sobreposto nos testes não prova recuperação universal. Fonte: `S4:L3:system-flows`, “Após falha, separar recuperação de nova publicação”; `S4:L1:native-runtime-delta`, “Delta R1 e controles de recuperação”.

## Registrar o alcance da prova

**Final bounded merge supplement — #2008.** O resumo textual de arm agora escapa barras invertidas e pipes e converte CR/LF em espaços em todas as células. É uma fronteira de apresentação do relatório; não altera recibos, candidatos, budget, semântica do exit 1 parcial, seed ou prova de leitura. Preservar o ledger original, não interpretar tabela como binding. Evidence: exact target source pins in this ledger and [PR #2008](https://github.com/gustavomhss/hugr-orchestra/pull/2008). No new semantic vote or runtime admission.


CI histórica 43094387837/1b5a4801: 220 casos, 22 mutações, 18 paridades, dois WARN; parsing não executou operação. CI 48223255006: 78 testes focados verdes, scanner só sintaxe. Dez holds/limites, J1/J2 e binding abertos; operação não autorizada. Calls são callbacks; tokens/modelo/custo/tentativas não expostos UNKNOWN. [P/producers/ci-c1/receipt.json; L3 § Manutenção e alcance da evidência]

## Delta de robustez do Rivet

Após a atribuição real, o operador define consentimento JSON exato no lançamento do host relevante; para retirar, reinicia sem grant. A tarefa precisa ter incluído o checkpoint nativo no record privado landed. Revise a prévia, escolha modelo disponível maior se o envelope conservador em bytes recusar, e distinga admissão de execução. Um objeto candidato ausente localmente só permite reconciliar registro já landed com prova do base canônico; falta ou corrupção de prova exige investigação, nunca publicação automática.
