# Atlas — avaliação independente de primeira utilização

## Método e limites

Avaliação visual dos PNGs originais de CI em `ui-initial`, como uma pessoa que nunca utilizou Atlas. Não consultei código, commits, relatórios anteriores ou logs; não executei o produto nem testes. Uma captura prova apenas o estado que aparece nela. A presença de um botão não prova seu funcionamento. Imagens `incomplete` são diagnósticas e não comprovam conclusão do percurso.

## Primeira impressão registrada antes das demais telas

### 1. `atlas-v2-library-overview-1440.png`

**O que observei:** o título é “Biblioteca Genesis”; a tela explica que reúne documentos aprovados e observações ligadas a documentos, com trechos de fontes. A busca tem grande destaque. Há um convite explícito “Primeira vez no Atlas?” e uma ação “Descobrir por onde começar”. A área de resultados inicia na aba “Observações”, embora o título e o primeiro verbo da descrição orientem a ler documentos. A única observação visível está em inglês e fala de “fixture”, com uma origem também sintética. A navegação principal oferece Biblioteca, Memória, Fatos, Ownership e Mapa de código.

**Minha reação como iniciante:** sei que posso procurar e abrir registros, e reconheço um caminho para receber orientação. Ainda não sei o que é Genesis, por que um documento foi aprovado, quem aprovou, nem que resultado prático consigo obter no Atlas. O conteúdo sintético reduz minha capacidade de descobrir esse valor por exemplo; isso é uma limitação do cenário capturado, não prova de conteúdo real inadequado.

**Inferência:** a Biblioteca parece ser a entrada principal e o Atlas parece organizar conhecimento sobre um sistema. A ligação entre esse conhecimento, agentes e trabalho de desenvolvimento ainda não ficou clara.

### 2. `atlas-v2-synthetic-home-1440-light.png`

**O que observei:** “Encontre seu caminho pelo sistema” e a frase seguinte explicam que posso entender o que existe, quem é responsável e o que uma mudança pode afetar. Os cartões organizam tarefas em linguagem de objetivos; há busca, “Fazer uma pergunta”, “Encontrar a implementação de uma tela” e “Explorar percursos guiados”. Antes desse conteúdo, uma barra exibe revisão da fonte, alvo do contexto e a ação azul “Preparar contexto”. A navegação principal não mostra um item “Visão geral” ou “Começar”.

**Minha reação como iniciante:** esta tela explica muito melhor para que o Atlas serve. Eu conseguiria escolher uma pergunta sobre organização ou responsabilidade. Ainda não saberia por que preparar contexto, o que será preparado, para quem, ou se isso deveria ser minha primeira ação. O destaque azul desse comando compete com o conteúdo que ensina a começar. “Ownership”, “checkpoint”, “finalidade declarada” e “alvo do contexto” exigem vocabulário prévio.

**Inferência:** o produto provavelmente conecta exploração do código com preparação de contexto para um agente. Não posso confirmar isso pelas duas primeiras imagens. Não fica evidente como voltar a esta orientação depois de entrar em outra seção; o breadcrumb “Visão geral do Atlas” aparece, mas sua capacidade de navegação não foi testada.

## Revisão das demais imagens

Foram inspecionados **20 PNGs originais**: as duas telas acima e mais 18 estados representativos, incluindo Memória, checkpoint, vazio, Atividade, recuperação, Ownership, preparação, Fatos, confiança, mapa e seleção. A amostra inclui 390 px em temas claro e escuro e duas telas de corpus nativo a 1024 px no tema escuro. A origem sintética ou de corpus é visível nos próprios conteúdos; exemplos sintéticos não devem ser confundidos com uma sessão de trabalho real.

### Resultado da avaliação

O Atlas já tem uma base visual organizada: títulos fortes, espaços consistentes, agrupamento de tarefas, navegação reconhecível, fontes acessíveis e boa legibilidade nos tamanhos inspecionados. A Home explica com clareza o benefício de entender um sistema antes de agir. Memória e as prévias têm mensagens úteis para distinguir registro, preparação e execução.

