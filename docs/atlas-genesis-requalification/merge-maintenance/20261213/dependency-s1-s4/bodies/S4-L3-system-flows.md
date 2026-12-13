# Fluxos de dados, decisões e conhecimento na S4

Base histórica aceita em `47eaa5322102910289cb56e2e07e9d3536ba1926`. Candidatos: A=`S4:L2:atlas-system`; C=`S4:L2:continuity-rag-operations`; G=`S4:L2:genesis-governance`; H=`S4:L1:atlas-host-genesis`; N=`S4:L1:native-runtime-delta`; HB=`S4:L1:host-boundaries`. P/F como nos predecessores. Sem execução/aceite L3.

## Um host, três percursos de estado

| Percurso | Estado preservado | Uso sustentado |
|---|---|---|
| Session/Continuity | Session/Location; arquivo por sessionID | Recuperação com permissão/integridade. |
| RAG/Store | Fonte/chunk, revisão/snapshot, pergunta | Seleção/provas; revisão não congela texto. |
| Genesis/Atlas | Artifact/result, receipt, inputs e scope | Publicação e atualidade. |

**Inferência:** host/Location compartilhados não unem transações ou IDs. Conversa e prova RAG não são promovidas automaticamente a autoridade Atlas. [C § Mascaramento preserva uma cauda recuperável; C § Pipeline e revisão têm identidades distintas; A § Por que texto igual pode exigir outro resultado]

## Do turno à redução recuperável do pedido

H runner normal passa por governança/ferramentas, compactação/stream e uso/custo antes de afterStep. Default compacta, transform identidade, afterStep vazio; Continuity declara substituição por Location. P reorganiza contexto hosted, recovery e falhas de compactação; revisão direcionada, não prova de instalação ou de hooks herdados. [C § Session define quais hooks existem]

Máscara exige context_recall materializado e economia estimada. Arquivo precede máscara; máscaras persistem depois, sem alterar o histórico. A cauda normal protege cinco passos do assistente; urgência preserva a última mensagem, ferramentas protegidas e evidência de erro. Carga falha deixa máscaras vazias e loaded definido, sem retentativa. **Inferência:** pedido grande pode resultar de hook, recall, proteção ou carga; ampliar máscara não resolve tudo. Mutex/rename não provam atomicidade da Session. [C § Mascaramento preserva uma cauda recuperável]

## Da requisição RAG à evidência de seleção

P RAG hidrata Store, noteBytes/operação, regrava SQLite por Location canônica. Guarda metadados, chunks, pipeline, revisões, perguntas/traces e vetores; modelo nomeado configura embedding e encoder pode ser injetado. Leitura pode regravar; transação não comprovada. Canonicalização precede extração, mas extração antecede gate; recusa não prova ausência de leitura. [HB § 2. HTTP RAG → Store por requisição → SQLite]

NoteBytes marca mudança legível, reparse atualiza, rechunk exige marcador; remoção deixa chunks. Revisão guarda membros/configuração, não congela corpus; P ask pode usar pipeline atual. Comparação exige snapshot comum e um campo entre parser/boundary/tokenizer/K/modelo. Ask funde ranks se disponível e mantém texto literal/K; sent não prova uso. Trace revisionId versus questionId segue aberto. P melhora alocação local rev/q, não prova concorrência ou isolamento. [C § Pipeline e revisão têm identidades distintas; C § Comparação exige uma mudança isolada; C § Diagnóstico e percurso de manutenção]

## Da autoria à leitura de conhecimento governado

Mineração/staging gera candidatos; P muda contrato de propostas. Em F, prepare valida entradas e grava candidato/CAS; juízes distintos vinculam candidato/contrato/critérios/result/input; publish refaz prepare e exige binding. Avaliação não é publicação; P emissão/julgamento/planejamento têm holds de equivalência. [G § Da produção nativa à porta de consumo; G § Rotas históricas têm outra finalidade]

Em F, CAS precede projeção; commit reavalia gates; accessor exige carrier publicado único, scope/provenance e read com orçamento/seleção. P composição muda; prova de porta atual e binding é própria. Host Atlas amplia boundary/rotas; chamadas diretas não criam Session nem autoridade. [A § O percurso até uma leitura utilizável; A § Fronteira externa e pontos de manutenção]

