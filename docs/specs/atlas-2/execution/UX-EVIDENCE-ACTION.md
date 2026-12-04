# Atlas 2.0 — da evidência à próxima ação

## Direção e base

Este incremento continua o pedido de fazer a interface funcionar com coerência
antes do acabamento. A base reconciliada de `atlas-ux-redesign` é
[`557a1e89`](https://github.com/gustavomhss/hugr-orchestra/commit/557a1e89a96f6f62232cf2e1d690380507e4783a).
O [PR incremental #1869](https://github.com/gustavomhss/hugr-orchestra/pull/1869)
tem essa branch como base. Os resultados anteriores não são promovidos a
qualificação desta fonte.

**Visual NOT_ACCEPTED. Humanos 0/5, NOT_GRANTED. C05 CLOSED. Performance
CLOSED/NOT_CERTIFIED; meta de 2 s PENDING_ACCEPTANCE.** Nenhum ajuste ou medição
de desempenho, busca histórica de C05, merge em `dev`, release, deploy ou
alteração da instância instalada faz parte deste corte.

O acesso ao Desktop instalado continua sem nova prova. O último acesso
documentado expôs a prévia antiga `http://127.0.0.1:61274/?baseline`, sem vínculo
ao candidato; `http://localhost:3000` respondeu `ERR_CONNECTION_REFUSED` e a
janela Electron não estava exposta. Não houve nova tentativa de acesso nesta
rodada. As frentes independentes abaixo usam o app shell de produção em Linux,
com suas fontes de dados explicitadas.

## Conflitos e comportamento

| Jornada | Conflito confirmado ou limite da observação | Mudança |
| --- | --- | --- |
| Agente → tarefas → buscar checkpoint → abrir → retomar | A busca anunciava tarefas e checkpoints, mas só pesquisava ID e conteúdo do último checkpoint. O termo exclusivo de um registro anterior removia a tarefa dos resultados. | Pesquisa os registros já carregados do agente. O resultado mostra o trecho correspondente e abre esse checkpoint. ID de tarefa mantém a abertura do último registro. Voltar conserva a busca e o foco. A retomada usa evento e sessão selecionados. |
| Checkpoint → Origem | O adaptador fornece `.atlas/members/<agente>/memory/task/`, um localizador de coleção. A ação genérica tratava esse diretório como um arquivo. O baseline comprovou a presença da ação indevida; não executou uma leitura de diretório para afirmar erro do servidor. | Origem inline apresenta agente, tarefa, evento, manifesto, digest de memória, referência e coleção. O caminho é qualificado como localizador; a ação impossível de abrir arquivo foi removida. Não se inventa arquivo, revisão Git ou entrega. |
| Ownership → ação sobre o objeto | A classe legada `.atv-preparation` era ocultada no workspace. Isso escondia também **Preparar publicação** e **Declarar território**. | As ações próprias de Ownership têm uma região visível e responsiva. O contexto permanece na barra global. Preparar publicação usa o objeto Own; não muda escopo, seleção, origem de impacto ou alvo do contexto. |
| Fato preservado → fato relacionado | A relação usava o modelo atual, trocando `factRead` da leitura preservada para a projeção atual. A mesma chave podia exibir outro conteúdo. | A relação conserva o manifesto de origem. Usa fatos já carregados dessa leitura; quando indisponíveis, exibe chave e manifesto com estado explícito. Não substitui pelo conteúdo atual. Voltar/avançar e abertura de fonte preservam essas identidades. |
| Recuperação sem catálogo → Fechar → reabrir → Descartar → novo contexto | Fechar e descartar limpavam apenas parte dos vínculos. A referência de operação desaparecia, enquanto tipo e origem antigos podiam permanecer para uma próxima preparação. | Fechar só oculta a recuperação, mantendo a operação. Descartar remove todos os vínculos da preparação. Depois da volta do catálogo, **Preparar contexto** usa tipo, alvo, agente e leitura atuais. Outros recibos e drafts não são apagados. |
| Preparar prévia → Descartar por teclado | O descarte desmontava o botão focado sem restaurar o controle de origem. | O workspace devolve foco e posição de scroll ao controle de origem. |

A hipótese inicial de **dois alvos de contexto visíveis em Ownership** foi
descartada na revisão do CSS. O bloco duplicado estava no DOM, mas oculto. O
defeito observável era a ausência das ações de publicação e território. A
correção remove o bloco de contexto morto e torna acessíveis as ações próprias;
não redefine implicitamente o alvo de trabalho.

Os registros de Memória sem evento único continuam limitados. Uma correspondência
antiga sem identidade resolvível permanece visível, com a razão e sem abertura
que pudesse selecionar outro checkpoint. O último registro legado conserva
sua leitura anterior. Esses ramos têm revisão estática neste corte; não há nova
fixture específica de ausência/ambiguidade de evento.

O cache de fatos retidos permanece limitado a 200 entradas: o fato selecionado
e até 199 do resultado aberto. Uma chave não retida continua explicitamente
indisponível. Não há busca adicional em stores históricos. A revisão independente
também corrigiu, antes do reteste, a ordem de reinserção de chaves já existentes
para não expulsar um fato recém-retido como se fosse a entrada mais antiga.

## Fontes e cadeia de qualificação

| Fonte | Árvore | Alcance |
| --- | --- | --- |
| `557a1e89a96f6f62232cf2e1d690380507e4783a` | `4b4b6226ebd03084316a10dc4c10b3e29c3eeb69` | Base publicada; produto anterior. |
| `ab6f87c464d0d91849a03dadc180be34ac92a077` | `16c58937c6ed13e0979ac4763fb163364b2b645f` | A: acrescenta somente quatro specs, sete casos. Produto idêntico à base. |
| `3b3662ebc3c4ff71d1d9123bd2c1843ace32e704` | `ec034d7d076fefaf6472be2bb7c1f74ace131090` | B: composição corrigida, guias e adaptação de dois specs existentes. Os quatro specs novos são byte a byte iguais aos de A. |

A árvore A corresponde ao preparo local `39182544e73ed24d0320f40fd4b96f230c0cb341`.
A árvore B corresponde ao preparo `b933481d5bb039b78a16224c492f0169f214f09e`.
Esses SHAs locais não são referências publicadas. Os blobs e a igualdade integral
das árvores foram conferidos na publicação pelo conector GitHub. A branch
incremental foi atualizada por fast-forward com HEAD esperado, sem force-push.
Cada snapshot de CI acrescenta somente `.ci-run.json` à fonte declarada.

## Baseline negativo preservado

O [run 47262031311](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262031311),
snapshot `58e2b53f327fc62057286c3d55669271b541413d`, executou A em Ubuntu 24.04:
**7 executados, 0 passes, 7 falhas; 0 skip, flaky ou retry**. Cleanup aprovado.
O recibo [baseline.json](evidence/context-flow/baseline.json) conserva casos,
mensagens, artefato e vínculos. As falhas não foram apagadas após a correção.

| Caso | Resultado observado |
| --- | --- |
| Relação preservada, conteúdo retido | `factRead` esperado `synthetic-relation-previous-read`, recebido `synthetic-ui-manifest-head`. |
| Relação preservada, conteúdo ausente | A mesma troca indevida de leitura. O cenário não chegou às asserções posteriores. |
| Busca de checkpoint anterior | Linha da tarefa não encontrada após buscar `Aguardar revisão do contrato`. |
| Origem de memória | Uma ação **Abrir fonte** presente, quando nenhuma leitura de arquivo estava identificada. |
| Ações de Ownership | **Preparar publicação** não localizada na árvore acessível. A inspeção do CSS identifica o bloco oculto. |
| Fechar recuperação | `hostOperation` ficou ausente em vez de preservar `synthetic-confirmed-resume`. O restante do percurso não foi executado. |
| Descartar prévia | O botão **Preparar contexto** permaneceu sem foco depois de o painel desaparecer. |

O artefato `15807767690` tem 27.649.515 bytes, SHA-256
`61ce0c303491074c2eacfd7d9299c92d9a2232ac950d8f2f235ba0c9fbdeb009`,
106 entradas ZIP, sete traces e sete PNGs diagnósticos. Os sete manifests estão
**INCOMPLETE**; houve **zero capturas declaradas**. Zero violações geométricas
registradas nesse baseline não constitui aprovação de geometria.
Houve um prepare de fixture e zero execute. Nenhum erro inesperado de navegador
ou endpoint foi registrado. A expiração do artefato é `2026-12-11T03:53:00Z`.

Antes do CI, a revisão do novo spec de Ownership corrigiu o envelope esperado
do request para `{request: input}`. Isso é correção estática do teste, não uma
falha observada no baseline. As asserções de identidade, visibilidade e foco
dos sete casos permaneceram idênticas entre A e B.

## Qualificação da composição corrigida

O [run 47262703348](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262703348)
executou a composição B no snapshot
`2140cfdd12a419d40b5bafa6cd70146ec2c34efe`, em Ubuntu 24.04, Linux x64,
Chromium e bundle de produção: **22/22 passes, admitted=true**, sem falha,
skip, flaky ou retry; 22 tentativas, um worker e cleanup aprovado.
Os sete casos novos são os mesmos que falharam no baseline. Os quinze casos
anteriores foram executados novamente, na mesma seleção e fonte corrigida.

| Gate sobre B | Resultado e vínculo |
| --- | --- |
| Jornadas | [22 passes](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262703348): seis variantes da matriz, quatro Genesis, quatro Coherence, dois de relações entre fatos, dois de Memória, um de Ownership, dois de recuperação e um corpus nativo isolado. |
| Tipos | [47262446212](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262446212), snapshot `469b2c02a9b744397d5d3dd93e29d7496d0fd479`: um teste combinado aprovado, zero falhas, dois filtrados; sete pacotes, incluindo tipos E2E do app. Ubuntu 24.04; cleanup aprovado. Não é build do pacote Desktop. |
| Guards | [47262369906](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262369906): 78 regras, 15 caminhos alterados, zero findings gate/warn e zero erros, contra `atlas-ux-redesign@557a1e89`. Ubuntu 26.04. |
| Own guard | [47262369901](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262369901): **no-op explícito**, sem caminho Own ancorado alterado; build e contrato não executados. Não qualifica exportação ou snapshot Own. |

O recibo [journeys.json](evidence/context-flow/journeys.json) registra os casos,
requests, manifests, ambiente e arquivos de prova. O artefato `15806618802`
tem 171.029.192 bytes, 981 entradas ZIP e SHA-256
`9e914448dc4dd08af3aa0a1ad738d385d29c48887f341831bbccb6d80692e73f`.
A expiração informada é `2026-12-11T04:00:38Z`.
As **308 capturas declaradas tiveram seus hashes conferidos**: 299 da seleção
anterior e nove dos casos novos. Isso não significa inspeção visual de todas.
Os 17 manifests sintéticos estão **COMPLETED**; os quatro recibos Genesis
e o manifest do corpus nativo conservam suas próprias origens.

Há um erro de console esperado, `Atlas investigation label update refused conflict`,
com ocorrência conferida; zero erros inesperados, endpoints inesperados ou
violações geométricas registradas. O conjunto tem 11 prepares e um execute de
fixture, pertencente ao cenário anterior de sessão, com `start=false`.
Os sete casos novos têm **zero execute**. A prévia Own retorna `files=[]`:
comprova a ação, o alvo e a prévia, não exportação nativa, gravação, publicação
ou entrega. Nenhuma linha positiva de controle Omni foi emitida no lane
Playwright. Tipos teve veredito correspondente ao nonce, **not applicable**,
com zero spawn; nenhum desses resultados certifica delegação.

Os [tipos e guards](evidence/context-flow/types.json),
[snapshots e requests](evidence/context-flow/dispatch.json) e a
[qualificação consolidada](evidence/context-flow/qualification.json) são
registros separados. O commit final desta rodada acrescenta somente documentação
e evidência a B. Os passes funcionais pertencem a B; a igualdade do produto e
os guards do commit final devem ser reconciliados antes do fast-forward de Atlas.

## Inspeção visual e pendência encontrada

Foram realmente abertos **12 PNGs únicos**: dois diagnósticos do baseline e
dez capturas da composição corrigida, cobrindo as nove novas e uma amostra
de origem de Memória em tema escuro. O root inspecionou oito; a revisão delegada
de Memória abriu quatro. O [recibo visual](evidence/context-flow/visual-review.json)
registra quem abriu cada imagem, caminho no artefato, bytes, hash, observação
e limite. Cinco PNGs originais ficam também nesta branch, sem edição.

| Amostra | Observação |
| --- | --- |
| Ownership antes/depois, 390 claro | A região antes oculta agora mostra **Preparar publicação** e **Declarar território**, com largura disponível. O caminho completo aparece acima do seletor; o select nativo ainda corta seu valor longo. |
| Origem de Memória antes/depois, 390 claro, e amostra escura | Os sete campos e a nota de coleção estão legíveis. A referência longa quebra linha. O disclosure deixou de oferecer abertura de diretório como arquivo. |
| Busca de Memória, 1440 claro | A linha mostra a lição que corresponde à consulta. O detalhe do checkpoint anterior mostra **Aguardar revisão do contrato**, com histórico fechado. |
| Relações de Fatos, 1440 claro | O conteúdo preservado fica no painel **Fatos**; o caso indisponível mostra aviso, chave e manifesto completos, sem substituição pelo fato atual. |
| Recuperação e descarte, 1440/390 claro | A nova preparação descreve o contexto atual e o agente. Depois do descarte, o botão de origem tem contorno de foco visível. A prova de foco e scroll vem das asserções anteriores à captura. |
| Prévia de publicação Own, 390 claro | Corpo e alvo estão legíveis, mas título e etapas ainda usam nomenclatura genérica de contexto/entrega. Pendência semântica aberta abaixo. |

| Comparação preservada | Baseline diagnóstico | Composição corrigida |
| --- | --- | --- |
| Ações de Ownership | [Antes](evidence/context-flow/screenshots/ownership-actions-before.png) | [Depois](evidence/context-flow/screenshots/ownership-actions-after.png) |
| Origem de Memória | [Antes](evidence/context-flow/screenshots/memory-origin-before.png) | [Depois](evidence/context-flow/screenshots/memory-origin-after.png) |

**Pendência OPEN — nomenclatura da publicação Own.** A
[captura da prévia](evidence/context-flow/screenshots/ownership-publication-preview.png)
mostra o título **Preparação de contexto** e a etapa **Entregar**, apesar de
o corpo descrever arquivos locais. `workspace.tsx` escolhe o título genérico
quando a preparação está aberta; `host-preparation.tsx` usa as três etapas
genéricas sem distingui-las por `ownership()`. A revisão estática confirma
que descrição, botão **Gravar arquivos revisados** e intent de destino
`worktree` são próprios de Own. O teste confirmou `kind=ownership` e seu alvo,
sem executar a gravação. A correção funcional não resolve essa inconsistência
de significado. O próximo ajuste deve alinhar título e etapas ao tipo de
operação, distinguindo materialização local, publicação e entrega, com seus
recibos preservados. Não se declara a UX integralmente resolvida.

**Acompanhamento posterior:** a [rodada de arquivos locais de Ownership](UX-OWNERSHIP-FILES.md)
corrige essa nomenclatura na fonte `96897fba`, com baseline negativo e reteste
próprios. Ela também corrige a confirmação falsa nos recibos desconhecido e
bloqueado sem motivo. O registro acima conserva a observação histórica desta
rodada; o aceite visual e humano permanece pendente.

Os helpers podem reenquadrar títulos ou disclosures antes de capturar. Os pixels
não comprovam a transição, o evento, a sessão, requests ou navegação de histórico;
essas provas pertencem aos testes. Não houve aceite por diferença de pixels,
medição de contraste, auditoria completa de teclado ou tecnologia assistiva,
nem avaliação estética humana. **Visual NOT_ACCEPTED** permanece.

## Proveniência e limites

| Classe de evidência | Comprovado nesta rodada | Limite |
| --- | --- | --- |
| Fixture sintética | Sete falhas no baseline; 21 casos sintéticos aprovados na composição, incluindo os sete novos. | As respostas de API e as identidades são declaradas pela fixture. `state=delivered` na recuperação é uma precondição sintética; não resulta de uma entrega executada. |
| Corpus nativo isolado | Um caso aprovado sobre 11 fontes derivadas; 14 capturas declaradas. | `productionStore=false`, `ownReadManifest=null`; publicação não verificada e entrega a agente não comprovada. |
| Acervo arquivado | Nenhum novo replay. | Os resultados históricos permanecem nos seus recibos anteriores; não qualificam B automaticamente. |
| Dados Atlas ao vivo | Nenhuma nova leitura. | Metadados e logs atuais do GitHub comprovam código e CI, não dados Atlas ao vivo. |
| Uso humano | Nenhuma sessão: **0/5 / NOT_GRANTED**. | Nenhum resultado técnico ou captura substitui uso no ambiente dos participantes ou aceite visual. |

Nenhum novo replay do acervo arquivado, acesso Atlas ao vivo ou sessão humana
foi realizado. Consultas atuais ao GitHub comprovam fonte e execução do CI,
sem constituir dados ao vivo do Atlas. O diário de entregas permanece em Atividade;
Memória conserva **agente → projeto/tarefa**. As origens de Genesis, Fatos e
Ownership não são fundidas nem promovidas a autorização, publicação ou entrega.

Os recibos usam caminhos e hashes dos membros reais dos artefatos. Os quatro
JSONs Genesis são attachments inline decodificados do relatório runtime,
identificados como derivados; não são membros separados do ZIP. Logs obtidos
pela API de jobs são sidecars separados, não membros ZIP. Nenhum build ou teste
local foi executado, e nenhum servidor ou Desktop instalado foi iniciado,
reiniciado ou substituído.