**Ainda não consideraria resolvida a experiência de primeira utilização.** A explicação mais forte está em uma tela sem entrada permanente explícita na navegação, e ações destacadas exigem vocabulário que a interface apresenta antes de ensinar. A pessoa consegue descobrir funcionalidades, mas precisa reconstruir por conta própria a sequência “escolher objetivo → consultar evidências → escolher o contexto → revisar o que será entregue → obter um resultado”. Essa é uma inferência sobre esforço de compreensão; os PNGs não demonstram abandono nem tempo de tarefa.

**Não observei um bloqueador visual comprovado** de sobreposição, corte horizontal de controles essenciais ou texto ilegível nesta amostra. Isso não valida telas fora da amostra, estados após rolagem, interações, teclado ou a conclusão de percursos. Também não transforma os testes com falha em aceitos.

### O que uma pessoa nova consegue responder

| Pergunta | O que a interface comunica | O que permanece incerto |
|---|---|---|
| Para que serve? | Na Home: entender estrutura, responsabilidades, evidências e impacto de mudanças. | Na Biblioteca isoladamente, parece sobretudo um acervo de documentos Genesis; o benefício maior depende de abrir a orientação. |
| Como começo? | Busca, pergunta em linguagem natural, implementação de uma tela e cartões por objetivo. | Qual opção é recomendada para uma primeira tarefa; como reencontrar essa orientação em qualquer seção. |
| Como uso? | Pergunta tem campo e CTA explícitos; Memória começa pela escolha de agente; mapa oferece seleção, detalhes e consulta. | O significado de parte do vocabulário e a diferença entre selecionar, navegar e trocar o alvo do contexto até ler avisos específicos. |
| Como obtenho valor? | A prévia explica que prepara conteúdo para um agente e uma nova sessão. Ownership explica a gravação de arquivos locais. | O efeito de “Preparar” antes de abrir a prévia e a relação entre a preparação e o resultado final, não mostrado como concluído nesta amostra. |
| Em que posso confiar? | Fonte atualizada e prova registrada são campos distintos; a ausência de prova é explícita. | O significado prático de T1/T2, Governante, Regra, Advisory/ADVISORY e como decidir se uma afirmação serve para agir. |

## Problemas priorizados

P1 significa tratar antes de declarar a primeira utilização satisfatória. P2 significa melhorar a orientação e reduzir dúvidas em percursos subsequentes. As prioridades são de experiência; nenhuma afirma que existe uma falha funcional demonstrada.

### P1-01 — A orientação principal não tem uma entrada permanente clara

**Evidência:** E01, E02 e E11. Na Biblioteca, o título e a descrição pressupõem “Genesis”, documentos aprovados e observações. O convite “Primeira vez no Atlas?” é uma boa saída. Na Home, a explicação de valor é muito melhor, mas a navegação superior mostra apenas Biblioteca, Memória, Fatos, Ownership e Mapa de código. “Visão geral do Atlas” aparece no breadcrumb desktop; não há item explícito de início do Atlas na navegação visível. No celular, a Home tampouco tem uma aba selecionada que nomeie esse lugar.

**Impacto provável para iniciante:** a pessoa pode memorizar seções sem construir uma ideia do produto, ou perder o caminho de volta à orientação depois de abrir uma seção. Não concluo que voltar seja impossível: o comportamento do breadcrumb, dos menus e do item Atlas não foi testado.

**Direção de correção:** dar à orientação um destino permanente e nomeado, como “Começar” ou “Visão geral”; repetir no topo da Biblioteca uma frase concreta sobre o valor do Atlas; apresentar Genesis como origem ou coleção, acompanhado de uma definição curta. Manter o convite de primeira utilização, que já é claro. Se a intenção da Biblioteca é iniciar pela leitura de documentos, alinhar o estado inicial das abas à promessa “Leia documentos”; se observações são prioritárias, explicar esse motivo na introdução.

### P1-02 — A preparação é destacada antes de explicar o que produz

