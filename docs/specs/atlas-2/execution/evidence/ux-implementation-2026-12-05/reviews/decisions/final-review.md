# Parecer final pessoal — clareza de decisão e confiança na evidência

**Fonte dos renders: `5a513fc571517df5f698f7c585bfb85d8ddd620a` (fonte 5). Data: 2026-12-05.**

**Parecer favorável no recorte examinado, sem novo bloqueador identificado.** Inspecionei pessoalmente 15 PNGs originais, conferi todos os SHA-256 contra as galerias e li os relatórios de execução de dois runs. DEC-02, DEC-03 e PC-01 têm seus pontos principais de decisão confirmados nos renders. DEC-01 está fechado por revisão de fonte e cenários automatizados aprovados; sua confirmação visual é parcial porque o controle de localização do fato fica abaixo do recorte fornecido.

Este parecer não declara CI global verde, não aprova a aplicação inteira e não é evidência de tarefas humanas de usabilidade ou de tempo de execução. As notas anteriores permanecem preservadas. A revisão estática imediatamente anterior está em [round-4-source-review.md](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/reviews/decisions/round-4-source-review.md), na fonte `ca4cc159345fc4b657dbf73ca13ff24485b736ef`; DEC-01 já havia sido fechado por fonte na rodada 3.

## Origem e situação da execução

| Evidência | Run | Snapshot de CI | Resultado diretamente lido |
|---|---|---|---|
| ui-flow-round-4 | [47562972043](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47562972043) | `88cc86acafed3e88eaf83d4605dde4a15c4f048a` | 18 aprovados / 3 falhos |
| ui-capture-round-4 | [47562975803](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47562975803) | `e67acde9790ab95eb50c99e09fd9c379575e1b37` | 9 aprovados / 3 falhos |

A associação dos snapshots à fonte 5 consta nas galerias recebidas. O JSON de runtime identifica os snapshots e runs acima. Não tratei o SHA do snapshot de CI como se fosse o SHA do produto.

No run de flow, **continuidade passou em 14/14**, primeiro uso em 2/2 e teclado em 2/2; os três testes de inspector falharam em expectativas de foco. No run de capture, **coerência passou em 4/4 e inglês em 1/1**; a suíte de capturas teve quatro casos aprovados e três falhos. O corpus nativo falhou em foco; os outros dois casos falhos são capturas de jornadas com asserção de igualdade. São resultados do CI lidos do artefato, não testes executados por este revisor.

O coordenador informou total global **49/55**, com seis falhas de foco/rolagem em correção na fonte 7. Não reconstituí o agregado dos demais shards e não declarei o total global aprovado.

## Veredito por código

| Código | Veredito neste parecer | O que a evidência permite afirmar |
|---|---|---|
| DEC-01 | Fechado por fonte e testes dirigidos; visual parcial | Query anterior e link direto preservam leitura/identidade. O fato retido e as quatro dimensões estão visíveis. A ação de localização do fato não está no recorte. |
| DEC-02 | Fechado no ponto de decisão antes de Continuar | Próximo alvo e prévia têm nomes distintos e completos em 1440/390, inclusive no cenário sem homônimos. |
| DEC-03 | Fechado por fonte e render | Ownership nomeia explicitamente o código desta tela do Atlas em PT/EN e mantém objeto/alvo identificados. |
| PC-01 | Fechado por fonte, teste dirigido e render | Comparação de outro manifesto mantém a ação indisponível e mostra a razão ao lado do botão, mesmo com revisão de código idêntica. |

### DEC-01 — leitura histórica

No PNG-02, o aviso de leitura anterior está acima de “Consulta executada”. O cabeçalho atual mostra revisão 444… enquanto o resultado mantém 222…, cobertura parcial e o caminho do objeto. A razão informa que ele só pode ser localizado no mapa da mesma leitura e que conteúdo/fontes antigos continuam disponíveis. Isso torna explícita a diferença entre o catálogo atual e o resultado retido.

