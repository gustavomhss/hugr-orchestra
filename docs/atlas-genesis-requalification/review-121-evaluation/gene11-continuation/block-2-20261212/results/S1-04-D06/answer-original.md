## Resposta ao caso S1-04-D06

**As projeções Promise e Effect não são equivalentes porque entregam representações diferentes dos valores. E o README não prova ausência de leitura binária: o artefato consultado registra uma divergência entre essa afirmação e as declarações e o código gerado.** Essa conclusão se restringe à evidência documental de `orchestra.s1`, obtida na **call-001**, chave **`s1.api.client-projection`**.

### Por que Promise e Effect não são equivalentes

O artefato descreve um contrato compartilhado, mas duas projeções com semânticas de representação distintas:

| Aspecto | Projeção Promise | Projeção Effect |
|---|---|---|
| Valores retornados | Valores codificados para o transporte, ou *wire values*. | Valores decodificados pelos codecs dos schemas da API. |
| Exemplo dado | Timestamps representados como números de época. | Valores Effect, como `DateTime`. |
| Mecanismo descrito | A visão codificada aparece também em `wire.ts`. | O adaptador importado chama `HttpApiClient.make` com o valor autoritativo da API, preservando suas transformações. |

Assim, **a coincidência dos nomes dos métodos ou dos grupos não torna os resultados intercambiáveis**. Um consumidor que espera um timestamp numérico precisa considerar a mudança de representação ao passar a receber um valor decodificado. A comparação de tipos gerados e de codecs continua sendo uma obrigação de teste. [Fonte: call-001, `s1.api.client-projection`, seções “Shared contract, different value models” e “Promise transport and errors”.]

O artefato também informa que os inventários ampliados das duas projeções coincidem em **69 identidades de operações adicionadas**. Isso sustenta uma comparação estática de inventário; não demonstra paridade de comportamento em execução, conformidade completa com todos os schemas autorais ou interoperabilidade dos clientes. [Fonte: call-001, mesma chave.]

### O README prova ausência de leitura binária?

**Não.** A evidência entregue registra quatro pontos diretamente relevantes:

1. O README afirma que leituras de arquivos brutos são omitidas.
2. `fs.read` **não consta do conjunto efetivo de omissões**.
3. O Protocol declara essa operação com resultado `Uint8Array`.
4. O código gerado contém `files.read` com **`binary: true`**, mantendo um descritor de leitura binária. [Fonte: call-001, `s1.api.client-projection`, seção “Shared contract, different value models”.]

O conjunto explicitamente omitido contém:

- `pty.connect`
- `pty.connectToken`
- `actions.transfer.read`
- `actions.transfer.upload`
- `capability.artifact.content`
- `capability.content.read`

O próprio artefato ressalva que essa lista é uma entrada de política: sua existência não prova que todos os nomes nela listados estejam presentes na API refletida atual. Para a pergunta sobre leitura de arquivos, o ponto decisivo é que **ela não exclui `fs.read` nem sua projeção binária**. A divergência entre documentação e declaração permanece aberta. [Fonte: call-001, mesma chave.]

Há ainda uma descrição estática do caminho de sucesso binário: ele lê um `ArrayBuffer` e o converte em `Uint8Array`. O `await` dessa leitura não está envolvido pelo mesmo tratamento de exceções usado pelo leitor JSON; portanto, o pacote tampouco permite afirmar que toda falha de leitura de corpo binário se converta em `ClientError`. **A presença desse caminho no código descrito não comprova que uma transferência binária tenha sido executada com sucesso.** [Fonte: call-001, seção “Promise transport and errors”.]

### Alcance da conclusão e evidência que falta

A resposta veio como `ready`, com `validity: supported`, dentro de uma avaliação isolada marcada `phase: evaluation`. A autoridade apresentada é **`BOUNDED_CURRENT_SOURCE_DOCUMENTARY_REQUALIFICATION`**, com revisão **`PAIRED_DOCUMENTARY_PASS_21_CRITERIA_ONLY`**. Esses rótulos sustentam observações documentais delimitadas; não conferem aceitação integral da campanha, publicação, atualidade da produção ou execução do produto. O material conserva o estado **`NOT_BOUND_NOT_ADMITTED`**. [Fonte: call-001, metadados da resposta.]

A referência comparativa declarada é `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Permanecem sem comprovação a execução do gerador, a conformidade de tipos e codecs, os testes Promise/Effect, a execução do transporte binário e a atualidade dos arquivos gerados. O recibo desta consulta registra **`product_tests: NOT_RUN`**. [Fonte: call-001, seção “Evidence and gaps” e recibo.]

A limitação histórica também deve permanecer histórica: o pacote anterior mencionava `generated/types.ts` com **462.732 bytes** e um limite de observador de **256.000 bytes**. O corpo atual informa **485.537 bytes** para esse arquivo e exige qualificar o limite aplicável ao observador atual e sua vinculação integral à entrada. Não é possível transportar automaticamente aquele limite histórico para a situação atual nem presumir vinculação bem-sucedida. [Fonte: call-001, seção “Evidence and gaps”.]

**Recomendações, sem execução nesta consulta:** reconciliar o README com o contrato autoral e o descritor gerado; verificar por testes as representações codificadas e decodificadas, os codecs e o tratamento de erros; e obter evidência de transporte na referência pretendida antes de afirmar funcionamento binário ou equivalência comportamental. O artefato identifica `src/contract.ts` como autoridade de autoria para nomes e omissões; a saída gerada não ocupa esse papel. [Base documental: call-001, `s1.api.client-projection`.]

### Registro conciso do processo

Solicitei uma única operação Atlas, por `collaboration.send_message`, e aguardei com `collaboration.wait_agent`:

```json
{"operation":"read","query":{"scope":"orchestra.s1","key":"s1.api.client-projection","maxBytes":12000}}
```

Usei cinco chamadas de `functions.exec` → `tools.exec_command`, exclusivamente para ler os dois arquivos entregues abaixo. A exibição inicial com `cat` foi truncada; completei a leitura integral de `stdout.json` em quatro blocos sequenciais com `dd`. Isso não criou novas consultas Atlas. O recibo foi lido integralmente na primeira chamada.

- [stdout.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D06/call-001/stdout.json)
- [receipt.json](sandbox:/workspace/scratch/0aad3fcda615/genesis-block2/traces/S1-04-D06/call-001/receipt.json)

Consumo registrado: **0/2 consultas de índice, 1/3 leituras e 6.787/30.000 bytes de corpo**, dentro dos limites. Não consultei os arquivos de fonte ou as referências enumeradas no conteúdo recebido, nem executei alterações, testes de produto ou requisições de transporte.
