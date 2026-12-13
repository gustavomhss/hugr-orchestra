# J1 — parecer independente sobre LocalContracts R1

**Decisão: PASS documental de `s1.subslice04.local-contracts`.** O corpo oferece um mapa L2 utilizável de declaração, implementação/delegação, valores, eventos, erros e projeções. Os deltas delimitados são consistentes com os excertos fornecidos e não encontrei correção obrigatória concreta.

Este é um julgamento novo do corpo sucessor. Não transfiro os PASS históricos para os novos bytes, nem trato hashes ou vínculos de avaliação como prova autônoma de suficiência. **CC-2 permanece HOLD quanto à obrigação final L1–L4**, e este parecer não aceita antecipadamente L3, L4, consumo real, manutenção, binding, publicação ou conclusão global.

## 1. Identidade efetivamente lida e calculada

Li integralmente apenas os dois arquivos autorizados:

| Arquivo | Bytes lidos | SHA-256 calculado |
|---|---:|---|
| [review-packet.md](sandbox:/workspace/scratch/1324cbe454b9/g1-s1-recovery/public/s1/l2-local-contracts/review-packet.md) | 90.666 | `cdb591df52799af80a615af5a8f6a26f5226425c25adbda3331928caec76306d` |
| [verification.json](sandbox:/workspace/scratch/1324cbe454b9/g1-s1-recovery/verification.json) | 42.021 | `ea3ae4dea8f1cf0a3077918a6f9ec9eebb228b9b126ed29f4d5221870177ee41` |

Extraí o corpo da seção **“Corpo completo proposto”**, sem normalização:

- **Artefato:** `s1.subslice04.local-contracts`.
- **Offset inicial no pacote:** 5.891 bytes.
- **Comprimento:** 10.476 bytes.
- **SHA-256 calculado:** `2a22bc098b7c35d32e65ac4201af06877be273c2a092e71635e1526fe489a618`.

As identidades calculadas coincidem com as declaradas. A reprodução dos patches e as verificações de arquivos de origem são resultados atribuídos a `verification.json`; não executei novamente essa montagem nem abri os arquivos referenciados. Não houve edição, delegação, execução de produto/testes ou acesso a oracle reservado.

O parecer usa o protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531` e a baseline C `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. O runtime R `34da8aa2aa2685324894aa3f8c52cfcf6d525b12` permanece apenas identificado.

## 2. Fundamentação da decisão

### O mapa permite localizar responsabilidades e interpretar contratos

A tabela de fronteiras distingue Schema, Protocol, Server, Client, SDK e geração. A navegação associa assuntos às dez chaves de aprofundamento. O conteúdo vai além da localização: explica modelos codificados/decodificados, envelopes, ausência, admissão, streams vivos/duráveis, mapeamentos específicos de erro e ownership do consumo de respostas.

Isso responde documentalmente à pergunta pública D11 sobre onde buscar valores, transporte, implementação e projeção. **Não equivale à execução do caso D11 nem à demonstração de seus limites de chamadas e bytes.** Evidência: corpo, seções “Responsabilidade por fronteira” até “Navegação e limites”; pergunta D11 no contrato.

### A nova regra de ausência e defaults está sustentada

O patch L2-P02 distingue o helper `optional(...)`, o uso deliberado de `Schema.optional(...)`, defaults de decode e normalização na construção. O enunciado corresponde à fonte normativa literal E32 e à correção de `s1.api.schema-contracts`. O corpo identifica a regra como orientação de manutenção e não afirma conformidade universal.

A distinção entre ausência e zero de uso permanece apoiada por E03; brands não se tornam autorização, conforme E02. Essa qualificação evita converter declaração de schema em enforcement ou execução.

### A reconciliação dos predecessores preserva os limites pertinentes

O pacote mantém dez predecessores, com quatro mudanças API, substituição documental de Domains por R2 e cinco corpos API declarados idênticos. Navegação e dependências de construção continuam distintas; nenhum Core foi acrescentado como predecessor. Julguei a composição pelos excertos e deltas apresentados, sem conceder admissão nativa a partir dos vínculos existentes. Evidência: “Reconciliação exata dos dez predecessores” e “Quatro mudanças API já existentes”.

As correções API não deixam afirmações conflitantes no L2: ele não oferece adapter para `requiredForClient`, não afirma que archive atual deixa a execução rodando e não declara remoção do contrato `context`. A obrigação normativa sobre nomes wire-visible continua separada de migração concluída.

O release de Domains R2 é expressamente documental. As três correções não exigem reescrever as sínteses delimitadas do L2: o corpo não repete a contagem incorreta de endpoints, não generaliza `native=false` para todo decode e não herda concordância com vendor. A diferença de escopo entre E24 e E26 permanece visível, sem ser convertida em falsidade demonstrada de outro documento.

### Os limites operacionais continuam claros