No PNG-03, o painel mantém o fato, a fonte e as quatro dimensões independentes de confiança. Porém a captura termina antes do botão de localização e de sua razão. Não afirmo ter visto esses dois elementos no PNG. A guarda e a razão já foram revisadas na fonte; o cenário de fato retido após refresh está `passed` no runtime desta rodada. O PNG-06 mostra corretamente a indisponibilidade da leitura de um link direto sem substituí-la silenciosamente: identidade do fato e manifesto antigo permanecem legíveis.

### DEC-02 — prévia A e próximo alvo B

Os PNG-04 e PNG-08 mostram o ponto crítico **antes do clique**. “Próximo alvo v2/index.ts” e “Continuar prévia de atlas/index.ts” são distintos sem depender de hover, tooltip ou nome acessível. Em 390 px, a ação tem sua própria linha e o próximo alvo continua visível. O PNG-07 confirma o caso sem homônimos: prévia `atlas`, próximo alvo `atlas-route.ts`.

Os PNG-05 e PNG-09 mostram os painéis abertos: a prévia mantém seu caminho completo, a explicação de retenção de alvo/leitura e o cabeçalho distinto. A parte inferior contendo ambos os caminhos completos e a ação de substituição não está inteira no viewport. Portanto o fechamento visual é do cabeçalho e da identidade da prévia; a correção da substituição explícita está sustentada pela revisão de fonte e pelos cenários aprovados, sem alegação de que seus pixels inferiores foram vistos.

### DEC-03 — código da tela Atlas

O PNG-10 mostra em 390 px/PT “Código desta tela do Atlas” junto de “Preparar arquivos locais”, com `atlas-route.ts` em leitura e `atlas` como alvo. O PNG-12 confirma o rótulo em 1440 px/PT, e o PNG-14 mostra “Code for this Atlas view” em 1440 px/EN/dark. O PNG-15 mantém a distinção com a prévia aberta. O novo rótulo corresponde ao destino de implementação da tela Atlas e elimina a promessa anterior ambígua de ser o código do objeto.

A captura PT desktop veio do teste de corpus nativo cujo resultado pai é `unexpected` por foco. Ela continua sendo um render real inspecionado, mas não foi transformada em aprovação da jornada. Há também evidência PT móvel de teste pai `expected`, e o caso inglês foi aprovado.

### PC-01 — comparação de outro manifesto

No PNG-01, `atlas-route.ts`, “Inspecionar objeto” em aparência desabilitada e sua razão estão enquadrados juntos. O conteúdo da comparação permanece legível, sem convidar a localizar silenciosamente no catálogo atual. O manifesto declara mudança sintética de leitura com revisão de código e caminhos iguais; o cenário automatizado está aprovado. A revisão estática já havia confirmado `disabled` nativo, associação da explicação e guarda no callback.

**Correção de proveniência:** a imagem `continuity-comparison-incompatible-decision` está em `ui-flow-round-4`, run `47562972043`, com teste pai `expected`. Não encontrei essa imagem na galeria `ui-capture-round-4` consultada. Seu manifesto registra `detail-framed-for-review`: é um enquadramento dirigido de revisão. Não a apresentei como estado inicial sem rolagem nem como evidência derivada de um teste sintético 1440 falho.

## Confiança e origem observadas

Os PNG-03 e PNG-11 mostram autoridade, autoria, atualização da fonte e prova em campos separados; a nota explícita impede interpretar fonte em dia como prova registrada. No PNG-13, “Referência registrada” e a revisão preservada aparecem separadas da ação “Ler arquivo atual”, com retorno nomeado à afirmação. No PNG-14, a responsabilidade declarada e o acesso pela política também têm explicações separadas. São observações dos estados renderizados; não comprovam a veracidade de cada afirmação nem execução nativa de verificação.

Os cenários sintéticos exercitam a interface de produção com respostas declaradas. Não são prova de indexação, comparação Git, inferência, execução host ou entrega reais. O PNG-15, por exemplo, comunica honestamente zero arquivos na prévia; não documenta uma entrega efetiva.

## Correções apenas de foco precisam de novas imagens estéticas?

