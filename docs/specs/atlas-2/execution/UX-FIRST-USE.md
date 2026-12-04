# Atlas — revisão de UX/UI por simulação de primeiro uso

**Data:** 2026-12-04 · **Método:** Inspeção independente de capturas estáticas por agente · **Idioma:** português

**Escopo observado:** 32 PNGs — 20 primários e 12 variantes. **Jornadas propostas:** 12. **Achados:** 8 — 7 de severidade moderada (S2) e 1 de severidade baixa (S1).

## Nota de edição e proveniência

O agente responsável por esta inspeção foi criado sem o histórico da implementação. Sua impressão foi congelada após E01. A revisão metodológica posterior conferiu a consistência dos achados e uma amostra de originais; não concede aceite de UX.

A coordenação fez três adaptações de enquadramento: **E01 é a visão geral escolhida para começar a inspeção, não uma entrada natural observada**; nomes de exibição dos demais agentes foram substituídos por referência ao agente selecionado em E08; e o roteiro foi compatibilizado com o protocolo humano já existente de cinco pessoas e duas tarefas. Os achados, severidades e conclusões independentes foram preservados. P1/P2 significam ordem recomendada de trabalho; S1/S2 descrevem severidade.

A fonte de produto das capturas é `e3c461cf1f5ccd40c8b4980f702664f4dec805a0`, integrada sem diferença em `packages/app-shell` no commit `a95594df5bf64622c873348ba9b71f038f0d888f`. São originais do [run de UI](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47364920885), com dados controlados. O [índice de evidências](evidence/first-use/evidence-index.json) registra hashes, dimensões e localização de todos os arquivos. A [direção de implementação](UX-DESIGN-DIRECTION.md) é uma síntese técnica separada, produzida após a avaliação independente.

## 1. Resumo executivo

**Decisão recomendada:** Priorizar clareza de entrada, de escopo e de confiança antes de ampliar a experiência. As telas permitem formar um modelo mental útil do Atlas, mas exigem aprendizagem de conceitos internos para decidir o que ler, em que alvo agir e como interpretar um resultado.

O Atlas se apresenta como uma área para compreender um sistema de software, suas dependências, responsáveis, fatos e evidências, e preparar contexto para um agente. A visão geral comunica esse benefício e oferece entradas por intenção. As telas de detalhe fornecem pistas fortes de procedência e limites. O principal risco de primeiro uso é semântico: várias classificações, identidades e estados coexistem sem que sua relação esteja evidente no ponto da decisão.

### O que já funciona como orientação visual

- A visão geral organiza entradas por perguntas humanas: organização do sistema, responsabilidade e evidências. [E01](evidence/first-use/screenshots/atlas-v2-synthetic-home-1440-light.png), [E30](evidence/first-use/screenshots/atlas-v2-synthetic-home-1024-dark.png)
- Biblioteca, observação e fonte mantêm títulos, retorno explícito e ressalva sobre o alcance dos trechos associados. [E02](evidence/ux-closeout/screenshots/atlas-v2-library-overview-1440.png), [E05](evidence/ux-closeout/screenshots/atlas-v2-library-observation-1440.png), [E06](evidence/ux-closeout/screenshots/atlas-v2-library-source-1440.png), [E28](evidence/ux-closeout/screenshots/atlas-v2-library-source-390.png)
- Ownership distingue responsabilidade declarada de acesso pela política. Memória distingue checkpoint armazenado de resultado comprovado. [E09](evidence/first-use/screenshots/atlas-v2-synthetic-memory-checkpoint-1440-light.png), [E12](evidence/ux-closeout/screenshots/atlas-v2-synthetic-ownership-1440-light.png), [E26](evidence/ux-closeout/screenshots/atlas-v2-synthetic-ownership-390-dark.png)
- Preparação, investigações e Atividade usam linguagem que diferencia prévia, registro preservado e resultado confirmado. [E13](evidence/first-use/screenshots/atlas-v2-synthetic-context-preview-1440-light.png), [E22](evidence/first-use/screenshots/atlas-v2-synthetic-query-save-dialog-1440-light.png), [E25](evidence/ux-closeout/screenshots/atlas-v2-synthetic-activity-materialized-state-action-1440-light.png)

### O que a segunda leitura esclareceu

- Biblioteca contém documentos e observações; uma observação pode apontar para um trecho de fonte, sem afirmar que o trecho prova sozinho aquela observação. [E02](evidence/ux-closeout/screenshots/atlas-v2-library-overview-1440.png)–[E06](evidence/ux-closeout/screenshots/atlas-v2-library-source-1440.png)
- Memória se organiza por agente e por projeto ou tarefa; checkpoints são registros, com origem inspecionável. [E07](evidence/ux-closeout/screenshots/atlas-v2-synthetic-memory-1440-light.png)–[E09](evidence/first-use/screenshots/atlas-v2-synthetic-memory-checkpoint-1440-light.png), [E24](evidence/first-use/screenshots/atlas-v2-synthetic-memory-checkpoint-origin-1440-light.png), [E27](evidence/ux-closeout/screenshots/atlas-v2-synthetic-memory-checkpoint-origin-390-light.png), [E31](evidence/ux-closeout/screenshots/atlas-v2-synthetic-english-default-memory-1440-dark.png)
- Preparar contexto tem como destino declarado um agente e uma nova sessão; a prévia apresenta etapas de preparação, validação e entrega. [E13](evidence/first-use/screenshots/atlas-v2-synthetic-context-preview-1440-light.png)
- O alvo do contexto pode ser tratado separadamente do objeto em detalhe: há a ação explícita “Usar como alvo do contexto”. Isso esclarece uma distinção que não era evidente na primeira tela. [E14](evidence/first-use/screenshots/atlas-v2-synthetic-map-list-1440-light.png), [E15](evidence/first-use/screenshots/atlas-v2-synthetic-map-selection-1440-light.png)

### O que continua exigindo inferência

- Qual entrada usar para uma pergunta livre, para encontrar código ou para partir de uma tela conhecida. [E01](evidence/first-use/screenshots/atlas-v2-synthetic-home-1440-light.png), [E18](evidence/first-use/screenshots/atlas-v2-synthetic-query-composer-1440-light.png), [E30](evidence/first-use/screenshots/atlas-v2-synthetic-home-1024-dark.png)
- Como combinar T1/Governante, Em dia, ADVISORY, ausência de prova e cobertura parcial na decisão de confiar em uma afirmação. [E10](evidence/first-use/screenshots/atlas-v2-synthetic-facts-1440-light.png), [E11](evidence/first-use/screenshots/atlas-v2-synthetic-fact-detail-1440-light.png), [E19](evidence/first-use/screenshots/atlas-v2-synthetic-query-result-1440-light.png)
- Qual é a base de contagens diferentes apresentadas para o mesmo objeto e para relações do escopo. [E14](evidence/first-use/screenshots/atlas-v2-synthetic-map-list-1440-light.png)–[E16](evidence/first-use/screenshots/atlas-v2-synthetic-map-relation-1440-light.png)
- O que “Reconciliar operação” executará e como o usuário reconhecerá o próximo estado. [E20](evidence/first-use/screenshots/atlas-v2-synthetic-activity-1440-light.png), [E25](evidence/ux-closeout/screenshots/atlas-v2-synthetic-activity-materialized-state-action-1440-light.png), [E32](evidence/ux-closeout/screenshots/atlas-v2-synthetic-english-default-activity-1440-dark.png)

### Prioridades

| Prioridade | Decisão a melhorar | Achados |
|---|---|---|
| P1 | Explicar confiança e alvo antes de ações ou decisões | AT-02, AT-03, AT-07 |
| P1 | Reduzir hesitação de entrada e ambiguidade das contagens | AT-01, AT-04 |
| P2 | Dar mais área útil ao mapa e saídas úteis aos estados vazios | AT-05, AT-06 |
| P2 | Revisar um conjunto finito de termos internos | AT-08 |

**Limite de aceite:** Este relatório orienta decisões e validação. Não constitui teste interativo, aceite humano, comprovação de comportamento nem garantia de excelência. Nenhuma falha funcional bloqueante foi demonstrada pelas capturas.

## 2. Método, limites e leitura da evidência

Capturas estáticas de CI/fixtures, fornecidas no diretório UI41 final. O inventário informa 353 PNGs originais disponíveis e seleciona 20 primários e 12 variantes por cobertura nominal. Foram inspecionados somente os 32 listados; não se reivindica cobertura do corpus completo.

**Ponto de partida:** E01. A impressão inicial está preservada em [FIRST-IMPRESSION.md](evidence/first-use/FIRST-IMPRESSION.md).

**Público assumido para as tarefas:** Pessoa que nunca usou o Atlas, mas consegue reconhecer vocabulário básico de software, como arquivo, diretório e repositório. Não foi presumida familiaridade com conceitos próprios do produto, como Genesis, leitura, retenção ou ratificação.

- Leitura do inventário para localizar arquivos e escolher uma tela geral.
- Observação de E01 e congelamento da impressão inicial antes de observar outras telas.
- Observação visual dos PNGs originais em lotes pequenos, E02–E32.
- Releitura comparativa dos indícios visuais, definição de tarefas de primeiro uso e consolidação de hipóteses e critérios.

Não foram lidos código, documentação de implementação, relatórios anteriores ou first-use-reviewer-preflight.md. Não houve acesso a explicações dos implementadores.

**Imagens inspecionadas:** E01, E02, E03, E04, E05, E06, E07, E08, E09, E10, E11, E12, E13, E14, E15, E16, E17, E18, E19, E20, E21, E22, E23, E24, E25, E26, E27, E28, E29, E30, E31, E32. 27 capturas de 1440 × 900, 1 de 1024 × 900 e 4 de 390 × 900.

### O que não foi feito

