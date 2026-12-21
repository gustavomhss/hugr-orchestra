# UX-FIND — preparação técnica R31–R32

A coleta integrada R32 concluiu a preparação HTTP/UI de T1 e T2, com **43 verificações de integridade aprovadas e oito PNGs originais de 1440 × 900**. O estímulo T2 recebeu **PASS_FOR_T2_REFERENCE_IMAGE_ONLY**. **Nenhuma sessão humana foi realizada: 0/5 pessoas, ambiente dos participantes não vinculado e aceite humano não concedido.** [Resumo R32](evidence/r32-ux-preparation-summary.json), [revisão independente](evidence/r32-native-integrated-evidence-review.json) e [recibo original](evidence/r32-native-integrated-ui-receipt-canonical.json).

Este registro complementa [UX-FIND.md](UX-FIND.md) e conserva AT2-R1, os seis casos, as duas tarefas e as metas existentes. A prova técnica não preenche os campos do ambiente humano no [template](UX-FIND.sessions.template.json).

## Fonte e alcance da coleta integrada

| Vínculo | Valor |
| --- | --- |
| Run nativo | [47024733630](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47024733630), 1 aprovado, 0 falhas/skips/retries |
| Fonte de produto e preparação | `705de24d9f89a6c77afaf0287b4ec8a1f8679bdb` |
| Snapshot executado | `06ab42b5824791fd04182856d4bebf8f7bd1c0d7` |
| Diferença fonte → snapshot | Somente `.ci-run.json`, compacto e sem newline final |
| Tipos E2E da fonte integrada | [47024272583](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47024272583), SUCCESS |
| Manifesto observado | `34d49c0dd9988547c0b8a818e65889412e4754251da40c717162218ae2c6e971` |
| Ambiente da prova | Linux x64, Chromium, bundle production, um worker, viewport 1440 × 900, tema `oc-2/light`, idioma `br` |

As fontes e os fixtures foram relidos no GitHub nessa revisão. O vínculo inclui C01–C06, o registro de capítulo e a cadeia até `ownership-document.tsx`; não reaproveita os blobs da coleta anterior em `913672cd`. O recibo pertence a `705de24d/06ab42b5`. Uma futura fonte otimizada exige seu próprio vínculo de manifesto, catálogo, dados e fontes; esta prova não promete equivalência automática.

## Origem e limite do perfil

A busca pelo store histórico foi encerrada após confirmação de sua ausência. Os resultados R30 mantêm **C05 NOT_VERIFIABLE / factCount:null**. R31 e R32 preparam explicitamente um **NEW_EMPTY_EVALUATION_STORE**, sem representar recuperação histórica ou conhecimento declarado do projeto.

A API pública `@atlas/adapter-io.createDiskStore.commitProjection` produz a primeira geração da projeção vazia. O produtor oficial define bytes, identidade, geração e revisão; a preparação não escreve JSON de projeção manualmente. O consumidor público instalado enumera o checkout e a projeção e vincula os seis objetos reais a seus hashes. Zero fatos é válido somente para essa fonte nova e legível.

O [run 47008145365](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47008145365) passou a primeira preparação, na fonte `d319e06241278ff0ccac79a66220a7886a6e7dc7`, snapshot `254ec0c7acfcfbe16b531eee99407c1d1ace461e`. [Recibo](evidence/r31-c05-receipt.json) e [revisão](evidence/r31-c05-review.json) conservam projeção, manifesto, hashes, inventário e cleanup. Esse run lê o consumidor diretamente; não comprova HTTP/UI.

Na coleta integrada R32, a projeção publicada tem 123 bytes, geração 1 e SHA-256 dos bytes `343c421d1649b00b494186bcb209679717a0b2c738adf2d33988449b7b5c5958`. O snapshot contém 23.391 objetos e 85.435 arestas; C01–C06 estão enumerados e cada fonte corresponde ao GitHub. C05 recebe **VERIFIED_ZERO_IN_NEW_EVALUATION_STORE_ONLY**. A origem e as limitações estão no recibo; não há promoção de ausência histórica a zero.

