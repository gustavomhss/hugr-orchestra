# Primeiro mapa do Atlas — medição local

Candidato `8b3c24b9b15d64366b02c217539aca5f572b124a` sobre `c1aefc71775ef33601a67e3e405e1764eaa44caf`. O mapa agrupou a contagem de arquivos pelo pai canônico, passou a preparar a busca reversa apenas quando é pedida e calculou uma vez a pertinência de cada ponta da aresta ao escopo.

A comparação reutilizou um [snapshot capturado no R34](../../r34/navigation/README.md), com SHA-256 `88b5ff4ef0ff8bd13ade47e0f2d76fe9098526239c29f7514786f75dcda3df6a`, 21.676.202 bytes, 21.694 objetos e 71.121 arestas. Cada coleta usou 14 pares com ordem alternada após aquecimento. O intervalo começa na criação do modelo do workspace e termina na projeção espacial de `packages/app-shell/src/orchestra/chapters/atlas`. A leitura e o parse do corpo ocorreram fora desse intervalo.

| Runtime isolado no Mac Intel | Mediana original | Mediana candidata | Mediana da redução por par |
| --- | ---: | ---: | ---: |
| [Bun 1.3.14](bun-pairs.json) | 1.340,6 ms | 652,8 ms | 685,7 ms |
| [Chromium 158](chromium-pairs.json) | 1.206,8 ms | 779,5 ms | 322,7 ms |

A comparação de conteúdo conferiu o SHA-256 `7c2f30b55749882117c99023ae7b8ca4352ed124fed0c759ad1b37d8ca2398e8` dos nós apresentados, dos mapas para cinco escopos e das relações de consumo. Os testes focais executaram 37 casos e 151 asserções, sem falhas, incluindo o caso de arquivo repetido, ciclo e nó órfão. A checagem TypeScript focada nos dois arquivos mudou de escopo depois que a checagem completa do app foi interrompida durante a etapa E2E. A checagem focada passou sob as opções estritas do app. Os guards de repositório passaram com zero gates e erros.

A coleta mede computação isolada com um snapshot arquivado, sem comparar partidas da aplicação ou calibrar um p95 do protocolo representativo. O ensaio local da página inteira não chegou a executar o cenário. O recibo de bitmap da R36 continua sendo a evidência vigente para RES-05.