- Navegação, cliques, digitação, rolagem executada ou transições entre telas.
- Teste do Desktop instalado, navegador, builds, testes automatizados ou typecheck.
- Medição de tempo, cliques, sucesso de tarefas, satisfação ou comportamento humano.
- Medição de contraste, tamanho de alvo, ordem de foco, semântica acessível ou leitor de tela.
- Verificação da integridade das fontes, cálculo das contagens, persistência, autorização ou efeitos de uma ação.

### Regras de interpretação

- O observado é texto, composição, estado ou affordance efetivamente visível no PNG e na região citada.
- Impactos sobre hesitação, erro ou confiança são hipóteses de UX; não são eventos medidos.
- Nomes de arquivos identificam evidências e não comprovam fluxo ou transição.
- Conteúdo fora do enquadramento não é tratado como ausente. Capturas com regiões expandidas ou roladas não demonstram o estado inicial.
- Os dados sintéticos e os textos de fixtures não foram tratados como conteúdo real de produção.
- Texto em português dentro das capturas em inglês pode ser conteúdo preservado; não comprova falha de localização.
- Uma borda de foco visível não comprova navegação por teclado, gerenciamento de foco ou conformidade de acessibilidade.

**Observação visual:** Fato diretamente visível na captura. **Interpretação:** Modelo mental ou risco inferido a partir do que está visível. **Questão a validar:** Questão que exige interação, dados representativos ou pessoas reais.

Os IDs E01–E32 usados nas citações apontam para o inventário completo da seção 10, com filename e ligação para o PNG original preservado. As regiões são descritas nas tarefas e em cada achado.

### Severidade

| Nível | Definição |
|---|---|
| S1 — baixa | Atrito localizado de leitura ou apresentação, sem indício suficiente de comprometimento da tarefa principal. |
| S2 — moderada | Ambiguidade ou esforço relevante em uma tarefa principal; pode causar hesitação ou interpretação incorreta e merece correção dirigida. |
| S3 — alta | Risco forte de impedir uma tarefa central ou induzir decisão de consequência significativa; exigiria evidência adicional para ser afirmado neste estudo. |
| S4 — crítica | Dano ou bloqueio grave comprovado. Não atribuído nesta avaliação. |

As severidades descrevem a avaliação do risco, não frequência nem taxa de erro observada. Foram atribuídas S1 e S2; não há base suficiente para afirmar S3/S4. Prioridade também considera a centralidade da decisão e a dependência entre melhorias.

## 3. Modelo mental: primeiro contato e revisão

### Impressão inicial congelada

Pela tela E01, imaginei uma área para compreender o sistema: encontrar código, enxergar organização e dependências, descobrir responsáveis e investigar evidências. Eu tentaria “Como o sistema se organiza” se estivesse perdido ou o campo central se já conhecesse um termo. Biblioteca, Memória e Preparar contexto eram conceitos ainda incompletos.

- O campo “Encontrar código...” aceita pergunta ou nome de tela?
- O que representa o número ao lado do projeto?
- Preparar contexto é o primeiro passo ou algo a fazer depois de escolher conteúdo?
- Como Biblioteca, Fatos e Memória se complementam?

### Modelo mental após as 32 capturas

Após as demais capturas, Atlas parece reunir fontes e registros do projeto, representar código e relações, dar acesso a afirmações com diferentes classificações e preparar material para trabalho de um agente. O produto separa aquilo que foi registrado daquilo que foi comprovado. Essa separação é valiosa, mas pede explicações consistentes e próximas dos estados exibidos.

| Impressão inicial | O que a segunda leitura esclareceu | Evidência |
|---|---|---|
| Memória talvez fosse apenas histórico do que agentes descobriram. | As telas explicam projeto/tarefa, regras, checkpoints e agente selecionado. | E07, E08, E09, E24, E31 |
| Biblioteca poderia ser apenas um repositório genérico de documentos. | Há documentos e observações, com tema, fonte e aprovação inspecionável. | E02, E04, E05, E06 |
| O destino de Preparar contexto era desconhecido. | A prévia declara agente, nova sessão e etapas; a captura não mostra uma entrega executada. | E13 |
| O alvo poderia acompanhar automaticamente a seleção. | A ação “Usar como alvo do contexto” sinaliza escolha explícita; o comportamento real não foi executado. | E14, E15 |

Continuo precisando inferir como iniciar uma pergunta a partir da visão geral, como interpretar os eixos de confiança e qual diferença de alcance explica algumas contagens. Não sei se a interação real já fornece ajuda suficiente, porque tooltips, menus abertos e transições não foram observados.

## 4. Jornadas realistas de primeiro uso

As jornadas abaixo são tarefas propostas e parcialmente avaliáveis pelas capturas. A sequência de IDs não representa uma navegação executada nem comprova transições.

### J01 — Entender o produto e escolher o primeiro passo

**Intenção:** Descobrir para que serve o Atlas e iniciar uma exploração útil sem conhecer suas seções.

**Evidências e regiões:** E01, E30 — Título, campo central, três entradas por intenção e cartão de percursos guiados.

**Indícios visíveis:** O benefício fala de sistema, responsáveis e efeito de mudanças. As entradas “Como o sistema se organiza”, “Quem é responsável...” e “O que as evidências dizem” orientam objetivos.

**Dúvida ou risco:** A promessa inclui propósito, pergunta e tela, mas o campo principal pede código. A ação azul Preparar contexto pode parecer uma entrada inicial sem ainda explicar seu resultado.

**Limite da captura:** É possível avaliar a compreensão do convite; não é possível determinar destino de links, ajuda oferecida ao interagir ou conclusão do percurso.

**Critério proposto para validação futura:** Um iniciante explica o benefício em suas palavras e escolhe uma entrada coerente com uma necessidade apresentada, sem instrução sobre o menu.

**Achados relacionados:** AT-01, AT-02.

### J02 — Encontrar uma observação e chegar à fonte

**Intenção:** Localizar informação sobre o sistema e descobrir de onde veio.

**Evidências e regiões:** E02, E04, E05, E06, E28 — Busca e abas da Biblioteca; título da observação; retorno; trecho de fonte e ressalva.

**Indícios visíveis:** Há busca descrita, temas, contagens de observações/documentos, título de observação, vínculo para documento e localização de código. Os retornos dizem “Voltar aos resultados” e “Voltar à observação”.

**Dúvida ou risco:** Genesis não é definido neste conjunto de telas; a diferença entre aprovação de documento e comprovação de uma observação precisa ser bem compreendida.

**Limite da captura:** Os estados são compatíveis com uma jornada de inspeção, mas não provam que a busca levou a esse item, que o retorno preserva o filtro ou que a fonte abre.

**Critério proposto para validação futura:** A pessoa identifica uma observação, sua fonte e a ressalva de que os trechos pertencem ao registro de fonte como um todo.

**Achados relacionados:** AT-08.

### J03 — Consultar memória de um agente e um checkpoint

**Intenção:** Retomar o que um agente registrou, sem confundir anotação com trabalho concluído.

**Evidências e regiões:** E07, E08, E09, E24, E27, E31 — Seleção de agente, projeto/tarefa, lista ou vazio, detalhe e Origem registrada.

**Indícios visíveis:** A instrução inicial explica a escolha do agente. Há busca, quantidade de checkpoints, estado mais recente e aviso de que o registro não comprova resultado de sessão. A origem expõe agente, tarefa e coleção.

**Dúvida ou risco:** No estado vazio do agente selecionado em E08, a explicação depende da “fonte nativa de memória” e não orienta uma recuperação direta. O termo checkpoint pode exigir definição curta.

**Limite da captura:** Não foram executadas troca de agente, abertura de histórico ou leitura de outro checkpoint. Não se prova preservação de filtros nem origem do registro real.

**Critério proposto para validação futura:** A pessoa distingue projeto de tarefa, identifica o agente e consegue dizer o que o checkpoint comprova e o que não comprova.

**Achados relacionados:** AT-06, AT-08.

### J04 — Avaliar se uma afirmação pode orientar uma decisão

**Intenção:** Encontrar um fato e entender sua classificação, atualização e sustentação.

**Evidências e regiões:** E10, E11, E19 — Filtros e estados da lista; cartão do fato; painel Fatos com autoridade, autoria, prova e âncora.

**Indícios visíveis:** A lista permite pesquisar e filtrar por autoridade; há categorias atuais/candidatos/código alterado. O detalhe mostra T1/Governante, estado de autoria ADVISORY, ausência de prova e âncora no código.

**Dúvida ou risco:** O iniciante pode tratar classificação, atualização e prova como uma única escala de confiança. Os eixos precisam de explicação próxima, sem apagar distinções.

**Limite da captura:** Não se verificou a regra de classificação, a verdade da afirmação, a atualidade da fonte nem a disponibilidade de explicações por interação.

**Critério proposto para validação futura:** Diante do exemplo, a pessoa explica a classificação e reconhece explicitamente que “Sem prova registrada” limita o que se pode concluir.

**Achados relacionados:** AT-03, AT-04.

### J05 — Encontrar o responsável e entender o acesso

**Intenção:** Saber quem mantém um arquivo e se essa responsabilidade concede autorização.

**Evidências e regiões:** E12, E26 — Nome e escopo do arquivo; blocos Responsabilidade declarada e Acesso pela política.

**Indícios visíveis:** A página nomeia o arquivo e exibe duas colunas ou blocos separados, cada um com explicação e documento de origem. A responsabilidade não é apresentada como concessão de acesso.

**Dúvida ou risco:** Declarar território e Preparar arquivos locais precisam comunicar efeitos antes da execução. No seletor estreito, o final do caminho não fica integralmente legível.

**Limite da captura:** Não foi aberto um documento, alterado o escopo ou executada ação. O texto sobre autorização não comprova a aplicação da política.

**Critério proposto para validação futura:** A pessoa encontra a identidade responsável e explica por que isso, sozinho, não permite uma ação.

**Achados relacionados:** AT-02, AT-08.

### J06 — Explorar um arquivo e suas relações

**Intenção:** Entender como uma parte se conecta às demais e distinguir quem depende de quem.

