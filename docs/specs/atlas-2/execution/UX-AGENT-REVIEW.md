# Atlas — avaliação independente com cinco perfis

**Rodada concluída: 5/5 agentes, com achados.** O responsável substituiu explicitamente a exigência de cinco pessoas por cinco agentes distintos. A revisão vigente é **AT2-UX-FIND-R2**; a coleta humana anterior permanece histórica e deixa de ser um bloqueio ativo desta rodada. O aceite visual do responsável continua **USER_REJECTED / OPEN** e o aceite global **NOT_GRANTED**.

Data: **04/12/2026**, America/Sao_Paulo. Interface integrada pelo [PR #1879](https://github.com/gustavomhss/hugr-orchestra/pull/1879), merge `6cdc9b1ed5c7d3a391fd31c2ae5e95ed528e9b34`, fonte de produto `e3b0050a2fa32ab67408840557eb6129f59c5253`.

## Galeria entregue

[**Atlas-Galeria.html — 57 capturas originais**](https://chatgpt.com/library?file_id=libfile_fde3_f-765915435b8c8191a69879327ce4fd0e_3a07899f8a4481918837fffaac5a42fc&account_id=personal)

A galeria permite filtrar área, tamanho e tema, ampliar uma imagem, navegar pela seleção e exibir o PNG em 100%. Os identificadores **G01–G57** ligam os comentários às imagens. O arquivo incorpora os PNGs, sem chamadas externas para buscar imagens. O [manifesto](evidence/ux-agent-review/gallery-manifest.json) identifica origem, dimensões e hashes; o acesso ao arquivo entregue usa a conta do responsável. Os runs e caminhos internos dos artefatos GitHub também estão identificados.

São **56 capturas do bundle de produção com dados de teste declarados**, vinculadas ao run `47445903619`, e **uma captura de host nativo isolado**, G57, do run `47444152487`. G57 pertence à fonte `02b894…`, anterior à única correção posterior de CSS móvel; seu enquadramento desktop permanece dentro do escopo de reutilização já documentado. A galeria preserva os bytes originais e não representa dados ao vivo do Desktop do usuário.

## Método e perfis

Cada avaliação começou em um agente novo, sem histórico herdado, com perfil e contexto diferentes. Todos receberam o mesmo [briefing](evidence/ux-agent-review/REVIEW-BRIEF.md), um índice neutro e as imagens, sem implementação, testes, logs, resultados de CI ou pareceres anteriores. G02 foi a primeira imagem; cada agente registrou sua impressão inicial antes das demais. Os relatórios individuais permanecem integrais, com seus próprios vereditos e limites.

Os agentes declararam **120 aberturas de imagem**, cobrindo **43 das 57 imagens distintas**. Essas contagens registram a amostra inspecionada; não significam que cada agente examinou as 57. O conjunto produziu **36 achados individuais**, com sobreposição: dez de severidade alta, 23 média e três baixa. Não são 36 defeitos únicos. As notas abaixo são julgamentos dos perfis sobre as capturas, sem estimativa de satisfação ou sucesso humano.

| Perfil | Imagens | Achados | Orientação /5 | Encontrabilidade /5 | Ações /5 | Hierarquia /5 | Legibilidade /5 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [P01 — Negócio / operações](evidence/ux-agent-review/profiles/P01.md) | 19 | 7 | 4 | 2 | 3 | 4 | 4 |
| [P02 — Desenvolvimento](evidence/ux-agent-review/profiles/P02.md) | 21 | 7 | 4 | 2 | 3 | 3 | 4 |
| [P03 — Liderança técnica](evidence/ux-agent-review/profiles/P03.md) | 25 | 6 | 4 | 2 | 3 | 4 | 3 |
| [P04 — Legibilidade / teclado](evidence/ux-agent-review/profiles/P04.md) | 32 | 8 | 3 | 3 | 3 | 4 | 3 |
| [P05 — Internacional / inglês](evidence/ux-agent-review/profiles/P05.md) | 23 | 8 | 3 | 2 | 3 | 4 | 4 |

O [registro estruturado](evidence/ux-agent-review/evaluation.json) conserva agentes, perfis, imagens abertas, resultados por tarefa e hashes dos dez arquivos individuais.

## Duas tarefas: o que esta rodada demonstrou

T1 pede localizar a implementação que atende às chamadas do Atlas no projeto e sustentar a escolha com evidência. T2 parte da tela de Responsabilidades e pede sua implementação e o vínculo ao código. Os cinco agentes receberam os enunciados sem caminhos, nomes de símbolos ou gabarito.

**Os dez pareceres de tarefa resultaram em `NOT_VERIFIABLE_FROM_STATIC_SAMPLE`.** Os estados visíveis mostram candidatos, buscas, relações e registros de capítulos, mas não a resposta completa dos dois percursos. Os agentes distinguiram o arquivo analisado do código que monta a tela e não trataram nomes parecidos como prova.

Este resultado é uma limitação da evidência disponível para a revisão. Não demonstra inexistência da capacidade no produto nem uma taxa de falha em uso real. Não houve navegação ao vivo, clique, digitação, tempo de tarefa ou ensaio de teclado observado pelos avaliadores. Os campos de tempo, sucesso interativo e taxa permanecem `null`; o antigo limiar humano de 4/5 em 240 segundos não foi transformado em votação entre agentes.

A meta técnica permanece aplicada aos cinco agentes: pelo menos quatro devem
demonstrar individualmente objeto e evidência corretos por tarefa em até 240 s,
sem orientação. A conclusão dos pareceres estáticos não satisfaz essa meta;
o resultado interativo permanece sem comprovação.

## Achados consolidados e direção de trabalho

### 1. Finalidade precisa descrever a função do objeto

P01, P02, P03 e P05 destacaram G07/G08: a descrição de `atlas-route.ts` e o campo **Finalidade** mostram “A fonte deste fato não registra autoridade”. O conteúdo fala da evidência, sem explicar o papel funcional do arquivo. Um estreante passa a depender do nome para escolher um candidato.

**Encaminhamento:** rastrear primeiro a origem do texto nesse cenário — fixture, seleção de conteúdo ou implementação. A captura comprova o resultado exibido, sem estabelecer a causa. Se não houver finalidade registrada, preservar essa ausência com linguagem própria e manter a ressalva de autoridade no contexto da evidência. Fontes: P01-F01, P02-F01, P03-F01, P05-F01.

### 2. A ligação da seção ao seu montador exige evidência específica

Os cinco perfis não conseguiram comprovar T1/T2. G16 identifica o objeto do documento; G50 exibe a ligação de capítulos, e G51/G52 oferecem referências amplas. Os recortes não fecham a cadeia até a implementação específica da seção.

**Encaminhamento:** demonstrar o percurso real e o destino da ligação antes de classificar a observação como funcionalidade ausente. Se o vínculo já existir, ampliar a evidência publicada; se faltar, apresentar uma ação contextual que distinga **código desta seção** de **objeto analisado**. Fontes: tarefas T1/T2 de todos os perfis; P01-F02, P02-F02, P03-F02, P05-F02.

### 3. O verbo da ação deve anunciar a etapa seguinte

Em Memória, o texto anuncia uma prévia, enquanto os botões dizem **Retomar deste checkpoint / Iniciar com memória atual** ou **Resume from this checkpoint**. P01, P02, P03 e P05 registraram a ambiguidade entre preparar e começar a executar. Em G47, todos os perfis questionaram o motivo recolhido junto à ação destacada de criar uma sessão após resultado não confirmado.

**Encaminhamento:** conferir o efeito real dos handlers e alinhar o rótulo à próxima etapa. Resumir motivo e recuperação junto à ação quando a operação não é confirmada. A leitura de capturas não demonstra execução duplicada ou falha de autorização. Fontes: P01-F05/F07, P02-F06/F07, P03-F03/F05, P04-F04, P05-F04/F07.

### 4. A confirmação precisa reunir destino e efeito

P01, P02, P04 e P05 relatam esforço para conciliar projeto, objeto lido, escopo e alvo. G45 torna o botão acessível, mas não mostra os nomes dos arquivos junto à decisão; G42 apresenta a lista em outra região. A explicação de descarte em G57 foi considerada útil.

**Encaminhamento:** avaliar um resumo compacto de projeto, alvo, quantidade de arquivos e substituições junto à confirmação, conservando lista e diferenças acessíveis. O achado não prova ausência da lista nem troca incorreta de alvo. Fontes: P01-F03/F06, P02-F05, P04-F01, P05-F05.

### 5. A leitura de evidências perde espaço para metadados

P02, P03 e P04 apontam cartões recortados, gaveta de fonte estreita, caminhos quebrados e qualificadores pequenos. Em G14, a identidade ocupa a maior parte do quadro antes do código. Nas telas estreitas, os resumos e controles ainda podem colocar a primeira evidência perto ou abaixo da dobra.

**Encaminhamento:** dar prioridade ao nome distinguível e ao trecho relevante, manter metadados completos acessíveis e permitir leitura ampla. A rodada não mediu contraste, reflow, tecnologia assistiva ou percurso de foco; os contornos visíveis não substituem essas verificações. Fontes: P02-F03/F04, P03-F06, P04-F02/F03/F05/F07/F08.

### 6. Estado filtrado, cobertura e idioma precisam de contexto

P04 identifica em G29 a tensão entre **2 filtros ativos** e **Nada registrado ainda**, embora o texto menor explique a ausência de correspondências. P03 pede que **cobertura parcial** qualifique os totais de impacto. P05 observa conteúdo em português dentro das telas em inglês e uma entrada pouco evidente para Atividade.

**Encaminhamento:** nomear o vazio como resultado dos filtros, explicitar a limitação principal da cobertura e distinguir idioma da interface do idioma original de memória/evidência. Conteúdo autoral preservado em português não foi automaticamente classificado como erro de tradução. G53–G56 provam estados em inglês, sem comprovar idioma padrão, troca ou persistência. Fontes: P04-F06, P03-F04, P05-F03/F06/F08.

## Pontos que os perfis reconheceram

A entrada por objetivos comunica a proposta do Atlas. Títulos e agrupamentos têm consistência. Os pareceres valorizam as distinções entre responsabilidade e permissão, estado da fonte e prova, solicitação e conclusão, checkpoint e execução, gravação local e publicação. G57 torna explícito que o descarte da prévia mantém os arquivos já gravados. Esses acertos devem ser preservados durante os ajustes.

## Estado após a avaliação

- **Cinco revisões por agentes: concluídas, com achados.** A exigência anterior de cinco pessoas foi substituída por instrução do responsável.
- **Histórico humano: 0 sessões**, mantido como histórico, sem bloquear o encerramento da revisão por agentes.
- **T1/T2 interativas e tempos:** não demonstrados por esta rodada estática; resultados não promovidos a aprovação.
- **Aceite visual do responsável: USER_REJECTED / OPEN.** A galeria foi entregue para sua verificação.
- **Aceite global: NOT_GRANTED.** A conclusão dos pareceres não concede aceite do responsável.
- **C05 e engenharia de performance:** estados e limites anteriores preservados; nenhuma medição adicional ou validação do Desktop instalado foi produzida.

Os achados acima ficam registrados como trabalho de UX a avaliar e priorizar; esta publicação documental preserva a versão das telas entregue ao responsável.
