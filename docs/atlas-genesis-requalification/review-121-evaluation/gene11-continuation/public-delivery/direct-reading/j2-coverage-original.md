# Recibo factual de cobertura — J2

**Reviewer:** `/root/gene11_admit_j2`  
**Execução:** `gene11-continuation`  
**Candidato:** `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04`

Concluí esta etapa de leitura do suporte público autorizado para os quatro critérios. **Não há decisão ADMIT neste recibo.** Permanecem delimitados, ao final, três pedidos de evidência ou contexto para a continuação da avaliação.

A autorização explícita do usuário foi aplicada prospectivamente à leitura do arquivo de controle e dos seus 47 arquivos. As instruções antigas contidas nos pacotes foram tratadas como dados históricos. Essa mudança não requalifica retroativamente procedimentos anteriores, não altera os pareceres preservados e não fecha nenhuma das 51 obrigações finais.

## 1. Integridade e método de leitura

Li o [manifesto autorizado](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/proposed-public-packet-reading.json), de **14.488 bytes**, e conferi seu SHA-256:

`29b0947e2c1ed947737b229d12a9b54f6a9dd8722803709cb319bc61b5272283`

**Os tamanhos e SHA-256 dos 47 arquivos coincidem com o manifesto. Não encontrei divergência de identidade.**

A leitura compreendeu texto literal, extração de seções e parsing de dados. Nos JSONs divididos, reconstituí as partes em memória, respeitando os intervalos declarados, e examinei campos, mapas ordenados, relações entre tabelas e exceções. Isso se distingue de examinar o conteúdo dos arquivos referenciados por essas tabelas.

Não abri os paths externos citados nos pacotes. Não usei rede, CAS, oracle reservado ou opiniões do outro juiz desta execução. Não escrevi arquivos, executei produto ou testes, importei o código sob revisão ou deleguei trabalho. Não atribuo a esse procedimento isolamento técnico do filesystem.

Na relação abaixo:

- **L** — conteúdo examinado diretamente nesta etapa.
- **D** — conteúdo JSON examinado por parsing e seletores, incluindo os relacionamentos indicados.
- **R** — conteúdo literal anteriormente recebido, lido e ainda retido, reutilizado nesta etapa; a identidade do arquivo autorizado foi conferida.
- Os IDs de literais delimitam a cobertura. **Faixas omitidas pelas próprias fontes continuam omitidas.**

## 2. Arquivos efetivamente lidos e cobertura

### Contrato, implementação, histórico e inventário

