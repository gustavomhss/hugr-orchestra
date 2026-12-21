# Atlas — adjudicação independente de P04/P05 e consolidação

**Revisor:** `/root/audit_plan`. Continuação finita do estudo `atlas-usage-20261205-r1`, run `47581571283`, attempt `1`, instrumento/checkout `8b033eb20f8588e7146e067b9a9070eeef4fec73`. Produto aceito declarado congelado em `016c813d989599aed0c8b3788b795072be6db878`. Revisão dos artefatos originais, sem contato com participantes, testes novos ou alteração dos critérios.

## Quatro novas tentativas

| Participante / ordem | Tarefa | Objeto previsto | Evidência pública antes do finish | Tempo CI original | Resultado |
| --- | --- | --- | --- | --- | --- |
| P04 · 1ª | T2 | AtlasOwnershipDocument, v2/ownership-document.tsx | Importações/usos e corpo do componente; adaptador/workspace | 214.243,40864000004 ms | **success** |
| P04 · 2ª | T1 | packages/server/src/handlers/atlas.ts | Corpo do handler, operações e contexto do projeto | 169.661,71475899988 ms | **success** |
| P05 · 1ª | T1 | packages/server/src/handlers/atlas.ts | Corpo do handler, operações e contexto do projeto | 127.371,78567700007 ms | **success** |
| P05 · 2ª | T2 | AtlasOwnershipDocument, v2/ownership-document.tsx | Associação da seção com origem declarada e fonte do componente; adaptador | 219.943,65752300003 ms | **success** |

Os quatro registros são `submitted`, mas o sucesso foi adjudicado separadamente: identidade correta, fonte efetivamente vista e ligação exigida, ausência de orientação e recepção no CI em até 240.000 ms. Nenhuma duração foi descontada.

## P04 — comprovação e teclado

**T2:** a observação 11, aos 147,275 s, expõe a sequência de importações/usos `chapter-route → atlas → AtlasWorkspace → AtlasWorkspaceContent → AtlasOwnershipDocument`, com referências de origem. A observação 12, aos 159,331 s, contém o corpo de `AtlasOwnershipDocument`, incluindo a composição do artigo do documento. As observações 8 e 13 acrescentam o adaptador e a obtenção do documento. Tudo precede a resposta do comando 14 em 214,243 s. Não foi exigido gerador do backend ou prova de bytes em execução.

**T1:** a observação 23, aos 113,502 s, contém `AtlasHandler = HttpApiBuilder.group(Api, "server.atlas", ...)`, operações como `atlas.snapshot`/`atlas.own` e o helper que obtém `Location.Service`, usa os diretórios do projeto e abre Atlas. A resposta do comando 25 chegou em 169,662 s.

O percurso contém ativações por Enter em alvos semânticos e uma sequência real sem alvo: Tab levou a **Fechar** (observação 21), outro Tab a **Ler arquivo atual** (22), e Enter abriu a fonte (23). Isso sustenta a operação desses controles por teclado. As ativações direcionadas também reposicionam foco; não são prova de que toda a navegação foi percorrida apenas por Tab, nem ensaio de leitor de tela ou conformidade WCAG.

**Classificação corrigida por evidência adicional:** em T2, o comando 8 ativou **Ler arquivo atual**; a observação 8 mantém `sourcePath=packages/app-shell/src/orchestra/chapters/atlas/v2/model.ts` e registra `focus: null`. O comando 9 enviou Escape sem alvo, e a observação 9 conserva a mesma fonte aberta e o foco nulo. O comando 10 enviou Enter ao botão **Fechar** e fechou a fonte. O painel `aside.atw-inspector` de `workspace.tsx`, na fonte avaliada `8b033eb20f8588e7146e067b9a9070eeef4fec73`, possui `onKeyDown` que chama `closePanel()` em Escape. Assim, Escape não fechar é um sintoma compatível da perda de foco fora do painel após a remoção do botão. A classificação anterior como expectativa sem contrato de fechamento estava incorreta; a interação era com o painel de fonte, e o contrato já existia. O [diagnóstico do leitor de fonte](sandbox:/workspace/scratch/c7aa8aa9d694/atlas-implementation/notes/usability-source-reader-focus-P04.md) e as referências aos comandos/observações 8–10 no JSON acompanham esta correção. Não foi identificado um requisito de novo handler; trata-se do mesmo problema de continuidade de foco.

