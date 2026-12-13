# Native16 — preparação de D11, D12 e D13

**Estado: AUTHORED_FOR_CI_PREPARATION_NOT_EXECUTED.** O transporte, executor e configuração estão prontos para a revisão final e execução de ROOT. Esta autoria realizou somente extração de material público, hashes, transformação de JSON, verificações de estrutura, AST e leitura do YAML como dados. Não importou o executor/helper, não executou Atlas, testes, preparação, admissão, consultas ou CI e não escreveu remotamente.

## Escopo congelado

O pacote reúne as dez entradas existentes e seis corpos documentais: Core SessionAdmission, Core SessionExecution, Core Persistence, LocalContracts L2, IntegratedImpact L3 e Maintenance L4. Os seis corpos permanecem byte-exatos. Os dez registros `NativeArtifact` anteriores são integralmente iguais, incluindo corpos, autoridade, validade, gaps, evidência, inputs, fonte, receitas, navegação e dependências. O arquivo novo permanece no diretório `genesis-stage2`, portanto os dez `body.path` anteriores continuam resolvendo para os mesmos arquivos.

- Fonte C: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`.
- Runtime R2 qualificado: `6bbb5dfb61d003b88ae5414a37605b442e95ece9`.
- Material público recuperado no HEAD: `6516843f0e53c18f2eef169c2317c95e597aedb4`. Esse pin identifica a proveniência; não é um lease para publicação. ROOT controla a branch a partir do HEAD corrente.
- Casos novos: somente `S1-04-D11`, `S1-04-D12` e `S1-04-D13`, todos `routine`, com **2 index, 3 reads e 30000 bytes de corpo por consumidor**.
- Todas as 51 obrigações anteriores são preservadas. O `contract` e `protocol_ref` do transporte são iguais aos anteriores. A preparação nativa adiciona seu critério `runtime-import-binding`, como no predecessor.
- D10 e controles de manutenção não são solicitados novamente. A preparação não atribui geração nem cria decisões, políticas, descriptor, projection, budget ou target.

Os roots atuais de ownership/entry/operational permanecem. Os hooks explícitos do pacote novo são `component → LocalContracts`, `flow → IntegratedImpact` e `maintenance → Maintenance`. A ordem mantém os dez predecessores, os três Core e então L2/L3/L4. Todos os links de build e navegação permanecem dentro das 16 entradas.

## Arquivos para publicação

Prefixo de destino dos auxiliares:

`docs/atlas-genesis-requalification/parallel-maintenance-s1/resume-1324/native16-preparation/`

| Arquivo local | Destino relativo ao prefixo |
|---|---|
| `native16-public-inputs.zip` | `native16-public-inputs.zip` |
| `input-manifest.json` | `input-manifest.json` |
| `static-transformation-checks.json` | `static-transformation-checks.json` |
| `local-static-checks.json` | `local-static-checks.json` |
| `README.md` | `README.md` |
| `ci/prepare-native16.py` | `ci/prepare-native16.py` |
| `ci/expected-inputs.json` | `ci/expected-inputs.json` |
| `ci/config.json` | `ci/config.json` |
| `ci/config.sha256` | `ci/config.sha256` |

Publicar `workflow.template.yml` como **`.github/workflows/genesis-native16-prepare.yml`**. O trigger é somente push na branch **`genesis-native16-1324`**, com permissões `contents: read` e `actions: read`, tentativa 1, concorrência sem cancelamento automático e prazo total de 30 minutos. `runner.temp` aparece no ambiente do step e nos paths de upload; não aparece em `env` do job.

`delivery-manifest.json` relaciona os hashes e destinos de todos esses arquivos. A árvore `payload/` é a versão descompactada para inspeção. `reference/` preserva fontes e trabalho de autoria; não precisa ser publicada nem executada. A única execução local de Python de montagem em `reference/` manipulou arquivos públicos como dados.

O helper reutilizado continua no caminho existente:

`docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-next/ci/prepare-only.py`

Sua identidade exigida é **40800 bytes**, SHA256 **`1117b83edabe3ecd4dab4c02c56eef5ff35df0a064cd4ebf92b81fe26054fc1a`**. O executor verifica esse hash antes de carregar as funções genéricas e impede escrita de bytecode. Não chama `run` ou `main` do helper antigo e não altera configurações históricas.

## Identidades principais

| Item | Bytes | SHA256 |
|---|---:|---|
| ZIP público | 682010 | `038b7c86c0203c296b5423025aa99836c363f3d9ed3127f62212e27205b7dc33` |
| Transporte de 16 entradas | 1633497 | `d0d9ddc7b47857b624d9783dc0ce33145eb277bfa4ea931a96557a41d952f760` |
| Executor | 34217 | `44ef5ec1108951223510f58439544205afba1c418194b7927f075ecc33597895` |
| Configuração | 8157 | `5dce342b2c94e34d48e9c18ba4cac0aa60d729806b0768e92f8b2c2da4e1629e` |
| Entradas esperadas | 10406 | `23fe2df13860c2c8940367fb0ad64c840598ab228bac455987b851be7f06ef0c` |

O ZIP tem **83 arquivos regulares**, 2.909.439 bytes descompactados. Ele contém os seis corpos, 17 fontes C faltantes (236255 bytes), metadados/receitas/reconciliações/gaps, evidência documental concluída, o transporte e o plano público de casos. Os quatro arquivos normativos que só existiam no baseline antigo foram recuperados byte-exatos do artefato público; sua presença preserva proveniência e não solicita novamente os controles antigos.

Nenhum dos 83 paths substitui um arquivo do inventário público da semente. As novas fontes e evidências ficam fora dos 22 prefixes de membership anteriores. As 17 fontes correspondem às capturas públicas C; outras quatro fontes Core e `AGENTS.md` já estão na semente e serão verificadas antes da preparação. O runtime R2 mantém seu teto de arquivo de input de 2 MiB; todos os inputs acrescentados cabem nele. O limite de corpo do consumidor permanece 30000 bytes.

## O que o executor fará no CI

1. Verificar hashes de configuração, executor, helper, ZIP, manifesto e cada arquivo público. Recusar traversal, duplicação de membro, symlink, entradas especiais, criptografia e qualquer arquivo além do inventário exato.
2. Restaurar o runtime qualificado `16655876232`, conferir os quatro arquivos da release, metadata, versões Node/Bun e a identidade real antes da preparação. Não compilar nem alterar o runtime.
3. Validar os recibos públicos da preparação original `49067655665` e restaurar **somente `source/`** do artefato CAS-only `16657025966`. Conferir o inventário público não-CAS integral, `.atlas` contendo apenas CAS, Git autocontido e HEAD C. Não restaurar o baseline antigo ou qualquer estado admitido.
4. Aplicar o overlay público, aceitando eventual arquivo já existente somente se seus bytes coincidirem. Produzir V1 nativo uma única vez na raiz nova `/tmp/genesis-native16-1324cbe454b9/source`.
5. Comparar as dez entradas V1 reais com o V1 anterior em **artifact, inputs, dependencies e inputs_id**, sem apenas comparar os corpos. Qualquer diferença encerra a tentativa, preservando outputs. Conferir os 16 conjuntos declarados de inputs e o contrato original de 51 critérios.
6. Copiar a materialização CAS-only para a raiz disjunta `/tmp/genesis-native16-1324cbe454b9/baseline`. Instanciar obrigações e plano usando o V1 efetivamente retornado, snapshots exatos de implementação, três consumidores `routine` e lista vazia de operações de manutenção. Preservar os refs normativos/oracle originais.
7. Produzir V2 nativo uma única vez. Conferir runtime, origem V1, todas as 16 entradas e o conjunto exato de observações. Parar antes de qualquer admissão, geração, consulta ou controle.
8. Verificar novamente a identidade do runtime e exportar recibos/stdout/stderr completos. Exportar estado e inventário privados mesmo em falha, distinguindo uma preparação completa de estado incompleto preservado. Não apagar diretórios, repetir operações ou resetar orçamento.

Os únicos comandos de produto previstos são duas preparações e as leituras de identidade do runtime já utilizadas no precedente. Os tokens GitHub ficam no processo Python de download; não entram no ambiente dos subprocessos. `ATLAS_RATIFY_TOKEN` não é encaminhado. Downloads usam token apenas na API GitHub, sem encaminhá-lo ao armazenamento assinado.

O workflow produz `genesis-native16-public-<run>-<attempt>` e `genesis-native16-private-<run>-<attempt>`. O público contém prepared/plan/obligations, comparações, recibos e 11 arquivos explicitamente permitidos. O privado contém CAS/source e traces de falha. O target permanece ausente.

## Proveniência e limites da revisão

Os campos semânticos dos seis registros descrevem a liberação documental existente e preservam suas limitações. As decisões nativas para os tuples futuros ainda não existem. Os pareceres documentais concluídos foram transportados por bytes/hash e não foram reavaliados pelo montador.

No L4, `producer_response_ref` identifica o **output real `body-maintenance-r1.md`**, 15964 bytes, SHA256 `05ea1ceb9843d7892c76255cb268728d5e042a18f5209b75a3796a9e01226537`, nomeado pela receita de `/root/s1_next`. Ele não é apresentado como transcrição de chat ou atestação de provedor. O pedido, receita, recibo mecânico e resposta histórica original permanecem separadamente atribuídos. A transposição está destacada no transporte, no plano de avaliação, na proveniência e no futuro review-packet.

O ZIP contém pareceres documentais antigos necessários à proveniência nativa. Ele **não deve ser adotado automaticamente como allowlist de uma revisão cega**. ROOT fará a curadoria e preservará a independência dos juízes. O export de preparação não inclui corpos de pareceres na allowlist de documentos.

Nenhum corpo de oracle, `source-reserved.json`, custody reservado ou estado privado foi aberto durante esta autoria. A semente original preserva esses bytes sob custódia de ROOT. O executor verifica referências por hash e o runtime realiza seu I/O nativo no CI; nenhum payload reservado entra no ZIP público ou na lista de exportação pública.

ROOT informou, por consulta de metadata, que a semente e o runtime ainda estão disponíveis e expiram em **27/12/2026**. O executor exige seus hashes fixados e encerra em erro se o download ou a identidade falhar; não implementa fallback que contorne acesso ou substitua material.

## Verificação realizada e pendências

As verificações locais constam de `static-transformation-checks.json` e `local-static-checks.json`: preservação integral das dez especificações, seis corpos, fontes, gaps, DAG, navegação, refs materializadas, 51 IDs, três casos, AST, hashes e YAML. ROOT também conferiu o ZIP, seu inventário, o transporte e o executor independentemente, sem operação nativa.

Foram lidos `AGENTS.md` raiz e `guardrail-usage` no pin público; os caminhos pertinentes de `AGENTS.md` sob docs e `.github/workflows` não existiam no pin consultado. Não foi adicionado waiver. **Guard CI e execução nativa real permanecem pendentes de ROOT.** Esta entrega não reivindica que V1/V2 novos já existam.

Após um CI real íntegro, o próximo gate existente é a dupla de bindings exatos para 16 × 4 critérios por juiz, seguida da alocação de geração/policies/ratificação de ROOT. Nenhum voto, ID nativo futuro, resultado de leitura ou conclusão de campanha foi preenchido antecipadamente.