**Evidência:** E02, E08, E09, E11, E18 e E19. Na Home, “Preparar contexto” é a ação azul no alto, antes da explicação de objetivos. No celular, o rótulo é encurtado para “Preparar”. Em Ownership, “Preparar contexto” convive com “Preparar arquivos locais” e “Declarar território”. Só as prévias tornam explícitos o agente, a nova sessão ou a gravação de arquivos na árvore de trabalho.

**Impacto provável para iniciante:** não é possível prever o resultado do comando principal apenas pelo rótulo. A pessoa pode interpretar “Preparar” como configurar o Atlas, iniciar uma tarefa, analisar o arquivo ou entregar material a um agente. Os PNGs não mostram que essas interpretações geram uma ação incorreta; demonstram a falta da explicação antes da escolha.

**Direção de correção:** acrescentar junto ao comando uma frase curta sobre o resultado, por exemplo “Revise o material deste escopo que será enviado ao agente em uma nova sessão”. Preservar “contexto” no rótulo mobile, ainda que seja necessário reorganizar a barra. Em Ownership, apresentar os resultados das ações lado a lado: contexto para uma sessão; arquivos de responsabilidade no projeto; declaração de quem mantém o escopo. Usar o mesmo vocabulário na ação de entrada e no título da prévia.

### P1-03 — A confiança tem dados corretos de limite, mas exige decodificação técnica

**Evidência:** E10, E13 e E16. Na lista, a afirmação aparece como “T1 Governante”; no detalhe de 390 px, a autoridade é “T1 · Regra” e o estado de autoria é “ADVISORY”. O painel explica que autoridade e autoria são independentes, e que fonte em dia não significa prova registrada. Isso é positivo. Porém, não define o que ADVISORY significa para a pessoa nem qual decisão cada estado autoriza. No caso sem autoridade, a ausência é bem escrita em linguagem direta.

**Impacto provável para iniciante:** “Governante/Regra” soa forte, enquanto “ADVISORY” não é autoexplicativo. A pessoa pode dar mais peso à categoria principal e ao ícone de proteção que ao texto menor “Sem prova registrada”. Não afirmo inconsistência de dados: os próprios textos dizem que são dimensões distintas.

**Direção de correção:** traduzir os estados para linguagem de decisão e explicar cada dimensão onde aparece. Um modelo possível é “Regra do projeto”, “Autoria: orientação registrada” e “Evidência de execução: nenhuma registrada”, ajustado ao significado real desses campos. Dar à ausência de prova uma hierarquia visual compatível com a categoria de autoridade. Manter os códigos técnicos em detalhe secundário, se forem necessários para rastreabilidade.

### P2-04 — O checkpoint selecionado é pouco situado no tempo

**Evidência:** E03, E04 e E14. A captura de leitura refinada mostra apenas “Checkpoint”, enquanto outra mostra “Checkpoint mais recente”. O cabeçalho expõe nome da tarefa, quantidade de checkpoints e o ponto onde parou, mas nenhuma data ou identificação temporal visível do registro selecionado. O botão “Retomar deste checkpoint” é claro, e há uma alternativa separada para iniciar com memória atual.

**Impacto provável para iniciante:** fica difícil avaliar quão antigo é o material usado para retomar ou perceber que selecionou uma versão diferente da mais recente. Não posso confirmar a idade nem a ordem real dos checkpoints pela imagem.

**Direção de correção:** situar o registro próximo ao título: mais recente ou histórico, data quando a fonte a fornece, agente e tarefa. Quando não houver data, explicitar a ausência em vez de inferir uma. Definir checkpoint uma vez como “registro de onde a tarefa parou”. Explicar a diferença entre retomar o registro escolhido e usar a memória atual com uma frase sobre o resultado de cada opção.

### P2-05 — A próxima ação fica fora do primeiro viewport das prévias

