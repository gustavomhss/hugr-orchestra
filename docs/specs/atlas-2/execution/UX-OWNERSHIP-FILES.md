# Atlas 2.0 — arquivos locais de Ownership e resultado da operação

## Direção e base

Este incremento continua o pedido de fazer os percursos funcionarem com
coerência antes do acabamento. A base reconciliada de `atlas-ux-redesign` é
[`740bcf88`](https://github.com/gustavomhss/hugr-orchestra/commit/740bcf88449c46bbc2eabfc8697460000afa8c43).
O [PR incremental #1870](https://github.com/gustavomhss/hugr-orchestra/pull/1870)
tem essa branch como base. O handoff imutável `8f3d8c24` foi lido integralmente
antes da edição. A [rodada anterior](UX-EVIDENCE-ACTION.md) deixou aberta a
nomenclatura da preparação Own, que ainda misturava arquivos locais, contexto,
publicação e entrega.

**Visual NOT_ACCEPTED. Humanos 0/5, NOT_GRANTED. C05 CLOSED. Performance
CLOSED/NOT_CERTIFIED; meta de 2 s PENDING_ACCEPTANCE.** A qualificação abaixo
tem fonte própria e não reabre esses encerramentos.

Houve uma nova tentativa de acesso pelo Chrome conectado. Não havia aba local
de aplicativo; uma aba temporária para `http://localhost:3000` retornou
`net::ERR_CONNECTION_REFUSED` e foi fechada. Isso não identifica a versão nem
o estado da instância Desktop instalada. Nenhum servidor ou Desktop foi
iniciado, reiniciado ou substituído. O
[recibo de acesso](evidence/ownership-files/browser-access.json) registra o
bloqueio concreto. As frentes independentes prosseguiram em Linux no CI.

## Percursos e significado

| Percurso | Conflito | Comportamento corrigido |
| --- | --- | --- |
| Ownership → objeto → preparar | A entrada dizia **Preparar publicação**, embora o efeito disponível fosse a gravação local. O painel dizia **Preparação de contexto**, com a etapa **Entregar**. | **Preparar arquivos locais** abre **Arquivos locais de Ownership**. Etapas: **Preparar → Revisar → Gravar arquivos**. O conteúdo, os caminhos e a distinção entre criação e substituição permanecem disponíveis para revisão. |
| Prévia → solicitar gravação | A simples existência da prévia podia ser confundida com revisão concluída ou entrega. | Preparar se completa com a prévia; Revisar se completa quando a gravação é solicitada; Gravar arquivos só se completa com recibo `materialized`. O teste observa a solicitação, não certifica que uma pessoa revisou o conteúdo. |
| Gravação → resultado → fechar/reabrir | O resumo continuava **Pronto para revisão** depois da solicitação. | O resumo apresenta execução ou resultado registrado. Reabrir conserva a operação e seu recibo, sem novo prepare ou execute. O recibo registra uma gravação histórica; não revalida os bytes atuais. |
| Atividade → operação Own incerta → reconciliar | O tipo antigo da URL podia rotular a preparação como contexto. Um recibo `unknown`, sem motivo, mostrava confirmação de materialização. | Título derivado da preparação restaurada. Resultado desconhecido permanece explícito. Reconciliar usa a identidade, o digest e a intenção originais, com destino `worktree` e `start=false`. |
| Link da operação → catálogo indisponível → recibo bloqueado | O título era genérico; `blocked`, sem motivo, também recebia texto de gravação confirmada. | Recuperação mantém o tipo Own, as fontes e o bloqueio. Não oferece reconciliação nem uma nova gravação nesse estado. Fechar e voltar conservam a identidade. |

O estado do recibo agora determina título e texto antes do campo `started`.
Motivos não vazios continuam sendo mostrados. As fixtures exercitam `reason=null`;
a mesma expressão cobre a string vazia, conferida por revisão estática, sem
um caso E2E adicional nesta rodada. Mensagens de falha na preparação de Own
identificam os arquivos locais. Os textos foram atualizados em inglês e
português brasileiro.

Publicação Git e entrega ao agente continuam com suas próprias linhas e
evidências em Ownership. Uma materialização local não promove esses estados.
O código de backend, a identidade de operação, o digest preparado e o contrato
de intenção não foram alterados. Atividade abre a operação a partir de sua
lista quando o catálogo está presente; o caso sem catálogo começa pelo link
direto da identidade. Não se afirma que a lista Atividade foi navegada sem
catálogo.

## Fontes e cadeia de qualificação

| Fonte | Árvore | Alcance |
| --- | --- | --- |
| `740bcf88449c46bbc2eabfc8697460000afa8c43` | `e5ecf800e98fe3a377414547d8dbd1c552d4bf1b` | Base publicada. |
| `07c3e4c4f06cd15d6a76b149dc2fa9eeb0fa2158` | `e3305c2b34950df10cb1e9f8db4a9d6a64b4d0e9` | A: somente um spec novo, três casos; produto idêntico à base. |
| `96897fbaadc441c4e0a5cace681de00bd9d48677` | `cc3cebaa6dac8cd52d16700472bf04952056176c` | B: produto corrigido, guia e adaptação do nome da ação em um spec anterior. |

O spec novo tem o mesmo blob
`0bb9fd62c04a279ae9ce616499474cc599e98b66` em A e B. A corresponde ao preparo
local `4daf87fa2e7f1bfcbaef510f3bf763ca062a1935`; B, ao preparo
`a180942f0a385386734eebf8110a5d0e67ee6582`. As árvores integrais e os blobs foram
conferidos na publicação. Cada snapshot de CI acrescenta somente `.ci-run.json`
à fonte declarada; nenhum request de CI entra na branch de produto.

Antes de congelar A, a revisão estática do spec corrigiu o body HTTP de execute
para a intenção direta, conservando `{request: input}` em prepare. Também
corrigiu a ausência do checkbox pelo nome acessível completo. Esses ajustes
são defeitos de teste encontrados antes do CI, não falhas observadas no produto
nem alterações entre baseline e reteste.

## Baseline negativo preservado

O [run 47270831713](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47270831713)
executou A no snapshot `619e27a89fbc19f0475b1a50498f4beee4a2fd62`, em Ubuntu
24.04: **três casos, três falhas; zero skip, flaky ou retry**. O cleanup do
workflow passou. Os três cenários são idênticos aos selecionados para B.

| Caso | Resultado observado |
| --- | --- |
| Preparação de arquivos locais | A ação **Preparar arquivos locais** não foi encontrada. O percurso não chegou à revisão ou gravação. |
| Recibo desconhecido reaberto pela Atividade | Esperava o resultado ainda não confirmado; recebeu texto que confirmava a materialização local, apesar de `state=unknown` e `reason=null`. |
| Recuperação bloqueada sem catálogo | Esperava bloqueio sem confirmação de alterações; recebeu o mesmo texto de materialização, apesar de `state=blocked` e `reason=null`. |

Os três manifests estão `INCOMPLETE`, com zero capturas declaradas e zero
prepare/execute. Os PNGs diagnósticos não tornam esses manifests completos.
Não se transforma ausência de violações geométricas registradas em aprovação.
Os parágrafos incorretos são comprovados pelas asserções e pelos logs; ficam
abaixo do enquadramento dos dois diagnósticos de recibo inspecionados.

O [recibo do baseline](evidence/ownership-files/baseline.json) e a
[análise dos traces](evidence/ownership-files/baseline-failure-analysis.json)
preservam as falhas. O caso que expirou aguardando a entrada registrou ainda
`page.close: Target page, context or browser has been closed` durante a
limpeza. É consequência do timeout, não uma quarta regressão. Os outros dois
cenários pararam no parágrafo do recibo, antes das asserções posteriores.

O artefato `15811462704` tem 17.763.819 bytes, 57 membros ZIP, três traces e
três PNGs diagnósticos originais. SHA-256
`c4cf60a95995679668029274805aa3c1f5a40536990795e71cc9659ffed717d5`,
com tamanho e digest conferidos em um único download. Expiração informada:
`2026-12-11T05:05:52Z`. Os horários técnicos dos recibos são UTC.

## Qualificação da composição corrigida

O [run 47271369573](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47271369573)
executou B no snapshot `f4a4207acbfd20088ee2ef09b8c9943922294071`, em Ubuntu
24.04, Linux x64, Chromium e bundle de produção: **25/25 passes,
admitted=true**, sem falha, skip, flaky ou retry. Foram 25 tentativas, um
worker e cleanup aprovado. Os três casos novos são byte a byte iguais aos
do baseline. Os 22 casos anteriores foram executados novamente nessa fonte.

| Gate sobre B | Resultado e vínculo |
| --- | --- |
| Jornadas | [25 passes](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47271369573): seis variantes da matriz, quatro Genesis, quatro Coherence, dois de relações entre fatos, dois de Memória, um de ação Own, três de arquivos/recibos Own, dois de recuperação e um corpus nativo isolado. |
| Tipos | [47271376581](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47271376581), snapshot `4fabb7edb821ff727a5b535afc6fd2abb6d9b972`: um teste combinado aprovado, zero falhas, dois filtrados; sete pacotes, incluindo tipos E2E do app. Ubuntu 24.04; cleanup aprovado. |
| Backend nativo | [47271381542](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47271381542): um teste aprovado, descrito separadamente abaixo. |
| Guards | [47271079590](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47271079590): 78 regras, nove caminhos alterados, zero findings gate/warn e zero erros, contra Atlas `740bcf88`. Ubuntu 26.04. |
| Own guard | [47271079660](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47271079660): **no-op explícito**; sem caminho Own ancorado alterado, build e contrato não executados. A prova nativa vem do gate Core separado. |

O [recibo das jornadas](evidence/ownership-files/journeys.json) conserva casos,
requests e manifests. O artefato `15811832298` tem 175.925.839 bytes, 1.006
membros ZIP e SHA-256
`c553b84159f93ffa7311393a361d150ca8cba345dc1b07eb2ae1540929f8d1ad`.
O tamanho e o digest foram conferidos em um único download; expiração
informada: `2026-12-11T05:13:03Z`.

Os hashes das **313 capturas declaradas** foram conferidos: 308 dos percursos
anteriores e cinco novos registros Own. Isso não significa inspeção visual
das 313 imagens. Os 20 manifests sintéticos estão `COMPLETED`; os quatro
recibos Genesis são attachments inline decodificados do relatório runtime,
identificados como derivados, e o corpus nativo tem seu manifest próprio.

Dos 297 registros nos manifests sintéticos, 296 têm layout coletado e um não:
**recuperação bloqueada sem catálogo, NOT_COLLECTED**. Nesse caso não existe
workspace para medir. Zero violações geométricas registradas não aprova sua
geometria. O [inventário](evidence/ownership-files/capture-inventory.json)
preserva essa distinção por captura.

Houve um erro de console esperado, `Atlas investigation label update refused
conflict`, com ocorrência conferida, e zero erros ou endpoints inesperados.
Foram 12 prepares e três executes de fixture: um execute de sessão do percurso
anterior e dois de `worktree` nos novos casos Own, todos com `start=false`.
A recuperação bloqueada teve zero prepare/execute. Os novos arquivos e seus
recibos são respostas sintéticas da API; esse lane não grava arquivos nativos.
As linhas de publicação e entrega mantiveram o estado não verificado.

O lane Playwright não emitiu veredito positivo de spawn Omni. Tipos teve
`not applicable`, ligado ao seu nonce, com zero spawn; não certifica execução
nativa. Nenhum desses gates compila o pacote Desktop. O bundle web de
produção é construído pelo lane Playwright dentro do GitHub Actions Linux.

[Tipos](evidence/ownership-files/types.json),
[guards da fonte](evidence/ownership-files/source-guards.json),
[requests e snapshots](evidence/ownership-files/dispatch.json) e
[qualificação consolidada](evidence/ownership-files/qualification.json)
têm registros separados. O commit final acrescenta somente documentação e
evidência a B, incluindo uma precisão no guia sobre recuperação por link.
Os passes funcionais pertencem a B; igualdade do produto e guards finais
devem ser reconciliados antes do fast-forward de Atlas.

## Inspeção visual e limite da amostra

Foram efetivamente abertos **oito PNGs únicos**: dois diagnósticos do baseline,
as cinco capturas dos casos novos e a prévia Own anterior em 390 px. O root
abriu três; a revisão delegada abriu cinco. Todos os oito originais, sem edição,
ficam nesta branch com caminhos e hashes no
[recibo visual](evidence/ownership-files/visual-review.json).

| Amostra | Observação nos pixels e limite |
| --- | --- |
| Baseline, operação desconhecida | Título de contexto, etapas Validar/Entregar e **Pronto para revisão** coexistem com o aviso de incerteza. O parágrafo incorreto do recibo está fora do quadro. |
| Baseline, bloqueio sem catálogo | Título genérico e **Contexto a entregar** aparecem na recuperação. O parágrafo incorreto do recibo também está fora do quadro. |
| Prévia corrigida, 390 claro | Título e etapas de arquivos locais ficam legíveis na largura disponível. O caminho quebra linha. Publicação e entrega continuam não verificadas. Esse cenário anterior tem `files=[]`, sem prova de conteúdos nativos. |
| Revisão e recibo reaberto, 1440 claro | Entrada, título, etapas, prompt de Ownership e primeiro arquivo estão visíveis. Depois da gravação, o resumo mostra confirmação e três etapas preenchidas. Conteúdos individuais, segundo arquivo e recibo reaberto ficam fora do enquadramento; suas provas são as asserções do teste. |
| Operação desconhecida pela Atividade, 1440 claro | A lista, o aviso e o resumo mantêm a incerteza. O parágrafo do recibo está fora do quadro; não se atribui a ele o texto visualmente observado no aviso. |
| Operação reconciliada, 1440 claro | O recibo completo mostra materialização separada de Git, a identidade original e os dois caminhos. O limite de fixture está visível. A igualdade da intenção é prova do teste. |
| Bloqueio sem catálogo, 1440 claro | Recibo completo com não confirmação, identidade e botão com aparência desabilitada. Título e etapas estão acima do quadro. A ausência de execução é prova do teste; a geometria não foi coletada. |

| Registro | Imagem preservada |
| --- | --- |
| Prévia de arquivos locais em 390 px | [Abrir PNG](evidence/ownership-files/screenshots/ownership-preview-390-after.png) |
| Operação desconhecida antes e depois | [Baseline](evidence/ownership-files/screenshots/ownership-unknown-before.png) · [Corrigida](evidence/ownership-files/screenshots/ownership-unknown-receipt-after.png) |
| Recibo reconciliado completo | [Abrir PNG](evidence/ownership-files/screenshots/ownership-reconciled-same-operation-after.png) |
| Bloqueio antes e depois | [Baseline](evidence/ownership-files/screenshots/ownership-blocked-before.png) · [Corrigido](evidence/ownership-files/screenshots/ownership-blocked-recovery-after.png) |

Não foi identificado novo defeito material nos enquadramentos inspecionados.
A pendência específica de nomenclatura Own fica corrigida nesta fonte; isso
não declara a UX integralmente resolvida. O nome histórico de um PNG conserva
`publication`, embora seus pixels já sejam do produto B. Não houve aceite
por diferença de pixels ou aprovação estética; **Visual NOT_ACCEPTED** permanece.

## Gravação nativa isolada

O [run 47271381542](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47271381542)
executou o teste existente `atlas-host-publication.test.ts` no snapshot
`f2ae1430840fbacb8d45c874e7ea5d0844cccfcc`, filho de B. Resultado:
**um teste aprovado, zero falhas, 30 asserções**, em Ubuntu 24.04. O
[recibo nativo](evidence/ownership-files/native-backend.json) identifica
checkout, request, logs e limitações. O teste não foi modificado nesta rodada.

O percurso usa um checkout Git temporário, dados Atlas temporários e produtor
nativo real sobre um corpus sintético isolado. Prepara pelo menos cinco
arquivos, executa a intenção de gravação local e compara os bytes de cada
arquivo com a prévia revisada. A leitura nativa posterior conserva revisão,
referências e conteúdo. O HEAD Git permanece igual, e serviços de sessão são
proibidos pelo teste.

Depois, o teste altera um arquivo, reabre o host sem permitir nova leitura da
fonte nativa e reconcilia a mesma operação. O recibo histórico é preservado,
sem repetir a gravação nem sobrescrever a edição posterior. O diário conserva
uma única operação. Isso comprova materialização nativa e reabertura segura
no backend; não integra essa escrita aos cliques de browser com fixture.

O controle Omni emitido pelo job foi **PASS**, ligado ao nonce daquela execução,
com um teste declarado, nove spawns reais e zero delegações. O nonce foi
redigido nos logs laterais. Não houve artefato ZIP nesse gate; os hashes desses
logs são registrados como sidecars, sem fingir pertencimento a um ZIP. O
resultado não comprova publicação Git, entrega a agente, dados ao vivo,
autoridade ratificada por pessoa ou aceite de uso.

## Proveniência e limites permanentes

| Classe | Comprovado nesta rodada | Limite |
| --- | --- | --- |
| Fixture sintética de UI | Três falhas no baseline; 24 casos sintéticos aprovados em B, incluindo os três novos. | Arquivos e estados dos recibos são respostas declaradas. Nenhuma gravação nativa, publicação ou entrega é inferida desse lane. |
| Corpus nativo isolado de leitura | Um caso aprovado sobre 11 fontes derivadas; 14 capturas declaradas. | `productionStore=false`, `ownReadManifest=null`; publicação não verificada e entrega não comprovada. |
| Backend nativo isolado | Um teste com gravação real de arquivos temporários, comparação de bytes, leitura nativa posterior e preservação de uma edição depois da gravação. | Corpus sintético temporário; não integra os cliques da UI, nem usa o Desktop instalado ou dados de produção. |
| Acervo arquivado | Nenhum novo replay. | Resultados históricos conservam seus recibos; não qualificam B automaticamente. |
| Dados Atlas ao vivo | Nenhuma nova leitura. | GitHub atual comprova código e CI. A tentativa local retornou `ERR_CONNECTION_REFUSED`. |
| Uso humano | Nenhuma sessão: **0/5 / NOT_GRANTED**. | Capturas e testes não substituem uso no ambiente dos participantes nem aceite visual. |

Memória conserva **agente → memória do projeto ou memória por tarefa**. O
diário de entregas permanece em Atividade. Genesis, Fatos e Ownership conservam
as identidades de origem; não se converte uma leitura, arquivo localizado ou
resposta de fixture em autoridade, publicação ou entrega.

Não houve novo replay do acervo arquivado, leitura de Atlas ao vivo ou sessão
humana. Consultas atuais ao GitHub comprovam código e execução de CI; não são
dados Atlas ao vivo. O teste de backend nativo em diretórios temporários é
separado tanto do corpus nativo de leitura quanto da UI com respostas de
fixture. Nenhuma dessas provas demonstra a jornada na instância instalada.

O refinamento visual continua pendente. Inspeção de imagens por agentes e
assertivas automatizadas não equivalem a aceite estético, uso humano,
auditoria completa de teclado ou tecnologia assistiva. Não houve merge em
`dev`, release, deploy, force-push, uso de Desktop Commander, teste ou build
local, nem alteração de performance.
