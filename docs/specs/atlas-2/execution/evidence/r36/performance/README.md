# Atlas R36 — diagnóstico curto do mapa

[Run Linux 47194966299](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47194966299), fonte `48d6c1656a83439a8cd9a484c58c0ef5a5f0a19a`, snapshot `4f8d412a4ffd26e93817c74e0b836e3ab67faeea`, um worker, Chromium de produção, zero retries. O snapshot tem a fonte como pai único e acrescenta `.ci-run.json`. O [recibo cru](atlas-r36-diagnostic.json) tem SHA-256 `39017282761686a2dfde51510a9fb617f4e9fd1a419beb86acea40eb24112de7`, conferido com o log do runner e revisão independente. Artefato 15770324609, 10.165 bytes, digest GitHub `533990f91a31a3c6d09999d6673a56fed626c0c58770e05012902316e6a1e3a3`.

Uma preparação nativa, seis GETs de snapshot 200 sem perdas na instrumentação. O primeiro é readiness, seguido de aquecimento do navegador, três navegações instrumentadas e controle do navegador sem marcadores. O servidor estava instrumentado em todas. A preparação teve 21.887 objetos, 71.329 arestas e 8.874 documentos indexados. O manifesto e o hash do SCIP estão no recibo. Os cinco corpos observados no navegador têm 21.800.076 bytes, coincidentes com os tamanhos declarados pelo servidor. Esta é uma igualdade de tamanho. A revisão dos bytes canônicos e atualização de conteúdo pertence aos testes funcionais correspondentes.

| Fase nas três amostras instrumentadas | 1 (ms) | 2 (ms) | 3 (ms) |
| --- | ---: | ---: | ---: |
| TTFB do snapshot | 1.277,5 | 1.289,8 | 1.225,4 |
| Servidor, HTTP antes de devolver a resposta | 1.238,9 | 1.267,2 | 1.221,5 |
| Leitura nativa, inclusiva | 950,5 | 932,5 | 933,7 |
| Captura do índice, inclusiva | 448,3 | 441,8 | 435,9 |
| Leitura do artefato | 166,7 | 160,6 | 162,2 |
| SHA-256 fresco | 281,3 | 280,8 | 273,3 |
| Digests canônicos de leitura, soma de invocações registradas | 205,5 | 210,4 | 218,9 |
| Elegibilidade da resposta | 145,6 | 174,0 | 151,1 |
| Igualdade da resposta | 130,2 | 131,8 | 124,1 |
| Parse do JSON | 42,3 | 47,8 | 38,9 |
| Fim da resposta ao DOM útil observado | 331,8 | 297,5 | 284,8 |
| Modelo de Atlas | 0,6 | 0,6 | 0,6 |
| Navegação ao DOM útil observado | 2.169,5 | 2.180,6 | 2.078,3 |

As fases inclusivas se sobrepõem às subfases. Os relógios servidor e navegador são separados. Os dados brutos preservam as cinco observações comparáveis dentro da preparação, sem percentis em três linhas. Os caches de índice, digest e resposta foram hits em todas as cinco leituras de navegador. A leitura fresca e o fingerprint são necessários mesmo em hit. O processamento do review acabou antes da publicação nas três linhas. Alterar admissão, aumentar limites, retirar a espera de review ou trocar o codec careceria de evidência nesta coleta.

A ordem do diagnóstico e as chamadas de produção localizaram o segundo digest de índice Git, em torno de 33 ms por linha, e o digest de observação, em torno de 135 ms. O primeiro pode reutilizar o digest se uma segunda captura fresca retornar exatamente os mesmos dados. O segundo continua canônico. O walk de elegibilidade da resposta custa de 145,6 a 174,0 ms, ainda com 54.344 provas reutilizadas por amostra. A intervenção no servidor mantém todos os orçamentos e a comparação integral.

A seleção foi **parcial**. O primeiro evento retornou intervalo 100–108 ms e o segundo 92–100 ms. Os respectivos tempos até o DOM útil observado foram 153,4 e 103,7 ms. O primeiro ficou inconclusivo pela ligação de semântica no dispatch. [A análise da população R35](../selection/) mostra por que essa observação não certifica o limite primário de bitmap. Nenhum tempo foi descontado nem usado como tempo de apresentação física.

A coleta não muda RES-05, C05 ou o aceite humano. O relatório de seleção do Playwright conserva caminhos do checkout Linux de CI para vincular o seletor. O recibo de timings não contém corpos HTTP, DOM, diretórios privados ou tokens.

### Cauda de renderização e separação dos relógios

A revisão da população R35, no ZIP preservado de SHA-256 `794b600c90732162380429cd613ec9a640eeeaf4f9cc2adf1ebf42b96e985d8a`, encontrou 31 de 102 intervalos `responseEnd → DOM` acima de 800 ms. Por repetição, foram 9/34, 7/34 e 15/34. Em todas, os índices 0, 3, 4, 5 e 10 tiveram cauda longa. Houve 28 casos depois da primeira navegação, incluindo 13 depois do índice 10. O carregamento do documento principal havia terminado até 490,9 ms, antes de qualquer fim de resposta do snapshot observado, a partir de 1.955,2 ms. As diferenças de navegação e as correlações com o fim de rede são descritivas e não localizam trabalho no intervalo posterior.

Na R36, o aquecimento do navegador teve 943,6 ms de cauda. As três linhas instrumentadas tiveram 284,8–331,8 ms, e o controle aos 285,2 ms. Esse padrão, com a ausência de uma causa exclusiva em modelo, codec ou review, não sustenta uma alteração adicional de renderização nesta rodada.

