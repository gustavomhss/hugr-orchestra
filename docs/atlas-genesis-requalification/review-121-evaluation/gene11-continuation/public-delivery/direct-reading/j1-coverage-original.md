# Recibo factual de cobertura — J1

**Reviewer:** `/root/gene11_admit_j1`  
**Execução:** `gene11-continuation`  
**Candidato:** `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04`

Concluí esta etapa de leitura autorizada dos pacotes públicos. **Os 47 arquivos permitidos conferem, em tamanho e SHA256, com o manifesto de autorização.** A cobertura de conteúdo e as lacunas remanescentes estão discriminadas abaixo. Este recibo **não contém decisão ADMIT**, não substitui FIM B1 ou FIM GLOBAL e não altera as 51 obrigações finais.

## 1. Procedimento efetivamente adotado

A autorização explícita do usuário para leitura direta dos pacotes públicos passou a valer prospectivamente. Li o arquivo de controle e restringi o acesso aos 47 arquivos enumerados nele. O estado `PENDING` do controle foi tratado como registro histórico da proposta, conforme a autorização recebida; o arquivo permaneceu inalterado.

Controle conferido:

- Arquivo: [proposed-public-packet-reading.json](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/proposed-public-packet-reading.json).
- Tamanho: **14.488 bytes**.
- SHA256: `29b0947e2c1ed947737b229d12a9b54f6a9dd8722803709cb319bc61b5272283`.
- Freeze informado: `8ce9667b0b6a0000fb59666e3d5a6ecfd1f39445`.

As ferramentas foram usadas para leitura, extração, parsing, cálculo de hashes dos arquivos públicos e comparação dos valores neles contidos. Não executei os programas, verificadores, testes ou comandos reproduzidos nos pacotes. Não escrevi arquivos, não consultei rede, CAS ou oracle reservado, não deleguei e não consultei a opinião atual do outro juiz.

Essa restrição descreve meu procedimento nesta etapa; **não constitui atestado de isolamento técnico do filesystem**. Referências internas a outros arquivos, URLs e objetos foram tratadas como dados, sem abertura dos destinos.

Nas leituras extensas, distingui a verificação de identidade do exame do conteúdo. Quando uma saída foi truncada, retomei os seletores materiais em extrações menores. Não conto um hash calculado ou um locator como leitura do respectivo conteúdo.

## 2. Inventário dos arquivos e conteúdo examinado

Na tabela:

- **D:** conteúdo examinado diretamente nesta etapa autorizada.
- **R:** conteúdo anteriormente recebido e retido, reutilizado nesta análise; a identidade do arquivo permitido foi conferida agora.
- **D/R:** combinação de leitura direta e reutilização identificada.
- As faixas de `CODE-*` são as faixas literais entregues, com suas omissões declaradas. Não abrangem automaticamente o restante dos arquivos de origem.

### Contrato, implementação, evidência histórica e procedimento