| Arquivo | Bytes | SHA-256 | Cobertura efetivamente examinada |
|---|---:|---|---|
| [actual-contract](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/actual-contract/packet.md) | 3.732 | `6883ae508791a068385f7f85dfa2c29512c63c94309cbc80ffd8636d2e0b6bca` | **R:** `G11-ACTUAL-CONTRACT` e recibo de captura. |
| [admission-reader](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/admission-reader/packet.md) | 70.462 | `c0cb6fb37fda7aef5515d941270e82ba7aacd679acca0974d26b9db3a03769d1` | **R:** preparação, store, políticas, setup/init, `AR-IMPL-01` a `06` e `G11-READER-FULL`. |
| [composed-ports](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/composed-ports/packet.md) | 74.683 | `27bb980b19e2ab8659a317f8210f971e49c551736854b9f744a85080d4f9b90a` | **R:** todos os literais selecionados `CODE-013` a `022`. |
| [construction-readback](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/construction-readback/packet.md) | 84.496 | `cbe6d34ea75da0db5d63f6c7149bc03f05cb87249852d43dc8185b98bee5bb9d` | **L:** todos os dez literais; contextos adicionais de `compose.ts` e `store.ts`, `read-access.ts`, `claim-receipt.ts` e `awareness-store.ts`. |
| [decision-provenance](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/decision-provenance/packet.md) | 59.129 | `f00b72eab982e4492953a17e8625f1640503091069675fb3ecd8be45846a38e4` | **L/D:** builder integral, diferenças de identidade e revisão de preparação. Os dois schemas embutidos são byte a byte iguais aos arquivos de schema lidos separadamente. |
| [governed-writes](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/governed-writes/packet.md) | 64.107 | `098f96f98a8610fdf078dd5e0fcbbb609b48c104f225f9fad726bb087c090edd` | **R:** todos os literais selecionados `CODE-024` a `036`. |
| [historical-lifecycle-tests](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/historical-lifecycle-tests/packet.md) | 60.607 | `f2627051bd21a11a65f83703c2d6e5480ce9501fe05033bbe0459758d97c3c15` | **R:** `CODE-064` a `069`, inclusive teste com processos filhos e os três helpers de fixture. |
| [historical-reader-tests](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/historical-reader-tests/packet.md) | 45.909 | `f8bff155d82f157ce702a543ab560032cc3b35e08ec678f787bbe0581a941f8d` | **R:** `CODE-060` a `063`, distinguindo asserts, fixtures e comentários de controles propostos. |
| [historical-runtime-receipts](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/historical-runtime-receipts/packet.md) | 70.196 | `162cea6f3c8a833019fa76bece1ec361966f77357abfb2a84c14de9dc74fc36b` | **R:** `HISTORY-01` a `08`, resultado, metadata e relocação do runtime, com seus pins e limites históricos. |
| [maintenance-implementation](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/maintenance-implementation/packet.md) | 56.385 | `700946cb92c7fe25878aef9f6695a2f6eda78801cebd783d6939a240ab27feac` | **R:** `G11-MAINT-01` a `03`, fontes integrais de rebuild de avaliação, rebuild legado e planner. |
| [native-preparation](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/native-preparation/packet.md) | 52.663 | `8cc71082b1dd54cfb70b79a2d8f3cb8922ea9e973faaab0bea840ac774d41a5c` | **R:** `CODE-001` a `005`. **L adicional:** releitura integral de `CODE-002`, observação de arquivos e membership. |
| [other-writers](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/other-writers/packet.md) | 58.780 | `140786fb3784d2ee374575e63c4f3b316ef2254e07f1476e4ad0533043380445` | **R:** todos os literais selecionados `CODE-045` a `059`. |
| [public-inventory](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/public-inventory/packet.md) | 44.086 | `5f10a668e539215470dca1d1c4c52b5c7f90287f0dcaa3671c5c10c70e578a80` | **R:** `CODE-INDEX` e projeção pública integral dos 14 casos, seus limites e grafo declarado. |
| [replay-export-ui](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/replay-export-ui/packet.md) | 57.106 | `bb68656cc2346ad9272b93a3a97a169993d0bece76daa73fd1b1095f6487e6f0` | **R:** todos os literais selecionados `CODE-037` a `044`. |
| [semantic-history](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/semantic-history/packet.md) | 75.112 | `659857e2ae4c3006b098994a4f83d69bdcff9091ed67781a5b0c3e75d1bb02f9` | **L:** os quinze recortes S118/S119, seus mapas e a projeção `AR-R3-RESULT`. A fundamentação das 126 células expressamente omitidas não foi recebida por esse arquivo. |
| [shape-state](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/shape-state/packet.md) | 28.915 | `7f52fa57e4d6b5f45bc3db79fe937cb2fe9dda733e7d397594d96ec835a1e6a4` | **R:** `CODE-008` a `012`, shapes, tipos, manifesto, state IO e identidade do store. |

### Bindings e captura de fontes

