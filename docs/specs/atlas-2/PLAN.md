# Atlas 2.0 Plano de produto e execução

O Atlas 2.0 deve permitir entender o sistema, avaliar uma mudança e preparar o contexto de trabalho dos agentes em uma investigação contínua. A pessoa começa por uma tela, módulo, arquivo, fato ou pergunta; chega às relações, ao responsável, às regras e às evidências; toma uma decisão; e consegue verificar o resultado.

A campanha reúne a exploração espacial inspirada no Floorplan e as capacidades próprias do Atlas de conhecimento, ownership, revisão, memória e entrega de contexto. Todos os recursos descritos nas sete entregas fazem parte da versão 2.0. A implementação será incremental, com critérios de conclusão por entrega.

**Revisão AT2-R1 — 30 de novembro de 2026.** Os dez achados da revisão adversarial foram incorporados ao contrato de planejamento. A base técnica examinada permanece o commit b93b5163afa98296b3682cbdac7159d5cd2df70c do HuGR Orchestra. Os contratos abaixo especificam a implementação a executar; não representam APIs já disponíveis. A execução de BASE, os testes do produto e o aceite da versão continuam pendentes. O protótipo V2 permanece uma referência com dados ilustrativos.

# 1 A promessa do produto

O Atlas deve responder, de forma conectada, a sete perguntas:

1. **Onde está e para que serve?** Encontrar uma parte do sistema sem conhecer o caminho do arquivo.

2. **Como se conecta?** Entender consumidores, dependências e relações com outras partes.

3. **Quem responde e quais regras valem?** Identificar responsabilidade, território, política e orientação aplicável.

4. **O que sabemos e por quê?** Ler afirmações com suas âncoras, fontes, atualidade e autoridade.

5. **O que pode ser afetado?** Examinar alcance estrutural e consequências para conhecimento e contexto.

6. **O que mudou e o que ainda é proposta?** Comparar revisões, intenção de trabalho e arquitetura planejada.

7. **O que chegou ao agente?** Distinguir contexto preparado, publicação verificada e entrega registrada em uma execução.

A unidade de experiência é a **investigação**. Ela guarda pergunta, projeto, revisão, escopo, seleção, relações consideradas e fontes. Mapa, fatos, ownership e consultas são diferentes maneiras de investigar os mesmos objetos.

O resultado que buscamos é concreto: alguém consegue sair de “quero mudar esta parte” com um entendimento verificável do território, dos riscos conhecidos, das regras relevantes e das lacunas que ainda precisam de investigação.

# 2 Decisões que organizam a versão 2.0

| Decisão | Consequência para o produto |
| --- | --- |
| Um catálogo comum de objetos | Uma unidade ou um fato mantém identidade ao aparecer em telas diferentes. |
| Contexto preservado entre destinos | Abrir uma evidência não apaga pergunta, filtro, seleção ou origem do impacto. |
| Exploração por escopo | O mapa revela detalhe progressivamente e mantém visíveis as relações que atravessam a fronteira. |
| Fatos, Ownership e Consultas explícitos | As funções que faltaram na proposta inicial permanecem encontráveis na navegação. |
| Relações tipadas e rastreáveis | Importação, contenção, documentação, governança e execução não compartilham significado implícito. |
| Conhecimento com estados independentes | Integridade, atualidade, autoridade e entrega continuam distinguíveis. |
| Respostas como investigações navegáveis | Toda conclusão pode levar aos objetos e às fontes que a sustentam. |
| Qualidade desde a primeira entrega | Tipografia, teclado, estados degradados e responsividade fazem parte de cada fatia. |
| Migração sobre contratos reais | A interface reaproveita o Atlas existente e adiciona adaptadores onde faltam superfícies. |
| Encerramento por jornadas e critérios | Novas ideias não reabrem indefinidamente uma versão que cumpriu seu contrato. |

# 3 Navegação e composição das telas

Preservar a navegação global do Orchestra. Dentro do Atlas, manter sete destinos locais, agrupados visualmente para orientar a leitura:

| Grupo | Destinos | Trabalho principal |
| --- | --- | --- |
| Conhecer | Explorar, Fatos, Ownership, Consultas | Entender o sistema e investigar uma pergunta. |
| Operar | Revisão, Memória, Atividade | Decidir sobre conhecimento e acompanhar seu uso. |

A marca Atlas abre um resumo com prioridades e entradas por tarefa. Operação fica em uma posição secundária estável, com integridade, indexação, descoberta, produtores, conexão e configuração. Descoberta é uma operação real, com etapas e resultados; não deve ficar escondida em conteúdo de ajuda.

**Explorar** contém quatro perspectivas: **Mapa do sistema**, **Por tela**, **Fluxos** e **Mudanças**. No mapa, o usuário alterna Grafo, Lista e Hierarquia sobre a mesma seleção. O contexto de dados oferece **Código**, **Proposta** e **Comparar**, deixando a revisão e a origem visíveis.

O cabeçalho informa projeto, revisão consultada e escopo. Breadcrumbs indicam a posição. O centro é reservado à tarefa. O inspector mostra o objeto selecionado e pode ser redimensionado, recolhido ou aberto como página. Ele não cobre a resposta nem obriga a fechar o mapa para ler uma fonte.

Busca rápida e consulta têm papéis claros. **Buscar** encontra objetos, páginas e ações. **Perguntar ao Atlas** investiga relações ou afirmações. Consultas tem destino próprio e também pode começar no contexto de um nó, aresta, fato ou tela.

No primeiro acesso, o resumo oferece caminhos como “Entender o projeto”, “Investigar uma mudança” e “Consultar uma regra”. Em acessos seguintes, a última investigação pode ser retomada. Links diretos sempre têm prioridade sobre tours e estados lembrados.

## Barra da investigação e alvo de trabalho

**Preparar contexto** fica na barra da investigação, com texto visível e posição estável. O inspector pode oferecer um atalho. A primeira abertura propõe o escopo principal da investigação e o mostra na prévia; o usuário pode escolher outro alvo. O campo preparationTarget é independente da seleção e da origem do impacto. Alterar a seleção não muda o alvo de trabalho.

| Ação | Contexto preservado |
| --- | --- |
| Abrir Fatos, Ownership ou Consultas pela navegação | Projeto, manifesto de leitura, investigação e escopo principal; uma seleção incidental não vira filtro. |
| Abrir Fatos ou Ownership do objeto B | Conteúdo de B identificado como objeto consultado; escopo principal e origem da investigação permanecem. |
| Inspecionar B durante impacto de A | Origem do impacto continua A; preparationTarget não muda. |
| Voltar ou avançar | Destino, filtros locais, seleção e origem analítica daquela posição; sem reexecutar consulta automaticamente. |
| Mudar escopo ou revisão com preparação aberta | Rascunho preservado e identificado pela origem; atualizar sua composição exige ação explícita. |
| Nova investigação | Contexto independente, sem herdar filtros incidentais; eventual rascunho recebe proteção. |

O caso de aceite AT2-UX-TARGET percorre impacto de A, seleção de B, fato, ownership, preparação e retorno. O alvo anunciado coincide com o pacote entregue. UX mantém a regra de navegação; o adaptador de leitura preserva o estado; a ponte do host executa a preparação e entrega autorizadas.

# 4 Catálogo de objetos e identidade

O catálogo precisa representar o significado do sistema além de sua árvore de diretórios. Uma capacidade de produto pode envolver várias unidades técnicas; um arquivo continua sendo o mesmo arquivo quando aparece em perspectivas diferentes.

| Objeto | Papel | Condição para aparecer |
| --- | --- | --- |
| Capacidade ou domínio | Explica o que o sistema faz. | Agrupamento declarado e versionado, com sua origem. |
| Unidade técnica | Delimita parte implementada do projeto. | Catálogo e associação com fontes. |
| Arquivo ou símbolo | Localiza uma definição ou referência. | Identidade suportada pelo índice; sem inventar granularidade. |
| Tela ou ponto de entrada | Permite começar pelo produto visível. | Rota, componente ou mapeamento explícito. |
| Endpoint, recurso ou serviço externo | Explica fronteiras e integrações. | Evidência extraída ou declaração identificada. |
| Fato | Registra uma afirmação e suas âncoras. | Contrato do conhecimento e seu ciclo de vida. |
| Documento de ownership | Orienta atuação sobre um escopo. | Fonte, revisão e estado de publicação. |
| Mudança, plano ou recibo | Explica intenção, comparação ou ocorrência. | Referência à origem e identidade própria. |

