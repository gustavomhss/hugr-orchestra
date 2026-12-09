# Genesis: produção cumulativa, autoridade e uso

Base candidata L1: O=`S4:L1:ownership-boundaries`; H=`S4:L1:atlas-host-genesis`; C=`S4:L1:coverage-governance`; N=`S4:L1:native-runtime-delta`. Aceites originais no payload `8a041ca66982dcc2b89aaed46ebe347cb3de57db`. CI/Release são recibos históricos; P é comparação estática do intake 07; F é pin congelado de N. Sem novo aceite.

## Finalidade e compromissos separados

Genesis conserva conhecimento, bases e decisões para revisão e consumo, com progressão por predecessores aceitos. O pacote transporta; o resultado Atlas inclui autoridade, validade, gaps e evidência. [O § Scope and purpose; O § Native transport versus served knowledge]

Suficiência semântica, transformação exata e autorização para publicar são compromissos distintos. **Inferência:** corrigir a transformação pede novo binding mesmo com texto aceito; binding não elimina recusa de política/provenance. [N § Necessidade e responsabilidade; N § Binding separado e publicação governada]

## Cobertura não é uma lista indiscriminada de inputs

O censo histórico preserva 2.220 paths, identidade/profundidade e papéis de código, testes, gerados, design e histórico; não prova todos os ramos. Oito caminhos tinham limitação de observação; indisponibilidade não é ausência nem reduz cobertura. [C § Population is complete; semantic depth is deliberately explicit; C § Observer limits are not scope limits]

Origem, gerador e paridade sustentam afirmações diferentes; preview simulado não atesta publicação. Observar um resumo histórico não observa retroativamente sua origem. **Inferência:** profundidade por origem não exige todo o arquivo de campanha como input vivo. [C § Generated UI, design, skills and archives have different authority; O § How current inputs are observed]

Limite de input histórico 256.000 bytes; F amplia a 2 MiB, sem revogar exclusões nem converter transporte em observação. Members registra paths; file, conteúdo. Indisponível preserva lacuna/HOLD; vazio exige observação. [O § How current inputs are observed; N § Limites e estado da evidência]

## Dependências que tornam as camadas auditáveis

Dependência semântica nomeia quem afeta o resultado; `same_package:true` liga à chave aceita neste pacote. Navegação é consulta. O receipt incorpora resultados completos e inputs observados. **Inferência:** mudar autoridade/gap pode exigir revisão com prosa idêntica; consulta não cria aresta de build. [O § What each identity means; N § Validação que precede autoridade]

Rebuild confere receita/versão, contrato, inputs, predecessores, membership e reobservação. Vínculos exatos podem evitar chamadas. Em F, avaliação é separada da aceitação/publicação operacional. Receita/candidato não autorizam execução ou ativação. [H § Ownership publication, observation and rebuild]

## Da produção nativa à porta de consumo

O adapter valida formato/bytes, scope, roots e dependências anteriores sem ciclos. Source ref exige `file:` no mesmo path; receita/protocolo vinculam prepare. Hashes conferem bytes; versões de inputs e IDs CAS vêm do runtime. Pertencimento ao commit exige captura externa. [N § Transformação e identidades; N § Validação que precede autoridade]

No runtime histórico/F, prepare grava candidato sem ativar. Dois juízes distintos vinculam candidato, contrato, critérios e result/input; estrutura não autentica IDs nem transforma texto em PASS. Publish revalida e requer novo binding se mudar. P exige equivalência da governança/evidência antes de atribuir a mesma garantia. [N § Binding separado e publicação governada; S4-R-027]

Em F, consumo ownership.index/read exige scope/seleção, orçamento e seção opcional. Avaliação, histórico, HOLD e preparação são estados distintos. P/instalação Desktop exigem prova de porta efetiva, não Markdown aberto. [N § Consumo e manutenção pela porta real]

## Rotas históricas têm outra finalidade

Pilot histórico fixa corpus/scope/reviewers; não é importer genérico. Mineração/staging não é ratificação; P muda proposta/contagem, com compatibilidade ainda em HOLD. [O § Historical pilot: useful precedent, bounded entry point; H § Candidate Genesis: bounded extraction is not publication or semantic understanding]

Pipeline histórica fixa fonte/run/índice/orçamento/configuração; juiz amostral não equivale a J1/J2. P workflow/planejamento diferem: vínculo decisão-evidência e scanner comportamental seguem HOLD. Patch enviado para PR não é merge ou ativação. [C § Legacy Genesis automation: fixed inputs, bounded continuation, sampled judgment; C § Workflow publication is a separate operation with a concrete output]

## Uso, tentativas e economia honesta

Política histórica: pool oito, subscription, até três requests paralelos e uma repetição malformada. Não transportar limites/independência para P sem evidência. Fila/tentativas registram trabalho lógico, não telemetria física. [C § Legacy Genesis automation: fixed inputs, bounded continuation, sampled judgment]

NR1-01 conta callbacks de autoria sintética; o digest de resposta identifica bytes. Nenhum é telemetria de modelo. **Inferência operacional:** bytes UTF-8, chamadas lógicas e reuso não revelam tokens, modelo, preço, cobrança ou tentativas físicas ocultas. Valores não expostos ficam `UNKNOWN`, nunca zero ou estimativa apresentada como medida. Orçamento/configuração de subscription não dá garantia financeira. Limitar trabalho pela fila/orçamento e preservar tentativas/resultados visíveis ajuda a operar; não autoriza prometer custo, gratuidade ou economia monetária. [N § Delta R1 e controles de recuperação; N § Binding separado e publicação governada]

## Ler recibos sem transportar autoridade entre revisões

Release histórico registra prepare/binding/publicação/index/read de um L1A isolado. Não comprova o pacote completo nem transfere aprovação ao sucessor. [Release: entrypoints, capabilities, known_limits]

CI histórico `7102f2e3a1a9a3822bcd0ae054b36ecffe9da553`/43077975153: 220 testes, 22 mutações, 18 gerados, dois WARN; NR1-04 sobrepõe leitura main à ativação pós-barreira, não prova falha universal. Run 48223255006: 78 testes selecionados e typecheck verdes; scanner só sintaxe. Equivalência, J1/J2 e publicação continuam abertos. [CI; N § Delta R1 e controles de recuperação; recibo 09]

## Manutenção e limites da explicação

| Questão | Path de partida já documentado |
|---|---|
| Formato, vínculo ou recusa nativa | `modules/atlas/scripts/genesis-native.ts`; `modules/atlas/packages/adapter-io/src/genesis-native-format.ts`, `genesis-native-io.ts` e `genesis-native-binding.ts` |
| Receita afetada ou observação incerta | `modules/atlas/packages/adapter-io/src/ownership-rebuild.ts` e `ownership-input.ts` |
| Continuação ou saída da pipeline histórica | `script/atlas-genesis/checkpoint.mjs`, `checkpoint-continuation-policy.mjs`, `publish-plan.mjs`; `.github/workflows/atlas-genesis.yml` |

Paths documentados em [H § Maintenance and remaining uncertainty; N § Consumo e manutenção pela porta real; C § What a maintainer can safely conclude].

Lacunas: histórico, autenticação, migração entre scopes, governança de emissão, proposta, juiz, plano e scanner (cinco holds do intake 07). CI verde não resolve equivalência ou julgamento. Sem aceite, binding ou publicação L2.