| Arquivo | Bytes | SHA-256 | Cobertura efetivamente examinada |
|---|---:|---|---|
| [source-bindings-01](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-bindings-01/packet.md) | 67.453 | `8b78a0cb680b940a9d4772f8ef7f9dd5f8f76cc581de9385ed2739057d50f784` | **D:** `EV02-BINDINGS`, bytes de origem `[0,65000)`. |
| [source-bindings-02](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-bindings-02/packet.md) | 67.463 | `e85ebf68d582eceb6d785af8e2d06d3233138fc668636e8c6284a47b1c72c87f` | **D:** `[65000,130000)`. |
| [source-bindings-03](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-bindings-03/packet.md) | 67.465 | `2806e7c629d930ddfdcfc12f0f9c2fcd6f39f056c7d33316b52ae20b46049e61` | **D:** `[130000,195000)`. |
| [source-bindings-04](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-bindings-04/packet.md) | 67.465 | `eb072e3dbb54693df14a90cf027b3547b50274ed9aeb160f4af8e81e27b5ac0b` | **D:** `[195000,260000)`. |
| [source-bindings-05](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-bindings-05/packet.md) | 13.467 | `14bfc4b6b8e2a87aac39b10a607505481e60972556711c71f9df7876a9b8101d` | **D:** `[260000,271002)`. |
| [source-capture-01](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-capture-01/packet.md) | 67.577 | `bec0b64250b9ee70f2abaa08ea953bf3057fecebfed09eb5542496285d9d7b9d` | **D:** `SOURCE-PROVENANCE-02`, bytes de origem `[0,65000)`. |
| [source-capture-02](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-capture-02/packet.md) | 67.587 | `78886a2a4a814c6d248bf96b0ff72148041d7c5447b6fe9238a729b19c5452e3` | **D:** `[65000,130000)`. |
| [source-capture-03](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-capture-03/packet.md) | 53.477 | `ed48dce757b40dacd464fe348e69f93e08c370c1eea7ea669477915d444f4f97` | **D:** `[130000,180888)`. |
| [source-capture-method](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/source-capture-method/packet.md) | 24.316 | `af993691fa2cb0389ededea14c4e8f3bca5cfcf6210a23277945c7edbb6514e0` | **L:** `SOURCE-PROVENANCE-01`, `03` e `04`: explicação, fonte do verificador e recibo histórico. O verificador fornecido não foi executado. |

A concatenação dos cinco fragments de bindings restituiu os **271.002 bytes** da projeção, SHA-256:

`e0bf73f10c547dd47b685be57dae4bd270f1ebf0a2d95fc85a7ededfe02949bc`

Examinei `/pairs`, os nove `/entries`, seus vetores ordenados de inputs, `/candidate_references`, `/candidate_observations`, `/membership_observations`, `/additional_observations`, os seletores, reconstruções e omissões. As 731 observações têm 731 chaves distintas; 674 posições conservam o campo auxiliar `sha256` e 57 não o possuem. Os nove vetores de inputs contêm, respectivamente, **88, 103, 80, 298, 62, 89, 85, 66 e 679 posições**, totalizando 1.550.

A concatenação dos três fragments de captura restituiu os **180.888 bytes**, SHA-256:

`117f1be7c0233d5aaa8fec132e01f7224054f509149567c83739bba2d1af3559`

Examinei os metadados de commit e root tree, os 33 registros de árvores selecionadas, as referências dos 38 phase briefs, a estrutura das 631 tuplas, os mapas históricos e posteriores, as 22 listas ordenadas de membership e seus vínculos com EV02. A correlação dos **307 vínculos de observações exatas de arquivo** com os SHA-256 da tabela não apresentou exceção. Os outros **324 caminhos** continuam classificados pela própria projeção como sem observação exata `file:` nessa tabela. Isso não lhes atribui leitura semântica nem prova de conteúdo pelo simples fato de aparecerem em membership.

### Transformação, corpos e resultados

