# Parecer original J2 — admissão isolada do target de manutenção

**Decisão: PASS nas 40 células deste julgamento independente.** O candidato exato pode receber este voto de admissão isolada. A admissão executada, o segundo voto, o binding, a ratificação e as duas leituras futuras continuam sujeitos aos respectivos atos e evidências.

O resultado decorre da comparação do target, de seus novos contratos, inputs, plano e políticas. **Não transfiro para ele a admissão do baseline nem o resultado dos controles.**

## 1. Resposta estruturada — 40 células

```json
{
  "reviewer": "/root/resume_j2",
  "purpose": "isolated-evaluation-admission",
  "candidate_id": "e840992d0f6262721a20c49c26fed91414670422feb9c292f019fd837ea92912",
  "verdict": "PASS",
  "entries": [
    {
      "key": "s1.api.boundaries",
      "contract": "d7f44c49a4440010568346672f1f0a6b84d9f48785102e566ea0763677e7451c",
      "result": "d4dccaaa5054fe6fd867a98a938fa305e131d4f96ef771800adc2b08e4e07a78",
      "inputs": "69d129fba9cc90542d94d9d17d322642a67a81ba24d42d925a16085e44288e12",
      "criteria": [
        {"id": "ADMIT-EXACT-TRANSFORM", "verdict": "PASS"},
        {"id": "ADMIT-SOURCE-BINDINGS", "verdict": "PASS"},
        {"id": "ADMIT-SEMANTIC-SCOPE", "verdict": "PASS"},
        {"id": "ADMIT-ISOLATED-PLAN", "verdict": "PASS"}
      ]
    },
    {
      "key": "s1.api.client-projection",
      "contract": "d7f44c49a4440010568346672f1f0a6b84d9f48785102e566ea0763677e7451c",
      "result": "22698c411e2f200afe3a20efe6ad8b06eda8d0389beae031437d77bc67572866",
      "inputs": "bc9a235638ece7de14b2ed8e01fee076c8797aa3c73d1464ba073417aafc4304",
      "criteria": [
        {"id": "ADMIT-EXACT-TRANSFORM", "verdict": "PASS"},
        {"id": "ADMIT-SOURCE-BINDINGS", "verdict": "PASS"},
        {"id": "ADMIT-SEMANTIC-SCOPE", "verdict": "PASS"},
        {"id": "ADMIT-ISOLATED-PLAN", "verdict": "PASS"}
      ]
    },
    {
      "key": "s1.api.codegen",
      "contract": "d7f44c49a4440010568346672f1f0a6b84d9f48785102e566ea0763677e7451c",
      "result": "d48a5ddc285ae8d8cefddc1b1fc34bdff81198b94b793605c08a8254f232cb06",
      "inputs": "5d21028780736efa53c81f506ff9ef8005a603118035e2c97d0324d5a1a368e2",
      "criteria": [
        {"id": "ADMIT-EXACT-TRANSFORM", "verdict": "PASS"},
        {"id": "ADMIT-SOURCE-BINDINGS", "verdict": "PASS"},
        {"id": "ADMIT-SEMANTIC-SCOPE", "verdict": "PASS"},
        {"id": "ADMIT-ISOLATED-PLAN", "verdict": "PASS"}
      ]
    },
    {
      "key": "s1.api.schema-contracts",
      "contract": "d7f44c49a4440010568346672f1f0a6b84d9f48785102e566ea0763677e7451c",
      "result": "ad5ddb559877223169335a88b5fa1efe00660da2bb98c35b64e2c6b9e1f2d1a8",
      "inputs": "55c17a0004ab5b1ff0ec1f3871e03c2831f74f4067be450f1f692e95ea074c91",
      "criteria": [
        {"id": "ADMIT-EXACT-TRANSFORM", "verdict": "PASS"},
        {"id": "ADMIT-SOURCE-BINDINGS", "verdict": "PASS"},
        {"id": "ADMIT-SEMANTIC-SCOPE", "verdict": "PASS"},
        {"id": "ADMIT-ISOLATED-PLAN", "verdict": "PASS"}
      ]
    },
    {
      "key": "s1.api.sdk-composition",
      "contract": "d7f44c49a4440010568346672f1f0a6b84d9f48785102e566ea0763677e7451c",
      "result": "d60b57ef6a6dc2905083f2b68d15c7bf7df21391313e5ef03e40ef42c33305f9",
      "inputs": "f149396782863439e418ea1274275c51bd0003cbf32ba151c465ffec5438fc10",
      "criteria": [
        {"id": "ADMIT-EXACT-TRANSFORM", "verdict": "PASS"},
        {"id": "ADMIT-SOURCE-BINDINGS", "verdict": "PASS"},
        {"id": "ADMIT-SEMANTIC-SCOPE", "verdict": "PASS"},
        {"id": "ADMIT-ISOLATED-PLAN", "verdict": "PASS"}
      ]
    },
    {
      "key": "s1.api.server-edge",
      "contract": "d7f44c49a4440010568346672f1f0a6b84d9f48785102e566ea0763677e7451c",
      "result": "c5838c48330c76ddc5bf046332f11ae78e1f600589b3a2d135e9fea81a3275c8",
      "inputs": "9e573a0f0276d89bef565e1836427a64d9b7e2960d0263bf889e1f0cce1ce30b",
      "criteria": [
        {"id": "ADMIT-EXACT-TRANSFORM", "verdict": "PASS"},
        {"id": "ADMIT-SOURCE-BINDINGS", "verdict": "PASS"},
        {"id": "ADMIT-SEMANTIC-SCOPE", "verdict": "PASS"},
        {"id": "ADMIT-ISOLATED-PLAN", "verdict": "PASS"}
      ]
    },
    {
      "key": "s1.api.session-contract",
      "contract": "d7f44c49a4440010568346672f1f0a6b84d9f48785102e566ea0763677e7451c",
      "result": "9691e922e1ffa0833b475ca518fe9c0d436d6edd67afd127ecfbb69277110c65",
      "inputs": "e4ce8cab8a543e737278dc989015ade40d576f36c92bf125ea6a8ff6fcf302af",
      "criteria": [
        {"id": "ADMIT-EXACT-TRANSFORM", "verdict": "PASS"},
        {"id": "ADMIT-SOURCE-BINDINGS", "verdict": "PASS"},
        {"id": "ADMIT-SEMANTIC-SCOPE", "verdict": "PASS"},
        {"id": "ADMIT-ISOLATED-PLAN", "verdict": "PASS"}
      ]
    },
    {
      "key": "s1.api.stream-contract",
      "contract": "d7f44c49a4440010568346672f1f0a6b84d9f48785102e566ea0763677e7451c",
      "result": "8ed1ded434810323493c13a74ce990cceacd44028b356c79340af701f7927951",
      "inputs": "d857d37f2bf97a25e4d1322a524798d59f22e67c2ad047797072fad421726857",
      "criteria": [
        {"id": "ADMIT-EXACT-TRANSFORM", "verdict": "PASS"},
        {"id": "ADMIT-SOURCE-BINDINGS", "verdict": "PASS"},
        {"id": "ADMIT-SEMANTIC-SCOPE", "verdict": "PASS"},
        {"id": "ADMIT-ISOLATED-PLAN", "verdict": "PASS"}
      ]
    },
    {
      "key": "s1.api.surface-disposition",
      "contract": "d7f44c49a4440010568346672f1f0a6b84d9f48785102e566ea0763677e7451c",
      "result": "83c091d16504aa7812696f64d417d707402fe9f93f1d26e13bdb001b923caf3b",
      "inputs": "de435d4af7b37a1e2790f0342edf67801c58abc01f9ac3953cf1abcd79f38418",
      "criteria": [
        {"id": "ADMIT-EXACT-TRANSFORM", "verdict": "PASS"},
        {"id": "ADMIT-SOURCE-BINDINGS", "verdict": "PASS"},
        {"id": "ADMIT-SEMANTIC-SCOPE", "verdict": "PASS"},
        {"id": "ADMIT-ISOLATED-PLAN", "verdict": "PASS"}
      ]
    },
    {
      "key": "s1.subslice04.domains",
      "contract": "d7f44c49a4440010568346672f1f0a6b84d9f48785102e566ea0763677e7451c",
      "result": "3075381ee49660f8d306aed3f651aac1df5220d7f172103ca2301ab4f6a487b9",
      "inputs": "f81064725fdf1af5a87aed79fdb53280bc0642709e43f1c615f7643413870145",
      "criteria": [
        {"id": "ADMIT-EXACT-TRANSFORM", "verdict": "PASS"},
        {"id": "ADMIT-SOURCE-BINDINGS", "verdict": "PASS"},
        {"id": "ADMIT-SEMANTIC-SCOPE", "verdict": "PASS"},
        {"id": "ADMIT-ISOLATED-PLAN", "verdict": "PASS"}
      ]
    }
  ],
  "findings": [],
  "scope_statement": "PASS exclusivamente deste julgamento independente de admissão isolada do target e840992d0f6262721a20c49c26fed91414670422feb9c292f019fd837ea92912, plano ec3b9ed6c2452f653a5fed37ab028d8745ff4360645eab1e9e7a52bd31cfbe68, geração 0e26bac9173d59ae55c4ff7a1ad922bffe1ba91640853210f7f514e0d0783427 e obligation set 67a61fcb3816b1d8e75ba5c07def05b4db58ce2d90924ce66ddbb6f9520b0c4c. Não constitui segundo voto presumido, binding, ratificação, admissão executada, leitura do target, reinício durável, concorrência, manutenção completa, cumprimento das 51 obrigações finais ou aceite global. As duas leituras MAINT-TARGET permanecem expectativas condicionais. O M5 original permanece NOT_MET_RECONCILIATION_REQUIRED."
}
```