### Confirmação das intervenções na coleta curta

[Run Linux 47199107193](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47199107193), fonte `5cf2dbb6390fd15d6e33177790e72a88a846fa7b`, snapshot `7d0a58e144d0ec8a48b061e5a96060f9b75d7b02`. O [recibo após as intervenções](atlas-r36-optimized-diagnostic.json) tem SHA-256 `148b633b0da8877e8c91f41d1b3823e56c58cb95505995bea2c4aeb7cdb807d6`. A auditoria independente o reconstituiu a partir do log e conferiu o hash. Foram três amostras instrumentadas válidas, mais aquecimento e controle, com seis GETs 200, zero perdas e tamanhos iguais em 5/5.

| Fase, mediana de três linhas | Antes (ms) | Depois (ms) |
| --- | ---: | ---: |
| Handler | 1.238,9 | 1.213,0 |
| Leitura nativa inclusiva | 933,7 | 1.009,8 |
| Soma dos digests canônicos | 210,4 | 175,0 |
| Elegibilidade | 151,1 | 77,4 |
| Igualdade | 130,2 | 168,4 |
| Elegibilidade e igualdade somadas dentro de cada amostra | 275,7 | 246,3 |
| TTFB | 1.277,5 | 1.227,7 |
| Navegação ao DOM útil observado | 2.169,5 | 2.075,0 |
| Fim da resposta ao DOM útil observado | 297,5 | 394,2 |

O número de calls canônicos desceu de 12 para 11 em cada amostra, o que demonstra a remoção dessa repetição. O SCM continuou fazendo as duas consultas frescas. Todos os hits de cache mantiveram leitura fresca e SHA-256. O maior intervalo após o fim de rede voltou a aparecer e atingiu 1.036,9 ms. A seleção continuou parcial, com uma observação inconclusiva e uma vinculada de 108–116 ms.

As contagens do corpus e os tamanhos de resposta são iguais nas duas preparações. Os manifests, o hash do índice e a CPU mudaram. As diferenças de tempo descrevem essas duas coletas. A redução observada na elegibilidade veio acompanhada de aumento na igualdade e ainda não estabelece um ganho global causal. A qualificação representativa usa o produto sem instrumentação e o protocolo original.

### Qualificação representativa no produto

[Run Linux 47199861725](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47199861725), fonte `3244dda728aba49cdc33338450d74ed4404ea0ac`, snapshot `ef550cb82671dbe34aaf9e1b49adaff63a6c865f`. O request, os metadados, o log e o [resultado recalculado](representative-review.json) estão preservados. As três repetições passaram, com **306/306 observações**, sem falhas, skips ou retries. O p95 agregado é o 97º valor entre as 102 observações da operação. Nenhuma amostra foi removida e nenhum overhead foi descontado.

| Operação | Meta primária | Bitmap p95 R35 | Bitmap p95 R36 | DOM p95 R36 | Resultado numérico primário |
| --- | ---: | ---: | ---: | ---: | --- |
| Primeiro mapa já indexado | 2.000 ms | 3.446,4 ms | 3.459,1 ms | 3.321,9 ms | Acima da meta |
| Escopo em cache | 500 ms | 402,7 ms | 342,7 ms | 151,6 ms | Dentro da meta |
| Seleção local | 100 ms | 428,6 ms | 402,1 ms | 190,3 ms | Acima da meta |

O Event Timing suplementar da seleção liga 102/102 eventos, com intervalo p95 **84–92 ms**. O escopo registra **116–124 ms**. O limite primário preserva a observação do DOM, a instrumentação do protocolo e o recebimento do bitmap. Os três relógios não representam a mesma grandeza.

Corpus R36 estável nas três repetições, **21.913 objetos / 71.421 arestas / 8.881 documentos**, manifesto `13e9f30de58c8f4686512efbb1c821e705cea5269c3036bf648eb7bace67ed81`, consistência `mixed`, Linux AMD EPYC 9V45. As métricas R35 foram coletadas com corpus e CPU diferentes. As mudanças são descritivas. Na R36, 20/102 intervalos `responseEnd → DOM` ultrapassaram 800 ms, distribuídos em 7, 8 e 5 por repetição, ante 31/102 no R35.

O [artefato original](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47199861725/artifacts/15772484790) tem 102.739.016 bytes e 354 membros. O SHA-256 é `a1207995de2d14de24a713bea507a1c388fa5d9a7e1cbdffe5f06838dc38baf1`. O auditor conferiu o CRC de todos os membros, digest e dimensão dos 306 PNGs e os vínculos de snapshot e manifesto. O resultado numérico não concede certificação global de performance. **RES-05 OPEN / NOT_CERTIFIED**.

A revisão visual independente abriu **16 PNGs originais**, um por classe de bytes. As 290 capturas restantes foram comparadas integralmente com os representantes. Todas as classes mostraram os mapas e, nas seleções, os cards e inspetores esperados. A classe compartilhada entre primeiro mapa e escopo em Atlas mostrou os dois cards exigidos. O painel preservou as indicações de ausência de ownership e policy. O parecer vale para o viewport capturado, com o vínculo de manifesto nos recibos. O aceite humano permanece separado.

O [ZIP original comprimido](representative-original.zip.xz) está arquivado junto do [manifesto de preservação](representative-preservation.json). A descompressão reproduz o tamanho e SHA-256 originais.
