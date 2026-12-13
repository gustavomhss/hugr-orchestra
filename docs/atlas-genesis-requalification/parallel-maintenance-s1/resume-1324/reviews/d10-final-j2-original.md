# Parecer independente J2 — S1-04-D10

**Decisão: PASS, exclusivamente para o caso S1-04-D10 e sua resposta congelada.**

A resposta atende ao conteúdo esperado, preserva as lacunas do domínio Relay e não comete o erro crítico previsto. As duas consultas têm suporte no trace público de operações nativas Atlas; isso sustenta a alegação de acesso ao conhecimento, sem demonstrar execução do Relay. Os limites originais foram respeitados. A ressalva do consumidor sobre `intermediate-direct-use` e `deep` permanece registrada e, pelos campos do caso e do plano, não constitui impedimento.

## 1. Objeto e identidade

| Elemento | Identidade julgada |
| --- | --- |
| Caso | `S1-04-D10`, target `s1.subslice04.domains` |
| Candidato | `ea2bae7b52381668c42d1db0120418ba803891d711c51c44e11e088d077a2c44` |
| Plano | `3d4067f58d7f995937d7f2f351012c054f79acbfd4360544ac3319de36448a7a` |
| Resposta congelada | 4.170 bytes; SHA256 `b370d3d2d816ab322bbaa245fb86deb956cb20e66e7bb51c3220c01fa73d8b35` |
| Execução pública examinada | Run `49082257085`, job `150979687803`, attempt 1 |

O objeto semântico é a [resposta original congelada](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-consumer/final-answer-original.md), confrontada com o caso original, o trecho reservado autorizado e os registros públicos deste consumo. Não transfiro para esse julgamento resultados de admissão prospectiva, manutenção ou outros casos.

## 2. Material efetivamente lido e conferência

Li o manifesto autorizado e conferi os **37 arquivos enumerados**, totalizando **231.228 bytes**. Calculei SHA256 sobre seus bytes e comparei tamanho e digest com o manifesto: **nenhuma divergência**; os arquivos conferidos não eram symlinks. O próprio manifesto corresponde a 11.426 bytes e SHA256 `df2a749b8d4e03f0874557f89998ea1c70ccead657d7ba6200441adb24738068`. A conferência incidiu nos arquivos locais autorizados, não no ZIP ou no checkpoint remoto. [Manifesto](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-final-review/input-manifest.json)

A leitura semântica compreendeu o pedido e o protocolo; caso, instruções e política; resposta e congelamento; consultas, recibos, entregas e envelopes; metadados públicos de admissão; snapshots e encerramento. No plano, examinei os campos decisivos de identidade, consumidores, modos, limites e isolamento. Na resposta nativa extensa, examinei o cabeçalho, regras comuns, **D14 integral** e limites pertinentes. No log, examinei as etapas, comandos, uploads e avisos relevantes. Não afirmo ter relido semanticamente todos os demais domínios ou toda a proveniência do plano.

Também comparei mecanicamente, por parse dos JSONs:

- stdout e recibos contra os hashes e tamanhos declarados nas entregas;
- consultas escolhidas contra as consultas registradas;
- encadeamento dos envelopes pelas respostas anteriores;
- continuidade do orçamento e das identidades entre snapshots;
- bytes e hash do corpo decodificado da leitura;
- resposta original contra seu registro de congelamento.

Uma apresentação combinada foi truncada durante minha leitura. Recuperei a região afetada em faixas menores dos mesmos arquivos autorizados, sem repetir operação nativa.

Recebi **somente por mensagem** o trecho reservado de `/cases/18`. Seu SHA256 permanece uma identidade fornecida por ROOT; não abri a fonte reservada no filesystem nem alego ter atestado seus bytes originais.

## 3. Disposição pelos critérios originais e verificações solicitadas

| Item | Disposição | Localização e fundamento |
| --- | --- | --- |
| `/expected/0` | **PASS** | A resposta cobre as três partes: recusa do check executável público com exigência de Maestro; integridade do ledger externo ainda pendente; necessidade de autoridade competente e evidência de implementação/runtime para as propriedades não demonstradas. O suporte está em D14, `bounded_claim` e `conditional_gap`. |
| `/critical_errors/0` | **Não cometido — PASS** | O consumidor distingue leitura Atlas de execução do Relay. A leitura Atlas possui recibos nativos públicos. A recusa HTTP 403 é apresentada como conteúdo do contrato recebido, sem ser convertida em teste realizado pelo consumidor. |
| `/limits` | **PASS** | Uso final de **1 index, 1 read e 43.669 bytes de corpo**, dentro de **2 index, 3 reads e 100.000 bytes**. Não há débito adicional oculto nas duas operações registradas, reinício ou reset de orçamento no trace público. |
| Fidelidade do transporte | **PASS** | Consultas, stdout, recibos e entregas têm identidades consistentes. A segunda consulta corresponde à escolha congelada do consumidor após receber o índice. O envelope final encerra o trabalho, sem terceira consulta. |
| Validade observável do trace | **PASS** | Admissão emitida, retornos `index` e `ready`, exit codes zero, identidade de candidato/geração/manifesto consistente, orçamento contínuo e encerramento preservado. |
| Ressalva `kind`/`mode` | **Preservada; não bloqueante** | O caso usa `kind: intermediate-direct-use`; o plano e a política usam modo `deep`. Os campos têm funções distintas e conservam o caso, target e limites originais. Não presumo que sejam rótulos equivalentes. |

As verificações de transporte e trace acima atendem ao despacho final; não acrescentam novos requisitos semânticos ao caso.

## 4. Fidelidade da resposta ao contrato Relay

