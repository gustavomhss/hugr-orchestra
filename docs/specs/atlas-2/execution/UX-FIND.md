# AT2-UX-FIND — resultado vigente e histórico

## Estado vigente — rodada viva por agentes, 2026-12-05

A [rodada `atlas-usage-20261205-r1`](UX-USABILITY-LIVE.md) concluiu e adjudicou as
**dez primeiras tentativas de cinco agentes novos: T1 = 4/5 e T2 = 4/5**.
Foi atingida a meta original de objeto e evidência corretos em até 240 segundos,
sem orientação, separadamente por tarefa. Os dois timeouts e as falhas do
instrumento perto de seus prazos permanecem no resultado, sem desconto de tempo
ou inferência de sucesso contrafactual. Consulte o
[recibo estruturado](evidence/ux-usability-live-2026-12-05/qualification.json)
para tempos, alvos, evidências efetivamente vistas, fontes e limites.

Gustavo também concedeu o [aceite visual](OWNER-VISUAL-ACCEPTANCE-2026-12-05.md)
da entrega integrada no PR #1887. Esse aceite e a medida de tarefa têm escopos
próprios. A qualificação das correções de continuidade de leitura/foco está
registrada na rodada viva; o resultado original das tarefas não é reescrito.

A preferência por agentes permanece. Não foi criada nova exigência de sessões
humanas. A amostra usou o produto vivo com backend nativo, bundle de produção e
um store novo de avaliação; não recupera C05 histórico, não certifica performance
ou acessibilidade integral e não concede aceite global a frentes não avaliadas.
As metas e a decisão técnica de C06 abaixo continuam como referência do protocolo.

## Histórico — AT2-UX-FIND-R2, revisão de capturas estáticas

Os estados desta seção pertencem à revisão R2 de capturas, anterior ao aceite
visual e à coleta viva acima. Suas taxas não observadas, pareceres e rejeições
visuais são preservados como histórico; não descrevem o estado vigente.

**AGENT_REVIEW_COMPLETED — 5/5 revisões; COMPLETE_WITH_FINDINGS.**

O usuário determinou a substituição das cinco pessoas por cinco agentes distintos,
cada um com um perfil diferente. Essa instrução adota a revisão R2 quanto ao
método de avaliação. Nesta execução, agentes novos, com contextos independentes,
inspecionaram amostras de capturas estáticas: trata-se da adaptação operacional ao
material disponível, sem atribuir ao usuário aprovação das tarefas T1/T2 ou
alteração de suas metas técnicas.

A [síntese](UX-AGENT-REVIEW.md), o
[registro da rodada](evidence/ux-agent-review/evaluation.json) e o
[manifesto da galeria](evidence/ux-agent-review/gallery-manifest.json)
conservam evidência, amostras e achados. A galeria contém 57 PNGs originais; isso
não significa que cada avaliador tenha aberto todos eles.

| Perfil | Foco | Imagens inspecionadas | Relatório | Registro |
| --- | --- | --- | --- | --- |
| P01 | Negócio | 19 | [P01.md](evidence/ux-agent-review/profiles/P01.md) | [P01.json](evidence/ux-agent-review/profiles/P01.json) |
| P02 | Desenvolvimento | 21 | [P02.md](evidence/ux-agent-review/profiles/P02.md) | [P02.json](evidence/ux-agent-review/profiles/P02.json) |
| P03 | Liderança técnica | 25 | [P03.md](evidence/ux-agent-review/profiles/P03.md) | [P03.json](evidence/ux-agent-review/profiles/P03.json) |
| P04 | Legibilidade e teclado | 32 | [P04.md](evidence/ux-agent-review/profiles/P04.md) | [P04.json](evidence/ux-agent-review/profiles/P04.json) |
| P05 | Internacional | 23 | [P05.md](evidence/ux-agent-review/profiles/P05.md) | [P05.json](evidence/ux-agent-review/profiles/P05.json) |

Todos os dez resultados individuais de T1/T2 são
**NOT_VERIFIABLE_FROM_STATIC_SAMPLE**. Não houve execução interativa dessas
tarefas nesta rodada; duração, taxa de sucesso e sucesso interativo não foram
medidos. A análise estática de legibilidade/teclado também não estabelece ordem de
foco, operação dos controles ou acessibilidade interativa. Não há aprovação por
voto de quatro entre cinco agentes.

A meta técnica permanece aplicada aos cinco agentes: pelo menos quatro devem
demonstrar individualmente objeto e evidência corretos por tarefa em até 240 s,
sem orientação. A conclusão dos pareceres estáticos não satisfaz essa meta;
o resultado interativo permanece sem comprovação.

A revisão rege o método de avaliação de AT2-UX-FIND, a obrigação correspondente
de AT2-EXP-FIND e AT2-NAR-SCREEN e sua definição em AT2-BASE-UX. Concluir os cinco
pareceres não aprova integralmente esses WPs nem fecha os achados. O aceite visual
de Gustavo permanece **USER_REJECTED / OPEN**; o global, **NOT_GRANTED**.
C05 e performance mantêm suas decisões e limites.

