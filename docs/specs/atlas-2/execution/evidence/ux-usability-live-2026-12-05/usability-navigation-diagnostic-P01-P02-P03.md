# Diagnóstico de navegação — P01, P02 e P03

## Escopo e conclusão

Investigação da coordenação, somente por leitura dos artefatos originais do run **47578175283**, attempt **1**, fonte **991a4f30bd3cc48a2c86998e3d89e4e4ced566f3**. Não executei testes locais, não alterei o produto e não contatei os participantes. O aceite visual do usuário continua registrado; este documento trata de interação e continuidade de leitura.

Os dois cliques de P02 não provam que um cartão visível do mapa seja inclicável. O alvo existia na árvore de acessibilidade, mas estava fora do recorte da câmera antes da ação. A ponte tentou clicar pelo nome, o autoscroll do Playwright não revelou o nó e o cabeçalho recebeu o ponto de clique. P01 mostra outro efeito da mesma diferença entre árvore acessível e geometria visível: o autoscroll alcançou temporariamente o README, mas a restauração do scroll do mapa o deslocou durante a interação; o clique terminou sem seleção. Esses casos exigem cuidado na atribuição entre produto e instrumento.

P03 confirma uma fricção distinta do produto: abrir e fechar a fonte refaz a leitura de uma seção já pronta, desmonta seu conteúdo durante loading e deixa o foco no `main` ao voltar. A reconsulta após fechar durou cerca de **134 ms no conjunto de requests**, e não os 17 segundos até a próxima observação da ponte.

| Evidência | Observação confirmada | Atribuição sustentada | Limite |
| --- | --- | --- | --- |
| P02 T2, comandos 14 e 16 | Alvo fora da área do mapa; cabeçalho intercepta; nenhum clique é entregue; dois timeouts de 10 s | Incompatibilidade entre clique semântico da ponte/autoscroll e câmera do mapa; navegação até o alvo não ocorreu | Não demonstra falha de clique humano em um cartão previamente visível |
| P01 T1, comando 8 | Autoscroll momentâneo até README, foco no nó, scroll nativo volta a zero, câmera só depois revela o nó; sem `object` na URL | Evidência forte de perda da ativação na interação autoscroll/foco/câmera | O trace não registra a sequência DOM bruta de pointerdown/up; o mecanismo é inferência a partir de estados e código |
| P03 T2, comandos 18–22 | A seção pronta entra em loading ao abrir e ao fechar a fonte; cinco arquivos relidos; retorno foca `main` | Reatividade excessiva e perda do elemento de origem no produto | Não houve medição de usuário humano nem prova de perda de disclosure previamente aberto neste percurso |

## Proveniência

Produto aceito integrado: `016c813d989599aed0c8b3788b795072be6db878`; implementação visual/de navegação `fbda53ccbaa9fcb027e3f896c766ff9e426f5b82`. O commit do estudo acrescenta instrumento. Corpus nativo: 10.913 documentos indexados, manifest `8d84a129451c9ff50af02c3f01586590f8f186b82a361c55c54c5d8efbdcb4e5`. Chromium 147.0.7727.15, Playwright 1.59.1, Linux, viewport 1440×900, pt-BR, tema claro. É a base vazia de conhecimento de avaliação preparada a partir do checkout real, não o histórico de conhecimento do projeto.

| Participante | Artifact ID | SHA-256 do ZIP original | Trace relevante / SHA-256 |
| --- | --- | --- | --- |
| P01 | 15958326773 | `5408bde352190414340057cc6e2470a4d2b886f0eab76c667ed78108abae1d91` | context-3 / `13e9bb6c6dbcce2062f0602f81ebf33e3b3cd59a4000d0684db6af798857cff0` |
| P02 | 15958097060 | `34e3e4f59f1286ef45c2a8449300ff111464ca5bf52c5bd261877fbe5888349d` | context-3 / `dd756d5b0a25dbb513019ed81fb2474a8326faff16b43dbacb3e614ceb93a95a` |
| P03 | 15957912398 | `639c4459b9bfdec91b37489d11f3c51b3736e88373911716b9c974f0b1737763` | context-4 / `5d5a5c99aa470cf3fb6102614f34ff1c48e9018a09621e894f364bd96312eb6e` |

Originais em `evidence/usability-r1-47578175283/P01`, `P02`, `P03`. Os frames selecionados foram copiados byte a byte de `resources/` nos ZIPs; não foram recortados, editados ou renderizados novamente. O viewport do navegador é 1440×900; os JPEGs de screencast codificados pelo Playwright são 800×500. Os manifestos distinguem esses tamanhos. Também examinei os PNGs originais P02 `atlas-usability-2.png` e P03 `atlas-usability-26.png`.

