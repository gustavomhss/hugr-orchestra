# Atlas — qualificação assistiva das jornadas

**6 de dezembro de 2026 · Pacote autorizado após o aceite visual e o encerramento de K1.**

**Marco de qualificação: tentativa 14, fonte `606a1471`, com 7/7 casos aprovados,
zero skip, zero flaky e zero retry. O percurso completo de toque devolveu o foco
ao mesmo objeto na Lista e no Mapa ampliado, preservando câmera e escala.
As quatorze tentativas e seus resultados originais permanecem registrados.
O estado de integração é acompanhado na [PR #1891](https://github.com/gustavomhss/hugr-orchestra/pull/1891);
este marco de qualificação não antecipa um recibo de merge.**

## Escopo e critério registrado antes da execução

Fonte inicial: `a046b53a1b6ddb56085bf7e16262dbfed2abaa99` (`dev`, PR #1889 integrada).
Este pacote fecha a lacuna assistiva explicitada em `UX-NAVIGATION-PLAN.md` e
`UX-EXPERIENCE-IMPLEMENTATION.md`. A–F, o aceite visual do responsável, T1/T2
(4/5 cada) e K1 (5/5) permanecem registrados em seus estudos originais.

Não é uma nova rodada cronometrada nem um estudo com participantes humanos.
Não altera os resultados originais, a fonte histórica `UX-IMPLEMENTATION.md`,
o encerramento de performance, a aplicação instalada ou uma release.

| Caso | Ação e resultado exigido | Evidência própria |
| --- | --- | --- |
| Z200 / Z400 | Zoom nativo do Chromium em 200% e 400%; buscar código, ler objeto, abrir fato/fonte/arquivo atual e retornar à mesma afirmação, com controles alcançáveis e texto de leitura sem corte horizontal. | `chrome.tabs.getZoom`/settings, viewport efetivo, DPR, identidade da URL, foco e PNGs sem alteração cosmética. |
| S1440 / S390 | Aumentar simultaneamente entrelinha, espaço de parágrafo, letras e palavras; percorrer o leitor e a cadeia de fontes preservando texto e ações. | Valores computados, retângulos de texto/contêineres, identidade, ações e PNGs nas larguras declaradas. |
| M | Preferência de movimento reduzido ativa antes da interação; abrir/fechar leitura e usar a câmera sem movimento animado não essencial. | Eventos e propriedades reais de animação/transição, preferência computada e capturas com animações permitidas. |
| T | Toque abre o objeto correto; arrasto com um contato move o mapa; pinça com dois contatos amplia a página sem trocar a identidade; retorno continua disponível. | Entrada de toque confiável via Chromium CDP, eventos de ponteiro, câmera e `visualViewport.scale`. É emulação de entrada, não aparelho físico. |
| R | Orca real anuncia identidade, função do controle, mudança de contexto, arquivo atual e retorno. | Entrada pelo sistema/AT-SPI, log original do Orca com backend Speech Dispatcher ativo e falas efetivamente encaminhadas ao sintetizador. Snapshot ARIA sozinho não aprova o caso. |

Os cenários usam a aplicação compilada para produção com o backend sintético já
declarado pela fixture existente. Nenhuma leitura neste pacote certifica indexação
nativa, verificação de fatos, entrega a agente ou funcionamento da versão Desktop
instalada. Não há nova exigência de recrutamento humano.

Execução exclusivamente em GitHub Actions Linux; um worker, uma repetição, zero
retry de teste. O teste não usa CSS zoom, escala de dispositivo ou viewport estreito
como substituto do zoom nativo. As falhas originais permanecem no histórico e nos
artefatos; uma mudança do instrumento será identificada separadamente de correção
do produto. Fatos/fonte/retorno devem conservar IDs e não emitir POST de preparação.

## Estado inicial — preservado

Registro anterior à primeira execução:

> Instrumentação em preparação. **Nenhum dos casos acima está aprovado por este
> registro inicial.** Os resultados, fontes exatas e limites serão acrescentados após
> a execução e revisão dos artefatos originais.

## Referências para o instrumento

- [Playwright: Chrome extensions](https://playwright.dev/docs/chrome-extensions)
  e [Chrome tabs API](https://developer.chrome.com/docs/extensions/reference/api/tabs):
  contexto persistente e zoom nativo da aba.
- [W3C: Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) e
  [Resize Text](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html):
  ampliação, leitura a 320 CSS px e exceção limitada para mapas bidimensionais.
- [W3C: Text Spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html):
  entrelinha 1,5; parágrafos 2 em; letras 0,12 em; palavras 0,16 em.
- [W3C: Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)
  e [Pointer Events](https://www.w3.org/TR/pointerevents3/#the-touch-action-css-property).
- [Orca: debugging](https://orca.gnome.org/debugging): registro de eventos e saída
  do leitor. O instrumento também exige evidência do backend de fala ativo.

Esses casos dirigidos não constituem certificação geral de conformidade WCAG.

## Marco de qualificação — tentativa 14

A [execução 47697143435](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47697143435),
job [146232582911](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47697143435/job/146232582911),
qualificou os sete casos na fonte
[`606a14716e4f3776fb63cb33c28b8ccfeedec679`](https://github.com/gustavomhss/hugr-orchestra/commit/606a14716e4f3776fb63cb33c28b8ccfeedec679),
árvore `bc54c4d4c589e471673c36bcb5eefec1b038ae0d`. O relatório original registra
**7 expected, 0 unexpected, 0 skipped e 0 flaky**; a configuração mantém um
worker, uma repetição e zero retry. O recibo R registra a revisão do evento
`1cd0de74633b16bd1d8cdaecc7716f01b855d073`, distinta da fonte compilada.

O caso T registra **`completed: true`**. O pan com parada moveu a câmera de
(−702, 127, 1) para **(−627, 127, 1)**. O primeiro toque em Lista abriu a
apresentação, o toque no arquivo abriu o objeto correto e o fechamento devolveu
o foco ao mesmo botão. A Lista manteve `scrollTop: 48`, com a borda inferior
do botão em 754,140625 dentro do limite 761. O retorno ao Mapa conservou a câmera.
A pinça elevou a escala nativa de 1 para **1,2799999713897705**, sem alterar a
câmera. A leitura ampliada abriu o mesmo objeto e o fechamento recebeu os cinco
eventos trusted no controle exato. A asserção final do mesmo botão do Mapa passou;
a amostra `after magnified Map return assertion` registra esse botão ativo,
conectado e fora de `inert`. O estado `magnified map return` conserva câmera,
escala e identidade. As asserções posteriores ao foco também foram alcançadas.

A correção de produto desta fonte é delimitada ao retorno explícito ao
**acionador real retido do Mapa**, quando a câmera foi enquadrada manualmente.
O botão deve ser a mesma origem, estar habilitado, conectado e fora de `inert`,
sem ambiguidade que exija o caminho completo. Todos os fragmentos não vazios do
título devem permanecer integralmente dentro do viewport visual nativo e passar
pelas verificações existentes de recorte, sobreposição e hit-test. Esse caminho
conserva a câmera, a escala e a rolagem escolhidas. A política geral de visibilidade,
os gestos, a instrumentação passiva e as asserções são os mesmos da tentativa 13.
A borda do cartão pode continuar parcialmente fora do mapa; a conclusão não é
que todo o cartão ou todo o leitor ampliado caiba simultaneamente na janela.

Z200, Z400, S1440, S390, M e R passaram na mesma execução; R concluiu os
**13 checkpoints de fala e despacho**. Os resultados de cada caso pertencem à
fonte qualificada acima. Revisões e medições históricas de áudio continuam nas
fontes em que foram feitas; não são transferidas automaticamente para esta rodada.

O [artefato 16007399793](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47697143435/artifacts/16007399793)
tem **33.704.051 bytes**, SHA-256
`1f68463b7ef61f87eff08d8cf5e6588ad2a0ff9fd85b82b42bd5deb39a05208c`.
O recibo T tem SHA-256
`d55506a2e92a5246068b616800ff5ac7421e4d1ddcba45ba938078d5e31b3798`;
o recibo R, `fea7fab457623b7a75a06cd0fba0118b9e6f00211eb4962bdea7a01f22ea43c2`.
Os arquivos originais, inclusive os negativos, permanecem preservados. O flick
rápido das tentativas anteriores conserva seu resultado: a modalidade qualificada
é o **pan deliberado com parada**, seguido do primeiro toque, não um novo passe
para o gesto que iniciou inércia nativa.

Esta fonte e execução formam um marco estável de qualificação. A
[PR #1891](https://github.com/gustavomhss/hugr-orchestra/pull/1891) é a fonte para
o estado de integração e para os commits posteriores de fechamento;
nenhum SHA de merge é inferido do sucesso do CI.

## Tentativa 13 — diagnóstico preservado do retorno ao Mapa

A [execução 47696159347](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47696159347),
job [146229502324](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47696159347/job/146229502324),
fonte `bd74110f04bdc3a733bcc208b01bc319314a639c`, árvore
`63c9c5d02b56137581adef8b5efe9fd7e862f36b`, terminou em **6/7**. Não mudou
produto, ações ou asserções. O instrumento acrescentou somente observação passiva
do foco, viewport visual, retângulos do título e hit-tests. T repetiu a falha
final de foco do Mapa; o recibo conserva `completed: false` e a asserção exata
falhou em `atlas-v2-assistive-input.spec.ts:383` após 15 s.

O botão media de x=151 a x=389; o mapa terminava em x=381. A regra do botão
inteiro recusava os **8 CSS px** além desse recorte. O título `atlas-route.ts`
permanecia inteiro em (207; 547,203125)–(307,21875; 567,203125), dentro do
viewport visual nativo de 304,6875 × 703,125, deslocado para (76, 0), escala
aproximada 1,28. Quatro dos cinco hit-tests do botão eram positivos; a borda
direita ficava fora. O foco efetivo caiu no viewport do mapa. A origem retida
internamente não foi observada diretamente: os eventos mostram o botão exato
com foco antes da abertura e depois o título do leitor, sem evento intermediário.
A correção posterior exige a igualdade real dessa origem em tempo de execução.

O retorno da Lista, a câmera (−627, 127, 1), a pinça e a abertura/fechamento do
objeto correto já tinham passado; a falha final não apaga essas etapas nem as
converte numa jornada completa. O
[artefato 16007602062](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47696159347/artifacts/16007602062)
tem 40.772.635 bytes e SHA-256
`72aa74cc20b1fb3bf1e079fe9615ba276e0ba47ff55cdeee45195ff7aff76265`.
O recibo T tem SHA-256
`f8933875255ccc15cc4d43f5be24533d62d63ccbfc12302d9ce74ef6b42396a2`.

## Estado após a décima segunda tentativa — registro preservado

A pendência do diagnóstico 13 abaixo descreve o momento anterior à sua conclusão.
Os resultados próprios das tentativas 13 e 14 estão registrados acima.

A execução registrada nesta atualização é
[47695193241](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47695193241),
job [146226459625](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47695193241/job/146226459625),
na fonte `d72f9f48096b1f59923a64907ec4d7fc8de16430`, árvore
`01efbf304b7daa1be762ae76298c522ffc303838`. O typecheck e o upload passaram;
a UI terminou em **6/7, zero skip, zero flaky e zero retry**. Os dois zooms,
os dois espaçamentos, M e R passaram; R repetiu os 13 checkpoints.
T avançou além da falha anterior, mas continua incompleto.

**O retorno da Lista foi corrigido nessa execução.** A asserção do mesmo botão
passou. A observação passiva registrou o botão `atlas-route.ts` ativo, com borda
inferior **754,140625** dentro do scrollport cujo limite inferior é **761**;
a rolagem passou de 41 para **48 CSS px**. O leitor já estava fechado, a Lista
pronta e o botão fora de `inert`. Essa é evidência própria da fonte d72f9f48;
os negativos das tentativas 10 e 11 permanecem preservados.

A sequência retomou o Mapa com a mesma câmera **(−627, 127, 1)** e escala nativa
1. A pinça aumentou a escala nativa para **1,2799999713897705**, mantendo a câmera.
O toque ampliado abriu o objeto correto. O fechamento recebeu pointerdown,
touchstart, pointerup, touchend e click **trusted** no controle exato, e o leitor
foi removido. A asserção seguinte, `mapNode.toBeFocused()`, falhou em
`atlas-v2-assistive-input.spec.ts:381` após 15 s: o botão esperado estava inativo.
Esse é o primeiro ponto de falha da tentativa 12. O recibo T conserva
`completed: false`; as asserções finais posteriores ao foco não foram alcançadas.
A observação final da câmera e escala registra (−627, 127, 1) e aproximadamente
1,28, sem converter a jornada incompleta em aprovação.

A fonte
[`bd74110f04bdc3a733bcc208b01bc319314a639c`](https://github.com/gustavomhss/hugr-orchestra/commit/bd74110f04bdc3a733bcc208b01bc319314a639c),
árvore `63c9c5d02b56137581adef8b5efe9fd7e862f36b`, acrescenta observação passiva
do retorno ampliado ao Mapa. Ações, destinos e asserções permanecem iguais;
não há alteração de produto nesta candidata. A
[execução 47696159347](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47696159347)
está em andamento e ainda não tem resultado final neste registro. A causa da
última perda de foco não é presumida a partir da falha anterior da Lista.

O [artefato 16006053591](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47695193241/artifacts/16006053591)
da tentativa 12 tem 40.732.581 bytes e SHA-256
`2165b2d9174ce458b955edf6c1ed5c00d94543f4ca3779674c4d1b3a71bd05e8`,
conferido contra o ZIP original. O recibo T tem SHA-256
`63c208a8e968d408d1f1cf868df339fb3f9606795721c7800c9db013e6057a90`.
As medidas e etapas acima foram lidas desse recibo e do resultado original;
nenhuma nova revisão visual ou de áudio da fonte final é antecipada.

## Estado após a décima primeira tentativa — registro preservado

A pendência da candidata 12 descrita abaixo pertence ao momento anterior à sua
execução. O resultado próprio da tentativa 12 e a nova falha estão registrados acima.

A execução registrada nesta atualização é
[47694482740](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47694482740),
job [146224225741](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47694482740/job/146224225741),
na fonte `0b64f8f62cfacfd7b0c033e87848f48b9b86fc8a`, árvore
`5f3e61cea5e311e2976def91671ec4de48698234`. O typecheck e o upload passaram;
a UI terminou em **6/7, zero skip, zero flaky e zero retry**. Os dois zooms,
os dois espaçamentos, M e R passaram; o recibo R contém 13 checkpoints.
T repetiu a perda de foco depois de fechar o objeto correto da Lista, antes
do retorno ao Mapa e da pinça posterior. O resultado continua FAIL.

O diagnóstico passivo registrou o instante em que a busca recebeu foco.
O botão esperado já estava conectado e fora de `inert`; o leitor não estava
presente, a apresentação era Lista e `data-ready` era `true`. O scrollport
media **338 × 238,828125 CSS px**, com `scrollTop: 41`. A borda inferior do
botão era **761,140625**, enquanto a borda inferior do scrollport era **761**:
**0,140625 CSS px permaneciam fora da área visível**. O estado final repetiu
essa geometria e o foco na busca. Essas amostras não sustentam alterar a
prontidão ou esperar por uma Lista sem dimensão; a candidata conserva essa lógica.

A candidata
[`d72f9f48096b1f59923a64907ec4d7fc8de16430`](https://github.com/gustavomhss/hugr-orchestra/commit/d72f9f48096b1f59923a64907ec4d7fc8de16430),
árvore `01efbf304b7daa1be762ae76298c522ffc303838`, altera somente o CSS dos
botões de objeto dentro do canvas em apresentação Lista. A margem de rolagem
reúne os tokens existentes do foco (2 px), afastamento (4 px) e divisor (1 px),
**7 px** ao todo, para que a rolagem nativa `nearest` exponha o botão inteiro
e o contorno de foco. JavaScript, instrumento e expectativas são idênticos aos
da tentativa 11. Não se relaxa o critério de visibilidade nem se troca o destino
de retorno. A revisão estática independente aceitou esse ajuste delimitado;
a [execução 47695193241](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47695193241)
ainda aguarda resultado final neste registro. O candidato não recebe passe antecipado.

O [artefato 16006353781](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47694482740/artifacts/16006353781)
da tentativa 11 tem 40.297.225 bytes e SHA-256
`43ae4e03d565552b480cda3fa371dee420c0c6ab00f1090628b71dc21333676d`,
conferido contra o ZIP original. O recibo T tem SHA-256
`7ab12e9a1aaf79c3bd29633ac7bd2620a6403666e0cb3f0ca4be978b44379313`.
As medições acima vêm de `states`, fase `list reader focus return`, amostra
`focusin` da busca. Nenhuma captura ou fala da candidata 12 está sendo inferida
desses originais. A falha rápida de fling e os demais resultados anteriores
permanecem intactos.

## Estado após a décima tentativa — registro preservado

O diagnóstico ainda não confirmado abaixo descreve o ponto anterior à tentativa
11. As medidas passivas e a candidata que delas decorre estão registradas acima.

A fonte com UI executada nesta atualização é
[`5d63548e486f79c90629ede9c7b71401fd6daffc`](https://github.com/gustavomhss/hugr-orchestra/commit/5d63548e486f79c90629ede9c7b71401fd6daffc),
árvore `b1084cbbc98ba53f0986fb08db46dd5a443ba7d0`, na
[PR #1891](https://github.com/gustavomhss/hugr-orchestra/pull/1891), branch
`atlas-assistive`. A base integrada permanece `dev f304b55e13bb44b79217986ac679260420769e91`.
A execução [47684136468](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47684136468),
job [146191727697](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47684136468/job/146191727697),
concluiu **6 casos aprovados e 1 falho, zero skip, zero flaky e zero retry**.
O typecheck e o upload dos originais passaram. S1440, S390, M, R, Z200 e Z400
passaram; o recibo de R contém novamente 13 checkpoints. O pacote permanece aberto.

A tentativa 10 mudou somente o instrumento de pan: um único
`Input.synthesizeScrollGesture`, com `gestureSourceType: touch`,
`preventFling: true` e `repeatCount: 0`. A câmera moveu de (−702, 127, 1) para
(−627, 127, 1), **75 CSS px**, mantendo `pageScale: 1`. O primeiro toque em
**Lista** gerou click trusted e a leitura abriu o objeto exato
`packages/app-shell/src/orchestra/chapters/atlas/atlas-route.ts`, no modo Lista,
com escopo e alvo preservados. Não houve segundo toque de recuperação nem click
DOM fabricado para completar essa transição.

O leitor fechou, mas a asserção de retorno ao mesmo botão da Lista falhou em
`atlas-v2-assistive-input.spec.ts:320`: o botão permaneceu `inactive` durante
15 s. A captura original `touch-final-state.png` mostra a Lista retomada, o
objeto selecionado e o indicador de foco na busca. A URL final mantém
`mapMode=list` e não contém `object`; a câmera e a escala continuam (−627, 127, 1)
e 1. **O retorno ao Mapa, a pinça e a leitura/fechamento ampliados posteriores
não executaram nessa tentativa.** O recibo T registra `completed: false`.
A falha de retorno não é reclassificada como sucesso pela abertura correta anterior.

A hipótese de rejeição por visibilidade fracionária e a hipótese de restauração
antes de a Lista recuperar sua geometria continuam **não confirmadas**.
A continuação prepara observação passiva da identidade, foco e geometria nas
transições existentes, mantendo as expectativas de destino e o primeiro toque.
Ainda não há resultado dessa observação, correção de produto ou qualificação
final a declarar. O FAIL do flick rápido nas tentativas 7 e 9 também permanece
preservado; o pan com parada é outra modalidade de entrada, não uma correção
retroativa da supressão nativa de fling.

O ZIP da tentativa 10 tem 40.541.228 bytes e SHA-256
`8e42bc120fe809c8367f715e53fae4a118a7c397f0863cf5b15d5756f3d0da55`,
conferidos novamente contra o arquivo original e os metadados do
[artefato 16002985146](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47684136468/artifacts/16002985146).
O trace nativo do trecho pan → primeira ativação de Lista terminou com 1.136
eventos, `dataLossOccurred: false` e sem erro de coleta. Seu JSON tem SHA-256
`e217ed51261b74528f40f9fd967c3c482d3c4b92ff7fe27a925c9d534ccddecf`;
o recibo de toque tem SHA-256
`17d4561275ae267e1e0eab824a7572878e629e2643517d56a59cf51feb0875f0`.
A inspeção de imagem desta retomada abriu somente `touch-final-state.png`,
SHA-256 `d7758acfa5e0be951f3a1ca7cb29c8bd8b2d7ebbab7158972b93f4a3b9112b95`,
sem transformar seus pixels. Isso não transfere as revisões visuais, de segmentos
de fala ou de áudio anteriores para a tentativa 10.

## Estado após a nona tentativa — registro preservado

A seção seguinte conserva o estado anterior ao arrasto com parada. Suas
referências à próxima execução descrevem a decisão tomada antes da tentativa 10;
o resultado atual está acima.

Este é um **rascunho de fechamento**, atualizado em 6 de dezembro de 2026. A fonte
mais recente executada pela UI é `cb0e39d9054570da78f9567e1fa2f9af1accdc37`, árvore
`f8575dfbe8dfbfb3897818a13e1681cf1d93f4bd`, na
[PR #1891](https://github.com/gustavomhss/hugr-orchestra/pull/1891), branch `atlas-assistive`, sobre a base inicial
`a046b53a1b6ddb56085bf7e16262dbfed2abaa99`; a integração posterior de dev f304b55e
está identificada na proveniência abaixo.

A nona execução, [47683122310](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47683122310), job
[146188503584](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47683122310/job/146188503584), terminou com
**6 casos aprovados e 1 falho, zero skip e zero retry**. O typecheck passou.
S1440, S390, M, R, Z200 e Z400 passaram novamente; R registrou 13 checkpoints.
T repetiu a falha no primeiro toque em Lista após o movimento rápido do mapa.
O cartão da Lista e a pinça posterior não foram alcançados.

A coleta nativa adicional identificou a causa: o gesto rápido produziu um
`GestureFlingStart` e manteve a inércia ativa até o toque seguinte. Esse toque
cancelou o fling e foi consumido pela supressão nativa do Chromium antes de
gerar click. Os eventos DOM do botão foram trusted, sem defaultPrevented ou
interrupção de propagação observada. O trace completo está preservado, e o
diagnóstico detalhado aparece abaixo. **O percurso rápido original continua
FAIL; não houve correção de produto para esse resultado.**

O próximo candidato mudará somente o instrumento para um arrasto deliberado com
um contato e parada antes de soltar. Permanecem exigidos o primeiro toque em
Lista, leitura do mesmo objeto, retorno ao Mapa e pinça com leitura/retorno
ampliados. Essa modalidade ainda precisa executar. **O pacote não está encerrado**;
o passe anterior do percurso original de T não substitui o percurso ampliado,
e resultados não são transferidos entre fontes.

A sétima execução, [47678778171](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47678778171),
foi a primeira com Z400 completo e repetição dos 13 checkpoints de R, também em
6/7 por T. A oitava, [47680827133](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47680827133),
fonte `1b72000c5a73f146eb8290d83676be65a13b4b36`, parou no typecheck E2E com
TS2345 em `atlas-v2-assistive-input.helpers.ts:159`: o callback
`describe(EventTarget | null)` não aceitava `undefined` do caminho de eventos.
A UI inteira ficou skipped; nenhum dos sete casos executou. Seu inventário de
ambiente e log de typecheck continuam preservados. A nona tentativa corrigiu
somente a assinatura, passou no typecheck e expôs o diagnóstico real de entrada,
sem alteração de produto, gesto ou critérios de aceitação entre 8 e 9.

## Histórico original — quatorze tentativas até o marco de qualificação

| Tentativa | Execução original | Fonte executada | Resultado original e diagnóstico |
| --- | --- | --- | --- |
| 1 | [47670067498](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47670067498) | [c0b2f3c8c566](https://github.com/gustavomhss/hugr-orchestra/commit/c0b2f3c8c56624e9313afca5034ba81f6851c93d) | Falha de sintaxe no instrumento de zoom durante typecheck; a UI não executou. |
| 2 | [47670273290](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47670273290) | [76b8307bca96](https://github.com/gustavomhss/hugr-orchestra/commit/76b8307bca96d6354d58408ee471bed8c6a39ac5) | 0 aprovados / 7 falhos. Erros de instrumento em S, M, T e Z; R reproduziu a perda do anúncio do título do arquivo atual. |
| 3 | [47671524190](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47671524190) | [2ac77ac29039](https://github.com/gustavomhss/hugr-orchestra/commit/2ac77ac290398e8a36a816636f087a475c3963b0) | 2 aprovados / 5 falhos: S1440 e M passaram. Pinça bloqueada e retorno final silencioso foram reproduzidos; S390 e Z ainda encontraram falhas do instrumento. |
| 4 | [47673408263](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47673408263) | [09dd5d863d3d](https://github.com/gustavomhss/hugr-orchestra/commit/09dd5d863d3dc45ede0b5889909e7c02b4343e2a) | 3 aprovados / 4 falhos: S1440, S390 e M passaram. Pinça já ampliou a página; o toque seguinte foi consumido. Z200 expôs restauração incorreta da rolagem externa; R permaneceu em 12/13. |
| 5 | [47675063626](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47675063626) | [817b5df1448a](https://github.com/gustavomhss/hugr-orchestra/commit/817b5df1448a0e66941cd3155a20a4781b6d5655) | 3 aprovados / 4 falhos: S1440, S390 e M passaram. Leitor ampliado abriu em T, mas seu fechamento não recebeu toque. R comprovou foco DOM anterior à remoção e ordem inversa no AT-SPI. Z parou na referência de captura lida cedo demais. |
| 6 | [47677240546](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47677240546) | [37c57c236fe32](https://github.com/gustavomhss/hugr-orchestra/commit/37c57c236fe329fd7fc5566ce223b6e4df04d7ed) | 6 aprovados / 1 falho. R concluiu os 13 checkpoints; T concluiu o percurso ampliado original; Z200 concluiu a jornada. Z400 atingiu timeout de 180 s após capturar o objeto: barra de contexto e abas fixas ocupavam a leitura baixa, com 348 candidatos de hit-test e nenhum click no fato. Trace e PNGs preservados; JSON final ausente. |
| 7 | [47678778171](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47678778171) | [092dbadf0495](https://github.com/gustavomhss/hugr-orchestra/commit/092dbadf0495b12ee18c13a52872e6cfa6546305) | 6 aprovados / 1 falho. Z200 e Z400 concluíram a jornada; R repetiu 13/13. S1440, S390 e M passaram. T falhou na nova transição de Mapa para Lista após pan: houve toque trusted no controle, sem click registrado em capture de document. Diagnóstico aberto; o cartão da Lista e a pinça posterior não foram alcançados. |
| 8 | [47680827133](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47680827133) | [1b72000c5a73](https://github.com/gustavomhss/hugr-orchestra/commit/1b72000c5a73f146eb8290d83676be65a13b4b36) | Typecheck E2E falhou com TS2345 no helper de diagnóstico: callback não aceita `undefined` do caminho de eventos. UI inteiramente skipped; zero casos executados e nenhuma evidência nova de jornada. Atlas e critérios de aceitação são os mesmos da tentativa 7; a fonte acrescenta diagnóstico e integra dev f304b55e com os blobs externos ao Atlas preservados. |
| 9 | [47683122310](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47683122310) | [cb0e39d90545](https://github.com/gustavomhss/hugr-orchestra/commit/cb0e39d9054570da78f9567e1fa2f9af1accdc37) | Typecheck passou após correção somente de tipo. UI: 6 aprovados / 1 falho, T no primeiro toque em Lista. Trace nativo completo de 981 eventos, sem perda, mostra fling do gesto rápido, seu cancelamento e FilterTapSuppression antes do click. Eventos DOM trusted não foram prevenidos ou interrompidos; a emulação permaneceu estável. O rapid-flick original permanece FAIL. |
| 10 | [47684136468](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47684136468) | [5d63548e486f](https://github.com/gustavomhss/hugr-orchestra/commit/5d63548e486f79c90629ede9c7b71401fd6daffc) | Typecheck passou. UI: 6 aprovados / 1 falho. O instrumento de pan com parada moveu a câmera 75 CSS px; o primeiro toque ativou Lista e abriu o objeto correto. T falhou depois do fechamento: foco na busca em vez do mesmo objeto, asserção preservada. O retorno ao Mapa e a pinça posterior não foram alcançados. Sem nova correção de produto; diagnóstico do retorno pendente. |
| 11 | [47694482740](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47694482740) | [0b64f8f62cfa](https://github.com/gustavomhss/hugr-orchestra/commit/0b64f8f62cfacfd7b0c033e87848f48b9b86fc8a) | Typecheck passou. UI: 6 aprovados / 1 falho, novamente no foco após fechar a Lista. A observação passiva mostra o botão 0,140625 CSS px abaixo do scrollport já pronto, visível e não inerte. Sem mudança de produto; negativo e critérios preservados. |
| 12 | [47695193241](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47695193241) | [d72f9f48096b](https://github.com/gustavomhss/hugr-orchestra/commit/d72f9f48096b1f59923a64907ec4d7fc8de16430) | Typecheck passou. UI: 6 aprovados / 1 falho. A margem de 7 px corrigiu o retorno ao botão da Lista. A sequência retomou o Mapa com câmera preservada, aplicou pinça nativa e abriu/fechou o objeto ampliado. Falhou na asserção final de foco do mesmo botão do Mapa. Resultado incompleto preservado; não é a falha anterior da Lista. |
| 13 | [47696159347](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47696159347) | [bd74110f04bd](https://github.com/gustavomhss/hugr-orchestra/commit/bd74110f04bdc3a733bcc208b01bc319314a639c) | Typecheck passou. UI: 6 aprovados / 1 falho. Diagnóstico passivo sem alteração de produto, ações ou asserções: o título do objeto permaneceu inteiro e legível, mas 8 CSS px da borda do botão ultrapassaram o recorte do Mapa e o foco caiu no viewport. Negativo final de T preservado. |
| 14 | [47697143435](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47697143435) | [606a14716e4f](https://github.com/gustavomhss/hugr-orchestra/commit/606a14716e4f3776fb63cb33c28b8ccfeedec679) | Typecheck passou. UI: **7 aprovados / 0 falhos**, zero skip, flaky e retry. Correção de produto devolve o foco ao acionador real retido do Mapa quando seu título completo permanece exposto e não ambíguo após enquadramento manual. T concluiu Lista → Mapa → pinça → leitura/fechamento ampliados → mesmo botão, preservando câmera, escala e identidade. |

As doze execuções que chegaram aos testes de UI até o marco 14 registraram sete
casos, zero skip e zero retry de teste. As tentativas 1 e 8 pararam antes da UI e não contam
como sete testes executados ou sete testes falhos. A etapa de UI skipped da
tentativa 8 também não é um resultado individual de skip dos sete casos.
Cada linha conserva sua falha original; a correção posterior não converte o
resultado histórico em passe. A tentativa 14 é o marco qualificado desta série.

## Achados de produto e correções correspondentes

| Achado reproduzido | Evidência e correção | Situação observada por fonte |
| --- | --- | --- |
| O comando ativo para ler o arquivo atual era removido ao montar o título H3. | Na tentativa 2, Orca recuperou silenciosamente o foco após a remoção. A fonte `2ac77ac290398e8a36a816636f087a475c3963b0` mantém o comando montado e o desabilita quando a leitura atual está aberta. | Nas tentativas 3–7, o título H3 e o aviso sobre arquivo atual versus revisão registrada foram anunciados. R completo passou nas tentativas 6 e 7. |
| A pinça nativa era bloqueada e o segundo contato interferia no arrasto do mapa. | Na tentativa 3, a escala nativa permaneceu 1 e a câmera deslocou 56 CSS px com dois contatos. A fonte `09dd5d863d3dc45ede0b5889909e7c02b4343e2a` permite `touch-action: pinch-zoom` e cancela o arrasto próprio ao receber contato não primário. | Na tentativa 4, a escala nativa chegou a aproximadamente 1,28 e a câmera ficou estável durante a pinça. A jornada ampliada original terminou na tentativa 6. |
| A supressão de click de um arrasto anterior consumia um novo toque. | Na tentativa 4, o arrasto terminou sem click de compatibilidade e deixou `suppressClick` armado. A fonte `817b5df1448a0e66941cd3155a20a4781b6d5655` limpa essa marca no novo pointerdown primário do mapa. | Na tentativa 5, o toque ampliado abriu o objeto correto, com identidade, título, layout e escala verificados. Após corrigir o instrumento, a tentativa 6 também fechou e retornou ampliada. A fonte 092dbadf também limpa a marca antes da guarda de apresentação. A variante Lista ficou aberta nessa fonte: na tentativa 7, a entrada no próprio botão Lista não gerou click, antes de alcançar o cartão. |
| O retorno da fonte para o fato restaurava a posição interna, mas perdia a rolagem externa em janela baixa. | Na tentativa 4, Z200 voltou com `.atw-main.scrollTop` 17 em vez de 112, deixando o comando de fonte abaixo do viewport. A fonte `817b5df1448a0e66941cd3155a20a4781b6d5655` leva a rolagem externa na retomada e faz o observador de tamanho respeitar o foco dentro do corpo. | A tentativa 5 parou antes dessa etapa, por referência inicial de captura inválida. Z200 passou a jornada completa nas tentativas 6 e 7 com retorno focado e visível. Z400 concluiu a cadeia na tentativa 7 após a correção adicional das barras fixas. |
| O fechamento do fato reunia foco e remoção numa atualização acessível que chegava ao Orca em ordem inadequada. | Antecipar o foco em `09dd5d863d3dc45ede0b5889909e7c02b4343e2a` não bastou. A tentativa 5 provou o foco DOM com o painel ainda montado, seguido de entrega da remoção antes do foco no AT-SPI. O candidato `37c57c236fe329fd7fc5566ce223b6e4df04d7ed` mantém o painel por uma oportunidade completa de renderização antes de confirmar o fechamento. | Nas tentativas 6 e 7, R passou os 13 checkpoints. O foco foi entregue ao AT-SPI antes da remoção; Orca notificou e encaminhou a fala exata do controle original. |
| Barra de contexto e abas do leitor fixas ocupavam a área de leitura em zoom nativo de 400%. | Na tentativa 6, Z400 chegou ao objeto, mas o controle do fato não recebeu click após 348 candidatos de hit-test. A fonte `092dbadf0495b12ee18c13a52872e6cfa6546305` coloca a barra de investigação e as abas do leitor exclusivo no fluxo normal quando a altura é de até 400 CSS px, preservando os tamanhos de texto e controle. | Na tentativa 7, Z400 concluiu busca, objeto, fato, fonte, arquivo atual e retorno focado e visível. Z200 também passou. O resultado é específico dessa fonte e combinação. |
| O retorno da Lista deixou uma borda fracionária do botão fora do scrollport e focou a busca. | A tentativa 11 registra excesso inferior de 0,140625 CSS px com Lista pronta e não inerte. A candidata d72f9f48 acrescenta margem nativa de rolagem de 7 px apenas ao botão da Lista, conforme os tokens existentes de foco, afastamento e divisor. | A tentativa 12 aprovou o retorno ao mesmo botão da Lista, com scrollTop 48 e borda inferior 754,140625 dentro do limite 761. O pacote permaneceu 6/7 pela falha posterior de foco no Mapa ampliado; o negativo da Lista das fontes anteriores não é reescrito. |
| Depois da leitura ampliada, a regra do botão inteiro recusava o acionador real do Mapa apesar de seu título completo permanecer exposto. | A tentativa 13 mediu 8 CSS px da borda do botão fora do mapa, com título legível e foco no viewport. A fonte 606a1471 acrescenta um caminho delimitado para a origem real retida, somente em Mapa manual, com identidade igual, título integralmente exposto, controles habilitados e ausência de ambiguidade de caminho. | A tentativa 14 passou no retorno ao mesmo botão e em toda a sequência de T; câmera e escala foram preservadas. Os seis outros casos também passaram na mesma fonte. |

A correção de foco usa dois callbacks de `requestAnimationFrame` encadeados.
A operação é cancelável por mudança de URL, identidade, sequência, ativação da
superfície, origem ou foco. O opener deve continuar conectado, fora de `inert`
e ativo. A restauração fica desarmada durante a espera e só é rearmada no commit
válido; callback antigo não cancela pedido novo. O retorno fonte → fato, com
identidade de painel, preserva seu caminho anterior. Trata-se de separar
atualizações de renderização; não há confirmação de recebimento do Orca pela
aplicação, tempo fixo em milissegundos ou anúncio de texto fabricado.

Uma revisão estática posterior identificou a variante **arrasto no mapa →
Lista → novo toque no cartão**: a guarda da apresentação precedia a limpeza
da supressão antiga. O passo dirigido foi autorizado dentro do caso T existente;
a fonte 092dbadf move essa limpeza para qualquer novo pointerdown primário,
antes das guardas. A tentativa 7 falhou antes de atingir o cartão, no próprio
botão Lista. A inspeção do caminho de eventos não encontrou um handler Atlas
que explique a ausência do click em capture de document: a supressão de arrasto
está no viewport, irmão do toolbar. A tentativa 9 confirmou supressão nativa de
fling, descrita na seção seguinte. Esse diagnóstico não aprovou a variante nem
sustentou uma correção de produto para a supressão nativa. A modalidade com parada
concluiu na tentativa 14, mantendo o negativo original do gesto rápido.

## Achados do instrumento

| Tentativa(s) | Problema delimitado | Tratamento e limite da conclusão |
| --- | --- | --- |
| 1 | Parêntese adicional na verificação de texto do spec de zoom. | Sintaxe corrigida antes da primeira execução de UI. Não houve observação de defeito visual ou funcional nessa tentativa. |
| 8 | TS2345 no helper de diagnóstico: `describe(EventTarget | null)` incompatível com o possível `undefined` no caminho de eventos, antes de executar a UI. | O log original identifica o local e a incompatibilidade. A fonte cb0e39d corrige somente a assinatura; o typecheck passou na tentativa 9. As expectativas permaneceram iguais. A tentativa 8 continua sem resultado de uso. |
| 2 | Busca procurada com papel incorreto e expectativa incorreta da URL após fechar o objeto. | Locators passaram a usar o papel real e identidade exata; a expectativa foi alinhada ao retorno previsto. Esses erros não demonstravam falha de busca ou de movimento reduzido. |
| 3 | S390 exigia que um cartão de 157 px coubesse simultaneamente num scrollport de 98 px. | A leitura passou a percorrer nome, finalidade, responsável e metadados pelo scroll real. Cada grupo conserva texto exato, verificação de fragmentos, clipping e sobreposição, além de captura própria. A tentativa 4 passou; não foi removida a detecção de perda de conteúdo. |
| 2–4 | Contexto persistente de zoom herdava `deviceScaleFactor` incompatível; o trace já era controlado pelo Playwright Test; a janela nativa perdia 8 px para a moldura. | O contexto usa viewport nativo, opta explicitamente por não herdar a escala de dispositivo e mantém um único proprietário do trace. A largura externa foi ajustada para exigir 1280 CSS px de conteúdo a 100%. |
| 4 | Igualdade exata rejeitou `3.9999999999999996` retornado pela API para 400%. | A comparação do fator nativo usa tolerância de dez casas; larguras efetivas 640/320 CSS px, DPR, modo de zoom e ausência de CSS zoom continuam independentes e exigidos. |
| 4–5 | A captura genérica recortava a superfície ampliada; depois, a captura nativa correta foi comparada com uma referência zero obtida em `about:blank`. | O instrumento usa screenshot CDP sem clip, preserva os pixels originais e mede a referência única após carregar Atlas. Os PNGs recortados antigos não servem como prova do viewport inteiro. Na tentativa 5, os PNGs nativos tinham 1280 × 1109 pixels; a comparação com zero falhou antes da jornada. |
| 5 | O fechamento do leitor ampliado confundia coordenadas client e coordenadas do viewport visual. | O trace registra 231 candidatos/hit-tests, sem `performing tap action` nem `tap action done`: nenhum toque de fechamento foi despachado. O candidato usa um único toque nativo com hit-test no sistema client correto, deslocamento visual explícito e recibo de eventos trusted no controle exato. A tentativa 6 confirmou o fechamento e o retorno ampliados com o recibo de toque nativo. |
| 4–5 | O trace anterior não mostrava o interior síncrono do fechamento de R. | Foram acrescentados listeners passivos de identidade e ordem. Geometria é lida somente antes da entrada e após fala/timeout; os callbacks não forçam layout. A tentativa 5 distinguiu o foco antecipado da agregação acessível. |
| 5 | O timeout de T impediu a geração do JSON final. | Trace e PNGs originais foram preservados. O candidato registra checkpoints parciais fora da página, limita ações individuais e preserva diagnóstico durante cleanup; não se presume um recibo inexistente. |

## Diagnóstico nativo do gesto rápido na tentativa 9 — histórico preservado

A revisão independente `reviews/input-run9-diagnosis.json`, 12.121 bytes,
SHA-256 `9aa31e31452ceefbe19931838780cf69919708a60fd4191588c533e57a8c5f1f`,
registra os hashes dos originais, os eventos nativos e DOM e a inspeção do PNG
final sem alteração. A apresentação continuou Mapa, com Lista desobstruída e
sem leitor aberto.

O recibo `decoded-json/03-atlas-touch-input.json` registra a coleta
`nativeInputTrace.completed=true`, **981 eventos**, `dataLossOccurred=false` e
nenhum erro de coleta. O original
`decoded-json/03-atlas-touch-native-input-trace.json` tem SHA-256
`415ce70e771d86a071e0a7d74029883bb1a0927f799eb5e78982426cce236dca`.
A cronologia abaixo usa os timestamps monotônicos originais do trace, sem
convertê-los em horário de parede:

| Timestamp original | Evento nativo observado |
| --- | --- |
| `277095156` | `GestureFlingStart` após o pan despachado rapidamente. |
| `277095181` | Início de `FlingController::HandlingGestureFling`, com `vx=761.326721` e `vy=0`. |
| `277095188` em diante | 17 marcadores exatos `ProgressFling` no trace. Há separadamente 16 `FlingBooster::ObserveProgressFling`; são nomes e contagens distintos. |
| `277341185` | `GestureFlingCancel` ao receber o primeiro toque em Lista. |
| `277341268`, `277342248`, `277342272` | `FilterTapSuppression` para GestureTapDown, GestureShowPress e GestureTap. Não chega click ao DOM. |

Os eventos DOM 41–46 atingiram o botão Lista nas etapas observadas de window e
document, incluindo capture, bubble e checkpoint final. Foram trusted, com
`defaultPrevented=false` e `cancelBubble=false`. O próprio botão deteve a captura
implícita do pointer 6 e a liberou; o viewport não capturou esse toque.
A emulação permaneceu ativa:
`maxTouchPoints=1`, pointer coarse, viewport 390 × 900, escala nativa 1 e
`touch-action: pinch-zoom`. A câmera passou de (−702, 127, 1) para (−642, 127, 1),
mas o passo seguinte encontrou o fling nativo ainda ativo. O trace comprova a
supressão pelo navegador neste gesto rápido; a falha original continua registrada.

A decisão registrada antes da tentativa 10 definiu a mudança seguinte
**somente de instrumento**:
um gesto nativo de um contato via `Input.synthesizeScrollGesture`,
`preventFling: true` e `repeatCount: 0`, modelando arrasto com parada do contato
antes da soltura. A pausa nativa prevista é de 100 ms com o contato ainda ativo;
não é um sleep posterior para repetir ou atrasar artificialmente o toque em Lista.
O deslocamento físico desse gerador inclui a margem de início do gesto: espera-se
75 px para a distância pedida, e não o antigo oráculo de exatamente 60 px.
A verificação deve registrar a movimentação real, preservar câmera e escala, e
exigir o **primeiro** toque em Lista, leitura e retorno, sem click DOM fabricado
ou segundo toque. A pinça e a leitura ampliada continuam no mesmo caso T.

Esse arrasto com parada executou na tentativa 10: pan, primeira ativação de
Lista e leitura do objeto correto passaram, mas a jornada continuou FAIL pelo
retorno de foco à busca. O resultado não converte o rapid-flick em passe e não
permite afirmar que o produto corrigiu a supressão nativa observada. São
modalidades de entrada explicitamente distintas.

## Recorte auditado do leitor de tela

O recibo da tentativa 2 contém **7 checkpoints concluídos** e falha no anúncio do
título do arquivo atual. Os recibos das tentativas 3–5 contêm **12 checkpoints
concluídos**, cobrindo nome e papel dos controles, contexto do fato e da fonte,
títulos H2/H3, aviso de atual versus registrado e retorno ao comando da fonte
no fato correto. Nessas tentativas faltou o décimo terceiro: anunciar o controle
original da lista de fatos após fechar o painel. **A tentativa 6 concluiu 13/13**
na fonte `37c57c236fe329fd7fc5566ce223b6e4df04d7ed`, em 21,436 s, sem retry.
**A tentativa 7 repetiu 13/13** na fonte `092dbadf0495b12ee18c13a52872e6cfa6546305`,
em 27,656 s, também sem retry. Em ambas, cada expectativa foi conferida novamente
no segmento original de `SPEECH OUTPUT` e de despacho, incluindo papel. Foco DOM
sozinho não aprova esse retorno. Na tentativa 9, o relatório de CI e o recibo
registram novamente PASS com 13 checkpoints, em 12,365 s, sem retry, na fonte
cb0e39d. As revisões independentes detalhadas de pixels e ordem abaixo continuam
atribuídas às tentativas 6 e 7; a inspeção da fonte final permanece pendente.

Na tentativa 5, a entrada nativa foi `Return`, sequência 74, e o log relevante
começa no byte `4940379`. O segmento desta jornada termina no byte `4977835`;
não se usam falas de testes posteriores para satisfazer esse checkpoint.
Horários abaixo em **America/Sao_Paulo (UTC−03)**; o log original do Orca registra
três horas a mais.

| Momento | Evidência original |
| --- | --- |
| 13:52:52.424 | `focusin` DOM no Read fact exato; `panelPresent=true`, opener e Close conectados. |
| 13:52:52.434 | Remoção DOM observada; o fato original já era o elemento ativo. |
| 13:52:52.452976 | AT-SPI entrega `children-changed:remove` do painel Object details. |
| 13:52:52.457080 | AT-SPI entrega o evento de foco do fato original. |
| 13:52:52.501063 | Orca recupera o foco com `Notify: False`. |
| 13:52:52.594404 | Orca trata o foco entregue como foco já existente. Não aparece a fala final exigida. |

### Retorno aprovado na sexta execução

A revisão independente `reviews/reader-run6-review.json` registra fonte, revisão do
evento, verificação dos 13 segmentos, hashes e os três PNGs abertos em seu tamanho
original de 1440 × 900. O título e a afirmação, o aviso completo de arquivo atual
e o controle de fonte no retorno ficaram visíveis. O PNG de retorno precede o
fechamento final; a devolução à lista é comprovada pelo registro DOM, geometria
final e fala real, sem atribuir essa etapa à imagem anterior.

O último Return foi a sequência 74, iniciada às 14:11:54.461589
(America/Sao_Paulo). A ordem registrada foi:

| Momento local | Evidência original da tentativa 6 |
| --- | --- |
| 14:11:54.465 | `focusin` no Read fact original com painel montado. |
| 14:11:54.467 | Propagação do click ainda com painel e Close conectados. |
| 14:11:54.473911 | AT-SPI recebe o evento de foco do fato original. |
| 14:11:54.479 | Remoção DOM observada, com o opener ainda ativo. |
| 14:11:54.554595 | Orca muda o foco com `Notify: True`. |
| 14:11:54.638769 / .638789 | Fala e despacho: “Read fact: A navegação preserva escopo, seleção e leitura como identidades independentes. push button.” |
| 14:11:54.681286 | AT-SPI recebe a remoção do painel, depois do foco e da fala. |

A janela R é `[2267949, 5407661)` do log original, com SHA-256 recalculado
`928621428c3e5800f3adaaed652e812dedc85537e597b02935f8a8e0fd18cf1a`, igual ao
recibo. O último input começa no byte `5365131`. A geometria final mostra o
controle original inteiramente dentro de `.atw-main`, foco retido e rolagem
externa restaurada de 861 para 0. Os 13 segmentos contêm os textos e papéis
exigidos e despacho pelo backend real.

### Retorno repetido na sétima execução

A revisão independente `reviews/reader-run7-review.json` confere os 13 segmentos
diretamente no log original, registra a fonte 092dbadf e a revisão do evento
`79a32864e299fbb7ea7c1e9a55cfc9fc97940f64`, recalcula o hash da janela R e
identifica os três PNGs de 1440 × 900 abertos sem transformação. Eles mostram a
afirmação, o título/aviso do arquivo atual e o retorno focado à mesma fonte.
O PNG de retorno continua sendo anterior ao fechamento final.

| Momento local | Evidência original da tentativa 7 |
| --- | --- |
| 14:27:39.537591 | Início da entrada nativa Return, sequência 74, byte `4948485`. |
| 14:27:39.542 | `focusin` no Read fact original; painel montado, opener e Close conectados. |
| 14:27:39.543 | Propagação do click ainda com painel e Close conectados. |
| 14:27:39.548395 | AT-SPI entrega o foco do fato original, byte `4953603`. |
| 14:27:39.559 | Remoção DOM observada; o controle original continua ativo. |
| 14:27:39.612256 | Orca muda o foco com `Notify: True`, byte `4964447`. |
| 14:27:39.710946 / .710971 | Fala e despacho do Read fact exato com papel push button, bytes `4975326` / `4975581`. |
| 14:27:39.764661 | AT-SPI entrega a remoção de Object details, byte `4982024` do log integral. |

A janela preservada do recibo R é `[2219550, 4982023)`, com SHA-256 recalculado
`b1a296220812eb68f96efdb9a28835c2c2fe55d3f47cc4adf3bd358a68ddc5aa`, igual ao
recibo. A remoção acessível está **logo após o limite desse recibo**. Ela é citada
separadamente do log integral para confirmar a ordem foco → notificação → fala →
remoção; nenhum segmento de checkpoint foi ampliado, e nenhuma fala posterior
foi usada para aprovar o teste. Todos os 13 segmentos exigidos estão dentro da
janela original. A geometria final confirma o controle original inteiro dentro
de `.atw-main`, foco retido e rolagem restaurada de 861 para 0.

O diagnóstico leve contém zero erros de coleta. Isso não significa ausência
de erros do runtime: nos logs inspecionados das tentativas 3–5 aparece também
`TypeError: 'Accessible' object is not subscriptable` dentro do tratamento
`text-selection-changed` do Orca. A recuperação silenciosa está documentada
independentemente dessa exceção. Os originais permanecem preservados. Nas tentativas 6 e 7, o padrão dessa exceção e
`Traceback (most recent call last)` têm contagem zero tanto na janela R quanto
no respectivo log original completo. Isso registra a ausência desses padrões específicos;
não declara ausência de todo erro possível nos processos do runtime.
`h.healthy` descreve a saúde da UI/fixture observada, não a saúde universal de
Orca, Speech Dispatcher ou de todos os processos do desktop.

O runtime usa Orca real, AT-SPI2 e Speech Dispatcher com eSpeak NG. A configuração
mantém layout de desktop e verbosidade usuais, desliga eco de teclas e só ajusta
o buffering do log; não substitui funções de fala ou navegação do leitor.
O script grava `orca-audio.wav` a partir do monitor de áudio. A medição preservada
em `reviews/audio-run6-review.json` refere-se à tentativa 6, fonte 37c57c: WAV de
**11.961.908 bytes**, SHA-256
`2333a0eb4693a81465cf1d071db784c5d38a689e22ce7b517dfe173c2d63fcae`, mono,
16 bits, 22.050 Hz, PCM sem compressão, **271,244 s**, 5.980.932 frames,
2.646.278 amostras não nulas e RMS 4.354,821 em unidades PCM. O cabeçalho e o
comprimento PCM coincidem. É uma gravação real e não nula do sink completo do
Actions, sem isolamento do caso R. Essa medição não é transferida para as gravações
das tentativas 7 e 9 nem para a fonte final futura. Falas encaminhadas ao backend e
atividade de áudio não equivalem a avaliação humana de inteligibilidade,
pronúncia ou conforto; nenhuma escuta humana foi realizada nesta revisão.

## Revisão dos originais do marco 14

Dois pareceres independentes concluíram a qualificação no recorte declarado,
sem bloqueadores: `reviews/input-final-qualification14-review.json` para
T/S1440/S390/M e `reviews/reader-zoom-final-qualification14-review.json` para
R/Z200/Z400, incluindo o encerramento do bloqueador anterior de foco no Mapa.
Esses pareceres acompanham o pacote externo de evidências; suas conclusões são
ancoradas no artefato original 16007399793 e na fonte 606a1471.

A revisão de entrada conferiu **26 hashes de PNG**, com **12 originais
inspecionados visualmente**, e confirmou os mesmos blobs do spec e helper de
entrada entre 13 e 14. O commit de 14 altera somente `exploration-map.ts`.
O retorno pinçado tem o mesmo PNG que o estado final negativo de 13; a captura
isolada não distingue o foco. A aprovação depende também do recibo, da origem
real retida e da asserção do botão exato, que passou em 14. O resultado cobre
uma execução original positiva do caminho delimitado; não afirma cobertura de
execução para cada combinação negativa de suas guardas.

Em R, as **74 entradas nativas** foram aceitas e coincidem com os recibos.
Os **13 segmentos** do log original contêm o texto esperado, o papel quando
exigido, a fala gerada pelo Orca e o despacho para seu backend. No fechamento,
o botão do fato original permanece ativo, conectado, fora de `inert`, visível
e alcançável; o leitor já não está presente e `.atw-main.scrollTop` é 0. A
janela R é `[2529191, 5662768)`, SHA-256
`52e5f9a910960447e502f20eb6ec7f2a117e55574e872dbb8ba31d0a01ea259d`, igual ao recibo.
O log integral tem 7.406.193 bytes, SHA-256
`20bb82b8878032e53cc38f174af88a7ad15725d4a8a19a1d57fb1c548d61e01d`.
A contagem literal de `TypeError: 'Accessible' object is not subscriptable` e
`Traceback (most recent call last)` é **zero** tanto nessa janela quanto no log
integral. Isso encerra a verificação desses padrões conhecidos nesta fonte;
não certifica a ausência de qualquer erro em todos os processos.

A gravação `orca-audio.wav` de 14 tem **3.464.198 bytes**, SHA-256
`8bc50bb3385ca09a6a2f7f65c6b4f12dcae104bffca6147e9f46a544b8836606`, mono,
16 bits e 22.050 Hz, duração **78,55224489795918 s**. O parecer conferiu cabeçalho,
dimensões e hash. Não houve escuta nem avaliação acústica; a medição de sinal
não nulo/RMS da tentativa 6 permanece apenas naquela fonte. O alcance de R é
fala produzida pelo processo real e despachada ao backend, sem presumir
inteligibilidade ou conforto humanos.

Z200 e Z400 concluíram sua cadeia de fontes e retorno com o comando original
inteiro, focado e alcançável. A revisão conferiu zoom nativo, identidade,
fragmentos de texto, PNGs e traces próprios. As capturas `returned` e
`current-source` selecionadas foram produzidas **antes** de restaurar o zoom a
100%; os PNGs `final-state` posteriores pertencem à etapa já restaurada.
O texto é lido por rolagem sucessiva; a aprovação não significa que todo o painel
caiba simultaneamente nas áreas de 640 × 554 ou 320 × 277 CSS px.

## Matriz de qualificação — sete casos

**Marco de qualificação: 7/7 na fonte `606a14716e4f3776fb63cb33c28b8ccfeedec679`,
execução 47697143435.** Cada resultado abaixo tem evidência própria nessa rodada.
O percurso original de T em 37c57c não incluía toda a sequência com Lista; a
aprovação de 14 cobre o percurso completo com pan deliberado e parada. Os
negativos das fontes anteriores permanecem atribuídos às respectivas tentativas.

| Caso | Contrato da jornada | Evidência histórica disponível | Resultado no marco 14 |
| --- | --- | --- | --- |
| Z200 | Zoom nativo 2×, 640 CSS px a partir de 1280; busca, objeto, fato, fonte, arquivo atual e retorno ao mesmo comando, com texto e controles alcançáveis. | Tentativa 4 expôs perda de rolagem externa; tentativa 5 parou na captura. A jornada completa passou nas tentativas 6, 7 e 9–14. | **PASS**, cadeia completa e retorno ao mesmo acionador. |
| Z400 | Zoom nativo 4×, 320 CSS px; mesma cadeia de leitura, navegação compacta utilizável e ausência de overflow horizontal do documento. | Tentativa 6 falhou por controles fixos ocupando a leitura baixa. A correção da fonte 092dbadf passou nas tentativas 7 e 9–14. | **PASS**, incluindo arquivo atual e retorno focado. |
| S1440 | Quatro ajustes de espaçamento simultâneos a 1440 × 900, leitura sucessiva dos grupos de resultado, fato/fonte/arquivo atual e retorno. | Passou nas tentativas 3–7 e 9–14; a leitura sucessiva ampliada passou nas tentativas 4–7 e 9–14. | **PASS**, texto e controles alcançáveis por rolagem real. |
| S390 | Mesmos ajustes a 390 × 900; conteúdo alcançável por rolagem real, sem exigir cartão inteiro simultaneamente visível. | Passou nas tentativas 4–7 e 9–14 após a correção do oráculo. | **PASS**, com identidade e retorno preservados. |
| M | Preferência reduzida antes da navegação; percurso dirigido de leitura/câmera sem transição ou animação geométrica não essencial observada. | Passou nas tentativas 3–7 e 9–14. Capturas mantêm `animations: allow`; escopo limitado às interações e mecanismos observados. | **PASS**, sem ampliar a conclusão a todas as animações do produto. |
| T | Toque no objeto correto; pan de um contato com parada; Lista, mesmo objeto e retorno ao Mapa; pinça nativa com câmera estável; abertura/fechamento ampliados com identidade e foco de retorno. | O percurso original passou em 6. Em 7 e 9, a transição para Lista falhou; 9 comprovou fling. Em 10 e 11, o retorno da Lista focou a busca. Em 12, a margem corrigiu a Lista, mas o foco final do Mapa falhou; 13 preservou essa falha e mediu sua geometria. | **PASS**, `completed: true`, foco no mesmo botão após Lista e após leitura ampliada do Mapa, câmera (−627, 127, 1) e escala nativa ≈1,28 preservadas. O flick rápido continua fora desse passe. |
| R | Fato → fonte → arquivo atual → mesmo fato → controle original, com teclado nativo e Orca; 13 checkpoints de fala e despacho reais. | Tentativas 6, 7 e 9–14 passaram 13/13 no CI. As revisões das tentativas 6 e 7 conservam segmentos, ordem DOM/AT-SPI, PNGs e padrões de exceção vinculados às suas fontes. | **PASS**, 13/13 checkpoints na própria fonte 606a1471. A revisão dos originais de 14 confirmou fala e despacho; áudio e limites estão discriminados acima. |

A revisão `reviews/input-run6-review.json` confirma S1440, S390, M e o percurso
original de T na fonte 37c57c, com 24 hashes de PNG conferidos e seis originais
inspecionados. No fechamento ampliado, o controle recebeu pointerdown,
touchstart, pointerup, touchend e click trusted; client (347, 235) correspondeu
ao despacho (278, 235) com deslocamento visual de 69 px e escala 1,28. O retorno
preservou a câmera (−642, 127, 1), a escala 1,28, foco e URL. Esse passe não inclui
a variante arrasto → Lista, que falhou no passo de transição na tentativa 7.
Esse novo resultado continua separado do passe original e não o reescreve.

## Proveniência de fonte, gates e artefatos

O workflow faz checkout da fonte da PR e grava `ATLAS_ASSISTIVE_SOURCE` a partir
de `git rev-parse HEAD`. Nos recibos, `revision` identifica essa fonte compilada;
`workflowRevision` registra `GITHUB_SHA` do evento do Actions, que pode ser o
commit sintético de merge da PR. Os valores não são intercambiáveis.

| Execução com recibo de UI | Fonte compilada (`revision`) | Revisão do evento (`workflowRevision`) |
| --- | --- | --- |
| [47670273290](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47670273290) | [76b8307bca96](https://github.com/gustavomhss/hugr-orchestra/commit/76b8307bca96d6354d58408ee471bed8c6a39ac5) | `64e5b0002bee49da94330689d137e1332c6e20b5` |
| [47671524190](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47671524190) | [2ac77ac29039](https://github.com/gustavomhss/hugr-orchestra/commit/2ac77ac290398e8a36a816636f087a475c3963b0) | `00d4f6d4e4902b8c918fad1fe32a4cf8ab4a9fb9` |
| [47673408263](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47673408263) | [09dd5d863d3d](https://github.com/gustavomhss/hugr-orchestra/commit/09dd5d863d3dc45ede0b5889909e7c02b4343e2a) | `cee6d56bfd27534e3dd34e4774a9b365b0067f12` |
| [47675063626](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47675063626) | [817b5df1448a](https://github.com/gustavomhss/hugr-orchestra/commit/817b5df1448a0e66941cd3155a20a4781b6d5655) | `4a489d8f8973ef049b79aa6b760d73c570c368b5` |
| [47677240546](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47677240546) | [37c57c236fe32](https://github.com/gustavomhss/hugr-orchestra/commit/37c57c236fe329fd7fc5566ce223b6e4df04d7ed) | `9ff118e6ab1c4f782016685d4e7e8e66b9d4ad89` |
| [47678778171](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47678778171) | [092dbadf0495](https://github.com/gustavomhss/hugr-orchestra/commit/092dbadf0495b12ee18c13a52872e6cfa6546305) | `79a32864e299fbb7ea7c1e9a55cfc9fc97940f64` |
| [47683122310](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47683122310) | [cb0e39d90545](https://github.com/gustavomhss/hugr-orchestra/commit/cb0e39d9054570da78f9567e1fa2f9af1accdc37) | `4fb7dba4cc459402155e2053e4eca248ae844975` |
| [47684136468](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47684136468) | [5d63548e486f](https://github.com/gustavomhss/hugr-orchestra/commit/5d63548e486f79c90629ede9c7b71401fd6daffc) | `7171dcdf790de658a566378081f9f44a9a350b17` |
| [47694482740](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47694482740) | [0b64f8f62cfa](https://github.com/gustavomhss/hugr-orchestra/commit/0b64f8f62cfacfd7b0c033e87848f48b9b86fc8a) | `972ddd41601f5ce1f998d80b4cbac2e95920ac2b` |
| [47695193241](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47695193241) | [d72f9f48096b](https://github.com/gustavomhss/hugr-orchestra/commit/d72f9f48096b1f59923a64907ec4d7fc8de16430) | `ee9af51ddd73d753f24dfb0831e3cf945898302a` |
| [47696159347](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47696159347) | [bd74110f04bd](https://github.com/gustavomhss/hugr-orchestra/commit/bd74110f04bdc3a733bcc208b01bc319314a639c) | `0693ea10da97114b93711e6c1ca655d819bb7890` |
| [47697143435](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47697143435) | [606a14716e4f](https://github.com/gustavomhss/hugr-orchestra/commit/606a14716e4f3776fb63cb33c28b8ccfeedec679) | `1cd0de74633b16bd1d8cdaecc7716f01b855d073` |

As tentativas 1 e 8 não produziram recibos de UI: suas fontes e falhas de
typecheck estão nos artefatos originais. As revisões do evento das tentativas
6, 7 e 9–14 foram transcritas dos recibos, sem inferi-las da fonte compilada.

A fonte da tentativa 8 integra o `dev` em
[`f304b55e13bb44b79217986ac679260420769e91`](https://github.com/gustavomhss/hugr-orchestra/commit/f304b55e13bb44b79217986ac679260420769e91),
originado da PR #1892, sem sobreposição de arquivos Atlas. O índice de coordenação
registra os três blobs recebidos sem alteração:

| Arquivo integrado de dev | Blob original preservado |
| --- | --- |
| `docs/guides/mcp-dock-servers.md` | `35df7562f9d2e567f8cba4f1eefb7c8dec7a34bb` |
| `modules/app-dock/src/application-tools.test.ts` | `62d7613c660e1e6026a80df8a0428e5a5258eb5d` |
| `modules/app-dock/src/application-tools.ts` | `6e48c349757694eac4830226a252a611bcd7d3a1` |

Essa integração registra proveniência. A tentativa 8 não acrescenta evidência
assistiva de UI para Atlas nem para os arquivos integrados.

No marco 14, o job [146232582911](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47697143435/job/146232582911)
concluiu typecheck e UI com sucesso, preservando os originais no upload. A execução
de Guards [47697143486](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47697143486)
registrou `Run guards` success efetivo na coordenação. Own
[47697143466](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47697143466)
foi no-op, com o guard skipped; não é contabilizado como teste Own aprovado.
A execução 13 terminou em 6/7 por T, preservada junto dos gates históricos abaixo.

Na tentativa 12, o job [146226459625](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47695193241/job/146226459625)
registrou typecheck **success**, UI **failure** pela última asserção de foco
no caso T e upload **success**. Foram seis casos aprovados, um falho, zero skip,
zero flaky e zero retry. O retorno da Lista passou nessa própria execução;
naquele ponto o pacote assistivo permaneceu pendente pelo retorno ampliado do Mapa.

Na tentativa 11, o job [146224225741](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47694482740/job/146224225741)
registrou typecheck **success**, UI **failure** pelo caso T e upload **success**.
O relatório original registra seis casos aprovados, um falho, zero skip e zero
flaky; a configuração mantém zero retry. Naquele ponto o pacote continuou pendente.

| Gate histórico da fonte 5d63548e — tentativa 10 | Evidência identificada | Estado observado |
| --- | --- | --- |
| Guards de repositório | [47684136471](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47684136471), job 146191731205. | Etapa `Run guards` **success efetivo**, conferida no GitHub. |
| Typecheck da aplicação e do instrumento E2E | [47684136468](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47684136468), job 146191727697. | Etapa de typecheck **success efetivo**. |
| Build de produção, sete casos e preservação de evidência | Mesmo workflow assistive; relatório e recibos originais identificam a fonte 5d63548e. | UI **failure por T**, resultado 6/7. Upload de evidência **success**. O pacote assistivo não está aprovado. |
| Atlas Own snapshot guard | [47684136469](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47684136469), job 146191728073. | Detecção executada; setup/build e etapa `Run the Own snapshot guard` **skipped**. No-op, sem teste Own aprovado. |

Os gates abaixo conservam seus resultados e fontes históricos; não são
transferidos para a tentativa 10 ou para a futura fonte de fechamento.

| Gate histórico da fonte cb0e39d | Evidência identificada | Estado observado |
| --- | --- | --- |
| Guards de repositório | [47683122298](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47683122298), etapa `Run guards`. | **Success efetivo**, registrado no índice de coordenação. Não substitui a qualificação assistiva. |
| Typecheck da aplicação e do instrumento E2E | [47683122310](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47683122310), job [146188503584](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47683122310/job/146188503584). | **Success efetivo**, conferido nas etapas do job. |
| Build de produção, sete casos e preservação de evidência | Mesmo workflow assistive; configuração de produção executa `bun run build` antes do preview. | Build/preview usados pelos sete casos; etapa de UI **failure por T**, resultado 6/7. Upload de evidência **success**. O gate assistive não está aprovado. |
| Atlas Own snapshot guard | [47683122297](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47683122297). | No-op com guard skipped, conforme índice de coordenação; não conta como teste Own aprovado. |

Na fonte 092dbadf, os gates históricos foram Guards
[47678778233](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47678778233),
job 146174674361, com `Run guards` success efetivo, e assistive
[47678778171](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47678778171),
job 146174672705, com typecheck/upload success e UI failure por T. Own
[47678778169](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47678778169),
job 146174673286, teve setup/detecção success e `Run Own snapshot guard` skipped,
conferidos pela coordenação. É no-op confirmado e não conta como teste Own aprovado.

Na tentativa 8, fonte 1b72000c, os gates ficaram separados: Guards
[47680827062](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47680827062)
teve `Run guards` success efetivo, conferido pela coordenação; o assistive
[47680827133](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47680827133)
falhou no typecheck E2E e não executou a etapa de UI. Own
[47680827071](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47680827071)
foi no-op, com o guard skipped, e não conta como teste Own aprovado.
Nenhum desses estados aprova o pacote assistivo.

Os gates históricos da fonte 37c57c continuam identificados: Guards
[47677240501](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47677240501),
job 146169776149, teve `Run guards` success efetivo; o assistive
[47677240546](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47677240546),
job 146169776209, teve typecheck/upload success e UI failure por Z400. Own
[47677240577](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47677240577),
job 146169776255, terminou success, mas setup/build/guard Own foram skipped:
foi no-op e não constitui teste Own aprovado. Esses resultados não são
transferidos para uma fonte de fechamento futura.

O ambiente é um desktop descartável de GitHub Actions Ubuntu 24.04, Xvfb/Openbox,
com um worker, uma repetição e zero retry. Os doze recibos de R
registram Chromium `147.0.7727.15`, Linux, inglês e 1440 × 900. Os runtimes das
tentativas 6 e 7 registram Orca 46.1, Speech Dispatcher 0.12.0-rc2 e pacote eSpeak NG
1.51+dfsg-12build1. Os demais casos
declaram seus próprios idioma, tema, viewport e modalidade no recibo. O bundle é
de produção (`ORCHESTRA_CHANNEL=prod`) com o backend sintético existente.
Nenhum teste, build ou typecheck deste pacote foi executado no produto local.

O artefato original contém runtime, typecheck, saída Playwright, traces, PNGs,
manifestos de captura, recibos JSON, log integral do Orca, entradas nativas e
gravação de áudio conforme as etapas alcançadas. A ausência de um recibo por
timeout é registrada, não preenchida por inferência. Os ZIPs baixados receberam
os identificadores e hashes abaixo; as imagens originais não foram redimensionadas
ou retocadas para esta revisão.

| Execução | Artifact ID | Bytes do ZIP auditado | SHA-256 do ZIP |
| --- | --- | ---: | --- |
| [47670067498](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47670067498) | 15996685742 | 994 | `4750386a1ac223e0f0910117e01d1a036fe02570a18424a6bc2753684851d599` |
| [47670273290](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47670273290) | 15996558422 | 37.899.712 | `5fae214675289d2bd38b5803f729c2a7652d4a53e90fe01e0f80f59e79ae9509` |
| [47671524190](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47671524190) | 15997336014 | 36.802.529 | `aa2963131c8eef38be0127048e605f8e99855968dbac26c632bbad3962973677` |
| [47673408263](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47673408263) | 15997831736 | 45.600.801 | `611f6b750e460de426eb1aadfa3e6d5eca5b8a31a846341e071db6642ecea29b` |
| [47675063626](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47675063626) | 15998603524 | 58.464.552 | `7fa04eae0741987666470034f4c52f3e091f9adeeb32fe6a3c01a16d26a5ef1e` |
| [47677240546](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47677240546) | 15999118786 | 44.980.041 | `805eec42a074f9d6189efc454346ef0ad87ab6272aa1fb6aa26683eff14a358f` |
| [47678778171](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47678778171) | 16000525371 | 36.181.592 | `4a9be462f51da8a8a73a27e9ffae3cd8de6482d8df223377942891aea185d0d1` |
| [47680827133](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47680827133) | 16001360118 | 1.175 | `1855a6ae92c57c0b85cb0284e8941286720037d706ac9a9c0faee8110052af80` |
| [47683122310](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47683122310) | 16001806909 | 36.081.961 | `0fa9dc3f34c49de4ec6d6f040e57cbde171d163d09f76472846372aee2bce4e2` |
| [47684136468](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47684136468) | 16002985146 | 40.541.228 | `8e42bc120fe809c8367f715e53fae4a118a7c397f0863cf5b15d5756f3d0da55` |
| [47694482740](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47694482740) | 16006353781 | 40.297.225 | `43ae4e03d565552b480cda3fa371dee420c0c6ab00f1090628b71dc21333676d` |
| [47695193241](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47695193241) | 16006053591 | 40.732.581 | `2165b2d9174ce458b955edf6c1ed5c00d94543f4ca3779674c4d1b3a71bd05e8` |
| [47696159347](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47696159347) | 16007602062 | 40.772.635 | `72aa74cc20b1fb3bf1e079fe9615ba276e0ba47ff55cdeee45195ff7aff76265` |
| [47697143435](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47697143435) | 16007399793 | 33.704.051 | `1f68463b7ef61f87eff08d8cf5e6588ad2a0ff9fd85b82b42bd5deb39a05208c` |

O nome do artefato no Actions segue `atlas-assistive-<run_id>-<run_attempt>`.
O workflow retém os originais por 30 dias. Os nomes locais de ZIP no índice de
coordenação seguem `atlas-assistive-<run_id>.zip`; Artifact ID e SHA-256 permitem
distinguir esses arquivos sem confundir tentativas. As quatorze tentativas até o
marco qualificado estão identificadas na mesma tabela, com seus resultados
originais preservados.

## Critérios de fechamento e limites do marco

O critério de fechamento requer fonte e gates exatos, os sete casos completos
sem retry, revisão dos PNGs e recibos correspondentes e preservação das tentativas
originais. O marco 14 atende esse recorte: Z200/Z400 concluíram fontes e retorno;
T comprovou ação nativa, identidade e foco após o pan com parada e a pinça;
R anunciou o controle original, com eventos e fala preservados. Os pareceres
finais e a verificação dos padrões conhecidos do Orca estão registrados acima,
junto da conferência delimitada do arquivo de áudio.

Na preparação da integração, `dev` avançou da base `f304b55e13bb44b79217986ac679260420769e91`
para `6044861b622c1e498309ef592e4ae5566dac98fe`. O delta contém somente três
arquivos externos ao Atlas: `.github/workflows/site-task-proof.yml` e os dois
arquivos de godfile da PR #1894, `packages/core/test/godfile.test.ts` e
`script/godfile.ts`.
A incorporação preparada é limpa e conserva produto e instrumento Atlas
idênticos aos do marco 14. O fechamento reúne essa evolução da base e os dois
documentos de continuidade; a execução correspondente e os novos guards são
acompanhados na PR #1891, sem resultado antecipado neste marco. A PR #1893
permanece trabalho independente. A qualificação 14 não é reatribuída a um
SHA posterior nem substitui os gates efetivamente executados nesse fechamento.

Esta qualificação cobre as jornadas, dados e combinações declaradas. Não amplia
os resultados de T1, T2 ou K1, não acrescenta participantes humanos e não é nova
rodada cronometrada. Não certifica NVDA, JAWS, VoiceOver, braille, navegadores
diferentes, aparelhos físicos, toda combinação de fontes/contraste, indexação ou
backend nativos, preparação/entrega a agentes, versão Desktop instalada ou todas
as jornadas do produto. Não há alegação universal de conformidade WCAG, medição
humana de inteligibilidade ou autorização implícita para release/deploy.

**Marco técnico qualificado: tentativa 14, 7/7.** A integração e seu commit efetivo
são acompanhados na [PR #1891](https://github.com/gustavomhss/hugr-orchestra/pull/1891).
Este registro não presume merge, release ou execução do Desktop instalado.