**Evidências e regiões:** E14, E15, E16 — Mapa/lista, consumidores, cartões, setas, legenda, detalhe do objeto e detalhe da relação.

**Indícios visíveis:** Há alternância Mapa/Lista, busca dentro do escopo, contagem de relações e legenda Consumidor → dependência. O painel da relação explicita Origem e Depende de.

**Dúvida ou risco:** Cartões parcialmente enquadrados e múltiplas contagens exigem reconstruir o conjunto. “Arquivo 4 fatos” e “Fatos 5” não têm alcance explicado lado a lado.

**Limite da captura:** Não houve pan, zoom, rolagem interna, expansão ou troca de modo. Não se mediu a legibilidade com dados reais maiores.

**Critério proposto para validação futura:** A pessoa identifica a origem e o destino de uma relação e explica a base das contagens sem pressupor que todas descrevem o mesmo universo.

**Achados relacionados:** AT-04, AT-05.

### J07 — Entender o alcance de uma mudança

**Intenção:** Comparar revisões e saber quais partes podem ser afetadas, reconhecendo os limites da análise.

**Evidências e regiões:** E17, E23 — Base/Destino/Origem da mudança, comparação capturada, cobertura e históricos.

**Indícios visíveis:** Os campos nomeiam revisões e origem. O resultado resume unidades alteradas/removidas e consumidores alcançados. O texto explica que consumidores externos ao escopo ainda entram na análise.

**Dúvida ou risco:** Identificadores longos são difíceis de distinguir sem um nome humano associado. “Leitura não registrada” e “Nenhum registro encontrado” representam situações diferentes que o iniciante precisa aprender.

**Limite da captura:** Não se executou comparação nem se confirmou que os números correspondem às revisões. Não se pode concluir impacto real só pelo resumo.

**Critério proposto para validação futura:** A pessoa identifica base e destino, localiza os limites de cobertura e distingue histórico não lido de histórico lido sem registros.

**Achados relacionados:** AT-02, AT-08.

### J08 — Fazer uma consulta e interpretar sua resposta

**Intenção:** Responder a uma pergunta concreta usando fontes do escopo escolhido.

**Evidências e regiões:** E18, E19 — Tipo de leitura, escopo, filtro, Executar leitura, Fazer uma pergunta e resultado.

**Indícios visíveis:** O formulário oferece tipo de leitura e escopo explícitos. O resultado preserva uma descrição da consulta, quantidade encontrada, cobertura e acesso a leitura/evidências.

**Dúvida ou risco:** O relacionamento entre consulta estruturada e “Fazer uma pergunta” não está explicado no enquadramento. O vocabulário leitura/consulta pode parecer dois recursos independentes.

**Limite da captura:** Não foi enviada uma consulta, testada linguagem natural ou verificada atualização de resultado. As duas imagens não provam uma transição.

**Critério proposto para validação futura:** A pessoa escolhe um modo adequado, prevê o alcance e lê a resposta sem interpretá-la como cobertura completa.

**Achados relacionados:** AT-01, AT-03, AT-08.

### J09 — Salvar uma investigação para retomar depois

**Intenção:** Preservar o que encontrou com fontes e contexto suficientes para revisitar.

**Evidências e regiões:** E18, E19, E22 — Investigações salvas; resumo de consulta; diálogo Salvar investigação.

**Indícios visíveis:** A aba oferece um destino de retomada. O diálogo declara que resultado, operação e referências são salvos juntos e não serão substituídos por execução posterior; o campo Título é explícito.

**Dúvida ou risco:** Falta evidência neste conjunto do estado posterior ao salvamento e da recuperação do item. Isso é lacuna de observação, não conclusão de ausência de feedback.

**Limite da captura:** A presença do diálogo não comprova persistência, fechamento correto, foco, validação do título ou reabertura.

**Critério proposto para validação futura:** Após uma execução real futura, a pessoa reconhece a confirmação, encontra a investigação e entende que é um registro preservado.

### J10 — Preparar contexto para um agente

**Intenção:** Selecionar conteúdo e entregá-lo ao agente correto, sabendo exatamente qual alvo está em uso.

**Evidências e regiões:** E01, E13, E14, E15 — Alvo do contexto, Usar como alvo, botão Preparar/Reabrir prévia e painel de preparação.

**Indícios visíveis:** A prévia identifica agente, alvo, etapas, fontes e contexto a entregar. O detalhe do objeto oferece uma ação específica para usá-lo como alvo.

**Dúvida ou risco:** Objeto inspecionado, origem do impacto e alvo da preparação podem ser diferentes. O iniciante deve perceber isso antes de entregar; a comparação de caminhos longos aumenta o esforço.

**Limite da captura:** Não foi alterado alvo, validada preparação nem iniciada sessão. O painel não comprova execução ou entrega.

**Critério proposto para validação futura:** A pessoa prediz o alvo e o destinatário antes da ação e reconhece se apenas preparou material ou se houve entrega confirmada.

**Achados relacionados:** AT-02, AT-07.

### J11 — Confirmar o resultado de uma operação

**Intenção:** Descobrir se o trabalho foi apenas solicitado, materializado ou realmente entregue.

**Evidências e regiões:** E20, E25, E32 — Estado da operação, descrição, botão Reconciliar/Abrir operação e recibo.

**Indícios visíveis:** “Resultado não confirmado” aparece como estado explícito. Outra linha registra “Arquivos gravados no worktree”. Recibos expõem identidades diferentes da operação e do conteúdo.

**Dúvida ou risco:** Reconciliar operação não explica no ponto de ação se significa consultar, sincronizar, repetir ou reparar. O recibo técnico não basta para o iniciante prever o efeito.

**Limite da captura:** Não se verificou reconciliação, entrega, escrita de arquivos, atualização ou persistência. O nome do arquivo E25 não é prova de resultado.

**Critério proposto para validação futura:** A pessoa distingue os estados e sabe o que a ação de recuperação fará antes de acioná-la.

**Achados relacionados:** AT-07, AT-08.

### J12 — Descobrir o que precisa de revisão humana

**Intenção:** Encontrar conhecimento proposto e entender como sua aceitação difere de descoberta automática.

**Evidências e regiões:** E03, E21, E29 — Descoberta, Buscar novos fatos, aviso sobre candidatos, Revisar as que estão aguardando e entrevista de ratificação.

**Indícios visíveis:** A tela explica que descoberta cria candidatos e que encontrar afirmação não lhe atribui autoridade. Há acesso à revisão e um estado sem perguntas abertas.

**Dúvida ou risco:** Genesis, produtores, entrevista de ratificação, T0/T1 e store acumulam conceitos internos no mesmo percurso. A necessidade de uma pessoa é clara, mas o vocabulário dificulta entender a ação concreta.

**Limite da captura:** Não se executou descoberta nem se observou pergunta, aprovação, recusa ou mudança de autoridade.

**Critério proposto para validação futura:** A pessoa explica por que um candidato ainda precisa de revisão e encontra a próxima ação pertinente quando não há perguntas abertas.

**Achados relacionados:** AT-08.

## 5. Achados de UX e UI

Os impactos descritos são hipóteses proporcionais aos indícios. As recomendações são finitas e preservam distinções que as próprias telas já fazem. A classificação S2 não significa que a tarefa falhou em um teste; nenhum teste interativo ocorreu.

### AT-01 — A entrada principal não explicita qual tipo de pergunta aceita

**Categoria:** UX, Texto · **Severidade:** S2 — moderada · **Prioridade:** P1.

**Confiança:** Alta sobre a diferença de rótulos; média sobre seu efeito no primeiro uso.

**Evidência:**

- E01 — Título e descrição acima do campo Encontrar código; entradas por intenção à esquerda e percursos à direita.
- E30 — Mesmos elementos da visão geral em 1024px escuro.
- E18 — Formulário estruturado e ação Fazer uma pergunta no alto.

**Esperado:** A pessoa deve distinguir imediatamente onde buscar um objeto de código, formular uma pergunta e começar por uma tela, sem adivinhar se todas essas intenções cabem no mesmo campo.

**Observado:** A descrição inicial convida a começar por propósito, pergunta ou tela conhecida, enquanto o único campo central diz “Encontrar código...”. Os percursos por intenção são bons indícios, mas a correspondência entre esses caminhos e o campo não é explicitada. A tela de Consultas mostra uma ação separada “Fazer uma pergunta”.

**Interpretação e limite:** O campo pode ser entendido como busca restrita a arquivos, ou receber uma pergunta que seu comportamento talvez não suporte. Não foi demonstrada falha de busca nem ausência de outro acesso.

**Impacto possível:** Pode atrasar o primeiro resultado útil e aumentar tentativas em modalidades inadequadas.

**Recomendação concreta:** Revisar somente o bloco inicial: descrever o tipo de entrada realmente aceito pelo campo com um exemplo representativo e aproximar os acessos por pergunta e por tela do convite principal. Se a busca for específica de código, declarar isso; se também interpretar perguntas, comunicar essa capacidade real. Manter as três entradas orientadas por intenção.

**Critérios verificáveis de resolução:**

- O texto do campo, a ajuda próxima e os acessos disponíveis correspondem aos tipos de entrada realmente suportados.
- Em validação futura, a pessoa consegue escolher uma entrada coerente para localizar um arquivo, investigar uma pergunta e partir de uma tela sem explicação do moderador.

**Esforço relativo:** Baixo para texto/hierarquia; qualquer mudança de comportamento deve ser separada e justificada por validação.

**Dependências:** Confirmar o contrato real das entradas antes de reescrever o texto.

**Questão a validar:** Novos usuários escolhem a modalidade apropriada ou tentam resolver todas as intenções no campo central?

### AT-02 — O alvo de preparação exige comparação manual com o objeto inspecionado

**Categoria:** UX, UI, Escopo · **Severidade:** S2 — moderada · **Prioridade:** P1.

**Confiança:** Alta sobre identidades visíveis; média sobre risco de confusão.

**Evidência:**