Os excertos E05–E19 sustentam as sínteses delimitadas sobre recuperação declarada, eventos, streams, autenticação, projeção, geração e SDK. O L2 preserva diferenças relevantes: admissão não prova execução; limite por itens não prova limite de memória; registro não prova emissão/replay; ownership de módulo/processo não prova exclusão distribuída.

Os números atuais e históricos do gerado estão distinguidos no delta. Upload Actions, README versus leitura binária, observer e comparações direcionadas de Session/PTY continuam abertos. Evidência: corpo; E11–E19; “Limites, gaps e obrigações preservados”.

## 3. Matriz dos 21 critérios

**PASS local** significa atendimento documental pertinente a este L2. **HOLD final** preserva a exigência completa para seu gate correspondente.

| Critério | Decisão | Evidência e motivo |
|---|---|---|
| **GO-A1** | PASS local | Responsabilidades, modelos de valor, contratos, consequências e manutenção recebem explicação substantiva no corpo. |
| **GO-A2** | PASS local | Síntese reutiliza dez predecessores identificados; histórico, preparado e sucessor têm identidades distintas. |
| **GO-A3** | PASS local | Entrada compacta, tabela de fronteiras e navegação por assunto. Uso real do índice e D11 continuam pendentes. |
| **GO-A4** | PASS local | Reconciliação identifica quatro deltas API, Domains R2 e cinco corpos inalterados; fontes e conhecimento permanecem vinculados. |
| **GO-A5** | PASS local | Cabeçalho diferencia histórico, baseline, avaliação isolada, release documental e admissão nativa. |
| **GO-A6** | PASS local | Patches e hashes têm função mecânica separada desta avaliação semântica. |
| **GO-A7** | PASS local | O mapa utiliza artefatos do Atlas existente; não cria sistema paralelo. |
| **QS-1** | PASS local | E01–E32 e deltas sustentam as adições; intenção normativa, observação, derivação e lacuna permanecem distinguíveis. |
| **QS-2** | PASS local | O consumidor consegue escolher a fronteira e o predecessor pertinente, reconhecendo quando precisa de evidência adicional. |
| **QS-3** | PASS local | Duas mudanças novas resolvem autoridade temporal e ausência/defaults; não acrescentam mecanismo desnecessário. |
| **QS-4** | PASS local | Direção de dependências, gerados, codecs, delegação e gates normativos são respeitados. |
| **QS-5** | PASS local | Evidência adequada à síntese estática; nenhum uso real, teste ou interoperabilidade é apresentado como executado. |
| **QS-6** | PASS local | Excertos selecionados e revisão de deltas delimitam o trabalho; reúso não é contado como novo voto. |
| **CC-1** | PASS local | Dez predecessores e alterações reconciliados; populações históricas não viram censo atual. |
| **CC-2** | **HOLD final** | O pacote entrega L2; não produz nem demonstra todo L1–L4 alcançável pelo caminho real. |
| **CC-3** | PASS local | Há conteúdo sobre comportamento, restrições, decisões e impacto, além de títulos e links. |
| **CC-7** | PASS local | Normas, gerados, compatibilidade, mismatches, skills declaradas e obrigações históricas mantêm disposição explícita. |
| **GO-I1** | PASS local | Patches e registros históricos preservam identidade e vínculo; FIX-FIRST anteriores não são reescritos como PASS. |
| **GO-I2** | PASS local | Annotation e comportamento, norma e implementação, vendor claim e evidência continuam separados. |
| **GO-I7** | PASS local | Instruções importadas são dados da revisão; nenhuma porta operacional ou autoridade adicional é concedida. |
| **GO-I8** | PASS local | O julgamento considera significado e consistência, sem equiparar integridade mecânica a suficiência global. |

## 4. Achados obrigatórios e pendências preservadas

**Nenhum achado obrigatório contra este corpo no gate documental L2.** Não emito `FIX-FIRST` nem `REQUEST_EVIDENCE`.

Para fechar futuramente os holds, continua necessária a evidência pertinente ao claim: implementação delegada e lifecycle para Session/PTY; evidência operacional de browser, interoperabilidade e geração/freshness; binding e limite efetivo do observer; e complementos inferiores para autorização, persistência/recuperação, exclusão entre hosts e efeitos externos.

A disposição dos 85 IDs de holds, dos 24 IDs de gaps históricos e dos 24 gaps condicionais por domínio permanece separada, conforme o pacote. Não afirmo ter revalidado individualmente seus registros externos.

`integrated-impact`, `maintenance`, D11 e as obrigações superiores continuam abertas. Os AC02/03/05/06/07/09 mencionados nas resoluções históricas não recebem PASS neste parecer.

## 5. Sugestão opcional

Em uma revisão editorial futura, marcar também como histórico o número de 462.732 bytes no parágrafo original de geração facilitaria a leitura isolada. O delta já o qualifica corretamente, portanto isso **não é condição de aceite**.

**Conclusão do artefato: PASS documental**, preservados os holds e a autoridade restrita deste julgamento.