**Evidência:** E09, E14, E19 e E20. A prévia de contexto de 1440 px mostra escopo, destinatário, etapas, conteúdo recolhido, limites e o início de outra seção; a ação final não está visível. Em 390 px, a prévia de arquivos locais termina na explicação da gravação, também sem o comando de continuidade no viewport. Em Memória mobile, a primeira captura chega ao título “Preparar a próxima sessão”, com as ações abaixo da área mostrada.

**Impacto provável para iniciante:** a pessoa entende que está em revisão, mas precisa descobrir onde continuar. O espaço pequeno é ocupado também por informações de estado. **Isso não comprova botão inacessível nem problema de rolagem:** só comprova que ele não aparece nas capturas inspecionadas.

**Direção de correção:** verificar se a ação primária pode ficar em um rodapé estável da prévia, com rótulo explícito e espaço reservado para não encobrir o conteúdo. Conservar acima dela o resumo de escopo, destinatário e efeito. Recolher explicações secundárias, mantendo os limites que mudam a decisão imediatamente visíveis. Confirmar rolagem e acesso por teclado em evidência executada posterior.

### P2-06 — Atividade prioriza o tipo de operação e IDs, pouco o trabalho reconhecível

**Evidência:** E06 e E07. O primeiro estado de Atividade oferece filtros por integrante, ID de tarefa e ID de sessão. Os cartões visíveis têm o título genérico “Preparação de contexto”, estado “Resultado não confirmado”, data e “Abrir operação registrada”. A explicação distingue leitura do registro e nova execução, o que reduz uma ambiguidade importante. Os exemplos sintéticos repetem conteúdo e horário; essa repetição não prova que dados reais se comportam do mesmo modo.

**Impacto provável para iniciante:** recuperar “a preparação que fiz para aquele arquivo” pode exigir conhecer IDs ou abrir vários cartões. Não há contexto de tarefa, arquivo ou destinatário no resumo visível dos cartões desta amostra.

**Direção de correção:** quando existirem na fonte, mostrar agente, nome da tarefa e escopo ou arquivo no título/resumo. Oferecer busca por esses nomes e deixar IDs como possibilidade avançada. Distinguir visualmente uma operação que precisa de atenção de um registro apenas informativo; usar os estados efetivamente conhecidos, sem converter “não confirmado” em “falhou”.

### P2-07 — O vocabulário do domínio permanece misturado e pouco introduzido

**Evidência:** E01, E03, E08, E16 e E18. A navegação e os textos misturam Ownership, documento de ownership, briefing, Genesis, checkpoint, governança, conhecimento governante, invariantes e território. A descrição de Ownership explica responsabilidade, mas os rótulos predominantes continuam no vocabulário interno.

**Impacto provável para iniciante:** aprender a ferramenta exige aprender várias categorias antes de resolver a primeira pergunta. Isso é especialmente forte em uma interface majoritariamente em português. Conteúdo sintético em inglês é uma limitação do cenário; o problema aqui são rótulos de interface que aparecem em estados diferentes.

**Direção de correção:** escolher um vocabulário principal coerente e definir termos necessários no primeiro ponto de uso. “Responsabilidades” pode acompanhar Ownership; “Regras que precisam permanecer verdadeiras” pode explicar invariantes; “Registro de retomada” pode explicar checkpoint. Evitar uma tela longa de glossário como pré-requisito: explicações curtas devem acompanhar o trabalho.

## O que já está claro e deve ser preservado