- E01 — Faixa com projeto truncado, número 22222222, alvo do contexto e Preparar contexto.
- E13 — Painel Preparação de contexto, caminho e agente backend.
- E14 — Alvo do contexto atlas no alto, objeto atlas-route.ts no detalhe e Usar como alvo do contexto no rodapé.
- E15 — Objeto selecionado no mapa e detalhe lateral.
- E26 — Faixa compacta do alvo e seletor Escopo, cujo final do caminho não é integralmente legível.
- E30 — Alvo do contexto abreviado em 1024px.

**Esperado:** Antes de preparar ou entregar, a pessoa deve reconhecer o objeto que está lendo, o alvo que será usado e o destinatário. Identidades distintas devem permanecer distintas, mas fáceis de comparar.

**Observado:** O detalhe de atlas-route.ts convive com alvo de contexto no diretório atlas e uma ação explícita para usar a seleção como alvo. Isso é uma boa pista. Porém, a distinção depende de caminhos longos em regiões distantes. O número junto ao projeto não traz rótulo evidente na faixa. Nas variantes menores, alguns caminhos ficam abreviados ou cortados.

**Interpretação e limite:** Há diferenciação visual e textual parcial; não se afirma que o produto mistura identidades ou muda o alvo automaticamente. A dificuldade é prever a consequência usando apenas a síntese apresentada.

**Impacto possível:** Pode levar a preparar um escopo maior ou diferente do imaginado, ou a abandonar a ação por incerteza. Esse resultado não foi observado.

**Recomendação concreta:** Mostrar nome curto e tipo do alvo junto ao botão, mantendo o caminho completo inspecionável. Quando seleção e alvo forem distintos, explicitar essa diferença perto da ação já existente “Usar como alvo do contexto”. Identificar o número da leitura/revisão segundo seu significado real. Na prévia, preservar a confirmação de alvo e agente antes da etapa de entrega. Em controles estreitos, priorizar também o segmento final do caminho.

**Critérios verificáveis de resolução:**

- A tela de seleção e a prévia permitem identificar separadamente alvo, objeto em leitura e agente, sem depender de comparar duas cadeias truncadas.
- O identificador numérico tem um rótulo coerente com sua semântica real.
- Em 390px e 1024px, a identidade completa pode ser consultada e o nome final do alvo continua identificável.
- Em validação futura, a pessoa prediz corretamente qual alvo será preparado quando o objeto selecionado for diferente.

**Esforço relativo:** Baixo a médio: síntese e apresentação de identidades; não requer fundir conceitos.

**Dependências:** Definir os nomes dos conceitos existentes e seu significado para o usuário. Coordenar com AT-05 para preservar área útil.

**Questão a validar:** Ao inspecionar um arquivo, a pessoa presume que Preparar contexto o usará automaticamente?

### AT-03 — Classificação, autoria, atualização e prova precisam de uma leitura conjunta

**Categoria:** UX, Confiança, Texto · **Severidade:** S2 — moderada · **Prioridade:** P1.

**Confiança:** Alta sobre a coexistência dos estados; média sobre a interpretação de usuários.

**Evidência:**

- E10 — Lista de Fatos: T1/T2, Em dia/Alterado, filtro Autoridade e indicadores.
- E11 — Painel Fatos: T1 Governante, Estado de autoria ADVISORY e Prova Sem prova registrada.
- E19 — Resultado de consulta com T1 Governante, T2 Advisory e Cobertura parcial.

**Esperado:** A pessoa deve separar o papel atribuído a uma afirmação, seu estado de origem/autoria, sua atualização e a prova disponível, sem concluir que um rótulo favorável garante todos os demais.

**Observado:** A mesma afirmação em E11 aparece como T1/Governante enquanto o painel registra ADVISORY e ausência de prova. Outros estados usam “Em dia”, “Alterado” e “Cobertura parcial”. Os campos estão nomeados, mas a relação entre os eixos não é explicada no enquadramento.

**Interpretação e limite:** Essa combinação pode ser legítima. O achado é de compreensão, não de inconsistência na regra de autoridade. Um usuário pode ler Governante ou Em dia como validação suficiente e não entender o alcance de ADVISORY ou Sem prova.

**Impacto possível:** A interpretação inadequada pode afetar uma decisão de engenharia baseada na afirmação. A ocorrência e a frequência precisam ser medidas com usuários.

**Recomendação concreta:** Adicionar uma síntese curta no detalhe que explique os eixos usando os valores do registro, sem promover nem rebaixar sua autoridade. Oferecer definição próxima para T1/T2 e para o estado de autoria. Conservar “Sem prova registrada” como limite explícito. Usar nomes consistentes nas listas e nos resultados de consulta.

**Critérios verificáveis de resolução:**

- O detalhe explica o significado e a origem de cada eixo, e nenhuma classificação visual implica prova inexistente.
- O mesmo valor recebe o mesmo nome na lista, no detalhe e na consulta, ressalvadas diferenças de alcance explicitadas.
- Em validação futura, a pessoa consegue explicar por que um item classificado como Governante ainda pode não ter prova registrada e sabe onde investigar a fonte.

**Esforço relativo:** Médio: exige acordo semântico e redação consistente; a implementação visual pode ser pequena.

**Dependências:** Esclarecer a semântica real de classificação, autoria, prova e atualização com responsáveis pelo domínio, fora desta avaliação.

**Questão a validar:** A pessoa percebe os limites antes de usar a afirmação, e consegue distinguir autoridade de comprovação?

### AT-04 — Contagens próximas não esclarecem se medem o mesmo conjunto

**Categoria:** UX, UI, Contagens · **Severidade:** S2 — moderada · **Prioridade:** P1.

**Confiança:** Alta sobre as contagens visíveis; baixa sobre a causa de sua diferença.

**Evidência:**

- E14 — Cartão atlas-route.ts: Arquivo 4 fatos; painel do mesmo objeto: aba Fatos 5.
- E15 — Mesma combinação 4 fatos/Fatos 5.
- E16 — Relações 6 no mapa e rodapé Consumidores 1 / Dependências 0.

**Esperado:** Uma contagem deve deixar claro seu objeto, alcance e filtros. Se dois números se referem a conjuntos diferentes, a distinção precisa ser legível sem investigar a implementação.

**Observado:** O cartão de atlas-route.ts informa 4 fatos e o painel lateral mostra Fatos 5. O mapa apresenta Relações 6 e um resumo com 1 consumidor e 0 dependências. As capturas não trazem uma definição próxima dos denominadores.

**Interpretação e limite:** Podem ser conjuntos válidos e distintos: diretos, relacionados, internos, externos ou outro recorte. Não há base para afirmar erro de cálculo, dados desatualizados ou contagem incorreta. Tampouco se compara o total 8 de E10 ao resultado 6 de E19 como se fossem o mesmo estado.

**Impacto possível:** A diferença sem explicação pode parecer inconsistência e dificultar saber se toda a informação relevante foi examinada.

**Recomendação concreta:** Documentar o denominador real de cada número e apresentá-lo no rótulo ou em ajuda acessível no ponto de leitura. Se as contagens deveriam medir o mesmo conjunto, alinhá-las; se medem conjuntos distintos, nomear a distinção. Não acrescentar categorias que os dados não sustentem.

**Critérios verificáveis de resolução:**

- Cada par de contagens nesta evidência tem uma explicação verificável de alcance, filtros e atualização.
- A apresentação deixa explícito quando totais não devem coincidir.
- Uma validação com conjuntos conhecidos confirma a definição; um iniciante consegue explicar por que os números diferem sem orientação do moderador.

**Esforço relativo:** Médio: primeiro esclarecer a regra; depois ajustar rótulos ou cálculo conforme a evidência real.

**Dependências:** Definições de fatos e relações por superfície. Pode compartilhar vocabulário com AT-03.

**Questão a validar:** A pessoa interpreta 4/5 como diferença de alcance ou como perda/duplicação de dados?

### AT-05 — A área útil do mapa é pequena diante das camadas de contexto

**Categoria:** UI, UX, Densidade · **Severidade:** S2 — moderada · **Prioridade:** P2.

**Confiança:** Alta sobre a composição; média sobre o custo de exploração.

**Evidência:**

- E14 — Mapa/lista entre barras superiores, contêiner de diretório, consumidor e painel de detalhes.
- E15 — Cartões v2, atlas-route.ts e atlas.tsx; parte inferior do terceiro cartão fora da janela interna.
- E16 — Cartões parcialmente enquadrados no alto e pistas 2 objetos acima / Mais 1 objeto abaixo.

**Esperado:** No trabalho de entender relações, nomes de origem, destino e seleção precisam estar legíveis dentro de uma área que sustente a tarefa. Navegação e identidade devem orientar sem dominar a superfície de exploração.

**Observado:** Mesmo em 1440 × 900, a interface reúne navegação global, navegação Atlas, faixa de contexto, subabas, breadcrumb, título, estado de cobertura, controles do mapa, quadro de diretório e detalhe lateral. A janela do mapa mostra cartões parcialmente visíveis e indicadores de conteúdo acima/abaixo. A legenda de direção e o painel textual da relação são boas compensações.

**Interpretação e limite:** Há indicação honesta de conteúdo adicional; não se afirma que seja inacessível. Ainda assim, o usuário precisa alternar entre vários planos para reconstruir uma relação simples.

**Impacto possível:** Pode aumentar esforço de orientação e reduzir a compreensão do conjunto, sobretudo com mais dados do que os mostrados nas fixtures.

**Recomendação concreta:** Aplicar uma revisão finita ao modo de exploração: compactar metadados repetidos do cabeçalho, ampliar a janela do mapa e preservar o item selecionado com nome completo quando detalhes estiverem abertos. Manter Mapa/Lista, legenda e indicadores de conteúdo fora da área. Aproveitar o controle de expansão já visível e verificar sua descoberta; não adicionar uma nova camada de controles sem necessidade.

**Critérios verificáveis de resolução:**