**Não exigem refazer a revisão estética inteira por si só.** As capturas da fonte 5 podem continuar sustentando as conclusões de texto, hierarquia e distinção A/B, desde que o diff posterior confirme mudanças restritas ao gerenciamento de foco/rolagem, sem alteração do conteúdo visível, layout, estilos ou estado da decisão.

Isso não dispensa a CI no novo hash. Foco e rolagem podem mudar o indicador visível, a posição de leitura e o que fica no viewport. Se a correção alterar qualquer um desses elementos nos estados avaliados, uma captura dirigida após a transição afetada é necessária para essa alegação. Não é preciso repetir todas as imagens de estética. Não inspecionei a fonte 7 nesta etapa e não atribuo a ela os PNGs da fonte 5.

Para uma alegação visual exaustiva dos controles inferiores ainda faltariam: fato histórico com botão/razão de localização no mesmo enquadramento; e painel de homônimos com os dois caminhos completos e o botão de substituição juntos em 1440/390. São limites da evidência recebida, sem novo defeito deduzido somente da ausência do recorte.

## Inventário dos originais inspecionados

Todos os hashes abaixo foram recomputados a partir dos arquivos originais e coincidem com as respectivas galerias. `expected`/`unexpected` referem-se ao teste pai; não são notas visuais.

| ID | Original | Run / teste pai | SHA-256 |
|---|---|---|---|
| PNG-01 | [atlas-v2-synthetic-continuity-comparison-incompatible-decision-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-continu-05f83-nchanged-production-channel-chromium/atlas-v2-synthetic-continuity-comparison-incompatible-decision-1440-light.png) | 47562972043 / expected | `367d18f14ba25eb01e2425e854e121101d0a44c00f0f8cac233a8c15d4b616d4` |
| PNG-02 | [atlas-v2-synthetic-continuity-historical-query-location-blocked-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-continu-89e57-ewer-map-production-channel-chromium/atlas-v2-synthetic-continuity-historical-query-location-blocked-1440-light.png) | 47562972043 / expected | `89502a82ea01b82f64e1154cd6c4d8327144243226b5c62dd150458dad9cea47` |
| PNG-03 | [atlas-v2-synthetic-continuity-historical-fact-location-blocked-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-continu-8cef0--refresh-production-channel-chromium/atlas-v2-synthetic-continuity-historical-fact-location-blocked-1440-light.png) | 47562972043 / expected | `80f9a65ce8876e204af9bb4b4c7ea41490ac0da4b7f335c0115686d740248003` |
| PNG-04 | [atlas-v2-synthetic-continuity-homonymous-header-decision-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-continu-a17a0--at-1440-production-channel-chromium/atlas-v2-synthetic-continuity-homonymous-header-decision-1440-light.png) | 47562972043 / expected | `ff666cd1b1a5be4531e0ea4a89e623e8be63ff6777fd714244cdd61ce9104056` |
| PNG-05 | [atlas-v2-synthetic-continuity-homonymous-preview-target-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-continu-a17a0--at-1440-production-channel-chromium/atlas-v2-synthetic-continuity-homonymous-preview-target-1440-light.png) | 47562972043 / expected | `3fbf91339921782acea378030dfb030449023a7a3b26af1c4e0d6aa4e0a28570` |
| PNG-06 | [atlas-v2-synthetic-continuity-direct-fact-reading-bound-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-continu-c2bc3--reading-production-channel-chromium/atlas-v2-synthetic-continuity-direct-fact-reading-bound-1440-light.png) | 47562972043 / expected | `6efc42b243ad29d7dc15e33737f616fffbf85f61ec88d39a23c517708224693e` |
| PNG-07 | [atlas-v2-synthetic-continuity-mobile-preview-a-target-b-decision-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-continu-d8c10-decision-production-channel-chromium/atlas-v2-synthetic-continuity-mobile-preview-a-target-b-decision-390-light.png) | 47562972043 / expected | `5f78e5a28a8b882a8979fbd4d610462797ffeee33bbcbf7b68c7559a2b6566ee` |
| PNG-08 | [atlas-v2-synthetic-continuity-homonymous-header-decision-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-continu-fbe78-n-at-390-production-channel-chromium/atlas-v2-synthetic-continuity-homonymous-header-decision-390-light.png) | 47562972043 / expected | `dffb7f83fc7337d28ee25105e30a644e6ca5d94c4a43a19d73c6536a0b2d4339` |
| PNG-09 | [atlas-v2-synthetic-continuity-homonymous-preview-target-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-continu-fbe78-n-at-390-production-channel-chromium/atlas-v2-synthetic-continuity-homonymous-preview-target-390-light.png) | 47562972043 / expected | `a712c17bcfee78ead88acddf864fe7e302b6e18572218cb747b2a572a2dadaf1` |
| PNG-10 | [atlas-v2-synthetic-ownership-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-capture-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-128b1-journeys-production-channel-chromium/atlas-v2-synthetic-ownership-390-light.png) | 47562975803 / expected | `92188f936a178577ae05e0997e75f62257a04720060f4cae67c31e1d52395c34` |
| PNG-11 | [atlas-v2-fact-detail-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-capture-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-fact-detail-1440-light.png) | 47562975803 / unexpected | `041e6ca3168dac38744f4d45bc6f99c88ab07f221510add97226d9ba2dde5540` |
| PNG-12 | [atlas-v2-ownership-document-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-capture-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-ownership-document-1440-light.png) | 47562975803 / unexpected | `2f76d49cebe6a6b4d20206d8d83513179317bd45464d7dff738ef2cbf1ba94f3` |
| PNG-13 | [atlas-v2-source-reference-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-capture-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-source-reference-1440-light.png) | 47562975803 / unexpected | `f22ec087ec2c856bdc77d6131676588616cec2a7f955c3add061725ce8228aed` |
| PNG-14 | [atlas-v2-synthetic-english-default-ownership-identity-1440-dark.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-capture-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-english-4ac6c--browser-production-channel-chromium/atlas-v2-synthetic-english-default-ownership-identity-1440-dark.png) | 47562975803 / expected | `0f8392ea3894c6371885e6f4f8c8bd572dada1ef4cb2043d1f202b8897c714fd` |
| PNG-15 | [atlas-v2-synthetic-english-default-ownership-preview-1440-dark.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-capture-round-4/packages/app-shell/e2e/test-results/orchestra-atlas-v2-english-4ac6c--browser-production-channel-chromium/atlas-v2-synthetic-english-default-ownership-preview-1440-dark.png) | 47562975803 / expected | `1a2261883c74c6e56ec82dc30f07b8dc4c3375ab8e9db733b466879a1fe881dd` |