O identificador não deve ser derivado do nome apresentado. IDs existentes são preservados; o adaptador resolve identidade e escopo em vez de substituir os identificadores usados pelos contratos de Atlas. Renomeações só preservam continuidade quando existe evidência de correspondência. Casos ambíguos aparecem como tal.

A referência da interface reúne projeto, tipo e ID nativo. Ela não substitui a identidade de uma unidade Own, a chave de um fato, seu hash de conteúdo ou a âncora estrutural. Grupos visuais têm identidade de projeção; um grupo sem Own correspondente não pode aparecer como unidade com briefing verificado.

O catálogo do mapa parte do índice e das fontes suportadas, inclusive para arquivos que ainda não possuem fatos. “Arquivo conhecido, sem fatos” e “arquivo fora da cobertura” precisam produzir estados diferentes. A exploração atual usa fatos vivos em parte de sua formação de unidades; essa dependência deve sair do catálogo estrutural. [Modelo atual da interface](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/src/orchestra/chapters/atlas/atlas-model.ts).

Contenção física e agrupamento lógico são relações diferentes. Um arquivo pode aparecer em várias perspectivas, mas contagens deduplicam sua identidade. A atribuição de território usa o resolvedor canônico do Atlas e apresenta a precedência aplicada, inclusive desempate por ordem de declaração quando previsto no contrato. Sobreposição válida e diferença entre responsabilidade e política não viram conflito automaticamente. Um conflito real conserva as fontes e o diagnóstico do mecanismo responsável.