## 2. Identidade e alcance da conferência

Conferi o [manifesto do pacote](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-admission-review/manifest.json): **3.863 bytes**, SHA-256 `46804c5a67e19535b0c6e71c1a90fccdd9ebfb102b5067789fab8f8fc2a5827f`. Os **20 arquivos listados, totalizando 240.478 bytes**, conferiram em tamanho e SHA-256.

Li o [pedido J2](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-admission-review/evaluation-admission-target-01/J2-request.md), de **4.272 bytes**, SHA-256 `4ccaddaae3b2e5907fbfcd655f6c13f7bfc3319229b829399cb02eefbb624c21`, e conferi as três allowlists externas. As **84 referências diretas do catálogo**, totalizando **10.426.532 bytes**, corresponderam aos arquivos públicos permitidos e aos hashes declarados.

A leitura semântica concentrou-se no delta, no plano e nas políticas do target, nos registros de controles e nos caminhos nativos de preparação/admissão. Reutilizei a leitura anterior dos dez corpos e do suporte de isolamento R2, cuja identidade permanece igual. Os pareceres históricos continuam evidência atribuída; não consultei opinião atual do par.

Essas conferências identificam o material. A decisão semântica está fundamentada abaixo.

## 3. ADMIT-EXACT-TRANSFORM

