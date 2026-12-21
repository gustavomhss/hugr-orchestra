# Atlas 2.0 Revisão adversarial do plano

**Parecer atualizado — AT2-R1: os dez achados estão resolvidos no contrato de planejamento. A execução de AT2 BASE pode seguir pelo gate único B01–B08.** O aceite de BASE e as provas de implementação continuam PENDING. A revisão documental está encerrada; os cenários abaixo permanecem como critérios de execução nos WPs responsáveis.

Os achados históricos abaixo foram produzidos a partir do [Plano de produto e execução do Atlas 2.0](https://chatgpt.com/space/page_8e1d7232a604819199f6c5e71edfca0e), na revisão anterior lida em 30 de novembro de 2026, e de fontes do HuGR Orchestra fixadas no commit `b93b5163afa98296b3682cbdac7159d5cd2df70c`. A revisão reuniu análise independente de produto, arquitetura e execução e inspeção dirigida do código. Os cenários técnicos são contraexemplos derivados da leitura, não incidentes reproduzidos em produção.

A revisão AT2-R1 incorpora as correções no plano, em CONTRACTS.md e no registro acceptance.json. Cada achado possui resolução, WP, responsável funcional e prova exigida. Esses contratos especificam a implementação futura; esta atualização documental não afirma que o produto já execute as capacidades propostas.

# 1 Síntese dos achados

| ID | Achado | Consequência principal | Momento de fechamento |
| --- | --- | --- | --- |
| R01 | Saída resumida de BASE é mais fraca que suas obrigações. | Expandir uma fundação ainda não validada. | Antes de aceitar BASE. |
| R02 | Commit e nome de snapshot não identificam todo o estado consultado. | Misturar evidências ou reutilizar resposta incompatível. | Contrato em BASE; verificação nos consumidores. |
| R03 | COMPLETE do impacto não prova completude global dos consumidores. | Apresentar ausência de resultado como ausência de impacto. | Contrato em BASE; gate de INVESTIGAR. |
| R04 | O recibo agregado não fornece caminho e causa por inclusão. | Desenhar relações ou caminhos que não sustentam a conclusão. | Contrato em BASE; gate de INVESTIGAR. |
| R05 | Retomada não fixa a origem do fold da memória na tentativa escolhida. | Entregar um briefing com origens diferentes sem informar. | Contrato do host em BASE; gate de ORQUESTRAR. |
| R06 | Capacidades novas têm inventário de execução menos explícito que a migração. | Descobrir produtores e persistência durante a construção. | Antes de aceitar BASE. |
| R07 | Navegação é testada depois de localizar o objeto. | Um mapa navegável continuar exigindo conhecer o repositório. | Corpus em BASE; aceite de EXPLORAR. |
| R08 | Preparar contexto não tem entrada canônica nem alvo herdado definidos. | Esconder a ação central ou preparar o escopo errado. | Decisão de UX em BASE; gate de ORQUESTRAR. |
| R09 | Falta definir a autoridade da versão do contrato usado no aceite. | Reabrir trabalho aceito por divergência documental. | Antes de distribuir WPs. |
| R10 | Reversão da interface não tem prova após uma escrita. | Voltar o frontend sem recuperar a capacidade de operar. | Gate da migração de escrita. |

Nenhum achado exige abandonar os sete épicos, retirar capacidades aprovadas ou especificar todas as telas antes de começar. Os contratos podem ser fechados em BASE, e suas implementações permanecem nos épicos responsáveis. O bloqueio proposto é aceitar BASE ou uma capacidade dependente sem a condição correspondente.

# 2 R01 A saída de BASE permite encerrar menos do que foi prometido

**Referências:** §§15, 16, 18, 20 e 22 do plano.

A tabela de épicos aceita BASE quando um objeto percorre adaptador, URL e inspector com identidade e revisão coerentes. A seção da próxima entrega pede mais: uma fatia com unidade, fato, ownership e retorno de navegação, além de três referências visuais. Outras seções exigem fixar corpus, ambiente, critérios, orçamento e decisões de integração.

**Cenário de quebra:** a equipe apresenta um objeto real navegável e marca BASE como concluído. A relação entre mapa, documento e resposta ainda não foi avaliada; o perfil do host e o contrato de estado composto continuam em aberto. As três frentes seguintes começam e tomam decisões incompatíveis sobre essas lacunas.

O plano já impõe as obrigações detalhadas. A falha é permitir que a síntese mais provável de orientar o acompanhamento não aponte para elas.

**Correção mínima:** estabelecer um único registro de saída de BASE, referenciando a fatia vertical, as decisões da §22, o inventário completo e os critérios de avaliação. A tabela deve remeter explicitamente a esse registro. Uma integração futura pode continuar pendente, desde que tenha contrato, escopo e responsável definidos.

**Fechamento:** demonstrar a navegação mapa → fato → ownership → retorno, conferir as três referências visuais e registrar as decisões obrigatórias. O quadro de resposta pode ser uma referência visual com objetos reais; não é necessário implementar antecipadamente toda a orquestração de consultas. A expansão utiliza a gramática que foi efetivamente aceita.

# 3 R02 A revisão do código não fixa o estado do conhecimento

**Referências:** §§9, 14 e 15 do plano.

O plano exige revisão coerente, cache por contexto e preservação de investigações. Falta tornar obrigatório o significado de snapshot quando as fontes evoluem separadamente.

No código examinado, `buildOwnExport` obtém o pack do estado vivo e forma o nome de snapshot com o HEAD. `exportOwnSnapshot` preserva o identificador recebido. A superfície também transporta gerações de conhecimento e staging separadamente do código. Portanto, o nome textual de um snapshot não é necessariamente uma identidade imutável de todo seu conteúdo. [Construção do export](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/adapter-io/src/own-export.ts) · [Contrato do snapshot](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/retrieval/src/own-snapshot.ts) · [Superfície de leitura](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/adapter-io/src/surface/types.ts).

**Cenário de quebra:** manter o mesmo commit, alterar um fato ou sua autoridade e preparar outro Own. Os packs podem diferir sem mudar o nome `atlas-own-export:<HEAD>`. Uma chave de cache baseada somente nessa string pode confundir os resultados. Uma investigação antiga pode aparentar a mesma revisão enquanto mostra orientação nova.

**Correção mínima:** definir um manifesto de versões das fontes usadas na operação, ou identidade composta equivalente. Ele deve identificar código, índice e conhecimento, acrescentando catálogo, Own e memória quando participarem da resposta. Usar essa identidade em resultados, cache e histórico; preservar IDs nativos dos objetos. A interface pode mostrar uma descrição simples dessa composição.

**Fechamento:** mantendo HEAD fixo, alterar conhecimento e reconstruir Own. O resultado novo não colide com o anterior; a investigação antiga preserva o que foi registrado. Repetir com alteração apenas do índice. Uma leitura com gerações diferentes declara sua composição.

Esse achado não demonstra que um cache atual esteja incorreto. Define o contrato que a nova experiência precisa cumprir antes de tratar revisão ou snapshot como chave suficiente.

# 4 R03 COMPLETE tem um universo mais estreito que a promessa de impacto

**Referências:** §§6, 14 e 15 do plano.

Reutilizar `ownImpact` é a decisão correta. Seu campo de cobertura precisa ser interpretado com o universo do cálculo, a capacidade de extração e as fontes disponíveis.

O fechamento reverso usa arestas resolvidas. Sua sinalização de referências não resolvidas examina a origem e os nós já alcançados. Uma origem desconhecida que esteja fora desse conjunto não é descoberta pela própria travessia. [Fechamento reverso](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/index/src/depgraph.ts) · [Composição do impacto](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/index/src/own-impact.ts).

**Cenário de quebra:** A tem uma chamada dinâmica cujo alvo o índice não resolveu; B é alterado. A busca reversa em B não alcança A por essa chamada. Se o alvo real for B, existe um consumidor não identificado, embora a primitiva possa conservar COMPLETE para o conjunto conhecido.

Esse exemplo não autoriza declarar A como dependente a partir do índice. Ele demonstra que o campo, sozinho, não prova a inexistência de outros consumidores.

**Correção mínima:** distinguir cobertura da travessia, cobertura da extração e limite de apresentação. Um resultado pode estar completo sobre as relações resolvidas do índice e continuar limitado quanto ao sistema real. Quando a conclusão negativa não é sustentada, a interface mostra os dependentes encontrados e as lacunas relevantes.

**Fechamento:** exercitar uma referência não resolvida cuja origem esteja fora da closure, além de uma linguagem ou região não extraída. Nenhum desses casos pode produzir uma alegação irrestrita de ausência de dependentes. A avaliação deve declarar o universo de qualquer denominador de cobertura.

O próprio plano já distingue não encontrar de provar inexistência. O ajuste é transformar esse princípio no contrato obrigatório de adaptação do enum existente.

# 5 R04 Um conjunto de impactados não explica cada inclusão

**Referências:** §§6 e 14 do plano.

`OwnImpactReceipt` reúne o alcance das duas revisões e também inclui mudanças do conhecimento e ancestrais estruturais. Ele não carrega um caminho testemunha nem a revisão e a causa de cada inclusão. [Estrutura do recibo e algoritmo](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/index/src/own-impact.ts).

**Cenário de quebra:** na base existe A → B; no destino existe B → C, enquanto A → B foi removida. Um comparador que busque caminhos sobre a união de arestas pode exibir A → B → C, embora nenhuma revisão contenha esse caminho.

Há outro caso: um diretório pai pode estar na coleção por agregar o conteúdo de um filho. Tratá-lo como consumidor de código trocaria a causa da inclusão. Uma mudança exclusivamente de conhecimento também pode não ter caminho estrutural de dependência.

**Correção mínima:** o adaptador deve produzir causa e origem por inclusão. Para dependência estrutural, fornecer um caminho cujas arestas pertençam à mesma revisão. Quando o resultado existir nas duas versões, manter testemunhos separados. Para composição ou mudança de conhecimento, apresentar o motivo correspondente.

**Fechamento:** impedir o caminho misto do exemplo; mostrar ancestral de composição e alteração apenas de conhecimento nas camadas corretas. A interface pode agregar a apresentação, desde que conserve a explicação de origem.

O achado não é um bug demonstrado em `ownImpact`. O algoritmo atual calcula cada closure separadamente; o risco está em um adaptador ou apresentação que tente reconstruir explicações a partir de sua união sem preservar as fontes.

# 6 R05 Retomar um checkpoint exige definir a origem da memória

**Referências:** §§10, 12 e 18 do plano.

O plano promete um percurso do checkpoint à retomada e propõe reutilizar os mecanismos existentes. Isso exige fixar qual memória o usuário está escolhendo entregar.

`respawnBrief` seleciona uma tentativa para recuperar metadados e contexto, mas a busca do fold recebe seat e tarefa, sem a tentativa ou o checkpoint. A recuperação do fold também usa owner e unidade como chave de seleção. [Briefing de respawn](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/adapter-io/src/respawn-brief.ts) · [Recuperação do fold](https://github.com/gustavomhss/hugr-orchestra/blob/b93b5163afa98296b3682cbdac7159d5cd2df70c/modules/atlas/packages/memory/src/respawn.ts).

**Cenário de quebra:** existem duas tentativas da mesma tarefa e seat, com memórias diferentes. O usuário escolhe uma delas. A prévia pode combinar o contexto da tentativa escolhida com um fold selecionado por outra regra no arquivo de memória.

**Correção mínima:** decidir se a ação retoma a memória da origem escolhida ou prepara trabalho novo com memória atual. A primeira alternativa precisa vincular um evento ou revisão do log à origem. A segunda deve mostrar a composição na prévia e no recibo, sem descrevê-la como reprodução do checkpoint.

**Fechamento:** duas tentativas da mesma tarefa, folds diferentes e uma mudança posterior de memória. Cada retomada entrega exatamente o conjunto anunciado, com referência verificável na nova sessão. Esse teste não exige replay de ferramentas nem altera a regra de não repetir chamadas históricas.

# 7 R06 O inventário precisa incluir as capacidades novas

**Referências:** §§9–11, 16 e 21–22 do plano.

O inventário explícito detalha onze rotas e dezoito superfícies existentes. A versão também promete investigações salvas, fluxos derivados, propostas versionadas, correspondências aceitas, catálogo de telas e mudanças associadas à intenção.

**Cenário de quebra:** a equipe encerra a matriz de migração, mas descobre em INVESTIGAR ou NARRAR que ainda não decidiu onde um resultado histórico fica salvo, quem produz uma proposta, como aceitar uma correspondência ou de onde vem a intenção da mudança. Cada frente cria uma solução local, ou um novo backend aparece como pré-requisito tardio.

**Correção mínima:** estender a mesma matriz às capacidades novas já comprometidas. Para cada uma, registrar produtor, persistência, autoridade, porta de leitura ou escrita e WP responsável. Classificar reaproveitamento, adaptação ou trabalho novo. Isso pode ser atendido por mecanismos existentes ou arquivos versionados; não implica criar uma plataforma adicional.

**Fechamento:** toda capacidade nova tem origem e preservação definidas, inclusive o comportamento quando a fonte histórica não está disponível. Nenhuma função prometida depende de infraestrutura implícita. A implementação continua no épico apropriado.

# 8 R07 Encontrar pelo significado precisa entrar no aceite

**Referências:** §§1, 4, 5 e 18 do plano.

A promessa é encontrar uma parte sem conhecer seu caminho. O aceite resumido demonstra que nó, arquivo e relação estão acessíveis e que o retorno conserva contexto. Isso pode testar a navegação depois que alguém já informou qual objeto abrir.

**Cenário de quebra:** os cards de `surface`, `retrieval` e `adapter-io` são legíveis e navegáveis. O avaliador fornece o nome da unidade e a jornada passa. Uma pessoa que só sabe “quero mudar como o agente recebe orientação” continua sem descobrir onde começar.

Um conjunto de poucos nós com descrições cuidadosamente preparadas também pode esconder o problema em partes sem fatos ou sem finalidade descrita.

**Correção mínima:** acrescentar à rodada de avaliação já prevista uma tarefa em linguagem de produto, sem fornecer caminho, ID ou unidade. Incluir objetos reais com diferentes níveis de documentação. A finalidade dos cards precisa ter fonte ou um fallback honesto; não é necessário instituir outro motor de resumos para satisfazer o requisito.

**Fechamento:** uma pessoa que não conhece os caminhos encontra a parte pertinente e explica por que chegou nela. O resultado distingue orientação fornecida pelo produto de memória prévia do avaliador. Metas e corpus permanecem calibrados em BASE, conforme o plano.

# 9 R08 A preparação de contexto precisa de uma entrada visível e um alvo inequívoco

**Referências:** §§5, 12, 20 e 21 do plano.

Preparar contexto é o desfecho principal da investigação. A ação tem comportamento descrito, mas não está entre as ações constantes do inspector, nem recebe um ponto canônico na navegação ou no inventário novo.

**Cenário de quebra:** o usuário analisa o impacto de A, seleciona B para ler uma evidência e decide preparar o trabalho. A implementação oferece preparação dentro de uma tela operacional distante, ou herda B quando a intenção ainda era trabalhar em A.

**Correção mínima:** definir uma entrada visível no contexto da investigação e uma regra explícita de alvo. O comando pode usar o escopo investigado e permitir alterá-lo na prévia. Seleção do inspector, origem do impacto e alvo de trabalho permanecem estados distintos. Não é necessário adicionar outro destino principal nem colocar um botão em todos os cards.

**Fechamento:** após investigar uma mudança, a pessoa prepara contexto e encontra sua evidência de entrega sem instruções sobre onde procurar a ação. No caso origem A e seleção B, o alvo anunciado e o pacote resultante coincidem.

# 10 R09 O contrato aceito precisa ter uma versão autoritativa

**Referências:** §§17, 19 e 21 do plano.

O plano prevê contratos por WP, acompanhamento no repositório, atualização da base e proteção contra reabertura indevida. Falta especificar qual revisão do contrato define o aceite quando o documento de planejamento e os artefatos de execução divergem.

**Cenário de quebra:** um WP é aceito; a Page recebe uma alteração posterior; outro agente lê a versão nova e declara incompleto o trabalho anterior. A divergência gera outra rodada de revisão, apesar de a regra de encerramento ser correta.

**Correção mínima:** fixar a versão do contrato da campanha e vincular cada WP a ela, ao commit de partida e às evidências. Para o fluxo adotado no Orchestra, a recomendação é manter o contrato executável versionado no GitHub, com a Page como apresentação do plano vinculada à revisão correspondente. Mudanças de critério identificam explicitamente os WPs afetados.

**Fechamento:** para qualquer jornada, seguir critério aprovado → WP → implementação → evidência e saber qual versão foi usada. Alteração editorial ou ideia nova não invalida um aceite anterior por acidente. Não é necessário manter duas cópias completas em sincronização manual.

# 11 R10 A reversão precisa funcionar depois de uma escrita

**Referência:** §17 do plano.

A chave de ativação por superfície e o caminho único de escrita reduzem o risco da migração. Voltar à interface anterior, contudo, só recupera a operação se ela entender os registros que foram produzidos durante o uso da nova superfície.

**Cenário de quebra:** a nova interface registra uma decisão ou uma operação válida; um problema visual exige desligá-la; a interface anterior não consegue interpretar o registro ou reconciliar o resultado. A chave volta, mas o trabalho permanece bloqueado.

**Correção mínima:** cada superfície com escrita declara a compatibilidade de seus registros após reversão. Quando o formato permanece igual, uma verificação representativa pode bastar. Quando muda, o contrato define compatibilidade ou recuperação. A reversão não deve repetir o efeito externo nem prometer desfazer eventos imutáveis.

**Fechamento:** executar uma escrita válida, voltar à interface anterior e confirmar leitura e navegação coerentes, sem duplicar a ação. A prova se concentra nas superfícies e formatos afetados; não precisa virar uma matriz completa de todas as combinações.

# 12 Decisões que permanecem sustentadas

A navegação com Fatos, Ownership e Consultas explícitos responde diretamente à dificuldade relatada. O plano preserva distinções essenciais entre dependência e falha real, autoridade e atualidade, preparação e entrega. Ele também trata o protótipo como referência, prevê qualidade visual, define jornadas e limita a reabertura de trabalho.

Os sete épicos formam um grafo acíclico e permitem paralelismo. A implementação deve depender de saídas concretas, como contrato ou adaptador, em vez de aguardar a conclusão de um épico inteiro quando isso não é necessário. Essa decomposição cabe nos WPs e não exige redesenhar a campanha.

Adiar a estimativa de calendário e a calibração de métricas até a primeira fatia é legítimo. O requisito é concluir essa calibração antes de usar os resultados para aceitar as entregas dependentes. Também é legítimo produzir o detalhe das telas durante BASE; o review não exige projeto visual completo antes de iniciar o trabalho.

# 13 Resolução da revisão AT2-R1

Os dez ajustes foram incorporados à revisão AT2-R1. O contrato de planejamento está fechado; sua execução mantém os seguintes marcos de prova:

1. **Saída de BASE:** contrato único de conclusão; identidade das fontes; semântica da cobertura e dos caminhos; origem da retomada; inventário das capacidades novas; entrada da preparação de contexto; versão autoritativa da campanha; corpus e critérios de avaliação.

2. **Aceite dos épicos responsáveis:** execução dos cenários de revisão composta, aresta não resolvida, caminho misto, duas tentativas, orientação sem caminho conhecido, origem diferente da seleção e reversão após escrita.

Os contratos desta revisão orientam BASE e os épicos seguintes. BASE implementa sua fatia real e prova B01–B08; os demais pacotes implementam suas capacidades e cenários. Resolver o planejamento não antecipa o resultado dessas provas.

**Revisão documental encerrada:** R01–R10 têm resolução incorporada, responsável funcional e evidência exigida no momento correspondente. Os critérios e referências foram conferidos entre plano, contratos e registro. Cada implementação só recebe aceite quando produzir a prova registrada. Uma nova rodada reabre apenas o achado ou WP afetado por contradição, regressão ou mudança de premissa demonstrada.

## Registro de fechamento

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

Todos os gates de produto acima continuam PENDING, com evidenceRefs vazios nesta revisão. O responsável funcional será vinculado ao executor e ao revisor concretos antes do início de cada pacote.

