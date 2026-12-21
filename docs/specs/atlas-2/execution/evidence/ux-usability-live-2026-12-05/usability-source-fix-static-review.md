# Revisão independente — continuidade da leitura e foco de fonte

**Parecer: PASS estático, sem bloqueio concreto encontrado nos quatro arquivos. A validação dinâmica permanece no CI.**

Revisor: `reconcile_github`, separado do autor da implementação. Escopo: correção da releitura indevida da seção e da perda de foco ao acionar **Ler arquivo atual**, seguida da regressão nativa de Escape e Fechar. Nenhum app, teste, build ou typecheck foi executado localmente nesta revisão. Não houve alteração de produto, harness, GitHub ou artefatos originais pelo revisor.

## Fonte e integridade

Base observada na coleta: `8b033eb20f8588e7146e067b9a9070eeef4fec73`.

- [38fcd997ad86b73da0f4d2115362ee5432a4eacc](https://github.com/gustavomhss/hugr-orchestra/commit/38fcd997ad86b73da0f4d2115362ee5432a4eacc): três arquivos de produto e o spec nativo. A listagem remota contém somente esses quatro caminhos; os blobs locais foram conferidos com os blobs remotos.
- [a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe](https://github.com/gustavomhss/hugr-orchestra/commit/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe): filho direto de 38fcd997, altera somente o spec para cobrir Escape e um segundo ciclo pelo botão Fechar. Os três arquivos de produto permanecem idênticos.

Candidato revisado: **a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe**. Hashes SHA-256 dos bytes locais conferidos ao concluir:

| Arquivo | SHA-256 |
|---|---|
| `packages/app-shell/src/orchestra/chapters/atlas/v2/screen-section-panel.tsx` | `389da9f08f0b1c3d1ffe35c9b0156885d89f169f0d6e46364904d285853becbe` |
| `packages/app-shell/src/orchestra/chapters/atlas/v2/screen-workspace.tsx` | `8f20dea4acc395e38b0e72173bbc0c45a8d764d8c5e481d545ce30f616269028` |
| `packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx` | `1aa04251a90c86c47062a976339b3af89f7999fb7503e73e83bfb8b0265f6f92` |
| `packages/app-shell/e2e/orchestra/atlas-native-finding.spec.ts` | `34482ecceacb43a6a23a70ac55f17813fe1e367dbc7f1b9c1b0ac3bdecb9b359` |

Blobs Git do candidato, na mesma ordem: `41c07bdef53b475966676088bbba04759f361af6`, `1865657318b7a28afef091f047a964e70ac8d451`, `e6ec09abe9a5f1b65245517744bccef9850d818f`, `9d5c2018d9f789bbae10ff8f32373078efc0d932`.

## Ciclo reativo e invalidação legítima

O memo do booleano `active` separa uma mudança efetiva de ativação de uma reavaliação causada por `source*` na rota. Tanto o recurso quanto o efeito de foco do título passam a ler esse memo. O valor booleano inalterado não invalida consumidores pelo comparador padrão do Solid 1.9.10. A lista de caminhos do catálogo também passa a ter identidade estável por memo, compartilhada pelo extrator e pelo painel. A cadeia de `workspace` vem do modelo do catálogo, não da consulta `source*`.

O recurso da seção continua dependendo de **mapa, lista de arquivos e SDK**. Não foi introduzido cache global, deduplicação apenas por manifesto ou substituição dessas dependências por uma chave constante. Uma ativação real volta a iniciar o ciclo. Mudanças efetivas das dependências continuam propagando.

O botão **Atualizar leitura** conserva `refreshLive`/`refreshSaved`. No caso atual, o refetch nativo do registro altera o estado de carregamento e substitui o mapa resultante; o painel da seção é reconstruído e relê as fontes. Isso permite observar bytes novos de um renderer mesmo quando o manifesto e o texto do registro não mudaram. A regressão acrescentada verifica precisamente esse caso com modificação e restauração dos bytes reais no checkout descartável do CI. Essas conclusões decorrem do [workspace revisado](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/v2/screen-workspace.tsx), do [painel revisado](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/v2/screen-section-panel.tsx) e da implementação versionada do Solid citada abaixo.

## Foco imediato na versão exata do Solid

O projeto fixa **solid-js 1.9.10**, com patch local. A revisão consultou essa versão, evitando aplicar semântica de versões posteriores:

- [Pin do projeto](https://github.com/gustavomhss/hugr-orchestra/blob/8b033eb20f8588e7146e067b9a9070eeef4fec73/package.json) e [lockfile](https://github.com/gustavomhss/hugr-orchestra/blob/8b033eb20f8588e7146e067b9a9070eeef4fec73/bun.lock).
- [Solid 1.9.10 — signal.ts](https://github.com/solidjs/solid/blob/v1.9.10/packages/solid/src/reactive/signal.ts): `createMemo` usa o comparador padrão; `batch` chama `runUpdates`; no ciclo normal de evento, `runUpdates` chama `completeUpdates` antes de retornar. `createResource` memoriza sua fonte e executa o fetcher sem tracking implícito adicional.
- [Solid 1.9.10 — store.ts](https://github.com/solidjs/solid/blob/v1.9.10/packages/solid/store/src/store.ts): o setter de store envolve a atualização em `batch` e retorna depois dessa conclusão.
- [Patch local](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/patches/solid-js%401.9.10.patch): corrige valor inicial em transição e ordem de limpeza; não transforma o setter normal em atualização adiada.
- [Dependência de build do Solid](https://github.com/solidjs/solid/blob/v1.9.10/package.json) fixa dom-expressions 0.40.3; seu [eventHandler](https://github.com/ryansolid/dom-expressions/blob/v0.40.3/packages/dom-expressions/src/client.js) chama o handler diretamente, sem envolver o evento inteiro em outro batch. O [Btn do projeto](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/kit/controls.tsx) também encaminha `onClick` diretamente.

Assim, no gesto normal de **Ler arquivo atual**, `setView("readSource", true)` monta a seção e atribui o ref do h3 antes da chamada seguinte a `focus({ preventScroll: true })`. O h3 possui `tabindex="-1"`: recebe foco programático sem acrescentar uma parada à sequência de Tab. Ele permanece montado durante carregamento, sucesso, erro e arquivo binário. Não há efeito associado à resposta assíncrona nem foco tardio no `pre`. A análise estática sustenta o mecanismo; o [spec nativo](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/e2e/orchestra/atlas-native-finding.spec.ts) verifica sua execução no navegador.

## Escape e botão Fechar

A revisão complementar dos originais de P04/T2 confirmou painel de fonte aberto e `focus: null` depois de Ler arquivo atual; Escape sem alvo não fechou o painel. A classificação preliminar desse comando como comportamento de `<details>` foi corrigida no [diagnóstico P04](usability-source-reader-focus-P04.md) e em seu [índice de referências](usability-source-reader-focus-P04.json).

O `aside.atw-inspector` já trata Escape e chama `closePanel` no [workspace da base](https://github.com/gustavomhss/hugr-orchestra/blob/8b033eb20f8588e7146e067b9a9070eeef4fec73/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx), blob `a967d848b9ebd36b2caa28a0956db40273fbdc2b`. Manter o foco no h3 interno devolve a esse handler o caminho de propagação esperado. O trace não gravou `event.target` ou invocação do handler; a explicação causal permanece explicitamente uma inferência consistente com os fatos observados.

O complemento do spec pressiona **Escape real, sem alvo**, a partir do h3 que acabou de ser verificado como focado. Exige remoção do painel, restauração da URL e foco no mesmo botão original ainda conectado. Depois reabre com clique e fecha pelo botão Fechar, repetindo as verificações de continuidade. Nenhum handler de Escape nem contrato de `<details>` foi alterado.

## Qualidade e limites da regressão

O teste usa o backend nativo existente e espera respostas reais registrando os waiters antes das ações. As interações usam locators e teclado; o handle DOM serve somente para observar identidade e foco do acionador. Os seletores de abertura do renderer e do h3 são únicos no escopo utilizado.

O monitor distingue a leitura explícita do arquivo de uma releitura indesejada da cadeia. Nas fronteiras de UI pronta, leitura completa e foco restaurado, confere contagens, disclosures, texto, digest e scroll. Após refresh, exige dois GETs acumulados para o renderer — leitura explícita e atualização — e um para cada outro caminho monitorado. Não há espera fixa por tempo nem interceptação da API do produto.

A alteração temporária do renderer ocorre somente no checkout descartável da verificação nativa e é restaurada em `finally`, com conferência dos bytes. Falhas de restauração entram no resultado do teste. O spec não reexecuta nem substitui as tentativas originais de T1/T2.

Este PASS autoriza prosseguir com os gates já previstos; não declara aprovação de execução nativa, tipos ou merge. Permanecem para o CI as confirmações dinâmicas do DOM/foco, das contagens reais e da restauração do arquivo. O parecer não muda os resultados de usabilidade, o limite de 240 segundos, o baseline, C05, credenciais, manifesto de preparação ou aceite do proprietário. O escopo de produto fica nos três arquivos identificados, sem alteração de mapa, tarefas ou outras jornadas.
