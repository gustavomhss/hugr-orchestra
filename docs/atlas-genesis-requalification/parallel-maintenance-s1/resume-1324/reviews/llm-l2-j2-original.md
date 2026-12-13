# Parecer original J2 — LLM Contracts L2 R1

**Decisão: PASS documental para `s1.subslice05.llm-contracts.l2`, no corpo exato identificado abaixo.** A síntese preserva os contratos e limites dos três predecessores, sustenta a conversão de falhas de ferramenta e mantém a sequência do runner no alcance histórico. **CC-2 passa quanto à contribuição documental local; o fechamento superior permanece em HOLD.**

Este é um julgamento próprio do L2. Não decorre do voto anterior sobre o target de manutenção nem concede admissão operacional.

## 1. Identidades e material efetivamente lido

| Objeto | Bytes informados | SHA-256 informado |
| --- | ---: | --- |
| **L2 R1 julgado** — `s1.subslice05.llm-contracts.l2` | **10.335** | `c83b2e2284538408374be422af5adac6fab61945d3d6d77b02ae3d3a57364ee6` |
| P1 — `s1.runtime.llm_turns.l1` | 4.071 | `6efa37405e10f8d232b60a34e8272fb70d7046e95609c2bddf0a028bd908a8cf` |
| P2 — `s1.runtime.llm_providers.l1` | 5.100 | `91863411fe45db63875ee1986f2250898017a92af9a025afb8c521f1b3a88010` |
| C1 — `s1.core.session-execution` | 5.963 | `7aa097d4de37d20d1361b9566ebddd0b3e1b124b5c539653c944e7b7dbf478c2` |

Li as **quatro partes de mensagem**, incluindo o corpo completo, manifesto de dependências, critérios, patch novo, registro dos três patches anteriores, 16 holds, 12 gaps, excertos dos inferiores e suporte das duas folhas. Não identifiquei parte faltante ou truncamento que impeça a decisão.

O pacote foi informado como **39.169 bytes**, SHA-256 `754df79b2e2396461a0d8e4b987278a723fc386a06b12f99c3e989041b1f2778`. **Não medi bytes, calculei hashes ou reproduzi patches nesta onda.** As identidades e conferências mecânicas permanecem atribuídas ao pacote/ROOT, sem atestação própria do transporte.

