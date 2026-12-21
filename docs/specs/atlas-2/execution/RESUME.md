# Atlas 2.0 — encerramento técnico R33–R36

O [estado atual](CURRENT.md) e o [recibo de continuação](evidence/continuation-qualification.json#r36TechnicalCloseout) registram a execução encerrada sobre a fonte R36 qualificada. O [PR #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836) fica em draft.

- **RES-05:** p95 de **2 s para o primeiro mapa** pendente de aceite. A seleção também ficou acima da meta primária. O responsável encerrou os ajustes de desempenho da campanha.
- **AT2-UX-FIND:** 0/5 sessões reais. O [protocolo](UX-FIND.md) rege o vínculo do ambiente e a coleta. C05 segue **CLOSED**.
- **RES-07:** composição disponível para revisão no PR. O merge em dev requer autorização explícita.

O aceite global segue **NOT_GRANTED**.

---

# Ponto atual de retomada — R35

**Candidato funcional qualificado; medição completa revisada; performance ainda aberta.** Campanha **IN_PROGRESS / NOT_GRANTED**, performance **NOT_CERTIFIED**, humanos **0/5** e C05 **CLOSED**. Este bloco substitui a nota intermediária de R35; todo o histórico R34 e anterior permanece literalmente após o separador.

## Fonte e trabalho concluído

Fonte medida: `b96c055f5f416b246773cc05c07f6239d888f9e0`, branch `atlas-first-map`, sobre R34 `1dd9750` / dev fixado `528d34c`. O checkpoint R34 foi publicado em `5e7d184`; a composição intermediária do mesmo PR #1836 foi `d38334b`. O HEAD de revisão vigente e seus guards finais estão no [PR #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836). Ver [CURRENT.md](CURRENT.md) e [índice R35](evidence/r35/README.md).

O candidato implementa reuso de provas para folhas primitivas congeladas, comparação inicial sem serialização desnecessária, snapshot em signal com quatro publicações em batch e templates SVG por documento. Protocol/API pública/outputs nativos não mudaram. Sete caminhos incluem regressões e include E2E explícito de icons.ts.

Gates Linux concluídos: Server `47131498375` **16 testes/521 assertions**, UI/modelo `47132373967` **39/173**, tipos combinados `47132383743` **1 pass** incluindo E2E, página de produção `47132394330` **1 pass**, nove GETs e zero erros. Execuções e cleanups SUCCESS. Os dois PNGs únicos da página foram revisados. HTTP/SSE desse E2E são sintéticos. As falhas iniciais TS6307 e request/config continuam preservadas com suas correções, sem reclassificação.

## Medição R35 concluída — não repetir por documentação

[Run 47133493251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47133493251), snapshot `0bcf20c15fb5211da09fd0643662943881ab6c22`, único pai b96c055 e único delta `.ci-run.json`: **306/306 observações, 102 por operação**, três repeats, sem falhas/skips/retries/flaky. Auditoria independente **4.181 PASS / zero FAIL**, com **204/204 Event Timing** qualificados.

| Operação | Bitmap p95 | DOM p95 | Event Timing p95 | Meta |
| --- | ---: | ---: | ---: | ---: |
| Primeiro mapa indexado | 3.446,4 ms | 3.307,3 ms | Não aplicável | 2.000 ms |
| Escopo em cache | 402,7 ms | 156,5 ms | 124–132 ms | 500 ms |
| Seleção | 428,6 ms | 194,9 ms | 92–100 ms | 100 ms |

O escopo tem suporte no limite primário. A seleção possui suporte suplementar exatamente até 100 ms, sem margem, enquanto seu bitmap primário continua acima da meta. O primeiro mapa permanece acima de 2.000 ms. **RES-05 OPEN; NOT_CERTIFIED**. Não trocar relógios, descontar overhead, somar percentis ou promover workflow verde a aceite de desempenho.

O corpus tem **21.693 objetos / 71.120 arestas / 8.871 documentos** e manifesto `09100f42c6a44538f81a7a0cdfe2b155d6c26ffe47797d7bb247edaee937e479`, igual entre repeats. A consistência nativa mixed e as ausências originais continuam explícitas. O ZIP integral de 102.623.017 bytes e seus 354 membros foram preservados sem perda. Treze arquivos PNG foram abertos diretamente, cobrindo 11 classes; outros 293 foram vinculados por bytes idênticos, sem inflar inspeções.

A diferença descritiva do mapa R33→R35 é 3.497,3→3.446,4 ms. Ela não isola causalidade/corpus. Request, protocolos e instrumento são idênticos; dois arquivos do hospedeiro removem um perfil opt-in que estava desativado no baseline. Não repetir a afirmação ampla de harness integralmente idêntico da nota intermediária d38334b.

## Próxima intervenção sustentada

Ler [next-bottleneck.json](evidence/r35/reviews/next-bottleneck.json). Snapshot TTFB p95 1.500,3 ms; responseEnd p95 2.366,2 ms desde navegação; cauda por linha responseEnd→DOM p95 1.028,1 ms, com 31/102 acima de 800 ms. Review termina antes do snapshot em todos os pares; sua rede não é a última resposta nesta amostra. Não somar essas distribuições.

O corpo de 21.675.423 bytes cabe no limite de 64 MiB. A contagem histórica de budgets não demonstra admissão/hits do input R35: faltam telemetria real e atributos JavaScript que não sobrevivem ao JSON. Próximo passo finito: coleta Linux curta com fases read/capture/hash/catalog, eligibility/equality/clone/serialize, admissão/hits e trace de recebimento→parse/modelo→DOM; só então escolher outro patch e medir sua eficácia. Conservar leitura fresca/fingerprint. A latência fria de Ownership é uma frente separada.

A revisão independente também registrou uma [intercalação preexistente entre owners](evidence/r35/reviews/preexisting-stale-owner.json), ainda apenas inferida estaticamente, com roteiro mínimo de regressão. O signal não foi apresentado como correção desse fluxo. Confirmar essa sequência em teste antes de ampliar garantias de cancelamento.

Os guards intermediários de d38334b passaram: `47134278156` com 78 regras, zero gates/erros e 151 warnings do PR; `47134278124` com detector aprovado e execução funcional Own skipped. Conferir os checks do HEAD publicado no PR; não reatribuir o resultado intermediário. O merge sintético observado foi limpo com dev b2437db, mas o produto medido usa a base fixada.

Sem merge em dev, deploy ou execução local de produto. AT2-UX-FIND permanece **0/5**, duas tarefas por pessoa e ≥4/5 por tarefa em até 240 s sem orientação. O gate externo não substitui nem suspende o trabalho técnico. C05 está **CLOSED**.

---

## Histórico R34 e anterior preservado literalmente

# Ponto atual de retomada — R34

**Composição com dev qualificada; desempenho ainda aberto.** Campanha **IN_PROGRESS / NOT_GRANTED**, performance **NOT_CERTIFIED**, humanos **0/5**, busca histórica C05 **CLOSED**. Este bloco atualiza a retomada; todo o conteúdo anterior de RESUME, incluindo o checkpoint e histórico R33, está preservado literalmente após o separador.

## Fonte e qualificação que não devem ser repetidas sem delta

A fonte R34 é [1dd9750e2698020ba2c7b4c49f14a02303f8d4a0](https://github.com/gustavomhss/hugr-orchestra/commit/1dd9750e2698020ba2c7b4c49f14a02303f8d4a0), branch `atlas-integration-r34`, tree `d9c777d6563917c870307b7b593bd1021d4a4b95`. Pais: R33 `57a18d59fdee108850c6b80fa0ed8a51e7c8072d` e dev `528d34c0873a1286f9d7b18ca2bebe6dd16982bb`. Reutiliza a árvore do merge sintético GitHub `18d0540e99dd787f99d3adc2ee3fd71cb9cf23a9`; não é merge em dev.

O dev avançou 15 commits/148 caminhos desde `0802dd5`. A revisão independente confirmou os 148 caminhos exatos, sem extra ou ausência; somente `bun.lock` e `packages/core/package.json` têm alterações em ambos os lados. O merge preserva o export Atlas e os registros do lock, adotando o pin Lean 0.6.0 do dev. Os outros 146 caminhos correspondem aos blobs do dev. Modules/Atlas, app-shell/src, Client, Protocol e Server mantêm as árvores R33. [Revisão completa](evidence/r34/integration-review.json).

Os três gates focais passaram em Linux Actions, com execução e cleanup verdes:

| Gate | Run | Snapshot e resultado |
| --- | --- | --- |
| Tipos combinados | [47118003311](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47118003311) | `09d7ed18d5fa8ee66c168960c04dd986232dd8a4`; 1 pass, 0 fail; inclui E2E pelo script real do app. |
| Host Core | [47118324815](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47118324815) | `5d2020f1f91d782eef268259bf23682ec7fd6a05`; 4 pass, 80 assertions, 25 spawns Omni, controle positivo aprovado. |
| Consumidores | [47118334862](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47118334862) | `3596babc24cc28a94372d4940ed5f32dccc612ee`; 3 pass, 61 assertions; gerados instalados reproduzidos. |

Cada snapshot tem `1dd9750` como único pai e somente `.ci-run.json` de delta. Frozen install, requests, resultados, jobs, logs comprimidos e hashes estão no [índice R34](evidence/r34/README.md). A composição não exige novo produtor Atlas, geração Client ou repetição da suíte nativa inteira sem outro delta. Os guards finais precisam apontar para o HEAD publicado; os guards R33 não são reatribuídos a R34.

## Próximo objetivo: primeiro mapa

**RES-05 continua aberto.** A medição representativa vigente é R33, run `47106624728`, fonte `8b1fe45`, snapshot `fd09a085ed49ef77597b3d1c33173d2858f7190b`, 306/306 observações. Primeiro mapa bitmap p95 **3.497,3 ms / meta 2.000 ms**; escopo 384,9 ms / meta 500; seleção bitmap 406,4 ms e Event Timing 92–100 ms / meta 100, com limite suplementar sem margem. Esses números não foram executados na composição R34 e não são certificação física.

<!-- R34-FIRST-MAP-DIAGNOSTIC: BEGIN -->
**Diagnóstico focal de UI concluído; candidato posterior ainda sem qualificação neste registro.** [Run 47120442714](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47120442714), fonte `02525d3`, snapshot `da05126944a4f4a6cd1f19eebe0f24e20a2d37a0`: três navegações passaram, sem falhas/skips/retries/flaky; execução e cleanup Linux aprovados. O novo spec é isolado em `atlas-profile-r34` e passou os tipos E2E no run `47120408410`.

Os [originais e a análise](evidence/r34/navigation/README.md) preservam corpus idêntico entre repetições, três traces completos sem perda e três PNGs de bytes iguais, com um inspecionado diretamente. O intervalo resposta → observação DOM foi 690,7 / 665,3 / 669,0 ms. A [análise de UI](evidence/r34/navigation/ui-diagnosis.json) localiza trabalho de avaliação/montagem e comparação inicial do snapshot. O candidato [3cacd3d](https://github.com/gustavomhss/hugr-orchestra/commit/3cacd3d8c31f15797de957a522f9f14e84f7e30d), branch `atlas-first-map`, aplica o curto-circuito inicial, templates SVG por documento e regressão de glyphs/refresh. Retomar pelos gates `47130026918`/`47130035870`/`47130046718`, iniciados sem resultados afirmados aqui, e pela medição do candidato. Não repetir o diagnóstico por perda de contexto nem tratar três navegações como p95 ou ganho demonstrado.

A auditoria original preserva três FAIL de baseline vazio, além de 2.716 PASS. O [suplemento de reconciliação](evidence/r34/navigation/audit-reconciliation.json) prova que os três hashes correspondem ao diff da compactação de `.ci-run.json` pelo runner, com request semanticamente igual e preservação dos sources no cleanup. Não reescrever os FAILs históricos nem alegar que a árvore de preparação estava sem modificações.
<!-- R34-FIRST-MAP-DIAGNOSTIC: END -->

Usar os dados R33: responseEnd p95 2.208,9 ms desde navegação, corpo de 21.543.120 bytes e responseEnd → DOM p95 1.349,0 ms, sem somar percentis. A latência fria de Ownership permanece separada. Não reabrir C05, alterar budgets/probe ou retomar patches de cache/fingerprint rejeitados sem evidência nova.

O fechamento técnico segue RES-05/RES-07: revisão, correção da violação demonstrada, gates e registro do merge conforme autorização vigente. Composição qualificada não significa todos os resíduos encerrados. O gate humano externo permanece 0/5 e exige ambiente real vinculado; não é substituído por agentes e não suspende trabalho técnico executável. Não houve merge em dev ou deploy por este checkpoint.

---

## Histórico anterior preservado literalmente — checkpoint R33 `57a18d5`


# Ponto atual de retomada

Consulte [CURRENT.md](CURRENT.md) para a continuação **R33**. Campanha **IN_PROGRESS / NOT_GRANTED**, desempenho **NOT_CERTIFIED** e humanos **0/5**, com ambiente dos participantes ainda não vinculado. A busca histórica de C05 está **CLOSED** por confirmação do responsável. Não reiniciar essa busca nem interpretar os estados globais antigos como uma nova fila de implementação.

O baseline qualificado de integração é `1391ebfa7da4ca2955155f164ada6999f3f69228`, com `dev` `0802dd57fc8fa8d1cb087591f833c24be07bc5e9`; `unwrap(snapshot)` foi aplicado e seus gates funcionais/tipos R32 passaram. R33 concluiu o [diagnóstico HTTP nativo](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47101549099), fonte `3a52a01cffbd38c2d7c162272c3c7ce1bdbd5e5d`, com uma preparação, três leituras aquecidas e 620 pilhas brutas. Isso não é uma população de p95. A [prova focal de AtlasPage](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47101732775), fonte `b35f5e544c84d97cd36b494d30b8a769cd823ddf`, passou em produção com HTTP/SSE sintéticos; os [tipos combinados](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47101742063) passaram, **incluindo E2E**, conforme o comando realmente executado. Não é qualificação de store nativo, desempenho ou pessoas.

O candidato de catálogo `4d64c5d6bdd711bc3fec4d51de526ca7d18b7868`, branch `atlas-catalog-r33`, passou [qualidade](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47104967982) e [produtor oficial](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47104975630). O único bundle alterado, `surface.js`, foi verificado e instalado em `8b1fe45b195789ccc5f75b68c389c3eec844e94a`. A [coleta representativa](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47106624728), snapshot `fd09a085ed49ef77597b3d1c33173d2858f7190b`, concluiu com o request histórico idêntico, 306/306 observações, três testes aprovados e zero falhas/skips/retries. P95 bitmap: primeiro mapa 3.497,3 ms, escopo 384,9 ms e seleção 406,4 ms; Event Timing de seleção 92–100 ms e escopo 116–124 ms. O primeiro mapa continua acima de 2.000 ms; seleção tem suporte numérico suplementar no limite, sem certificação física/global ou ganho causal atribuído ao memo. Não foi adotado cache HTTP adicional nem remoção do fingerprint fresco do índice. A análise do primeiro repeat limpo R32 atribui ao probe 0,920% do dispatch observado, sem justificar uma nova intervenção no instrumento.

A composição limpa `537eadaecf6b72367f8d9ca7639dd04e130aeea7` contém os quatro arquivos previstos e está qualificada funcionalmente; guards 47107104369 e atlas-guard 47107104501 passaram; neste último, somente o detector executou, com build/Own guard skipped. Árvores de Atlas, app-shell/src e configs foram vinculadas ao produto medido em `8b1fe45`. O consumidor 47107116736 passou na tentativa 2, com 3 pass, 0 fail e 61 assertions; a tentativa 1 permanece como falha HTTP 403 em Setup Bun antes dos testes. O cleanup da tentativa 2 concluiu com a branch já removida pela primeira tentativa. A verificação E2E adicional 47107558910 passou e é redundante; o gate combinado já cobria E2E. A coleta representativa também está concluída e preservada em evidence/r33/performance/. Próximo foco técnico: primeiro mapa acima da meta e qualificação de desempenho restante; não repetir a coleta por mudanças documentais. O diagnóstico opt-in e seu spec ficam na branch `atlas-profile-r33`. O fechamento técnico segue RES-07, revisão, gates, conflitos e autorização vigente; o gate humano externo permanece separado e não é concedido por agentes. Os [vínculos e decisões R33](evidence/r33/source-and-gates.json) e as evidências referidas em CURRENT fixam os limites. Nenhum merge/deploy é autorizado por esta atualização.

Os registros abaixo preservam literalmente o histórico anterior e não redefinem o estado atual.

---

# R29 — sessão retomada, correção incorporada e leitura nativa em diagnóstico

A sessão **Atualização Atlas 2.0** foi recuperada no draft [PR 1784](https://github.com/gustavomhss/hugr-orchestra/pull/1784). A correção [59ed33d](https://github.com/gustavomhss/hugr-orchestra/commit/59ed33de57910218c9c58f2a5b0926165fe31e98), tree `58d5ea5f7288cc04bf369f10f0a17432a16ddc65`, foi adotada em `atlas-foundation`: reuso da resolução de endpoints em cada projeção, estabilização do detalhe do objeto selecionado e eliminação de trabalho por relação descartada, com dois testes de regressão semântica. **O ganho de latência não foi estabelecido.**

**Campanha IN_PROGRESS; aceite NOT_GRANTED; performance NOT_CERTIFIED; C05 NOT_VERIFIABLE (`factCount:null`); UX-FIND 0/5 humanos.**

## Qualificação concluída da fonte 59ed

| Evidência | Resultado |
|---|---|
| [Unidades focadas](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46964194359) | 22 PASS, 0 FAIL, 80 assertions. |
| [Tipos combinados](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46964206998) | Sete pacotes; 1 PASS, 2 filtrados, 0 FAIL. |
| [UI de produção](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46964214072) | Dois cenários PASS; zero skips, retries, unexpected ou flaky; seis imagens distintas revisadas em resolução integral. |
| [Guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46965434412) / [Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46965434561) | PASS para 59ed; 78 regras, 0 gates, 0 erros e 84 warnings existentes. |

O [registro R29](evidence/r29-continuation-qualification.json) fixa fontes, snapshots, runs e limites. A [revisão visual focal](evidence/r29-ui-review.json) identifica as seis imagens e o artefato exato, preservado em [r29-ui.zip.xz](evidence/r29-ui.zip.xz). Esses cenários sintéticos e de corpus derivado não demonstram C05, encontrabilidade humana ou desempenho do checkout inteiro.

## Benchmark: duas tentativas preservadas, coleta incompleta

A fonte de produto é `59ed33de57910218c9c58f2a5b0926165fe31e98`; ambas as tentativas usaram exatamente o snapshot `528b4d1d0a3b2b9ce43b503cf3f437580c19e4eb`, sem alterar corpus, protocolo, metas ou retries do teste.

1. [Run 46965271682](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46965271682): SIGTERM/exit 143 e sinal de encerramento do runner após prontidão nativa. O upload foi pulado; não há artefatos ou medições retidas. A quantidade de amostras executadas é desconhecida. Cleanup da branch PASS; cleanup nativo e preservação final do store não verificáveis. O [registro da interrupção](evidence/r29-interrupted-performance.json) preserva a evidência disponível. A pressão de memória não comprova OOM; o fixture/runtime nativo e as fontes de indexação eram byte-idênticos ao R28 bem-sucedido e já operavam perto da capacidade.
2. [Única repetição de infraestrutura, run 46967616971](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46967616971): **2 observações, 1 falha e 303 amostras não tentadas**, das 306 planejadas. O terceiro primeiro mapa permaneceu carregando durante a assertion de 10 segundos. Escopo e seleção não foram observados; as outras duas repetições não rodaram. A [revisão do retry](evidence/r29-performance-retry-review.json) e o [arquivo original compactado](evidence/r29-performance-retry.zip.xz) preservam recibos, trace, capturas e contagens. O cleanup nativo foi confirmado para a repetição 0, com store e fontes preservados, somente o índice gerado removido e saída real 0, sem sinal.

**Não há novo p95 qualificado, ganho demonstrado ou comparação representativa contra R28.** Os dois limites de recebimento de bitmap observados, 10.178,3 e 8.884,9 ms, pertencem à coleta parcial e não substituem a população contratada. O trace registra aproximadamente 7.776, 6.119 e 8.875 ms de espera por headers de snapshot. Na terceira navegação, a conclusão do corpo e do review ainda não estava registrada; o controller aguarda ambos antes de publicar o modelo. As duas imagens úteis mostram o mapa e a captura da falha mostra “Carregando o Atlas...”, sem erro explícito. Isso localiza uma espera no caminho de leitura anterior à montagem do workspace, sem atribuir causa exclusiva, OOM ou regressão ao patch de UI.

Os últimos p95 completos continuam sendo os da fonte **985cbc25c338fe754b4cf0c8fe891b91c5132237**, [run 46907535052](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46907535052): mapa **4.205,2 ms**, escopo **494,9 ms** e seleção **536,8 ms**. Não medem a fonte 59ed. O ajuste anterior do medidor em 780b já estava na base 8dd, portanto uma futura comparação também não isola causalmente o patch de produto. Esses relógios incluem automação e captura; não são paint puro ou INP.

## T2 e próximo ponto de retomada

O spec nativo de C06/T2 permanece isolado na fonte [cb7573e](https://github.com/gustavomhss/hugr-orchestra/commit/cb7573ec5513ea1610bb14355b44925fce3f6588), branch `atlas-finding-proof`, sem incorporação em `atlas-foundation`. Ele foi preparado para verificar relações e bytes reais no percurso `chapter-route.tsx → atlas.tsx → workspace.tsx → workspace-content.tsx → ownership-document.tsx`. [Tipos E2E do candidato exato](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46975744887): **1 PASS, 2 filtrados, 0 FAIL**; cleanup da branch PASS. **UI UNQUALIFIED; prova T2 NOT_ESTABLISHED.**

A [primeira execução](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46967425955), fonte 50cbcba, ficou em “Escolha um projeto”: o seed de layout global não selecionava o diretório no escopo do servidor nativo. O deadline real de 25 minutos terminou em SIGKILL, sem cleanup nativo verificável. A [revisão](evidence/r29-t2-first-review.json) e o [artefato original compactado](evidence/r29-t2-first.zip.xz) preservam essa falha. O candidato a4 corrigiu a chave do layout, mas sua [UI](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46974183448) terminou por SIGTERM/143 e shutdown do runner logo após prontidão nativa, sem artefatos. Seu gate de tipos encontrou TS6307; cb removeu os imports que escapavam do projeto E2E e passou tipos, preservando a chave equivalente e as verificações. A [qualificação T2](evidence/r29-t2-qualification.json) separa as fontes, resultados e limites: nenhum desses runs comprova o percurso na interface.

O próximo alvo técnico é diagnosticar a capacidade da preparação nativa e o caminho vivo de `/api/atlas/snapshot` e `/api/atlas/review`, incluindo leitura nativa, admissão/hits do cache e serialização, antes de outra execução nativa completa. Os dois encerramentos do runner ocorreram perto da capacidade de memória, mas a causa permanece não estabelecida. O cache por handler tem retenção comprovada por inspeção de fonte, mas hits reais continuam desconhecidos. Remover apenas o `Promise.all` não é uma correção suficiente: o loading do mapa e a disponibilidade de ações dependentes de review precisam continuar coerentes.

Manter o teste T2 isolado até obter evidência funcional de UI após o diagnóstico; tipos e revisão estática não substituem essa prova. Manter C05 não verificável até existir evidência idônea da projeção raiz e seguir as condições do protocolo humano existente. A nota de fonte em [UX-FIND](UX-FIND.md) explicita o intermediário `workspace-content.tsx`; decisão histórica C06, corpus, requisitos e 0/5 sessões permanecem preservados.

---

## Histórico anterior preservado literalmente — fonte 59ed / blob f36faa

# R28 — medidor qualificado e preservação corrigida

A continuação da sessão peixe34 qualificou uma correção limitada do medidor na fonte **780b034421fbe02afce998e8c9cd755a08baa313**. A espera pelas fontes e a inspeção anterior ao screenshot passaram a compartilhar uma avaliação no navegador. Isso elimina uma chamada de automação por captura, mantendo os matchers seriais, a preparação, o clique confiável, os relógios, o screenshot e a revalidação posterior. O ganho em milissegundos ainda não foi medido.

O [teste do medidor](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46940721212) passou com **1 teste, 2 amostras observadas, zero falhas e zero retries**. Os dois PNGs foram inspecionados em resolução integral e mostram o mapa e a seleção esperados na UI de produção com dados sintéticos. O [gate de tipos E2E](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46940732502) passou com **1 teste, 2 filtrados e zero falhas**. Ambos os cleanups das branches temporárias passaram. O [registro de qualificação e restauração](evidence/r28-measurement-qualification.json) fixa fonte, snapshots, requests, artefatos e limites.

A correção dos quatro logs soltos foi publicada em **f4af2862c99fda04e8b1056af0ba8e1c0cc69663**, preservando seus bytes em gzip e os originais no histórico. Os [guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46940257062) passaram com 78 regras, zero gates e zero erros; o [Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46940257031) também terminou com sucesso. Esses resultados identificam o commit documental f4af; a qualificação do medidor identifica separadamente a fonte 780b.

**Campanha IN_PROGRESS / NOT_GRANTED; performance NOT_CERTIFIED; C05 NOT_VERIFIABLE; UX-FIND 0/5 humanos.** Esta correção não altera o runtime do produto, os critérios de aceite ou os resultados do normal 985. Ela não certifica os budgets e não repete a coleta de 306 observações. As frentes restantes são os requisitos de desempenho, a preparação técnica C05 e do protocolo UX-FIND seguida das cinco sessões reais, e a composição/qualificação da integração final. O experimento de frames permanece suplementar.

---

## Registros anteriores preservados literalmente

# R28 — reconciliação documental dos registros publicados

Este prefácio e os registros atuais de campanha, continuação e 22 entradas de WP foram preparados novamente a partir dos registros publicados em `07561ad06bb18a3d49ddd3ccca6b0097ec032263`, preservados sem mudanças na base posterior `7db20fb07d19509c19d1ca9a2d76ec46085775bd`. O [mapa de reconciliação](evidence/r28-registry-reconciliation.json) identifica os blobs e os campos anteriores; os critérios, históricos, protocolo humano e demais requisitos de aceite foram preservados. Este é um novo candidato documental. Ele não recupera nem publica o rascunho perdido de 47 arquivos e não afirma adoção da branch ou atualização do PR.

O [checkpoint R28 preservado](evidence/r28-recovery-checkpoint.json) continua sendo a evidência dos resultados já concluídos: normal source985 com 306/306 observações em três repetições; captura, integração isolada, instrumentação e diagnóstico de cache com suas próprias fontes e limites. O [índice de preservação](evidence/r28-preserved-evidence-index.json) mantém os seis blobs exatos disponíveis. O pacote completo de suporte continua pendente.

Os quatro logs oficiais de CI publicados como arquivos `.log` soltos foram preservados em arquivos gzip reais, determinísticos e reversíveis. O [índice de preservação dos logs](evidence/r28-log-preservation.json) registra os blobs, tamanhos e hashes originais, as identidades dos arquivos `.log.gz` e a recuperação byte por byte. Os nomes antigos no checkpoint congelado são resolvidos no commit imutável `07561ad06bb18a3d49ddd3ccca6b0097ec032263`, com links explícitos no novo índice; o conteúdo e os resultados desses logs permanecem idênticos.

O benchmark normal permanece **NOT_CERTIFIED** pelos p95 de primeiro mapa e seleção, que excedem seus respectivos orçamentos: 4.205,2 ms e 536,8 ms no recibo de bitmap. O p95 agregado de escopo, 494,9 ms, atende numericamente ao alvo de 500 ms. Seus p95 por repetição (513,6 / 505,9 / 442,6 ms) e cinco amostras acima de 500 ms são observações descritivas; o protocolo não exige zero excedências. Esses relógios incluem automação, asserções e captura; não medem isoladamente apresentação física, paint puro ou INP. Conforme PLAN§15/§17/§19, runtime idêntico, corpus/snapshot fixado e delta editorial revisado podem compor a prova no escopo declarado: publicar evidências não exige repetir o benchmark a cada documento e não equivale a medir este novo checkout.

O experimento nativo de frames é suplementar e não acrescenta um gate de aceite AT2. Ele não tem coleção aceita nem p95. A [atualização posterior do provedor](evidence/r28-frame-timeout-followup.json) documenta que o job excedeu o limite de 45 minutos e complementa a observação histórica de 17:15 UTC preservada no checkpoint, sem reescrevê-la. A causa e a fase internas continuam desconhecidas; a população de 306 era planejada, e as contagens observadas e o cleanup nativo continuam sem comprovação. Não há repetição automática autorizada por este registro.

Campanha e todos os WPs seguem **IN_PROGRESS**, aceite global **NOT_GRANTED**, C05 **NOT_VERIFIABLE** com `factCount:null`, e sessões humanas **0/5**. Integração isolada não equivale a promoção para a feature, merge no destino ou deploy. Os próximos trabalhos concretos são os requisitos de desempenho ainda abertos, o suporte completo de evidências e a preparação técnica C05 seguida das cinco sessões reais. O experimento suplementar de frames só será retomado se houver uma nova pergunta diagnóstica concreta.

---

## Registro anterior preservado literalmente — base 07561

As visões “atuais” abaixo são históricas em relação a esta reconciliação. Todo o conteúdo anterior foi mantido byte por byte.

# Atlas 2.0 — continuação da sessão peixe34

## Checkpoint atual — R28

O contexto da sessão **peixe34** foi recuperado e o trabalho foi retomado no draft [PR 1784](https://github.com/gustavomhss/hugr-orchestra/pull/1784). A fonte de produto medida é **985cbc25c338fe754b4cf0c8fe891b91c5132237**. Este commit acrescenta documentação e evidências; seus novos arquivos alteram o corpus do checkout, portanto a medição anterior não é automaticamente transferida para ele.

**Campanha IN_PROGRESS / NOT_GRANTED; performance NOT_CERTIFIED; C05 NOT_VERIFIABLE; UX-FIND: 0/5 humanos. Sem merge em dev ou deploy.**

### Trabalho concluído

- Correções do cache HTTP publicadas em **985**: APIs públicas do Effect, narrowing de tipos e comparação que preserva a ordem das chaves. Toda chamada continua fazendo uma leitura nativa fresca.
- [HTTP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46906741978): **11 PASS / 357 assertions**. [Tipos combinados](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46906751349), [guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46906738085) e [Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46906738424): **SUCCESS**.
- [Normal R28](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46907535052): **306/306 observações**, três repetições, zero falhas, ausências, retries ou gaps. Os 14 grupos RGBA foram revisados em tamanho integral, cobrindo as 306 observações.
- [Captura diagnóstica](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46907049039): **108/108**, com 12 grupos RGBA revisados, mantida na fonte **35b** e no seu escopo R27 equivalente.
- Integração isolada **5dc**: revisão de fonte e quatro gates focados PASS; as 74 saídas do Client coincidem, sem alteração gerada. Não foi promovida para atlas-foundation.
- [Cache nativo](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46926471479): **3 leituras frescas / 1 serialização / 1 admissão / 2 hits / 0 fallbacks**, três respostas canônicas idênticas de **21.215.578 bytes** e cleanup completo. Esse resultado pertence à factory diagnóstica em **86e/d11**, sem atribuição de latência ao normal **985**. [Types corrigido](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46927996446) passou em **8909/3e8**; não relabela o ensaio nativo.

### Resultado do normal R28

| Operação | Meta p95 | Recibo de bitmap p95 | Observação DOM p95 |
|---|---:|---:|---:|
| Primeiro mapa útil | 2.000 ms | 4.205,2 ms | 4.015,9 ms |
| Escopo em cache | 500 ms | 494,9 ms | 257,4 ms |
| Seleção local | 100 ms | 536,8 ms | 326,7 ms |

O p95 agrupado do escopo fica abaixo de 500 ms, mas as repetições são **513,6 / 505,9 / 442,6 ms** e **5/102** recibos excedem 500 ms. Primeiro mapa e seleção permanecem acima dos limites de recibo. Esses relógios incluem automação e não isolam paint, apresentação física ou INP. A fonte **985** tem 17.628 arquivos; o snapshot medido **e8ff** tem 17.629, incluindo o request de CI.

### Experimento suplementar e limite de preservação

A sonda **7464** passou a qualificação **instrumental em fixture sintética**, com 31 PNGs e 24 grupos RGBA revisados, sob as hipóteses de relógio registradas. O [ensaio nativo completo](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46920971834) terminou como **cancelled**, após **falha em Run tests e upload pulado**. Na consulta de **2026-12-02 às 17:15 UTC**, não havia artefatos e o log retornava HTTP 404. O cleanup da branch temporária passou; o cleanup interno nativo não é verificável. O check registra uma anotação, cujo conteúdo não foi acessível pelo conector. Causa, autor do cancelamento, fase interna, contagens executadas e p95 são desconhecidos. **306 é somente a quantidade planejada.**

O workspace original desta continuação ficou indisponível antes da publicação e revisão integral do rascunho de 47 arquivos. Uma reconexão posterior não continha os diretórios originais. Este checkpoint remoto preserva os resultados verificados, as respostas oficiais disponíveis e os blobs já transferidos. **A consolidação completa dos registros de campanha/work packages e o pacote de suporte ainda estão pendentes.** Nenhum produto, teste do repositório, typecheck, build ou gerador foi executado localmente; houve processamento offline de evidências.

[Registro verificável](evidence/r28-recovery-checkpoint.json) · [Runs oficiais](evidence/r28-recovery-runs.json) · [Originais preservados e restauração](evidence/r28-preserved-evidence-index.json)

## Registro anterior preservado integralmente

O texto abaixo é o histórico anterior a esta continuação. Suas seções chamadas “atual” pertencem àquele registro; o checkpoint acima informa os resultados novos e os limites de publicação.

---

# Atlas 2.0 — retomada da sessão pudim2

## Checkpoint atual — R28: cache da resposta HTTP em qualificação

A sessão **Summarize Diagnostic Findings** foi retomada e o R27 normal terminou
com **306/306 observações**, três repeats completos, nenhuma falha, descarte ou
retry. O [run 46852824691](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46852824691)
passou como execução, mas permanece **NOT_CERTIFIED** nos três orçamentos:

| Operação | Meta | p95 de recebimento do bitmap |
|---|---:|---:|
| Primeiro mapa indexado | 2.000 ms | 4.798,1 ms |
| Navegação de scope em cache | 500 ms | 504,5 ms |
| Seleção local | 100 ms | 539,0 ms |

São 102 observações por operação; p95 por nearest-rank, posição 97.
Os 306 PNGs estão presentes, com 22 grupos de bytes distintos revisados.
A revisão confirmou o mapa e a seleção esperados; todos os cleanups passaram.
O delta pós-DOM até recebimento da captura foi de pelo menos 146,3 ms nas
seleções observadas. Esse resultado limita esta medição instrumentada; não é
um limite teórico de paint.
[Revisão terminal independente](evidence/r27-terminal-independent-review.json) ·
[Originais completos, compactação sem perdas e hashes](evidence/r27-terminal-evidence-index.json).

O [diagnóstico de CPU 46854466868](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46854466868)
também concluiu e manteve uma finalidade separada do benchmark. Das 6.039
pilhas quentes, 3.980 são atribuídas exclusivamente ao encoding canônico de
sucesso HTTP; 3.783 dessas passam pela validação/transformação SchemaAST.
A superfície nativa responde por 1.998 pilhas. Os tempos do profiler incluem
seu próprio custo e não são usados como tempos HTTP ou amostras de performance.
[Contagens e atribuição](evidence/r27-profile-function-findings.json) ·
[Verificação dos perfis originais](evidence/r27-profile-verification.json).

R28 implementa uma entrada privada por instância de AtlasHandler. Toda chamada
continua lendo o snapshot nativo antes de considerar reutilização. A admissão
exige contexto, identidades e igualdade estrutural completa; o encoder canônico
valida a mesma captura independente que será retida. Erros e entradas
inelegíveis invalidam o cache e seguem pelo builder HTTP existente.
O texto tem limite de 64 MiB, com limites adicionais de peso lógico, membros e
profundidade para o input. Não há novo contrato público, alteração do nativo
ou novo gerado. [Plano, limites e requests](evidence/r28-response-cache-plan.json).

Os dez casos HTTP e os tipos completos de Schema/Core/Client/Server/app/session-ui/ui
estão preparados para Actions. O benchmark normal de 306 observações será
executado somente após esses gates e os guardrails. **Nenhum ganho de R28 foi
antecipado.** As variantes de captura seguem em branch diagnóstica separada,
com o caminho normal preservado.

C05 permanece **NOT_VERIFIABLE**: os 190 documentos Genesis e as 596 entradas
do Atlas legado têm origens distintas e não comprovam a projeção do Orchestra.
UX-FIND permanece **0/5 humanos**. Campanha **IN_PROGRESS / NOT_GRANTED**;
sem merge/deploy ou reinício do app do dono.

## Checkpoint anterior — R27: witness nativo qualificado

A fonte nativa `5cf698c077f8d3209052c8a1d76b39c5af2c80e1` conserva a leitura
fresca final de HEAD e bytes do índice sem reconstruir paths, árvore e diff
sem consumidor. Três regressões com Git real cobrem índice, HEAD e falha Git.
O produtor conferiu 374 fontes, dois locks e 24 saídas, geração dupla idêntica
e 14 declarações públicas intactas. O instalado
`8fce133ce7ffd9c2bf1fd5e28cc977d02c8e8436` incorpora somente o surface.js
produzido no Actions. [Proveniência](evidence/r27-generated-provenance.json).

Os cinco gates de fonte e instalação passaram: qualidade nativa com
4.597 PASS, 17 SKIP, 3 TODO e zero falhas; tipos e 13 guards; transporte;
tipos E2E; produtor; e consumidor instalado com 6 PASS / 203 assertions.
Todos os cleanups passaram.
[Vínculos imutáveis e logs](evidence/r27-source-qualification.json).
O benchmark normal usou snapshot `553eb4cab1756b7a0d5fdb186f676a71465f22bc`,
filho direto do instalado, com somente .ci-run.json de diferença.
Seu resultado terminal está consolidado no checkpoint atual.

R26 terminou em FAILURE / NOT_CERTIFIED, com uma tentativa, 0/306 observações
e nenhum p95. O mapa correto apareceu 285,776 ms depois da assertion de 10 s.
Os quatro recursos envolvidos receberam HTTP 200; o cleanup passou.
[Revisão terminal R26](evidence/r26-terminal-independent-review.json) ·
[ZIP original preservado](evidence/r27-preserved-evidence-index.json).

## Checkpoint anterior — R26: captura completa do Git na preparação

O benchmark C59 terminou antes de medir: a listagem Git excedeu o limite de
stdout do preparador por 96 bytes. O snapshot e a indexação concluíram; o
handshake READY não ocorreu. A rodada e seus originais estão consolidados
em [R25.2](evidence/r25c-final-qualification.json), publicados no commit documental
`c831172f5210d61185c089f33840b48b457fbe13`.

R26 recebe a saída integral do mesmo comando Git em um arquivo temporário fora
do checkout, fecha o descritor, lê os bytes e remove o temporário. Mantém
argumentos, cwd, stderr, falha não zero, UTF-8 e parser. O delta do runtime é
explícito: **8 de 9 inputs vinculados permanecem exatos**. O protocolo, o helper
de relógio, o spec normal, o corpus completo, SCIP, budgets, repeats, retries e
prazos permanecem iguais. A correção não altera App, código nativo ou gerados.
[Plano e hashes](evidence/r26-git-transport-candidate.json).

O teste novo usa uma listagem Git real acima de 1 MiB e verifica todos os bytes,
paths e SHA; outro caso verifica uma falha Git real e limpeza. Os dois casos
entram no comando existente de transporte, junto dos dois testes SSE. Esse gate
e o programa completo de tipos E2E devem passar no Actions antes de disparar
o mesmo benchmark normal de **306 observações**. Nenhum desses resultados está
antecipado nesta publicação. O PASS focal do painel C59 permanece no seu alcance.

Campanha **IN_PROGRESS / NOT_GRANTED**, C05 **NOT_VERIFIABLE**, humanos **0/5**.
Sem merge/deploy, teste local ou reinício do app do dono. A proposta estática
NATIVE-1 não foi aplicada.

## Checkpoint anterior — R25.2: painel aprovado, preparação normal bloqueada

A fonte qualificada é `c59cb563c05ee71973576d755157bf38edf0e771`, árvore
`6d00ea4e2f1c7de4ad62f19e223797c106800453`. O produto continua byte a byte
igual a R25 `b84ca98c57d067a46a89848dec4fe7c3953a6091` nos cinco arquivos
alterados; os dois seguimentos corrigiram somente o cenário do teste focal.
Este checkpoint documental não é uma nova fonte de produto ou de medição.

- [Tipos E2E atuais](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46806788690):
  **1 PASS / 0 FAIL / 2 casos filtrados**, programa E2E completo, cleanup PASS.
- [Inspector de produção](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46806797591):
  **1 PASS / 0 FAIL**, 1 worker, 1 repeat, 0 retries. As quatro capturas reais
  passaram pela revisão do root e pela revisão independente. Os 137 arquivos
  declarados do corpus foram conferidos por path, bytes, SHA256 e blob Git.
  O cenário concluiu seleção, rolagem externa/interna, resize e fechar/reselecionar/fechar,
  com identidade preservada, cleanup concluído e sem erros de página ou limpeza.
- Tipos completos R25 **3 PASS**, projeção/modelo **17 PASS / 58 assertions**
  e helper sintético **1 PASS** permanecem nos respectivos alcances. O E2E recém-executado
  cobre a parte alterada do programa de tipos; não há nova execução agregada dos três casos.

Os controles do painel ficam visíveis nas quatro imagens. A área interna mede
140/60/236/204 px. Antes de fixar o painel, o corpo de 60 px recorta parte do
parágrafo; na captura 1024×800, a mensagem de Fatos está parcialmente recortada
na posição atual da rolagem. O corpo permanece rolável. Essas limitações visuais
estão registradas e não equivalem a aceite humano. A barra mede 62 px em todos
os frames; o teste não afirma que ela mudou de altura.
[PNGs, geometria e originais](evidence/r25c-scoped-evidence-index.json) ·
[Revisão independente](evidence/r25c-ui-terminal-independent-review.json) ·
[Revisão do root](evidence/r25c-ui-root-review.json).

O [benchmark normal atual](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46808206719)
terminou **FINAL_BLOCKED_PREPARATION_ENOBUFS / NOT_CERTIFIED**, snapshot
`1da6ea38816df4978e119c12c02989fe7bf2f228`, filho direto de C59 com somente
`.ci-run.json` de diferença. Foram **zero tentativas e zero observações** das
306 previstas: 1 FAIL, 2 repeats não executados, nenhum p95 e nenhum PNG medido.
A indexação concluiu 8.738 documentos e o snapshot foi construído; a contagem
preparatória `git ls-files -z` falhou no limite de stdout antes do handshake READY.
A listagem derivada da árvore do snapshot mede 1.048.672 bytes, 96 acima de 1 MiB.
O processo nativo saiu com code 1, signal null, antes do deadline e sem corte de stdio.
Os três flags de preservação/limpeza nativa estão true no recibo standalone;
o recibo final contém apenas receiptPath porque a inicialização rejeitou antes
de entregar o handle ao teste. O cleanup do workflow passou.

O perfil conserva 1440×900, 3 repeats ×34 amostras ×3 operações, workers1 e retries0;
nove inputs de protocolo/instrumentação eram exatos nesta execução. A correção
de transporte será uma fonte separada, preservando corpus, relógios, metas e prazos.
R24 continua histórico, com 68/306 observações; seus tempos parciais não são R25.
[Revisão terminal independente](evidence/r25c-performance-terminal-independent-review.json) ·
[Originais completos e inventário](evidence/r25c-performance-evidence-index.json) ·
[Qualificação consolidada](evidence/r25c-final-qualification.json).

Campanha **IN_PROGRESS / NOT_GRANTED**, C05 **NOT_VERIFIABLE**, humanos **0/5**.
A busca no GitHub/Mac foi concluída; Genesis e legado não certificam a projeção
atual do projeto. Nenhum produto, teste, typecheck, build ou gerador foi executado
localmente; o app do dono não foi reiniciado. Sem merge ou deploy.

## Checkpoint anterior — R25.2: resultado correto do redimensionamento

R25.1 confirmou o fallback e produziu três capturas reais: seleção, antes de
fixar o painel e leitura interna após rolar. O inspector passou de 375 para 551 px
e o corpo rolável de 60 para 236 px; o cleanup concluiu. A execução terminou
com falha porque o teste exigia que a barra crescesse ao reduzir a largura,
embora a CSS permita que ela conserve 62 px. A quarta captura e a sequência
final não foram alcançadas. [Falha e capturas preservadas](evidence/r25b-scoped-evidence-index.json).

Este seguimento mantém o produto R25 e as mesmas janelas 1440×800/1024×800.
Corrige somente a assertion sem requisito: confirma o viewport real e conserva
a captura original que exige controles visíveis abaixo da barra e corpo rolável.
[Plano R25.2](evidence/r25c-inspector-resize-candidate.json). A aprovação completa
do spec e do programa E2E ainda está pendente no Actions.

O benchmark normal continua em 1440×900, com 306 observações e os limites
originais. Campanha **IN_PROGRESS / NOT_GRANTED**, C05 **NOT_VERIFIABLE**,
humanos **0/5**, sem merge/deploy.

## Checkpoint anterior — R25.1: reprodução focal do fallback

O produto R25 `b84ca98c57d067a46a89848dec4fe7c3953a6091` passou pelos
três programas completos de tipos e por 17 testes de projeção/modelo.
O helper de medição passou, com dois PNGs sintéticos revisados.
A regressão do inspector falhou na precondição: o corpus menor coube no modo
contido a 1440×900, antes das quatro capturas focais. A falha e o cleanup
permanecem no [recibo terminal](evidence/r25-ui-terminal-independent-review.json).

Este seguimento conserva todos os bytes de produto e muda somente duas
alturas de janela de 900 para 800 no spec focal, com comentário explicativo.
As larguras 1440 e 1024, corpus, objeto e assertions permanecem iguais.
O fallback deve ocorrer naturalmente e a leitura completa ainda precisa
passar no Actions. [Plano e alcance](evidence/r25b-inspector-scenario-correction.json).
O programa completo de tipos E2E e o spec afetado serão executados novamente.

O benchmark normal mantém 1440×900 e o pedido exato de 306 observações;
ainda não foi disparado para a nova fonte. Campanha **IN_PROGRESS / NOT_GRANTED**,
C05 **NOT_VERIFIABLE**, humanos **0/5**, sem merge/deploy.

## Checkpoint anterior — R25: leitura do painel e trabalho do mapa

R25 corrige a altura e o posicionamento do inspector no desktop, o acúmulo de
relações e os recálculos espaciais em mudanças de seleção. A fonte publicada desse checkpoint é
`b84ca98c57d067a46a89848dec4fe7c3953a6091`, descendente documental de
`d1b686ed2ab24633b2165310212c0c8fdbc3f2c0`; os arquivos e hashes estão no
[plano R25](evidence/r25-ui-candidate.json). A qualificação no Actions/Linux
está **pendente** nesta publicação. Nenhum ganho de tempo foi ainda medido.

O teste focal novo usa o corpus nativo existente e precisa confirmar o fallback
do desktop, os controles visíveis, a rolagem interna e o redimensionamento.
Os três programas de tipos, os testes existentes de projeção/modelo e os dois
specs de UI precedem a próxima execução normal de 306 observações.
Protocolo, corpus, assertions, metas, repetições, retries e prazos do benchmark
permanecem exatos. Os gates nativo/produtor/boundary conservam somente seu alcance
sobre os inputs idênticos.

R24 continua **FINAL_INCOMPLETE / NOT_CERTIFIED**, com 68/306 observações e
falha no aquecimento de seleção; sua consolidação documental foi publicada.
C05 permanece **NOT_VERIFIABLE**, humanos **0/5** e campanha
**IN_PROGRESS / NOT_GRANTED**, sem merge/deploy. O checkpoint consolidado
R24 abaixo e a campanha registram a última qualificação terminal, não um PASS R25.

## Checkpoint anterior — fonte R24 e qualificação por evidência

**Estado documental: consolidado nesta publicação, com a fonte de produto R24 preservada.**

A fonte de produto é `21dbef930d32b47d55321a6aa214c7702801953d`, árvore `656fc80c860b9cae4d92875688885c2327ef6a60`.
Esta consolidação documental conserva essa fonte e o snapshot medido; não altera
código, testes, corpus, protocolo, budgets ou deadlines.
A campanha permanece **IN_PROGRESS / NOT_GRANTED**.
[Qualificação consolidada](evidence/r24-final-qualification.json) e
[composição por fonte](evidence/r24-source-reuse-audit.json).

| Prova | Resultado e alcance |
|---|---|
| Nativo R23, árvore idêntica em R24 | 4.594 PASS / 0 FAIL, 17 SKIP, 3 TODO; tipos nativos e 13 guards PASS. |
| Produtor R23 e promoção R24 | 374 fontes, 2 locks e 24 saídas verificadas; geração dupla idêntica. Só surface.js difere; 14 declarações públicas intactas. |
| Boundary instalado R24 | 6 PASS / 0 FAIL, 203 assertions; reprodução dos 24 gerados e cinco leituras contratuais, com cleanup PASS. |
| Tipos e helper R22, inputs idênticos | 3 tipos completos PASS; helper sintético 1 PASS e duas capturas revisadas. Alcances originais preservados. |
| Benchmark normal R24 | FINAL_INCOMPLETE; qualificação NOT_CERTIFIED. |

R24 terminou FINAL_INCOMPLETE / NOT_CERTIFIED: 1 teste com falha e 2 não executados; 68 observações de 306 previstas, 0 falhas entre as amostras medidas e 238 não tentadas. O primeiro aquecimento de seleção de atlas-api.ts falhou na visibilidade do inspector (0,3390847; mínimo 0,5). Na repetição 0, 34 aberturas tiveram p95 do recibo de bitmap 6.873,2 ms e 34 trocas de escopo 741,3 ms; não houve seleção medida. Os 68 relógios/PNGs foram verificados, os mapas observados são úteis e o cleanup nativo passou para repeat 0. Esses limites superiores parciais não certificam a campanha nem provam violação do paint real.

O [benchmark normal](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46793990336)
usa o snapshot `e48e713dc14d37a2117e22294d578e6f0358db68`. O protocolo mantém
3 repeats × 34 amostras × 3 operações = 306 observações, workers 1 e retries 0.
O tempo até o recibo do bitmap é um limite superior conservador que inclui
automação, assertions e captura; um valor acima da meta não demonstra sozinho
que o paint real excedeu essa meta. [Revisão da execução](evidence/r24-performance-review.json).

As correções passaram a construir o grafo de perguntas somente quando blast
é consultado e a comparar a identidade privada do cache com SHA-256 nativo.
O digest público do kernel, a captura dos bytes atuais e os limites de retenção
permanecem iguais. As falhas anteriores e seus limites causais continuam no histórico.

C05 continua **NOT_VERIFIABLE** e o gate humano continua **0/5**. Os stores
Genesis e legado já foram localizados; isso não certifica uma projeção atual
compatível nem autoriza fabricar um objeto sem fatos. O kit humano existente
mantém duas tarefas, pelo menos 4/5 sucessos em cada uma e até 240 segundos sem ajuda.
O [preflight](evidence/r24-integration-preflight.json) confirma `dev` integrado e
as PRs abertas; **nenhum merge/deploy foi autorizado ou realizado**.

Os checkpoints abaixo são históricos e conservam as fontes e os estados observados.

## Checkpoint anterior — R23 publicado; R24 promove o artefato oficial

A fonte nativa R23 é `4ec611bc265ddf7318682a467f450a4eef7c05c7`, árvore
`6cf174c584d3ace209f1c7ac667c9345de2d90be`. A revisão independente confirmou
a derivação do grafo somente quando blast é consultado e o fingerprint privado
SHA-256 nativo, preservando o digest público do kernel e a captura dos bytes atuais.
[Diagnóstico delimitado](evidence/r22-read-path-diagnosis.json) e
[revisão R23](evidence/r23-read-path-review.json).

O [produtor R23](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46787838274)
passou com 1 caso/68 assertions, sete spawns Omni, geração dupla idêntica e cleanup.
Foram conferidos 374 inputs, dois locks, 24 arquivos anteriores e 24 saídas reais.
R24 promove esses bytes: apenas `surface.js` mudou; as 14 declarações públicas e
os outros 23 arquivos permanecem idênticos. Nenhum gerador foi executado localmente.
[Provenance](evidence/r23-generated-provenance.json) e
[revisão independente de bytes pelo root](evidence/r23-generated-root-review.json).

O [gate nativo R23](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46787827795)
passou: **4.594 PASS / 0 FAIL / 17 SKIP / 3 TODO**, 596 arquivos aprovados,
tipos nativos e 13 guards PASS; wrapper 1 PASS/80 assertions e 21 spawns Omni.
O único novo caso cobre ranking e nova leitura do grafo; não mede latência.
[Recibo da revisão](evidence/r23-native-quality-root-review.json).
A promoção exige sua própria prova de boundary instalado; o benchmark normal
só será iniciado após esse PASS.
Os inputs de tipos dos consumidores e de instrumentação permanecem iguais a R22,
conforme a [prova de escopos e declarações](evidence/r24-prepromotion-reuse-proof.json).
Isso não antecipa qualificação da fonte nativa alterada nem desempenho.
[Plano R24 e pedidos exatos](evidence/r24-promoted-candidate.json).

A campanha permanece **IN_PROGRESS / NOT_GRANTED**, C05 **NOT_VERIFIABLE**,
humanos **0/5**, sem merge/deploy. Os blocos abaixo preservam os resultados e os
estados observados nos checkpoints anteriores.

## Checkpoint anterior — R22 verificado; R23 preparado

A fonte instalada R22 é `3c831c77f1c52e7d12a291abb4804c78a9a6e444`,
árvore `38c75487894a0e73c469f1ca06915cc4b5331231`. A campanha continua
**IN_PROGRESS / NOT_GRANTED**. [Qualificação consolidada](evidence/r22-final-qualification.json).

| Prova | Resultado e limite |
|---|---|
| Nativo R21, escopo idêntico em R22 | 4.593 PASS, 0 FAIL, 17 SKIP, 3 TODO; tipos nativos e 13 guards PASS. |
| Boundary R22 | 6 PASS / 0 FAIL, 203 assertions; reprodução dos 24 gerados e leitura instalada. |
| Tipos integrados R22 | 3 PASS / 0 FAIL, sem filtro. |
| Helper de bitmap R22 | 1 PASS, duas capturas revisadas; dados sintéticos, sem certificação de desempenho. |
| Benchmark normal R22 | 1 FAIL, 2 não executados; 1 tentativa, 0 amostras observadas. INCOMPLETE / NOT_CERTIFIED. |
| Limpeza nativa R22 | Repeat 0 completed, exit 0, três controles de preservação aprovados. |

No benchmark [46784224253](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46784224253),
a captura de falha mostra “Carregando o Atlas...”. Os pedidos snapshot/review
ficaram pendentes durante o trace; o workspace não surgiu nos 10 segundos
já definidos pela assertion. O servidor registra depois respostas 200 sem relógios
por pedido. Isso não localiza o custo interno nem demonstra OOM ou SIGTERM.
O snapshot preparatório levou 45,4 s no envelope que inclui HTTP/JSON/Schema;
foram indexados 8.737 documentos. [Revisão terminal](evidence/r22-performance-review.json).

**R23 está preparado, ainda sem qualificação própria:** a derivação de perguntas
só monta o grafo quando uma pergunta usa blast; a verificação privada do cache
passa a SHA-256 nativo sobre bytes recém-lidos. O digest público do kernel e os
limites de retenção permanecem iguais. Não há alteração de corpus, deadlines,
budgets, protocolo ou critérios. O efeito medido depende da nova execução normal,
depois da qualificação nativa e da promoção do artefato oficial.
[Plano e invariantes R23](evidence/r23-read-path-candidate.json).

A [auditoria de escopos R22](evidence/r22-source-reuse-audit.json) registra
RES-01 encerrado tecnicamente nessa fonte e RES-02–04 retidos por composição
delimitada. RES-05 continua sem certificação; RES-06 exige vínculos de evidência
atuais; RES-07 conserva o merge final pendente. `dev` foi incorporado ao candidato,
o que não equivale ao merge do candidato no destino. A qualificação nativa R23
não é presumida a partir de R22. C05 continua **NOT_VERIFIABLE**, os participantes
humanos continuam **0/5**, e não foi realizado merge/deploy.

## Histórico da retomada


A autorização explícita do usuário (**“autorizo sim”**) foi aplicada. A continuação
está publicada na [PR #1784](https://github.com/gustavomhss/hugr-orchestra/pull/1784),
em `atlas-foundation`, preservando os avanços concorrentes. A fonte anterior
qualificada de produto/teste é `915147eca83465d7168913b249b9e9298235fc9b`
(árvore `77a907289aa178c56d5bda48e105766db94467fc`). As provas do perfil declarado
permanecem atribuídas a essa fonte e aos escopos cuja identidade foi conferida.
R11/R12 alteraram somente o harness; R14/R15 também alteram a execução do indexador
no Core e exigem qualificação própria. A campanha
continua **IN_PROGRESS**, sem aceite global. A tentativa 2 de R12 terminou
cancelada, com timeout final confirmado pelo provedor. O ZIP original anexado
foi inspecionado: é válido, mas vazio. O novo anexo pós-conclusão também foi
inspecionado e contém apenas logs do cleanup. A causa do SIGTERM anterior continua
desconhecida. A sessão **Atualização Atlas 2.0** foi retomada do checkpoint
`f350f28e222757916ffd699db8eb52c6c82f6148`. O gate de tipos E2E R13 passou
(1 PASS / 0 FAIL, [run 46749885453](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46749885453)).
O diagnóstico de processo R13 terminou **FAILURE / NOT_CERTIFIED** no
[run 46752894581](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46752894581),
snapshot `14861a05aa4aa6c7c5f161d90f0236bc8c3b5070`, com o pedido já preparado,
workflow e fonte de produto preservados. O log integral do job foi recuperado:
80 observações identificam o PID do indexador, RSS máximo de **15.509.262.336 bytes**
e memória disponível mínima de **176.746.496 bytes**. Depois da última observação,
o runner informou shutdown e o passo terminou com SIGTERM/143. Os contadores de
OOM permaneciam zero; o emissor do sinal e a causa das tentativas antigas não
foram identificados. [Resultado e observações preservadas](evidence/r13-qualification.json).

O candidato **R14** testou `--smol` apenas no Bun que executa o indexador
TypeScript, mantendo versão, corpus, argumentos e limites. A instrumentação
conserva as linhas completas e acrescenta resumos curtos para o log ao vivo.
A revisão independente estática passou e os **três programas de tipos passaram**
no [run 46755020284](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46755020284).
O diagnóstico nativo terminou **FAILURE / NOT_CERTIFIED** no
[run 46755850732](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46755850732),
snapshot `340b4c112b065a96628f0d4da3b22993ab7d4034`, fonte
`e2a85b0816da1b590318cbec21417542fc31c592`.
As 85 observações registram pico de RSS do indexador de **15.665.770.496 bytes**
e memória disponível mínima de **117.268.480 bytes**, seguidos de SIGTERM/143 e
shutdown do runner. Os contadores OOM permaneceram zero até a última leitura.
O modo não resolveu a preparação; não houve índice concluído, recibo de limpeza
ou amostras. O emissor do sinal continua não identificado.
[Resultado e arquivo das observações](evidence/r14-memory-candidate.json).

O candidato **R15** reutiliza apenas o **Node privado gerenciado pelo produto**
para executar o mesmo binário SCIP TypeScript resolvido pelo `Npm.which` atual.
A admissão de plataforma/piso, pin, verificação e cache já existentes são
reutilizados; não há dependência de Node instalado pelo usuário. Python, versão,
corpus, argumentos, orçamento do processo e medição permanecem iguais.
Fonte `43f8890ce1dd59d50c587a31bf576543383b7e2f`. A revisão estática passou após
corrigir a resolução absoluta da raiz do runtime. Os **três programas de tipos
passaram** no [run 46758345649](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46758345649).
O diagnóstico nativo terminou **FAILURE / NOT_CERTIFIED** no
[run 46759159956](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46759159956),
snapshot `6dfda79e14f8c4a773dca87844e28e9c1b48a616`. O ledger confirmou `node` e
o recibo registra o caminho do runtime privado 22.23.2. O processo retornou falha
após 75,153 s, com **407 documentos parciais**, RSS máximo observado de
**4.469.170.176 bytes** e mínimo de **9.887.498.240 bytes disponíveis no host**.
Pela primeira vez nesta sequência, foram recuperados os recibos de saída e
limpeza: store original e fontes preservados; somente o índice gerado removido.
A fixture saiu com código 1, sem sinal e sem corte de stdio. Isso não identifica
o sinal ou a causa do indexador: a conversão atual retém só a mensagem truncada,
e a falha do efeito de saída descarta os buffers coletados.
[Resultado e recibos preservados](evidence/r15-managed-node-candidate.json).

**R16** acrescentou somente observação opt-in da causa aninhada e de marcadores
limitados da saída. O primeiro gate E2E encontrou TS2345 na closure; o ajuste
preservou o tipo verificado em uma constante, e a mesma prova passou no
[run 46763294803](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46763294803)
(1 PASS / 0 FAIL; dois wrappers filtrados). O diagnóstico da fonte
`33826130088ca9f58aec071c25d3b461fb18f2ab` terminou no
[run 46763700898](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46763700898),
snapshot `549f2957088032f624039fd407e4a2c6de0b18e3`, com **heap JavaScript do Node
esgotado confirmado nesta execução**: uma mensagem fatal literal e **SIGABRT**.
Foram observados 1.813 bytes em 15 chunks, todos retidos, sem falha de captura.
As 38 observações mediram RSS máximo de **4.472.520.704 bytes** e memória disponível
mínima de **9.836.560.384 bytes**. A chamada falhou após 72,575 s; os 407 documentos
eram parciais. Os três controles de limpeza passaram. A revisão independente
confirmou causa e recibos; o limite exato do heap não foi medido.
R13/R14/R15 conservam suas causas históricas; não há reclassificação retroativa.
[Resultado e recibos R16](evidence/r16-index-failure-diagnostic-plan.json).

**R17** é um candidato de produto com uma política nova: o Node gerenciado usa
`--max-old-space-size-percentage=50` antes do binário TypeScript. O percentual
incide sobre capacidade/limite detectado na inicialização, não sobre RAM livre,
e não garante reserva nem teto de RSS. As limitações do Node sobre cgroups e a
precedência sobre limites fixos herdados estão registradas no plano. A revisão
estática passou. Os **três programas de tipos passaram** no
[run 46765588982](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46765588982),
snapshot `1e790865b2992ca7046722dbff7f487e9377e191`, cujo pai direto é a fonte
`9f523863c063170e945119211398e6694cb45d40`; somente `.ci-run.json` difere da fonte.
O diagnóstico nativo terminou **FAILURE / NOT_CERTIFIED** no
[run 46766673359](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46766673359),
snapshot `2e597ab96c1fa88a2de22fe49779a8a6cdf92072`. A saída capturou novamente
**heap JavaScript esgotado e SIGABRT**, após **422,017 segundos**, antes do prazo
de dez minutos. As 212 observações mediram RSS máximo do indexador de
**8.600.408.064 bytes** e memória disponível mínima de **6.152.613.888 bytes**.
O índice continha **6.644 documentos parciais**. Os três controles de limpeza
passaram; fixture exit 1, sem sinal e sem corte de stdio. Um repeat falhou e dois
não executaram; nenhuma amostra de desempenho foi produzida.
SCIP, argumentos do plano, corpus, configuração, prazos e metas de desempenho
continuam iguais. [Resultado e recibos R17](evidence/r17-node-heap-candidate.json).

**R18** altera somente o percentual de old space de 50 para **75** e a explicação
correspondente no guia. É um novo candidato após a segunda confirmação de heap
esgotado no Node; não garante reserva de RAM, limite de RSS ou conclusão.
Fonte publicada `8d6f586bed4acb21a9f7abda479cfa8742dcdc16`. Os três programas
de tipos passaram no [run 46771051234](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46771051234),
snapshot `6c090c52e73d34c97f3622667d27c8780698bf1d`. O diagnóstico terminou
**3 PASS / 0 FAIL**, sem retry, no [run 46771710215](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46771710215),
snapshot `5574749d3a531ee95e6980444784eac8684ea456`. As três repetições concluíram
a indexação de **8.723 documentos**, leitura de **20.912 objetos e 69.340 relações**
e limpeza, com os três controles de preservação aprovados. Índice e manifesto
coincidem entre as repetições. Os processos da fixture terminaram com exit 0,
sem sinal nem corte de stdio; os hashes dos três logs originais conferem com a fonte.
O diagnóstico continua **DIAGNOSTIC_ONLY_NOT_CERTIFIED** e produz zero amostras
de desempenho. A cobertura nativa permanece parcial e a projeção de conhecimento
do projeto está ausente: C05 continua **NOT_VERIFIABLE**, apesar de o objeto estar
presente e indexado. [Resultado e recibos R18](evidence/r18-node-heap-candidate.json).

**R19** corrige uma regressão demonstrada no consumidor v2: com snapshot e
catálogo presentes, a resource Genesis era carregada, mas seus documentos e
estados não eram apresentados por nenhum componente v2. O inventário de BASE
inclui `genesisKnowledge` na capacidade destinada a Operação/Descoberta; as
provas anteriores de integração excluíam esse serviço opcional.

A correção compõe o leitor existente em **Operações → Descoberta**, com busca
própria, origem completa, loading, indisponibilidade e retry. Os fatos do projeto
continuam separados. Dois casos de navegador cobrem leitura/busca/corpo/review
e troca de geração/falha/recuperação, com PNGs de 1440 e 390 px para revisão.
A fonte publicada é `a4bbee38ee9fea785b22738d65672bf136e91aba`. Os dois casos
de interface passaram, sem retry, no [run 46774081031](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46774081031).
A imagem de 1440 mostra corpo e parecer legíveis; a de 390 ficou cortada pelo
contêiner rolável e não comprova o conteúdo inteiro. Não foi demonstrada falha
funcional nessa captura. Os três wrappers de tipos falharam com o mesmo
TS2353 em `test.use.reducedMotion`, no [run 46774070990](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46774070990).
A falha e as imagens originais permanecem registradas. Não modifica BASE,
contrato, C05, APIs, stores ou benchmark. [Resultado R19](evidence/r19-genesis-v2-plan.json).

**R20** publicou uma correção somente no spec: usa
`contextOptions.reducedMotion`, conforme o padrão da migração existente, e
captura o viewport após rolagem real, exigindo o corpo e parecer dentro da área
visível. O produto Genesis e o Core permanecem iguais. Na fonte
`ace4a20179d7fc0142ecd71318e28548eb83c4af`, os **três programas de tipos passaram**
no [run 46776168281](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46776168281),
e os **dois casos Genesis passaram sem retry** no
[run 46776179043](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46776179043).
A revisão independente das capturas de viewport 1440×900 e 390×900 confirmou
corpo, parecer, fontes e limites legíveis. Essa prova usa dados sintéticos e
não declara consumo dos 190 documentos do Mac nem certifica C05.
[Tipos](evidence/r20-types-review.json) e [interface](evidence/r20-ui-review.json).

O benchmark normal R20 terminou **INCOMPLETE / NOT_CERTIFIED** no
[run 46777064001](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46777064001).
O indexador concluiu com exit 0 e **8.724 documentos**, seguido de snapshot e
readiness. A leitura do snapshot durou **30.904,792 ms**; o evento final registrou
RSS de **14.454.431.744 bytes no processo da fixture**. A primeira amostra foi
tentada e não observada; depois houve SIGTERM/143 e shutdown do runner.
Não foram recuperados artefatos, PNGs ou recibo final de limpeza. O emissor e
a causa do sinal continuam desconhecidos. Esses dados não demonstram OOM nem
fornecem um p95. [Revisão terminal](evidence/r20-performance-review.json),
[progresso completo extraído](evidence/r20-performance-progress.json) e
[log integral comprimido sem perdas](evidence/r20-performance-job.log.gz).

**R21**, fonte `07e703e7126dd068eef618360f0d9e2280cf28ee`, corrige dois defeitos
independentes dessa causa desconhecida:
o helper buscava o marcador v2 tanto no frame externo como no workspace que
publica o manifesto; agora ambos os pontos de leitura usam esse workspace.
Um caso de produção exercita o helper real antes e depois de uma seleção,
mantendo os dados sintéticos explicitamente fora da evidência de desempenho.
A leitura nativa recebe reutilização limitada e identificada pelos bytes
atuais, preservando o digest canônico e o caminho completo do verificador.
O primeiro miss continua sujeito ao custo de decode e derivação.
[Escopo, invariantes e gates R21](evidence/r21-content-read-candidate.json).

A base `dev` foi conferida em `03b2c8e3ee52d21ba9867ed759a3928492c494c7`.
A composição com R20 não tem conflitos textuais e passou por revisão estática
independente. Os 52 caminhos de integração foram aplicados ao candidato, sem
colisão com as correções Atlas. Os guards automáticos da PR passaram: 78 regras,
512 caminhos, zero gates/erros e 18 avisos. O guard Own registrou zero caminhos
ancorados atingidos. A checagem estática contra o `dev` atual passou em 466
caminhos; são comparações com bases distintas. Os avisos preservam arquivos de
evidência sem perdas e dependências/prazos já documentados.
Ainda faltam gates próprios do cache, tipos integrados e o benchmark contratado.
Isso não é merge de PR nem qualificação da árvore integrada.
[Revisão de integração](evidence/r20-integration-review.json).

**R22 em preparação** promove o artefato do
[produtor R21, run 46781699368](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46781699368):
**1 PASS / 0 FAIL / 68 assertions**, geração dupla determinística e limpeza
concluída. Autor, root e revisão independente conferiram os 24 outputs; root
também recalculou os hashes das 374 fontes, dois locks e 24 gerados anteriores.
Somente `surface.js` muda, de 635.840 para 637.182 bytes; os outros 23 arquivos
são idênticos. Não houve geração local. O [gate nativo R21](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46781689424)
passou: **4.593 testes / 596 arquivos aprovados**, preservando 17 skips, três
todos e dois arquivos pulados; typecheck nativo e os 13 guards aprovados.
O controle Omni registrou 21 spawns, zero delegated. Build/read-manifest do
pacote promovido, tipos completos e a regressão do helper serão executados
nessa fonte antes do benchmark normal.
[Plano R22](evidence/r22-promoted-candidate.json) e
[recibo completo do produtor](evidence/r21-generated-provenance.json).

A [auditoria de reutilização](evidence/r20-source-reuse-audit.json) preserva
16 de 18 escopos de árvore R12 e identifica os deltas Core/App. No corpus
declarado R8, 136 de 137 arquivos permanecem idênticos em R20; portanto seus
percentis históricos não são apresentados como nova medição R20. Contrato,
BASE, corpus, metas, amostragem e prazos permanecem fixados.

### Fontes localizadas no GitHub e no Mac

A pedido do usuário, a busca foi realizada diretamente nos acessos existentes.
As branches Atlas e `dev`, o histórico de `.atlas` e os artefatos R15/R16 contêm
somente os três logs operacionais já recuperados. No Mac foram localizados o
carrier Genesis, seus cinco donors e o índice derivado de **190 documentos**,
além de uma projeção legada de **596 entradas** em outro repositório.
Foram lidos metadados e hashes; o app e os stores não foram alterados.

O canal Genesis e a projeção de fatos que `Atlas.snapshot` lê no projeto são
distintos. Os seis stores Genesis contêm seletores ancorados em `.`; os 190
documentos não são 190 fatos por arquivo. A projeção legada tem outra origem e
`builtAt` diferente do seu HEAD. A descoberta resolve a localização, mas não
certifica C05 nem a apresentação desses documentos na interface padrão v2.
Não é necessário pedir ao usuário que localize ou envie esses mesmos arquivos.
[Inventário e revisão de origem](evidence/mac-store-source-search.json).

### O que foi implementado

A comparação agora relaciona **código, conhecimento, orientação e contexto
entregue**. Own e memória são lidos dos bytes capturados de cada revisão; os
recibos de entrega são capturados separadamente, com identidade e manifesto do
host próprios. A cadeia de evidência mantém base/destino, versão, identificador
nativo e motivo de inclusão. Não recompõe o passado a partir do HEAD atual.

A interface distingue fontes disponíveis, ausentes, parciais, ilegíveis e
indisponíveis. Uma leitura disponível sem correspondência não vira um histórico
vazio fabricado. Os estados interpretado/verificado/retido e os limites de cada
recibo permanecem visíveis. Inspecionar não prepara, entrega nem executa contexto.

A associação com a declaração de mudança segue a evidência registrada no mesmo
lado da comparação e respeita os prefixos declarados. Um Own fora desse escopo
continua no relatório original e fica fora da associação. Sujeitos históricos
abrem suas próprias evidências e não recebem um Diff de código artificial.

A comparação permanece na sessão e pode ser **exportada em JSON**. A investigação
salva de consulta usa seu próprio envelope persistido; são comportamentos distintos.

### Evidência técnica

| Verificação | Resultado e alcance |
| --- | --- |
| Atlas nativo R5 | **4.588 testes PASS**, 596 arquivos; 17 skips e 3 todos preservados, tipos e 13 guards aprovados. |
| Fronteira e Client | **22 outputs de fronteira** e **74 outputs do Client** conferidos entre commit, gerações e artefato. A conformidade estrutural independente do Client passou em R7 com o mesmo teste que falhou em R6. |
| Schema / Core histórico | **7 testes / 22 assertions** no Schema e **31 testes / 234 assertions** no Core. Own usa materialização e admissão SQLite reais; memória usa escritores/preparação nativos e recibo de entrega controlado. |
| Server | **11 testes PASS** na fronteira de workspace. O caso HTTP de impacto prova recusa de revisão vazia; a entrega histórica positiva é provada no Core, sem atribuí-la a esse caso HTTP. |
| Consumidores R6 | **4 testes / 36 assertions** de memória e **5 testes / 24 assertions** de associação, incluindo links ausentes, ciclos e troca indevida de lado. |
| Tipos do produto R8 | **3/3 PASS**: App/Lean, Schema/Core/Client/Server/App/SessionUI/UI e E2E. Escopos de produto idênticos na R12, com prova de reutilização explícita. |
| Tipos E2E R12 | **1 PASS / 0 FAIL**, programa E2E completo da fonte R12, run `46683743087` / job `142771871271`. Outros dois wrappers filtrados; seus escopos de produto conservam a prova R8. |
| Visual R10 | **7/7 PASS**, 275 hashes de PNG conferidos, 36 imagens inspecionadas em R10; seis variantes de largura/tema. |
| Desempenho R8 | **100 amostras aprovadas**: p95 de **1.396,609 ms / 32,785 ms / 34,170 ms**, limites fixos de **2.000/100/500 ms**. |

O desempenho usa **137 fontes reais, 163 objetos e 1.019 relações**, Chromium 147,
1440×900, tema claro, movimento reduzido e Xeon 6975P-C com quatro CPUs. Todos os
137 arquivos foram novamente conferidos, por tamanho, SHA-256 e blob Git, nas fontes
R8/R10/R11/R12: 548 comparações de arquivos, sem divergência;
o método, fixture e código medido são idênticos. O recibo conserva as 100 amostras
e 200 Paints. A seleção do primeiro Paint completo não pode ser reexecutada
independentemente a partir apenas do subconjunto retido. O resultado não certifica
o experimento separado sobre o checkout completo.

### Continuação do checkout completo em R11/R12

R11 acrescentou retenção de recibo parcial antes da limpeza e controle do ciclo de
vida do harness dentro do limite já fixado. Seus tipos passaram, mas o ensaio
terminou com shutdown do runner após `indexing-start`, sem artefatos recuperados.
R12 acrescentou observação ao redor das chamadas reais de resolução do pacote e
do serviço de processos; não mudou produto, indexador, corpus ou método medido.

A **tentativa 1 de R12** (`46684565340`, job `142774864251`) terminou com
SIGTERM/143 e shutdown do runner. O pacote foi resolvido com sucesso; o último
marcador foi `index-process-start`. Esse marcador demonstra entrada no efeito
real de `AppProcess.run`, sem provar criação do processo no sistema operacional,
PID, saída ou conclusão do índice. Permanecem **INCOMPLETE / causa UNKNOWN**,
**zero artefatos, zero amostras recuperadas e zero repetições qualificadas**.
Não foi recuperada a preparação de C01–C06/C05 nem a prova de preservação do store.

A **tentativa 2 de R12** usa o mesmo snapshot
`8def97f5695c8a874406aa2174d51b13e6be1cc8`, pedido e workflow, com **Enable debug
logging** ativado na UI do GitHub. O job `142783736996` terminou
**COMPLETED / CANCELLED** em **1 de dezembro, 14:00:55 BRT**
(`2026-12-01T17:00:55Z`); o run foi atualizado como concluído/cancelado às
`17:01:15Z`, após o cleanup `142823739953` terminar com sucesso às `17:01:14Z`.
A anotação oficial é **“The job has exceeded the maximum execution time of 45m0s”**:
**FINAL_PROVIDER_JOB_TIMEOUT_CONFIRMED**. O payload final conserva o passo
**Complete job** como `in_progress`, sem conclusão, mas o job e o run são terminais.

O passo **Run tests** havia falhado às `16:13:33Z`, antes desse cancelamento final.
O trecho do log exibido no navegador mostra resolução do pacote concluída com
sucesso em 2.462 ms, seguida de `index-process-start` às `16:11:59.810Z` e
SIGTERM/143. **EARLY_SIGTERM_CAUSE_UNKNOWN**: o timeout final não estabelece a
causa dessa interrupção anterior. O marcador não prova criação do processo no
sistema operacional; nenhum recibo final do processo foi recuperado. O upload de
evidências Playwright foi ignorado e a API continua informando **zero artefatos**.

O anexo **`logs_126263201817.zip`** foi acessado e inspecionado: **22 bytes,
ZIP válido e zero entradas**, com SHA-256
`8739c76e681f900923b900c9df0ef75cf421d39cabb54650c4b9ad19b6a76d85`.
Não contém logs de runner/worker nem metadados que comprovem vínculo ao run/job;
o nome do arquivo não estabelece esse vínculo. O bloqueio de acesso ao anexo
original foi resolvido, mas seu conteúdo de diagnóstico está ausente. A causa de
o ZIP estar vazio não foi estabelecida.

O novo anexo pós-conclusão **`logs_126263201817 (1).zip`** foi recebido e
inspecionado integralmente, incluindo o ZIP interno: **13.112 bytes, três entradas
externas e CRCs válidos**, SHA-256
`6f8a8f56de048ee8418ca48dea390a9404178c702748eda336ce754b56d387fd`.
Ele contém `0_cleanup.txt`, `cleanup/system.txt` e um ZIP com dois logs de diagnóstico.
O Worker vincula os bytes ao run `46684565340`, tentativa 2 e snapshot
`8def97f5695c8a874406aa2174d51b13e6be1cc8`, mas exclusivamente ao **cleanup
`142823739953`**, no runner `1000086977`. O log comum é byte a byte idêntico ao
cleanup já recuperado. O contexto `needs.test.result = cancelled` informa apenas
estado, sem causa. **Não há logs do benchmark `142783736996` nesse arquivo.**
O acesso ao novo anexo está resolvido; não há outro arquivo solicitado ao usuário.

### Diagnósticos R13–R16 concluídos e candidato R17

O harness recebe observação opt-in no novo `atlas-index-diagnostic.spec.ts`,
selecionado pelo config de performance existente. O estado é
**COMPLETED_FAILURE** após o gate E2E aprovado. Fonte `f350f28e…`, snapshot
`14861a05aa4aa6c7c5f161d90f0236bc8c3b5070`, run `46752894581`, job
`143020519257`; a única diferença do snapshot é `.ci-run.json`.
As perguntas são: houve PID real observável pelo `ActivityMonitor` e por `/proc`;
quais eram os estados de memória do processo/cgroup durante a indexação; quais
observações de EOF, saída, SIGTERM ou SIGINT foram retidas. A execução prevista é
**E2E types primeiro, depois o diagnóstico**, ambos no **GitHub Actions/Linux**.
Esse diagnóstico não gera aceite do benchmark nem altera seu protocolo congelado.
O checkout versionado não contém logs de conhecimento. A ausência de uma projeção
ignorada pelo Git, sozinha, não seria impedimento: `health()` faz replay nativo dos
logs. Porém, sem linhas de conhecimento, esse replay não persiste uma projeção.
Portanto uma indexação bem-sucedida, sozinha, não comprova zero fatos de C05.
A preparação humana ainda precisa da projeção real enumerada, captura real de
ownership, percurso até o componente e vínculo ao ambiente usado pelas pessoas.

A qualificação continua **DIAGNOSTIC_ONLY_NOT_CERTIFIED**, sem medições de
benchmark recuperadas. O [recibo anterior](evidence/r12-runner-debug-results.json)
preserva a observação histórica das `16:31:57.701Z`. O
[recibo de recuperação anterior](evidence/r12-debug-archive-recovery.json) e a
[inspeção do ZIP original](evidence/r12-debug-archive-independent-review.json)
também permanecem históricos. A inspeção atual está na
[revisão do arquivo pós-conclusão](evidence/r12-debug-postcompletion-archive-review.json).
[Execução do diagnóstico](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46684565340/attempts/2).

O protocolo original permanece **três repetições × 34 amostras por operação × três
operações**: 102 amostras por operação e 306 no total. Corpus completo, limites
2.000/100/500 ms, execução serial, zero retries e deadlines de 25 min por repetição
/ 45 min por job não mudaram. O experimento mede o limite conservador de obtenção
do bitmap útil; continua separado do método Paint aprovado no corpus R8.

O kit humano existente, [UX-FIND.md](UX-FIND.md) e
[UX-FIND.sessions.template.json](UX-FIND.sessions.template.json), já contém roteiro,
gabarito, ordem e formulários completos. Faltam C05 sobre projeção enumerada e o
vínculo ao candidato, catálogo, fontes, estímulo de ownership e ambiente reais.
C06 já foi adaptado tecnicamente. Não há novo kit nem aprovação externa adicional;
continuam faltando as cinco sessões reais, com `sessions: []` até a coleta.

### Falhas preservadas e limites de aceite

- **R3 desempenho:** p95 de abertura de 2.114,093 ms, acima de 2.000 ms. Nenhuma
  amostra foi retirada e nenhum limite mudou; CPUs e corpora entre rodadas diferem.
- **R5/R6 tipos:** perda de precisão primeiro para `unknown`, depois para JSON
  genérico. A correção R7 compartilha o schema anterior ao transporte; a mesma
  prova estrutural passa sem casts ou cópia manual da resposta.
- **R5 visual:** seis variantes pararam no nome acessível do filtro; R8 passou
  por esse ponto. O artefato R5 excedeu o limite de download do conector, portanto
  suas imagens não receberam revisão visual inventada.
- **R8 visual:** a expectativa nova incluía um Own de Server fora do escopo
  app-shell. R9 exige sua exclusão da associação e sua preservação no relatório,
  sem alterar fixture, regra do produto ou os demais asserts.
- **R9 visual:** os sete testes passaram e 52 imagens foram vistas; seis capturas
  da associação deixavam os rótulos acima do recorte. R10 acrescenta 18 imagens
  com tipo, identidade e ação visíveis, preservando as 257 capturas anteriores.
- **Checkout completo:** R2, C22, R11 e a tentativa 1 de R12 terminaram com
  SIGTERM/143; R4 terminou cancelado. Esses resultados continuam **INCOMPLETE**,
  sem conjunto recuperável de medições, corpus/C05 e preservação do store; causa
  **UNKNOWN**. A tentativa 2 terminou cancelada com timeout final confirmado; a
  causa do SIGTERM anterior continua desconhecida. O anexo original é um ZIP vazio
  inspecionado; o novo anexo foi inspecionado e contém somente o cleanup. O
  diagnóstico opt-in R13 terminou com pressão de memória observada no indexador,
  seguida de shutdown do runner/SIGTERM. Seu log foi recuperado; não houve amostras
  ou prova de limpeza. R14 passou nos três programas de tipos, mas o ensaio com
  `--smol` também terminou com pressão de memória e shutdown, sem conclusão nativa.
  R15 executou o Node privado, mas retornou falha com índice parcial. Seus recibos
  comprovam limpeza e preservação do store, não conclusão da indexação. O sinal
  interno e a causa ficaram indisponíveis na conversão do erro. R16 preservou os
  dados e comprovou heap esgotado com SIGABRT em sua própria execução, mantendo
  runtime e protocolo iguais. R17 avalia uma nova política de heap. Os resultados
  e as causas históricas anteriores permanecem.
- **UX-FIND:** **zero sessões humanas**. Permanecem cinco pessoas e duas tarefas,
  com ao menos 4/5 sucessos por tarefa em até 240 s sem orientação. O requisito
  técnico de corpus/C05 também continua aberto.

A [auditoria atual R12](evidence/criteria-audit-r12.json) retém as decisões dos sete
gates e das doze jornadas da [auditoria histórica R10](evidence/criteria-audit-r10.json),
com identidade das fontes e os limites de cada prova. Os registros [R5](evidence/r5-qualification.json),
[R6](evidence/r6-qualification.json), [R7](evidence/r7-qualification.json),
[R8](evidence/r8-qualification.json), [R9](evidence/r9-qualification.json),
[R10](evidence/r10-qualification.json), [R11](evidence/r11-qualification.json)
e [R12](evidence/r12-qualification.json) preservam os resultados, pedidos e snapshots;
R1–R4 continuam históricos.
A [prova de reutilização R12](evidence/r12-source-reuse.json) limita cada evidência aos
bytes efetivamente conferidos. “Zero erros” significa zero erros **inesperados**;
o conflito de rename intencional permanece registrado.

A prova de migração R1 executou UI2 → UI anterior → UI2 com escrita real. R2
verificou as URLs antigas após a retirada do renderer anterior; não reexecutou UI1.
O contrato **AT2-R1**, a BASE aceita e suas metas permanecem inalterados.
Todos os testes executaram no **GitHub Actions/Linux**, sem testes locais.
A PR continua **draft**, sem merge ou deploy de produção.

## Histórico recuperado

**Este é um corte histórico de recuperação de C16, não um checkpoint global da
branch atual.** Em `2026-12-01T05:06:28Z`, a leitura do checkout original mostrou
HEAD `0e5a82dfaf4359494a3432959be1cf1516ace5da` (C17), avançado pela sessão
original em paralelo. Os resíduos abaixo precisam ser reconciliados com esse
delta e seus recibos antes de novo despacho ou publicação. Os aceites e falhas
históricos continuam ligados às suas próprias revisões.

## Corte recuperado

Registro de recuperação em **1 de dezembro de 2026, 01:50 America/Sao_Paulo**
(`2026-12-01T04:50:19Z`). Este documento registra execução e pendências; não altera
o contrato **AT2-R1** de `5feb6851cada9e1a763cb6cb4c71c99bd8339391`.

| Identidade            | Estado verificado                                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Contrato              | [PR #1783](https://github.com/gustavomhss/hugr-orchestra/pull/1783), `atlas-contract-r1` → `dev`, aberta em rascunho              |
| Implementação         | [PR #1784](https://github.com/gustavomhss/hugr-orchestra/pull/1784), `atlas-foundation` → `atlas-contract-r1`, aberta em rascunho |
| Fonte publicada C16   | `c5a871372acacf1b842c9b6b9282e8a0c3f55d36`                                                                                        |
| Árvore C16            | `7d7ad2c2e013d3f6d0572e6b1d5f9d5a555ee0c5`                                                                                        |
| Fonte anterior C15    | `6bb71d3e9e2581167ff69a1ef61fd8e6c369065b`                                                                                        |
| BASE aceita           | Produto `68242195f8f411e70b02247a550315c215c4e6b7`; fechamento documental `63a39556ca5d54dc5a0f881853eb26b4d54dbc9f`              |
| Aceite visual de BASE | Produto `270aba42b96295e46b47143cc329df74ae242d7e`, CI `5e0ae3b734b22d54d3cf65960bf570f1e20d9df8`; 14 PNGs aceitos                |

O texto da PR #1784 ainda descrevia predominantemente a BASE. A fonte C16 já
contém a continuação dos seis outros épicos: consultas, persistência,
comparação, narrativas, conhecimento, operação, memória e integração do host.
Os estados `PENDING` e `IMPLEMENTED_AWAITING_REVIEW` nos JSONs dos WPs não foram
reconciliados com todos os resultados C11–C16. Eles não significam que esse
código ainda precise ser escrito.

Preservar os aceites de [BASE.md](BASE.md), [base-status.json](base-status.json)
e [evidence/qualification.json](evidence/qualification.json). Os workflows
históricos que falharam continuam falhos; uma requalificação dirigida é
registrada separadamente. Esta recuperação não reabre BASE nem mistura a
campanha com as frentes de auditoria geral, Lucy ou Genesis.

## Evidência reutilizável

Os links abaixo identificam execuções reais. PASS se restringe ao código,
ambiente e comportamento exercitados por cada execução. Um resultado sintético
de UI complementa um produtor nativo qualificado; não comprova por si só um
efeito nativo. Uma aprovação parcial de testes não muda a conclusão de um
workflow que falhou.

| Referência                                                                                                                                                                   | Fonte do produto                           | Resultado e alcance                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [C11 nativo](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46569556028)                                                                                         | `d40ac161ecf1ab6f14fd17b640a65e2a6f33730f` | Typecheck nativo, 13 guards e Vitest: 595 arquivos e 4.578 testes aprovados. Inclui manifestos, verificação, impacto, Own e escrita governada.                                                   |
| [C11 Core](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46569541747)                                                                                           | `d40ac161ecf1ab6f14fd17b640a65e2a6f33730f` | 24 testes em seis arquivos: artefatos, arquivos do host, memória, execução, consulta e dependências.                                                                                             |
| [C11 Client](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46569551241)                                                                                         | `d40ac161ecf1ab6f14fd17b640a65e2a6f33730f` | 27 testes: API e adaptadores Promise/Effect; não representa entrega positiva ao host.                                                                                                            |
| [C12 Core](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46572052743)                                                                                           | `037f3408f34b73ad388e6d1d9e152741bb4148e3` | 18 testes: artefatos imutáveis, leitor nativo após escrita, reconciliação de Session/SQLite e composição/cancelamento de consulta.                                                               |
| [C12 HTTP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46572056807)                                                                                           | `037f3408f34b73ad388e6d1d9e152741bb4148e3` | 11 cenários HTTP reais; inclui salvar proposta. Preparação e execução observam recusas, não entrega positiva.                                                                                    |
| [C13 App unit](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46574122615)                                                                                       | `bbbc814bb69f654e3c45e88bca857e606e624088` | 40 testes em sete arquivos: modelo, exploração, conhecimento, telas, intenção e navegação.                                                                                                       |
| [C13 App browser](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46574128309)                                                                                    | `bbbc814bb69f654e3c45e88bca857e606e624088` | 22 testes Happy DOM: diálogo, consultas, narrativa e recuperação do host. Não é uma execução Playwright.                                                                                         |
| C14 amplo nativo                                                                                                                                                             | `6179a01689a2d9c2292015a4ebab3fdb78986fc1` | 23 requisições Linux concluídas com sucesso: 18 Core, Server, Client, Schema, Protocol e Boundary. Recibo original `broad-c14-native-status.json` verifica árvore e requisição de cada snapshot. |
| C14 amplo App                                                                                                                                                                | `6179a01689a2d9c2292015a4ebab3fdb78986fc1` | Unit/transport: 2.529 PASS, uma expectativa de `eventId` falhou; browser-1: 248 PASS, três type gates falharam; browser-2 e browser-3: 287 e 282 PASS. Resíduos foram encaminhados a C15/C16.    |
| [C16 App unit](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577952956)                                                                                       | C16                                        | 18/18 PASS. Inclui os **quatro guias e 16 passos ligados ao catálogo nativo de arquivos reais**. Essa pendência anterior de NARRAR está demonstrada.                                             |
| [C16 Core](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577980147)                                                                                           | C16                                        | 13/13 PASS, 117 asserções. Preserva `proven/refuted/abstain` e comprova Own nativo → preparação → admissão exata em Session real, com `start:false`, sem duplicação.                             |
| [C16 Server](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577965478)                                                                                         | C16                                        | 48/48 PASS, incluindo os 11 cenários HTTP Atlas e a composição das extensões.                                                                                                                    |
| [C16 SDK](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577971945)                                                                                            | C16                                        | 4/4 PASS com roteador e handlers reais.                                                                                                                                                          |
| [C16 App browser](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577959386)                                                                                    | C16                                        | Workflow FAIL: oito testes PASS e dois type gates FAIL. Os quatro casos de decisão contra observação alterada, três casos de diálogo e o typecheck E2E passaram.                                 |
| [C16 layout](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577993513)                                                                                         | C16                                        | 1/1 PASS; artefato visual enviado. Mantém a comparação limitada atual/ELK; não mede p95 ou escala geral.                                                                                         |
| [C16 typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46578209295)                                                                                      | C16                                        | FAIL, 17 de 18 tarefas concluídas: `packages/core/test/atlas-query.test.ts:118`, TS2769 por nó possivelmente ausente.                                                                            |
| [C16 visual](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577987032)                                                                                         | C16                                        | `Run tests` ainda em andamento neste corte; nenhum aceite antecipado.                                                                                                                            |
| [C16 guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577851105) / [Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46577851059) | C16                                        | Ambos concluídos com sucesso; não substituem qualificação funcional.                                                                                                                             |

Os snapshots de `test-ci` têm SHA próprio e acrescentam `.ci-run.json` à fonte
publicada. A consolidação final deve preservar a ligação entre SHA da fonte,
árvore, snapshot, requisição e resultado, sem atribuir imagens antigas ao
candidato posterior.

## Adendo de recuperação dos artefatos C16

Em `2026-12-01T04:57:18Z`, a revisão dos artefatos concluídos confirmou
**um cenário nativo PASS e seis sintéticos FAIL**. Os dois casos 1440 pararam
no nome acessível do seletor de agente do host; os quatro casos 1024/390
pararam na seleção cortada após lista → mapa. O resultado em andamento na
tabela acima permanece o registro do corte original.

Os manifestos preservam êxitos anteriores à falha. Em 1440 claro foram
observados exploração/fato/fonte/retorno, promoção com recibo misto,
consulta/plano/resultado/salvar, conflito de rótulo/reexecução ligada/fluxo e
impacto/witness/diff/fonte. Em 1440 escuro foram observados exploração,
consulta e impacto. Reaproveitar essas observações nos limites sintéticos
declarados; não voltar a tratá-las como inexistentes nem promover o workflow
inteiro a PASS.

A revisão independente leu os **90 PNGs em oito contact sheets** e **nove
imagens em tamanho integral**, com hashes e limites em
[evidence/c16-visual-review.json](evidence/c16-visual-review.json).
Encontrou um defeito adicional localizado: as três fontes distintas do
primeiro passo do percurso gerado da investigação apresentam botões iguais
“Abrir fonte”, sem identificação do destino. O critério é distinguir cada
referência no rótulo visível e no nome acessível, preservando a composição.
Nenhum novo defeito de hierarquia foi identificado nas outras oito imagens
ampliadas. Isso não aceita as variantes interrompidas, os estados posteriores
ou a campanha inteira.

Os quatro guias/16 passos já constam como PASS no recibo C16 App unit; não
permanecem como pendência de vinculação a fontes. A aceitação de execução das
operações narradas, o p95, a migração e AT2-UX-FIND conservam evidências e
estados próprios.

## Os sete épicos no ponto de retomada

| Épico      | O que já existe                                                                                                                                        | Resíduo objetivo                                                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BASE       | B01–B08 aceitos nos limites documentados.                                                                                                              | Nenhum novo gate de BASE.                                                                                                                                                                                                 |
| EXPLORAR   | Catálogo independente de fatos, mapa/lista, três níveis semânticos, pesquisa recursiva, relações e inspector; testes nativos e de modelo.              | Qualificar as jornadas e composição final em 1440/1024/390, inspecionar imagens e medir o orçamento contratado. Encontrabilidade humana permanece externa.                                                                |
| CONHECER   | Biblioteca, detalhe e origem dos fatos, ownership, revisão individual/lote e formulários governados; proteção de observação alterada já passou em C16. | Fechar tipos da integração, observar promoção parcial e revisar documento/tabela/formulário finais. Reutilizar as provas nativas de decisão e promoção.                                                                   |
| INVESTIGAR | Planejamento de consulta, leitura com manifesto, impacto por revisão, witnesses, artefatos imutáveis, rótulos com revisão e linhagem de reexecução.    | Fechar tipos Schema/wire, executar salvar/reabrir/conflito/reexecução/exportação e inspeção de impacto já escritas; registrar G01–G03 com as evidências existentes e complementares.                                      |
| NARRAR     | Mapa de telas, fluxos, quatro guias reais, mudança por intenção, proposta/código e aceites declarados.                                                 | Observar navegação de tela/fluxo e aceitar/salvar/reabrir proposta; revisar layout final. A vinculação dos quatro guias às fontes já passou.                                                                              |
| ORQUESTRAR | Revisão, memória, atividade, operação, descoberta, preview/publicação Own, entrega e recuperação idempotente.                                          | Observar o ciclo de UI do host e fechar a revisão da composição dos modos de retomada/publicação com produtores já qualificados; registrar G04/UX-TARGET. Admissão durável não deve ser rotulada como execução concluída. |
| CONCLUIR   | Inventário de 11 rotas/18 ações, V2 como entrada normal, leitura anterior de formatos preservada, provas Core de migração.                             | Qualificar retorno de UI após escrita, destino final do caminho legado coberto, acessibilidade e desempenho, recibo final da campanha e integração revisada com CI válido.                                                |

## As doze jornadas: preservar prova e completar apenas a lacuna

| Jornada                           | Prova já aproveitável                                                                                       | Complemento finito                                                                                                                                                                           |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Encontrar unidade e aprofundar | C13 unit; navegação e identidade nativas; C16 layout.                                                       | Confirmar a jornada mapa → fato → fonte → retorno nas capturas finais, incluindo 1024.                                                                                                       |
| 2. Entender ownership             | Own nativo em C11; documento/cobertura em BASE; C16 preparação/admissão.                                    | Revisão final do documento e da distinção entre preparar, materializar e entregar.                                                                                                           |
| 3. Investigar impacto             | `workspace-impact.test.ts`, dependências Core e modelo de apresentação qualificados.                        | Executar a jornada existente com intermediário oculto, witness e painel de cobertura.                                                                                                        |
| 4. Comparar mudança               | Comparação Git nativa, caminhos por lado e intenção declarada qualificados.                                 | Executar a jornada existente de removido/base, delta, diff e fonte histórica.                                                                                                                |
| 5. Consultar regra                | Consulta nativa com fato/fonte, Core, Client e HTTP; plano e salvar observados parcialmente em C13.         | Concluir a jornada de resposta/fonte e reabertura; conferir visualmente o primeiro quadro de resposta.                                                                                       |
| 6. Verificar afirmação            | Oráculo nativo e identidade C11; os três resultados preservados pelo adaptador Core em C16.                 | Compor o recibo de native → Core → transporte/UI existente; escrever teste adicional somente se a revisão identificar uma ligação sem prova ou defeito concreto.                             |
| 7. Revisar e ratificar            | Escritas governadas nativas C11; proteção de observação alterada e diálogo C16.                             | A extensão `promotionMixedReceipt` já escrita deve mostrar um admitido, um recusado e o motivo preservado.                                                                                   |
| 8. Partir de tela                 | Extrator lê registro real; validação de fonte/digest e persistência qualificadas.                           | Observar tela → componente/fonte e lacuna não suportada na jornada existente; encontrabilidade humana é separada.                                                                            |
| 9. Seguir fluxo                   | Quatro guias/16 passos reais C16; classificação e integridade C13.                                          | Observar pausa, inspeção e retorno/próximo no percurso de navegador já escrito.                                                                                                              |
| 10. Comparar código e proposta    | Integridade de narrativa Core, recusas e salvar proposta por HTTP.                                          | A extensão `proposalAcceptanceSave` já escrita deve comprovar fonte, ator, motivo, critério, salvar e reabrir sem alterar o original.                                                        |
| 11. Entregar e retomar contexto   | Own, arquivos, seleção de origem, Session/SQLite, reconciliação C11/C12 e preparação nativa → admissão C16. | Executar `hostOperationLifetime`; revisar a composição das modalidades com as provas nativas. Preservar `start:false` como admissão e separar materialização local de Git/publicação remota. |
| 12. Retomar investigação salva    | Imutabilidade, CAS, leitor nativo e linhagem C12/C13.                                                       | A extensão `queryArtifactLifecycle` já escrita deve confirmar conflito/reload/retry, execução ligada, JSON exportado, fluxo explicativo e retorno ao resultado anterior.                     |

As jornadas podem ser comprovadas pela composição de produtor nativo, contrato
Core/HTTP e consumidor UI. Não se exige uma nova suíte monolítica nem uma
matriz cartesiana por modalidade. O que importa é que a composição sustente
exatamente o efeito e a identidade anunciados.

## Resíduos executáveis

### RES-01 — tipos e integração do candidato

**Estado no corte: FAIL com diagnóstico localizado.** Corrigir e requalificar:

- Core: `test/atlas-query.test.ts:118` passa `catalog.nodes[0]` potencialmente
  ausente à expectativa tipada. O caso funcional já passou; falta preservar
  a precondição de presença na tipagem.
- App i18n: falta `orchestra.atlas.query.verifyScope` no registro pt-BR.
- Diálogo: ref de título `HTMLElement` precisa corresponder ao heading real.
- `flow-native.test.ts`: compatibilidade de snapshot nativo/wire e tipo do ID
  do passo; a prova comportamental dos quatro guias já passou.
- `proposal-workspace.tsx`: accessor permite `"" | Proposal`; os vários
  diagnósticos de propriedades derivam dessa união.
- `query-workspace.tsx`: resultado Schema pode conter `null` onde o modelo
  wire espera ausência, especialmente proveniência de fatos.
- `workspace.tsx`: manifesto readonly para consumidor mutável e duas chamadas
  a `FactReasoning` ainda fornecem props anteriores (`model`).

**Concluir quando:** typecheck completo aplicável e o grupo de tipos App
passarem no candidato corrigido. Não relaxar schemas, asserts ou gates para
admitir estruturas incompatíveis. Reexecutar apenas os testes necessários ao
delta até a qualificação final da campanha.

### RES-02 — jornadas de navegador e aceite visual

**Estado no corte: execução C16 em andamento, aceite visual PENDING.**
Recuperar primeiro o resultado e artefatos de C16. Corrigir falhas observadas
e reexecutar o recorte afetado. O spec já contém as extensões de promoção,
artefato/reexecução e proposta; não recriá-las.

**Concluir quando:** as jornadas acima tiverem observação válida, sem erro de
JavaScript inesperado, e uma revisão independente aceitar as referências
finais de mapa/inspector, documento, tabela, resposta e formulário. Preservar
as variantes já fixadas, com largura menor e dois temas. A avaliação deve
examinar legibilidade, densidade, hierarquia, alinhamento, corte de conteúdo,
ações visíveis, foco e retorno; aprovação de teste não aprova a imagem.

### RES-03 — migração e caminho legado

**Estado: formatos preservados em Core; fechamento de UI pendente.**
[MIGRATION.md](MIGRATION.md) já mapeia as 11 rotas e 18 ações. Os testes puros
preservam ID, escopo, origem, alvo, manifesto e operação entre links. O leitor
nativo e Session/SQLite após escrita já foram exercitados.

**Concluir quando:** houver observação do retorno à UI anterior após escrita
representativa, com dados/IDs preservados e sem duplicação, composta com os
recibos Core existentes; todos os destinos inventariados forem reconciliados;
e o caminho antigo coberto receber o destino final previsto em PLAN §17.
`experience=1` é uma compatibilidade temporária da prova, não um segundo
produto em desenvolvimento. Remover somente superfícies substituídas cuja
cobertura tenha sido comprovada; formulários compartilhados que continuam
autoritativos não são duplicação.

### RES-04 — acessibilidade e comportamento compartilhado

**Estado: evidência parcial válida; revisão final pendente.** A proteção de
rascunho/operação e retorno de foco do diálogo passou em C16. BASE e os specs
de navegador já exercitam seleção por teclado, Escape e retorno ao mapa.

**Concluir quando:** as superfícies finais de referência preservarem ordem
de leitura, nomes acessíveis, foco visível, contraste e redução de movimento;
ações não dependerem apenas de hover; e o fluxo essencial funcionar na
largura pequena. Reutilizar os componentes e cenários existentes, adicionando
prova somente para lacuna concreta da implementação final.

### RES-05 — desempenho contratado

**Estado: PENDING real.** O baseline existente mede enumeração/modelo nativo
em cinco amostras. As observações de captura incluem transporte e espera
Playwright. A comparação de layout mede uma projeção rasa. Nenhuma dessas
provas certifica os percentis de interação ou pintura.

**Concluir quando:** medir, no corpus indexado representativo acordado,
seleção local **p95 ≤100 ms**, escopo em cache **p95 ≤500 ms** e primeiro mapa
útil já indexado **p95 ≤2 s**. Instrumentação deve começar na interação e
terminar no estado útil/pintura definidos, registrar repetições, cache,
hardware, versões, tamanhos e limitações. Separar indexação de abertura.
Conservar progresso/cancelamento em operações prolongadas. As metas foram
fixadas em BASE e não serão recalibradas depois para converter falha em PASS.
Um corpus indisponível recebe impedimento explícito; não é substituído por
uma alegação de escala baseada somente em oito nós.

### RES-06 — recibos e vínculo de aceite

**Estado: consolidação pendente.** Publicar o recibo de continuação previsto
em `evidence/continuation-qualification.json`, atualizando os vínculos dos
WPs e de `campaign-status.json`. Incluir fonte, snapshot, comando/requisição,
corpus, ambiente, resultados, imagens/hashes, revisão e limites.

**Concluir quando:** G01–G04, UX-TARGET e MIG-WRITE apontarem a evidência
compatível e revisada; as doze jornadas e o inventário tiverem decisão
explícita; e a descrição da PR refletir o código realmente incluído. Manter
AT2-R1 imutável. Não promover automaticamente um antigo `PENDING` a PASS sem
examinar a evidência, nem tratar estado documental antigo como código ausente.

### RES-07 — integração final

**Estado: sem merge.** Reconciliar a base atual de `dev` e o encadeamento das
PRs #1783/#1784 depois de estabilizar o candidato. Reutilizar CI anterior
apenas quando a árvore e o escopo continuarem aplicáveis; executar os gates
finais exigidos pelo repositório e revisar o delta integrado.

**Concluir quando:** candidato e destino estiverem identificados, revisão
independente concluída, verificações aplicáveis verdes, conflitos resolvidos
e merge registrado. Esse fechamento não implica deploy nem troca do runtime
do dono. O aceite humano externo abaixo permanece identificado enquanto
não houver sua evidência.

## Gate externo separado: AT2-UX-FIND

O contrato exige **cinco sessões com pessoas** que não conheçam os caminhos
escolhidos, usando o corpus já fixado de seis objetos heterogêneos. São duas
tarefas sem caminho, ID ou unidade fornecidos: encontrar pela finalidade e
partir de uma tela até a implementação. Em cada tarefa, pelo menos quatro
das cinco pessoas devem encontrar objeto e evidência em até 240 segundos,
sem orientação. Registrar tempos, intervenções e confusões.

**Estado: PENDING_EXTERNAL_SESSIONS.** Revisão por agentes, automação,
screenshots ou conhecimento prévio do autor não substituem essa prova. A
ausência dessas sessões impede declarar o aceite integral contratado; não
impede concluir as correções, medições, revisões e documentação executáveis
acima. Nenhum pedido ao usuário deve interromper esse trabalho antes de
produzir um candidato concreto e revisável.

## Ordem de retomada e condição de parada

1. Corrigir RES-01 enquanto se recuperam C16 visual/layout e seus artefatos.
2. Fechar RES-02–RES-04 reaproveitando as jornadas e provas nativas existentes.
3. Produzir a medição que falta em RES-05; corrigir somente violações observadas.
4. Consolidar RES-06, validar o candidato integrado e concluir RES-07 conforme
   a autorização vigente. Registrar separadamente o gate humano externo.

Não há outra rodada aberta de planejamento geral. Ideias novas pertencem a
uma versão posterior. Reabrir um item aceito exige regressão, contradição ou
violação demonstrada de um critério AT2-R1. Quando os sete resíduos estiverem
resolvidos, o restante deve ser apenas a evidência externa identificada,
caso ela ainda não tenha sido produzida.

