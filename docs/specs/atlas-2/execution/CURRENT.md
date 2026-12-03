# Atlas 2.0 — estado atual R35

Contrato: **AT2-R1**. Campanha: **IN_PROGRESS / NOT_GRANTED**. Desempenho: **NOT_CERTIFIED**. Humanos: **0/5**.

**R35 implementou o candidato do primeiro mapa e concluiu os gates funcionais focais. A medição representativa está em execução.** Fonte de produto [b96c055](https://github.com/gustavomhss/hugr-orchestra/commit/b96c055f5f416b246773cc05c07f6239d888f9e0), branch `atlas-first-map`, árvore `ec8785f3547da4436ff30a27d9d33bfaffde2215`. A base permanece a composição R34 `1dd9750e2698020ba2c7b4c49f14a02303f8d4a0`, com dev fixado em `528d34c0873a1286f9d7b18ca2bebe6dd16982bb`.

O [checkpoint R34 publicado](https://github.com/gustavomhss/hugr-orchestra/commit/5e7d18488aa77a89840e800289779b3925cc71bb) preserva os gates da composição, as três navegações diagnósticas e seus originais. O [CURRENT R34](https://github.com/gustavomhss/hugr-orchestra/blob/5e7d18488aa77a89840e800289779b3925cc71bb/docs/specs/atlas-2/execution/CURRENT.md), o [índice R34](evidence/r34/README.md), o [checkpoint R33](https://github.com/gustavomhss/hugr-orchestra/blob/57a18d59fdee108850c6b80fa0ed8a51e7c8072d/docs/specs/atlas-2/execution/CURRENT.md) e [RESUME.md](RESUME.md) mantêm o histórico, seus vínculos e limites.

## Delta implementado

- O servidor reutiliza provas apenas de folhas primitivas imutáveis já validadas, vinculadas à entrada atual e à captura exata. Leituras nativas frescas, budgets lógicos, contexto mutável, profundidade, invalidação e concorrência continuam verificados.
- O controller evita serializar o primeiro snapshot para compará-lo com uma leitura anterior ausente.
- O snapshot usa um signal dedicado para evitar a adoção recursiva pelo store; os quatro pontos de publicação são atômicos por `batch`, mantendo a API de leitura.
- Os ícones reutilizam templates por documento e clona nós independentes. O caminho SSR preserva o markup.
- As regressões cobrem folha rasa congelada, ordem e `-0`, limites, contexto, publicação atômica do modelo e atualização de glyphs/refresh da página de produção.

São sete caminhos de produto/teste/configuração. Não há mudança em Protocol, HttpApi público, outputs gerados ou no módulo nativo Atlas. Nenhum ganho de desempenho é declarado antes da coleta e revisão.

## Qualificação Linux concluída

| Gate | Fonte e snapshot | Resultado |
| --- | --- | --- |
| [Server 47131498375](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47131498375) | fonte `ed4a63c`; snapshot `b7fc82597c8478ceafa006ff2b9dd1dfb12e1918`; blobs Server idênticos em `b96c055` | **16 pass / 0 fail / 521 assertions**. Teste e cleanup SUCCESS. |
| [Regressões UI/modelo 47132373967](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132373967) | fonte `b96c055`; snapshot `898be25800d67d8dd6e788142b756c175dc45af0` | Teste e cleanup **SUCCESS**. |
| [Tipos combinados 47132383743](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132383743) | fonte `b96c055`; snapshot `ac4a52695ef12513c6fc8988627e4e56c420a9ec` | Teste e cleanup **SUCCESS**, incluindo configuração E2E. |
| [Página de produção 47132394330](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47132394330) | fonte `b96c055`; snapshot `41138d6f7c4e2c28e8369d5f7e6a462bac49c420` | Teste e cleanup **SUCCESS**. HTTP/SSE sintéticos explícitos; não é navegação nativa de desempenho. |

As primeiras tentativas não são apagadas: tipos `47130035870` falhou por TS6307 (include explícito de icons.ts ausente), corrigido no candidato; o request `47130046718` falhou antes do teste por usar o config de performance com spec funcional. O request foi corrigido para `e2e/playwright.production.config.ts`. A revisão final deve preservar esses registros e os logs completos.

## Medição em andamento

[Run 47133493251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47133493251), fonte `b96c055`, snapshot `0bcf20c15fb5211da09fd0643662943881ab6c22`. O único delta de execução é `.ci-run.json`, blob `0244aaa826addf58860689d37a160e8164205124`, com bytes idênticos ao request representativo R33.

Protocolo e harness permanecem inalterados: três repetições, 34 observações por operação/repetição, 306 esperadas, worker único, zero retries. Não antecipar resultado, pressupor completude, converter diagnóstico em população ou atribuir ganho causal entre corpora diferentes.

A última coleta representativa concluída continua sendo [R33 47106624728](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47106624728), fonte `8b1fe45`: mapa bitmap p95 **3.497,3 ms** (meta 2.000), escopo **384,9 ms** (meta 500), seleção **406,4 ms** (meta 100). Event Timing da seleção **92–100 ms** é observação suplementar distinta. **RES-05 permanece aberto.**

## Integração, continuidade e aceite

A composição de revisão reúne a fonte `b96c055` com o checkpoint R34; não faz merge em dev nem deploy. Os guards devem ser lidos no HEAD efetivo do PR #1836 e não herdados do R33. Dev direto foi observado em `b2437db1424a31351863ceda6c2920119cd4ab83`, cinco commits além da base fixada; a medição em curso não inclui esses commits.

Próximo trabalho: concluir a coleta, auditar recibos e bitmaps, publicar evidências e resultados, verificar guards finais e registrar o próximo gargalo real. A latência fria de Ownership permanece separada do mapa já indexado. A busca histórica C05 permanece **CLOSED**.

AT2-UX-FIND permanece **0/5 pessoas reais**, com duas tarefas por pessoa, pelo menos 4/5 concluindo cada tarefa em até 240 s sem orientação e com objeto/evidência corretos. Agentes, screenshots e CI não substituem essas sessões. O gate externo não bloqueia a execução técnica restante nem autoriza aceite artificial.
