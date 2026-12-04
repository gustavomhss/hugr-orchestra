# Atlas — nova revisão visual independente, 4 de dezembro de 2026

**Objeto:** HuGR Orchestra / Atlas. **Momento:** nova revisão após a retomada, por volta de 19h de São Paulo (22h UTC), em 04/12/2026. **Natureza:** avaliação visual de primeiro contato e inspeção de capturas estáticas originais. Este documento é um parecer novo; **não recupera nem reproduz a revisão antiga perdida**.

## Parecer

O Atlas apresenta um acabamento sóbrio e consistente. Títulos, cartões, espaçamentos, bordas e sombras estabelecem uma hierarquia reconhecível; as versões clara e escura mantêm a mesma organização. A Visão geral orienta por objetivos, a Memória explica o que selecionar e os estados de preparação e confirmação tornam explícitos vários limites importantes. Nas 40 imagens examinadas, não identifiquei sobreposição, quebra de composição ou outro **bloqueador visual inequívoco** nas regiões mostradas.

A experiência ainda exige vocabulário técnico e leitura considerável. Os refinamentos mais relevantes são reduzir a carga de controles no celular, tornar a ação principal dos painéis longos mais fácil de descobrir e esclarecer o significado de “Descartar prévia” depois de um resultado confirmado. Esses pontos têm evidência visual, mas **não demonstram que uma ação esteja inacessível ou que um fluxo funcional esteja quebrado**.

| Decisão | Alcance deste parecer |
| --- | --- |
| Integração do recorte revisado | A revisão não acrescenta um bloqueador visual demonstrado pelas capturas. A decisão de merge continua dependente dos demais critérios técnicos e de projeto, que esta análise não auditou. |
| Aceite global da interface e facilidade para iniciantes | Permanece pendente de avaliação humana e de uso interativo. Não foi concedido aceite humano, nem declarado que todos os percursos são fáceis de completar. |
| Refinamento recomendado | Tratar U1–U4 como pendências de usabilidade visíveis; U3 é a candidata mais localizada para uma correção de texto, após confirmar o efeito real da ação. |

## Fontes e integridade

Foram baixados diretamente dos artefatos do GitHub Actions os dois ZIPs abaixo. Seus SHA256 foram calculados localmente e conferem com os digests retornados pelo GitHub. Somente arquivos PNG originais foram extraídos para a inspeção; não foram abertos relatórios HTML, logs, trace, código ou documentação da implementação durante a leitura visual.

| Fonte | Execução e artifact | Snapshot informado pelo artifact | SHA256 do ZIP conferido |
| --- | --- | --- | --- |
| UI | [Run 47394354839](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47394354839), artifact 15872078150, `playwright-ubuntu-24.04-1`, 221.715.070 bytes | `43a246430c3efce9c3b60cc1e77ec6c63518fd61` | `3a756ee82751bd3405e1bc8a817c34442b824da412395c2eb73530e8f6f1d33d` |
| Nativos | [Run 47394363073](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47394363073), artifact 15872238021, `playwright-ubuntu-24.04-1`, 7.255.518 bytes | `253c56689efcc2e19cfaf13a254ef2c60e7354e1` | `efed4b39cb113a7491db784ac7f19c56b9adb8ef6b6c846416615473fdd0e819` |

O commit de produto associado à tarefa foi informado como `4be7b70609c36b08948a16fb94bfd283a4f0dc1a`. Esta revisão não reconstruiu seu vínculo com os snapshots por leitura de código ou de configuração; distingue, portanto, o commit informado dos SHAs de snapshot confirmados nos metadados dos artifacts.

Foram abertos **40 arquivos PNG: 34 do run UI e 6 do run indicado como nativo; 39 hashes distintos**. O par E37/E38 possui exatamente o mesmo SHA256. A distribuição é: 18 imagens de 1440 × 900, 6 de 1440 × 1000, 5 de 1024 × 900 e 11 de 390 × 900. A amostra cobre tema claro e escuro, Biblioteca, entrada, Memória, Atividade, Ownership, preparação, confiança, resultado incerto, bloqueio e recuperação histórica. Não é uma inspeção exaustiva de todas as capturas dos ZIPs nem de todas as combinações de tema e largura.

O [inventário das 40 imagens](04-inventario-visual-2026-12-04.md) contém identificação e links da seleção. O [manifesto JSON](03-imagens-inspecionadas-2026-12-04.json) registra, para cada PNG, caminho completo no ZIP, caminho local, SHA256, dimensões, run, artifact, snapshot e ordem de abertura. Uma [auditoria binária separada](05-auditoria-integridade-2026-12-04.json) conferiu os 40 registros contra os respectivos membros dos ZIPs, sem discrepâncias.