1. **Home orientada por objetivos.** “Como o sistema se organiza”, “Quem é responsável por esta parte” e “O que as evidências dizem” conectam a ferramenta a perguntas reais. O texto de abertura é a melhor explicação de valor da amostra (E02, E11).
2. **Pergunta com próximo passo explícito.** O compositor mobile diz que transforma a pergunta em consulta que pode ser conferida antes da execução. Campo, modelo e “Interpretar pergunta” estão legíveis, sem sobreposição (E12). A necessidade de escolher modelo e o resultado após interpretar não foram testados.
3. **Memória vazia com motivo e saída.** A tela nomeia Jimmy, informa que não há checkpoints de tarefa e oferece ver a memória do projeto ou escolher outro agente. Não parece um erro genérico (E05).
4. **Registro não é apresentado como execução concluída.** Checkpoints dizem que o texto armazenado não comprova o resultado de sessão ou execução posterior; Atividade distingue abrir um registro de executar novamente (E03, E04, E06).
5. **Seleção não muda silenciosamente o alvo, segundo a mensagem exibida.** O detalhe do mapa diz que inspecionar mantém o alvo atual e oferece uma ação separada “Usar como alvo do contexto”. Isso ensina uma distinção importante; o efeito real do botão não foi testado (E15, E17).
6. **Mapa reconhece seus limites visuais.** O corpus nativo a 1024 px informa objetos e relações fora da área visível e aponta “Relações” para inspecioná-las. A direção consumidor → dependência tem legenda. O material visível é legível (E17).
7. **Prévia de arquivos locais define o alcance.** A tela mobile explica que commit, publicação de branch e pull request são ações separadas. O nome do arquivo e a sequência preparar → revisar → gravar arquivos tornam o resultado mais concreto (E19).
8. **Estados de confiança têm ressalvas específicas.** “Sem prova registrada” e “Autoridade não registrada” são afirmações precisas. Não se deve perder essa distinção ao simplificar os rótulos (E10, E13, E16).

## Limites que impedem uma conclusão de fluxo completo

- E07 captura “Lendo as fontes disponíveis…”. A imagem demonstra um estado pendente, não demonstra carregamento infinito nem recuperação concluída.
- E20 mostra uma nova prévia pronta para revisão. Sem interação ou uma sequência validada, não comprova que recuperou a operação correta, preservou o agente pretendido ou entregou contexto.
- Nenhum clique, troca de alvo, filtro, abertura de fonte, teclado, foco interativo ou rolagem foi executado nesta avaliação.
- As ações finais de algumas prévias ficam fora das capturas; acessibilidade e alcance precisam de evidência própria.
- Os estados sintéticos identificam seus limites; não provam preparação nativa, sessão ou entrega real. A legibilidade do corpus nativo tampouco prova a qualidade de toda a cobertura de um repositório.
- Não avaliei o significado técnico de autoridade, governança ou política. A crítica é à explicação que chega à pessoa nova, não às regras subjacentes.
- A amostra de 20 imagens não representa inspeção exaustiva dos 306 PNGs. Não usei `incomplete` como prova de um percurso terminado, nem li logs para reconstruir estados ausentes.

## Critérios observáveis para a próxima revisão

Uma pessoa que veja apenas as telas deve conseguir explicar, com suas palavras: o benefício do Atlas; onde iniciar uma pergunta; como voltar à orientação; o que será preparado, para quem e com qual efeito; se um registro é atual, tem prova ou é apenas orientação; e qual ação avança a revisão. A próxima evidência deve mostrar esses pontos na tela inicial e no estado que antecede a ação, além da conclusão real dos percursos relevantes. Não basta mudar nomes e presumir que a compreensão ficou resolvida.

## Índice das imagens inspecionadas

Os nomes abaixo referem-se aos PNGs originais no índice `ui-initial/screenshot-paths.json`. Cada nome é um link para o caminho original completo, para evitar depender apenas do nome do cenário.