## P02: o que ocorreu nos dois cliques

O alvo exato foi o botão `Ler atlas-api.ts · packages/app-shell/src/orchestra/chapters/atlas/atlas-api.ts`. O objeto selecionado continuava sendo `atlas-controller.ts`, no escopo `packages/app-shell/src/orchestra/chapters/atlas`. Não houve requisição de leitura de `atlas-api.ts` nesses cliques.

| Comando | Estado inicial | CI recebeu (UTC, 2026-12-05) | Trace | Resultado |
| --- | --- | --- | --- | --- |
| 14 | Mapa e fonte atual de atlas-controller.ts abertos | 23:02:37.609 | call@275 | Timeout após aproximadamente 10,03 s; ponto final (489, 142,5) interceptado pelo cabeçalho |
| 15 | Fechar fonte | 23:02:59.805 | call@287 | Fecha a fonte e recupera o botão Abrir fonte de atlas-controller.ts |
| 16 | Fonte fechada; inspector de atlas-controller.ts presente | 23:03:11.802 | call@301 | Mesmo alvo e timeout de aproximadamente 10,04 s; ponto final (838, 142,5) interceptado pelo cabeçalho |

Os logs de actionability resolvem um único botão habilitado e estável. O motivo concreto é `intercepts pointer events`, com `.atw-map-scope` e, em algumas tentativas, seu `h1`, dentro de `.atw-investigation-bar`. Não é um alvo ausente, API de arquivo lenta ou overlay da fonte. Fechar a fonte não muda a posição vertical do nó nem remove o cabeçalho.

### Antes da ação versus durante o autoscroll

Nos snapshots **before@call@275** e **before@call@301**, a câmera é `k=1, x=-2702, y=-1821`. A posição world do nó é `left=3232, top=1690.5, width=240`. Portanto seu topo está em **−130,5 px em relação ao viewport do mapa**, acima do recorte. A captura anterior à ação não mostra atlas-api.ts. O estilo de mapa usa `overflow:hidden` e transformação da camada world; a existência e o nome do botão na árvore ARIA não equivalem a estar dentro da área visível.

Durante os 23 snapshots de tentativa de cada clique, o Playwright varia `scrollLeft` do contêiner: no comando14 aparecem 303, 417 e 531; no16, 68 e 374, além dos retornos a zero. A câmera e o `top` world do nó permanecem iguais. Não há revelação vertical do alvo. O ponto y=142,5 fica na faixa do cabeçalho, fora da área utilizável do mapa.

O frame anterior e o último frame durante14 têm o mesmo SHA-256 `506da800cc8960f5d6bedde807e85e7dfa20eef8eeff5d3e4ea4049f087deacd`; os equivalentes após fechar15/durante16 têm o mesmo SHA `6019fd97d3b514d5107f60769c82d6c95eb3c2d514cd830691f58d41e2e472a3`. Isso confirma a ausência de uma mudança visual final de seleção. Há estados transitórios de scroll no DOM durante os retries; a igualdade dos frames finais não apaga esses estados.

### Alternativas existentes na UI

As observações13–16 e as capturas mostram **Lista**, **Buscar em atlas**, **Ajustar mapa à tela**, zoom e navegação por câmera. O mapa também tem descrição acessível para setas, Enter/Espaço, `1` e leitura de relações. A implementação possui pan/zoom, revelação por foco e navegação por teclado. A ponte permitia scroll, drag por pontos de uma captura atual e teclas. P02 não usou esses caminhos entre14 e16: tentou o nome do alvo, fechou a fonte e tentou o mesmo nome de novo.

Não há evidência para afirmar que essas alternativas resolveriam a tentativa dentro do prazo; há evidência de que estavam disponíveis. O ajuste recomendado para uma futura rodada é tornar explícita a diferença entre controles presentes na árvore e controles alcançáveis no recorte atual, e verificar cliques de mapa após navegação visível da câmera. Não usar `force`, `dispatchEvent`, remoção de cabeçalho ou alteração da câmera por código privado como substituto da jornada.

## P01: comparação do README no mapa e na Lista

O comando8 clicou `Ler README.md · modules/atlas/README.md` às23:02:16.041. O trace **call@201** concluiu o clique sem timeout; observações8 e9 ficaram com foco no botão, mas `aria-pressed=false`, sem parâmetro `object` e sem inspector.

