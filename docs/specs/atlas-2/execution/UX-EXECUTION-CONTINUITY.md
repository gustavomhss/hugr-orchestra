# Atlas 2.0 — continuidade da execução e integração nativa

Data de trabalho: **2026-12-04**, America/Sao_Paulo. Timestamps técnicos nos
recibos são UTC. Continuação autorizada do redesenho Desktop, com funcionamento
e coerência de uso antes do acabamento visual.

**Qualificação funcional concluída em GitHub Actions Linux**, na fonte B4:
32/32 jornadas, uma jornada nativa separada e tipos de sete pacotes. Este
documento conserva os negativos, as fontes intermediárias e os limites.
O acabamento visual continua **NOT_ACCEPTED**; uso humano **0/5**. C05 permanece **CLOSED**,
performance **CLOSED / NOT_CERTIFIED** e a meta de 2 s **PENDING_ACCEPTANCE**.

## Ponto de partida e fonte

O [handoff original](https://github.com/gustavomhss/hugr-orchestra/blob/8f3d8c2499af7cd9537a062a05cd9a7a0887f105/docs/specs/atlas-2/execution/HANDOFF-ASTRA-DESKTOP.md)
foi relido integralmente antes das alterações. O HEAD remoto de
`atlas-ux-redesign` foi reconciliado em
`51b4ca993f6e5d5f03b7458d19ebd51168ff613b`, depois da
[rodada de arquivos locais](UX-OWNERSHIP-FILES.md). O PR #1870 estava fechado
por ancestralidade; os guards finais desse HEAD passaram, com o guard Own
explicitamente sem trabalho aplicável.

O trabalho usa worktrees isolados, branch `atlas-native-journey` e
[PR incremental #1871](https://github.com/gustavomhss/hugr-orchestra/pull/1871),
com base `atlas-ux-redesign`. A instância instalada não foi iniciada, parada,
reiniciada ou substituída. Nenhum teste, build ou typecheck de aplicativo foi
executado localmente.

| Identidade | Commit | Significado |
| --- | --- | --- |
| Base | `51b4ca993f6e5d5f03b7458d19ebd51168ff613b` | Produto anterior, reconciliado no início. |
| A | `edbb7006a4d35f3c54d0d8a79ea6130a12f7cc08` | Somente quatro casos novos de regressão; produto igual à base. |
| B1 | `1b5b4a1b2b56e9a357ab2bb945bd1e649919b6e4` | Correções, proteção contra resposta tardia e primeira prova nativa. |
| B2 | `f9d88654e1e2c50127d1d3b69835912b5f5c2ec3` | Corrige somente dois arquivos da prova nativa após os negativos de B1. |
| A2 | `f670b5483c4cb9c98f67836b696dabf875f7a955` | B2 com um teste novo de visibilidade do erro; produto igual à B2. |
| B3 | `24b33e5b8a3214ebe34c2832266a66deda0b3246` | Corrige a resposta visível junto da ação; gates completos aprovados, seguidos de revisão de ciclo de vida. |
| A3 | `2c076eb2dc42c76d41c21d16c4a50420cc9d3acf` | B3 com um caso de desmonte real de capítulo; produto idêntico a B3. |
| B4 | `1ab5f4e3cd34ee5f685a55c341dd7cf4ed1bf2d1` | Três linhas protegem o callback de navegação depois do descarte do workspace. |

A árvore de B1 é `c42c329bf46553e8c8340ee350a8e66216836b39`; a de B2 é
`e2dcce953fa0e984027c6406bff17d033087c127`. O spec de A mantém o blob
`f8078c4d54429ca16e2f66464e86f658fdc776cc` em todas as fontes posteriores.
A árvore de B3 é `4926baf0e463f0995024749a530efd1022d6dba5`. Cada snapshot
de CI acrescenta somente `.ci-run.json` à fonte declarada. B4 tem árvore
`a639c021c696802283b8f99cec6427024aadaf60`; seu spec de ciclo de vida mantém
o blob `0bdac8ed0ddf2d5014b736e1ff371d5ab6d62769` de A3. A publicação de
evidências será documentada separadamente da fonte funcional qualificada.

## O percurso define a correção

### Executar sem perder o ponto da revisão

Preparar e revisar um contexto longo exige rolagem até a ação. Publicar o ID
da tentativa na URL tratava a mesma prévia como uma leitura nova: o título
recebia foco e o corpo do painel voltava ao início. Remover esse ID após uma
recusa também podia causar a mesma interrupção.

A continuidade agora é reconhecida somente na transição exata entre as
identidades anterior e seguinte da preparação visível. A marca é consumida
uma vez e cancela uma microtarefa antiga de foco. Abrir outro fato, fonte ou
registro conserva seu comportamento normal de navegação e foco.

### Perceber a recusa no lugar da ação

A inspeção dos PNGs da B1 encontrou uma lacuna depois de o UI30 passar:
o painel mantinha sua posição, mas o aviso de recusa aparecia acima da área
visível. O usuário via a ação habilitar novamente sem enxergar o motivo.
As asserções anteriores verificavam a presença do erro no documento, sem
exigir que ele estivesse dentro do viewport.

A2 acrescenta somente um caso que captura o estado recusado antes de tocar
no aviso e exige o erro e o botão inteiramente visíveis. O
[baseline focal 47278941962](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47278941962)
reproduziu a falha: a razão de interseção do alerta com o viewport foi **0**.
Esse quinto negativo é distinto dos quatro casos originais. O spec novo
mantém o blob `05ade2c5a4d75d6f3c1a99ab0ddeb5329b6a3478` entre A2 e B3.

B3 mostra a falha recém-recebida junto da ação e ajusta somente a rolagem do
corpo do painel para conservar ambos à vista, respeitando seu padding.
Não transfere foco nem muda a identidade da tentativa. Ao reabrir uma recusa
anterior, o motivo reaparece no início da prévia. O teste também exige motivo
acessível por teclado e segunda tentativa explícita com o mesmo intent e
conteúdo, uma preparação e duas execuções, sem recibo inventado.

Como esse ajuste modifica o produto, B3 recebe novos gates completos de
UI31, host nativo e tipos. Os passes intermediários permanecem ligados às
fontes anteriores e não são promovidos a uma execução que não ocorreu.

### Fechar durante a execução e receber uma recusa

O host pode recusar a primeira admissão antes de persistir qualquer operação.
Nesse caso o resultado tem `state: blocked`, motivo e detalhes; não existe
recibo histórico a consultar. Antes, fechar o painel tornava a remoção do ID
dependente de uma instância já desmontada. Reabrir tentava recuperar uma
operação inexistente e escondia a prévia que ainda estava disponível localmente.

A recusa conserva a prévia, seu ID local e o motivo no workspace retido, sem
criar um recibo. A URL é liberada mesmo com o painel fechado, desde que ainda
pertença à tentativa recusada. Reabrir mostra o erro, permite uma nova ação
explícita e permite descartar a prévia. Não há nova preparação ou execução
automática.

Uma resposta antiga também não pode apagar outra operação aberta depois.
O teste adicional inicia A, abre B por Atividade, libera a recusa de A e
confere que B mantém identidade, conteúdo e motivo. Em seguida usa o histórico
real do navegador para voltar e reabrir A. A recuperação aceita a recusa
local associada àquele ID, mesmo que o GET do host responda `missing`.

**Limite de persistência:** essa recuperação da recusa inicial depende do
workspace ainda retido no mesmo documento. Recarregar o aplicativo ou abrir
outro contexto do navegador perde o draft local; o host corretamente continua
sem operação para recuperar. Isso é diferente de reabrir um recibo que foi
efetivamente persistido.

### Reconciliar um resultado incerto após mudança de leitura

Contexto e retomada incertos mostravam a instrução de preparar outra prévia
quando o manifesto atual mudava. Essa orientação contradizia as ações
disponíveis e a necessidade de confirmar a intenção original.

O aviso agora orienta a reconciliar a mesma operação. Conteúdo, manifesto,
agente, checkpoint e sessão de origem continuam pertencendo à preparação
original. A reconciliação envia a intenção registrada; não prepara outra
operação nem passa a usar silenciosamente a leitura atual. Ownership mantém
a mensagem específica de arquivos locais.

## Baseline negativo, sem alterar o produto

O [run 47275556559](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47275556559)
executou o snapshot `6888a377c8ae413b8f52aff4129ad5d95f12f609`, filho de A,
em Ubuntu 24.04, Chromium e bundle de produção. Foram **quatro falhas em
quatro casos**, uma tentativa por caso, sem retry, skip ou flaky. Setup e
build completaram; os quatro casos chegaram às respectivas asserções de UX.

| Caso | Negativo observado | O que não foi executado depois da falha |
| --- | --- | --- |
| Executar na mesma prévia | O cabeçalho estava focado após publicar o ID. | Asserção posterior de rolagem, recusa e capturas positivas. |
| Fechar antes da recusa | A prévia não reaparecia ao reabrir. | Conteúdo recuperado, motivo, tentativa habilitada e ausência de recibo. |
| Contexto incerto | O aviso orientava preparar outra prévia. | Fechar/reabrir e enviar reconciliação com a intenção original. |
| Retomada incerta | O mesmo aviso contraditório aparecia. | Verificações posteriores da origem e da reconciliação. |

Os quatro manifestos desse run estão `INCOMPLETE`, sem jornada positiva ou
captura positiva concluída. Os PNGs de diagnóstico não representam aprovação
do fluxo. O caso adicional A/B e retorno pelo histórico foi acrescentado
depois de A; ele não faz parte desses quatro negativos.

O [recibo completo](evidence/execution-continuity/baseline.json) registra
fonte, request normalizado, pontos atingidos, trechos não executados, logs,
ZIP e hashes individuais. O ZIP original tem SHA-256
`0082e69b864019a530988b5c6bf7ab992b9d065557dd6a51524ca9cd750642c1`,
igual ao digest publicado pelo GitHub.

## Qualificação da composição corrigida

Os gates mantêm suas fontes próprias. O produto e os dez specs do gate UI
são idênticos entre B1 e B2; o resultado UI continua atribuído à B1 que foi
executada. A correção dos dois arquivos da prova nativa motivou repetir
somente essa jornada e os tipos. Nenhum gate foi redisparado por demora de
indexação. A equivalência B1/B2 é apenas histórica após a alteração de
produto da B3.

| Gate | Fonte e run | Escopo selecionado | Estado |
| --- | --- | --- | --- |
| Jornadas intermediárias | B1 · [47276473760](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47276473760) | 25 casos existentes + 4 regressões + 1 corrida com histórico. | 30/30, sem skip, retry ou flaky. |
| Primeira prova HTTP nativa | B1 · [47276480764](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47276480764) | Uma jornada, interface de produção e handler real. | Falha da prova; segmento parcial preservado. |
| Primeiros tipos combinados | B1 · [47276487394](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47276487394) | Sete pacotes solicitados. | Falha com sete diagnósticos no runtime novo. |
| Reteste HTTP intermediário | B2 · [47277209295](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47277209295) | Mesma jornada com prova corrigida. | 1/1. |
| Reteste de tipos intermediário | B2 · [47277215825](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47277215825) | Schema, Core, Client, Server, app-shell, session-ui e ui. | Sete pacotes concluídos. |
| Novo baseline de feedback | A2 · [47278941962](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47278941962) | Um caso, sem correção do produto. | Falha de visibilidade reproduzida. |
| Jornadas de B3 | B3 · [47279061036](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47279061036) | 30 anteriores + visibilidade do feedback. | 31/31; sem skip, retry ou flaky. |
| HTTP nativo de B3 | B3 · [47279067732](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47279067732) | Jornada de materialização e recuperação. | 1/1; processo e cleanup concluídos. |
| Tipos de B3 | B3 · [47279074287](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47279074287) | Sete pacotes, incluindo app E2E. | Sete pacotes concluídos. |
| Baseline de ciclo de vida | A3 · [47281496265](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47281496265) | Atlas → Configurações → Atlas e resposta tardia. | 1 falha de navegação reproduzida; trace e manifesto conferidos. |
| Jornadas finais | B4 · [47281652081](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47281652081) | 31 anteriores + ciclo de vida. | 32/32; sem skip, retry ou flaky. |
| HTTP nativo final | B4 · [47281658134](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47281658134) | Mesma jornada de materialização e recuperação. | 1/1; 68 verificações de evidência aprovadas. |
| Tipos finais | B4 · [47281664042](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47281664042) | Sete pacotes, incluindo app E2E. | Sete pacotes concluídos. |

Os guards de B1 e B2 passaram com **78 regras, dez caminhos, zero gate, dois
warnings e zero erros**. B3 passou com as mesmas contagens e **12 caminhos**. B4 passou com
**13 caminhos**, preservando zero gate, dois warnings e zero erros.
Os dois warnings da regra `test-timeout-raised`
apontam para os limites de 600 s do caso nativo e 30 s da espera padrão da
página. Eles ficam registrados; não são medições ou aceite de desempenho.
O processo filho tem deadline e cleanup próprios. O guard Own foi **NO-OP**:
nenhum caminho ancorado em Own mudou, e seus passos de build/verificação foram
pulados. Esse resultado não é prova nativa de Ownership.

### Negativos da primeira prova nativa e de tipos

O run nativo B1 chegou a uma preparação, uma execução, três arquivos reais
idênticos à prévia e readback nativo pronto. As sessões permaneceram vazias.
Em seguida o teste procurou o menu dentro de `.atw-workspace`, embora a
navegação seja um elemento irmão. O clique não ocorreu e o host recebeu zero
pedidos de Atividade. O timeout da espera de resposta foi consequência desse
locator incorreto, não uma medição da resposta do produto.

O cleanup tentou importar `@orchestra/core/atlas-workspace`, subpath não
exportado. O filho saiu com código 1; o diretório temporário foi removido.
Atividade, contexto novo, edição posterior, journal e comparação final de
HEAD não foram alcançados. O caso permanece `INCOMPLETE`, com duas capturas
parciais. O [diagnóstico](evidence/execution-continuity/native-negative-analysis.json)
preserva o trace, as observações alcançadas e os limites.

O gate de tipos B1 também encontrou o import inexistente e seis acessos a
`catalog`/`readManifest` opcionais sem guarda. Schema, Core, Client e Server
concluíram; app-shell E2E falhou. A etapa principal do app e os pacotes
session-ui/ui não foram alcançados. Esse run não constitui passe de sete
pacotes; seu [recibo negativo](evidence/execution-continuity/types-negative.json)
continua disponível.

B2 corrige o escopo do locator, usa o barrel público existente
`@orchestra/core/atlas` e exige catálogo/manifesto antes de declarar o host
pronto. Não muda código de produto, contrato, exports ou regras para obter
um resultado positivo. Os retestes têm novos snapshots e recibos próprios.

## Jornada nativa: alcance e controles

A prova foi implementada separadamente das fixtures sintéticas. Um processo
Bun temporário compõe `Server.createRoutes`, `HttpRouter.toWebHandler` e o
bundle de produção. O navegador usa o mesmo origin e os endpoints reais;
nenhuma resposta da UI ou de Atlas é interceptada ou substituída.

O corpus contém um arquivo original, `atlas-route.ts`, copiado sem alterar
seus bytes. Revisão, árvore, Git blob e SHA-256 da fonte ficam registrados.
O território T2 e o fato advisory são declarações explícitas de teste.
Não se indexa o checkout inteiro, não se reutiliza o corpus de performance
e não se reabre C05. A cobertura e a verificação conservam o estado devolvido
pela leitura nativa.

O caso exige uma preparação e uma execução acionadas pela UI. Compara cada
arquivo revisado com os bytes gravados, registra readback nativo, consulta
Atividade e abre a operação em um contexto novo do navegador. Esse contexto
faz um GET próprio do recibo persistido, eliminando a possibilidade de
confundir o cache da primeira interface com recuperação pelo host.

Depois da gravação, o próprio teste altera um arquivo como controle. As
observações posteriores à edição e à recuperação incluem bytes, SHA-256,
inode e mtime. A recuperação precisa manter ambas as listas iguais, e não
apenas exibir novamente um recibo. Sessões reais devem permanecer vazias
antes/depois; o journal deve conter uma preparação e uma operação. O HEAD
do corpus e a fonte original devem permanecer iguais.

Na execução final B4, o [recibo nativo](evidence/execution-continuity/native-journey.json)
confirmou **um caso E2E aprovado e 68 verificações de evidência aprovadas**,
sem confundir as duas contagens. Foram uma preparação, uma execução e três
arquivos materializados: uma skill Own, `OWN-COVERAGE.json` e
`OWN-SNAPSHOT.json`. O GET da operação passou de um para dois com o contexto
novo de navegador; as observações `afterEdit` e `afterRecovery` dos três
arquivos são idênticas, incluindo SHA, bytes, inode e mtime. Sessions ficou
0 → 0 e o journal manteve uma preparação e uma operação. O filho saiu com
código 0, fechou o servidor, removeu o temporário e não excedeu seu prazo de
encerramento. Os recibos brutos acompanham o resumo na branch.

O teste não certifica reinício do host, autenticação, publicação Git, entrega
ou início de agente, dados vivos do proprietário ou uso humano. As capturas
nativas declaram `geometryChecks: NOT_COLLECTED`. Instrumentação e nonce
Omni no lane Playwright não substituem um veredito de spawns declarado.

## Revisão visual e categorias de evidência

A inspeção direta abriu **32 observações de captura, correspondentes a
25 PNGs distintos por SHA-256**. Elas incluem diagnósticos negativos, quadros
intermediários e as capturas finais que tinham pixels novos. Mais **cinco
quadros de B4** foram vinculados, por igualdade integral de bytes, a quadros
de B3 já abertos e inspecionados; não são cinco aberturas novas.

O [registro visual](evidence/execution-continuity/visual-review.json) separa
essas 32 inspeções diretas das cinco vinculações, totalizando 37 observações
cobertas entre as fontes. Nos percursos novos da fonte final, são 15 quadros
(onze de UI e quatro nativos): dez abertos diretamente em B4 e cinco com
igualdade integral comprovada. Não se afirma inspeção de todos os 324 PNGs
da matriz UI. O gate UI tem 324 capturas declaradas, com 320 conteúdos únicos;
as cópias do Playwright em `attachments` não são novas capturas.

O aviso antes invisível passou a aparecer junto da ação no caso focal B3.
As quatro capturas nativas são feitas após rolagem explícita do teste até o
elemento de interesse; elas não comprovam posicionamento automático de
feedback. A primeira captura nativa não inclui o botão de gravação no
quadro, embora a ação e o resultado sejam provados pela jornada.

Permanece um débito visual concreto em Atividade: o texto de estado
"Arquivos gravados no worktree" encosta na borda do botão "Abrir operação
registrada". O markup não prevê separação horizontal explícita. Isso foi
registrado como **OPEN**, sem impedir a recuperação comprovada. Sobreposição
geométrica não foi medida; corte de glifos não foi confirmado. A
[revisão nativa](evidence/execution-continuity/native-visual-review.json)
inclui esse negativo. Hash de imagem, inspeção automatizada e uso humano
permanecem evidências diferentes; o acabamento segue **NOT_ACCEPTED**.

| Categoria | Alcance desta rodada |
| --- | --- |
| Fixture sintética de UI | Seis negativos de produto em A/A2/A3; B4 executou 31 casos sintéticos aprovados. |
| Corpus nativo de leitura isolada | Um caso existente executado de novo em B4; leitura nativa sobre 11 arquivos derivados do checkout, com store temporário. |
| UI integrada ao host nativo isolado | Uma jornada aprovada em B4, sem API simulada, com gravação e recuperação de três arquivos. Corpus explícito de um arquivo original. |
| Backend nativo anterior | O recibo da rodada anterior continua histórico; não foi promovido a novo passe nesta fonte. |
| Acervo arquivado | Nenhum novo replay. |
| Atlas ao vivo | Nenhuma nova jornada na instância instalada. Metadados GitHub não são dados Atlas ao vivo. |
| Uso humano | Zero sessões novas; total de aceite permanece 0/5. |

A [errata de classificação](evidence/execution-continuity/evidence-classification-erratum.json)
corrige o campo `archivedCorpusReplayCases: 1` no resumo intermediário UI30:
aquele caso usa leitura nativa sobre corpus derivado; não é replay do acervo
Genesis. O resumo original e o ZIP foram preservados. Os casos Genesis
nesses gates são fixtures sintéticas e não implicam leitura do acervo vivo.

O bloqueio concreto de navegador permanece o
[registro da rodada anterior](evidence/ownership-files/browser-access.json):
`http://localhost:3000` retornou `ERR_CONNECTION_REFUSED`. Ele não foi
apresentado como uma tentativa nova. As frentes independentes continuam em
worktrees e GitHub Actions Linux, preservando a instalação.

## Revisão de ciclo de vida antes da publicação

Depois dos passes B3, a revisão estática identificou uma fronteira ainda não
coberta: a liberação da URL após uma recusa pode chegar depois do desmonte do
workspace. O guard do ID protege outra operação no workspace retido; a
closure do workspace antigo pode conservar a rota antiga após trocar de
owner ou capítulo. Esse achado foi inicialmente registrado como estático, antes de A3
reproduzir a falha por navegação real de capítulo.
A [revisão estática](evidence/execution-continuity/static-review-lifecycle.json)
registra a cadeia e o patch. B4 acrescenta um estado de vida do workspace,
encerra esse estado em `onCleanup` e retorna de `retainOperation` antes de
ler a rota antiga. Fechar somente a prévia mantém o workspace vivo e ainda
permite liberar a URL da admissão recusada.

A3 executa uma jornada nova com navegação real de capítulo no mesmo
documento: A fica pendente; o usuário sai de Atlas para Configurações; o
workspace deve desaparecer; retornar a Atlas exige um novo GET do snapshot;
a operação B é carregada por GET em Atividade; somente então a recusa de A
é liberada. Depois da liberação não há clique, navegação ou reparo da
rolagem pelo teste. URL, conteúdo, motivo e ações de B devem permanecer.

O [baseline A3](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47281496265)
reproduziu a falha na linha 111: a expectativa era continuar em Atividade,
com `hostOperation=synthetic-recorded-operation-b`. A resposta tardia levou
a interface a Explorar, com a preparação A e sem `hostOperation`. B já tinha
sido confirmada por GET, conteúdo, recibo e uma captura anterior. Essa é a
**sexta falha de UX reproduzida** nesta rodada, em um caso separado dos
baselines A e A2. As verificações posteriores ao primeiro erro não serão
contadas como executadas.

Troca entre projetos ou servidores não faz parte desse caso; o alcance
estrutural da proteção sobre owner é inferência de revisão, não uma jornada
qualificada. O caso usa o mesmo projeto, servidor e documento.

Os passes B3 ficam vinculados ao seu escopo e fonte. B4 tem novos gates
completos de UI32, host nativo e tipos, todos aprovados antes da publicação.
O caso corrigido mantém B depois da resposta tardia e conclui suas
verificações de conteúdo, motivo, ações e ausência de POST adicional.

## Linguagem e continuidade semântica

Foi acrescentada uma frase completa em inglês e pt-BR para a mudança de
leitura em operação incerta de contexto/retomada. A frase segue o padrão
existente de Ownership, com conteúdo e fontes de origem, e mantém a ação
"Reconcilie a mesma operação". Não há detecção de locale em componentes.

Foram consultados [Mozilla pt-BR — restauração de sessão](https://support.mozilla.org/pt-BR/kb/restaurar-sessao-anterior),
[Microsoft pt-BR — conteúdo e histórico](https://support.microsoft.com/pt-br/windows/experience/backup-recovery/backup-and-restore-with-file-history)
e [Michaelis — conteúdo](https://michaelis.uol.com.br/moderno-portugues/busca/portugues-brasileiro/conte%C3%BAdo/).
Essas fontes apoiam a terminologia; não validam o contrato técnico do Atlas.
"Reconciliação" conserva o significado já usado pelo produto e não foi
convertida em "nova tentativa" quando o resultado anterior continua incerto.

Memória conserva a ordem **agente → projeto ou tarefa**, e o diário de
entregas permanece em **Atividade**. Genesis, Fatos e Ownership conservam a
origem e a autoridade das respectivas evidências. Esta rodada não altera a
campanha R36 nem representa aceite do refinamento visual.

## Publicação verificável

O [recibo consolidado](evidence/execution-continuity/qualification.json) liga
B4 aos três gates finais, seis negativos de UX, negativos da prova, imagens
e limites. O [mapa dos arquivos](evidence/execution-continuity/receipt-file-map.json)
resolve os nomes de inventário por run: os resumos intermediários conservam
seus bytes e contexto de origem, sem apontar implicitamente para o inventário
final desta pasta.

O commit de publicação tem B4 como pai e altera somente
`docs/specs/atlas-2/execution/`. A identidade dos demais 17.597 itens Git fica
registrada no recibo consolidado. Seus guards devem ser reconciliados no
HEAD exato antes do avanço normal de `atlas-ux-redesign`, com expectativa
explícita da base observada. O PR #1871 contém os runs e o vínculo dessa
publicação; isso não equivale a novo teste de aplicativo. Não há force-push,
merge em `dev`, release, deploy ou alteração da instância instalada.