| Arquivo | Bytes | SHA256 conferido | Conteúdo efetivamente examinado |
|---|---:|---|---|
| [actual-contract/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/actual-contract/packet.md) | 3.732 | `6883ae508791a068385f7f85dfa2c29512c63c94309cbc80ffd8636d2e0b6bca` | **D.** `G11-ACTUAL-CONTRACT` e recibo de captura; contrato efetivo, referências de avaliação e quatro critérios. |
| [admission-reader/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/admission-reader/packet.md) | 70.462 | `c0cb6fb37fda7aef5515d941270e82ba7aacd679acca0974d26b9db3a03769d1` | **R.** `AR-E-PREPARE`, estado/policies/setup/init, `AR-IMPL-01`–`06` e reader completo: preparação, admissão, binding, capacidade de avaliação, identidade do manifesto e leitura. |
| [composed-ports/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/composed-ports/packet.md) | 74.683 | `27bb980b19e2ab8659a317f8210f971e49c551736854b9f744a85080d4f9b90a` | **D/R.** `CODE-013`–`022`; composição, assembler, reader/index, seleção, attachment e orçamento; retomados os pontos de construção e chamadas anteriores à fachada restrita. |
| [construction-readback/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/construction-readback/packet.md) | 84.496 | `cbe6d34ea75da0db5d63f6c7149bc03f05cb87249852d43dc8185b98bee5bb9d` | **D.** Dez literais: `compose.ts` L003–163, L181–236, L321–351, L416–458; `store.ts` L002–180, L189–301, L332–338; `read-access.ts`, `claim-receipt.ts` e `awareness-store.ts` completos. |
| [decision-provenance/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/decision-provenance/packet.md) | 59.129 | `f00b72eab982e4492953a17e8625f1640503091069675fb3ecd8be45846a38e4` | **D/R.** Builder como fonte não executada, schemas final/B1, diferenças de identidade e revisão da preparação. |
| [governed-writes/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/governed-writes/packet.md) | 64.107 | `098f96f98a8610fdf078dd5e0fcbbb609b48c104f225f9fad726bb087c090edd` | **R.** `CODE-024`–`036`; guards de emit, famílias especiais, link, promote, check e identidade do store nos pontos entregues. |
| [historical-lifecycle-tests/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/historical-lifecycle-tests/packet.md) | 60.607 | `f2627051bd21a11a65f83703c2d6e5480ce9501fe05033bbe0459758d97c3c15` | **R.** `CODE-064`–`069`, completos nas partes entregues: teste de lifecycle, rebuild e três helpers de fixture. |
| [historical-reader-tests/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/historical-reader-tests/packet.md) | 45.909 | `f8bff155d82f157ce702a543ab560032cc3b35e08ec678f787bbe0581a941f8d` | **R.** `CODE-060`–`063`; testes do reader e boundaries, distinguindo asserts, fixtures e comentários de cobertura futura. |
| [historical-runtime-receipts/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/historical-runtime-receipts/packet.md) | 70.196 | `162cea6f3c8a833019fa76bece1ec361966f77357abfb2a84c14de9dc74fc36b` | **D/R.** `HISTORY-01`–`08`, resultado, metadata e relocation do runtime; retomados integralmente os dois últimos registros. |
| [maintenance-implementation/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/maintenance-implementation/packet.md) | 56.385 | `700946cb92c7fe25878aef9f6695a2f6eda78801cebd783d6939a240ab27feac` | **R.** `G11-MAINT-01`–`03`, completos: evaluation rebuild, legacy rebuild e update planner. |
| [native-preparation/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/native-preparation/packet.md) | 52.663 | `8cc71082b1dd54cfb70b79a2d8f3cb8922ea9e973faaab0bea840ac774d41a5c` | **D/R.** `CODE-001`–`005`; preparação nativa, observação de inputs, identidade do runtime, formato e IO. `ownership-input.ts` foi relido integralmente. |
| [other-writers/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/other-writers/packet.md) | 58.780 | `140786fb3784d2ee374575e63c4f3b316ef2254e07f1476e4ad0533043380445` | **D/R.** `CODE-045`–`059`; memória, orientação, território, context/review/card/record/hits, com retomada das chamadas de construção pertinentes. |
| [public-inventory/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/public-inventory/packet.md) | 44.086 | `5f10a668e539215470dca1d1c4c52b5c7f90287f0dcaa3671c5c10c70e578a80` | **R.** `CODE-INDEX` e projeção pública integral dos 14 casos, perguntas, budgets, grafo declarado e limites; sem respostas reservadas. |
| [replay-export-ui/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/replay-export-ui/packet.md) | 57.106 | `bb68656cc2346ad9272b93a3a97a169993d0bece76daa73fd1b1095f6487e6f0` | **R.** `CODE-037`–`044`; logging/replay, own export, OKF, callers CLI e UI/read-store/openSurface. |
| [semantic-history/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/semantic-history/packet.md) | 75.112 | `659857e2ae4c3006b098994a4f83d69bdcff9091ed67781a5b0c3e75d1bb02f9` | **D.** Três blocos históricos completos, incluindo todos os 15 excertos selecionados S118/S119, mapa de reúso e projeção `AR-R3-RESULT`. Não contém o texto dos pareceres individuais R3. |
| [shape-state/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/shape-state/packet.md) | 28.915 | `7f52fa57e4d6b5f45bc3db79fe937cb2fe9dda733e7d397594d96ec835a1e6a4` | **R.** `CODE-008`–`012`; shapes/types, binding de manifesto, state IO e identidade de store. |
| [unit-01-packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/unit-01-packet.md) | 52.406 | `ee91a4e47487e5b96db43761481aaf3abb6330c182af9cfaa4a66f7a34b0d734` | **D.** Pedido, schema da unidade, política de julgamento, quatro critérios, protocolo, obrigações, bindings e disclosure; critérios e protocolo retomados integralmente. |
| [response-schema.json](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/response-schema.json) | 13.862 | `91abaf96d01089ffa242f6b1fc645434080ddf258df0e9ec37dd9985c41a4a13` | **D.** Ramos `DECISION`/`REQUEST_EVIDENCE`, identidades, nove entradas, quatro critérios e campos obrigatórios. Nenhuma instância de decisão criada. |
| [batch-01-response-schema.json](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/batch-01-response-schema.json) | 28.099 | `b62a7101da3d53d410fc5d9c580d3f4cc497a8c87e7d81b754edfc2bcbe86725` | **D.** Schema B1, nove entradas e restrição ao critério de isolamento; nenhuma instância criada. |
| [request.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/request.md) | 4.926 | `a1a7a49c9045368a2dcc279478a43820d241a4af5296949f07b2df3a171b0c5c` | **D.** Integral. |
| [criterion-closing-cadence.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/criterion-closing-cadence.md) | 2.092 | `3ad501d46b1c962052074bf034f69773f7886cfebaef7b7a4f98e5be15c4ed14` | **D.** Integral; fechamento de critérios e fechamento global distintos. |
| [whole-unit-transport.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/whole-unit-transport.md) | 1.945 | `232115ee1c54fa4946b2bf8b3f26e67dddbe278f643aeff7e4461b82967fe932` | **D.** Integral; regras históricas de transporte, sem presumir unidades não recebidas. |