## Primeiro contato e limite de independência

A primeira imagem aberta foi **E01, Biblioteca Genesis em 1440 × 900**. Antes de abrir qualquer outra captura, gravei a [primeira impressão congelada](01-primeira-impressao-congelada-2026-12-04.md), às **22:13:04 UTC / 19:13:04 de São Paulo**. O arquivo permanece intacto, com SHA256 `2448a6f6e6314c5fa2fcf93f88736d63d6003e413ef03977598c75f0fd0c1fe2`.

Essa primeira leitura reconheceu o cuidado visual e o convite para começar, mas apontou a concorrência entre duas navegações e a necessidade de compreender Atlas, Genesis, observações e Ownership. O restante da inspeção acrescentou evidências de orientação por objetivo e boa explicação de estados; não reescreveu a impressão inicial.

**Transparência sobre cegamento:** após a abertura das 40 imagens, uma consulta à lista de agentes, feita para delegar a conferência de hashes, exibiu inesperadamente o resumo de uma revisão técnica de outro agente. A primeira impressão e a inspeção visual ocorreram antes dessa exposição. Esse resumo não foi usado como fonte de achados ou de garantias funcionais deste documento. Não se alega cegamento absoluto até a redação final.

## O que funciona visualmente

### Entrada e hierarquia

Na Biblioteca, o título, o texto de finalidade, a contagem, a busca e o convite “Primeira vez no Atlas?” formam uma sequência legível. Os cartões e a sombra discreta dão contorno aos objetos sem competir com o texto. A página de fonte no celular apresenta título, trecho e limitação de associação de forma direta. O espaço vazio do cenário com poucos dados não é, por si só, um defeito de composição. [E01, E17]

A Visão geral é mais acessível ao iniciante do que os nomes técnicos das seções: “Como o sistema se organiza”, “Quem é responsável por esta parte” e “O que as evidências dizem” descrevem intenções. Busca, pergunta e localização de uma tela oferecem alternativas compreensíveis. Em 1024 e 390, a organização continua legível; o preço é uma página mais alta. [E02, E13, E25, E29, E39]

### Memória

A seleção de agente, a alternância entre memória do projeto e da tarefa e o estado vazio “Escolha uma tarefa” tornam a estrutura compreensível. O leitor dá destaque a “Parou em” e apresenta escolhas diferentes para retomar um checkpoint ou usar a memória atual. A nota que delimita o significado do checkpoint fica junto ao seu conteúdo, onde é relevante. [E03, E05, E07]

As capturas de preparação mostram agente e tarefa e oferecem uma ação explicitamente nomeada “Criar sessão com contexto”. Isso permite entender o efeito pretendido a partir da imagem. As duas capturas antes/depois de Atividade mostram estados coerentes de leitura, mas não comprovam, sozinhas, preservação real de navegação, foco ou identidade. [E33, E34]

### Atividade, Ownership e confiança

Os comprovantes de Atividade apresentam tipo, data, estado e ação para abrir a operação registrada. O texto distingue abrir uma operação de executar uma ação. Os estados incertos não aparecem visualmente como sucesso; o comprovante de solicitação de execução também informa que não confirma a conclusão do trabalho. [E04, E08, E20, E32, E40]

Ownership diferencia responsabilidade declarada de acesso por política. A preparação usa etapas e nomeia “Arquivos locais”; as capturas de confirmação delimitam gravação local e publicação em Git. Os arquivos estão identificados nos comprovantes, o que dá ao resultado uma referência concreta. A legibilidade de caminhos longos é preservada por quebra de linha ou truncamento dentro de regiões próprias, nas imagens examinadas. [E09, E11, E12, E21–E24, E26]

O painel de fatos separa autoridade, estado de autoria, atualização da fonte e prova. A mensagem de que fonte em dia não equivale a prova registrada é uma distinção útil. O tema escuro mantém essa composição também em 390. A formulação é tecnicamente cuidadosa, embora ainda exija aprendizado dos termos. [E15, E16]

### Acabamento e profundidade

As superfícies claras usam sombras curtas e bordas finas para separar lista, cartão e painel. No tema escuro, a separação depende mais de borda e diferença de luminosidade; o resultado continua sóbrio e consistente. Não encontrei uma necessidade geral de “mais sombra”. A melhoria de maior valor está em tornar a prioridade das ações mais evidente, preservando o sistema de superfícies já existente. [E01, E05, E09, E18, E39]

