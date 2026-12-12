## A diferença está entre representar dados, executar uma regra, identificar um evento e comprovar sua persistência

No escopo `orchestra.s1`, **DTO, código executável de Schema, identidade de evento e fato durável são aspectos diferentes de um contrato**. Podem aparecer no mesmo módulo, mas cada um sustenta uma afirmação distinta. A definição de um deles não comprova, por si só, que um serviço executou uma operação ou que um evento foi gravado. Esta interpretação usa exclusivamente as respostas recebidas nesta **avaliação isolada**. [Fonte: `s1.api.schema-contracts`, `call-001`; `s1.api.boundaries`, `call-002`.]

| Conceito | O que estabelece | Exemplo observado | Limite da conclusão |
|---|---|---|---|
| **DTO** | A estrutura dos dados representáveis: campos, variantes, opcionalidade e formas codificadas/decodificadas. | `SessionInput.Admitted`, `Session.Info` e `SessionMessage.Message`. | A declaração de um registro de admissão ou de um estado de ferramenta não comprova uma execução concreta. |
| **Código executável de Schema** | Regras implementadas sobre esses dados, como transformação, filtragem, construção e verificação de definições. | `DateTimeUtcFromMillis`, o helper `optional`, o construtor de `SessionID` e os helpers de `Event`. | Existência do código não comprova que ele foi invocado em uma requisição, nem transfere a Schema a responsabilidade por um serviço de domínio. |
| **Identidade de evento** | Os elementos que identificam e discriminam o evento e, quando aplicável, seu contrato durável. | Envelope com `id`, `type`, `data` e campos opcionais de metadados, localização, agregado, sequência e versão. | Um identificador ou uma definição registrada não comprova emissão, gravação, projeção ou replay. |
| **Fato durável** | No contrato observado, a classificação explícita de determinados fatos nas definições e inventários duráveis, com suas versões. | `DurableDefinitions` de Session e o manifesto durável. | A classificação contratual não é prova de que uma ocorrência específica foi efetivamente persistida ou recuperada. |

As quatro linhas se apoiam em `s1.api.schema-contracts`, `call-001`; a delimitação da responsabilidade de Schema também é explícita em `s1.api.boundaries`, `call-002`.

### 1. DTO: quais dados o contrato permite representar

`SessionInput.Admitted` contém sequência admitida, IDs de mensagem e sessão, prompt canônico, contexto opcional, entrega, criação e sequência promovida opcional. A entrega admite `steer | queue`. Isso descreve o registro de admissão; **não garante que um turno de modelo tenha terminado**. Da mesma forma, a união de estados de ferramenta — incluindo `pending`, `running`, `completed` e `error` — descreve estados representáveis, sem demonstrar que uma ferramenta foi chamada nesta execução. [Fonte: `s1.api.schema-contracts`, `call-001`, seção “Session and message records”.]

O formato exato importa. `Prompt` e `PromptInput.Prompt` são contratos diferentes, com formas distintas de anexos e metadados. Campos opcionais também conservam significado: a ausência histórica de `usageKnown` ou de campos de custo não pode ser convertida em “uso medido igual a zero”. [Fonte: `s1.api.schema-contracts`, `call-001`.]

### 2. Código executável de Schema: quais regras estão implementadas

O material mostra que Schema contém comportamento executável além das declarações de dados:

- `DateTimeUtcFromMillis` decodifica números finitos de milissegundos desde a época para valores UTC DateTime de Effect e os codifica de volta.
- O helper `optional` trabalha com chaves opcionais e filtra `undefined` na codificação.
- O construtor de `SessionID` produz `ses_` seguido de um identificador descendente, enquanto o schema de aceitação descrito exige apenas que a string comece por `ses`.
- `Event.inventory` congela o inventário; `Event.latest` seleciona a versão durável mais recente por tipo e rejeita ambiguidades; `Event.durable` rejeita duplicatas de `type.version` durável.

Esses são comportamentos descritos pela inspeção documental das definições, **não resultados de testes ou de invocações realizadas neste caso**. [Fonte: `s1.api.schema-contracts`, `call-001`.]

