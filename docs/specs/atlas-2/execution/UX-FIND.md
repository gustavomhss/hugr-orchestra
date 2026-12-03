# AT2-UX-FIND — protocolo de avaliação humana

**Estado: preparação técnica R31 em [registro próprio](UX-FIND.preparation-r31.md); coleta humana não iniciada, 0/5 pessoas.** Este documento operacionaliza o protocolo aceito em BASE. AT2-R1, B01–B08, metas e seis objetos permanecem. C06 segue a adaptação v2 já aprovada. As referências históricas abaixo a C05 não verificável descrevem o store ausente; a prova R31 declara uma projeção nova e não altera retroativamente R30. O ambiente efetivo dos participantes continua exigindo vínculo próprio. Nenhuma pessoa participou, nenhum convite foi enviado e nenhum resultado humano foi registrado.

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

A decisão está registrada em `corpus.requiredReviews`, vinculada ao candidato e com horário UTC de registro explicitamente rotulado. A tabela acima permanece como inventário histórico de BASE; a lista de execução aplica a substituição a C06 e mantém C01–C05. `base-status.json` não foi alterado. A revisão técnica prévia satisfaz a exigência contratual para essa adaptação; não há uma etapa adicional de permissão pessoal do usuário. C05 e a vinculação à leitura real continuam pendentes, portanto a coleta permanece **não iniciada**.

### Vínculo de fonte atual de C06 — 8dd8561

Na fonte `8dd8561e7d50468393e24488902496a30a4d6a2a`, a composição inclui
`workspace-content.tsx` entre o workspace e o documento. A inspeção do código
fixado confirma este encadeamento:

- [chapter-route.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/8dd8561e7d50468393e24488902496a30a4d6a2a/packages/app-shell/src/orchestra/chapter-route.tsx) registra o capítulo Atlas por importação de `./chapters/atlas/atlas`.
- [atlas.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/8dd8561e7d50468393e24488902496a30a4d6a2a/packages/app-shell/src/orchestra/chapters/atlas/atlas.tsx) carrega e monta `AtlasWorkspace` de `./v2/workspace`.
- [workspace.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/8dd8561e7d50468393e24488902496a30a4d6a2a/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx) monta `AtlasWorkspaceContent` de `./workspace-content`.
- [workspace-content.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/8dd8561e7d50468393e24488902496a30a4d6a2a/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx) importa e monta `AtlasOwnershipDocument` no ramo `props.route.view === "ownership"`, condicionado também à resolução do escopo.
- [ownership-document.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/8dd8561e7d50468393e24488902496a30a4d6a2a/packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx) continua sendo o alvo C06 aprovado.

Esta nota atualiza o vínculo de fonte para a preparação da rodada e preserva a
decisão histórica `C06-2026-12-01`, o alvo, o corpus e os critérios. A inspeção de
código não demonstra que uma pessoa percorreu essa cadeia na interface; a
vinculação ao manifesto e ao estímulo real e as cinco sessões continuam pendentes.

### Condições do corpus que precisam ser conferidas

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

A preparação deve confirmar que as duas tarefas são executáveis no produto e com os dados aprovados, sem ensaiar com os participantes nem lhes mostrar as rotas. Registre a checagem como preparação do facilitador, não como sucesso da amostra.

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

## 8. Checklist para liberar a coleta

- [x] C06 revisado tecnicamente antes da coleta, preservando seis casos e o gabarito da interface padrão v2; decisão do coordenador com revisão independente registrada.
- [ ] C05 confirmado como objeto sem fatos sobre leitura enumerada; eventual troca aprovada antes das sessões.
- [ ] Corpus real, declaração de finalidade, catálogo, manifesto e observações de fonte vinculados.
- [ ] Candidato, ambiente, estímulo de T2, frases e ordem das tarefas aprovados e congelados.
- [ ] Facilitador e revisor designados; cinco pessoas elegíveis e método de evidência definidos.
- [ ] Registro da rodada criado a partir do template, mantendo `sessions: []` até a coleta.

O item C06 registra apenas a revisão técnica realizada. **AT2-UX-FIND: pendente da confirmação de C05, vinculação do corpus e sessões humanas.**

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

C05, o vínculo ao candidato/catálogo/fontes e o estímulo efetivo permanecem
pendentes. A lista original de BASE e as metas não mudam; `sessions: []`
continua vazio. A restauração não constitui aceite humano nem resultado
das cinco sessões.

## 10. Fontes recuperadas no Mac e no GitHub

A busca direta de 2026-12-01 localizou o carrier Genesis, seus cinco stores
donors e o índice derivado de 190 documentos no Mac. Também encontrou uma
projeção legada com 596 entradas, pertencente a outro repositório e com
`builtAt` diferente do HEAD. O checkout Orchestra canônico, as cinco branches
Atlas e `dev` conservam somente os três logs operacionais conhecidos.

A revisão de código confirmou que `Atlas.snapshot` lê a projeção do projeto;
a configuração Genesis atende outra rota e não substitui essa raiz. Os stores
Genesis têm uma linha seletora de Ownership cada, ancorada em `.`. O candidato
atual reconstrói os documentos Genesis via manifests/CAS e não consome o campo
extra do cache histórico. Assim, a descoberta não comprova C05, nem a presença
dos 190 documentos na biblioteca padrão v2.

[O recibo de busca e vínculo](evidence/mac-store-source-search.json) preserva
contagens, hashes, gerações, revisões, escopo e limitações. Nenhum corpo de fato
ou store foi copiado para o repositório ou CI; o app não foi reiniciado.
Não é necessário solicitar novamente esses arquivos ao usuário. A preparação
continua exigindo um vínculo válido à projeção real do projeto e ao estímulo de
avaliação. C01–C06, os critérios aceitos e `sessions: []` permanecem intactos.