O histórico humano permanece **0/5** e seus registros de sessões permanecem
vazios. A exigência de reunir cinco humanos foi substituída e não é bloqueio ativo.
O corpus nativo, a regra humana original de 4/5 por tarefa em até 240 s e os
recibos originais ficam preservados como histórico e referência técnica; nenhum
desses critérios é declarado cumprido pela inspeção estática. Os JSONs
[acceptance](../acceptance.json), [base-status](base-status.json) e
[campaign-status](campaign-status.json) distinguem a revisão vigente dos
registros anteriores. A origem de cada imagem é a registrada no manifesto,
incluindo os limites explícitos da reutilização da evidência nativa anterior.

## Histórico preservado — protocolo humano AT2-R1 e preparação anterior

Todo o conteúdo abaixo registra o protocolo e os estados anteriores à adoção de
R2, preservados a partir de dev 6cdc9b1ed5c7d3a391fd31c2ae5e95ed528e9b34.
Suas exigências de recrutamento, ambiente humano e cinco sessões não constituem
pendências ativas da rodada por agentes. As referências aos campos do corpus e
às metas descrevem essa fonte histórica; os objetos originais também estão
preservados em protocolHistory nos registros de aceite e de BASE.

---

**Estado: preparação integrada R32 concluída no escopo técnico; coleta humana não iniciada, 0/5 pessoas e ambiente dos participantes não vinculado.** O [registro R31–R32](UX-FIND.preparation-r31.md) e o [resumo R32](evidence/r32-ux-preparation-summary.json) conservam 43 verificações aprovadas, oito PNGs de 1440 × 900 e o estímulo `PASS_FOR_T2_REFERENCE_IMAGE_ONLY`. T1 foi percorrida tecnicamente, mas C01 continua sem declaração de finalidade; a busca por Atlas retornou 5.908 objetos e exigiu 18 avanços de página com gabarito automatizado. Isso não demonstra sucesso humano. AT2-R1, B01–B08, seis objetos, enunciados e metas permanecem. C05 tem zero fatos somente na projeção nova comprovada; o histórico R30 continua `factCount:null`. Nenhuma pessoa participou, nenhum convite foi enviado e nenhum resultado humano foi registrado.

### Escopo da preparação nesta retomada

O gate externo continua sendo **somente as cinco sessões humanas já previstas**.
A conferência do vínculo C06, da projeção C05 e do candidato é preparação técnica
da rodada dentro do trabalho autorizado. Os papéis de coordenação, facilitação e
revisão não ampliam a amostra nem criam uma nova aprovação externa. Este documento
não pede autorização adicional ao usuário e não altera o corpus congelado.

## 1. Contrato, responsáveis e resultado esperado

As fontes normativas são [PLAN §18](../PLAN.md), [CONTRACTS — Encontrabilidade](../CONTRACTS.md), o gate `AT2-UX-FIND` em [acceptance.json](../acceptance.json) e `findabilityProtocol` em [base-status.json](base-status.json). A revisão contratual é **AT2-R1**, commit `5feb6851cada9e1a763cb6cb4c71c99bd8339391`. O protocolo de BASE foi incorporado no commit `63a39556ca5d54dc5a0f881853eb26b4d54dbc9f` e permanece com estado `ACCEPTED_PROTOCOL`; a avaliação humana permanece pendente.

| Item fixado        | Regra                                                                                                                |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Participantes      | Cinco pessoas que não conheçam os caminhos escolhidos.                                                               |
| Tarefas            | Duas por pessoa: encontrar uma parte pela finalidade; partir de uma tela reconhecível até implementação e evidência. |
| Pistas fornecidas  | Nenhum caminho, ID ou nome de unidade.                                                                               |
| Sucesso individual | Objeto correto **e** evidência correta, em até **240 segundos**, sem orientação.                                     |
| Meta por tarefa    | Pelo menos **4 das 5 pessoas** com sucesso. A média das tarefas não substitui o resultado de cada uma.               |
| Registro           | Tempo, intervenções, confusões, objeto e evidência encontrados.                                                      |
| Alcance            | Avaliação formativa; não é uma estimativa estatística universal.                                                     |

O responsável por UX e catálogo prepara e aprova o corpus de avaliação. Um facilitador aplica o roteiro e registra os eventos; um revisor confere os vínculos e os resultados. Os nomes dessas pessoas ficam vazios até sua designação. O autor deste protocolo não ocupa esses papéis por presunção. Os WPs relacionados são `AT2-EXP-FIND` e `AT2-NAR-SCREEN`.

Use [UX-FIND.sessions.template.json](UX-FIND.sessions.template.json) para criar o registro da rodada. O arquivo contém `sessions: []` e um modelo de sessão separado, com campos vazios. O modelo não conta como sessão realizada. Não entregue o protocolo completo, o JSON ou o gabarito abaixo aos participantes.

## 2. Corpus de BASE e revisão necessária

Os seis objetos a seguir foram copiados de `base-status.findabilityProtocol.corpus`, preservando caminho, finalidade e categoria. As finalidades são declarações curadas do protocolo, não fatos ratificados. Os identificadores C01–C06 são referências do facilitador e também não são pistas para participantes.

