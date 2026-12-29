# Server: revisão da composição de localização da API

**Estado:** candidata documental para revisão. Não ativa. Responsável e criticidade ainda não ratificados.

## Papel e escopo

Use esta candidata ao revisar mudanças na composição de localização da API em `packages/server/src/api.ts`. A fonte revisada registra três middlewares de localização nesse ponto de composição. O escopo é verificar a montagem desses componentes; não cobre o comportamento observado nas rotas nem o pacote Server inteiro.

## Procedimento

1. Abra `packages/server/src/api.ts` na revisão que será alterada e identifique o trecho em que os três middlewares de localização são montados.
2. No diff, identifique cada registro afetado. Separe adição, remoção, substituição ou movimentação de um middleware de alterações feitas na implementação dele.
3. Se o diff mudar o conjunto registrado ou mover a montagem, anote o que mudou e encaminhe a alteração como mudança de composição. Não descreva uma consequência para consumidores sem rastrear a fronteira afetada.
4. Se a alteração alegar efeito numa rota, identifique a rota e o caminho que de fato chega ao middleware. Peça evidência específica do cenário antes de concluir que a autorização, a precedência ou a resposta mudou.
5. Na revisão, registre separadamente o que foi confirmado no código de composição e o que ainda precisa de confirmação no comportamento.

## Invariantes e armadilhas

- Preserve a distinção entre registro de middleware e execução observada numa rota. O primeiro não comprova o segundo.
- Três registros são uma observação da fonte revisada, não uma exigência permanente de quantidade. Uma alteração deliberada deve aparecer como tal no diff e na revisão.
- Não deduza precedência efetiva, autorização, cobertura de rotas, fallback ou formato de saída só a partir da composição.

## Interfaces e lacunas

A fronteira conhecida é entre o ponto de composição da API e os três componentes registrados. Consumidores específicos, relações governadas, comportamento de fallback, autorização e saída por rota não estão confirmados nesta candidata. Mantenha esses itens em aberto até haver evidência direta. Esta candidata não atribui responsabilidade, criticidade nem permissão de publicação.
