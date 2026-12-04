# Atlas 2 — revisão visual do candidato final

**Veredito: PASS_AGENT_REVIEW para os 20 originais planejados. Nenhum ajuste adicional de CSS é necessário a partir deste recorte.**

Esta é a revisão visual do agente que implementou o acabamento. Não constitui aceite humano independente ou aceite visual do proprietário. Todos os 20 PNGs selecionados mostram UI de produção com fixtures sintéticas declaradas.

## Fonte e procedência

- Fonte: `e3c461cf1f5ccd40c8b4980f702664f4dec805a0`.
- Snapshot de CI: `6ed6558337de6d5be3fbc2bd9ace1710c0eec812`.
- [Run 47364920885](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47364920885): **41/41 passaram, sem retry**, conforme resultado final fornecido pelo coordenador.
- Artifact: `atlas-final-ui-47364920885.zip`, **208722650 bytes**.
- SHA-256 do ZIP conferido nesta revisão: `4c9480bee9012c7c6d660722330a18a196fc04283073ae67de6c9f64cbb6865c`.
- Baseline: `0879adac6b0d6b8b4483a8461bb5add5e9e39067`, artifact `15831322103`.

Foram abertos diretamente com `view_image` os **20 PNGs originais**: 11 correspondentes ao baseline, cinco novos de Biblioteca e quatro de inglês padrão. Não foram usadas miniaturas, folhas de contato ou derivados redimensionados. Caminhos relativos completos, hashes, dimensões, observações por PNG e registros de geometria constam em [visual-review.json](visual-review.json). Os originais finais estão em [screenshots](screenshots/), e os 11 do baseline em [baseline-screenshots](baseline-screenshots/).

## Decisões

| ID | Resultado | Evidência observada |
|---|---|---|
| VIS-OWN-01 | PASS_AGENT_REVIEW | Correção confirmada. Com a prévia aberta, caminho e seletor mantêm largura; as ações passam para a linha abaixo. O mesmo comportamento está legível em inglês/dark. |
| VIS-MEM-01 | PASS_AGENT_REVIEW | Agente e abas têm seleção clara. Checkpoint largo usa campos alinhados; a origem em 390/light conserva evento, manifesto, digest e paths completos com quebra. |
| VIS-PRE-01 | PASS_AGENT_REVIEW | Três etapas, alvo longo, conteúdo e fontes permanecem legíveis. Cabeçalho/fechar continuam utilizáveis inclusive no painel com corpo rolado. |
| VIS-ACT-01 | PASS_AGENT_REVIEW | Estado, ação e bloco de identidade estão separados. Resultado desconhecido, arquivos gravados e contexto entregue conservam seus significados. |
| VIS-ACT-OLD | CLOSED_IN_BASELINE | A separação antiga entre estado materializado e ação não regrediu. Ela já estava corrigida antes deste patch. |
| VIS-LIB-01 | PASS_AGENT_REVIEW | Lacuna de inspeção encerrada com cinco capturas reais da Biblioteca: início, resultados, observação e fonte1440/390. Os dois Genesis expanded são Operação. |
| EN-DEFAULT | PASS_AGENT_REVIEW | Quatro capturas en/dark aprovadas no recorte. A fixture não salva idioma; o navegador pt-BR exibe o default en, mantendo em português o conteúdo gravado da fixture. |

## Medidas e comportamento registrados

| Verificação | Resultado no conjunto inspecionado |
|---|---|
| PNGs abertos | 20/20 |
| PNGs com geometria serializada | 13; os 13 hashes conferem com o respectivo manifest |
| Manifests lidos | Nove, todos `COMPLETED` |
| Overflow documental máximo medido | 0 px |
| Overflow máximo dos containers medidos | 0 px |
| Geometry violations nos 13 registros | Zero |
| Painéis medidos no momento das capturas selecionadas | Quatro; cabeçalho e fechar utilizáveis em todos |
| Fontes nas capturas medidas | Carregadas |
| Erros inesperados de navegador nos manifests de origem | Zero; erros intencionalmente injetados mantêm suas contagens esperadas |
| Preferência de idioma na jornada inglesa | `unset` |
| Variante inglesa | 1440 × 900, `dark`, `en` |
| Execuções na jornada inglesa | Zero requests a `/api/atlas/workspace/execute` |
| Preparação inglesa | Um request `ownership`, com anchor e manifest exatos da fixture |

Os sete PNGs de Genesis/Biblioteca não possuem geometria DOM serializada por captura. Eles foram inspecionados diretamente e pertencem à jornada aprovada; não foram inventadas medições para eles. O código da jornada verifica idioma pt-BR e a identidade/conteúdo da fonte. Na jornada inglesa, a asserção `navigator.language=pt-BR`, combinada com `html lang=en` e preferência ausente, prova o default exercitado; o manifest preserva `localePreference=unset`.

