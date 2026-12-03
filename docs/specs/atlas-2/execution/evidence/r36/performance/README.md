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