- No cenário representativo de 1440 × 900, seleção e relação em foco mantêm origem/destino legíveis sem um cartão cortado como única identificação.
- O usuário consegue reconhecer o caminho para ampliar a exploração e a existência de objetos fora da janela.
- A revisão não remove a identidade do escopo, a direção da relação nem o acesso aos detalhes.

**Esforço relativo:** Médio: ajuste de distribuição espacial e hierarquia nas superfícies existentes.

**Dependências:** AT-02 define o contexto mínimo que precisa permanecer visível. Validar com dados maiores após a proposta visual.

**Questão a validar:** A pessoa encontra e explica uma relação sem perder o objeto selecionado ou confundir rolagens?

### AT-06 — O vazio de memória informa a condição, mas pouco ajuda a continuar

**Categoria:** UX, Estado vazio · **Severidade:** S2 — moderada · **Prioridade:** P2.

**Confiança:** Alta sobre a mensagem; média sobre a necessidade de recuperação.

**Evidência:**

- E08 — Agente selecionado em E08 e card Nenhum checkpoint para mostrar.
- E07 — Alternativas visíveis de agente e de tipo de memória.

**Esperado:** Um estado vazio deve dizer o que está vazio, por que isso pode acontecer no contexto atual e qual próximo passo disponível faz sentido.

**Observado:** A tela diz que checkpoints aparecem quando a “fonte nativa de memória os disponibiliza”. Os outros agentes e o modo Memória do projeto continuam visíveis, mas o card não relaciona essas alternativas ao vazio nem define a condição em termos de uso.

**Interpretação e limite:** A condição pode ser normal. Não há evidência de falha de carregamento ou de ausência global de checkpoints; o vazio está associado ao agente e modo exibidos.

**Impacto possível:** Um iniciante pode esperar uma atualização automática indefinida, procurar uma ação de criação inexistente nesse contexto ou interpretar o vazio como erro.

**Recomendação concreta:** Nomear o agente e o alcance na mensagem e oferecer um próximo passo contextual já suportado, como consultar memória do projeto ou escolher outro agente. Explicar em linguagem simples quando registros aparecem. Não prometer criar, sincronizar ou atualizar se essas ações não existirem.

**Critérios verificáveis de resolução:**

- A mensagem identifica agente/alcance e distingue ausência de registros de erro ou carregamento.
- Há ao menos uma orientação concreta e verdadeira para continuar, usando ações existentes.
- Em validação futura, a pessoa não fica sem saber o próximo passo e não interpreta o vazio como perda de dados sem evidência.

**Esforço relativo:** Baixo: conteúdo e um acesso contextual, se adequado.

**Dependências:** Confirmar quando a fonte disponibiliza checkpoints e quais alternativas realmente estão disponíveis.

**Questão a validar:** Diante do agente sem checkpoints, o iniciante consegue continuar por conta própria?

### AT-07 — Reconciliar operação não permite prever a ação de recuperação

**Categoria:** UX, Feedback, Ações · **Severidade:** S2 — moderada · **Prioridade:** P1.

**Confiança:** Alta sobre o rótulo; média sobre seu efeito no comportamento.

**Evidência:**

- E20 — Resultado não confirmado, Reconciliar operação, descrição e recibo recolhido.
- E25 — Operação não confirmada com recibo aberto e outra linha Arquivos gravados no worktree.
- E32 — Equivalente inglês Outcome not confirmed / Reconcile operation.

**Esperado:** Ao ver um resultado não confirmado, a pessoa deve saber o que a ação oferecida fará e que evidência permitirá reconhecer a resolução, sem supor repetição ou entrega.

**Observado:** O estado de incerteza é explícito e deve ser preservado. O botão “Reconciliar operação” não descreve no ponto de ação se consulta registros, sincroniza, repete, repara ou abre inspeção. O recibo expõe identificadores, mas não esclarece o próximo efeito.

**Interpretação e limite:** O botão pode ter comportamento correto e oferecer explicações ao abrir. Isso não foi observado. O risco aqui é a expectativa antes de agir, não a execução em si.

**Impacto possível:** Pode levar a evitar uma recuperação útil ou a acioná-la esperando um efeito diferente. Sem teste, não se afirma duplicação de operação.

**Recomendação concreta:** Usar um verbo que descreva o efeito real ou acrescentar uma frase curta junto à ação. Explicar quando houver nova consulta, tentativa ou apenas inspeção, conforme o comportamento verdadeiro. Após a ação, apresentar estado atual, limite da evidência e um acesso à origem ou destino pertinente. Manter Resultado não confirmado enquanto não houver confirmação.

**Critérios verificáveis de resolução:**

- Antes da ação, o texto permite prever seu efeito e se haverá nova execução.
- Depois de uma execução real futura, cada resultado possível apresenta estado e próximo passo coerentes com a evidência disponível.
- A distinção entre solicitação, materialização de arquivos e entrega confirmada permanece explícita.

**Esforço relativo:** Baixo a médio, dependendo do feedback já existente na interação não observada.

**Dependências:** Confirmar o contrato real de reconciliação e seus possíveis resultados. Usar a terminologia definida em AT-03 e AT-08.

**Questão a validar:** O usuário entende reconciliação como leitura, repetição ou reparo? A expectativa corresponde ao efeito real?

### AT-08 — Termos internos se acumulam antes de o iniciante formar o vocabulário do produto

**Categoria:** UX, Texto, Aprendizagem · **Severidade:** S1 — baixa · **Prioridade:** P2.

**Confiança:** Alta sobre os termos; média sobre a familiaridade do público real.

**Evidência:**

- E02 — Título Biblioteca Genesis e contagens.
- E03 — Documento expandido: Genesis ROOT, Manifesto, Artefato, Resultado, Corpo e Recibo.
- E18 — Consultas, Leitura e Executar leitura.
- E21 — Mais produtores, entrevista de ratificação, T0/T1 e store.
- E24 — Origem registrada: Manifesto da leitura, Digest da leitura de memória e Ref.

**Esperado:** Termos específicos do Atlas devem ter uma definição curta quando necessários à decisão; metadados de auditoria podem manter seus nomes técnicos em uma camada claramente identificada.

**Observado:** As telas combinam conceitos de domínio, palavras genéricas com sentido especializado e vocabulário interno. O trecho “novas aparecem conforme o store muda” expõe diretamente uma expressão de implementação. Parte dos metadados está corretamente em regiões expansíveis, que não devem ser confundidas com conteúdo inicial obrigatório.

**Interpretação e limite:** Usuários técnicos podem conhecer alguns termos, como checkpoint e ownership. O problema não é o inglês em si nem o uso de nomes de arquivos: é precisar inferir significados próprios do produto para escolher a ação.

**Impacto possível:** Pode aumentar a carga de aprendizagem e favorecer interpretações erradas de leitura, aprovação e resultado.

**Recomendação concreta:** Fazer uma revisão editorial limitada aos termos Genesis, leitura, produtor, ratificação, manifesto/digest e store nas superfícies citadas. Definir conceitos necessários com uma frase curta; substituir linguagem interna por descrição de uso; manter identidades técnicas completas em detalhes de auditoria. Não traduzir conteúdo original de fonte como se fosse texto da interface.

**Critérios verificáveis de resolução:**

- Cada termo necessário à decisão tem significado consistente e explicação alcançável no contexto.
- A interface não usa store como explicação de comportamento para o iniciante.
- Metadados técnicos e conteúdo preservado continuam acessíveis e distinguíveis do texto da interface.
- Em validação futura, a pessoa descreve a ação esperada sem precisar aprender os nomes internos previamente.

**Esforço relativo:** Baixo a médio: inventário editorial curto e decisão semântica.

**Dependências:** Alinhamento com AT-03 e AT-07 para não criar sinônimos contraditórios.

**Questão a validar:** Quais termos o público real já conhece, e quais precisam de explicação no ponto de uso?

## 6. Leitura transversal da interface

### Hierarquia e navegação

O título e os blocos por intenção dão uma entrada compreensível na visão geral. A Biblioteca também separa título, busca, temas e resultados com clareza. No mapa, a soma das camadas de navegação, identidade, controles e detalhe reduz o espaço dedicado à relação que está sendo entendida. A diferença entre essas telas justifica uma intervenção localizada, e não um redesenho global da navegação. [E01](evidence/first-use/screenshots/atlas-v2-synthetic-home-1440-light.png), [E02](evidence/ux-closeout/screenshots/atlas-v2-library-overview-1440.png), [E14](evidence/first-use/screenshots/atlas-v2-synthetic-map-list-1440-light.png), [E15](evidence/first-use/screenshots/atlas-v2-synthetic-map-selection-1440-light.png), [E16](evidence/first-use/screenshots/atlas-v2-synthetic-map-relation-1440-light.png)

### Agrupamento

Ownership agrupa responsabilidade e acesso em blocos explicitamente distintos; Memória separa agente de projeto/tarefa. Esses agrupamentos ajudam a aprender conceitos. Na apresentação de confiança, campos também estão separados, mas falta uma síntese da relação entre eles. Separar visualmente é necessário, porém não basta para explicar o significado. [E07](evidence/ux-closeout/screenshots/atlas-v2-synthetic-memory-1440-light.png), [E09](evidence/first-use/screenshots/atlas-v2-synthetic-memory-checkpoint-1440-light.png), [E11](evidence/first-use/screenshots/atlas-v2-synthetic-fact-detail-1440-light.png), [E12](evidence/ux-closeout/screenshots/atlas-v2-synthetic-ownership-1440-light.png), [E26](evidence/ux-closeout/screenshots/atlas-v2-synthetic-ownership-390-dark.png)

### Densidade e espaço