Reproduzi em memória as **20 substituições** de `candidate-delta.json` e comparei a reconstrução com o objeto inteiro de `controls/target-prepared.json`: igualdade integral, incluindo ordem dos arrays. Também expandi e comparei o plano, o target update e os vinte registros de controle — **22 views completos** — com seus originais. As três reutilizações de objetos embutidos e as 25 substituições de strings longas conservaram os valores literais. [Evidência: [candidate-delta.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-admission-review/candidate-delta.json), [deduplication-map.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-admission-review/deduplication-map.json).]

A comparação direta confirmou:

- Dez artefatos preparados idênticos ao baseline, com os mesmos result IDs, metadados e navegação.
- Dez conjuntos de dependências e de `semanticEvidence` preservados.
- Contrato novo em todas as entradas.
- Inputs alterados somente em **Boundaries, SDK e Surface**.
- Dez tuplas do template correspondentes exatamente ao preparado nativo do target.

Domains conserva suas dependências de Server, Stream e SDK. Sua inclusão no conjunto afetado é coerente com a dependência de SDK; a preservação do resultado de SDK permite conservar o resultado e os inputs de Domains sem executar sua receita. O registro M1 contém exatamente as três chamadas de receitas fixas — Boundaries, SDK e Surface — e nenhum pedido de evidência semântica nova. [Evidência: `target-plan-cas.json`, `/affected`, `/calls`, `/recipes`; controle `07-MEMBERSHIP2-M1-identity-preservation.json`.]