## Resultados anteriores preservados

A [coleta R31 47014378424](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47014378424), fonte `d1fa9895ca21a8682c41dd530c70cbaaeea9c6bf` e snapshot `f0bfe31d5563f766a610e4f5401d2275ce796662`, continua **BLOCKED_OR_PARTIAL**. Snapshot, projeção, revisão, manifesto e seis objetos foram vinculados; Own respondeu HTTP 200 e a tela renderizou. O seletor encontrou frame externo e workspace interno. A correção em `d99597a1e75590e980e0094c8f5314231ba3a0d0` preservou igualdade estrita, sem `.first()` ou `.nth()`. A [revisão](evidence/r31-native-final-evidence-review.json), o [recibo](evidence/r31-native-final-ui-receipt-canonical.json) e o [arquivo exato](evidence/r31-native-final-evidence.tar.xz) mantêm a interrupção e o cleanup observado.

A [primeira coleta R32 47020476943](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47020476943), em `913672cd/d12679ac`, passou tecnicamente. Seu estímulo foi rejeitado: expunha caminho/revisão/projeto e tinha 1164 × 2853. Essa imagem e a rejeição continuam preservadas em [revisão](evidence/r32-native-evidence-review.json) e [pacote](evidence/r32-native-evidence.tar.xz). O sucesso da nova captura não reclassifica o material anterior.

As observações frias R31 de 50,4 s e 37,7 s continuam no histórico. O prazo preparatório de Own passou a 120 s; as metas de desempenho não foram alteradas. Na coleta integrada R32, Own retornou HTTP 200 em 34.731,653 ms, com 7.322 bytes e SHA-256 `0708eb60aa32f445639b30c979ae1c6f783573a20bf625b3ee8a59651301db16`. É uma observação individual de preparação, sem p95, atribuição causal ou aceite de performance; o profiler estava desativado.

## T1: percurso técnico e ausência de finalidade

A preparação abriu Explore no escopo raiz `.` com busca vazia, sem seleção, inspector, fonte ou filtro anterior. Preencheu somente **Atlas**, termo presente no enunciado. O caminho de C01 e o nome do handler não foram fornecidos à busca. A UI retornou **5.908 objetos**; o facilitador automatizado avançou **18 páginas** e selecionou C01 na página **217–228**, a 19ª página de resultados. IDs serviram apenas ao gabarito da asserção técnica.

O resultado apresentou nome e caminho, sem declaração de finalidade. O inspector exibiu exatamente: **“Esta leitura não retornou uma declaração de finalidade para o objeto.”** A fonte C01 foi aberta por HTTP nativo e os 10.123 bytes correspondem ao GitHub, com revisão e manifesto vinculados. As duas imagens preservam o estado limpo e o fallback observado.

Isso demonstra que busca, paginação, inspeção e leitura de fonte foram executadas. **Não demonstra descoberta humana pela finalidade nem sucesso sem ajuda em até 240 segundos.** A ausência de finalidade e a quantidade de resultados são limitações reais da preparação. A finalidade curada no protocolo não foi inserida na projeção nem apresentada como declaração do produto. Não inventar declarações ou fatos nem introduzir dicas ocultas para facilitar a avaliação; o enunciado e o critério de T1 permanecem os mesmos.

## T2: cadeia nativa e estímulo revisado

O percurso registro de capítulo → Atlas → workspace → workspace-content → ownership-document foi observado na interface real, com cinco fontes HTTP completas, três relações nativas `depends-on` e seleção final em C06. As fontes correspondem aos blobs atuais. As cinco capturas desse percurso são evidência restrita ao facilitador: contêm caminhos e IDs. Nos PNGs de fonte, o código completo fica abaixo da dobra; a igualdade integral é sustentada pelos bytes HTTP e assertions DOM, sem afirmar que a imagem mostra todo o texto.

