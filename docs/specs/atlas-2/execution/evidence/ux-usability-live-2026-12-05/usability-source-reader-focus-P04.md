# P04 — perda de foco ao ler o arquivo atual

**Diagnóstico: `P04-T1-SOURCE-READER-FOCUS` · Defeito de produto confirmado na fonte avaliada.**

Este registro documenta uma perda de foco dentro do leitor de fonte, distinta da releitura e remontagem da seção. A evidência principal é de T1; a revisão de T2 acrescenta um Escape sem efeito após a mesma perda de foco. Resulta de análise dos arquivos originais, do trace e do código fixado por SHA. Não houve execução local de app, testes, build ou typecheck; nenhum arquivo do produto ou recurso remoto foi alterado por esta revisão.

## Origem e integridade

- Participante **P04**, tarefa **T1**; [run 47581571283](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47581571283), tentativa 1.
- Fonte observada: `8b033eb20f8588e7146e067b9a9070eeef4fec73`.
- Artefato original **15959028746**, `artifact.zip`, **14.030.500 bytes**.
- SHA-256 do ZIP conferido: `1b03d37c383f6f61df997b1142ae68a00e758d283646191c2474cdef0d85dc3c`.
- O binding original identifica P04, o run e a mesma fonte; Chromium `147.0.7727.15`, Playwright `1.59.1`, interface em português brasileiro, viewport 1440 × 900.
- [ZIP original](../evidence/usability-r1-47581571283/P04/artifact.zip). Todas as referências locais abaixo são relativas a esta nota; o JSON acompanhante define `referenceBase` para preservar a portabilidade.

## Sequência observada

Horários de 5 de dezembro de 2026. A coluna UTC preserva o relógio original; Brasília corresponde a America/Sao_Paulo, UTC−03:00.

| Observação | Horário UTC original | Horário em Brasília | Resultado |
|---|---|---|---|
| 20 | `2026-12-05T23:40:13.989Z` | `20:40:13.989` | Abrir fonte: foco em Referência da fonte |
| 21 | `2026-12-05T23:40:25.867Z` | `20:40:25.867` | Tab: foco em Fechar |
| 22 | `2026-12-05T23:40:37.585Z` | `20:40:37.585` | Tab: foco em Ler arquivo atual |
| 23 | `2026-12-05T23:40:49.539Z` | `20:40:49.539` | Enter: foco vazio; conteúdo aparece |
| 24 | `2026-12-05T23:41:11.701Z` | `20:41:11.701` | Captura: foco permanece vazio |

O comando 20 pressionou Enter no controle de abertura da fonte `packages/server/src/handlers/atlas.ts`. Os comandos 21 e 22 foram Tab sem alvo fornecido pelo harness. O comando 23 foi Enter, também sem alvo, recebido às **23:40:49.526Z**. Portanto, ele ativou o botão em que a própria navegação por teclado havia deixado o foco. As observações 23 e 24 registram `focus: null`, sem `error` nem `observationError`.

O campo vazio não é apenas relato do participante: a gravação de chamadas do navegador permite conferir a consulta que o produziu.

## Evidência no trace e na rede

No arquivo `atlas-usability-context-4.zip`, membro `trace.trace`:

1. **`call@402`**: o snapshot de `:focus:not(body):not(html)` retorna `button "Ler arquivo atual"`.
2. **`call@406`**: `keyboardPress("Enter")` é concluído. No snapshot **`after@call@406`**, o botão já foi removido; a seção `atv-source-content` contém o título **Arquivo atual do projeto** e o status de carregamento.
3. **`call@412`**: `queryCount(":focus:not(body):not(html)")` retorna **0**.
4. **`call@420`**: a mesma consulta retorna **0**, cerca de 22 segundos depois, sem outra interação que pudesse transferir foco.

Em `trace.network`, o GET nativo **`/api/fs/read`**, para `packages/server/src/handlers/atlas.ts`, começa às **23:40:49.533Z**, responde **HTTP 200** e dura aproximadamente **7,993 ms**, retornando 10.123 bytes. O snapshot **`before@call@410`** já contém o `<pre tabindex="0">` com o código. A ausência de foco persiste depois de a leitura ter sido concluída.