Não substituí o algoritmo nativo de CAS por um hash de transporte. Os IDs nativos foram vinculados aos outputs e à proveniência pública selecionada.

## 4. ADMIT-SOURCE-BINDINGS

Comparei os bytes completos dos dois README: o target é exatamente o baseline acrescido de **um LF**, passando de **5.114 para 5.115 bytes**. O acréscimo está depois do fechamento do contrato do módulo; não altera instrução, declaração ou exemplo do documento. A releitura do corpo SDK confirma que esse delta não modifica os claims documentais reutilizados. [Evidência: [baseline-README.md](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/native/baseline-README.md), [target-README.md](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-review-inputs/native/target-README.md).]

As **1.110 chaves de observação** são preservadas. A única versão capturada diferente é:

| Input | Baseline | Target |
| --- | --- | --- |
| `file:packages/sdk-next/README.md` | `b3fa552222a5ab90fe1abfbb75ca78e87f70db8707c6fe30917795cb08bd986a` | `1ae451d2fb8d112a3650b9f6c79ae6014f82bead27db4e74b4fc51520d83f94b` |

A ordenação mudou e os **1.027 campos diagnósticos `sha256`** das observações anteriores foram retirados. Isso está explicitamente representado na reconstrução; não desapareceu nenhuma chave ou versão relevante. Todos os inputs das dez entradas correspondem às observações do target. As declarações e listas obrigatórias das receitas correspondem às chaves do baseline, e suas versões coincidem com as capturadas. [Evidência: [mechanical-comparison.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-admission-review/mechanical-comparison.json); `target-prepared.json`, `/candidate/observations` e `/candidate/entries`; `target-plan-cas.json`, `/recipes` e `/observations`.]

O mapa completo de identidade do runtime, com **1.172 entradas**, permanece igual ao baseline qualificado. O caminho de admissão do target verifica identidade, plano, linhagem, metadados e versões atuais por `ownershipInput`, recusando drift antes de concluir a admissão. Essa é uma condição a ser executada novamente no ato nativo; não afirmo tê-la executado nesta revisão. [Evidência: [genesis-evaluation.ts](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/runtime/implementation/modules/atlas/packages/adapter-io/src/genesis-evaluation.ts), função `admitEvaluationRebuildTarget`.]

## 5. ADMIT-SEMANTIC-SCOPE

Conferi, para cada entrada, a correspondência entre os `semantic_refs` do plano original, as referências preservadas no candidato e os IDs de `semanticEvidence`. Todos correspondem; Surface mantém suas cinco referências, e as demais entradas mantêm duas cada.

| Entrada | Aplicabilidade ao target |
| --- | --- |
| Boundaries | O LF não modifica a orientação de composição ou a fronteira Client/Core/Server; inputs recebem vínculo novo. |
| Client projection | Resultado e inputs preservados; paridade, geração e comportamento browser continuam com seus limites. |
| Codegen | Resultado e inputs preservados; autoridade de geração não se transforma em geração executada. |
| Schema contracts | Resultado e inputs preservados; normas de optional/defaults não passam a certificar codecs ou conformidade universal. |
| SDK composition | O README conserva seu conteúdo; observações estáticas e limites de lifecycle/custódia permanecem. |
| Server edge | Resultado e inputs preservados; implementação delegada, autorização completa e execução permanecem delimitadas. |
| Session contract | Resultado e inputs preservados; claims targeted e obrigações de callers/lifecycle não são ampliados. |
| Stream contract | Resultado e inputs preservados; entrega, desconexão e transporte real não recebem prova adicional. |
| Surface disposition | O LF não altera o inventário documental; limites históricos de processo e população permanecem. |
| Domains | Resultado e dependências preservados; os 24 gaps condicionais e demais limites continuam aplicáveis. |