| Caso | Caminho original — somente facilitador                                | Finalidade fixada em BASE                                  | Categoria                                                                 |
| ---- | --------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| C01  | `packages/server/src/handlers/atlas.ts`                               | Atender chamadas Atlas no Location do projeto.             | Nome técnico.                                                             |
| C02  | `modules/atlas/packages/adapter-io/src/surface/index.ts`              | Compor a superfície de leitura e escrita Atlas.            | Primeiro homônimo `index.ts`.                                             |
| C03  | `modules/atlas/packages/index/src/index.ts`                           | Exportar a superfície pública do índice Atlas.             | Segundo homônimo `index.ts`.                                              |
| C04  | `packages/app-shell/src/orchestra/chapters/atlas/kit/dialog.tsx`      | Apresentar os diálogos compartilhados das ações Atlas.     | Componente compartilhado.                                                 |
| C05  | `packages/app-shell/src/orchestra/chapters/atlas/atlas-api.ts`        | Encaminhar operações Atlas pelo cliente gerado e Location. | Candidato a objeto sem fatos; exige confirmação sobre projeção enumerada. |
| C06  | `packages/app-shell/src/orchestra/chapters/atlas/views/ownership.tsx` | Permitir começar pelo documento de ownership.              | Entrada por tela.                                                         |

### Revisão técnica anterior à coleta: C06 acompanha a tela padrão v2

A inspeção de código, consolidada no candidato `0e5a82dfaf4359494a3432959be1cf1516ace5da`, encontrou esta composição:

1. `chapter-route.tsx` registra o capítulo Atlas por importação de `chapters/atlas/atlas`.
2. `atlas.tsx` usa a experiência v2 por padrão (`experience !== "1"`) e monta `v2/workspace.tsx`.
3. `v2/workspace.tsx`, na rota `ownership`, monta `AtlasOwnershipDocument` de `v2/ownership-document.tsx`.
4. `views/ownership.tsx` continua presente, mas não é a implementação do documento de ownership exibido na experiência padrão v2.

**Decisão técnica C06-2026-12-01:** `/root`, como coordenador da campanha, aprovou substituir somente o alvo C06 por `packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx`, com revisão independente de `/root/atlas_native_finish`. A decisão preserva finalidade, categoria, seis objetos, duas tarefas e as metas. O encadeamento pelo capítulo e workspace pode compor a evidência de localização; o gabarito identifica o componente final, sem aceitar a tela antiga apenas porque o nome do arquivo coincide.

A decisão está registrada em `corpus.requiredReviews`, vinculada ao candidato e com horário UTC de registro explicitamente rotulado. A tabela acima permanece como inventário histórico de BASE; a lista de execução aplica a substituição a C06 e mantém C01–C05. `base-status.json` não foi alterado. A revisão técnica prévia satisfaz a exigência contratual para essa adaptação; não há uma etapa adicional de permissão pessoal do usuário. C05 foi confirmado tecnicamente na projeção nova do CI R32. A vinculação ao ambiente efetivo dos participantes continua pendente, e a coleta humana permanece **não iniciada**.

### Vínculo histórico de fonte de C06 — 8dd8561

Na fonte `8dd8561e7d50468393e24488902496a30a4d6a2a`, a composição inclui
`workspace-content.tsx` entre o workspace e o documento. A inspeção do código
fixado confirma este encadeamento:

- [chapter-route.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/8dd8561e7d50468393e24488902496a30a4d6a2a/packages/app-shell/src/orchestra/chapter-route.tsx) registra o capítulo Atlas por importação de `./chapters/atlas/atlas`.
- [atlas.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/8dd8561e7d50468393e24488902496a30a4d6a2a/packages/app-shell/src/orchestra/chapters/atlas/atlas.tsx) carrega e monta `AtlasWorkspace` de `./v2/workspace`.
- [workspace.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/8dd8561e7d50468393e24488902496a30a4d6a2a/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx) monta `AtlasWorkspaceContent` de `./workspace-content`.
- [workspace-content.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/8dd8561e7d50468393e24488902496a30a4d6a2a/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx) importa e monta `AtlasOwnershipDocument` no ramo `props.route.view === "ownership"`, condicionado também à resolução do escopo.
- [ownership-document.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/8dd8561e7d50468393e24488902496a30a4d6a2a/packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx) continua sendo o alvo C06 aprovado.

Esta inspeção histórica preserva a decisão `C06-2026-12-01`, o alvo, o corpus
e os critérios. Não demonstra que uma pessoa percorreu a cadeia na interface.
O vínculo técnico mais recente está no R32 abaixo; o ambiente dos participantes
e as cinco sessões continuam pendentes.

### Evidência integrada atual — R32

O [run 47024733630](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47024733630) passou com 1 teste, 0 falhas/skips/retries, na fonte `705de24d9f89a6c77afaf0287b4ec8a1f8679bdb` e snapshot `06ab42b5824791fd04182856d4bebf8f7bd1c0d7`. A diferença é somente `.ci-run.json`. O manifesto observado é `34d49c0dd9988547c0b8a818e65889412e4754251da40c717162218ae2c6e971`. C01–C06 e os blobs foram vinculados novamente a essa fonte integrada.

T1 partiu do escopo raiz limpo, usou apenas Atlas na busca, exibiu o fallback de finalidade ausente e abriu a fonte C01. T2 percorreu cinco fontes HTTP completas e três relações nativas até C06. O [estímulo de viewport](evidence/r32-native-integrated/atlas-t2-stimulus-candidate.png) foi revisado com as pistas mascaradas; as sete outras imagens são material do facilitador. Cleanup nativo e da projeção foi concluído com preservação. [Recibo original](evidence/r32-native-integrated-ui-receipt-canonical.json), [revisão independente](evidence/r32-native-integrated-evidence-review.json) e [pacote exato](evidence/r32-native-integrated-evidence.tar.xz).