Esta é uma apreciação visual, não uma medição de contraste ou uma certificação de acessibilidade.

## Achados e recomendações

As prioridades abaixo são de **refinamento de UX**. Não são severidades de defeitos funcionais comprovados.

### U1 — Controles ocupam grande parte da primeira tela no celular

**Prioridade recomendada: média. Evidências: E06, E08, E12, E27, E29, E31.**

Em 390 pixels, a navegação do Atlas ocupa três linhas. Em páginas com alvo de contexto, uma segunda faixa vem logo abaixo. Memória acrescenta seleção de agente e modo antes do leitor; Atividade acrescenta atualização, categorias e três filtros. Em E08, o primeiro comprovante começa aproximadamente na altura de 780 pixels de uma imagem de 900 pixels, e sua ação ainda não aparece. Em E06, o conteúdo do checkpoint só começa depois da navegação e de um grande bloco de seleção.

O fato demonstrado é a quantidade de espaço consumida antes da tarefa principal. **A captura não prova que o usuário não possa rolar nem que o conteúdo esteja cortado de forma irrecuperável.**

Recomendo experimentar uma navegação compacta que destaque a seção atual, um resumo recolhível dos filtros e uma apresentação menor do agente selecionado com ação clara para trocar. O alvo atual deve continuar explícito quando afeta o que será preparado. A mudança deve preservar nomes acessíveis e indicar filtros ativos.

**Verificação humana proposta:** em 390, uma pessoa que não conhece Atlas deve conseguir identificar a seção, reconhecer o agente/alvo e encontrar o primeiro resultado ou a próxima ação sem depender de instrução externa.

### U2 — A ação principal dos painéis longos não aparece na posição inicial capturada

**Prioridade recomendada: média. Evidências: E10, E12, E18, E21, E27; contraponto E33.**

Os painéis de preparação começam com estado, alvo, caminho, agente quando aplicável, explicação, etapas e limites da leitura. Nas capturas iniciais de 1440, 1024 e 390, o controle que conclui a preparação ou grava os arquivos não está visível na primeira dobra. E33 mostra uma posição posterior com “Criar sessão com contexto”, confirmando que existe uma ação claramente rotulada naquele estado.

Para um iniciante, o painel pode parecer informativo até que ele descubra a área de ação. Recomendo um rodapé de painel com o estado atual e a ação principal, ou uma indicação clara de continuação até a área de revisão. As condições de revisão e os bloqueios necessários devem continuar valendo; não se propõe antecipar uma ação que ainda não esteja permitida.

Não é possível afirmar, a partir dos PNGs, se o painel já oferece rolagem óbvia, se o rodapé se torna fixo em outra condição ou qual é o comportamento com teclado. A descoberta da ação precisa ser validada interativamente antes de tratar este achado como resolvido.

### U3 — “Descartar prévia” aparece depois de arquivos confirmados sem esclarecer o alcance do descarte

**Prioridade recomendada: média. Evidência principal: E24, nativa; contexto E22 e E23.**

Em E24, o painel mostra “Arquivos locais confirmados”, descreve a materialização local, lista caminhos e termina em “Descartar prévia”. A coexistência é visível. Um iniciante pode precisar inferir se o descarte só remove a preparação salva, encerra a visualização ou desfaz o que já foi gravado.

**Não há evidência de exclusão de arquivos nem de reversão indevida. O achado é uma ambiguidade do texto, não uma afirmação sobre o handler.**

Depois de conferir o efeito real da ação, acrescente uma explicação curta ao lado do botão. Se o efeito for apenas remover a prévia salva, uma opção é: “Remove apenas esta prévia; os arquivos já gravados permanecem”. Se o controle apenas encerrar a visualização, o rótulo deve dizer isso. A ação de fechar e a de descartar não devem receber nomes equivalentes se tiverem efeitos diferentes.

**Critério de resolução:** antes de acionar o controle, o usuário consegue explicar o que será removido e o que permanecerá.

### U4 — O vocabulário ainda presume familiaridade técnica

**Prioridade recomendada: média para a meta de iniciante. Evidências: E01, E09, E15, E16, E23, E28.**

A interface mistura nomes orientados a tarefa com “Ownership”, “worktree”, “ADVISORY”, “T1”, “invariantes” e “reconciliar operação”. Algumas explicações ao redor são boas, mas o usuário precisa decodificar o rótulo para saber o que fazer. Na Biblioteca, a relação entre Genesis, documento e observação também é explicada de forma abstrata.