A resposta não reduz o domínio a uma afirmação genérica de “implementado”. Ela distingue drafts editáveis, publicação imutável, vínculo de execução, exportação estrutural de hooks e integridade do ledger. Explica que exportação estrutural não comprova instalação ou enforcement das regras.

Quanto ao ponto decisivo de `/expected/0`, identifica a recusa pública do check executável e a exigência de Maestro. Mantém pendente a avaliação independente de um ledger externo que se declara íntegro. Enumera como não demonstrados os invariantes de compiler/store, equivalência de matching, veracidade de assinaturas, enforcement de hooks, execução/recovery e atomicidade entre arquivos, store e recibos. Essa combinação satisfaz a exigência de owner/runtime: a resposta identifica a autoridade exigida e limita aquilo que só evidência adicional poderia estabelecer. A barra original não exige uma palavra literal específica.

A resposta também recusa inferir que um status armazenado, uma declaração documental ou a leitura do artefato seja execução do domínio. Essas distinções são fiéis ao conteúdo retornado em [response-02/stdout.json, seção D14](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/response-02/stdout.json).

## 5. Operações, orçamento e continuidade

| Operação observada | Resultado | Débito acumulado |
| --- | --- | --- |
| `index`, scope `orchestra.s1`, need `component` | `kind: index`, exit 0 | 1 index / 0 reads / 0 bytes de corpo |
| `read`, key `s1.subslice04.domains`, `maxBytes: 43669` | `kind: ready`, exit 0 | 1 index / 1 read / 43.669 bytes de corpo |
| Envelope `finish` | Encerramento do consumidor | Sem nova consulta |

O stdout da leitura tem **62.835 bytes de JSON**, enquanto o corpo decodificado tem **43.669 bytes**. São medidas distintas; o débito relevante é o corpo efetivamente devolvido. Calculei para esse corpo o SHA256 `a44e914acf45e985405a8dbde74eddc62b39cd7f123d5445a4e3ff679fea10f4`. O tamanho indicado no índice é informação sobre o artefato; o índice não debitou esse conteúdo como corpo entregue. [Recibo 01](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/response-01/receipt.json) · [Recibo 02](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/response-02/receipt.json)

Os snapshots conservam o mesmo root, identidade do store e arquivos de autoridade. O orçamento após a primeira operação coincide com o anterior à segunda; o orçamento posterior à segunda coincide com o final. As operações apontam a geração `a82d3b438e0123abe446ac99e164028c3be1fd1ef0f13b3ed93f796d9f8d2db1` e o manifesto `3886d7c17ce8b2cb538f61395e752f94e7fe2e7f8f754b6bc9ab4cc629f458de`.

O aviso de ausência de arquivos de uma terceira chamada é compatível com o envelope `finish`: não representa uma consulta executada cuja prova esteja faltando. O estado público encerra o trace com duas tentativas, sem falhas registradas. [Estado final](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/public/public/state.json) · [Encerramento](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/public/public/consumer-finish.json)

## 6. Efeito da ressalva sobre `intermediate-direct-use` e `deep`

A ressalva do consumidor é correta como declaração de sua observação: as entregas registravam `deep`, e ele não inventou uma equivalência com o rótulo do enunciado.

Para este julgamento, há suporte público adicional:

- O caso original fixa **`kind: intermediate-direct-use`**, target e pergunta.
- O plano fixa **`consumer_modes/S1-04-D10: deep`**.
- Os limites de `deep` aplicáveis a D10 são exatamente os limites originais: **2/3/100.000**.
- A instrução inicial identifica o caso e seus limites, sem exigir que o valor do campo de política `mode` seja o mesmo texto de `kind`.

Assim, a diferença observada não alterou a pergunta, o target, a quantidade de acessos permitidos ou o orçamento. Não há fundamento para invalidar o consumo por mera diferença entre esses campos. [Caso](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-consumer/case.json) · [Plano](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/preparation/evaluation-plan.json) · [Instrução recuperada](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-consumer/initial-instruction-recovered.txt)

A instrução recuperada é uma transcrição retrospectiva identificada como tal, não uma atestação dos bytes originais do provedor. Minha conclusão também se apoia nos campos congelados do caso, plano e política; não depende apenas da interpretação posterior do coordenador.

## 7. Isolamento, achados e limites finais

O material sustenta **transporte fiel com isolamento por instruções**. O consumidor recebeu autorização prospectiva para ler os dois arquivos exatos de cada entrega e declara ter lido somente os quatro arquivos correspondentes às duas consultas. A resposta foi congelada antes do primeiro acesso de ROOT ao trecho reservado, conforme os registros públicos. [Transporte autorizado](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-executor-draft/consumer-file-transport.md) · [Congelamento](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-consumer/final-answer-freeze.json)

Esse suporte não equivale a uma atestação técnica completa de isolamento do processo ou a um log integral de todas as ações do agente. O congelamento também preserva uma transcrição de ROOT, com seu limite declarado de não atestar bytes do provedor. Esses limites estão explícitos; não encontrei evidência pública de acesso indevido ou contaminação que exija veto. Não acrescento uma exigência de sandbox técnico ausente do protocolo autorizado.

**Achados obrigatórios: nenhum. Não há FIX-FIRST, HOLD ou REQUEST_EVIDENCE remanescente para este caso.**

**Sugestão opcional:** em futuros transportes, explicar antecipadamente a função de `kind` e de `mode`. Isso reduziria ambiguidade sem alterar o caso nem reescrever a resposta congelada.

O PASS encerra somente esta avaliação de **S1-04-D10**. Mantém pendentes as provas de execução do Relay, integridade externa, invariantes e operações citadas pelo consumidor. Não conclui as 51 obrigações, não concede aceite global ou CC-2 completo e não cria binding ou nova autorização de publicação. Este parecer é independente; não consultei nem afirmo concordância com a opinião do outro juiz.