O recorte de Biblioteca mostra `src/evidence.ts:18–18`, o trecho original e o aviso de que o vínculo pertence ao registro completo da fonte. Em 390 px, o código e o aviso quebram dentro da área de leitura. As capturas de Memória preservam a hierarquia agente → projeto/tarefa; as de Atividade mantêm o diário e os recibos. As prévias distinguem gravação de arquivos locais, contexto para agente e publicação Git.

## Originais e hashes

Os caminhos completos relativos à raiz extraída do artifact estão no JSON. Esta tabela identifica cada original sem duplicatas de attachments/report.

| # | PNG original | SHA-256 |
|---|---|---|
| 1 | `atlas-v2-synthetic-memory-1440-light.png` | `86b9f2add82a696e73332ba5b36fb9d946ea2c1f766a941ffc2ba2f2eba47e13` |
| 2 | `atlas-v2-synthetic-memory-checkpoint-1440-dark.png` | `40ae360e53245b7cb7cf6676a95061f062f61c712fee1522751216ba4d0cc953` |
| 3 | `atlas-v2-synthetic-ownership-1440-light.png` | `487ce6e74b7a19a8f15dbf520cfcc7477691ed9cde7dd79bdf27904e4646bbd1` |
| 4 | `atlas-v2-synthetic-ownership-390-dark.png` | `7f0ade9798ffabbc23c91663c5fcf94c5b0849d2358402726f01384396d884a9` |
| 5 | `atlas-v2-synthetic-activity-materialized-state-action-1440-light.png` | `b7cdce514baca2d1f1e91b2afd70f26cd840fdc8072222e1e5a99b24551cb93d` |
| 6 | `atlas-v2-synthetic-context-preview-1024-dark.png` | `9f3f814998ea3189728b44ad5122a4befb6086063980245363490979f19d1422` |
| 7 | `atlas-v2-genesis-expanded-1440.png` | `dbacc4a9ea24f3064592132c90a67b7c942d3003b3f9f9d521c6713c45ca5570` |
| 8 | `atlas-v2-genesis-expanded-390.png` | `03b29adc6b353b89e619a74088a13b82d2a630c0c72e922e90925cd50cb8d19c` |
| 9 | `atlas-v2-synthetic-memory-checkpoint-origin-390-light.png` | `c9624eb42b25a667626760444a01ceeb1f86e3a5414c0bcdcf0965f2a12abe34` |
| 10 | `atlas-v2-synthetic-ownership-files-reviewed-1440-light.png` | `3c50ef9e2fb1412ab08a25915ec7dc01324d5b22a7cf12f1be40052615da8f85` |
| 11 | `atlas-v2-synthetic-operation-lookup-retry-restores-confirmed-receipt-1440-light.png` | `8747cfa8c4a4df01c7306439e337c40cfe168493dc99712f3a614d191069acad` |
| 12 | `atlas-v2-library-overview-1440.png` | `1f2d4cd3c9d8ea8e7d8ca867cd317b6b6017cbcdba9153f248612067b55c6c26` |
| 13 | `atlas-v2-library-results-1440.png` | `f2dc5d2176c529d0b5b37c62f108dd6e2f42e2d850a81265df3b0a272c0b7c77` |
| 14 | `atlas-v2-library-observation-1440.png` | `793c5340c56b1b513e4aaaae49a40242fda68e4e1d585c7df7f742c90156ce8a` |
| 15 | `atlas-v2-library-source-1440.png` | `a44441a4f49e1928fad2c3a43ee591dfadf1f58a5c6c7e9a6b44795fa00722fc` |
| 16 | `atlas-v2-library-source-390.png` | `929f5383f7c219fc6c872c6503704bcc7f67bcf3bab09739ef5c8a5693a148f0` |
| 17 | `atlas-v2-synthetic-english-default-memory-1440-dark.png` | `d2e52ac688b5e1adc6c4836e3838783007efd6c460fac0b42cf9b880182984c5` |
| 18 | `atlas-v2-synthetic-english-default-memory-checkpoint-1440-dark.png` | `6d3c1c3d67f14db3e9618e841c9d11c59e66394cf375f3a22c067616666c16ac` |
| 19 | `atlas-v2-synthetic-english-default-ownership-preview-1440-dark.png` | `db1562e1d949e59c1a2f38c0a6406c56b11bd318450c7bfff24f3a76d58961a2` |
| 20 | `atlas-v2-synthetic-english-default-activity-1440-dark.png` | `dda505240d79120426c5eb64e032f77c391ef7678ed12244e0c48738488b5fb9` |

## Limite da decisão

A aprovação cobre o recorte planejado de legibilidade, contenção, hierarquia e semântica visual no candidato identificado. Não afirma inspeção de todos os PNGs do artifact, execução no Desktop instalado do usuário, cinco sessões humanas ou aceite do proprietário.

Os campos `independentVisualReview` e `humanFormativeEvidence` dos manifests originais foram preservados. Nenhuma meta de performance foi aceita ou reaberta, e C05 não foi reaberto. Não houve alteração de código, teste local, build local ou typecheck local durante a revisão.
