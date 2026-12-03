# Primeiro mapa do Atlas — medição local

Candidato `8b3c24b9b15d64366b02c217539aca5f572b124a` sobre `c1aefc71775ef33601a67e3e405e1764eaa44caf`. O mapa agrupou a contagem de arquivos pelo pai canônico, passou a preparar a busca reversa apenas quando é pedida e calculou uma vez a pertinência de cada ponta da aresta ao escopo.

A comparação reutilizou um [snapshot capturado no R34](../../r34/navigation/README.md), com SHA-256 `88b5ff4ef0ff8bd13ade47e0f2d76fe9098526239c29f7514786f75dcda3df6a`, 21.676.202 bytes, 21.694 objetos e 71.121 arestas. Cada coleta usou 14 pares com ordem alternada após aquecimento. O intervalo começa na criação do modelo do workspace e termina na projeção espacial de `packages/app-shell/src/orchestra/chapters/atlas`. A leitura e o parse do corpo ocorreram fora desse intervalo.

| Runtime isolado no Mac Intel | Mediana original | Mediana candidata | Mediana da redução por par |
| --- | ---: | ---: | ---: |
| [Bun 1.3.14](bun-pairs.json) | 1.340,6 ms | 652,8 ms | 685,7 ms |
| [Chromium 158](chromium-pairs.json) | 1.206,8 ms | 779,5 ms | 322,7 ms |

A comparação de conteúdo conferiu o SHA-256 `7c2f30b55749882117c99023ae7b8ca4352ed124fed0c759ad1b37d8ca2398e8` dos nós apresentados, dos mapas para cinco escopos e das relações de consumo. Os testes focais executaram 37 casos e 151 asserções, sem falhas, incluindo o caso de arquivo repetido, ciclo e nó órfão. A checagem TypeScript focada nos dois arquivos mudou de escopo depois que a checagem completa do app foi interrompida durante a etapa E2E. A checagem focada passou sob as opções estritas do app. Os guards de repositório passaram com zero gates e erros.

Esta primeira coleta mede apenas a construção do modelo e da projeção espacial.

## Primeiro mapa renderizado em Chromium

O componente `AtlasExplorer` e seu CSS foram compilados em um único bundle Vite com os dois modelos. A montagem isolada fornece o contexto do Atlas, os textos em português e as variáveis de tema necessárias ao componente. Os dois modelos recebem o mesmo catálogo e o mesmo corpo arquivado por HTTP de loopback. A execução usa Chromium 158.0.8127.108, contextos novos, viewport de 1440 × 900 e cache HTTP desativado. O primeiro par aquece a execução. Os seis pares seguintes alternam a ordem original → candidato e candidato → original.

O marco do DOM exige que o mapa, o manifesto, o escopo e o cartão `kit` confiram com o cenário. A segunda chamada de `requestAnimationFrame` após esse marco registra uma oportunidade de desenho. O teste também exige que pelo menos metade do cartão esteja dentro do viewport e aguarda as fontes. Cada navegação carrega uma vez os 21.676.202 bytes do snapshot.

| Intervalo | Mediana original | Mediana candidata | Mediana da redução por par | Candidato mais rápido |
| --- | ---: | ---: | ---: | ---: |
| Modelo do workspace e projeção espacial | 1.024,5 ms | 581,6 ms | 438,0 ms | 5/6 |
| Fim da resposta ao mapa no DOM | 2.609,8 ms | 2.181,3 ms | 485,7 ms | 5/6 |
| Fim da resposta à oportunidade de desenho | 2.938,0 ms | 2.552,4 ms | 417,0 ms | 5/6 |
| Navegação ao mapa no DOM | 3.869,3 ms | 3.392,3 ms | 288,5 ms | 4/6 |

O cartão ficou inteiramente dentro do viewport nas 14 navegações. O DOM do Explorador teve o mesmo SHA-256 nas 14 amostras. As duas capturas de aquecimento têm os mesmos bytes e mostram o mapa, o cartão `kit`, 133 relações declaradas e o indicador de cobertura parcial. O PNG foi capturado após a verificação do mapa. [Tempos brutos](render-pairs.json) · [Resumo](render-summary.json) · [Captura](render-first-map.png), SHA-256 `2ee4cfdc4a4af0343096ddc315b9be91dfd6cbdda0af85d22fa513ea7de877d0`.

O build completo do app local foi interrompido após mais de 13 minutos na transformação dos módulos, antes de gerar o HTML. Os primeiros ensaios do componente foram interrompidos por contexto incompleto na montagem. A versão final da montagem compilou 30 módulos em 52 segundos. A comparação local cobre a renderização do Explorador sobre o snapshot arquivado. A partida e o roteamento do aplicativo completo, o backend nativo e o p95 de bitmap representativo permanecem sem medição neste candidato. O [recibo representativo da R36](../performance/README.md#qualificação-representativa-no-produto) segue vigente e RES-05 segue aberto. [Registro das tentativas](render-attempts.json).