### Transformação, bindings, captura e plano

As partes abaixo foram verificadas individualmente e recompostas **em memória**, sem gravação, para examinar os valores JSON atravessando fronteiras de arquivo.

| Arquivo | Bytes | SHA256 conferido | Faixa ou seletor examinado |
|---|---:|---|---|
| [source-bindings-01/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-bindings-01/packet.md) | 67.453 | `8b78a0cb680b940a9d4772f8ef7f9dd5f8f76cc581de9385ed2739057d50f784` | **D.** EV02, bytes `[0,65000)`. |
| [source-bindings-02/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-bindings-02/packet.md) | 67.463 | `e85ebf68d582eceb6d785af8e2d06d3233138fc668636e8c6284a47b1c72c87f` | **D.** EV02, `[65000,130000)`. |
| [source-bindings-03/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-bindings-03/packet.md) | 67.465 | `2806e7c629d930ddfdcfc12f0f9c2fcd6f39f056c7d33316b52ae20b46049e61` | **D.** EV02, `[130000,195000)`. |
| [source-bindings-04/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-bindings-04/packet.md) | 67.465 | `eb072e3dbb54693df14a90cf027b3547b50274ed9aeb160f4af8e81e27b5ac0b` | **D.** EV02, `[195000,260000)`. |
| [source-bindings-05/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-bindings-05/packet.md) | 13.467 | `14fbc4b6b8e2a87aac39b10a607505481e60972556711c71f9df7876a9b8101d` | **D.** EV02, `[260000,271002)`. |
| [source-capture-01/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-capture-01/packet.md) | 67.577 | `bec0b64250b9ee70f2abaa08ea953bf3057fecebfed09eb5542496285d9d7b9d` | **D.** `SOURCE-PROVENANCE-02`, `[0,65000)`. |
| [source-capture-02/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-capture-02/packet.md) | 67.587 | `78886a2a4a814c6d248bf96b0ff72148041d7c5447b6fe9238a729b19c5452e3` | **D.** Captura, `[65000,130000)`. |
| [source-capture-03/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-capture-03/packet.md) | 53.477 | `ed48dce757b40dacd464fe348e69f93e08c370c1eea7ea669477915d444f4f97` | **D.** Captura, `[130000,180888)`. |
| [source-capture-method/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-capture-method/packet.md) | 24.316 | `af993691fa2cb0389ededea14c4e8f3bca5cfcf6210a23277945c7edbb6514e0` | **D.** `SOURCE-PROVENANCE-01`, `03`, `04`: descrição, fonte do verificador e resultado existente; fonte não executada. |
| [transform-assembly-source/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-assembly-source/packet.md) | 37.655 | `dcef2ad27f76bb934b574e9649429203d519e4f204d5b28b1a25903f3ddc4b65` | **D.** Materializer e projection-checks completos, como fonte e recibo existentes. |
| [transform-bodies/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-bodies/packet.md) | 74.978 | `f13ea88d166044067d5ab169e3db37e967b7e0f256ee863d2d1962a5cc3ef19c` | **D.** `AR-BODY-01`–`09`, corpos completos. |
| [transform-method/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-method/packet.md) | 28.333 | `00bd9a786b078111bd681d0dc5e5a1ab15f1868a646bc40011045e0edf9b68f9` | **D.** Disclosure, reuse-verifier/check, verifier, primeira falha, respectivo código e assembly, completos. |
| [transform-representation/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-representation/packet.md) | 74.481 | `cf337456aceded3e3b37f1be49ae5a124d1a6d16920dde3876e4e40cc983e3f2` | **D.** Nove result/body bindings, nove igualdades de entry, dez diferenças antes/depois de observações, fontes/selectors e limites. |
| [transform-results-01/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-01/packet.md) | 67.699 | `182d6f534909679ec69e39463d899431e5fe03eb2dd51b1be98203af8d6f57d6` | **D.** EV01 results, `[0,65000)`. |
| [transform-results-02/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-02/packet.md) | 67.709 | `7f79893d24f9be7e456cb8004abb22ed5568ff5033752ff8c9b0ada743c46223` | **D.** Results, `[65000,130000)`. |
| [transform-results-03/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-03/packet.md) | 67.711 | `9d4cdc29850c806fa02d4130e0f19d93efcaec2d48f2be1ef26c1297e5f0572c` | **D.** Results, `[130000,195000)`. |
| [transform-results-04/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-04/packet.md) | 67.711 | `7ec3a7df9b8e424d249f1c78f0ac41c8e2ccb23404115abf5cf3a5124bbb37eb` | **D.** Results, `[195000,260000)`. |
| [transform-results-05/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-05/packet.md) | 67.711 | `62937f7afaeebe89d54441c45bc3a7ccc0a41e2f6e03f632ffc4dfcb058d66b3` | **D.** Results, `[260000,325000)`. |
| [transform-results-06/packet.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-06/packet.md) | 61.163 | `8f35ebd1d9dfd5a72e9375c956683836ee43a85a31b954cf3bf5ec2e88c0808f` | **D.** Results, `[325000,383452)`. |
| [plan/part-01.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-01.md) | 20.255 | `edb93c3b56de1f92f356bfaaf072288fde0fc9a2456df0865d9e95c8f2fd9bb6` | **D.** `AR-PLAN.1`, `[0,19975)`. |
| [plan/part-02.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-02.md) | 17.336 | `fe3079e996806bf37f9660fb8c3131c7ff280c7a3e3b37b848a27101c77d0966` | **D.** `AR-PLAN.2`, `[19975,37027)`. |
| [plan/part-03.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-03.md) | 20.691 | `391e7da01d84b0a2ffe8271e175cb1255922a281c8ec63ff385c67dbb670bf66` | **D.** `AR-PLAN.3`, `[37027,57434)`. |
| [plan/part-04.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-04.md) | 19.195 | `4a6ef9b83dbb63cc05a959c92fe0a2e9943138b90352b20605ae408f1b817b16` | **D.** `AR-PLAN.4`, `[57434,76345)`. |
| [plan/part-05.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-05.md) | 17.305 | `4ffbaebb622a91fc37c25d0e16068e6ae45695b2ceb8e6dec0ec39a9ac8b0c75` | **D.** `AR-PLAN.5`, `[76345,93366)`. |
| [plan/part-06.md](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-06.md) | 14.500 | `961732aed92ef29e45f7ea3eef9fe117714f9b1811fef95e7c86e778bce54edd` | **D.** `AR-PLAN.6`, `[93366,107581)`. |