Essa conclusão usa o delta semântico concreto e a evidência anteriormente examinada. Igualdade de IDs, sozinha, não seria suficiente para admitir uma alteração de conteúdo, autoridade, validade ou gaps. Aqui, o novo plano e os novos contratos recebem **este julgamento próprio**, sem reclassificar os pareceres históricos. [Evidência: [evaluation-plan.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/preparation/evaluation-plan.json), `/entries/0` a `/entries/9`; `target-prepared.json`, `/candidate/entries`.]

## 6. ADMIT-ISOLATED-PLAN

O plano do target conserva os consumidores, modos, limites e obrigações de manutenção do plano original. Vincula uma nova geração e o root isolado `/tmp/genesis-membership-v2-1324cbe454b9/target` à linhagem do baseline e ao mesmo obligation set. Não autoriza reset, promoção automática ou ativação produtiva. [Evidência: [target-plan-view.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-admission-review/target-plan-view.json), valor integral conferido contra `native/target-plan-cas.json`.]

As políticas concretas são distintas e correspondem ao target:

- A política de admissão concede somente `admit`, com `consumer: null`.
- A política de leitura concede somente `read`, para `MAINT-TARGET` em modo `deep`.
- A consulta seleciona somente `s1.subslice04.domains`, no scope correto, com `maxBytes: 100000`.

O runtime verifica root/device/inode, identidade de plano/candidato/geração, operação permitida, consumidor e orçamento. O vínculo de isolamento nos caminhos de composição, handler, writer, replay e exportação permanece o R2 já examinado, sem mudança de identidade. O caminho de target exige store sem projeção e passa pelo validador de duas decisões novas, pelo teste de leitura das entradas e pelos gates de emissão. [Evidência: [ownership-evaluation-policy.ts](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/runtime/implementation/modules/atlas/packages/adapter-io/src/ownership-evaluation-policy.ts), `loadEvaluationAccess` e `initializeEvaluationStore`; [genesis-evaluation-binding.ts](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/membership-review/runtime/implementation/modules/atlas/packages/adapter-io/src/genesis-evaluation-binding.ts); suplemento de isolamento 01 preservado.]

Os registros do run `49072942680` sustentam a admissão e os controles **do baseline**. Li as respostas concretas, incluindo recusas por dependência omitida, input não declarado, symlink, fonte incompatível, geração inválida e corrupção compartilhada. M6 registra no target apenas `cas`, com admissão e finalização não executadas. Os vinte campos `met: true` permanecem observações desses controles, sem substituírem este voto. [Evidência: [control-observations.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-admission-review/control-observations.json), registros 1–20.]

A soma dos oito ledgers conferiu: **16 reads cobrados, um index e 121.968 bytes**, diante das 17 tentativas registradas. As duas leituras propostas do target permanecem condicionais: se ambas entregarem o corpo completo, os totais esperados serão 43.669 e 87.338 bytes. PIDs, respostas, manifesto admitido e ledgers futuros ainda precisam vir da execução. [Evidência: [actual-run-evidence.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-admission-review/actual-run-evidence.json); [prospective-two-reads.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/target-admission-review/prospective-two-reads.json).]

## 7. Achados e limites finais

**Não há achado obrigatório aberto nem sugestão opcional condicionando este PASS.**

O M5 original permanece **`NOT_MET_RECONCILIATION_REQUIRED`**. Os controles sucessores não apagam seus resultados, e as 51 obrigações finais permanecem nos gates próprios. Este parecer não certifica concorrência, recuperação após interrupção, migração, D10, manutenção completa ou aceite global.

Não executei produto ou testes, não usei rede, não abri `private.zip`, `coordinator-records`, oracle ou estado adicional, não consultei opinião atual do par e não li LLM L2. Não gravei resposta em arquivo, não criei binding e não ratifiquei operação. Este é meu texto original completo para preservação pelo ROOT.