## Integridade dos relatórios consultados

| Artefato | SHA-256 |
|---|---|
| [ui-flow-round-4/playwright-runtime.json](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-4/test-ci-evidence/playwright-runtime.json) | `0ebbb56f72ddd31ba93f16ea811f5f93bc2b483b2089c69476843612f79c20cd` |
| [ui-flow-round-4-gallery.json](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-4-gallery.json) | `02da0c579c13fc4064e24cc4110d5537b04dfd734cff8360217b577c561fed18` |
| [ui-capture-round-4/playwright-runtime.json](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-capture-round-4/test-ci-evidence/playwright-runtime.json) | `a1bd25ad0ea0af1313ba1a2cea920c2da73824f991b44b66ca6babdb46b6c036` |
| [ui-capture-round-4-gallery.json](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-capture-round-4-gallery.json) | `0adabec6818a9f624e1b2756b94eb5d64efcaa8f041b7a93841d93d3827ee6f4` |

## Limites operacionais desta revisão

Não executei o produto, navegador, testes ou typecheck localmente. Não editei produto/testes e não fiz mutações GitHub. Não reconstruí nem recortei as imagens. Somente os relatórios deste revisor foram escritos. Não houve tarefas humanas nem medição de tempo humano. As falhas de foco/rolagem permanecem um assunto de execução do novo hash e não são ocultadas pelo parecer visual favorável deste recorte.