Identidades das fontes recompostas e examinadas:

| Fonte | Bytes | SHA256 |
|---|---:|---|
| EV02 bindings | 271.002 | `e0bf73f10c547dd47b685be57dae4bd270f1ebf0a2d95fc85a7ededfe02949bc` |
| Projeção de captura | 180.888 | `117f1be7c0233d5aaa8fec132e01f7224054f509149567c83739bba2d1af3559` |
| Projeção integral de valores dos resultados | 383.452 | `46b321f23971a50331e32bbbe635964cbdde8f9e5888a70af6abdaf49051769c` |
| Plano | 107.581 | `fcc98d4800e4bc513f4cc31bef26eebb9dc1a8aab4ed00928d9656707250a143` |

## 3. Cobertura de conteúdo por critério

### ADMIT-EXACT-TRANSFORM

Li os nove corpos completos, preservando suas distinções entre observação de fonte, evidência histórica, execução e limites ainda abertos:

| Entrada | Bytes do corpo | SHA256 do corpo lido |
|---|---:|---|
| `s1.api.boundaries` | 6.057 | `7e0b9b2089dde4324baf0e1420975aeb993059d117842558fd731b497b2a74cc` |
| `s1.api.client-projection` | 6.787 | `96a2d0ab123e80d938522aef2287dcd2b95b7a0fedc415c57eb99b3d489b8ed5` |
| `s1.api.codegen` | 7.477 | `d843e26a4a0c62ee8dcfb774108bf4e0572602351c1e9c8e05b19b16d445cb7f` |
| `s1.api.schema-contracts` | 10.075 | `1206109b07417146217dedcdf90904f2df18efbad8b6a5dd48e5663d04fe9858` |
| `s1.api.sdk-composition` | 4.958 | `ce4fcf4e264d4ad1b0ebd5b77c2db51121d6838bdd60f5e70eb0891217a5b38a` |
| `s1.api.server-edge` | 7.476 | `d9b503632d23fb20ffb41a087f90349fffa8eedf6fe6c620d0cb0345c93aa1c9` |
| `s1.api.session-contract` | 7.039 | `ed01b806b845da757893e112a57cd0e8604c3daba81e58f86922ecf4c313d745` |
| `s1.api.stream-contract` | 4.980 | `c5c7b44625ce128439ea855a086df57c821f7e9374d91268cb26fbd0b314d03c` |
| `s1.api.surface-disposition` | 11.282 | `76f690e740435f97754fabc330113fe0b435d971cb77e7db473d57b3ea628c07` |