Biblioteca e fonte usam bastante espaço livre, coerente com pouco conteúdo na fixture; isso não é defeito por si só. Já o mapa impõe uma janela interna pequena com cartões parciais mesmo em tela larga. O documento técnico expandido é denso, mas a captura não demonstra que essa expansão seja obrigatória no primeiro uso. A prioridade é reduzir competição entre camadas, mantendo detalhes quando procurados. [E02](evidence/ux-closeout/screenshots/atlas-v2-library-overview-1440.png), [E03](evidence/ux-closeout/screenshots/atlas-v2-genesis-expanded-1440.png), [E06](evidence/ux-closeout/screenshots/atlas-v2-library-source-1440.png), [E14](evidence/first-use/screenshots/atlas-v2-synthetic-map-list-1440-light.png), [E16](evidence/first-use/screenshots/atlas-v2-synthetic-map-relation-1440-light.png), [E29](evidence/ux-closeout/screenshots/atlas-v2-genesis-expanded-390.png)

### Contraste de importância e estados

Botões azuis destacam ações como Preparar contexto e Executar leitura. Seleções usam fundo/borda e estados usam rótulos textuais, como Resultado não confirmado e Arquivos gravados no worktree, além da cor. Isso é uma boa base de comunicação. Não foram calculadas razões de contraste nem demonstrada distinção suficiente para todas as condições visuais; qualquer afirmação de conformidade seria indevida. [E01](evidence/first-use/screenshots/atlas-v2-synthetic-home-1440-light.png), [E07](evidence/ux-closeout/screenshots/atlas-v2-synthetic-memory-1440-light.png), [E18](evidence/first-use/screenshots/atlas-v2-synthetic-query-composer-1440-light.png), [E20](evidence/first-use/screenshots/atlas-v2-synthetic-activity-1440-light.png), [E25](evidence/ux-closeout/screenshots/atlas-v2-synthetic-activity-materialized-state-action-1440-light.png), [E31](evidence/ux-closeout/screenshots/atlas-v2-synthetic-english-default-memory-1440-dark.png), [E32](evidence/ux-closeout/screenshots/atlas-v2-synthetic-english-default-activity-1440-dark.png)

### Superfícies e profundidade

Cartões, campos, painéis laterais e regiões expansíveis oferecem camadas reconhecíveis. O diálogo de salvar usa título, explicação, campo e ações separadas, com fundo visualmente atenuado; a composição torna a tarefa principal evidente. No mapa, múltiplas caixas aninhadas demandam maior esforço para distinguir área de exploração, contêiner do diretório, seleção e detalhe. Não foi testado o comportamento de foco, fechamento ou interação com o fundo. [E13](evidence/first-use/screenshots/atlas-v2-synthetic-context-preview-1440-light.png), [E14](evidence/first-use/screenshots/atlas-v2-synthetic-map-list-1440-light.png), [E15](evidence/first-use/screenshots/atlas-v2-synthetic-map-selection-1440-light.png), [E16](evidence/first-use/screenshots/atlas-v2-synthetic-map-relation-1440-light.png), [E22](evidence/first-use/screenshots/atlas-v2-synthetic-query-save-dialog-1440-light.png)

### Texto e legibilidade de identidades

O produto alterna linguagem orientada a objetivos com vocabulário técnico de auditoria. Caminhos monoespaçados tornam a natureza da informação reconhecível, mas rótulos sem nome humano e segmentos finais truncados dificultam identificação rápida. É melhor resumir e permitir inspeção completa do que esconder a procedência. IDs sintéticos e frases de fixture não foram julgados como conteúdo editorial real de produção. [E01](evidence/first-use/screenshots/atlas-v2-synthetic-home-1440-light.png), [E03](evidence/ux-closeout/screenshots/atlas-v2-genesis-expanded-1440.png), [E17](evidence/first-use/screenshots/atlas-v2-synthetic-impact-1440-light.png), [E21](evidence/first-use/screenshots/atlas-v2-synthetic-discovery-empty-1440-light.png), [E24](evidence/first-use/screenshots/atlas-v2-synthetic-memory-checkpoint-origin-1440-light.png), [E26](evidence/ux-closeout/screenshots/atlas-v2-synthetic-ownership-390-dark.png)

### Ações e feedback

Os retornos da Biblioteca, as ações no detalhe do objeto e o diálogo de salvamento são pistas concretas. A preparação informa etapas e Atividade expõe incerteza de resultado; essas distinções precisam sobreviver a qualquer simplificação. A necessidade principal é explicar a consequência de Reconciliar operação. A ausência de uma confirmação posterior no conjunto de capturas é uma lacuna de evidência, não prova de falta de feedback. [E05](evidence/ux-closeout/screenshots/atlas-v2-library-observation-1440.png), [E06](evidence/ux-closeout/screenshots/atlas-v2-library-source-1440.png), [E13](evidence/first-use/screenshots/atlas-v2-synthetic-context-preview-1440-light.png), [E14](evidence/first-use/screenshots/atlas-v2-synthetic-map-list-1440-light.png), [E20](evidence/first-use/screenshots/atlas-v2-synthetic-activity-1440-light.png), [E22](evidence/first-use/screenshots/atlas-v2-synthetic-query-save-dialog-1440-light.png), [E25](evidence/ux-closeout/screenshots/atlas-v2-synthetic-activity-materialized-state-action-1440-light.png)

### Telas estreitas, tema escuro e idioma

Em 390px, os blocos de Ownership se empilham, a origem de memória quebra caminhos e o trecho de fonte permanece legível com retorno visível. O seletor de escopo de Ownership não deixa ver integralmente seu final. Em 1024px escuro, a navegação global aparece compacta e o alvo é abreviado. As duas capturas em inglês apresentam rótulos de interface em inglês e conteúdo preservado em português; isso não basta para diagnosticar problema de localização. Não se extrapola a amostra para todos os tamanhos, idiomas ou critérios de acessibilidade. [E26](evidence/ux-closeout/screenshots/atlas-v2-synthetic-ownership-390-dark.png), [E27](evidence/ux-closeout/screenshots/atlas-v2-synthetic-memory-checkpoint-origin-390-light.png), [E28](evidence/ux-closeout/screenshots/atlas-v2-library-source-390.png), [E29](evidence/ux-closeout/screenshots/atlas-v2-genesis-expanded-390.png), [E30](evidence/first-use/screenshots/atlas-v2-synthetic-home-1024-dark.png), [E31](evidence/ux-closeout/screenshots/atlas-v2-synthetic-english-default-memory-1440-dark.png), [E32](evidence/ux-closeout/screenshots/atlas-v2-synthetic-english-default-activity-1440-dark.png)

## 7. O que preservar

### PRES-01 — Entradas orientadas por intenção

Os caminhos da visão geral traduzem funções em perguntas que uma pessoa realmente pode ter. [E01](evidence/first-use/screenshots/atlas-v2-synthetic-home-1440-light.png), [E30](evidence/first-use/screenshots/atlas-v2-synthetic-home-1024-dark.png)

**Ao revisar:** Ajustar a busca sem substituir essas entradas por uma coleção de nomes técnicos.

### PRES-02 — Retorno e procedência em Biblioteca

Voltar aos resultados/à observação, título da fonte e localização no código constroem um percurso legível. [E05](evidence/ux-closeout/screenshots/atlas-v2-library-observation-1440.png), [E06](evidence/ux-closeout/screenshots/atlas-v2-library-source-1440.png), [E28](evidence/ux-closeout/screenshots/atlas-v2-library-source-390.png)

**Ao revisar:** Preservar contexto de retorno na interação real e manter a ressalva sobre a associação dos trechos.

### PRES-03 — Distinção entre responsabilidade e acesso

Os dois conceitos são apresentados lado a lado com explicações que evitam equivalência indevida. [E12](evidence/ux-closeout/screenshots/atlas-v2-synthetic-ownership-1440-light.png), [E26](evidence/ux-closeout/screenshots/atlas-v2-synthetic-ownership-390-dark.png)

**Ao revisar:** Não reduzir os dois blocos a um único rótulo de proprietário autorizado.

### PRES-04 — Honestidade sobre limites e resultados

Checkpoint armazenado, cobertura parcial, histórico não registrado e resultado não confirmado são estados diferentes e explicitados. [E09](evidence/first-use/screenshots/atlas-v2-synthetic-memory-checkpoint-1440-light.png), [E11](evidence/first-use/screenshots/atlas-v2-synthetic-fact-detail-1440-light.png), [E17](evidence/first-use/screenshots/atlas-v2-synthetic-impact-1440-light.png), [E20](evidence/first-use/screenshots/atlas-v2-synthetic-activity-1440-light.png), [E23](evidence/first-use/screenshots/atlas-v2-synthetic-impact-history-empty-1440-light.png), [E25](evidence/ux-closeout/screenshots/atlas-v2-synthetic-activity-materialized-state-action-1440-light.png)

**Ao revisar:** Simplificar linguagem sem transformar incerteza em sucesso, nem ausência de histórico em prova de inexistência.

### PRES-05 — Inspeção progressiva de evidências

Origem registrada, recibos e evidência original podem ser aprofundados sem obrigar toda tela a exibir todos os identificadores. [E05](evidence/ux-closeout/screenshots/atlas-v2-library-observation-1440.png), [E06](evidence/ux-closeout/screenshots/atlas-v2-library-source-1440.png), [E24](evidence/first-use/screenshots/atlas-v2-synthetic-memory-checkpoint-origin-1440-light.png), [E25](evidence/ux-closeout/screenshots/atlas-v2-synthetic-activity-materialized-state-action-1440-light.png), [E27](evidence/ux-closeout/screenshots/atlas-v2-synthetic-memory-checkpoint-origin-390-light.png)

**Ao revisar:** Aprimorar síntese mantendo dados e limites acessíveis; não tratar metadados expandidos como ruído dispensável.

### PRES-06 — Prévia antes de entrega e descrição do salvamento

A preparação mostra alvo/agente e etapas; o diálogo explica que a investigação preserva resultado e referências. [E13](evidence/first-use/screenshots/atlas-v2-synthetic-context-preview-1440-light.png), [E22](evidence/first-use/screenshots/atlas-v2-synthetic-query-save-dialog-1440-light.png)