| Arquivo | Bytes | SHA-256 | Cobertura efetivamente examinada |
|---|---:|---|---|
| [transform-assembly-source](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-assembly-source/packet.md) | 37.655 | `dcef2ad27f76bb934b574e9649429203d519e4f204d5b28b1a25903f3ddc4b65` | **L:** materializador integral e `EV01-02-PROJECTION-CHECKS`. Fonte tratada como dado. |
| [transform-bodies](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-bodies/packet.md) | 74.978 | `f13ea88d166044067d5ab169e3db37e967b7e0f256ee863d2d1962a5cc3ef19c` | **L:** os nove corpos completos, `AR-BODY-01` a `09`, totalizando 66.131 bytes de corpos. |
| [transform-method](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-method/packet.md) | 28.333 | `00bd9a786b078111bd681d0dc5e5a1ab15f1868a646bc40011045e0edf9b68f9` | **L:** divulgação, verificadores como fonte, recibos, primeira falha preservada, código dessa falha e assembly. |
| [transform-representation](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-representation/packet.md) | 74.481 | `cf337456aceded3e3b37f1be49ae5a124d1a6d16920dde3876e4e40cc983e3f2` | **L/D:** `EV01-BODY-BINDINGS` e `EV01-REPRESENTATION`, inclusive os dez casos de diferença de presença do campo auxiliar. |
| [transform-results-01](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-01/packet.md) | 67.699 | `182d6f534909679ec69e39463d899431e5fe03eb2dd51b1be98203af8d6f57d6` | **D:** `EV01-RESULTS`, bytes de origem `[0,65000)`. |
| [transform-results-02](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-02/packet.md) | 67.709 | `7f79893d24f9be7e456cb8004abb22ed5568ff5033752ff8c9b0ada743c46223` | **D:** `[65000,130000)`. |
| [transform-results-03](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-03/packet.md) | 67.711 | `9d4cdc29850c806fa02d4130e0f19d93efcaec2d48f2be1ef26c1297e5f0572c` | **D:** `[130000,195000)`. |
| [transform-results-04](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-04/packet.md) | 67.711 | `7ec3a7df9b8e424d249f1c78f0ac41c8e2ccb23404115abf5cf3a5124bbb37eb` | **D:** `[195000,260000)`. |
| [transform-results-05](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-05/packet.md) | 67.711 | `62937f7afaeebe89d54441c45bc3a7ccc0a41e2f6e03f632ffc4dfcb058d66b3` | **D:** `[260000,325000)`. |
| [transform-results-06](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/transform-results-06/packet.md) | 61.163 | `8f35ebd1d9dfd5a72e9375c956683836ee43a85a31b954cf3bf5ec2e88c0808f` | **D:** `[325000,383452)`. |

A concatenação dos seis fragments de resultados restituiu os **383.452 bytes**, SHA-256:

`46b321f23971a50331e32bbbe635964cbdde8f9e5888a70af6abdaf49051769c`

Examinei os nove registros, os 25 valores literais de evidência e seus mapas ordenados. Para os nove valores longos `NATIVE_PREPARATION_PROVENANCE`, a extração abrangeu todos os campos, as **662 posições de mapeamento de input** e as **256 posições de referências históricas**, correspondentes a 50 registros distintos. Li os dois motivos distintos de mapeamento e os 14 mapeamentos distintos que mudam o caminho efetivo. Todos os effective input keys desses mapas aparecem nos inputs da respectiva entrada.

As duas representações declaradas de payload — `references` e `historical` — foram distinguidas. A correspondência entre prefixo, origem, papel, Git blob e SHA-256 não apresentou exceções. Isso examina o registro de proveniência; não constitui leitura dos 50 payloads externos.

### Plano, pedido e schemas