Antes da ação, README está em world `top=1353`, câmera `y=34`: topo relativo **1387px**, abaixo do recorte. No snapshot de input, o Playwright colocou `scrollTop=990` e clicou em (752,621). No snapshot after, `scrollTop` já voltou a zero, câmera ainda em34 e o botão mudou apenas de `tabindex=-1` para0. Cerca de50ms depois, a câmera passa a **y=−854** e o README aparece, ainda sem seleção.

Isso combina com `focusIn()` em `exploration-map.ts`: o foco zera scrollTop/scrollLeft nativos, agenda revelação do nó e só depois ajusta a câmera. O handler `onScroll` também zera os offsets no modo mapa. A sequência é compatível com o alvo sair do ponto entre pressionar e soltar, impedindo o `onClick` de selecionar. O trace não contém logs DOM brutos dos dois eventos, portanto essa explicação do mecanismo deve ser chamada de **inferência forte**, e não de medição direta dos eventos.

No comando10 P01 mudou para Lista; no11, o mesmo botão abriu os detalhes. Em **call@239**, o scrollTop=1351 permaneceu durante e após o clique, a URL ganhou `object=modules/atlas/README.md` e o botão ficou pressed. A captura mostra o README selecionado com inspector. Não houve segunda tentativa de clique no mapa depois de o README já aparecer. Assim, este caso também não prova que um cartão previamente visível falha ao receber um clique humano.

## P03: reconsulta de Código desta seção e retorno de foco

As observações17 e19 mostram a seção pronta. A18, imediatamente após Inspecionar fonte, e a20, imediatamente após Fechar, mostram `Lendo as telas e sua fonte…` no lugar de renderer, adaptador e capturas. O DOM confirma `data-section-state` passando de `observed` para `reading` em **call@330** e **call@356**.

Em cada abertura/fechamento, o navegador refaz `GET /api/fs/read` para estes cinco arquivos, todos com200:

1. `atlas/atlas.tsx`
2. `atlas/v2/workspace.tsx`
3. `atlas/v2/workspace-content.tsx`
4. `atlas/v2/ownership-document.tsx`
5. `atlas/v2/model.ts`

| Transição | Primeira request → fim da última (UTC) | Janela da rede | Evidência visual |
| --- | --- | --- | --- |
| Abrir fonte,18 | 23:02:51.516 →23:02:51.658633 | 142,633ms | Frame51.643 ainda loading; frame51.734 pronto |
| Fechar fonte,20 | 23:03:20.953 →23:03:21.086472 | 133,472ms | Frame21.039 loading; frame21.157 pronto |

A observação21 só foi solicitada às23:03:38.085. A diferença de aproximadamente17s até ela inclui polling, leitura/raciocínio e requisição da próxima observação. Não é uma medição de17s de loading do produto. O custo visual real existe: um flash, mudança de altura e substituição do conteúdo já lido. A primeira entrada na seção é um caso separado: a request do registro de capítulos levou18,631s em P03 e17,969s em P02, simultânea a uma leitura nativa de responsabilidades de aproximadamente30s. Esse atraso inicial é registrado no ambiente CI; esta investigação não isola CPU, serialização de backend ou contenção como causa.

### Foco confirmado

Depois de Fechar, os calls **364** e **374**, que leem `:focus:not(body):not(html)`, retornam a árvore iniciada por `main`. O foco não volta a Inspecionar fonte, mesmo na observação21, quando a seção já está pronta. A ponte resumiu essa árvore grande com a mensagem genérica de foco, mas o resultado integral no trace preserva o `main`.

O código explica o caminho: `AtlasScreenSection` usa `createResource(() => props.active ? {map: props.map, files: props.files, sdk: sdk()} : undefined, …)`. O objeto da chave é novo quando dependências reavaliam; `active` deriva da rota, cujo objeto muda ao adicionar/remover source*. `screen-workspace.tsx` também passa um array de arquivos calculado inline. `current()` retorna undefined durante loading, e os `Show` desmontam conteúdo, botões e disclosures. `workspaceFocusSelector()` não identifica especificamente esses botões de seção; o opener original desconectado não serve e a restauração cai em `.atw-main`.

A ligação causal entre mudança apenas de source* e nova leitura é sustentada pela rede, DOM e código. A dependência reativa exata deve ser fixada com uma asserção de requests no CI ao implementar. Não há prova neste percurso de perda de um disclosure previamente aberto, porque P03 só abriu Importações e usos no comando22; desmontar esses elementos cria esse risco, que deve ser verificado, e não anunciado como incidente observado.

## Correção mínima proposta e verificação posterior à coleta