Também há limites que o nome de um tipo não resolve: a marca de `AbsolutePath`, sozinha, não valida que o caminho seja absoluto, não impõe uma raiz e não autoriza acesso ao arquivo. A orientação de manutenção separa DTOs compartilhados, seguros para uso no navegador, dos efeitos de execução pertencentes aos domínios. Portanto, um helper executável em Schema não torna Schema responsável pelo serviço de domínio que eventualmente o utiliza. [Fontes: `s1.api.schema-contracts`, `call-001`; `s1.api.boundaries`, `call-002`.]

### 3. Identidade de evento: qual evento e qual definição estão sendo representados

`Event.define` constrói o envelope com `id`, `type` e `data`, além dos campos opcionais descritos acima. O material também registra a verificação de prefixo `evt_` para IDs de evento. É preciso distinguir **o ID do evento** da **combinação de tipo e versão usada pelas definições duráveis**: os helpers de inventário e de versão tratam essas definições, sem demonstrar a existência de uma ocorrência persistida. [Fonte: `s1.api.schema-contracts`, `call-001`, seções “Primitive and location contracts” e “Event identity and persistence distinctions”.]

Identificadores de contrato também têm consequências próprias. A anotação `SessionV2.Info` é tratada pela orientação atual como visível no formato transmitido. Renomeá-la exige uma mudança deliberada de contrato, atualização dos clientes gerados e migração dos dados armazenados. Essa exigência documentada não significa que alguma dessas ações já tenha ocorrido. [Fontes: `s1.api.schema-contracts`, `call-001`; `s1.api.boundaries`, `call-002`.]

### 4. Fato durável: a classificação explícita para persistência e a prova de uma ocorrência

Session separa fatos duráveis de deltas ao vivo. Os deltas de texto, raciocínio, entrada de ferramenta e compactação estão no conjunto completo de definições, mas **não estão em `DurableDefinitions`**. Seus registros correspondentes de conclusão carregam os valores finais. As definições de término e falha de etapa usam versão durável 2, enquanto muitos outros fatos de Session permanecem na versão 1. [Fonte: `s1.api.schema-contracts`, `call-001`.]

Há inventários distintos para eventos públicos do servidor, eventos públicos completos e eventos duráveis. O manifesto durável também inclui domínios além de Session. Assim, **ser um evento público não basta para concluir que ele é persistido**, e o contrato global de eventos ao vivo não substitui o contrato de replay de uma sessão. [Fonte: `s1.api.schema-contracts`, `call-001`.]

Para afirmar que uma ocorrência é um fato efetivamente armazenado e recuperável, faltaria evidência aplicável de sua produção, persistência e, conforme a afirmação pretendida, projeção, migração, recuperação ou replay. Os documentos recebidos deixam essas comprovações separadas. A recomendação, caso essa comprovação operacional seja necessária, é obter essas evidências dos responsáveis pelo domínio; **essa verificação operacional não foi realizada aqui**. [Fontes: `s1.api.schema-contracts`, `call-001`; `s1.api.boundaries`, `call-002`.]

## Evidência utilizada e limites desta resposta

| Chamada efetivamente recebida | Chave do artefato | Uso nesta resposta |
|---|---|---|
| `call-001` — `read`, resposta `ready` | `s1.api.schema-contracts` | DTOs, helpers executáveis, identidade, inventários e versões de eventos, distinção entre deltas e fatos duráveis. |
| `call-002` — `read`, resposta `ready` | `s1.api.boundaries` | Responsabilidade de Schema, efeitos pertencentes aos domínios e limites entre declaração, manutenção e execução. |

As respostas estão marcadas com `phase: evaluation`. O suporte apresentado é documental e delimitado; o estado `supported` não equivale a admissão de execução, publicação, ativação ou comprovação de comportamento em produção. Os recibos registram `product_tests: NOT_RUN`. Não falta evidência para explicar as distinções acima, mas falta evidência operacional para afirmar que algum evento concreto foi emitido, persistido ou recuperado.

**Registro de acesso:** usei somente `collaboration.send_message` para solicitar as duas leituras a `/root` e `collaboration.wait_agent` para aguardar as entregas. Recebi `call-001` em cinco partes literais de resposta, um recibo e `FIM`; recebi `call-002` em três partes literais de resposta, um recibo e `FIM`. Não fiz consultas de índice nem usei arquivos, shell, web ou outras ferramentas. Os recibos contabilizam duas leituras e **16.132 bytes de corpos**, dentro dos limites do caso.