**Defeito de produto confirmado:** ao ativar **Ler arquivo atual** em T1, o botão focado é desmontado e não há transferência para um controle ou conteúdo do leitor; as observações 23 e 24 permanecem com foco nulo. O [diagnóstico do leitor de fonte](sandbox:/workspace/scratch/c7aa8aa9d694/atlas-implementation/notes/usability-source-reader-focus-P04.md) confirma o problema no trace e no código; a sequência de T2 acima apresenta uma manifestação adicional compatível, com Escape fora do painel. A fonte ter carregado e a tarefa ter sido concluída não eliminam essa perda de foco.

## P05 — comprovação e interpretação da conclusão T2

**T1:** as observações 10/11 contêm o handler HTTP. Na 11, aos 110,574 s, estão o grupo `server.atlas`, os handlers e o vínculo ao projeto via `Location.Service`/`Atlas.open`. O finish do comando 12 chegou em 127,372 s. O participante distinguiu fonte atual, revisão registrada e implementação downstream, sem alegar execução dinâmica.

**T2:** P05 abriu **Responsibilities** e **Code for this Atlas view** nos comandos 14/15. A observação 17, aos 57,991 s, identifica explicitamente o renderer `AtlasOwnershipDocument` e o caminho v2; declara que os vínculos vêm dos arquivos atuais do projeto. As observações 19 e 20 contêm o corpo do renderer; a 20, aos 93,744 s, mostra o artigo do documento, `props.document`, resumo, regras, gotchas e advisory. A observação 22 contém o adaptador e os campos correspondentes. Essa é a associação com origem declarada mais inspeção do componente requerida pelo contrato original.

Depois, P05 encontrou `createOwn`/`composeOwn` em `modules/atlas/packages/retrieval/src/own.ts`, cujo corpo aparece na observação 27. Deu destaque a esse composer no início da resposta final, mas **também identificou explicitamente o renderer esperado e descreveu a evidência que havia visto**, dentro do mesmo finish recebido em 219,944 s. O conteúdo completo satisfaz o alvo frontend original. Não acrescentei um requisito de que ele seja o único objeto citado ou o “alvo principal” da redação.

A conclusão adicional sobre o composer fica qualificada: P05 confrontou os campos da saída com o adaptador, mas declarou que não inspecionou todos os elos da chamada entre servidor e composer. Não transformar essa correspondência em prova de cadeia runtime completa; ela tampouco é necessária para o sucesso de T2. O desvio para geração/backend reforça a ambiguidade já registrada nas primeiras tentativas sobre o verbo “monta”.

## Isolamento, intervenções e qualidade dos registros

Os bindings de P04/P05 registram o manifesto `4428c6df6010d272e3ace32e43b0b4b65eec8b75414040c763728705b36d5527`, backend separado (`42249`/`38475`), 1440×900, tema claro; P04 em pt-BR e P05 em inglês. Os contextos 2, 3 e 4 têm IDs distintos nos traces originais; os STARTs retornam à entrada neutra, com foco nulo, sem seleção ou busca anterior. A correção do instrumento tem revisão e run próprios, preservados separadamente da primeira execução.

Cada sessão tem dois `task-start` e dois `task-submitted`. Não há `command-error`, `control-read-error`, timeout, erro de observação, arquivo privado `-full` ou page error nesses dois acervos. Lifecycle não registra falha primária, de cleanup ou de log. Isso certifica a integridade observada destas coletas; não prova universalmente ausência de defeitos do instrumento.