**Delta por merge (#2009).** Library lê Genesis aprovado sem depender de code map/Facts/review queue; a verificação nativa mantém scope e vínculos de geração/result/review/body. File-index opt-in gera cobertura de arquivos, não prova semântica ou publicação. Prefetch da Library não muda autoridade. Evidência: ledger desta rodada; sem novo aceite.

## Mudanças propagam por resultados e vínculos

Present divergente indica mudança; ausência exige corroboração; indisponibilidade preserva HOLD. Members observa paths; file, conteúdo; F amplia limite a 2 MiB. Rebuild confere receita/contrato/inputs/predecessores/membership e reobserva. Só propagar trabalho afetado; avaliação não é ativação. Censo não corrige fonte omitida. [A § Como mudanças de fonte orientam a revisão; H § Ownership publication, observation and rebuild; G § Cobertura não é uma lista indiscriminada de inputs]

Resultado completo inclui corpo, autoridade, validade, gaps e evidência; receipt liga contrato/inputs, resultados dos predecessores e reviews. Prosa igual não basta. Rebuild pode evitar chamadas com hashes precisos de inputs/deps inalterados e relê o grafo. **Inferência contratual:** após reavaliar e validar o mesmo resultado completo sob receita/inputs atuais, a reinterpretação pode parar na aresta key/result se inputs, contrato e demais deps do dependente seguem válidos. Isso não dispensa novos receipts/vínculos afetados, conferir o grafo ou publicar pela porta governada; receita/candidato novo exige binding novo. [A § Por que texto igual pode exigir outro resultado; H § Ownership publication, observation and rebuild; N § Binding separado e publicação governada]

Build expressa impacto semântico; navegação é consulta, sem virar aresta no hash de inputs/deps. **Inferência:** unidades sem dependência afetada e com vínculos próprios válidos preservam resultados/receipts; proximidade ou navegação não exige refazer autoria. Fonte compartilhada declarada continua relevante. Essa separação evita invalidar indiscriminadamente arquivo de conversa, RAG e Atlas. [G § Dependências que tornam as camadas auditáveis; N § Validação que precede autoridade]

## Após falha, separar recuperação de nova publicação

Começar pela seleção corrente: HOLD/recusa não prova perda de CAS. Histórico exige historical:true e rótulo explícito; mostra o passado sem tornar inputs antigos atuais. Exit 2 conserva HOLD/recusa; exit 1 erro; exit 0 de prepare só preparação. Drift seguido de ativação falha pode deixar leitura corrente HOLD e histórica legível. [N § Consumo e manutenção pela porta real; N § Delta R1 e controles de recuperação]

Preservar candidato exato, CAS e recibos permite retomar resultados duráveis. NR1-01 descreve interrupção após CAS/antes da ativação: HOLD ou manifesto antigo válido; retomada desserializa candidato, reutiliza resultados e não repete autoria sintética. Reprepare/publicação conferem inputs e binding atuais: candidato alterado exige binding novo. Correção não reescreve recibos antigos. Os controles preservam estado anterior e scope independente. [N § Consumo e manutenção pela porta real; N § Delta R1 e controles de recuperação; N § Binding separado e publicação governada]

Retorno à publicação anterior exige compatibilidade com scope/seleção, inputs/contrato atuais, vínculos exatos e gates de política/provenance. Rollback incompatível é recusado no adapter e emit; histórico ou approval antigo não substitui candidato novo. Republicação compatível é decisão separada, sem autorização automática nem bloqueio cronológico universal. Esses controles sintéticos, com um Worker/writer, não provam toda falha, concorrência ou perda de energia. [N § Delta R1 e controles de recuperação; N § Limites e estado da evidência; N § Binding separado e publicação governada]

## Manutenção e alcance da evidência

Em `modules/atlas/packages/adapter-io/src/`, conferir `ownership-input.ts` e `ownership-rebuild.ts`; preparar/consumir em `modules/atlas/scripts/genesis-native.ts`. [H § Ownership publication, observation and rebuild; N § Consumo e manutenção pela porta real]

CI histórico `7102f2e3`/43077975153 e release isolado não transferem binding. Run 48223255006: 78 testes selecionados verdes, scanner só sintaxe. Instalação, autenticação, atomicidade, replay RAG, trace e cinco holds de governança permanecem. Bytes/chamadas/reuso não medem tokens ou cobrança; não exposto UNKNOWN. Sem aceite/publicação L3. [A § Recibos e limites desta síntese; G § Ler recibos sem transportar autoridade entre revisões; G § Uso, tentativas e economia honesta]
