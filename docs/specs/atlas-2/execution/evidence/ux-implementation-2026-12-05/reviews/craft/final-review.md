# Atlas — parecer final independente de acabamento visual

## Decisão

**O perfil visual de acabamento está concluído, sem bloqueador concreto remanescente nos estados inspecionados. C1, C2 e C3 estão encerrados.** A evidência que faltava de C1 foi examinada pessoalmente: os dois cartões `v2` exibem caminhos distintos e completos, simultaneamente no mesmo mapa, tanto em `standard` quanto em `overview`.

**Não exijo uma nova imagem estética após a correção exclusivamente de foco/scroll da fonte 7.** A composição e o CSS permanecem no escopo declarado como inalterado. Os seis casos comportamentais pendentes continuam dependentes do resultado final do CI; este parecer não os aprova antecipadamente e não declara o gate global PASS. A repetição da matriz visual não substituiria essa verificação de comportamento.

Este é o parecer de um agente independente que não implementou o produto. Não representa aceite visual de Gustavo nem teste humano.

## 1. Fechamento de C1: o caso exato que faltava

Inspecionei estes **dois PNGs originais**, com dimensões físicas de 1440 × 900, tema claro. Os bytes conferem com os hashes da galeria e do manifesto original. O arquivo ZIP também teve o hash conferido.

| Evidência | Observação visual pessoal | Resultado do teste de origem |
| --- | --- | --- |
| H6S — `standard` | Os dois cartões têm título `v2`. O consumidor mostra `modules/v2`; o diretório interno mostra `packages/app-shell/src/orchestra/chapters/atlas/v2`. O caminho longo quebra em linhas e permanece completo, sem corte ou sobreposição. | PASS |
| H6O — `overview` | A informação secundária é reduzida, mas ambos os caminhos continuam completos e simultaneamente visíveis. A redução de detalhe preserva a identidade necessária para distinguir os cartões. | PASS |

![C1 — homônimos simultâneos no nível standard](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-homonyms-round-6/packages/app-shell/e2e/test-results/orchestra-atlas-v2-map-ref-30c04-w-detail-production-channel-chromium/atlas-v2-synthetic-map-simultaneous-homonyms-standard-1440-light.png)

![C1 — homônimos simultâneos no nível overview](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-homonyms-round-6/packages/app-shell/e2e/test-results/orchestra-atlas-v2-map-ref-30c04-w-detail-production-channel-chromium/atlas-v2-synthetic-map-simultaneous-homonyms-overview-1440-light.png)

O teste automatizado correspondente confirmou dois cartões com caminho obrigatório, texto integral de cada caminho, visibilidade e presença integral na viewport nos dois níveis. Verificou também ausência de clamp e de overflow do texto e que o centro do caminho pertence ao botão do cartão. O manifesto registra `map-camera-preserved` e nenhuma violação geométrica nos dois checkpoints. Essas verificações apoiam a inspeção visual; não são uma generalização para todos os nomes ou grafos possíveis.

A fixture declara a adição de `modules/v2/index.ts` como consumidor de `atlas-route.ts`, com os caminhos distintos usados pelo produto. Trata-se de **UI de produção sobre dado sintético declarado**, sem indexador nativo ou armazenamento de produção. O achado anterior era a perda do discriminador no cartão; esse comportamento está corrigido e agora tem comprovação visual específica.

## 2. Proveniência e integridade

| Campo | Valor |
| --- | --- |
| Fonte 6 capturada | `65253c054e1f67616d36f75c7e75b41ec14b9f5c` |
| Run | `47563428611` |
| Snapshot | `5884360723c4ccd3d59fda6743d65f01a962ecfb` |
| Lote executado | `atlas-v2-map-refinement.spec.ts` — **11 PASS / 0 FAIL** |
| Caso de homônimos | `Atlas Map distinguishes simultaneous homonyms at standard and overview detail @production-channel` — PASS |
| PNGs examinados nesta fase | 2 originais, H6S e H6O |
| Relação entre fontes | Segundo o coordenador, a fonte 6 altera somente testes; a produção é idêntica à fonte 5. |

| Arquivo | SHA256 conferido |
| --- | --- |
| H6S — standard | `f70a3a486dd656e76788a1ea5433524b6f1c732d0b5e673a9f95a11c175f2b3d` |
| H6O — overview | `8dfcbc066c6b599a245138c3d640259311c6844454661bf47d7f6bdd57387fca` |
| Galeria da rodada 6 | `2c215553553feac4234cffd42f87e5276ebe8308ea8381c14bce9129351812d8` |
| ZIP original | `5b55f6a50a7f3d1301028fcd5a93b1f5e6baf58e44f61af7875230614c16258f` |

Fontes: [galeria original](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-homonyms-round-6-gallery.json), [resultados por teste](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-homonyms-round-6-test-results.json) e [manifesto original do cenário](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-homonyms-round-6/packages/app-shell/e2e/test-results/orchestra-atlas-v2-map-ref-30c04-w-detail-production-channel-chromium/atlas-v2-synthetic-capture-manifest.json).