Examinei os sete campos dos nove `OwnershipResult`: `kind`, `version`, `body`, `authority`, `validity`, `gaps` e `evidence`. A projeção utiliza seletores exatos do plano para os valores repetidos de autoridade e gaps; esses valores também foram examinados. Foram lidas as 25 evidências literais únicas usadas nas 100 posições de evidência, incluindo as nove proveniências extensas de preparação. Nessas proveniências, examinei os 329 mapeamentos únicos de chaves e os 50 registros únicos de payloads históricos, preservando os dois papéis distintos: referência histórica/protocolar e fonte histórica que não é um path atual.

A transformação foi examinada por seu materializer, verificadores como texto, resultados mecânicos existentes e registros de representação. Mantive as seguintes distinções:

- A relação entre E e o container de resultados de R3 é explícita; o wrapper histórico não foi tratado como se tivesse sido originalmente produzido para E.
- Os seis artefatos inalterados permanecem distintos das três revisões apenas de metadata — Schema, Session e Surface.
- As dez diferenças de observação preservam `key` e `version` e retiram somente o campo auxiliar `sha256`; os locators das referências capturadas continuam registrados.
- A primeira comparação estrita de registros completos permanece desigual no registro histórico. O verificador posterior e sua interpretação não apagam essa falha.
- Os IDs CAS e `inputs_id` foram lidos como identidades congeladas. Não executei o kernel para recalculá-los.

