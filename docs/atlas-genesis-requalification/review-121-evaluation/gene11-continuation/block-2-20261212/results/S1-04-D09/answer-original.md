## O que está lido, classificado e não comprovado

**A população histórica está integralmente classificada, mas a profundidade de leitura varia; a reconciliação atual cobre as referências do corpo original e mantém lacunas explícitas.** A resposta sustenta conclusões documentais delimitadas sobre finalidade, contratos e ownership. Ela não comprova o comportamento completo do produto nem sua execução.

Esta conclusão vem exclusivamente de **`s1.api.surface-disposition`, consultado na `call-001`**, no escopo `orchestra.s1`, em fase `evaluation`.

### 1. População e classificação

O artefato distingue o pin histórico `1cde2ff7a71bcf7aecb5d030917b577165135d38` da baseline de comparação `96f273df8a5896e6aef0343b60d5a424ba5e2f66`.

A população atribuída no pin histórico contém **472 blobs Git**:

| Grupo | Entradas atribuídas |
|---|---:|
| Briefs de arquitetura | 4 |
| Client | 76 |
| Protocol | 65 |
| Schema | 124 |
| SDK Next | 13 |
| Server | 157 |
| HTTP API codegen | 33 |
| **Total** | **472** |

Segundo o corpo recebido, `coverage.json` atribui a cada caminho exatamente uma família primária, tipo, profundidade, justificativa, estado de leitura, necessidade e chave de artefato. Referências secundárias preservam sobreposições úteis sem duplicar o ownership.

**183 caminhos atribuídos permanecem classificados apenas pelo inventário histórico**, sem conteúdo-fonte capturado. Essa classificação não equivale a leitura semântica. Os 472 caminhos também **não constituem um inventário completo da baseline atual**. [Fonte: `call-001`, `s1.api.surface-disposition`, seções “Population ownership” e “Gaps that remain visible”.]

### 2. O que o registro declara como capturado e lido

A captura original congelada contém **291 fontes exatas**: 289 caminhos da população atribuída e duas autoridades de fronteira, `AGENTS.md` da raiz e `packages/core/src/host.ts`. Ela inclui os **252 módulos TypeScript de produção escritos manualmente** sob as árvores `src/` atribuídas.

O registro original distingue estas profundidades:

| Estado no registro original | Quantidade | Alcance da evidência |
|---|---:|---|
| Leitura completa da fonte | 97 | Leitura integral registrada, limitada às conclusões documentadas |
| Leitura representativa do Client gerado | 2 | Amostras representativas |
| Indexação literal de superfície | 190 | Linhas de imports, exports, endpoints e handlers |
| Fontes geradas capturadas sem leitura semântica | 2 | Preservação dos bytes |
| **Total da captura original** | **291** | Inclui as duas autoridades de fronteira |

O `surface-index.json` registra superfícies literais e identidade de **253 módulos de produção**: os 252 atribuídos mais a fronteira de host do Core. A extração de imports ou a captura de bytes, por si só, não demonstra revisão completa da implementação.

**Existe uma etapa posterior relevante para os 190 itens originalmente indexados apenas pela superfície.** O registro B-v3 declara leitura literal completa de todos os membros exatos de G30/G39/G52/G57: **94 Schema, 44 Protocol, 51 Server e `tool.ts` do SDK**, totalizando 190. Esses membros foram organizados em **24 domínios**, com finalidade local L1, contratos, ownership, evidência decisiva e identificação das alegações externas ainda bloqueadas.

Portanto, seria incorreto dizer que esses 190 itens continuam apenas com leitura superficial. Também seria incorreto transformar sua leitura posterior em aceitação de todo comportamento de implementação ou de runtime na baseline atual. As contagens pertencem a etapas documentadas distintas e não devem ser somadas como populações independentes.

O tratamento por família também preserva limites:

- **Client gerado:** script de build, gerador genérico e manifestos de ownership identificam a autoridade de regeneração; a saída selecionada é representativa, e outras entradas permanecem apenas no inventário.
- **Testes:** dez arquivos foram lidos como declarações das verificações pretendidas. Nenhum foi executado.
- **Fixtures do gerador:** são material de teste, separado do produto público gerado do Client.
- **Manifestos, README e guias:** foram inspecionados; briefs históricos são evidência de intenção, e configurações ou arquivos de suporte não lidos permanecem classificados pelo inventário.

Essas são declarações do artefato recebido sobre as leituras de produção anteriores. **Nesta execução, li a resposta Atlas e seu recibo; não reli essas fontes diretamente.** [Fonte: `call-001`, seções “Population ownership”, “Rational grouping” e “Provenance and verification boundary”.]

### 3. O que está reconciliado na comparação atual

O corpo congelado contém **293 ocorrências ordenadas de referências diretas**, incorporando as duas referências Core adicionadas à captura anterior.

| Disposição das referências na baseline de comparação | Quantidade |
|---|---:|
| Mantêm identidade exata do blob Git | 213 |
| Têm notas completas de diferenças estáticas locais ao arquivo | 65 |
| Reutilizam notas anteriores vinculadas à identidade | 15 |
| **Total contabilizado** | **293** |

Das 15 notas reutilizadas, **13 são completas e duas continuam direcionadas e incompletas para uma comparação atual integral**: ciclo de vida de **Core Session** e **Server PTY**. Esses dois pontos permanecem como pendências explícitas de evidência.

Além disso, **198 das 293 ocorrências** compartilham identidade de fonte encaminhada com candidatos S1 API já preparados. O ledger referencia essas ocorrências; isso não representa 198 revisões semânticas independentes.

Assim, **293/293 disposições contabilizadas significa que cada ocorrência recebeu um tratamento documentado, incluindo os dois pontos pendentes**. Não significa que todos os arquivos atuais foram lidos, que módulos novos ou extraídos foram aceitos, ou que todos os comportamentos foram comprovados. [Fonte: `call-001`, seção “Current reference reconciliation”.]

### 4. O que permanece não comprovado

As observações sobre novas operações geradas, tipos, exports, grupos, handlers, contratos Atlas/Genesis, recibos Board, opções Agent/Model, catálogo e leitura de Skills ou embedding RAG são **observações estáticas delimitadas**. Não estabelecem disponibilidade do serviço, validação efetiva de recibos, operação de provedores ou comportamento do consumidor.

As principais lacunas preservadas são:

| Área | Evidência ainda ausente ou insuficiente no escopo recebido |
|---|---|
| **Cobertura atual** | Inventário completo da baseline atual e leitura/qualificação própria de módulos novos, extraídos ou fora das referências originais |
| **Geração e contratos** | Regeneração determinística, atualização efetiva dos arquivos gerados, conformidade com schemas autorais e tipos, conformidade no protocolo e equivalência de imports |
| **Execução e integração** | Builds, compilação, testes aprovados na revisão exata, interoperabilidade HTTP e comportamento real de transporte |
| **Session e PTY** | Comparações atuais completas dos dois pontos direcionados; ciclo de vida e semântica de saída não podem ser herdados integralmente das observações históricas |
| **Estado e recuperação** | Custódia do armazenamento, persistência, concorrência, teardown, reabertura, ownership de sessão, recuperação e coordenação de execução |
| **Eventos e streams** | Emissão, projeção, replay, ciclo de vida de filas e streams, uso de recursos e entrega ao vivo |
| **Autoridade e serviços** | Enforcement pelo chamador, autorização, validação real de recibos, serviços delegados, comportamento de provedores e consumo pela UI |
| **Admissão e operação** | Binding nativo, aceitação do consumidor, publicação, ativação e cumprimento das demais obrigações de campanha |

Há ainda limites e discrepâncias concretos:

- **Entrada gerada grande:** o `types.ts` histórico tinha **462.732 bytes**, diante de um limite histórico declarado de **256.000 bytes** do observer. O `types.ts` raiz atual tem **485.537 bytes UTF-8**, no blob `bb4c294bd85258ba116ee03a58cc7a704fd3f878`. A aplicabilidade atual do observer e o vínculo com a entrada exata completa continuam não comprovados. A divisão da saída não é apresentada como solução para esse limite.
- **Client README e `fs.read` binário:** a divergência permanece no escopo da comparação recebida.
- **Upload de Actions escrito manualmente:** a divergência de declaração continua aberta; ela não demonstra que inexista uma rota alternativa.
- **Nomes públicos V2:** permanecem visíveis no protocolo, com obrigação de migração deliberada.
- **F02 e F03–F08:** suas obrigações delimitadas continuam preservadas; a leitura local B-v3 não elimina as necessidades mais amplas de implementação e runtime.

O corpo registra que não foram executados testes locais do produto, instalação de pacotes, geração de código, servidor de rede, chamada de provedor, mutação remota ou importador de runtime. As verificações descritas de identidade e transporte validam a mecânica dos artefatos, sem comprovar o produto. [Fonte: `call-001`, corpo e `knowledge.gaps`.]

### 5. Como interpretar o estado documental recebido

A resposta veio como **`ready`**, com `knowledge.validity = supported`. A autoridade delimita expressamente esse suporte a **`BOUNDED_SOURCE_DOCUMENTARY_ONLY`**.

Os metadados atuais registram **R3 `BOTH_PASS` para suficiência documental**, incluindo `s1.api.surface-disposition`, dentro dos **21 critérios especificados**. Isso precisa ser distinguido das formulações históricas preservadas no corpo e em alguns gaps sobre revisão ainda pendente.

Ao mesmo tempo, a própria autoridade mantém:

- qualificação operacional e de campanha como **`PENDING`**, com **`HOLD_IN_THE_R3_EVIDENCE_SCOPE`**;
- admissão nativa como **`NOT_ADMITTED`**, com **zero admissões**;
- ausência de autorização de publicação e ativação pelo resultado R3;
- preservação dos bloqueios históricos R2, sem requalificação retroativa;
- limites explícitos do processo R3, sem atestado técnico de isolamento de contexto ou de bytes do payload no host.

**O PASS documental não converte as lacunas acima em comportamento comprovado.** Tampouco a ausência de evidência operacional nesse resultado permite afirmar que nenhuma operação posterior tenha existido: eventual evidência externa precisaria de análise própria de identidade, aplicabilidade e escopo. [Fonte: `call-001`, `knowledge.authority.basis`.]

### Recomendação, sem execução adicional

Para ampliar as conclusões, a sequência justificada seria obter evidência específica para os dois pontos direcionados de Session e PTY, vincular a entrada gerada completa ao observer aplicável e reunir os resultados necessários de geração, builds, testes e integração. Alegações sobre os 183 caminhos classificados apenas por inventário ou sobre módulos atuais adicionais exigiriam suas próprias leituras e qualificações. **Essas etapas são recomendações; não foram realizadas nesta execução.**

## Registro do processo

Foi escolhida e executada **uma única consulta Atlas**:

```json
{"operation":"read","query":{"scope":"orchestra.s1","key":"s1.api.surface-disposition","maxBytes":12000}}
```

A consulta foi enviada por `collaboration.send_message` ao operador `/root`, e a entrega foi aguardada com `collaboration.wait_agent`. Usei `functions.exec` com `tools.exec_command` exclusivamente para ler os dois arquivos entregues:

- [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D09/call-001/stdout.json)
- [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D09/call-001/receipt.json)

A primeira exibição conjunta sofreu truncamento. Em seguida, li integralmente o `stdout.json` em **oito blocos sequenciais de até 16.000 bytes** e reli o recibo completo. Nenhum outro caminho foi inspecionado.

O recibo da `call-001` registra saída `ready`, código de saída 0, **11.282 bytes de corpo consumidos**, uso de **0/2 consultas de índice**, **1/3 leituras** e **11.282/30.000 bytes**, com `within_budget: true`. Esta resposta não atribui leitura própria às chaves apenas listadas em `navigation` ou `checked` e não atribui execução do produto à consulta documental em avaliação.