A avaliação preserva H `1cde2ff7a71bcf7aecb5d030917b577165135d38`, comparação C `96f273df8a5896e6aef0343b60d5a424ba5e2f66` e protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`. Os hashes históricos P1/P2/C1, internos à seção de proveniência do corpo, continuam históricos; o manifesto distingue os três inputs correntes liberados.

## 2. Fundamentação

### A reconciliação de autoridade é delimitada

O patch novo substitui a pendência documental geral dos predecessores pela liberação independente dos três inputs, mantendo o próprio L2 candidato ao julgamento. Esse ajuste é compatível com a disposição de ROOT e com os corpos recebidos. Não altera contratos, fonte, dependências ou resultados de execução. [Evidência: `new-patch.md`; `dependency-manifest.md`; abertura do corpo.]

Avaliei também os deltas derivados já presentes, e não somente a cláusula nova. Eles permanecem fiéis aos inferiores: completion por consumo, admissão e schema delegado em P1; mudanças de classificação e transporte em P2; opções de execução e comparação targeted em C1. Os rótulos “não admitido” qualificam a síntese candidata sob o enquadramento da abertura. A liberação dos inferiores não é usada como aprovação automática da composição.

### A distinção entre turno, settlement e continuação é sustentada

A sequência descreve construção do request, compilação/preparação, execução de um provider turn, seleção de calls locais, settlement e decisão externa de continuação. Ela conserva a responsabilidade do chamador por seleção e autorização, inclusive porque `ToolRuntime.dispatch` não consulta `providerExecuted`. [Evidência: corpo, “Sequência e contratos”; P1; S2 integral.]

O delta distingue corretamente o contrato de completion do stream em C da descrição histórica de `generate`. Também exige evidência própria para o schema compartilhado e para a composição alterada. Assim, a identidade das folhas não é usada para certificar callers ou consumidores atuais. [Evidência: primeiro delta do corpo; comparação C de P1.]

A ordem do runner — publicação da call, início do settlement e espera dos settlements antes da continuação — permanece explicitamente **histórica**. O corpo não a transporta para C enquanto S1-R-0988 e a integração dos consumidores estiverem targeted. `ExecutionHost` continua uma fronteira própria. [Evidência: primeiro delta, passo 6, excerto C1 e holds `8e5e3c235e28278e`/`ff0f23fdd9744136`.]

### O suporte literal resolve a conversão de falhas

C02 mostra `_decode` derivado de `Schema.decodeUnknownEffect` e `_encode` de `Schema.encodeEffect`; para ferramentas dinâmicas, mostra `Schema.Unknown` e operações identidade.

S2 integral demonstra o encadeamento decisivo:

- Falhas de decode ou encode são convertidas em `ToolFailure`.
- `dispatch` captura especificamente essa tag e produz settlement de erro.
- O helper `result` projeta um settlement de erro em **`tool-error` seguido de `tool-result`**.
- Nome desconhecido e handler ausente também passam pela construção de resultado de erro.
- O caminho de sucesso devolve o evento de resultado e a projeção disponível.

A síntese usa esses fatos para orientar a investigação de codec/handler sem atribuir automaticamente a falha ao provider. Não afirma que essas conversões iniciem outro turno ou comprovem execução, permissão ou persistência. [Evidência: `direct-source-support.md`, C02 e S2; parágrafo após a sequência.]

### Provider e transporte mantêm seus limites

O texto conserva a separação entre facade, protocolo, endpoint, autenticação e transporte. Overlay, ordem de autenticação, classes de retry e truncamento de erro têm suporte herdado de P2. O delta anteposto impede tratar defaults históricos ou rotas documentadas como garantias atuais. [Evidência: “Mudar provider sem deslocar responsabilidade”; excertos P2.]

A orientação de impacto é acionável: mudanças de settlement começam nas folhas/P1; o vínculo com registry, persistência e continuação exige Core; alterações de rota passam por P2 e pelos encoders/transporte pertinentes. Navegação não é convertida automaticamente em dependência de build. [Evidência: “Impacto, reúso e decisão”.]

## 3. Matriz dos 21 critérios

**PASS** significa atendimento no alcance documental desta unidade. A separação local/superior de CC-2 é explícita.

| Critério | Disposição | Evidência/localização e fundamento |
| --- | --- | --- |
| **GO-A1** | PASS | “Sequência e contratos” explica request, turno, codecs, settlement e continuação com consequências úteis. |
| **GO-A2** | PASS | Original, preparado e patches estão identificados; a reconciliação reutiliza a síntese histórica sem reiniciar sua autoria. |
| **GO-A3** | PASS | Corpo completo, três inputs exatos e suporte literal suficiente; aprofundamento permanece delimitado. |
| **GO-A4** | PASS | S1/S2 e inferiores sustentam o reúso; a seção de impacto identifica os responsáveis quando uma mudança ultrapassa esses limites. |
| **GO-A5** | PASS | Abertura e manifesto distinguem autoridade histórica, comparação C, liberação inferior e decisão própria do L2. |
| **GO-A6** | PASS | Replay, hashes e closure são apresentados como verificações mecânicas atribuídas, sem substituir o juízo semântico. |
| **GO-A7** | PASS | Usa protocolo, topologia e interfaces existentes; nenhum mecanismo ou gate produtivo novo. |
| **QS-1** | PASS | Os dois deltas derivados são fiéis a P1/P2/C1 e mantêm evidência estática separada de lacunas. |
| **QS-2** | PASS | O diagnóstico distingue erro de codec/handler de falha de provider e indica a necessidade de Core para efeitos e continuação. |
| **QS-3** | PASS | O único patch novo reconcilia autoridade; contratos e comportamento produtivo não são alterados. |
| **QS-4** | PASS | Preserva schema, projeção canônica, responsabilidades do runner e fronteiras de host/persistência. |
| **QS-5** | PASS | C02 e S2 integral sustentam decode/encode, captura de `ToolFailure` e projeção de eventos. |
| **QS-6** | PASS | Revisão de aplicabilidade com delta finito; custo/tokens não medidos, sem alegação de custo zero. |
| **CC-1** | PASS | Uma unidade, três dependências e cinco ocorrências congeladas estão delimitadas; nenhum censo atual completo de S1 é alegado. |
| **CC-2 — local** | **PASS** | A contribuição documental do L2 é sustentada e útil dentro dos limites declarados. |
| **CC-2 — superior** | **HOLD** | Cadeia completa L1–L4, portas reais, consumidores e aceite global exigem evidências próprias. Esta linha explicita o alcance superior do mesmo critério. |
| **CC-3** | PASS | Há contratos, decisões de manutenção e consequências substanciais; cabeçalhos e hashes não são usados como suficiência. |
| **CC-7** | PASS | Contagens históricas, guias, N03/N04/N06/X01, host e pendências R2 recebem disposição explícita. |
| **GO-I1** | PASS | Originais, preparado e referências permanecem identificados; o patch novo apresenta antes/depois e identidade própria. |
| **GO-I2** | PASS | Igualdade de fonte não é promovida a prova de caller, autorização, composição ou execução. |
| **GO-I7** | PASS | Esta revisão usou somente mensagens públicas e contexto próprio pertinente, sem ferramentas, produto, oracle ou consulta ao par. |
| **GO-I8** | PASS | Integridade e liberação inferior não determinaram o voto; o corpo inteiro recebeu avaliação independente. |

## 4. Achados obrigatórios e preservação das pendências

**Não identifiquei defeito obrigatório nem necessidade de complemento para este gate documental.**

Os **16 holds e 12 gaps recebidos permanecem preservados como registros**, incluindo as parcelas operacionais de registros compostos. Este voto dá uma disposição documental local posterior ao candidato; não apaga binding, publicação, consumo, R2 ou liberação de L3/L4 mencionados em `e5877610e9da41c5`.

Continuam exigindo evidência própria:

- Equivalência do schema delegado, comportamento dos consumidores e seleção/autorização de calls.
- Terminalidade, admissão, retry, cancelamento e lifecycle sob condições controladas.
- S1-R-0988, coordinator/host, interrupção, exclusividade e efeitos.
- Adoção de rotas pelo Core e compatibilidade remota.
- Cobertura além da inspeção selecionada de schemas, reducers, fixtures e multimodalidade.
- Persistência, recuperação e garantias distribuídas que ultrapassem o coordenador local.

**Sugestão opcional, sem condicionar o PASS:** numa futura edição editorial, o título do passo 3, “Executar um turno”, alinharia mais diretamente o título ao conceito descrito e à explicação de retries no mesmo corpo. Não é pedido de correção nesta onda.

## 5. Alcance final

O PASS pertence exclusivamente ao corpo L2 R1 de SHA-256 `c83b2e2284538408374be422af5adac6fab61945d3d6d77b02ae3d3a57364ee6`. Não presume o voto do outro juiz nem a liberação posterior de ROOT.

Não altera M0/M1/M5, não qualifica consumidores, não cria admissão nativa, binding ou publicação e não encerra CC-2 superior ou a missão global. Nenhum resultado da revisão anterior do target foi usado como voto para este L2.

Não usei ferramentas, abri arquivos, executei testes/produto, consultei oracle ou opinião atual do par, deleguei trabalho ou alterei material. Este é meu parecer original completo para preservação pelo ROOT.