A conclusão diretamente sustentada pelo trace é: **nenhum elemento além das raízes do documento permanecia focado**. O instrumento exclui `body` e `html` da consulta; não registrou qual dessas raízes estava ativa. Não é necessário escolher uma delas para confirmar a ausência de transferência para um controle ou conteúdo do leitor.

## Causa no código fixado

O arquivo [source-inspector.tsx na fonte observada](https://github.com/gustavomhss/hugr-orchestra/blob/8b033eb20f8588e7146e067b9a9070eeef4fec73/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx) possui blob Git **`f1d4a87027a2fbb20f4273f24ce6eb3e7a196c8c`**.

O botão **Ler arquivo atual** existe somente dentro de `Show` condicionado a `source().path && !view.readSource`. Seu `onClick` define `readSource = true`, desmontando o próprio elemento focado. A seção nova monta um `h3` sem `tabindex` e sem transferência explícita de foco. O `pre` que chega depois é navegável por Tab, mas não recebe foco por estar montado.

A identidade do painel de fonte não muda nessa transição interna. O comportamento que focou **Referência da fonte** quando o painel abriu, visível na observação 20, não é um mecanismo de continuidade para este gesto. Isso separa este defeito da investigação sobre releitura e remontagem da seção.

## Evidência complementar de T2: Escape depois da perda de foco

A revisão dos comandos e observações **7–10 de P04/T2** corrige a classificação preliminar de Escape como expectativa sobre um `<details>` nativo. Na ocasião, a URL e o snapshot mostravam o **painel de fonte aberto**, com `sourcePath=packages/app-shell/src/orchestra/chapters/atlas/v2/model.ts`.

| Comando / observação | Horário UTC original da observação | Horário em Brasília | Ação e resultado |
|---|---|---|---|
| 7 | `2026-12-05T23:36:22.690Z` | `20:36:22.690` | Enter no botão de inspecionar `model.ts`; foco em Referência da fonte |
| 8 | `2026-12-05T23:36:34.456Z` | `20:36:34.456` | Enter com alvo Ler arquivo atual; foco vazio, painel e conteúdo presentes |
| 9 | `2026-12-05T23:36:56.635Z` | `20:36:56.635` | Escape sem alvo, recebido às `23:36:56.621Z`; foco continua vazio e a fonte permanece aberta |
| 10 | `2026-12-05T23:37:13.476Z` | `20:37:13.476` | Enter com alvo Fechar; os parâmetros `source*` e o painel são removidos |

No `atlas-usability-context-3.zip`, o trace registra **`call@193`** como Enter no botão Ler arquivo atual, **`call@199`** como contagem de foco não raiz igual a 0, **`call@203`** como `keyboardPress("Escape")`, **`call@209`** novamente com contagem 0 e **`call@215`** como Enter no botão Fechar. Não há erro de automação nessas observações.

O [workspace.tsx da mesma fonte](https://github.com/gustavomhss/hugr-orchestra/blob/8b033eb20f8588e7146e067b9a9070eeef4fec73/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx), blob Git **`a967d848b9ebd36b2caa28a0956db40273fbdc2b`**, já possui `onKeyDown` no `aside.atw-inspector`: Escape chama `preventDefault`, `stopPropagation` e `closePanel`. Portanto, existe um contrato explícito de Escape no painel.

**Inferência causal:** perder o foco para uma raiz do documento torna o Escape seguinte incapaz de propagar por esse `aside`; isso explica o sintoma observado sem postular ausência do handler. Os originais não registram o `event.target` nem distinguem `body` de `html`, então não constituem medição direta da entrega do evento ao handler. O quadro é compatível com o mesmo defeito de continuidade de foco, e não sustenta classificar esse Escape como ação sobre `<details>`. A correção continua sendo o foco no título estável dentro do painel; nenhum comportamento novo de Escape é proposto.

## Menor correção plausível

No gesto explícito **Ler arquivo atual**, transferir foco para o **h3 estável Arquivo atual do projeto**, com `tabindex="-1"` e `preventScroll`, depois que estiver montado. O título deve permanecer durante carregamento, sucesso, erro e resultado binário.

A transferência deve decorrer do gesto, sem aguardar a resposta assíncrona: focar o `pre` quando a requisição terminar poderia deslocar o foco depois de o usuário ter seguido para outro controle. A verificação de regressão deve reproduzir Enter no botão e conferir foco no título após a ativação e depois do carregamento, preservando o aviso de que o arquivo atual não comprova a revisão registrada. A implementação e a validação dessa correção são posteriores a este diagnóstico.

A regressão também deve pressionar Escape a partir desse título focado e confirmar fechamento com retorno ao acionador preservado. Um segundo ciclo cobre o botão Fechar. Essa extensão verifica o handler existente, sem ampliar a mudança de produto.

## Limites

- Não há medição do próximo destino de Tab depois do comando 23; não atribuir um salto subsequente específico ao teclado.
- Este registro não reclassifica os resultados de P04/T1 ou P04/T2, não altera o limite de 240 segundos e não muda taxas da rodada.
- P04/T2 comando 9 ocorreu com o painel de fonte aberto e foco vazio. A atribuição preliminar a `<details>` foi corrigida; a entrega exata do evento não foi gravada.
- O comportamento genérico de Escape em `<details>` e o corte horizontal de linha continuam fora das conclusões deste diagnóstico.
- O sucesso da requisição e o aparecimento do código não significam que a revisão histórica foi comprovada; o aviso existente continua válido.
- Os traces originais demonstram o defeito. Não demonstram que a correção proposta já funcionou.

## Referências originais com hashes

- [binding](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-binding.json) — SHA-256 `81b855a36fcf793c9473df4a1c1ab15df194b22220e89a9504ec5e8f4c5b7c47`.
- [events](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-events.ndjson) — SHA-256 `70464a899daf80dcbc342b1af6279886760b46cd46f45e8ef337f0bf55250059`.
- [trace](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-context-4.zip) — SHA-256 `6e22a8dbf16ff1c6174f9598d47408e1d0c319cf3f377c58f97aaa60b46b8f1a`.
- [observation20](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-observation-20-observed.json) — SHA-256 `a7c02ad50a6fcad64a40103e011d4f110c703a64ca45e37999ad5f72d8a653f0`.
- [observation21](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-observation-21-observed.json) — SHA-256 `95eda73923c8955aca6e73faebeb4345290f2bb677def0efac7d2e909e0bc10d`.
- [observation22](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-observation-22-observed.json) — SHA-256 `8871a0f80e7c1a11edb406b830557b45b827a313ab354ad7bfb5422b77c3c700`.
- [observation23](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-observation-23-observed.json) — SHA-256 `a9eff7f0a223e90ffbb991fc27f359fc14b24345a04b1715ef6997c33a1bd6e2`.
- [observation24](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-observation-24-observed.json) — SHA-256 `635d626fdb614c83c5ea824608940d3335b306e4035d6cad918370f4fd215e42`.
- [traceT2](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-context-3.zip) — SHA-256 `d59799f477a1c785c7bb8150349b32742bbfe1208ab2f9b2b4718a6b8b43567f`.
- [observation7](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-observation-7-observed.json) — SHA-256 `4ed1b4f07bb2dd5c59c00ed3b004b6cff21ab8413a859890ebf7830d438f9b5b`.
- [observation8](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-observation-8-observed.json) — SHA-256 `c992a3576df3eb08c8bb7f01ec66b1ed610b67718c556885d4710ad6bc8617a3`.
- [observation9](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-observation-9-observed.json) — SHA-256 `a7b9af796ffc7ba02a9b25de03c2bf0466dcbb34faa72fb3c5814ba595f419b6`.
- [observation10](../evidence/usability-r1-47581571283/P04/test-results/orchestra-atlas-agent-usab-85e03--session-production-channel-chromium/atlas-usability-observation-10-observed.json) — SHA-256 `c86fe022bdc2d3585fca008011e0241a5769afbafc8dafad9e7c349114fb0d0e`.

O índice estruturado está em [usability-source-reader-focus-P04.json](usability-source-reader-focus-P04.json). Nenhum original foi modificado.