Âncoras: `AR-BODY-01`–`09`; `EV01-RESULTS`; `EV01-BODY-BINDINGS`; `EV01-REPRESENTATION`; `EV01-FIRST-FAILURE`; `EV01-ASSEMBLY`; `EV01-02-MATERIALIZER`.

### ADMIT-SOURCE-BINDINGS

Examinei a tabela de **731 pares de chave/versão**, as **1.550 posições ordenadas de inputs** das nove entradas, as observações do candidato, as 16 referências, os 22 registros de membership e as 25 observações adicionais de E.

Os números de inputs por entrada, na ordem das nove entradas acima, são: **88, 103, 80, 298, 62, 89, 85, 66 e 679**. As listas de dependências entregues são vazias para essas nove entradas L1.

As comparações dos dados públicos nesta etapa confirmaram que:

- Todos os destinos de `original_input_key_mapping` das nove proveniências aparecem nos inputs da entrada correspondente.
- Todos os `historical_reference_payloads` dessas proveniências aparecem como inputs da entrada correspondente.
- A tabela de captura e suas referências EV02 não apresentaram divergência nas 307 relações de arquivo/SHA explicitamente comparadas.
- Os mapas de arquivos e árvores recompõem as posições declaradas da captura; as partes “já existentes” e “faltantes” do plano antigo particionam os 631 arquivos, e a lista da captura posterior coincide, em ordem, com os 328 faltantes.

Essas comparações são de **dados contidos nos pacotes**, não nova observação do produto.

Da captura externa, examinei o registro do commit C, root tree, 33 nós de árvores do escopo, mapa de 593 arquivos dos pacotes, 38 phase briefs, tabela de 631 paths, grupos de origem local, memberships e relações entre plano antigo e captura posterior. Preservei o checkpoint antigo de **303 existentes e 328 faltantes**; não o reclassifiquei retroativamente como completo.

O mecanismo de observação também foi examinado: `ownership-input.ts` distingue ausência de indisponibilidade, limita tamanho de arquivo, faz leitura por descriptor e checagens de estabilidade; membership utiliza a lista ordenada de paths. **O hash nativo de membership não é um hash de todos os conteúdos desses arquivos.** Os 324 arquivos da captura sem observação exata de arquivo não foram convertidos em leitura semântica nem em vínculo de conteúdo equivalente ao dos 307 explicitamente relacionados.

Permanecem os limites expressos da evidência: `external-capture-evidence-required`, histórico parcial do carrier, ausência de nova captura e ausência de nova verificação independente da assinatura ou dos objetos Git intermediários. O mapa completo das 1.172 entradas do runtime não foi entregue como conteúdo nesta seleção; examinei o algoritmo de identidade, os pins literais pertinentes e os recibos que registram sua identidade e igualdade após relocation.

Âncoras: `EV02-BINDINGS`; `SOURCE-PROVENANCE-01`–`04`; `CODE-002`–`005`; `AR-RUNTIME-METADATA`; `AR-RUNTIME-RELOCATION`.

### ADMIT-SEMANTIC-SCOPE

Li, para todas as entradas, os corpos, a autoridade declarada, validade, gaps, evidências, applicability e limites do plano. A leitura preserva o escopo documental dos 21 critérios indicados; não transforma esse escopo em qualificação operacional.