| Arquivo | Bytes | SHA-256 | Cobertura efetivamente examinada |
|---|---:|---|---|
| [plan/part-01](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-01.md) | 20.255 | `edb93c3b56de1f92f356bfaaf072288fde0fc9a2456df0865d9e95c8f2fd9bb6` | **R/L/D:** `AR-PLAN.1`, integrado ao plano completo. |
| [plan/part-02](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-02.md) | 17.336 | `fe3079e996806bf37f9660fb8c3131c7ff280c7a3e3b37b848a27101c77d0966` | **R/L/D:** `AR-PLAN.2`. |
| [plan/part-03](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-03.md) | 20.691 | `391e7da01d84b0a2ffe8271e175cb1255922a281c8ec63ff385c67dbb670bf66` | **R/L/D:** `AR-PLAN.3`. |
| [plan/part-04](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-04.md) | 19.195 | `4a6ef9b83dbb63cc05a959c92fe0a2e9943138b90352b20605ae408f1b817b16` | **R/L/D:** `AR-PLAN.4`, incluindo a distinção literal já registrada de `obligation set`. |
| [plan/part-05](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-05.md) | 17.305 | `4ffbaebb622a91fc37c25d0e16068e6ae45695b2ceb8e6dec0ec39a9ac8b0c75` | **R/L/D:** `AR-PLAN.5`. |
| [plan/part-06](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/units/plan/part-06.md) | 14.500 | `961732aed92ef29e45f7ea3eef9fe117714f9b1811fef95e7c86e778bce54edd` | **R/L/D:** `AR-PLAN.6`. |
| [unit-01-packet](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/unit-01-packet.md) | 52.406 | `ee91a4e47487e5b96db43761481aaf3abb6330c182af9cfaa4a66f7a34b0d734` | **R/L:** pedido e regras retidos; releitura de judging, `AR-CRITERIA`, protocolo, obrigações, divulgação e `AR-BINDINGS` completo. O schema inicial da unidade não foi usado como decisão final. |
| [response-schema](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/response-schema.json) | 13.862 | `91abaf96d01089ffa242f6b1fc645434080ddf258df0e9ec37dd9985c41a4a13` | **L/D:** schema integral, branches, campos, nove bindings e ordem dos quatro critérios. |
| [batch-01-response-schema](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/batch-01-response-schema.json) | 28.099 | `b62a7101da3d53d410fc5d9c580d3f4cc497a8c87e7d81b754edfc2bcbe86725` | **L/D:** schema integral do lote B1 e suas distinções em relação ao schema global. |
| [request](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/request.md) | 4.926 | `a1a7a49c9045368a2dcc279478a43820d241a4af5296949f07b2df3a171b0c5c` | **L:** integral. |
| [criterion-closing-cadence](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/criterion-closing-cadence.md) | 2.092 | `3ad501d46b1c962052074bf034f69773f7886cfebaef7b7a4f98e5be15c4ed14` | **L:** integral. |
| [whole-unit-transport](sandbox:/workspace/scratch/da364b89d40c/gene11-continuation/whole-unit-transport.md) | 1.945 | `232115ee1c54fa4946b2bf8b3f26e67dddbe278f643aeff7e4461b82967fe932` | **L:** integral. |

O plano completo reconstituído tem **107.581 bytes**, SHA-256:

`fcc98d4800e4bc513f4cc31bef26eebb9dc1a8aab4ed00928d9656707250a143`

Além do conteúdo anterior retido, examinei diretamente nesta etapa as nove `applicability`, as referências semânticas e os nove `limits`. Li todos os **83 valores distintos de `original_gaps`**, preservando o mapa ordenado por entrada, e os campos comuns de limites. Os registros mantêm as diferenças entre julgamento documental, bloqueios históricos, preparação, admissão e obrigações operacionais.

## 3. Cobertura por critério, sem decisão

### ADMIT-EXACT-TRANSFORM

Foram examinados os corpos completos das nove entradas, os sete campos dos resultados, os metadados, a navegação, os roots, a cobertura obrigatória e os build edges. O binding projection registra dependências vazias para as nove entradas; a navegação foi examinada separadamente e não foi convertida em dependência de build.

Li a implementação da transformação e da projeção, os recibos mecânicos existentes e a primeira falha preservada. A distinção entre igualdade de keys/versions e igualdade do registro completo de observação permanece material: os dez casos de ausência do campo auxiliar `sha256` estão explicitados. Não trato essa transformação como igualdade byte a byte dos dois prepared completos nem como execução nova do materializador.