O recebimento da prova e o passe visual não preenchem `evaluationBinding`: o localhost do CI foi encerrado e não está disponível aos participantes. O novo store não contém finalidade declarada para C01; manter essa lacuna. Mudanças posteriores de produto exigem novo vínculo e não herdam automaticamente manifesto, corpus ou aceite da fonte `705de24d`.

### Condições do corpus no ambiente dos participantes

- Confirmar os seis objetos no catálogo real do candidato, com IDs canônicos. Os dois `index.ts` devem permanecer distintos e o componente compartilhado deve conservar uma única identidade, mesmo se aparecer em mais de uma perspectiva.
- Confirmar C05 sobre uma projeção legível e enumerada de fatos. Ausência de store, permissão, índice ou resposta não demonstra “zero fatos”. Registrar manifesto, consulta/escopo, cobertura e resultado; se C05 tiver fatos, revisar o caso antes da coleta, preservando a categoria contratada.
- Registrar a fonte, revisão e responsável por cada declaração de finalidade que a interface usar. Se houver fallback por falta de descrição, preservá-lo e registrar a lacuna; não introduzir dicas ocultas para facilitar o teste.
- Conferir que a entrada por tela permite chegar à implementação aprovada de C06. O extrator de `chapter-route.tsx` observa o registro de capítulos; não presumir que isso, sozinho, extrai a associação interna entre ownership e seu componente. Se a associação adicional for declarada, registrá-la como declaração com fonte e responsável. Uma lacuna continua visível.
- Escolher o estímulo visual da tarefa T2 a partir da interface real do candidato, com captura, hash, tema, viewport e revisão registrados. Não usar desenho gerado nem screenshot da interface antiga como se fosse a nova.

## 3. Vincular a rodada ao candidato

Antes da primeira pessoa, o responsável preenche `evaluationBinding` e congela a ficha de preparação aprovada:

- Commit e árvore do candidato; se houver alterações não commitadas, inventário e hashes separados, sem atribuí-las ao commit.
- Projeto, origem do repositório, diretório de trabalho e contexto de acesso. Dados sensíveis podem ficar em referência restrita, mas o vínculo precisa ser verificável pelo revisor.
- `ReadManifest` original ou arquivo que o contenha, `manifestId`, revisão de código, estado de consistência, cobertura do catálogo e referência da projeção de fatos. Não inventar manifesto para uma fonte que não o possui.
- Para cada objeto: ID canônico, caminho, presença no catálogo, fonte de finalidade e evidência de leitura. Hash de conteúdo lido no working tree é uma observação atual, distinta da revisão do catálogo.
- Para T2: captura do estímulo, associação tela/componente, origem extraída ou declarada, digest do texto usado pelo extrator quando aplicável e lacunas conhecidas.
- Ambiente: URL inicial limpa, versão do app e navegador, sistema, viewport, tema, idioma, permissões e forma de abertura da fonte. As mesmas condições devem valer para as cinco pessoas, salvo variação declarada antes da coleta.

O recibo anterior de corpus de integração de BASE não substitui essa vinculação: ele tem outro conjunto de fontes e outro propósito. Capturas sintéticas e testes automatizados também não são sessões humanas nem evidência de que alguém encontrou um objeto.

A preparação deve confirmar que as duas tarefas são executáveis no produto e com os dados aprovados, sem ensaiar com os participantes nem lhes mostrar as rotas. Registre a checagem como preparação do facilitador, não como sucesso da amostra. A prova R32 fica em `technicalPreparationEvidence` no template; `evaluationBinding` continua reservado ao ambiente efetivo da rodada.

## 4. Recrutamento e preparação de cada sessão

Selecione cinco pessoas que consigam usar o produto e não conheçam os caminhos-alvo. Registre familiaridade geral com Orchestra, Atlas e desenvolvimento; confirme a ausência de conhecimento prévio dos caminhos sem lhes revelar nomes de arquivos. Use códigos P01–P05 no registro, sem dados pessoais desnecessários. Convites e gravação dependem das decisões do responsável; este protocolo não os envia nem presume consentimento.

Explique que a avaliação é da interface e que erros ou dúvidas são úteis. Comunique como interromper a sessão. Se houver gravação, registre o consentimento e o local autorizado da evidência antes de começar. Uma gravação não é requisito novo de aprovação: observação com marcação de tempo, capturas e vínculos verificáveis também pode sustentar o registro.

Abra o mesmo candidato no estado inicial aprovado, com uma sessão limpa, sem busca preenchida, seleção-alvo, resultado anterior ou inspector aberto. Não mostre o gabarito no navegador. Na tarefa por tela, a captura reconhecível é o estímulo; ela não deve exibir caminhos, IDs ou nomes de unidades.

Ordem operacional proposta, a aprovar junto com o corpus: P01, P03 e P05 fazem T1 → T2; P02 e P04 fazem T2 → T1. Reinicie o estado de investigação entre as tarefas e registre qualquer diferença. A ordem não muda o número de tarefas nem o limite de tempo. Não explique a solução da primeira tarefa antes de terminar a segunda.

## 5. Duas tarefas e gabarito do facilitador

As frases abaixo são a concretização proposta das tarefas já fixadas, para revisão **antes** da coleta. Depois de aprovadas, leia o mesmo texto para todas as pessoas. Os seis objetos formam o corpus; não são seis tarefas adicionais com orçamento separado.