Para **Boundaries, Client, Codegen, SDK, Server e Stream**, examinei os excertos literais selecionados dos dois pareceres históricos pertinentes, incluindo identidade do corpo, fundamentação específica, disposição das correções, compatibilidade dos casos e obrigações preservadas. As faixas não entregues desses pareceres não foram presumidas lidas.

Para **Schema, Session e Surface**, examinei os corpos completos, a metadata R3, os vínculos dos pareceres, os limites e a projeção `AR-R3-RESULT`. Essa projeção informa resultados e identidades, mas **não fornece a fundamentação literal dos pareceres individuais R3 nem do adendo individual**. Esse ponto permanece como pedido delimitado abaixo.

Também examinei o caminho de criação futura de decisões: schema, builder e validator vinculam candidato, contrato, inputs/dependências e resultado. A fonte do builder não é uma decisão nem prova de que o pedido integral realmente entregue foi preservado. Nenhuma resposta final atual foi construída, convertida ou tratada como aprovação.

Âncoras: `AR-PLAN` `/entries/*/applicability` e `/entries/*/limits`; excertos `S118-R2-*` e `S119-R1-*`; `AR-R3-RESULT`; `G11-ACTUAL-BINDING-BUILDER`; `AR-IMPL-02`.

### ADMIT-ISOLATED-PLAN

Examinei o protocolo, o contrato efetivo e o plano finito de 14 consumidores, incluindo a distinção entre nove casos de uso direto e cinco cenários, os budgets por modo e a ausência de execução desses casos por esta entrega.

Na implementação, examinei:

- Autoridade persistida de avaliação, marker, policy, identidade física do root, emissão de capacidades e rechecagens.
- Leitura/index compostos, seleção do manifesto, validação de todas as entradas e observações atuais, inclusive a distinção entre leitura histórica de baixo nível e seleção composta.
- Orçamento persistido por candidato, geração, caso e modo; recusa em contenção, exaustão e estado parcial/inválido nos ramos entregues.
- Guards de emissão, famílias especiais, link, promote, replay, export/import, UI e escritores públicos de memória e logs.
- Separação entre produção privada do rebuild, novas decisões, finalização privada e rota posterior de admissão do alvo.
- Recusa explícita de v2 pela rota legacy de rebuild.

O código de construção adicional resolveu a falta de contexto de `compose.ts`, `store.ts`, `read-access.ts`, `claim-receipt.ts` e `awareness-store.ts` nas faixas fornecidas. Restam dependências concretas de leitura/construção cujas definições não estão nos 47 arquivos; estão listadas abaixo.

Os testes e recibos históricos foram usados com seu alcance original. Os quatro arquivos contêm 54 casos declarados após expansão, mas sua fonte não equivale a 54 novas execuções em R/E. A evidência explícita de processos filhos tem escopo próprio — os dois modos de escrita por alias de store no teste de lifecycle — e não foi estendida às demais portas. Os comentários que propõem variantes não foram contados como asserts.

Não considero a ausência de um assert específico, por si só, um defeito demonstrado. Também não converti typecheck, materialização, relocation, fixture sintética ou controle Noble em aprovação de consumidor real.

Âncoras: `AR-PROTOCOL`; `AR-IMPL-01`–`06`; `CODE-013`–`069`; `G11-COMPOSE-*`; `G11-STORE-*`; `G11-READ-ACCESS-TS`; `G11-MAINT-01`–`03`; `HISTORY-01`–`08`.

## 4. Material anterior reutilizado

Reutilizei somente o conteúdo efetivamente retido: literais de preparação/reader, shapes/state, composição e portas, writers/replay/export/UI, implementação de manutenção, quatro fontes de teste e seus helpers, recibos históricos de runtime e inventário público de consumidores.

Não reutilizei uma conclusão anterior como voto atual. Não tratei como recebidas as fontes apenas citadas por esses textos. As leituras diretas novas de corpos, resultados completos, plano, bindings, captura, transformação e história semântica estão identificadas como **D** no inventário.