O campo `independentVisualReview: PENDING` do manifesto automatizado original foi preservado. Este parecer registra a revisão independente em documento separado, sem alterar a evidência recebida.

## 3. Demais achados e composição já verificados

As conclusões abaixo mantêm a proveniência real da **fonte 4, `ca4cc159345fc4b657dbf73ca13ff24485b736ef`**. Elas não são apresentadas como novas capturas da fonte 6 ou 7. O inventário completo retido no JSON final reúne 14 originais pessoalmente vistos na fase anterior e os dois originais novos desta fase.

| Item | Decisão e evidência |
| --- | --- |
| C2 — cobertura das relações | Encerrado. População, cobertura parcial e explicação de limite estão visíveis antes da contagem, inclusive com Relações recolhido, em 390px e 1440px, claro e escuro. O mapa conserva cobertura compacta fora da legenda. M18, M20, M31, M32 e M33. |
| C3 — preparação nomeada em largura estreita | Encerrado. A faixa mantém ação textual e sujeito, distinguindo próximo alvo e prévia a continuar. Os cabeçalhos distinguem `atlas/index.ts` e `v2/index.ts`. M18, M32, F12, F15 e F16. |
| Lista | Sobreposição da última linha interna com Consumidores corrigida em 1440px. Em 390px, as linhas se separam e a legenda fica inteira, com cobertura visível. F34 e F42. |
| Leitor nativo a 600px | Título, caminho, tabs e finalidade inicial inteira cabem na primeira leitura. Após scroll, Impacto e Consultar estão inteiros. F32 e F30. |
| Leitura de relação | O corpo começa com cobertura, seguida de origem e destino completos. M31. |

Os testes completos de origem de F30, F32, F34 e F42 falharam em etapas posteriores. Esses PNGs confirmam a composição dos checkpoints descritos; não convertem suas jornadas inteiras em PASS. Na fonte 4, mapa teve **21 PASS / 1 FAIL**, fluxos **15 PASS / 6 FAIL** e o subconjunto de continuidade **14 PASS / 0 FAIL**. O lote da fonte 6 com 11/11 PASS tem seu próprio escopo.

As observações, imagens, hashes e resultados individuais estão no [parecer visual da fonte 4](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/reviews/craft/source-4-visual-review.md) e foram retidos em [final-review.json](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/reviews/craft/final-review.json).

## 4. Medições e impressão estética

As medições originais do CI na fonte 4, retidas no JSON final, registram nomes de quatro cartões a **16px efetivos**, com escala de tela 1. Para os conectores, os contrastes calculados a partir das cores computadas compostas sobre a superfície foram:

| Estado medido | Tema claro | Tema escuro |
| --- | --- | --- |
| Conector neutro | 3,43:1 | 5,42:1 |
| Conector selecionado | 9,69:1 | 8,76:1 |

Esses valores descrevem o método e os elementos medidos, não cada pixel suavizado da captura. O corredor de interação de 24px registrado não foi convertido em uma alegação de alvo quadrado de 24 × 24px. A medição de nomes não certifica toda a tipografia. Fontes: [anexos de mapa](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-map-round-3-attached-json.json) e [anexos de fluxos](sandbox:/workspace/scratch/79696ea3bf92/atlas-implementation/evidence/ui-flow-round-3-attached-json.json).

**Impressão estética:** material sólido, hierarquia e separação entre mapa e leitor estão coerentes com Cartografia com leitor. Os caminhos de homônimos acrescentam informação necessária no ponto de escolha; o modo `overview` reduz texto secundário sem apagar essa identidade. A amostra não justifica outra mudança de paleta, sombra, arredondamento ou densidade.

## 5. Fonte 7 e alcance do fechamento

O coordenador informa que a fonte 7 corrige apenas foco/scroll, sem CSS. Comparei novamente os bytes dos quatro CSS do mirror atual com o manifesto da leitura da fonte 4: `explorer-map.css`, `atlas-v2.css`, `exploration.css` e `workspace.css` conservam seus hashes. Essa conferência identifica os arquivos locais; a relação entre commits remotos permanece atribuída ao coordenador.

**Não há nova captura estética exigida por este perfil para essa correção de foco/scroll.** O acabamento observado está encerrado, enquanto a comprovação dos seis comportamentos afetados pertence ao resultado final dos casos de CI já existentes. Nenhuma nova matriz de screenshots ou cenário hipotético foi acrescentado. Este documento não atesta o comportamento futuro da fonte 7, não dispensa os resultados pendentes e não aprova o gate global.

## Limites

O cenário final C1 é sintético, em 1440 × 900 claro, nos dois níveis indicados, com câmera preservada. A leitura nativa anterior usou corpus de fonte derivado e isolado. As conclusões se restringem aos casos exercitados e às superfícies explicitamente mantidas; não demonstram completude para qualquer repositório, nome, tema ou zoom.

Não executei produto, navegador, testes ou typecheck local e não modifiquei produto/testes. Não houve imagem gerada, participante humano, teste humano cronometrado ou aceite do proprietário. O parecer final registra a revisão independente de craft e preserva a distinção entre composição aprovada e comportamento ainda pendente de CI.