**Ao revisar:** Manter a possibilidade de revisar e a diferença entre prévia, registro preservado e execução posterior.

### PRES-07 — Alternativas para compreender relações

Mapa/Lista, legenda direcional e painel Origem/Depende de oferecem formas complementares de leitura. [E14](evidence/first-use/screenshots/atlas-v2-synthetic-map-list-1440-light.png), [E15](evidence/first-use/screenshots/atlas-v2-synthetic-map-selection-1440-light.png), [E16](evidence/first-use/screenshots/atlas-v2-synthetic-map-relation-1440-light.png)

**Ao revisar:** Ampliar área útil sem apagar os apoios textuais da representação gráfica.

## 8. Priorização por impacto, esforço e dependências

Oito achados finitos. As estimativas são relativas e não foram calculadas a partir do código. Não há recomendação de nova arquitetura, nova plataforma ou expansão indiscriminada de funções.

| Achado | Impacto previsto | Esforço relativo | Dependência principal | Ordem sugerida |
|---|---|---|---|---|
| AT-03 | Alto para interpretar confiança | Médio | Definição dos eixos | Primeira rodada: semântica |
| AT-02 | Alto para prever alvo de ação | Baixo–médio | Nomes de identidades e contexto mínimo | Primeira rodada: semântica e apresentação |
| AT-07 | Alto para prever recuperação | Baixo–médio | Contrato da ação | Primeira rodada: ação e feedback |
| AT-01 | Médio–alto para primeiro resultado útil | Baixo | Tipos de entrada suportados | Primeira rodada: entrada |
| AT-04 | Médio para confiança e cobertura | Médio | Denominadores de contagens | Primeira rodada: explicação de dados |
| AT-05 | Médio para exploração de relações | Médio | AT-02 e cenários representativos | Segunda rodada: composição |
| AT-06 | Médio para recuperação do vazio | Baixo | Alternativas reais de memória | Segunda rodada: continuidade |
| AT-08 | Baixo–médio para aprendizagem | Baixo–médio | AT-03 e AT-07 | Acompanhar as duas rodadas editoriais |

### 1. Tornar decisões compreensíveis

**Entrega proposta:** Conjunto pequeno de textos e sínteses para entrada, alvo, confiança, contagens e reconciliação, com definição dos conceitos usada em todas as superfícies.

**Achados:** AT-01, AT-02, AT-03, AT-04, AT-07, AT-08.

**Critério proposto de conclusão dessa rodada:** Cada decisão tem texto que corresponde ao comportamento real, e as distinções de evidência permanecem explícitas.

### 2. Dar continuidade e espaço à tarefa

**Entrega proposta:** Composição revisada do mapa, identificação de caminhos nos tamanhos observados e estado vazio de memória com orientação concreta.

**Achados:** AT-02, AT-05, AT-06.

**Critério proposto de conclusão dessa rodada:** A seleção/relação é legível no enquadramento representativo e o vazio não deixa a pessoa sem próxima ação.

### 3. Validar primeiro uso com pessoas

**Entrega proposta:** Sessões formativas com iniciantes reais e registros de interpretação, escolhas e erros, seguidas de ajustes restritos aos problemas observados.

**Achados:** AT-01, AT-02, AT-03, AT-04, AT-05, AT-06, AT-07, AT-08.

**Critério proposto de conclusão dessa rodada:** Os critérios abaixo são avaliados em interação real; nenhum resultado é presumido a partir deste relatório.

## 9. Roteiro de validação futura com usuários

**Status:** Roteiro proposto para trabalho futuro. Não é execução de testes, condição nova de aprovação do projeto ou exigência para concluir esta entrega.

**Objetivo:** Verificar se as interpretações previstas neste relatório se sustentam, se as soluções reduzem hesitação e se preservam compreensão de fonte, estado e consequência.

**Participantes:** Compatibilização pela coordenação: manter as cinco pessoas e as duas tarefas do protocolo AT2-UX-FIND já previsto. A meta por tarefa é pelo menos quatro sucessos em cinco, em até 240 segundos, sem orientação e com objeto e evidência corretos. A coleta permanece em 0/5; esta avaliação por agente não conta como participante. Os cenários abaixo são sugestões exploratórias para observar confusões, sem ampliar automaticamente a amostra ou o gate.

### Preparação

- Usar a versão executável correspondente ao conjunto revisado e registrar ambiente, tamanho de tela, tema e versão. Se o Desktop for alvo do produto, observá-lo diretamente.
- Preparar dados coerentes e representativos, com pelo menos um objeto selecionado diferente do alvo de contexto, uma afirmação sem prova, contagens de alcances diferentes e uma operação sem confirmação.
- Iniciar pela entrada real do candidato e pelo estado fixado no protocolo de avaliação. Não confundir a visão geral E01, escolhida nesta inspeção estática, com uma chegada natural observada. Registrar a interpretação inicial antes de explicar o produto.
- Distribuir tarefas entre participantes para evitar que uma longa sessão ensine todas as respostas antes de medir o primeiro uso; registrar a ordem e o efeito de aprendizagem.
- Não usar nomes de menus no enunciado da tarefa. Pedir que a pessoa verbalize expectativa antes de ações que mudam estado.

### Cenários de observação

#### V01 — J01, J08

**Enunciado sugerido:** Você quer descobrir como uma parte conhecida da interface se relaciona com o código e responder a uma pergunta sobre ela. Mostre por onde começaria.

**Observar:** Entendimento da promessa, modalidade escolhida, expectativa sobre o campo e chegada a informação útil.

**Critério proposto:** A entrada escolhida corresponde à intenção sem explicação do moderador.

#### V02 — J02, J04

**Enunciado sugerido:** Encontre uma afirmação que possa orientar uma mudança e explique por que você confiaria ou não nela.

**Observar:** Fonte, classificação, autoria, atualização, cobertura e prova; falsas equivalências.

**Critério proposto:** A pessoa reconhece a ausência de prova quando apresentada e não trata classificação ou atualização como comprovação.

#### V03 — J05, J06, J07

**Enunciado sugerido:** Você precisa alterar um arquivo. Descubra quem o mantém, de que ele depende e quem pode ser afetado.

**Observar:** Separação responsabilidade/acesso, direção das relações, entendimento das revisões e limites do impacto.

**Critério proposto:** A pessoa identifica origem/destino e responsável, explica que responsabilidade não concede acesso e reconhece cobertura parcial.

#### V04 — J03

**Enunciado sugerido:** Retome o trabalho registrado por um agente. Se não houver checkpoints, mostre o que faria a seguir.

**Observar:** Projeto/tarefa, troca de agente, interpretação do vazio e limite do checkpoint.

**Critério proposto:** A pessoa encontra uma alternativa válida e não toma o registro como prova de execução.

#### V05 — J10, J11

**Enunciado sugerido:** Prepare material para um agente, confira o alvo e depois diga se a operação teve o resultado esperado.

**Observar:** Predição de alvo/destinatário, diferença entre prévia e entrega, entendimento da recuperação.

**Critério proposto:** A pessoa prediz corretamente alvo e efeito da ação, e reconhece ausência de confirmação sem inventar sucesso.

#### V06 — J09, J12

**Enunciado sugerido:** Preserve uma investigação para retomar depois e encontre o que ainda depende de revisão humana.

**Observar:** Salvamento, confirmação, recuperação, candidatos e aceitação.

**Critério proposto:** A pessoa recupera o registro preservado e distingue descoberta de aceitação humana.

### Medidas a registrar

- Compreensão inicial em palavras da pessoa e expectativa declarada antes da primeira ação.
- Escolha inicial, conclusão independente, conclusão com ajuda, abandono e interpretação incorreta — registrar categorias separadas.
- Tempo e passos, se medidos no estudo futuro, como observações do percurso; não tratar rapidez isolada como compreensão.
- Erros de alvo, confusão de autoridade/prova, confusão de responsabilidade/acesso e leitura indevida de resultado como confirmado.
- Capacidade de encontrar a fonte, reconhecer limites e retomar a investigação salva.
- Conforto de leitura e operação em tela larga e estreita; teclado, foco, leitor de tela e contraste em verificação específica.

### Regras propostas para decisões da rodada

- Ao avaliar uma revisão futura, conferir se os rótulos descrevem o comportamento real nos estados usados no cenário.
- Qualquer interpretação de prova inexistente, alvo incorreto ou entrega não confirmada como sucesso requer revisão do desenho ou do texto e nova observação do caso.
- Para o gate já previsto, preservar as metas por tarefa do AT2-UX-FIND: pelo menos quatro sucessos em cinco pessoas, em até 240 segundos, sem orientação e com objeto e evidência corretos. Observações exploratórias adicionais não constituem novos gates nem percentuais de qualidade do produto.
- Problemas isolados de vocabulário ou composição devem ser priorizados por consequência e repetição, e não apenas por preferência estética.
- Encerrar a rodada quando os riscos definidos tiverem evidência suficiente para uma decisão; não ampliar testes indefinidamente sem uma dúvida concreta.

**Acessibilidade:** Validar contraste com valores reais, nomes acessíveis, ordem de foco, teclado, regiões roláveis, zoom e leitores de tela. Os PNGs não permitem certificar esses itens. A validação deve avaliar as superfícies efetivamente alteradas e os percursos centrais.

**Saídas esperadas:** Registro de participantes e tarefas, evidências de comportamento, lista de problemas confirmados/refutados, decisões e critérios reavaliados. Aceite humano deve ser um registro próprio, com responsável e alcance explícitos.

## 10. Inventário de todas as imagens inspecionadas

**Total exato: 32.** Todos os arquivos abaixo foram abertos e observados pelo avaliador. Nenhum outro PNG foi contabilizado. Inventário de origem normalizado e verificado: [evidence-index.json](evidence/first-use/evidence-index.json).

Hashes copiados do inventário fornecido; não recalculados por este avaliador. Os hashes estão no JSON equivalente, junto às dimensões, ao status de inspeção e à observação de cada imagem.