Recomendo usar linguagem de finalidade na navegação e nos estados principais e manter o termo técnico como complemento. Exemplos a validar: “Responsabilidades” com “Ownership” no detalhe; “Arquivos gravados no projeto” com a referência à árvore de trabalho no comprovante; um resumo simples do significado de autoridade e prova antes dos códigos técnicos.

No caso da reconciliação, o rótulo precisa continuar honesto sobre a possibilidade de prosseguir uma operação pendente. Não basta trocar por “Ver resultado” se a ação também puder continuar trabalho. O texto já existente em E28 explica esse comportamento; o botão pode aproximar-se dessa explicação.

**Critério de resolução:** uma pessoa nova consegue prever o efeito dos principais botões e distinguir declaração, prova e resultado operacional sem consultar um glossário.

### U5 — Contexto técnico e orientação de navegação disputam o mesmo espaço

**Prioridade recomendada: baixa. Evidências: E01, E02, E25, E39.**

O breadcrumb superior termina em um caminho de código truncado; a Visão geral e outras áreas também apresentam revisão da fonte e alvo do contexto. Para quem já trabalha no repositório, esses dados são úteis. No primeiro contato, o breadcrumb truncado oferece menos orientação do que um nome de seção e objeto legível.

Recomendo priorizar no trajeto superior a localização humana atual e oferecer o caminho completo em uma região de detalhe ou recurso de cópia. Mantenha o alvo de contexto visível onde ele define o efeito de uma preparação. Este refinamento deve reduzir ruído sem esconder informação necessária à decisão.

## Estados complexos: avaliação proporcional

O bloqueio em E19 usa botão desabilitado e texto “Operação bloqueada”, delimitando que não confirma alteração. O estado de execução recusada em E35 traz uma mensagem junto à ação e uma área de motivo. E20 e E28 distinguem resultado não confirmado de sucesso e orientam a reconciliação da operação existente. Esses são bons sinais de clareza de estado; os PNGs não demonstram a correção técnica do bloqueio, da idempotência ou da recuperação.

E23 e E24 mostram um comprovante de arquivos locais e sua apresentação reaberta. O par E37/E38 mostra o mesmo projeto e possui bytes idênticos. Isso sustenta apenas a igualdade das duas capturas; **não permite certificar ausência de corrida, isolamento de projeto ou persistência após reinício**.

As marcações “synthetic”, “fixture”, nomes de tarefas e exemplos em inglês foram tratadas como conteúdo dos cenários de teste. Não as converti em defeitos de localização do produto sem evidência adicional. Linhas parcialmente visíveis no topo ou no fim de imagens em posição rolada também não foram classificadas automaticamente como recorte incorreto.

## O que falta para aceite humano

Um walkthrough curto deve verificar quatro questões concretas:

1. Partindo da Biblioteca, uma pessoa nova consegue escolher entre ler documentos, fazer uma pergunta e encontrar uma tela?
2. Na Memória, ela entende agente, tarefa e checkpoint e distingue retomar daquele ponto de iniciar com a memória atual?
3. Na Atividade, ela diferencia abrir o comprovante, verificar uma operação incerta e iniciar ou continuar execução?
4. Em Ownership, ela prevê o efeito de preparar, gravar, fechar e descartar e entende que publicação em Git é uma etapa própria?

Essas verificações devem incluir 390 pixels e pelo menos um tamanho de desktop, com navegação por teclado e observação de rolagem dos painéis. Não foram executadas nesta revisão. Os PNGs também não permitem avaliar hover, nomes acessíveis, leitor de tela, ordem de foco, latência, comportamento de abertura e fechamento ou toda a extensão dos documentos.

## Seleção de evidências para publicação

Doze PNGs originais foram copiados, sem edição, para `selected/`: E01, E02, E05, E06, E08, E12, E16, E18, E23, E24, E35 e E39. A seleção oferece Biblioteca, entrada, Memória, Atividade, confiança, Ownership, preparação, bloqueio, confirmação e recuperação, com 1440/1024/390 e temas claro/escuro. O inventário continua limitado aos **40 arquivos efetivamente abertos**, incluindo os 28 que permanecem referenciados pelos seus caminhos e artifacts originais.

O registro de primeira impressão não foi revisado após os achados. Nenhuma imagem foi retocada, recortada, recomposta ou reexportada.