### T1 — encontrar pela finalidade

**Texto para a pessoa:** “Encontre a parte que atende às chamadas do Atlas no projeto em uso. Mostre qual implementação você encontrou e a evidência que sustenta sua escolha.”

**Gabarito restrito ao facilitador:** C01. A pessoa precisa identificar o objeto canônico correspondente ao handler Atlas e uma fonte inspecionável que sustente sua função. No candidato inspecionado, o arquivo registra `AtlasHandler` e resolve `Location.Service` para abrir as operações no projeto. A existência de um resultado cujo nome contém “Atlas” não basta. Registre a fonte e o trecho efetivamente vistos; confira-os no manifesto/observação do corpus aprovado.

Não forneça o nome `AtlasHandler`, o caminho, o nome do pacote ou uma dica para procurar “handler”. Pesquisa, mapa, listas, relações e inspeção de fonte da própria interface são recursos permitidos. A pessoa não precisa recitar um hash: o facilitador registra o vínculo da fonte que ela encontrou.

**Observação técnica R32 — somente facilitador:** a busca por Atlas no escopo raiz retornou 5.908 objetos; o gabarito automatizado selecionou C01 após 18 avanços, na página 217–228. O inspector informou: “Esta leitura não retornou uma declaração de finalidade para o objeto.” A fonte foi lida e vinculada, mas a descoberta humana pela finalidade e o limite de 240 segundos continuam sem demonstração. Não orientar a pessoa a reproduzir esse percurso nem transformar a finalidade curada do protocolo em declaração do produto.

### T2 — partir da tela reconhecível

**Texto para a pessoa, acompanhado apenas do estímulo aprovado:** “Esta é a tela de ownership do Atlas. Partindo dela, encontre a implementação que monta esse documento e mostre a evidência que liga a tela ao código.”

**Gabarito restrito ao facilitador:** C06 na revisão técnica C06-2026-12-01: `AtlasOwnershipDocument` em `v2/ownership-document.tsx`, com a ligação observável a partir do capítulo e workspace. O arquivo legado não é uma resposta correta para uma captura da tela padrão v2. Antes da coleta, vincular esse objeto ao manifesto e ao estímulo efetivos da rodada.

A evidência pode incluir uma associação de tela com origem declarada e a inspeção do componente; deve deixar essa natureza explícita. Não aceitar uma associação sugerida como verificação automática da implementação. Registre objeto, relação/fonte escolhida, conteúdo inspecionado e eventual lacuna que a pessoa percebeu.

## 6. Condução e cronometragem

1. Confirme o estado inicial aprovado e a prontidão da interface. Leia a tarefa e pergunte apenas se a pessoa entendeu o enunciado. Não explique controles ou navegação.
2. Registre `startedAt` e inicie um cronômetro monotônico quando o enunciado terminar e a pessoa puder agir. O tempo inclui busca, leitura, navegação e espera pelo produto; não desconte carregamentos observados durante a tarefa.
3. Observe em silêncio. Registre dúvidas, caminhos tentados, retornos e confusões com seu tempo relativo. Se a pessoa pedir ajuda, registre o pedido; uma resposta que direcione navegação, busca ou solução torna a tentativa assistida. Repetir literalmente o enunciado também deve ser registrado, distinguindo essa repetição de uma dica.
4. Pare o cronômetro quando a pessoa declarar que encontrou e mostrar objeto e evidência, quando desistir ou ao atingir 240 segundos. Uma indicação provisória não encerra o tempo; uma resposta final incorreta não recebe correção durante a tentativa.
5. Registre `endedAt`, `elapsedSeconds`, motivo de término, objeto e evidência encontrados. Confira o gabarito depois, sem alterar o instante da resposta final. Aos 240 segundos, uma resposta já completa pode contar; uma evidência encontrada depois não conta para a meta.
6. Depois das duas tarefas, faça perguntas abertas sobre confusões e expectativas. Esse comentário qualitativo não muda o resultado cronometrado. Se houver exploração assistida posterior, marque-a como diagnóstico fora da tentativa.

Toda intervenção tem instante, autor, texto e categoria: administrativa, problema técnico, repetição literal, orientação de navegação ou orientação de solução. `unaided` só pode ser verdadeiro quando o registro sustentar ausência de orientação. Não usar ausência de anotação como prova de ausência de ajuda.

Se houver falha técnica, preservar evidência, tempo até a interrupção e o estado `interrupted`. Não transformar falha, timeout ou assistência em sucesso; não apagar tentativas para melhorar a taxa. Uma repetição exige decisão registrada do responsável e continua separada do resultado original. Se o corpus, o enunciado ou a versão mudar, registrar uma nova revisão e sua relação com a rodada anterior antes de continuar.

## 7. Registro, revisão e decisão

Copie o `sessionTemplate` do JSON para `sessions` somente ao realizar uma sessão. Preencha os dois registros de tarefa com resultados reais. Campos `null` significam ainda não observado; arrays vazios significam nenhum registro coletado até aquele momento, não um resultado aprovado.

Para cada tarefa, o revisor confere estes quatro requisitos em conjunto:

- O objeto encontrado corresponde ao gabarito aprovado antes da coleta.
- A evidência encontrada sustenta a correspondência e pode ser conferida na fonte registrada.
- `elapsedSeconds <= 240`.
- Não houve orientação de navegação ou solução.