O [estímulo revisado](evidence/r32-native-integrated/atlas-t2-stimulus-candidate.png) tem 1440 × 900 e SHA-256 `5fbe75862cd8e6f6b1f4c026f20375d746496171a9a9d321505501811c24ae26`. A captura de viewport mascara projeto/revisão, caminho de contexto, breadcrumb, perfil e pistas do corpo. Ownership, Atlas, a navegação e os controles de retorno continuam reconhecíveis. Máscaras largas escondem parte do texto inferior, sem cobrir a navegação principal; a imagem estática não mostra todas as seções do documento.

A decisão é **PASS_FOR_T2_REFERENCE_IMAGE_ONLY**. O recibo original mantém `PENDING_VISUAL_REVIEW`; a decisão posterior consta da revisão separada, sem reescrever os bytes coletados. A aceitação visual não vincula um ambiente acessível aos participantes nem libera a rodada humana por si só.

## Passos operacionais da rodada existente

1. Disponibilizar o candidato/perfil declarado no ambiente que as cinco pessoas usarão. O localhost de CI foi encerrado no cleanup e não é endereço de avaliação.
2. Registrar nesse ambiente revisão, ReadManifest, projectId, digest da projeção, enumeração e C01–C06. Confirmar C05 sobre essa leitura. Uma revisão ou população diferente exige vínculo novo; não copiar o manifesto do CI.
3. Registrar a ausência de finalidade de C01 se ela persistir e conferir a execução das duas tarefas no candidato efetivo. Manter o fallback e o enunciado; o percurso automatizado com gabarito não preenche resultado humano.
4. Vincular e congelar o estímulo T2 revisado com a tela efetiva. Conservar os originais com o facilitador; entregar à pessoa somente a referência sem pistas. Se a tela mudar, rever o vínculo antes de usar a captura.
5. Preencher facilitador/revisor, condições, frases e ordem no registro da rodada; manter `sessions: []` até as sessões reais. Aplicar as duas tarefas a cinco pessoas que não conheçam os caminhos e registrar tempo, intervenções, confusões, objeto e evidência encontrados.
6. Apurar cada tarefa separadamente: objeto e evidência corretos, até 240 segundos e nenhuma orientação; pelo menos quatro das cinco pessoas devem passar em cada tarefa.

Esses passos são requisitos já acordados do gate existente. Não criam nova população, aprovação externa ou pedido de permissão. Agentes e testes de navegador não contam como participantes. **Humanos 0/5; humanEvaluationReady:false; participantEnvironmentBound:false.**

## Preservação e retomada

O [pacote integrado](evidence/r32-native-integrated-evidence.tar.xz) conserva 35 membros, incluindo os oito PNGs, recibos originais, dois corpos HTTP, seis fontes, logs e vínculos. São 3.821.220 bytes, SHA-256 `e7c297ef4d12030af2148c9c637d6ad44c2bff69a0acc3dd539466eece0b1ba4`; a produção determinística, a reabertura e a comparação com o ZIP original passaram.

Os recibos de cleanup e os inventários concordam quanto à preservação do store/fontes e remoção apenas da projeção/índice criados. O processo saiu com código 0, sem sinal ou corte de stdio. Isso é prova por recibos e consistência de inventário, não arquivo independente do filesystem após cleanup. O manifesto continua `mixed`, com revisão do índice indisponível e ausências de ownership/policy/staging registradas.

O registro corrente da campanha está em [CURRENT.md](CURRENT.md). A consolidação histórica [R31](evidence/r31-continuation-review.json) conserva seu alcance; o [resumo R32](evidence/r32-ux-preparation-summary.json) aponta a evidência integrada atual. Não reabrir a busca histórica nem repetir a coleta por uma atualização documental.