**Prioridade de produto: preservar a leitura da seção nas transições de fonte.** Estabilizar as dependências efetivas da leitura (atividade, registro/catálogo e SDK/projeto) em memos e impedir que mudanças exclusivamente nos parâmetros source* façam a mesma leitura novamente. Preservar a ação explícita Atualizar leitura e invalidar quando registro, catálogo ou projeto realmente mudarem. Conservar os nós DOM de leitura para que scroll, disclosures e opener continuem válidos; quando uma releitura real exigir remontagem, usar identidade estável de origem e restaurar foco após o conteúdo estar disponível.

Verificação suficiente, somente Actions/Linux, com o backend nativo e o mesmo corpus: entrar na seção e esperar o conteúdo; abrir uma captura/disclosure; abrir fonte e fechar pelo botão e pelo percurso de teclado; conferir que não há novos fs/read por source-only query, nem mudança para reading, e que o foco volta ao botão visível de origem com estado e scroll preservados. Em seguida usar Atualizar leitura para confirmar que refresh legítimo continua relendo os arquivos. Não ampliar essa verificação além do risco concreto.

**Mapa/instrumento: reproduzir com geometria visível antes de corrigir comportamento de produto.** Um ensaio CI focal deve revelar o nó com pan/zoom, busca, Lista ou teclado da própria UI, registrar que o ponto está dentro do recorte e recebe eventos e só então clicar. Comparar com o caso original de autoscroll para identificar se há falha residual em um alvo visível. Se existir, corrigir o ajuste de câmera/foco para não deslocar um alvo durante o gesto de ponteiro, preservando a revelação por teclado. Não alterar o produto só para satisfazer um clique semântico em nó fora da câmera.

Uma futura versão do instrumento pode informar interseção/oclusão junto aos alvos ou exigir uma captura/revelação antes do clique de mapa fora do recorte. Isso deve ser uma mudança de método declarada, aplicada numa rodada própria; não se deve oferecer caminhos com gabarito nem reinterpretar tentativas anteriores como sucesso.

## Limite independente do cronômetro

P02 também encontrou um erro do instrumento perto do prazo: AbortSignal.timeout recebeu `4765.054431000026`, valor fracionário recusado pelo runtime. O recibo original de240s e a resposta recebida após o prazo permanecem na adjudicação; não inferir sucesso contrafactual. Por instrução do root, foi preparado um delta separado exclusivamente do instrumento: floor/min1 no helper, preflight sem rede antes da indexação e branch de continuação finita para P04/P05. Esse delta não altera as evidências visuais acima, o relógio ou os critérios.

## Arquivos de apoio e fontes

- `notes/p02-diagnostic/forensic-evidence.json`: trechos decodificados do DOM, ações e requests P02/P03; não é um novo teste.
- `notes/p02-diagnostic/frames-manifest.json`: hashes e proveniência dos frames P02.
- `notes/p02-diagnostic/p01-comparison-evidence.json`: estados antes/input/depois e frames P01.
- `notes/p02-diagnostic/screen-workspace-991a.tsx` e `screen-section-panel-991a.tsx`: cópias da fonte exata991a obtidas por leitura do GitHub.
- `notes/usability-adjudication-P02-P03.md` e `notes/usability-adjudication-P01.md`: decisão de resultado do estudo, separada deste diagnóstico técnico.

Fontes primárias consultadas para interpretar o instrumento: [Playwright actionability](https://playwright.dev/docs/actionability), que distingue bounding box visível de receber eventos no ponto de clique; [Trace Viewer](https://playwright.dev/docs/trace-viewer), sobre snapshots antes/durante/depois; [formato de snapshot oficial](https://github.com/microsoft/playwright/blob/main/packages/trace/src/snapshot.ts), usado somente para decodificar referências de subárvores do trace. Nenhum browser de replay, servidor local ou nova execução de produto foi iniciado.

Fonte de produto exata: [screen-section-panel.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/991a4f30bd3cc48a2c86998e3d89e4e4ced566f3/packages/app-shell/src/orchestra/chapters/atlas/v2/screen-section-panel.tsx), [screen-workspace.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/991a4f30bd3cc48a2c86998e3d89e4e4ced566f3/packages/app-shell/src/orchestra/chapters/atlas/v2/screen-workspace.tsx), [exploration-map.ts](https://github.com/gustavomhss/hugr-orchestra/blob/991a4f30bd3cc48a2c86998e3d89e4e4ced566f3/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-map.ts), [workspace-panel-focus.ts](https://github.com/gustavomhss/hugr-orchestra/blob/991a4f30bd3cc48a2c86998e3d89e4e4ced566f3/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-panel-focus.ts).