Segundo a coordenação, houve somente ADMIT operacional, depois de READY e antes do primeiro START, sem orientação de navegação/solução. Essa declaração, junto aos registros de UI, sustenta `unaided=true`; o CI isolado não contém toda a conversa externa. Nenhum participante recebeu mensagem deste revisor.

## Consolidação das dez primeiras tentativas

| Participante | T1 — resultado e tempo | T2 — resultado e tempo |
| --- | --- | --- |
| P01 | Timeout: corte 240 s; resposta em 254,067 s; alvo CLI/MCP alternativo | Success · 187,230 s |
| P02 | Success · 173,113 s | Timeout: corte 240 s; resposta em 242,963 s |
| P03 | Success · 101,712 s | Success · 213,502 s |
| P04 | Success · 169,662 s | Success · 214,243 s |
| P05 | Success · 127,372 s | Success · 219,944 s |

**T1: 4/5. T2: 4/5. O critério original da rodada por agentes foi atingido.** Cinco agentes, dez primeiras tentativas, denominador preservado. As decisões e os tempos das seis primeiras tentativas foram preservados; a análise forense posterior atualizou somente a classificação dos achados e suas referências. Não há promoção de resposta tardia, substituição de tentativa, dedução de transporte ou novo requisito de backend, bootstrap ou “alvo principal”.

Limites que acompanham esse resultado:

- P01 T1 e P02 T2 conservam os timeouts e as falhas de polling fracionário perto do prazo. Não são atribuíveis causalmente apenas ao produto/participante; não há prova do instante em que seus finishes ficaram disponíveis no GitHub para um contrafactual pontual.
- A continuação de P04/P05 corrigiu o instrumento antes de seus primeiros STARTs. A rodada usa dois runs/revisões de instrumento e dois manifestos; esse histórico não foi homogeneizado ou apagado.
- P01 T1 tem evidência funcional de um handler CLI/MCP, plausível para o enunciado geral, mas diferente do alvo HTTP fixado. Nas cinco T2, houve distinções entre renderização/adaptação e geração. O gate alcançado não elimina essas ambiguidades de compreensão.
- Os cliques de P02 miravam alvos fora da câmera. A interceptação pelo cabeçalho limita a interação semântica/autoscroll da ponte; não prova cartão visível quebrado. Atribuição sustentada no [diagnóstico de navegação](sandbox:/workspace/scratch/c7aa8aa9d694/atlas-implementation/notes/usability-navigation-diagnostic-P01-P02-P03.md).
- Escape em P04/T2 não fechou o painel de fonte depois de **Ler arquivo atual** deixar foco nulo. O painel já tinha contrato de fechamento por Escape; esse resultado é compatível com a perda de foco fora do painel, e a classificação anterior como expectativa sem contrato foi corrigida por evidência adicional. Referências e limites estão no [diagnóstico do leitor](sandbox:/workspace/scratch/c7aa8aa9d694/atlas-implementation/notes/usability-source-reader-focus-P04.md) e nos comandos/observações 8–10 identificados no JSON.
- Os defeitos de produto confirmados são a releitura/desmontagem da seção ao abrir/fechar a fonte, com perda do elemento de origem, e a perda de foco ao ativar **Ler arquivo atual**. O critério de tarefas atingido não declara essas correções concluídas.
- São agentes operando uma UI viva por transporte remoto, com tempo de raciocínio/ferramenta/transporte incluído. O resultado não é uma nota percentual universal de usabilidade, ensaio humano ou auditoria completa de acessibilidade. Performance previamente encerrada não foi reaberta.

O JSON correspondente contém a grade das quatro tentativas, referências/hashes das provas públicas, links para as adjudicações anteriores e o tally consolidado das dez. Os manifests ZIP foram conferidos contra GitHub pela coordenação: P04 `1b03d37c383f6f61df997b1142ae68a00e758d283646191c2474cdef0d85dc3c`; P05 `b4368a3ea79037070f7f44c963665ca5c096d3ab79135079cc0d3a827dd709c6`.