O resultado individual é `success` apenas com os quatro requisitos. Registre separadamente timeout, objeto incorreto, evidência insuficiente, desistência, assistência e interrupção técnica, sem esconder o motivo em uma única porcentagem.

Só preencher `summary.result` depois de revisar as cinco sessões com as duas tarefas. Apure T1 e T2 separadamente, com denominador cinco. O gate passa quando **T1 ≥ 4/5 e T2 ≥ 4/5**, preservados os critérios individuais. Menos de cinco sessões deixa a avaliação pendente. Metas não podem ser revistas depois de observar resultados para converter falha em aprovação.

Anexe os registros originais, evidências de tela/fonte, versão do corpus, manifesto, intervenções e revisão assinada ao recibo da rodada. O revisor registra decisão e limites. A atualização do status de execução deve apontar esse recibo; a existência destes arquivos, dos testes ou da tela não concede aceite ao gate.

## 8. Preparação técnica concluída e condições da rodada

- [x] C06 revisado tecnicamente, preservando seis casos e o gabarito v2; decisão e revisão independente registradas.
- [x] Fonte integrada R32: 43 verificações, oito PNGs de 1440 × 900, fontes/relações nativas e cleanup; C05 zero somente no novo store enumerado.
- [x] T1 técnica a partir de estado amplo limpo; ausência de finalidade, 5.908 resultados e 18 avanços registrados sem inventar fatos ou sucesso humano.
- [x] Estímulo T2 revisado como `PASS_FOR_T2_REFERENCE_IMAGE_ONLY`, com original e hash preservados.
- [ ] Ambiente acessível aos participantes, candidato, catálogo, manifesto, projeção e C01–C06 vinculados nesse ambiente, incluindo a leitura de C05.
- [ ] Finalidades ou seus fallbacks reais registrados; estímulo, frases e ordem congelados para o candidato efetivo.
- [ ] Facilitador e revisor designados; cinco pessoas elegíveis e método de evidência definidos.
- [ ] Registro da rodada criado a partir do template, mantendo `sessions: []` até a coleta.

**AT2-UX-FIND permanece pendente: 0/5 humanos, ambiente não vinculado, aceite não concedido.** Os itens técnicos concluídos não alteram a meta de 4/5 em cada tarefa, até 240 segundos, com objeto/evidência corretos e sem orientação. Não há novo pedido de permissão nem gate externo adicional.

## 9. Proveniência da retomada

Este roteiro e a folha vazia foram recuperados de drafts não commitados da sessão
original, lidos em `2026-12-01T05:05:21Z`, com checkout então em `0e5a82dfa`.
A origem foi somente lida. A presente cópia acrescenta este vínculo e esclarece
que a preparação técnica não cria um novo gate externo. Não atribui os drafts ao
commit nem reclassifica o corte histórico C16 como estado atual da branch.

| Draft recuperado                 | SHA-256 dos bytes de origem                                        |
| -------------------------------- | ------------------------------------------------------------------ |
| `UX-FIND.md`                     | `d432a5ce5778e0fbfccc8e59d08524854106660ba3be15298783a37107449690` |
| `UX-FIND.sessions.template.json` | `6fa75b2cca19e6c08268a3e520fb841c2bd10ed4b9be612ccbf8e518d94eb449` |

### Reconciliação da decisão técnica C06

A recuperação publicada em `bb1be13df59258a5c0d3ab73aa5ed70549365eb9`
preservou drafts lidos em `2026-12-01T05:05:21Z`. A decisão técnica
`C06-2026-12-01` foi registrada depois, em `2026-12-01T05:09:24Z`, e
versionada no candidato C18 `9dd153d7a6323db2a3554338b894c97f837df518`.
Esta reconciliação restaura somente essa decisão e o alvo de execução C06,
conforme a revisão do coordenador, preservando a proveniência da retomada e
o escopo operacional acrescentados no commit recuperado. Os horários acima
são dos registros históricos, não de sessões de participantes.

Naquela reconciliação, C05, o vínculo ao candidato/catálogo/fontes e o estímulo
continuavam pendentes. A preparação técnica R32 acima atualiza essas observações
para `705de24d/06ab42b5`, sem alterar o registro histórico. A lista original de
BASE e as metas não mudam; `sessions: []` continua vazio. A restauração e a
preparação posterior não constituem aceite humano nem resultado das cinco sessões.

## 10. Histórico da busca de fontes no Mac e no GitHub

A busca direta de 2026-12-01 localizou o carrier Genesis, seus cinco stores
donors e o índice derivado de 190 documentos no Mac. Também encontrou uma
projeção legada com 596 entradas, pertencente a outro repositório e com
`builtAt` diferente do HEAD. O checkout Orchestra canônico, as cinco branches
Atlas e `dev` conservam somente os três logs operacionais conhecidos.

A revisão de código confirmou que `Atlas.snapshot` lê a projeção do projeto;
a configuração Genesis atende outra rota e não substitui essa raiz. Os stores
Genesis têm uma linha seletora de Ownership cada, ancorada em `.`. O candidato
inspecionado naquela busca reconstrói os documentos Genesis via manifests/CAS e não consome o campo
extra do cache histórico. Assim, a descoberta não comprova C05, nem a presença
dos 190 documentos na biblioteca padrão v2.