O resolvedor atual de unidades da interface concentra certos caminhos em categorias amplas. A nova experiência exige um catálogo que represente também `modules/` e permita agrupamentos significativos. A mudança começa em um adaptador com compatibilidade de IDs. [Implementação atual de exploração](https://github.com/gustavomhss/hugr-orchestra/tree/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/src/orchestra/chapters/atlas/views).

# 5 O mapa e os nós

## Composição por escopo

Ao entrar em uma unidade, organizar três regiões: **Consumidores**, **Dentro do escopo** e **Dependências**. Elementos externos aparecem como referências compactas; o interior recebe o detalhe. Arestas agregadas preservam os vínculos originais e permitem abrir sua composição.

Essa organização, a distinção entre selecionar e aprofundar e o detalhe que muda com o zoom são padrões diretamente aproveitáveis do Floorplan. [Interações documentadas no Floorplan](https://github.com/haydenschmitty/floorplan/blob/94f81b463b7617e06d873ac71323ce71644c8399/docs/using-the-map.md).

Um clique seleciona. Enter, duplo clique ou a ação visível **Abrir escopo** aprofunda. Arestas também são selecionáveis. Breadcrumbs, voltar e avançar recuperam contexto. Atualizar um estado de fato não reposiciona todo o mapa. A câmera só muda quando a navegação exige ou quando o usuário pede enquadramento.

## Anatomia do nó

O card tem nome legível, tipo e uma frase de finalidade. A camada seguinte mostra responsável e a informação de estado mais relevante. Caminho técnico, contagens, exportações e metadados ficam disponíveis na aproximação ou no inspector.

Separar três dimensões visuais: **nível** do objeto, **papel** arquitetural e **estado**. Um módulo e um arquivo podem exercer o mesmo papel sem ter a mesma forma de exploração. “Alterado nesta PR” não usa o mesmo significado visual de “conhecimento desatualizado”.

O zoom semântico tem três níveis: distante para orientação; intermediário para nome e finalidade; próximo para detalhes acionáveis. O inspector e a lista conservam acesso ao conteúdo ocultado pelo zoom. Cor nunca é a única forma de distinguir estados.

Cada inspector responde: o que é; onde se encaixa; quem responde; do que depende; quem depende dele; quais fatos se aplicam; quais evidências estão disponíveis. As ações constantes são **Abrir**, **Ver impacto**, **Consultar**, **Fatos** e **Ownership**, habilitadas de acordo com a capacidade real do objeto.

## Relações e leitura

Na lente de dependências, a seta significa **A depende de B**. Na lente de fluxo, a orientação pode representar sequência ou chamada, com legenda própria. Relações de contenção, documentação e governança não entram no alcance de código por acidente.

O inspector de uma aresta mostra tipo, direção, origem, revisão e vínculos agregados. Uma relação declarada ou inferida mantém esse rótulo. A existência de dois nós não comprova uma ligação entre eles.

Para grafos grandes, agrupar antes de desenhar. Limites de renderização não limitam silenciosamente o resultado analítico. O usuário vê quantos elementos estão representados, quais foram agregados e quais ficam fora da projeção. A lista oferece acesso equivalente aos resultados completos ou paginados.

# 6 Blast radius e impacto de uma mudança

**Ver impacto** precisa produzir um relatório explicável. Há dois trabalhos diferentes: investigar o alcance potencial de um objeto em uma revisão e avaliar uma mudança concreta entre duas revisões.

No primeiro caso, o usuário escolhe dependentes diretos, até dois saltos ou alcance transitivo. O cálculo usa o grafo elegível completo do snapshot; filtros de apresentação apenas alteram o que se vê. Alterar o conjunto de relações consideradas é uma mudança analítica explícita, com recálculo e indicação no resultado.

No segundo, o relatório inclui base e destino, elementos alterados e removidos, relações adicionadas ou retiradas, impactos nas duas revisões e mudanças do conhecimento. A remoção de uma dependência no destino não deve apagar seu alcance na base.

| Camada do resultado | Significado | Evidência necessária |
| --- | --- | --- |
| Código alcançado | Dependentes atingidos por relações admitidas. | Caminhos e tipos das relações. |
| Conhecimento a inspecionar | Fatos ligados a âncoras alteradas ou ao alcance considerado. | Âncora, motivo e revisão. |
| Orientação afetada | Documentos e pacotes cujo conteúdo ou composição pode mudar. | Regras de composição, dependências e estado do pack. |
| Contexto e execução | Sessões que receberam uma versão relevante, quando houver registro. | Recibos identificáveis; preparação atual não reconstrói o passado. |

Essas camadas têm regras de inclusão próprias. Dependência estrutural não prova falha em runtime. Um fato associado a um dependente não é automaticamente falso. Receber contexto não prova que um agente o seguiu corretamente.

A origem do impacto permanece fixa enquanto outros objetos são inspecionados. Cada inclusão apresenta um testemunho justificativo adequado à sua causa. Para inclusões por dependência, o resultado mostra um caminho e permite explorar caminhos adicionais quando existirem. Ciclos são tratados sem repetição. Ausência de caminho em índice incompleto produz uma conclusão limitada à cobertura disponível.

O contrato inicial exige pelo menos um testemunho válido por inclusão; para dependência reversa, esse testemunho é um caminho em uma única revisão. Enumerar todos os caminhos não é requisito. Correlação histórica de arquivos alterados juntos permanece uma indicação opcional, separada da dependência estrutural. Comparar revisões usa índices ou artefatos isolados, sem sobrescrever o índice ativo do projeto.

O backend já contém `ownImpact`, que combina eixos antes/depois, fechamento reverso nas duas revisões, mudanças do conhecimento e ancestrais estruturais. Ele produz cobertura `COMPLETE` ou `UNDER_APPROX`. A campanha deve conectar e adaptar essa primitiva à superfície de produto; sua existência não significa que a integração de interface já esteja pronta. [Contrato e implementação de ownImpact](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/index/src/own-impact.ts).

## Contrato de cobertura da operação

A cobertura do relatório é relativa a um universo declarado e mantém quatro dimensões: **universo**, com escopo, revisão, granularidade, relações e restrições de acesso; **extração**, com fontes elegíveis, indexadas, não suportadas e referências não resolvidas; **travessia**, com direção, profundidade, quantidade alcançada e condição de término; **apresentação**, com itens retornados, agregados, omitidos e paginação.

O resultado é complete, partial ou unknown. Complete exige universo enumerado, extração suficiente para a conclusão e cálculo concluído. Paginação e agregação visual não reduzem a completude analítica. No alcance reverso, uma referência de alvo desconhecido no universo elegível impede concluir completude quando não for possível demonstrar que ela não pode esconder um consumidor; isso vale mesmo que sua origem esteja fora da closure conhecida.

O enum de ownImpact é preservado como primitiveCoverage. Ele é um sinal da primitiva, não a cobertura completa do produto. O gate **AT2-G02** usa uma referência não resolvida fora da closure, uma região não extraída e um intermediário oculto apenas por filtro visual. A conclusão respeita as lacunas, e o filtro não altera o cálculo.

## Contrato de explicação do impacto

O adaptador acrescenta um ImpactInclusion por causa de inclusão, com subjectRef, originRef, layer, cause, manifestId, revisionSide, witness e coverageRef. As causas iniciais são alteração direta, remoção, dependência reversa, mudança de conhecimento e ancestral de composição.

Um testemunho estrutural contém o caminho e as arestas admitidas de **uma única revisão**. Alterações e remoções apontam ao delta; mudanças de conhecimento apontam ao fato, sua versão e âncora; composição aponta ao filho e à regra que inclui o ancestral. A apresentação pode deduplicar o objeto, preservando explicações da base e do destino. A união visual de arestas nunca serve como prova de caminho.

O gate **AT2-G03** usa A → B apenas na base e B → C apenas no destino. Nenhuma explicação pode declarar A → B → C como caminho observado. O mesmo gate diferencia ancestral de composição, consumidor de código e impacto causado somente por conhecimento. O contrato fecha em BASE; o adaptador e a prova integrada pertencem a AT2-INV-IMPACT.

# 7 Ownership que orienta o trabalho

Ownership merece um destino próprio e um documento legível. A página deve separar:

1. **Responsabilidade declarada:** território, responsável, nível e globs.

2. **Política aplicável:** regra que determina atribuição ou permissão no caminho consultado.

3. **Orientação de trabalho:** briefing com papel, invariantes, cuidados, orientação consultiva e referências.

4. **Publicação:** versão preparada, versão publicada e verificação dos artefatos.

5. **Entrega:** recibos que comprovam uso daquela versão em uma chamada.

Responsável declarado, autor de um documento e agente que publicou um artefato podem ser pessoas ou agentes diferentes. A interface não os funde em uma coluna genérica “owner”. Conflitos entre território e política ficam explícitos, com a fonte de cada atribuição.

O documento apresenta primeiro finalidade e fronteiras; depois regras e cuidados; em seguida dependências, consumidores e referências. Fatos governantes levam à sua evidência e autoridade. Orientações consultivas continuam identificadas. Uma unidade sem documento ou com publicação antiga permanece encontrável.

Uma distinção técnica já necessária: `AtlasOwnSnapshot.status = READY` pode significar apenas que o arquivo foi interpretado. `verifyHostContext` verifica artefatos, âncoras, cobertura e limites adicionais. A interface deve apresentar “snapshot legível”, “publicação verificada” e “entrega registrada” como condições distintas. [Snapshot da superfície](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/adapter-io/src/surface/types-memory.ts) · [Verificação do contexto do host](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/retrieval/src/host-context.ts).

A publicação mostra prévia, escopo, revisão, alterações e pré-condições. O resultado vem do adaptador autorizado e inclui evidência por etapa. Uma tentativa com resultado incerto exige reconciliação antes de nova execução. A interface não promete desfazer eventos imutáveis ou commits por meio de um Undo genérico.

# 8 Fatos e revisão

A biblioteca de Fatos é uma entrada central. A primeira informação é a afirmação; depois aparecem tipo, escopo, âncora, atualidade e autoridade. Filtros permitem chegar a uma unidade, arquivo, regra, origem ou estado. A mesma identidade acompanha o fato no mapa, no ownership, na consulta e na revisão.

O detalhe responde: o que afirma; onde se encaixa; como foi derivado; o que a fonte sustenta; o que mudou; qual autoridade possui; se pode ser entregue naquele contexto; e qual decisão falta. Código, prova, histórico e relações ficam próximos da afirmação, com expansão para o detalhe técnico.

| Dimensão | Pergunta | Exemplo de distinção |
| --- | --- | --- |
| Integridade e proveniência | A origem é identificável e verificável? | Objeto íntegro com evidência inspecionável. |
| Atualidade | As âncoras correspondem à revisão consultada? | Atual, alterado, não verificado. |
| Autoridade | A afirmação pode governar comportamento? | Consultiva, proposta, ratificada. |
| Entrega no contexto | Foi elegível, retida ou servida nesta chamada? | Motivo e recibo específicos. |

A revisão organiza decisões por motivo: mudança de código, candidato à admissão, ratificação e outros fluxos existentes. Ela mostra comparação suficiente para decidir e preserva posição na fila. Uma ação em lote apresenta elegibilidade antes e resultado por item depois.

Ratificar não torna uma afirmação automaticamente atual; promover um candidato não equivale a ratificar uma regra. Uma verificação sem prova suficiente termina em abstenção. Escritas respeitam a revisão esperada e a política do store. Dados novos que chegaram durante a leitura exigem atualização ou resolução do conflito antes da decisão.

O ciclo de vida deve mostrar apenas estados e transições suportados pelos contratos reais. O inventário de ações existente é preservado na migração. [Guia da tela e dos fluxos atuais](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/docs/guides/atlas-screen.md).

# 9 Consultas e quadros de resposta

A entrada principal aceita uma pergunta em linguagem natural e mostra o escopo. Atalhos estruturados continuam disponíveis: **Encontrar fatos**, **Ler briefing**, **Dependentes**, **Caminho entre objetos** e **Verificar afirmação**. O modo livre facilita a entrada; as operações estruturadas tornam o resultado reproduzível.

Perguntas de exemplo:

- “O que sustenta esta tela?”

- “Quem depende desta unidade e por quais caminhos?”

- “Quais regras preciso respeitar para alterar este escopo?”

- “O que esta mudança exige revisar?”

- “Qual versão do contexto esta sessão recebeu?”

## Processo da resposta

Resolver o escopo e os objetos; identificar a operação; executar leituras e cálculos suportados; verificar referências; montar o resultado; e usar o modelo de linguagem para organizar a explicação quando necessário. Ambiguidade material exige uma escolha curta. Uma consulta bem resolvida segue sem confirmação repetitiva.

Cada conclusão tem referências aos objetos e evidências pertinentes. Validar apenas a existência dos IDs não é suficiente: o tipo da conclusão, as relações e a revisão também precisam corresponder. Afirmações sem sustentação ficam fora da resposta factual ou aparecem como hipótese explícita.

Sem provedor de linguagem, busca, relações, briefing e verificações suportadas continuam funcionando. A capacidade determinística não depende de uma explicação gerada. Perguntar não grava fatos nem ratifica regras. **Propor como candidato** é uma ação distinta com seu fluxo de revisão.

## Composição do resultado

O quadro traz resposta curta, subgrafo relevante, notas nos objetos, lista de fontes e cobertura. Uma sequência usa passos navegáveis; uma comparação mostra diferenças. A resposta ocupa uma área própria, sem popover que esconda os objetos usados para justificá-la.

O usuário pode abrir um fato, seguir uma aresta, trocar de escopo e voltar à pergunta. Editar a entrada marca o resultado anterior como anterior e exige nova execução para substituí-lo. Respostas tardias de uma consulta cancelada não sobrescrevem outra investigação.

O contrato proposto de resultado inclui identidade da consulta, projeto, snapshot, escopo resolvido, operação, objetos, relações, referências das afirmações, limites, estado e duração. Isso é uma fronteira de integração proposta, não uma API já existente.

Os limites de recuperação usados para contexto de agentes, como `maxHops` e quantidade de itens, têm finalidade diferente do alcance analítico do grafo. Total, retornado e truncamento precisam aparecer onde se aplicam. [Relações do runtime](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/retrieval/src/relate.ts).

## Investigações salvas

Salvar uma investigação preserva a pergunta, a operação normalizada, o ReadManifest e seu manifestId, os resultados, as referências e os limites. O resultado salvo é imutável; reexecutar cria outro registro ligado ao anterior. Um rótulo editável não altera o conteúdo histórico. Reabrir apresenta os dados preservados e identifica fontes já indisponíveis. A exportação inclui resultado, manifesto e referências autorizadas, sem substituir a origem de autoridade. A persistência e os produtores estão definidos no inventário de capacidades novas da seção 21.

# 10 Telas e fluxos narrados

## Começar pelo produto

**Por tela** cataloga as telas do sistema analisado. Selecionar uma mostra componentes, chamadas, handlers e recursos associados quando existe mapeamento. É a entrada para quem reconhece o produto, mas não conhece sua estrutura interna.

O primeiro conjunto suportado deve ser o próprio Orchestra. Cada associação informa se foi extraída de código, declarada por alguém ou sugerida para revisão. Convenções não reconhecidas resultam em uma lacuna de cobertura. O contrato permite adicionar outros extratores depois, sem prometer reconhecimento universal na versão 2.0.

Uma tela pode levar à sua unidade, ownership, fatos, impacto e consulta. O mesmo componente utilizado por várias telas conserva sua identidade; a perspectiva não duplica o objeto canônico.

## Fluxos que ensinam e explicam

Entregar quatro percursos iniciais sobre dados reais:

1. Um fato do surgimento à entrega de contexto.

2. Uma alteração de código até a revisão do conhecimento.

3. Um documento de ownership até a publicação verificada.

4. Um checkpoint até a preparação e a retomada de uma sessão.

Cada passo tem objeto, explicação, fonte e ligação com o próximo. O usuário pausa, inspeciona e retoma. Fluxos podem ser salvos a partir de investigações, com validação das referências e manutenção de sua revisão de origem.

Há três classificações: **percurso explicativo**, **fluxo de código** e **execução registrada**. A primeira descreve uma narrativa; a segunda depende de relações extraídas ou declaradas; a terceira exige traces ou recibos. Uma animação não transforma um percurso explicativo em prova de execução.

Tours de introdução são opcionais, curtos e acessíveis por “Começar por aqui”. Não interrompem links diretos. O padrão de navegação passo a passo e as telas como entrada são inspirados no Floorplan; a vinculação ao ciclo de conhecimento e aos recibos é específica do Atlas. [Modelo de nós e fluxos do Floorplan](https://github.com/haydenschmitty/floorplan/blob/94f81b463b7617e06d873ac71323ce71644c8399/skills/floorplan/references/schema.md).

# 11 Mudanças e arquitetura proposta

**Mudanças** organiza uma campanha ou PR pela intenção: pedido, escopo, alterações, motivo por objeto, conhecimento afetado e validação disponível. O diff continua acessível; o resumo ajuda a compreender sua relação com o trabalho.

O comparador usa revisões identificadas, preserva objetos removidos na base e mostra adições, mudanças e remoções de relações. Renomeações incertas não são tratadas como continuidade garantida. O destaque de trabalho recente é independente do estado de validade dos fatos.

**Proposta** apresenta arquitetura planejada com origem, responsável, pressupostos e versão. Nós e relações propostos têm identificação visual e textual. **Comparar** aproxima proposta e código por correspondências explícitas. Uma correspondência sugerida precisa ser aceita antes de sustentar conclusões de implementação.

Um elemento planejado só ganha evidência de implementação quando aponta para fontes observadas e critérios satisfeitos. A conclusão de uma tarefa não altera automaticamente a classificação de toda a proposta. O vínculo com campanhas e contratos ajuda a mostrar o que ainda falta, sem substituir o sistema de execução do Orchestra.

A entrega inclui um plano real pequeno do próprio Atlas e sua comparação com a implementação. O contrato pode evoluir para planos maiores; o primeiro aceite não depende de extrair arquitetura completa de qualquer PRD arbitrário.

# 12 Agentes memória e atividade

A ação **Preparar contexto de trabalho**, acessível pela barra da investigação, reúne alvo explícito, responsáveis, regras aplicáveis, fatos relevantes, impacto conhecido, fontes e lacunas. O pacote referencia preparationTarget, ReadManifest, critérios de seleção e itens omitidos. A prévia conserva a investigação de origem e permite retornar antes de executar efeitos no host. Os mecanismos autoritativos do Atlas continuam responsáveis pela elegibilidade e composição.

A entrega ao Orchestra deve ter uma prévia e um resultado identificável. O usuário reconhece quatro momentos: preparação; validação; publicação ou disponibilização; entrega na chamada. Uma chamada pode ser retida e deve mostrar o motivo. Uma reconstrução feita agora não é recibo de uma chamada passada.

**Memória** reúne agentes em um seletor e separa regras de projeto, checkpoints e orientação. IDs estáveis são preservados; nomes apresentados vêm da configuração. O histórico append-only mantém sua semântica. Retomar uma sessão não reexecuta ferramentas históricas por inferência.

**Atividade** permite filtrar por projeto, sessão, agente, tarefa e tipo de ocorrência. A linha do tempo responde o que aconteceu, por que, qual versão foi usada e qual resultado foi registrado. **Mudanças** explica intenção e alteração do sistema; **Atividade** explica ocorrências operacionais. Ambas se conectam sem duplicar suas fontes.

Publicação e retomada precisam terminar na fronteira correta. Existem capacidades de preparação de Own e de briefing de respawn; publicar artefatos e criar uma nova sessão envolvem o host. As superfícies atuais de interface ainda incluem placeholders. A campanha prevê adaptar as capacidades existentes e implementar a integração do host com resultados reais no perfil suportado do Orchestra. [Sheets atuais](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/src/orchestra/chapters/atlas/sheets/more-sheets.tsx) · [Preparação de exportação Own](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/adapter-io/src/own-export.ts) · [Briefing de respawn](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/adapter-io/src/respawn-brief.ts).

Preparar artefatos, gravá-los, criar commit, publicar uma branch e abrir uma PR são efeitos distintos. A ação da interface informa quais deles realizará e usa a autorização aplicável. Uma operação de reparo que inclua publicação em Git não fica escondida em um botão genérico de atualização.

## Retomada com origem fixa

A ação principal é **Retomar deste checkpoint**, no modo origin-bound. Ela fixa o fold e o arquivo de contexto vinculados à origem escolhida. Regras e políticas aplicáveis à nova execução são verificadas no estado atual e apresentadas como fontes separadas. A ação distinta **Iniciar com memória atual** usa current-memory; nunca é um fallback silencioso da primeira.

O pedido registra operationId, mode, origin, memoryManifestId, governanceManifestId e preparedDigest. Origin identifica projeto, tarefa, seat, tentativa, sessão anterior, checkpoint, evento do fold e arquivo de contexto. Um campo inexistente na origem tem ausência explícita; a resolução não inventa um vínculo. O adaptador reaproveita respawnBrief onde suas referências são suficientes e resolve o fold por evento ou revisão do log vinculada à origem. Busca apenas por seat e tarefa não comprova a tentativa.

Vínculo ausente ou ambíguo impede a retomada origin-bound e informa o motivo. A prévia pode oferecer current-memory como outra escolha. O recibo do host associa a nova sessão e a entrega ao mesmo operationId. Reconciliar ou repetir esse identificador não cria uma segunda sessão.

O gate **AT2-G04** usa duas tentativas da mesma tarefa e seat, folds diferentes e memória posterior. Cada retomada entrega o conjunto anunciado; ausência de vínculo é tratada e a reconciliação não duplica sessão. O contrato fecha em BASE e a implementação pertence a AT2-ORQ-RESUME.

# 13 Sistema visual e interação

O acabamento deve nascer de proporção, leitura e consistência. A direção é sóbria, com superfícies claras ou escuras bem separadas, texto de alto contraste, bordas discretas e um acento funcional. Cores de estado aparecem onde ajudam a decidir.

Os tokens devem cobrir tipografia, espaçamento, densidade, cores, estados, elevação, raio, movimento e camadas. Tema e marca são configuráveis, compatíveis com white-label. Fontes, ícones e nomes de agentes não ficam espalhados como decisões locais em cada tela.

Como ponto inicial de design, usar 16 px para leitura, 14 px para controles e 12–13 px apenas para metadados secundários. Títulos principais ficam aproximadamente em 28–32 px. A escala de espaçamento parte de 4/8 px, com separação maior entre seções do que entre itens de um mesmo grupo. Monoespaçada fica reservada a código e identificadores.

Componentes centrais: cabeçalho de escopo, card de nó, aresta inspecionável, inspector, linha de fato, documento de ownership, quadro de resposta, indicador de cobertura, fila de revisão e recibo de ação. Construí-los com os estados completos evita que cada tela invente outra gramática visual.

**Inspector** serve à leitura contextual. **Modal** serve a uma decisão curta. **Página** serve a autoria ou operações extensas. Modais não se empilham. Fechar restaura foco e contexto. Formulário alterado protege o rascunho. Ações em andamento não parecem concluídas porque o painel foi fechado.

O produto deve funcionar em janelas menores, não apenas em um canvas de demonstração. Em largura reduzida, o inspector pode ocupar uma superfície própria, e a lista continua sendo uma alternativa completa ao mapa. As funções principais permanecem encontráveis. Texto principal e ações não encolhem para caber.

Teclado, foco visível, nome acessível, ordem de leitura, contraste, redução de movimento e retorno de foco são critérios de cada entrega. Atalhos respeitam campos de edição. Toda ação disponível por hover ou menu de contexto também tem um caminho visível ou acessível pelo teclado.

# 14 Arquitetura de integração

Manter Solid e a estrutura do Orchestra. Separar quatro responsabilidades: adaptadores de fonte; modelo e consultas de leitura; projeções; componentes de interface. Políticas, prova e elegibilidade permanecem nos mecanismos autoritativos do Atlas.

O contrato de leitura deve transportar projeto, snapshot ou revisões base/destino, escopo, identidade, fonte, cobertura e capacidades. Relações carregam tipo, direção e evidência. Cobertura é específica da operação: total conhecido, itens retornados, truncamento, tipos suportados e limitações.

O estado da investigação distingue scope, selection, impactOrigin e preparationTarget. Ele referencia um ReadManifest, sem tratar a revisão Git isoladamente como identidade de todo o conhecimento. Histórico e URL preservam o contexto reproduzível; preferências de câmera e largura do painel ficam na visão. Nenhum estado de consulta atravessa projetos ou contextos de acesso por acidente.

O motor de projeção agrega o grafo para uma tela sem alterar seus resultados analíticos. Layout é uma responsabilidade substituível. A primeira decisão técnica deve comparar o mecanismo atual com uma adaptação de layout hierárquico, incluindo ELK, em um experimento com prazo e critérios limitados. A escolha termina quando legibilidade, estabilidade e orçamento de interação forem atendidos.

O Floorplan oferece padrões úteis em `project`, `buildView`, quadros de resposta e layout. A implementação é um viewer próprio; a proposta é portar os conceitos e funções adequadas para os contratos de Atlas, preservando avisos de licença quando houver reutilização de código. [Viewer analisado](https://github.com/haydenschmitty/floorplan/blob/94f81b463b7617e06d873ac71323ce71644c8399/skills/floorplan/assets/viewer.html) · [Contrato das consultas](https://github.com/haydenschmitty/floorplan/blob/94f81b463b7617e06d873ac71323ce71644c8399/skills/floorplan/assets/graph-query.js).

Consultas longas têm identidade, progresso e cancelamento por requisição. Respostas antigas não substituem estado novo. Caches consideram projeto, revisão, escopo, operação e política de acesso. Operações de gravação verificam a revisão esperada, fornecem resultado por item e podem reconciliar um resultado incerto. Dados de repositório são conteúdo, não instruções autorizadas para executar ações.

## ReadManifest v1

Cada resultado referencia um manifesto imutável das fontes efetivamente consumidas. Ele contém projectId e, conforme a operação: code com revisão Git completa e digest da árvore; index com digest do artefato, revisão de origem e versões/configurações de extração; knowledge com geração e digest da projeção e de staging quando consumido; ownership com versão do catálogo, identificador nativo do snapshot e digest dos artefatos; memory com log ou conjunto de eventos consultados; policy com digest e identidade do contexto de acesso.

Fontes não consumidas são omitidas. Consistency é coherent ou mixed, acompanhada da composição e das limitações. Um manifesto mixed não pode sustentar um caminho supostamente homogêneo ou uma verificação que exija uma revisão única; essas operações recusam a execução incompatível. Leituras explicativas podem apresentar a composição explicitamente.

ManifestId é calculado sobre a representação canônica desses campos com a primitiva de identidade do Atlas. Horário e metadados de apresentação ficam fora do cálculo. A string nativa de OwnSnapshot continua preservada; não é usada sozinha como identidade do resultado. Nenhum ID de unidade, fato, âncora, evento ou snapshot existente é renomeado.

Cache e investigação salva usam manifestId e o digest da operação normalizada, incluindo quantificadores, universo, direção, profundidade e relações admitidas. A explicação preserva a pergunta realmente verificada: “pelo menos dois arquivos” não se torna “exatamente duas chamadas”. Erro de execução permanece distinto de um veredito de abstenção.

O gate **AT2-G01** mantém HEAD fixo, altera conhecimento/Own e depois somente o índice. Os manifestos mudam quando as fontes consumidas mudam; cache não colide; a investigação anterior conserva seu resultado. AT2-BASE-READ fecha contrato e prova de identidade; INVESTIGAR e os demais consumidores demonstram sua utilização.

# 15 Escala cobertura e confiabilidade

A estratégia de escala é carregar por escopo, agregar antes de renderizar, virtualizar listas, calcular e posicionar fora da interação principal quando necessário e reutilizar resultados por revisão. O número de linhas de código sozinho não dimensiona o trabalho: arquivos, símbolos, arestas, fan-out, ciclos, fatos e pacotes precisam entrar no perfil de dados.

No primeiro épico, registrar baseline em hardware e conjuntos de dados definidos. Usar o próprio Orchestra, um conjunto representativo do projeto grande e fixtures de estresse com topologias conhecidas. Dados sintéticos exercitam limites; não comprovam desempenho no projeto real.

| Orçamento inicial proposto | Alvo para calibração | Como medir |
| --- | --- | --- |
| Feedback de seleção local | Até 100 ms no percentil 95. | Instrumentação com dados já carregados. |
| Navegação para escopo em cache | Até 500 ms no percentil 95. | Da ação ao conteúdo útil. |
| Primeiro mapa útil em snapshot indexado | Até 2 s no percentil 95. | Ambiente, rede e tamanho declarados. |
| Trabalho prolongado | Progresso e cancelamento disponíveis. | Cenários de consulta, indexação e comparação. |

Esses valores são metas propostas, não resultados medidos. A calibração no primeiro épico fixa orçamento, corpus e ambiente; uma mudança posterior exige justificativa explícita. Indexar um repositório inteiro e abrir um mapa já indexado são operações medidas separadamente.

A cobertura acompanha toda conclusão. “Nenhum dependente encontrado” é diferente de “não existe dependente”. “Nenhum fato disponível” é diferente de “não há regra”. Limites de renderização, recuperação, extrator e permissão precisam continuar distinguíveis.

Quando chega uma revisão nova, o usuário vê que a investigação está baseada em uma versão anterior e pode atualizar. A interface não mistura silenciosamente código novo, ownership antigo e resposta de outra revisão. Operações com consistência parcial explicitam a composição das fontes.

# 16 Campanha de execução

A campanha tem sete épicos. Cada um entrega uma fatia demonstrável, com contratos, comportamento, estados degradados, documentação e evidência de aceite. O conjunto completo fecha o Atlas 2.0.

| Épico | Entrega | Dependências principais | Critério de saída |
| --- | --- | --- | --- |
| AT2 BASE | Catálogo, contratos, contexto, tokens e inventário de capacidades. | Base examinada e acesso às fontes. | Registro único B01–B08 concluído com as evidências exigidas; contratos futuros atribuídos e fatia vertical/visual aceita. |
| AT2 EXPLORAR | Mapa por escopo, nós, relações, zoom, lista e navegação. | BASE. | Jornada de unidade até arquivo e aresta, com retorno ao contexto e dados reais. |
| AT2 CONHECER | Fatos, ownership e estados compartilhados. | BASE. | Explicar afirmação, responsável, política e publicação a partir de fontes. |
| AT2 INVESTIGAR | Impacto, comparação de revisões, consultas e quadros de resposta. | EXPLORAR e CONHECER. | Pergunta até evidência e análise de mudança, com limites explícitos. |
| AT2 NARRAR | Telas, fluxos, mudanças por intenção e arquitetura proposta. | EXPLORAR e INVESTIGAR; ORQUESTRAR para os percursos operacionais completos. | Quatro percursos reais e comparação de uma proposta com implementação. |
| AT2 ORQUESTRAR | Revisão, memória, atividade, operação e pontes de publicação e sessão. | CONHECER; integração com INVESTIGAR. | Decisão e entrega de contexto registradas, com retomada pelo host suportado. |
| AT2 CONCLUIR | Migração, desempenho, acessibilidade e aceite integrado. | Todas as entregas anteriores. | Jornadas e inventário completos, gates obrigatórios aprovados e versão encerrada. |

```mermaid
flowchart TD
  B[BASE] --> E[EXPLORAR]
  B --> C[CONHECER]
  E --> I[INVESTIGAR]
  C --> I
  E --> N[NARRAR]
  I --> N
  C --> O[ORQUESTRAR]
  I --> O
  O --> N
  N --> F[CONCLUIR]
  O --> F
```

O diagrama mostra precedências. O caminho crítico temporal depende das estimativas obtidas na calibração, da equipe disponível e dos adaptadores ainda necessários. Planejamento, componentes e contratos de NARRAR e ORQUESTRAR podem avançar em paralelo antes de suas integrações finais.

Os percursos de publicação e retomada de NARRAR fecham depois das integrações correspondentes de ORQUESTRAR. As dependências do host são contratadas em BASE para evitar descobri-las no fim da campanha.

## Gate único de saída de BASE

BASE só encerra pelo registro **B01–B08** abaixo. O resumo da tabela de épicos remete a este gate. Cada item possui status, evidence, owner e remaining_work. O estado inicial de execução é PENDING; a aprovação deste contrato não é uma prova de implementação. Contratar uma integração futura não exige antecipar sua implementação em BASE.

| Item | Condição de saída | Evidência exigida em BASE | Responsável funcional |
| --- | --- | --- | --- |
| B01 | Perfil de lançamento fechado | Orchestra, fontes, relações, granularidades, extratores e fronteiras do host confrontados com o commit de partida. | Coordenação |
| B02 | Capacidades inventariadas | Onze rotas, dezoito ações e capacidades novas com porta, classificação, WP e responsável. | Contratos |
| B03 | Leitura coerente | ReadManifest, IDs nativos e cobertura contratados; objeto real preserva identidade e AT2-G01 passa na fronteira de leitura. | Dados |
| B04 | Escrita e persistência delimitadas | Produtor, armazenamento, autoridade, revisão esperada, resultado e compatibilidade documentados para cada escrita. | Contratos |
| B05 | Host contratado | Preparar, validar, publicar e retomar têm entradas/saídas, autorização, recibo e reconciliação definidos; lacunas atribuídas aos WPs. | Integração do host |
| B06 | Layout e orçamento decididos | Baseline medido no corpus/ambiente declarado; orçamento fixado e experimento de layout concluído com decisão registrada. | Exploração |
| B07 | Aceite congelado | Doze jornadas, quatro percursos, casos adversos, metas de orientação, referências visuais e gates do repositório vinculados à revisão da campanha. | Validação |
| B08 | Fatia vertical real aceita | Unidade → nó → inspector → fato/ownership → evidência → retorno, com três referências visuais verificadas. | UX e exploração |

Não existe um segundo gate aberto de “BASE perfeita”. Experimentos e protótipos necessários a B01–B08 podem avançar enquanto os itens estão pendentes; a multiplicação da solução pelas frentes dependentes exige a saída aprovada. Os WPs dependem das saídas concretas necessárias, não da conclusão de um épico inteiro por conveniência de nomenclatura.

## Pacotes de trabalho por épico

**BASE**

- Catalogar as onze rotas e dezoito superfícies de ação, classificando cada capacidade como integrada, interna, nova ou indisponível no perfil suportado.

- Fechar identidade, revisão, cobertura, relação, ownership, resultado de consulta e recibo de ação em contratos pequenos e versionados.

- Construir tokens e componentes de referência, fixtures compartilhadas, conjunto de avaliação e baseline de interação.

**EXPLORAR**

- Conectar catálogo real, agrupamentos físicos e lógicos, navegação e compatibilidade de links.

- Implementar projeção por escopo, arestas agregadas e inspector comum.

- Entregar zoom semântico, câmera estável, teclado, lista e comportamento em largura reduzida.

**CONHECER**

- Unificar biblioteca e detalhe dos fatos com âncoras, evidência, relações e estados.

- Entregar ownership com responsabilidade, política, documento, publicação e consumo separados.

- Garantir coerência de identidade e estado nas transições entre fato, nó, documento e consulta.

**INVESTIGAR**

- Expor alcance estrutural e integrar a primitiva de impacto de Own para comparar revisões.

- Conectar operações determinísticas, verificação e explicação em linguagem natural com referências validadas.

- Entregar quadros de resposta, cancelamento isolado, investigações salvas e exportação de resultados com fontes.

**NARRAR**

- Mapear telas do Orchestra para fontes e relações, com cobertura por extrator.

- Entregar quatro percursos versionados, incluindo pausas, inspeção e retomada.

- Vincular mudanças à intenção e implementar Código, Proposta e Comparar com correspondências explícitas.

**ORQUESTRAR**

- Migrar decisões e formulários de revisão, com prévia, concorrência e resultado por item.

- Integrar memória, atividade, descoberta e operação com dados e recibos reais.

- Conectar preparação, publicação e retomada às capacidades do host, com reconciliação de falhas e estado incerto.

**CONCLUIR**

- Completar matriz de rotas e ações; migrar links; remover entradas duplicadas e placeholders do perfil suportado.

- Executar a matriz integrada de jornadas, estados, larguras, temas e orçamentos fixados.

- Publicar documentação da versão, evidências dos gates, limitações do perfil e decisão explícita de encerramento.

# 17 Organização do trabalho e migração

O contrato de cada pacote registra objetivo, entradas, saídas, completeness criteria, success criteria, invariants, quality standards e DoD, além de dependências, evidências, condições de interrupção e responsável funcional. Cada WP recebe um executor e um revisor identificados antes de começar. IDs estáveis vinculam o pacote à revisão da campanha e ao commit de partida. Nenhuma atribuição funcional deste documento afirma que uma sessão de execução já foi iniciada.

## Autoridade do contrato

O conjunto PLAN.md, CONTRACTS.md e acceptance.json da revisão **AT2-R1**, no commit publicado em docs/specs/atlas-2 do repositório gustavomhss/hugr-orchestra, é o contrato autoritativo desta revisão. A Page apresenta esse conteúdo e aponta para o commit imutável. O código e os resultados observados continuam determinando o que está efetivamente implementado.

Cada WP fixa contractRevision, contractCommit, baseCommit, critérios aplicáveis e evidenceRefs. O SHA do commit que contém os documentos é obtido do Git, sem inserir um hash autorreferente nos próprios arquivos. Alteração de critério recebe nova revisão e lista os WPs afetados. Mudanças editoriais e ideias posteriores não invalidam aceites anteriores. A revisão seguinte só se torna vigente para os pacotes que a adotarem explicitamente.

O encadeamento de aceite é critério versionado → WP → commit de implementação → evidência. Dependências externas recebem estado BLOCKED, motivo e condição de retomada; não geram reabertura de auditoria sem nova evidência.

Após BASE, três frentes podem trabalhar em paralelo: exploração visual; conhecimento e ownership; adaptadores e operações. Consultas e narrativas integram essas frentes por contratos compartilhados. Uma pessoa ou agente mantém responsabilidade pela coerência global de navegação, linguagem e estados. Alterar um contrato comum exige registrar o impacto nas outras frentes.

Na organização do Orchestra, as funções de planejamento, contratos, execução, validação e coordenação podem ser atribuídas aos agentes configurados para esses papéis. A divisão de trabalho não fica codificada por nome na interface.

A migração usa uma chave de ativação por superfície. Leituras novas podem ser comparadas com resultados antigos sobre o mesmo snapshot. Escritas continuam passando pelo caminho autoritativo único. Quando uma superfície nova assume a função, links antigos redirecionam preservando IDs, filtros e escopo.

Cada incremento precisa ser utilizável antes da remoção da superfície anterior. A reversão de uma interface pode voltar à implementação anterior; ela não desfaz decisões persistidas. O encerramento remove o caminho antigo coberto e evita manter dois produtos divergentes.

## Compatibilidade após reversão

Cada WP com escrita declara format_change: none ou o conjunto de formatos persistidos alterados. Sem mudança de formato, registra a compatibilidade e verifica um caso representativo da porta afetada. Para cada formato alterado, o gate **AT2-MIG-WRITE** executa uma escrita válida, volta à interface anterior e verifica leitura, IDs, navegação e preservação dos dados, sem repetir efeitos ou duplicar eventos. A mesma prova pode atender várias telas que usam o formato.

Formato inteiramente novo, sem consumidor anterior, deve permanecer preservado e ser ignorado com segurança pela interface anterior. Mudança de formato existente exige leitura compatível, adaptador ou procedimento de recuperação executável antes de ativação. Não se exige desfazer eventos imutáveis. CONCLUIR encerra a migração quando os formatos afetados têm essa evidência.

Antes de iniciar cada pacote, conferir o delta da base atual em relação ao commit examinado. Se uma capacidade já tiver evoluído, atualizar o contrato daquele pacote. Isso não reabre a análise de todo o produto.

Estimativa de calendário vem depois da primeira fatia real, quando catálogo, integração e layout tiverem custo observado. A primeira estimativa deve declarar capacidade da equipe, trabalho paralelo possível, dependências e margem para integração. Uma soma de dias imaginados por tela não representa esse trabalho.

# 18 Aceite da experiência

| Jornada | Evidência de conclusão |
| --- | --- |
| Encontrar uma unidade e aprofundar | Nó, arquivo e relação acessíveis; voltar restaura o contexto. |
| Entender ownership | Responsável, política, briefing e publicação explicados sem confusão. |
| Investigar impacto de um objeto | Caminho justificativo, alcance e cobertura verificáveis. |
| Comparar uma mudança | Base/destino, removidos, arestas e conhecimento considerados. |
| Consultar uma regra | Resposta ligada a fato, autoridade e evidência. |
| Verificar uma afirmação | Proven, refuted ou abstain compatível com o resultado do mecanismo. |
| Revisar e ratificar | Efeito real registrado, sem alterar estados não comprovados. |
| Partir de uma tela | Relações até a implementação com origem e lacunas visíveis. |
| Seguir um fluxo | Cada passo inspecionável e classificação correta da narrativa. |
| Comparar código e proposta | Fonte planejada distinta da implementação e correspondências explícitas. |
| Entregar e retomar contexto | Pacote, validação, entrega e sessão ligados a recibos reais. |
| Retomar investigação salva | Revisão e resultado preservados; nova execução não reescreve o anterior. |

Adicionar casos adversos que testem riscos concretos: ciclo no grafo; nó removido; caminho intermediário oculto por filtro; relações documentais; extração parcial; fonte sem permissão; conflito de ownership; fato sem prova; store somente leitura; revisão alterada durante decisão; lote parcialmente recusado; consulta cancelada em uma sessão enquanto outra continua; publicação de resultado incerto.

Esses testes devem verificar contratos e comportamento do usuário. Não criar uma coleção extensa de testes que apenas espelha componentes internos. Testes de regressão, integração e navegação cobrem os riscos identificados; os gates exigidos pelo repositório rodam no GitHub Actions.

A matriz de qualidade cobre estados aplicáveis e combinações relevantes ao risco. Não exige o produto cartesiano de todas as telas, temas, larguras e permissões. Componentes compartilhados absorvem a verificação transversal, e as jornadas críticas recebem validação integrada.

A validação visual usa um conjunto limitado de telas e estados de referência, nos temas e larguras fixados. Mapa, documento, tabela, resposta e formulário precisam de revisão real de layout. Testes lógicos do protótipo não substituem essa evidência.

A avaliação de encontrabilidade inclui duas tarefas sem caminho, ID ou unidade fornecidos: encontrar a parte que cumpre uma finalidade de produto e partir de uma tela reconhecível para chegar à implementação. O corpus inicial contém seis objetos reais, incluindo nome técnico, dois arquivos homônimos, componente compartilhado e objeto sem fatos. A finalidade exibida registra fonte, revisão e responsável pela declaração; ausência de descrição tem fallback explícito.

**Revisão delimitada AT2-UX-FIND-R2.** Por instrução explícita do usuário,
cinco agentes distintos, com perfis diferentes, substituem a exigência de reunir
cinco humanos nesta rodada. A [revisão vigente](execution/UX-FIND.md) e sua
[síntese](execution/UX-AGENT-REVIEW.md) registram cinco pareceres concluídos
(**AGENT_REVIEW_COMPLETED / COMPLETE_WITH_FINDINGS**).
O uso de amostras estáticas é uma adaptação operacional desta execução às capturas
disponíveis; não é aprovação de T1/T2 pelo usuário nem alteração de sua meta técnica.
Os dez resultados T1/T2 são **NOT_VERIFIABLE_FROM_STATIC_SAMPLE**; não se infere
tempo, sucesso interativo ou aprovação por voto de quatro entre cinco agentes.
A meta técnica de objeto/evidência corretos, em até 240 s e sem orientação,
permanece aplicada ao desempenho individual dos agentes, ainda sem comprovação.
O corpus e o critério humano abaixo permanecem como histórico e referência
técnica, com 0/5 humanos; a coleta humana não é bloqueio ativo. Achados e aceite
visual de Gustavo continuam abertos, e o aceite global permanece NOT_GRANTED.

A meta inicial do gate **AT2-UX-FIND** é cinco sessões formativas com pessoas que não conheçam os caminhos escolhidos, com pelo menos quatro concluindo cada tarefa em até quatro minutos, sem orientação, identificando o objeto correto e sua evidência. Registrar tempo, intervenções e confusões. A amostra é formativa, não prova estatística. BASE fixa corpus e protocolo; a prova da primeira tarefa acompanha EXPLORAR e a entrada por tela acompanha NARRAR. Mudança de meta exige revisão explícita antes da avaliação; não é ajustada depois para transformar falha em aprovação.

# 19 Definição de pronto e limites

Atlas 2.0 está concluído quando as doze jornadas passam, as onze rotas e dezoito superfícies inventariadas têm destino correto, as capacidades novas contratadas estão integradas, os quatro percursos usam fontes reais e os gates obrigatórios passam no candidato final. Os cenários AT2-G01–G04, AT2-UX-FIND, AT2-UX-TARGET e AT2-MIG-WRITE têm evidência no épico responsável. Encerrar achados no planejamento não altera esses estados de execução.

Os estados de carregamento, vazio, erro, parcialidade, indisponibilidade, somente leitura, conflito e resultado incerto precisam existir onde fazem sentido. Não pode haver defeito aberto que impeça uma jornada central, cause perda de trabalho, cruze contextos de sessões ou apresente evidência falsa. Os orçamentos calibrados devem ser cumpridos no conjunto acordado.

O perfil de lançamento inclui o próprio Orchestra, os tipos de relação e extratores explicitamente suportados, além das capacidades reais de publicação e sessão do host. Outras linguagens, provedores e convenções podem ser acrescentados por adaptadores, com cobertura declarada. Esse limite permite concluir a campanha sem apresentar completude universal.

Todas as capacidades de Floorplan selecionadas para o Atlas estão dentro da campanha: escopo hierárquico, zoom semântico, nós legíveis, seleção e aprofundamento, quadros de resposta, telas, fluxos, mudanças por intenção, cobertura e separação entre proposta e código. Ideias adicionais entram em uma versão posterior sem reabrir entregas aceitas.

Uma revisão independente do escopo contratado é seguida de correção e verificação dos achados. Um problema reabre trabalho quando demonstra violação de critério ou regressão da campanha. Uma capacidade comprometida para a 2.0 continua pendente enquanto sua integração não existir; apresentar “indisponível” é um estado correto para uma limitação real do ambiente, não um substituto da implementação.

O resultado esperado é uma experiência na qual o usuário reconhece onde está, encontra a função de que precisa e consegue seguir uma conclusão até sua evidência. O acabamento visual reforça essa clareza em cada tela.

# 20 Próxima entrega concreta

A primeira entrega executável é **AT2 BASE com o gate B01–B08**. A fatia usa catálogo real de uma unidade, nó legível, inspector, fato, ownership, revisão e retorno. Três referências fixam a gramática: mapa com inspector e objeto externo; documento de ownership; quadro de resposta com fontes obtido por leitura determinística já disponível. A referência de resposta não exige antecipar o pipeline de linguagem natural.

A avaliação visual inicial usa larguras de 1440 e 1024 px. São seis capturas principais das três superfícies nessas larguras, com verificação transversal dos componentes no segundo tema. Não pode haver sobreposição, corte da ação principal ou texto essencial ilegível; comandos centrais funcionam por teclado e o retorno conserva contexto. UX e um revisor independente registram aceite ou defeitos concretos. Esses são critérios propostos de execução; as capturas e o aceite ainda precisam ser produzidos.

Essa fatia testa as decisões mais caras antes de espalhá-las pelo aplicativo: identidade, integração de fontes, layout, semântica de estados e preservação de contexto. Ela também produz a primeira medida de custo para estimar as demais entregas.

O demonstrador central da campanha será: **abrir uma tela do Orchestra, localizar sua implementação, investigar uma mudança, examinar um fato e seu ownership, preparar o contexto de trabalho e conferir o recibo da entrega ao agente**. Essa sequência conecta a ambição do Atlas 2.0 a um resultado que pode ser observado e aceito.

# 21 Inventário de migração

O inventário abaixo estabelece a cobertura inicial da campanha. Mudanças da base durante a execução atualizam a linha correspondente, com registro de escopo, sem substituir o aceite por uma auditoria aberta.

| Rota existente | Destino na versão 2.0 |
| --- | --- |
| `overview` | Resumo do Atlas e diagnóstico detalhado em Operação. |
| `explore` | Explorar, com mapa, lista e hierarquia. |
| `unit` | Escopo de exploração e detalhe da unidade. |
| `fact` | Página de fato e inspector contextual com a mesma identidade. |
| `review` | Revisão de conhecimento e decisões. |
| `activity` | Atividade e recibos, ligada às mudanças por intenção. |
| `genesis` | Operação e Descoberta, com execução e resultados próprios. |
| `architecture` | Como funciona, com referências aos mecanismos reais. |
| `ownership` | Ownership explícito na navegação principal. |
| `how` | Percurso de um fato, dentro de Fluxos e Como funciona. |
| `memory` | Memória com seletor de agente e contexto da sessão. |

[Contrato de rotas atual](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/packages/app-shell/src/orchestra/chapters/atlas/atlas-route.ts).

| Superfícies de ação | Experiência de destino |
| --- | --- |
| `add-fact`, `edit`, `classify`, `link` | Autoria e organização contextual, com página para tarefas extensas. |
| `ratify`, `rule` | Decisão de governança, com evidência e consequência explícitas. |
| `promote-all`, `promote-result` | Prévia de lote e resultado por item. |
| `verify`, `reconcile` | Consulta ou diagnóstico com resultado do mecanismo competente. |
| `mine`, `producers`, `iv-delegate` | Descoberta com configuração, progresso e resultados. |
| `hotset`, `territory` | Administração de escopo e responsabilidade. |
| `republish`, `respawn` | Fluxos completos ligados ao host, com preparação e efeitos separados. |
| `retire` | Aposentadoria de fato, preservando o histórico e explicando o efeito. |

O inventário soma dezessete IDs de sheets e a aposentadoria interna do fato. O nome de uma superfície não comprova que sua integração esteja pronta. Em BASE, cada linha recebe capacidade atual, porta de execução, dependência e evidência de aceite.

## Capacidades novas e sua origem

As capacidades novas usam documentos JSON com esquema versionado e adaptadores pequenos. O armazenamento inicial é local ao projeto no diretório de dados resolvido pelo host, em atlas-ui/v1. Registros imutáveis ficam em objects, identificados pelo digest de conteúdo; índices de coleção e rótulos usam revisão esperada e atualização atômica. Essa é uma capacidade nova do adaptador, não uma API já existente.

Artefatos de sessão não entram automaticamente no Git. Declarações de arquitetura podem ser publicadas explicitamente em .orchestra/atlas-design no repositório, com diff revisável. Essa publicação não ratifica fatos nem comprova implementação. Extrações derivadas ficam em cache por manifesto e podem ser reconstruídas; resultados salvos mantêm o conteúdo registrado e indicam referências cuja fonte não foi preservada.

| Capacidade | Produtor | Persistência e autoridade | Porta e WP |
| --- | --- | --- | --- |
| Resultado de consulta | Operações Atlas; modelo organiza a explicação. | Efêmero até salvar; cada conclusão mantém a autoridade da fonte. | Adaptador de consultas; AT2-INV-QUERY. |
| Investigação e exportação | Envelope validado de resultado, operação e manifesto. | Documento local imutável; nova execução cria outro ID; exportação é ação explícita. | I/O de artefatos; AT2-INV-ARTIFACT. |
| Fluxo salvo | Passos de investigação com referências validadas. | Variante do mesmo documento local; execução observada exige recibos. | I/O de artefatos; AT2-NAR-FLOW. |
| Tela e implementação | Extrator suportado e declaração explícita. | Cache por manifesto; declarações versionadas quando publicadas; sugestões permanecem propostas. | Catálogo; AT2-NAR-SCREEN. |
| Proposta e correspondência | Plano importado/identificado e decisão explícita. | Documento local versionado; aceitação registra ator, versão e referências; publicação opcional revisável. | Adaptador de propostas; AT2-NAR-PLAN. |
| Mudança por intenção | Campanha, WP, PR e diff autorizados. | Referências às fontes e cache local; preserva a autoridade dos sistemas de origem. | Adaptador de mudanças; AT2-NAR-CHANGE. |
| Finalidade de objetos | Declaração curada ou descrição existente com fonte. | Catálogo com origem/revisão; fallback quando ausente; rótulo não muda ID. | Catálogo; AT2-EXP-CATALOG. |
| Publicação e retomada | Preparação Atlas e efeitos do host. | Recibos no mecanismo operacional existente, vinculados à operação. | Ponte do host; AT2-ORQ-PUBLISH e AT2-ORQ-RESUME. |

O ator que lê ou exporta um artefato continua sujeito ao contexto de acesso das fontes. Persistir uma referência não concede acesso novo. Cada WP verifica primeiro o contrato existente reutilizável e implementa apenas o adaptador ou armazenamento faltante dentro deste recorte.

# 22 Registro das decisões de integração

| Tema | Direção adotada | Resolução exigida em BASE |
| --- | --- | --- |
| Identidade | Referências tipadas e ReadManifest sobre IDs existentes. | Implementar a fronteira de leitura e provar AT2-G01. |
| Catálogo | Índice e fontes suportadas, incluindo itens sem fatos. | Definir grupos de exploração e unidades Own reais. |
| Layout | Projeção hierárquica com motor substituível. | Escolher por experimento limitado no corpus definido. |
| Impacto | Reutilizar primitivas Atlas e expor resultados completos. | Contratar adaptadores, cobertura e fontes das duas revisões. |
| Consultas | Operações determinísticas com explicação referenciada. | Definir intenções suportadas, envelope e cancelamento. |
| Publicação e retomada | Preparação Atlas e efeitos pelo host. | Confirmar pontes, autorizações e recibos no perfil de lançamento. |
| Escala | Carregamento por escopo e agregação. | Medir baseline e congelar orçamentos e ambiente. |
| Aceite | Gate único B01–B08 e cenários AT2 registrados. | Produzir as evidências de BASE; fixar executor/revisor dos WPs seguintes. |

As decisões desta revisão estão fixadas nos contratos acima e nos arquivos versionados. BASE produz as provas de sua saída B01–B08, identifica o delta da implementação e atribui a execução restante aos WPs correspondentes. Não se reabre a concepção completa para produzir essas evidências.

# 23 Resolução dos achados da revisão

Os dez achados estão **resolvidos no contrato de planejamento AT2-R1**. As provas de implementação permanecem PENDING e são exigidas nos momentos abaixo. Responsável funcional é o papel que assina o pacote; executor e revisor concretos são vinculados antes do início do WP.

| Achado | Resolução no plano | Pacote e responsável | Evidência de implementação |
| --- | --- | --- | --- |
| R01 | Gate único B01–B08 e referências visuais com fatia real. | AT2-BASE-GATE; coordenação e UX. | Registro de saída completo. |
| R02 | ReadManifest, identidade composta e cache por operação. | AT2-BASE-READ; dados. | AT2-G01 e consumidores integrados. |
| R03 | Cobertura por universo/extração/travessia/apresentação. | AT2-BASE-READ e AT2-INV-IMPACT; dados e grafo. | AT2-G02. |
| R04 | Causa e testemunho por revisão de cada inclusão. | AT2-INV-IMPACT; grafo. | AT2-G03. |
| R05 | origin-bound separado de current-memory e operação idempotente. | AT2-ORQ-RESUME; integração do host. | AT2-G04. |
| R06 | Produtores, persistência e portas das capacidades novas. | AT2-BASE-CAP e WPs consumidores; contratos. | B02/B04 e integração das respectivas portas. |
| R07 | Tarefas por finalidade com corpus heterogêneo. | AT2-EXP-FIND e AT2-NAR-SCREEN; UX e catálogo. | AT2-UX-FIND. |
| R08 | Barra da investigação, preparationTarget e transições explícitas. | AT2-BASE-UX e AT2-ORQ-CONTEXT; UX e host. | AT2-UX-TARGET. |
| R09 | Contrato GitHub por revisão e commit; Pages como apresentação. | AT2-BASE-GATE; coordenação. | WP ligado a contrato, base, implementação e evidência. |
| R10 | Compatibilidade declarada e reversão após escrita por formato. | AT2-END-MIGRATE; integração e validação. | AT2-MIG-WRITE. |

Uma alteração posterior reabre apenas o achado ou WP afetado quando houver violação do critério, regressão ou mudança de premissa registrada. A verificação desta revisão documental termina ao conferir que essas resoluções estão incorporadas e consistentes; ela não substitui os gates de execução.