### E01 — atlas-v2-synthetic-home-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-home-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-home-1440-light.png)

**Conteúdo observado:** Página geral: benefício, busca por código, entradas por intenção, percursos e alvo do contexto.

### E02 — atlas-v2-library-overview-1440.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-library-overview-1440.png](evidence/ux-closeout/screenshots/atlas-v2-library-overview-1440.png)

**Conteúdo observado:** Biblioteca Genesis: busca, temas, abas de observações/documentos e um resultado.

### E03 — atlas-v2-genesis-expanded-1440.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-genesis-expanded-1440.png](evidence/ux-closeout/screenshots/atlas-v2-genesis-expanded-1440.png)

**Conteúdo observado:** Documento Genesis expandido dentro de Operação: metadados, fontes, limites e acesso à revisão de candidatos.

### E04 — atlas-v2-library-results-1440.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-library-results-1440.png](evidence/ux-closeout/screenshots/atlas-v2-library-results-1440.png)

**Conteúdo observado:** Biblioteca com termo preenchido e contagens apresentadas nos resultados.

### E05 — atlas-v2-library-observation-1440.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-library-observation-1440.png](evidence/ux-closeout/screenshots/atlas-v2-library-observation-1440.png)

**Conteúdo observado:** Detalhe de observação com retorno, vínculo de documento, trecho de fonte e ressalva sobre a associação.

### E06 — atlas-v2-library-source-1440.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-library-source-1440.png](evidence/ux-closeout/screenshots/atlas-v2-library-source-1440.png)

**Conteúdo observado:** Detalhe de fonte com localização, trecho de código, retorno e evidência original recolhida.

### E07 — atlas-v2-synthetic-memory-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-memory-1440-light.png](evidence/ux-closeout/screenshots/atlas-v2-synthetic-memory-1440-light.png)

**Conteúdo observado:** Memória por tarefa, agente Backend, busca preenchida e tarefa com dois checkpoints.

### E08 — atlas-v2-synthetic-memory-agent-switch-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-memory-agent-switch-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-memory-agent-switch-1440-light.png)

**Conteúdo observado:** Memória por tarefa, outro agente selecionado e estado sem checkpoints.

### E09 — atlas-v2-synthetic-memory-checkpoint-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-memory-checkpoint-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-memory-checkpoint-1440-light.png)

**Conteúdo observado:** Detalhe de checkpoint mais recente, histórico, campos e ressalva sobre resultado de sessão.

### E10 — atlas-v2-synthetic-facts-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-facts-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-facts-1440-light.png)

**Conteúdo observado:** Lista de Fatos com resumo, busca, autoridade, estados, T1/T2 e âncoras.

### E11 — atlas-v2-synthetic-fact-detail-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-fact-detail-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-fact-detail-1440-light.png)

**Conteúdo observado:** Mapa com painel Fatos aberto: T1/Governante, ADVISORY, ausência de prova e âncora.

### E12 — atlas-v2-synthetic-ownership-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-ownership-1440-light.png](evidence/ux-closeout/screenshots/atlas-v2-synthetic-ownership-1440-light.png)

**Conteúdo observado:** Ownership de arquivo com responsabilidade, acesso, escopo e ações de preparação/declaração.

### E13 — atlas-v2-synthetic-context-preview-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-context-preview-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-context-preview-1440-light.png)

**Conteúdo observado:** Proposta ao fundo e painel Preparação de contexto com alvo, agente, etapas e conteúdo.

### E14 — atlas-v2-synthetic-map-list-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-map-list-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-map-list-1440-light.png)

**Conteúdo observado:** Mapa com Lista selecionada, objeto em detalhe, contagens 4/5 e ação para usar o objeto como alvo.

### E15 — atlas-v2-synthetic-map-selection-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-map-selection-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-map-selection-1440-light.png)

**Conteúdo observado:** Mapa com arquivo selecionado, painel de detalhe e cartões parcialmente enquadrados.

### E16 — atlas-v2-synthetic-map-relation-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-map-relation-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-map-relation-1440-light.png)

**Conteúdo observado:** Mapa com relação selecionada e painel Origem/Depende de.

### E17 — atlas-v2-synthetic-impact-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-impact-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-impact-1440-light.png)

**Conteúdo observado:** Mudanças: revisões, origem, comparação capturada, cobertura e históricos recolhidos.

### E18 — atlas-v2-synthetic-query-composer-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-query-composer-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-query-composer-1440-light.png)

**Conteúdo observado:** Consultas: leitura estruturada, escopo, filtro, Executar leitura e Fazer uma pergunta.

### E19 — atlas-v2-synthetic-query-result-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-query-result-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-query-result-1440-light.png)

**Conteúdo observado:** Resultado de consulta: descrição, seis fatos, cobertura e classificação das afirmações.

### E20 — atlas-v2-synthetic-activity-1440-light.png

**Grupo:** primário · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-activity-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-activity-1440-light.png)

**Conteúdo observado:** Atividade: filtros, operações com resultado não confirmado e reconciliação.

### E21 — atlas-v2-synthetic-discovery-empty-1440-light.png

**Grupo:** variante · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-discovery-empty-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-discovery-empty-1440-light.png)

**Conteúdo observado:** Operação/Descoberta: busca de candidatos, aviso de revisão humana e nenhuma pergunta aberta.

### E22 — atlas-v2-synthetic-query-save-dialog-1440-light.png

**Grupo:** variante · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-query-save-dialog-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-query-save-dialog-1440-light.png)

**Conteúdo observado:** Diálogo Salvar investigação com descrição da preservação, título e ações.

### E23 — atlas-v2-synthetic-impact-history-empty-1440-light.png

**Grupo:** variante · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-impact-history-empty-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-impact-history-empty-1440-light.png)

**Conteúdo observado:** Comparação com históricos expandidos: nenhum registro/nenhuma entrega, contagens e origens.

### E24 — atlas-v2-synthetic-memory-checkpoint-origin-1440-light.png

**Grupo:** variante · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-memory-checkpoint-origin-1440-light.png](evidence/first-use/screenshots/atlas-v2-synthetic-memory-checkpoint-origin-1440-light.png)

**Conteúdo observado:** Origem de checkpoint expandida: agente, tarefa, identidades de leitura e limite da coleção.

### E25 — atlas-v2-synthetic-activity-materialized-state-action-1440-light.png

**Grupo:** variante · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-activity-materialized-state-action-1440-light.png](evidence/ux-closeout/screenshots/atlas-v2-synthetic-activity-materialized-state-action-1440-light.png)

**Conteúdo observado:** Atividade com recibo de preparação não confirmada e outra linha de arquivos locais gravados.

### E26 — atlas-v2-synthetic-ownership-390-dark.png

**Grupo:** variante · **Dimensões:** 390 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-ownership-390-dark.png](evidence/ux-closeout/screenshots/atlas-v2-synthetic-ownership-390-dark.png)

**Conteúdo observado:** Ownership em 390px escuro: blocos empilhados e seletor de escopo com caminho longo.

### E27 — atlas-v2-synthetic-memory-checkpoint-origin-390-light.png

**Grupo:** variante · **Dimensões:** 390 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-memory-checkpoint-origin-390-light.png](evidence/ux-closeout/screenshots/atlas-v2-synthetic-memory-checkpoint-origin-390-light.png)

**Conteúdo observado:** Origem de checkpoint em 390px claro: campos e caminhos quebrados em linhas.

### E28 — atlas-v2-library-source-390.png

**Grupo:** variante · **Dimensões:** 390 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-library-source-390.png](evidence/ux-closeout/screenshots/atlas-v2-library-source-390.png)

**Conteúdo observado:** Fonte em 390px claro: retorno, trecho de código e ressalva legíveis no enquadramento.

### E29 — atlas-v2-genesis-expanded-390.png

**Grupo:** variante · **Dimensões:** 390 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-genesis-expanded-390.png](evidence/ux-closeout/screenshots/atlas-v2-genesis-expanded-390.png)

**Conteúdo observado:** Região inferior de documento expandido em 390px: metadados, fontes e revisão de candidatos.

### E30 — atlas-v2-synthetic-home-1024-dark.png

**Grupo:** variante · **Dimensões:** 1024 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-home-1024-dark.png](evidence/first-use/screenshots/atlas-v2-synthetic-home-1024-dark.png)

**Conteúdo observado:** Página geral em 1024px escuro: navegação global compacta, alvo abreviado e entradas por intenção.

### E31 — atlas-v2-synthetic-english-default-memory-1440-dark.png

**Grupo:** variante · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-english-default-memory-1440-dark.png](evidence/ux-closeout/screenshots/atlas-v2-synthetic-english-default-memory-1440-dark.png)

**Conteúdo observado:** Memória em inglês/escuro: projeto, regras indexadas e ausência de registros de pull request; conteúdo preservado em português.

### E32 — atlas-v2-synthetic-english-default-activity-1440-dark.png

**Grupo:** variante · **Dimensões:** 1440 × 900 · **Inspeção visual:** realizada.

**PNG:** [atlas-v2-synthetic-english-default-activity-1440-dark.png](evidence/ux-closeout/screenshots/atlas-v2-synthetic-english-default-activity-1440-dark.png)

**Conteúdo observado:** Atividade em inglês/escuro: resultado não confirmado e recibo aberto; descrição preservada em português.

## 11. Decisão de encaminhamento

A direção recomendada é tornar as decisões existentes mais compreensíveis: iniciar pela intenção certa, reconhecer o alvo, interpretar confiança e recuperar operações com expectativa correta. A composição visual já oferece bons fundamentos de hierarquia, procedência e estados explícitos. O próximo passo verificável é uma revisão localizada desses oito achados e sua observação em interação real com iniciantes, preservando o rigor com que o Atlas distingue registro de confirmação.

Nenhuma porcentagem de perfeição, aprovação humana ou garantia de experiência excelente é atribuída. O relatório oferece problemas delimitados, evidência rastreável e critérios futuros para julgar melhoria.