[O recibo de busca e vínculo](evidence/mac-store-source-search.json) preserva
contagens, hashes, gerações, revisões, escopo e limitações. Nenhum corpo de fato
ou store foi copiado para o repositório ou CI; o app não foi reiniciado.
A busca pelo store histórico foi encerrada; não solicitar novamente os mesmos
arquivos ao usuário. A projeção vazia oficial usada em R31/R32 é nova e tem
origem declarada, sem recuperar o histórico. A rodada humana continua exigindo
um vínculo próprio ao ambiente, dados e estímulo efetivos. C01–C06, os critérios
aceitos e `sessions: []` permanecem intactos.

## 11. Revisão da prévia Desktop em 3 de dezembro de 2026

O responsável rejeitou a experiência da prévia de `b39200f838`. Relatou que a
navegação não permitia encontrar conhecimento ou memória, que Facts e Ownership
não entregavam o conteúdo esperado e que a interface carecia de hierarquia
visual, alinhamento e continuidade. A revisão foi registrada na branch
`atlas-native-view`, a partir do mesmo candidato R36.

- Explore abre Conhecimento. O mapa tem entrada explícita, e as ferramentas
  operacionais continuam disponíveis pelo menu. O leitor apresenta a observação,
  o registro-fonte e o trecho, com retorno à busca.
- A revisão visual no Orchestra Desktop isolado usou a geração preservada
  `4ae2d113b614db64c9c2c4bcd5ed40cd021ea7ca06aaf885b6fa315af5bee6cc`, com índice
  conferido por SHA-256. A busca abriu uma observação e um trecho de
  `native/omni/bindings/node/npm/README.md`. O retorno preservou a consulta.
  A biblioteca mostrou 190 documentos e 2.178 observações. A inspeção incluiu
  tema claro e uma janela escura de 860 px sem transbordamento horizontal.
- O diário abriu quatro registros da memória real do projeto. Fatos reportou
  projeção indisponível. Ownership mostrou escopo, responsabilidade declarada,
  política e o estado de leitura do briefing. O documento da raiz segue sem
  comprovação nesta prévia.
- A verificação nativa do índice expôs falhas de transporte. O ensaio visual
  reproduziu a geração arquivada na interface, preservando a autoridade do
  verificador nativo para a leitura ao vivo.

O parecer do responsável registra a rejeição da prévia anterior. A revisão
visual automatizada é evidência técnica. As cinco sessões de UX-FIND ainda estão
pendentes, e o PR principal continua sem merge em `dev`.

### Redesenho após a rejeição das duas prévias

O responsável rejeitou também as imagens do passe de acabamento. Pediu uma
nova estrutura de UX e definiu que o percurso de uso deve orientar o visual.
A branch `atlas-ux-redesign` preserva as duas prévias e inclui o `dev`
`ac4f726cc3`. O desenho da Biblioteca foi feito por um agente Astra com
histórico limpo. A entrada traz observações, documentos e temas. O percurso
de leitura abre observação, fonte e trecho e devolve o foco ao resultado.
Memória tem entradas para Projeto e Agentes. Ownership permite escolher a
área e mantém a validação nativa do briefing.