| ID | PNG | O que foi inspecionado |
|---|---|---|
| E01 | [atlas-v2-library-overview-1440.png](initial-review/atlas-v2-library-overview-1440.png) | Primeira impressão: Biblioteca. |
| E02 | [atlas-v2-synthetic-home-1440-light.png](initial-review/atlas-v2-synthetic-home-1440-light.png) | Primeira impressão: Home. |
| E03 | [atlas-v2-synthetic-memory-reader-refined-1440-light.png](initial-review/atlas-v2-synthetic-memory-reader-refined-1440-light.png) | Leitura de checkpoint selecionado. |
| E04 | [atlas-v2-synthetic-memory-checkpoint-1440-light.png](initial-review/atlas-v2-synthetic-memory-checkpoint-1440-light.png) | Checkpoint mais recente. |
| E05 | [atlas-v2-synthetic-memory-empty-continuation-1440-light.png](initial-review/atlas-v2-synthetic-memory-empty-continuation-1440-light.png) | Memória por tarefa vazia. |
| E06 | [atlas-v2-synthetic-activity-1440-light.png](initial-review/atlas-v2-synthetic-activity-1440-light.png) | Lista de operações e filtros. |
| E07 | [atlas-v2-synthetic-context-recovery-pending-1440-light.png](initial-review/atlas-v2-synthetic-context-recovery-pending-1440-light.png) | Operação aberta em carregamento. |
| E08 | [atlas-v2-synthetic-ownership-1440-light.png](initial-review/atlas-v2-synthetic-ownership-1440-light.png) | Documento e ações de Ownership. |
| E09 | [atlas-v2-synthetic-context-preview-1440-light.png](initial-review/atlas-v2-synthetic-context-preview-1440-light.png) | Prévia de preparação para sessão. |
| E10 | [atlas-v2-synthetic-fact-authority-unknown-1440-light.png](initial-review/atlas-v2-synthetic-fact-authority-unknown-1440-light.png) | Fato sem autoridade registrada. |
| E11 | [atlas-v2-synthetic-first-use-entry-390-dark.png](initial-review/atlas-v2-synthetic-first-use-entry-390-dark.png) | Primeira entrada mobile. |
| E12 | [atlas-v2-synthetic-first-use-question-390-dark.png](initial-review/atlas-v2-synthetic-first-use-question-390-dark.png) | Compositor de pergunta mobile. |
| E13 | [atlas-v2-synthetic-first-use-confidence-390-dark.png](initial-review/atlas-v2-synthetic-first-use-confidence-390-dark.png) | Confiança e fontes no detalhe mobile. |
| E14 | [atlas-v2-synthetic-memory-checkpoint-390-dark.png](initial-review/atlas-v2-synthetic-memory-checkpoint-390-dark.png) | Checkpoint mobile. |
| E15 | [atlas-v2-synthetic-map-selection-1440-light.png](initial-review/atlas-v2-synthetic-map-selection-1440-light.png) | Mapa, seleção e alvo. |
| E16 | [atlas-v2-synthetic-facts-1440-light.png](initial-review/atlas-v2-synthetic-facts-1440-light.png) | Lista de fatos, autoridade e prova. |
| E17 | [atlas-v2-explorer-1024-dark.png](initial-review/atlas-v2-explorer-1024-dark.png) | Mapa com corpus nativo. |
| E18 | [atlas-v2-ownership-document-1024-dark.png](initial-review/atlas-v2-ownership-document-1024-dark.png) | Ownership com corpus nativo. |
| E19 | [atlas-v2-synthetic-ownership-publication-preview-390-light.png](initial-review/atlas-v2-synthetic-ownership-publication-preview-390-light.png) | Prévia de arquivos locais mobile. |
| E20 | [atlas-v2-synthetic-recovery-new-context-1440-light.png](initial-review/atlas-v2-synthetic-recovery-new-context-1440-light.png) | Nova prévia pronta para revisão. |

## Proveniência da primeira fonte

Este relatório preserva o diagnóstico visual inicial, anterior às correções. Os PNGs foram copiados dos originais sem alteração de pixels. Apenas os destinos dos links foram adaptados para este diretório e esta nota foi acrescentada.

- Source: `d36b41f45a6ce76e95202003da6d859bb7dd885e`.
- CI run: `47387060469`.
- Snapshot: `8774991a4b99ae4a439119cf5d4805fcdb9eece8`.
- Artefato: `15868962902`.
- SHA256 do ZIP: `8ea6af1fcd026179818382b47501eb7b630790acefccfe9cae7ca3cfb2da2578`.
- Execução inicial: **34 passed / 11 failed**. As capturas não qualificam os testes com falha.
- O arquivo `inventory.json` registra o caminho original no artefato, o caminho relativo, as dimensões e o SHA256 de cada PNG.