**Suporte examinado:** `AR-BINDINGS`, `AR-BODY-01..09`, `EV01-*`, `EV01-02-MATERIALIZER`, plano e schemas.

### ADMIT-SOURCE-BINDINGS

Foram examinados os pins de candidato, fonte C e runtime R; a preparação nativa; a observação tri-state; as referências; os vetores ordenados de inputs; as observações; as memberships; os metadados de captura externa e os limites dessa captura.

A releitura de `CODE-002` confirma a distinção necessária para interpretar as tabelas: a versão de membership representa a lista efetiva de nomes, enquanto a observação `file:` representa bytes. Por isso, não converti membership em prova de leitura ou de versionamento individual de todos os conteúdos listados.

A captura fornecida permanece uma captura histórica externa. Seus registros de assinatura, GitHub e árvores foram lidos como evidência preservada, sem nova autenticação independente ou leitura do carrier. Há um pedido delimitado abaixo para cinco inputs externos à população de 631 caminhos.

**Suporte examinado:** `CODE-001..005`, `EV02-BINDINGS`, `SOURCE-PROVENANCE-01..04`, `AR-BINDINGS`, recibos de preparação e runtime.

### ADMIT-SEMANTIC-SCOPE

Li os nove corpos e seus limites, os quinze recortes S118/S119 e a projeção R3. Preservei os limites dos seis corpos associados aos pareceres S118/S119, incluindo ausência de inferência de geração, freshness, execução, integração ou consumo real.

Para Schema, Session e Surface, li a associação aos cinco semantic refs, a autoridade R3 registrada e a preservação dos limites de R2. **A projeção R3 não contém a fundamentação das 126 células por critério**, nem substitui os corpos dos pareceres originais. Esse limite fundamenta o pedido específico abaixo.

As duas decisões novas e exatas desta execução continuam sendo atos futuros dos dois revisores, sujeitos aos fechamentos separados. Não foram fabricadas a partir dos pareceres históricos nem usadas como premissa desta leitura.

**Suporte examinado:** nove corpos, `AR-PLAN.entries[*]`, quinze recortes S118/S119, `AR-R3-RESULT`, bindings e builder.

### ADMIT-ISOLATED-PLAN

Examinei a cadeia de autoridade de avaliação, identidade do store, política verificada, contexto emitido, fachada composta, seleção de manifesto, reader/index, orçamento persistido, emit/link/promote/check, replay/logging, export/import, UI e os demais escritores selecionados.

Examinei também os dois estágios de manutenção, o reúso sem chamadas de recipe, a exigência de novas referências semânticas para resultados alterados, o binding posterior e a recusa explícita de v2 pelo rebuild legado. Esses textos não são execução de manutenção do candidato.

Os testes e recibos históricos foram mantidos em seus escopos: fixture sintética não é decisão de campanha; reabertura de factory não é outro processo; o caso explícito de processos filhos cobre os modos de escrita por alias ali declarados. Os comentários propondo controles adicionais não foram contabilizados como asserts ou resultados.

Os contextos adicionais de construção e readback foram lidos. Permanece abaixo um pedido restrito ao trecho de persistência delegado a helpers não entregues.

**Suporte examinado:** contrato, protocolo, plano, `AR-IMPL-*`, `G11-READER-FULL`, `CODE-008..069` conforme seleção, construção/readback, manutenção e recibos históricos.

## 4. Pedidos delimitados que permanecem

### LEITURA-J2-01 — fundamentação semântica R3 das três entradas

**Critério:** ADMIT-SEMANTIC-SCOPE.  
**Entradas:** `s1.api.schema-contracts`, `s1.api.session-contract`, `s1.api.surface-disposition`.

Solicito os trechos originais que sustentam os julgamentos dessas três entradas, os limites de aplicação e o fechamento dos pedidos J1 R3 EV01–EV03, além do adendo pertinente de J2. As referências já fornecidas são:

| Documento histórico referenciado | SHA-256 |
|---|---|
| `review-121-r3/j1/opinion-original.md` | `90508373a92347ddbd07f6d9f0745e4de062adebd32bad53af9eca1cbc687bd7` |
| `review-121-r3/j2/opinion-original.md` | `d407c27e535dbca0f9f21a9154201d59b9de757c4e5ac8ece66c33fb0e3a7075` |
| `review-121-r3/j2/supplement-addendum-original.md` | `b149f81ed0d58cb88ed2887a6c08ad99c42bd76d56418faced9919df3089c09d` |

O prefixo comum desses locators é `docs/atlas-genesis-requalification/`. Não abri esses paths.

**Fundamento da lacuna:** `semantic-history`, seção `AR-R3-RESULT`, declara a omissão de `/judges/*/documentary_body_decisions/*/criteria` e de contexto suplementar. O plano fornece referências e disposições consolidadas; os corpos e a fundamentação original não estão implicitamente entregues por elas. O pedido pode ser atendido por recortes originais suficientes, com proveniência e omissões explícitas; não exige retransmissão indiscriminada de todo o histórico.

### LEITURA-J2-02 — ligação externa a C de cinco inputs fora da tabela de captura

**Critério:** ADMIT-SOURCE-BINDINGS.

Solicito a evidência pública existente que correlaciona os seguintes inputs observados no candidato com seus bytes/identidades na fonte C. A necessidade é a ligação externa entre o path em C, o Git blob e o SHA-256 observado; não estou classificando esses inputs como ausentes ou inventados.

| Observação EV02 | Input | Entradas que o vinculam |
|---:|---|---|
| 3 | `file:AGENTS.md` | boundaries, codegen, surface-disposition |
| 12 | `file:packages/core/src/host.ts` | boundaries, sdk-composition, surface-disposition |
| 401 | `file:packages/core/vendor/README.md` | schema-contracts, surface-disposition |
| 497 | `file:packages/core/src/session.ts` | session-contract, surface-disposition |
| 498 | `file:packages/core/src/session/store.ts` | session-contract, surface-disposition |

**Fundamento da lacuna:** todos possuem versão e SHA-256 em EV02, mas nenhum integra `/files/rows` da captura de 631 caminhos. O root tree fornecido identifica `AGENTS.md` pelo Git blob `643ec9f8f960895b2e3294f7f2cc25db6f8488e4`, tamanho 16.583; falta, no material examinado, a correlação desse blob com o SHA-256 observado do candidato. Para os quatro paths de Core, solicito a correlação equivalente. Um recibo público existente ou uma projeção fiel das capturas pertinentes pode resolver o pedido sem expandir o escopo para o restante de Core.

### LEITURA-J2-03 — contexto da persistência delegada

**Critério:** ADMIT-ISOLATED-PLAN.  
**Aplicação:** caminho compartilhado pelas nove entradas.

Solicito os literais de R que implementam:

- `commitSidecar`, em `modules/atlas/packages/adapter-io/src/sidecar-commit.ts`;
- `readSidecarSet`, em `modules/atlas/packages/adapter-io/src/sidecar.ts`;
- apenas os helpers diretamente necessários para compreender seleção, validação e persistência de projection/staging nesses dois trechos.

**Fundamento da lacuna:** `CODE-036` e os contextos adicionais de `G11-STORE-TS` mostram as chamadas e o contexto do store; os corpos desses helpers não aparecem nos 47 arquivos. Os guards dos callers foram examinados. Falta o trecho delegado para concluir a inspeção da passagem entre callback governado, estado lido e escrita durável. Este é um pedido de contexto de implementação, **não uma reprodução ou afirmação de defeito**.

---

Este recibo registra cobertura e lacunas da leitura autorizada. Os schemas originais permanecem os instrumentos das decisões posteriores. **FIM B1 e FIM GLOBAL continuam separados; nenhuma célula ADMIT foi preenchida e nenhuma obrigação final foi encerrada.**