O desenho aplicou a exploração de alternativas do
[Prototype de Matt Pocock](https://github.com/mattpocock/skills/blob/58af1d77d729302e277e034758973e42561a63f8/skills/engineering/prototype/SKILL.md)
e as referências de fluxo e acabamento do
[Impeccable](https://github.com/pbakaus/impeccable/tree/c3f11b6c3eb7b1476aba3220d0cf45d2fa76aeb5/skill/reference).
O aceite humano continua reservado às sessões previstas.

A revisão técnica da fonte `6a242454962b12b6ca0f3a556012f53884e21d39`
executou o percurso novo no renderer local do Orchestra Desktop. A leitura
reproduziu o acervo Genesis arquivado e conferido por SHA-256. A busca levou da
observação ao trecho em `native/omni/bindings/node/npm/README.md`, e o retorno
preservou a consulta. A janela de 860 px exibiu a biblioteca no tema escuro sem
transbordamento horizontal. A aba Projeto em Memória abriu quatro entradas
nativas. Facts informou que a projeção estava indisponível. Ownership abriu e
reportou falha na leitura do briefing. A falha de transporte da leitura ao
vivo do Genesis e o retorno de foco no Playwright continuam pendentes.

As capturas permanecem locais. Identidades registradas para conferência:

| Captura | SHA-256 |
| --- | --- |
| Biblioteca clara | `3749569531299447ea928c34fa90abf5187f00ecb8313637087680ebefb7b72d` |
| Biblioteca escura, 860 px | `d9defbefc367d547210ceb5721ccfb62c41646a1af78e543e6df0c85ed4c290c` |
| Trecho de fonte | `fc7cbdac19ce249c57b79dc0d713ef9b9d15836d6ac2f4053fc488adfbfc1c11` |
| Memória do projeto | `44f817e60c7dc9bd19cced970784f06b74081273605b1406a2b1cd3584dd077a` |

### Correção do modelo de Memória e de outros conflitos semânticos

O responsável esclareceu que cada agente tem memória de projeto e memória por
tarefa. A entrada de Memória passa a escolher o agente antes dessas duas
leituras. Trocar de agente conserva a aba e limpa a tarefa e o checkpoint
anteriores. O diário de entregas do repositório aparece em Atividade. A
revisão também corrigiu a origem da Biblioteca Genesis, o estado de navegação
fora do mapa, as descrições do mapa derivadas de candidatos, a autoridade
ausente em Fatos e a apresentação dos alertas governantes em Ownership.
Criticidade do território e autoridade sobre fatos têm rótulos próprios.

No Desktop isolado, a fonte `bac4b36322` abriu Memória no agente padrão,
manteve a aba de tarefas ao trocar de agente e mostrou em Atividade as quatro
entradas reais do diário de entregas. A regressão Playwright cobre dois
agentes com regras diferentes e verifica que a tarefa de um não aparece no
outro. O snapshot Linux `d193ecb3c4ba7e37d1590cdc345572087bde58fd` foi enviado
ao GitHub. O launcher expirou enquanto aguardava o início do workflow.

## 12. Continuidade das jornadas após o handoff Desktop

A [continuidade registrada](ASTRA-DESKTOP-CONTINUATION.md) reconcilia o snapshot
`d193ecb3` com o run efetivo `47242045645`, que terminou com falha de coleta,
e conserva os resultados negativos anteriores. A mesma referência apresenta
as correções de Biblioteca, autoridade dos fatos e origem da retomada.

A inspeção do navegador encontrou somente a prévia antiga do mapa; a entrada
web documentada recusou conexão. A prova nova em Linux usa fixture sintética
e corpus nativo isolado. O acervo arquivado permanece histórico e não houve
comprovação nova de dados ao vivo. Nenhuma dessas evidências constitui sessão
de participante.
`evaluationBinding` permanece sem vínculo ao ambiente dos participantes,
`sessions: []` permanece vazio e o resultado humano continua **0/5**,
**NOT_GRANTED**. C05 e a frente de performance permanecem encerrados.

As seis variantes sintéticas (1440, 1024 e 390 px, claro/escuro) e o corpus
nativo isolado passaram no run `47245401859`. O run completo terminou com
**9 passes e 2 falhas** nos novos casos Genesis, por contagem da região global
vazia de notificações. A repetição Genesis no run `47247033633` passou nos
quatro casos, com a mesma fonte de produto e apenas o escopo das asserções
corrigido. A composição tem 11 casos de jornada distintos; o resultado
negativo original é preservado.

A [revisão visual técnica](evidence/desktop-journeys/visual-review.json)
inspecionou 20 capturas sintéticas, sem atribuir-lhes aceite humano. Em 390 px,
o histórico desloca o conteúdo do checkpoint para abaixo da primeira dobra
(VM-01), e o seletor de Ownership corta o nome final do arquivo (VM-02).
Não houve comparação visual com baseline nem inspeção do seletor aberto.
São observações para orientar o próximo percurso, não regressões confirmadas.

## 13. Coerência funcional antes do acabamento

O responsável reafirmou que a interface está sem acabamento, refino e
sofisticação, e pediu funcionamento e coerência de UX como prioridade.
O visual permanece **NOT_ACCEPTED**. A [rodada de coerência](UX-COHERENCE-CONTINUATION.md)
parte das jornadas e das observações VM-01/VM-02: conteúdo do checkpoint,
retorno à tarefa, identidade e reseleção do arquivo em Ownership, leitura
histórica de Fatos, recuperação explícita e atualização do diário em Atividade.

A validação técnica da nova fonte deve ser lida nos seus próprios recibos.
Fixtures, corpus nativo isolado e inspeção de capturas não são sessões de
participantes. `evaluationBinding` segue sem vínculo a um ambiente humano,
`sessions: []` segue vazio e o resultado continua **0/5 / NOT_GRANTED**.

A primeira execução deste incremento terminou com **8 passes e 7 falhas**:
seis variantes perderam a busca ao voltar da tarefa, e Atividade ocultou o
capítulo durante a atualização. As correções foram qualificadas na fonte
`bc38eb08`, no run `47256291799`, com **15/15 passes**, sem skip, flaky ou retry.
Os resultados negativos continuam preservados. A amostra visual abriu 16 das
299 capturas, com observações específicas para Memória e Ownership; essa
qualificação não altera o estado de aceite humano ou do acabamento.

## 14. Da evidência à próxima ação

A [rodada seguinte](UX-EVIDENCE-ACTION.md) conserva a prioridade funcional
antes do acabamento. O baseline acrescenta somente quatro specs ao produto
`557a1e89` e reproduz sete falhas. A fonte corrigida `3b3662eb` mantém esses
sete casos sem alteração e também executa as jornadas anteriores. Os recibos
da rodada vinculam a prova à fonte, seleção, artefato e inspeção correspondente.
O run `47262703348` passou **22/22**, sem skip, flaky ou retry. A amostra visual
abriu 12 PNGs: dois diagnósticos anteriores e dez capturas corrigidas. A prévia
de publicação Own ainda conserva título/etapas genéricos de contexto e entrega;
essa pendência de significado está registrada, sem aceite global da UX.

A busca de checkpoint deve levar ao registro encontrado, a origem deve distinguir
registro de arquivo, Ownership deve oferecer suas ações e a próxima preparação
deve corresponder ao contexto anunciado. Relações de Fatos conservam o manifesto
de origem. Fechar e descartar têm efeitos diferentes e explícitos. Essas mudanças
e as capturas de fixture não substituem a vinculação ao ambiente dos participantes
ou a coleta humana. `sessions: []` permanece vazio: **0/5 / NOT_GRANTED**.
Acabamento visual **NOT_ACCEPTED**, C05 fechado e performance encerrada permanecem.