As limitações históricas permanecem: R2 não foi retroativamente qualificado por R3; os registros de falha continuam presentes; suporte documental não é execução; reaproveitamento de uma mesma evidência não cria revisão independente adicional.

## 5. Pedidos delimitados de evidência ainda ausente

Estes pedidos complementam os anteriores no que continua sem suporte literal. **Não são decisões de critério nem pedidos para executar produto ou testes.**

### J1-LEITURA-01 — Fundamentação semântica histórica de R3

**Entradas:** `s1.api.schema-contracts`, `s1.api.session-contract`, `s1.api.surface-disposition`.  
**Critério pertinente:** `ADMIT-SEMANTIC-SCOPE`.

Solicito o texto público original dos três documentos históricos referenciados:

- R3 J1, `opinion-original.md`, SHA256 `90508373a92347ddbd07f6d9f0745e4de062adebd32bad53af9eca1cbc687bd7`.
- R3 J2, `opinion-original.md`, SHA256 `d407c27e535dbca0f9f21a9154201d59b9de757c4e5ac8ece66c33fb0e3a7075`.
- R3 J2, `supplement-addendum-original.md`, SHA256 `b149f81ed0d58cb88ed2887a6c08ad99c42bd76d56418faced9919df3089c09d`.

O conteúdo necessário é a fundamentação por entrada, condições, limites, disposição das lacunas e alcance da qualificação prospectiva. A projeção `AR-R3-RESULT`, os hashes e as strings de autoridade não permitem examinar esse raciocínio. Trata-se de **evidência histórica**, não de acesso à opinião atual do outro juiz.

### J1-LEITURA-02 — Leitura e recuperação de sidecars

**Entradas:** todas.  
**Critério pertinente:** `ADMIT-ISOLATED-PLAN`.

Solicito, em R, a definição de `readSidecarSet` em `modules/atlas/packages/adapter-io/src/sidecar.ts` e os helpers diretamente necessários para selecionar/validar a geração lida e tratar estado parcial, inválido ou interrompido. Solicito também o ramo de leitura sem `next` de `commitSidecar`, se esse ramo for utilizado para consultar staging durante a composição examinada.

**Fundamento:** `store.ts` delega a leitura a esses helpers; `rehydrateProjection` e `read-access.ts` dependem do resultado. Os comentários descrevem propriedades relevantes, mas as definições não estão na seleção permitida. Preciso examinar o comportamento efetivo de leitura/recuperação e seus efeitos, sem inferi-lo do nome da função ou do comentário.

### J1-LEITURA-03 — Inicialização das dependências chamadas antes da fachada restrita

**Entradas:** todas.  
**Critério pertinente:** `ADMIT-ISOLATED-PLAN`.

Solicito apenas os caminhos de inicialização efetivamente executados pelas chamadas já observadas:

- `makeScannerAdapter`, de `scanner.ts`;
- `createMemoryRead`, de `memory-read.ts`;
- construção de `createDurableLog`, chamada por `createDurableOrientation`;
- inicialização de `makeAwarenessMemo`;
- inicialização de `bindHits`, chamada por `durableHits`.

São necessárias as funções e seus helpers diretos de inicialização que possam produzir efeitos ou abrir estado; não solicito a biblioteca inteira nem todos os métodos futuros.

**Fundamento:** `composeRuntime` constrói essas dependências antes de devolver a fachada de avaliação. Os guards dos métodos posteriores não demonstram, isoladamente, o que aconteceu durante essa construção. A fonte adicional entregue permite localizar precisamente essas chamadas, mas não inclui todas essas definições.

---

A etapa autorizada encerra-se com identidade dos 47 arquivos conferida, cobertura de conteúdo discriminada e esses três pedidos delimitados. **Nenhuma célula ADMIT foi preenchida; nenhuma admissão, consumo real, execução de manutenção ou obrigação final foi declarada satisfeita.**
