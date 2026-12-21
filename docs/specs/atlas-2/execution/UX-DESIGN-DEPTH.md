# Atlas — estudo aprofundado de experiência e direção visual

> **Atualização de execução — 2026-12-05:** a implementação aprovada está qualificada na [PR #1887](https://github.com/gustavomhss/hugr-orchestra/pull/1887). O [registro de implementação](UX-EXPERIENCE-IMPLEMENTATION.md) contém as seis frentes, 56/56 cenários de UI e cinco pareceres com fontes próprias. As descrições de proposta abaixo são o estudo histórico que orientou a entrega; aceite visual e limites de evidência permanecem explícitos.

**Rodada 2 · 5 de dezembro de 2026 · Estudo concluído; proposta de design, sem implementação ou aceite visual.**

## 1. Direção recomendada

Recomendo desenvolver **Cartografia com leitor**: mapa com objetos legíveis, um leitor lateral consistente e uma composição de leitura exclusiva quando o espaço disponível exigir. O Atlas deve ajudar a pessoa a entender uma área, conferir uma evidência e continuar seu trabalho sem perder o lugar.

A sofisticação pretendida vem de proporção, material, tipografia, hierarquia e comportamento. O objeto precisa ter presença; o leitor precisa ter qualidade editorial; as ferramentas precisam ser encontráveis sem comandar toda a tela. A aparência deve continuar convincente com caminhos longos, finalidade ausente, dados parciais, loading e erros.

Os três conceitos visuais deste estudo são alternativas de composição. A recomendação por A é uma decisão de projeto do estudo; Gustavo ainda não escolheu ou aprovou uma direção. Os renders também têm desvios registrados que precisam ser corrigidos antes de virarem alvo de implementação.

### O que esta rodada entrega

- Uma revisão crítica de decisões do R1, incluindo foco, histórico, preparação de contexto e uso de profundidade.
- Três composições visuais, com análise de ganhos, custos e imperfeições observadas.
- Uma gramática visual apoiada nos tokens do Orchestra e uma especificação para estados difíceis.
- Contratos de investigação, navegação, origem, retorno e identidade.
- Uma sequência finita de implementação e critérios de evidência para a próxima etapa.
- Cinco pareceres: três sobre experiência, sistema e direção de arte; dois sobre os renders efetivamente produzidos.

A amostra anterior continua identificada pelo commit de produto **4f7a4c07d5d1f70f40fd925efd6bda706ee41b29**. O commit **95bfa44dd23ae88c73e32f0d4668734ddde99b1a** contém a integração documental do R1. Nesta rodada foram produzidos conceitos e documentos, sem nova execução do produto. Os cinco pareceres são de agentes; não constituem pesquisa com pessoas nem medição de desempenho em tarefas.

## 2. O diagnóstico ficou mais exigente

O R1 identificou problemas de ativação, escala, câmera, retorno e identidade de prévia. O aprofundamento mostra que corrigir cada controle isoladamente ainda deixaria lacunas na experiência inteira.

| Tema | O que faltava no R1 | Decisão do R2 |
| --- | --- | --- |
| Unidade de qualidade | Abrir um objeto corretamente não demonstra que a investigação funciona. | Avaliar pergunta → leitura → evidência → retorno → próxima decisão. |
| Beleza e profundidade | A interpretação de quiet glass estava ampla demais. | Preservar chrome discreto; estudar conteúdo sólido com face tonal e sombra contida. |
| Ativação | “Clique abre leitor” não define o que acontece com foco. | Leitura ampla mantém a varredura; leitura estreita recebe foco e substitui o explorador. |
| Histórico | “Voltar ao mesmo lugar” não define A→B→C nem Back/Forward. | Coalescer varredura no mesmo explorador; preservar passos semânticos de fonte e consulta. |
| Preparação | Ler uma afirmação poderia parecer equivalente a incluí-la no contexto. | A prévia mostra conteúdo efetivo; não promete inclusão por proximidade visual. |
| Alvo antes da prévia | Entrar numa pasta pode sobrescrever um alvo escolhido. | Distinguir alvo padrão da área e escolha explícita da pessoa. |
| Responsividade | A largura nominal da janela não representa espaço útil do Atlas. | Decidir composição pelo container restante, protegendo leitura e mapa. |
| Sistema | Grade global e algumas regras do mapa foram descritas imprecisamente. | Usar a grade real de 2px e atualizar a documentação do modelo espacial na implementação. |

Essas diferenças têm sustentação no código e nas evidências reaproveitadas. O DESIGN descreve scroll comum e seleção abrindo inspector, enquanto o produto examinado usa mundo/câmera e corpo do cartão selecionando. A linha visível já declara non-scaling-stroke: acrescentar a propriedade novamente não resolveria o problema. Seu comportamento sob a transformação do ancestral e a área de acerto precisam ser medidos. Fontes: [DESIGN](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/DESIGN.md), [estado](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts), [estilo de exploração](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration.css).

## 3. Projetar a investigação completa

### Entender uma área desconhecida

A pessoa chega pela Biblioteca, busca, link ou mapa. Precisa reconhecer a área, encontrar algo relevante, entender o que está documentado e seguir uma relação ou fonte. O mapa apresenta estrutura; a Lista facilita comparação textual; o leitor explica o objeto. As três superfícies preservam a mesma identidade e o ponto de trabalho.

A primeira leitura mostra nome, caminho discriminador e finalidade disponível. Depois vêm a fonte e as relações que permitem continuar. Responsabilidade e preparação aparecem no lugar em que ajudam a decisão. Uma entrada explícita por Responsabilidades pode priorizar essa seção, sem impor essa ordem a toda exploração.

A finalidade ausente exige desenho próprio: uma mensagem curta no leitor, acesso à fonte e identidade suficiente para continuar. Cinco arquivos chamados index.ts precisam ser distinguíveis por caminho sem hover. A falta de descrição não deve produzir cinco cartões altos quase vazios nem autorizar uma explicação arquitetural inventada.

**Resultado esperado:** a pessoa identifica um objeto relevante, consegue apontar a origem do entendimento e continua ou retorna sem refazer a busca.

### Investigar uma mudança

“Quem depende de X?” e “O que mudou entre base e head?” são perguntas diferentes. A primeira usa relações na leitura consultada; a segunda compara revisões. Ambas precisam mostrar a pergunta executada e os limites do resultado.

Editar parâmetros prepara uma próxima execução. O resultado anterior conserva base, head, escopo e leitura originais enquanto estiver visível. Uma consulta vazia sob cobertura parcial deve dizer “Nenhum dependente encontrado nesta leitura”; não concede uma conclusão de ausência de impacto.

Abrir um item do resultado e voltar precisa recuperar a execução, posição e filtros corretos. O código atual já mantém identidade de execução e resultados históricos; o desenho deve preservar esse contrato. Fontes: [consulta](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/query-workspace.tsx), [comparação](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/impact-workspace.tsx).

**Resultado esperado:** a pessoa reconhece os elementos encontrados e o alcance da resposta, mantendo claro o que ainda não foi examinado.

### Verificar uma afirmação e preparar contexto

A afirmação precisa ter a evidência ao alcance. Estado de prova, autoridade, autoria e atualização continuam distintos. Um selo elegante de “verificado” não pode apagar diferenças entre essas dimensões.

Ao abrir a fonte, a referência registrada mantém sua identidade. Se o conteúdo disponível for o arquivo atual, isso aparece junto da leitura. Voltar restaura a afirmação original e sua posição. A fonte atual não substitui silenciosamente a referência histórica.

A preparação atual recebe tipo, escopo, destinatário e manifest esperado. Seu input não seleciona explicitamente a afirmação ou o resultado aberto. O conteúdo pode aparecer no prompt produzido, mas a interface não pode prometer inclusão automática só porque a pessoa o leu. O destinatário inicial é backend, pode ser escolhido antes da prévia e permanece associado à prévia restaurada. Fontes: [workspace](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx), [preparação](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/host-preparation.tsx).

**Resultado esperado:** a pessoa distingue o que examinou, o que a evidência sustenta e o conteúdo efetivo que será entregue, com alvo, destinatário e leitura identificados.

## 4. Como a interface deve ganhar beleza

### Proporção antes do ornamento

Na baseline, nomes e ações pequenos coexistem com um campo amplo. Em uma captura estreita do R1, a escala de 0,65 transforma o título nominal de 16px em 10,4px e metadados de 12px em 7,8px. Esses valores são derivados da escala registrada, não medidos nos renders novos. O tratamento de sombra não compensa essa perda.

A composição precisa escolher um ponto inicial de leitura útil. O conjunto completo pode ser enquadrado por uma ação explícita; o usuário deve conseguir recuperar uma escala de leitura. A abertura do leitor não deve encolher novamente o mundo.

### Material com função

Proponho três planos perceptivos: campo discreto; objetos sólidos; leitura principal densa. A separação vem de tonalidade, contato e sombra ambiente moderada. O chrome preserva o vidro quieto do Orchestra. O leitor persistente se comporta como conteúdo, com pouca interferência do fundo.

O DESIGN já contém precedentes locais de materialidade em Inbox e Relay, mas sua aprovação não aprova automaticamente Atlas. A direção deve receber revisão própria, nos temas claro e escuro. Sombras precisam comunicar posição e hierarquia de maneira consistente, como também orienta a documentação de [elevação do Fluent](https://fluent2.microsoft.design/elevation). Isso não pede metal falso, neon, textura ou um catálogo novo de cores.

### Qualidade editorial

O nome do objeto é o primeiro marco. O caminho resolve ambiguidade. A finalidade ocupa uma largura confortável e usa texto de leitura. A fonte aparece perto da afirmação que ajuda a examinar. Responsabilidades e demais registros têm peso secundário, sem se tornarem ilegíveis.

Espaço e alinhamento fazem a maior parte da separação. Divisórias marcam mudanças reais de assunto; não recebem a mesma importância em todos os intervalos. Ícones pertencem à família existente, com função semântica clara. Um pin geográfico ao lado de um caminho de código, como apareceu em A, precisa ser substituído.

### Um acento principal por decisão

Seleção usa acento moderado; foco tem indicador próprio; aviso usa texto e ícone. O preenchimento saturado destaca a ação correspondente à tarefa. Durante leitura de fonte, preparar contexto pode ser secundário. Na revisão da prévia, a ação da revisão assume precedência.

O botão azul do render A ainda pesa demais em relação à finalidade. A próxima versão deve reduzir sua dominância por proporção e proximidade do conteúdo, mantendo a ação reconhecível.

### O cuidado aparece no uso continuado

Hover não desloca o objeto. Reativar o mesmo item não zera seu scroll. Um resultado tardio não troca a leitura sem intenção. Um botão desabilitado explica o motivo de forma acessível. Uma mensagem de erro conserva o objeto e oferece recuperação local. Esses detalhes pertencem ao acabamento.

## 5. Comparação das três composições

Os três briefs usam atlas.tsx com finalidade declarada existente, sem prévia ativa, tema escuro e navegação global no estado recolhido já disponível. Esse estado foi escolhido para o estudo; a proposta não recolhe a navegação automaticamente.

| Direção | O que favorece | Custo principal | Parecer |
| --- | --- | --- | --- |
| **A — Cartografia com leitor** | Exploração espacial e leitura simultâneas; relação direta entre objeto e conteúdo. | Disputa de largura; fonte longa pode exigir expansão da leitura. | Hipótese principal. |
| **B — Ficha de investigação** | Finalidade, identidade e evidência com maior espaço editorial. | O mapa vira apoio; representa uma mudança de prioridade do produto. | Referência para leitura aprofundada. |
| **C — Panorama com leitura inferior** | Largura contínua para relações horizontais. | Menos altura; evidência longa pressiona o painel inferior. | Alternativa a considerar apenas com tarefa e geometria que justifiquem. |

### A — preservar a exploração, elevar o leitor

É a melhor hipótese para o objetivo atual: tornar o mapa utilizável, sem transformar a exploração numa página de detalhes. O leitor recebe espaço suficiente e os objetos deixam de parecer miniaturas. O estado estreito usa uma superfície de leitura com retorno contextual.

O render ainda precisa de correções: grade mais silenciosa, menos divisórias, fonte mais informativa e próxima da finalidade, responsabilidade em posição auxiliar, cobertura vinculada à população correta, ação principal melhor proporcionada, ícone correto no caminho e assets reais do produto. A clareza editorial de B pode orientar a anatomia do leitor A; isso não exige juntar as composições nem acrescentar painéis.

### B — leitura editorial como centro

A finalidade ganha uma presença mais clara. O caminho é legível e a ficha parece uma peça documental. Em contrapartida, a coluna de mapa fica parcialmente ociosa e os rótulos do pequeno grafo perdem espaço.

“Voltar ao mapa”, “Contexto no mapa” e “Mostrar no mapa” representam efeitos diferentes; o desenho precisa esclarecer a navegação. Esta direção pode informar a expansão de uma fonte ou objeto, mas não deve ser apresentada como mero acabamento da composição A.

### C — mais largura com um custo vertical

A distribuição horizontal fica mais livre e o leitor se ancora numa faixa contínua. Porém, a faixa retira altura do mapa e precisa sobreviver a caminhos, finalidade e evidências longas sem gerar vários scrollers pequenos.

O render acrescentou um arco alto que consome justamente essa altura. Também acrescentou uma relação ilustrativa ausente em A/B. Esse desvio está registrado; não é evidência de dependência do repositório.

### Limites reais da comparação

Os prompts pediram 1440×900; os três arquivos produzidos têm **1586×992 pixels raster**. Não são medidas CSS. B omitiu descrições e contagens que aparecem nos demais; C mudou a topologia ilustrada; logos e alguns ícones variaram. A comparação serve para discutir composição e hierarquia, com esses limites. Ela não é um ensaio controlado de usabilidade ou uma reprodução fiel do grafo.

O produto já oferece a referência da finalidade junto de seu texto. Os renders empobreceram esse vínculo ao mostrá-lo como uma fonte genérica; a especificação preserva e refina a capacidade existente. Também vincula cobertura parcial à população que de fato está limitada.

Nenhuma imagem demonstra foco, histórico, retorno, cobertura completa, comportamento assíncrono, ampliação do texto, tema claro ou ausência de metadados. As capturas R1 reapresentadas no relatório são baseline, sem equivalência de antes/depois com os conceitos.

## 6. Contratos que precisam acompanhar a direção visual

### Abrir, percorrer e entrar na leitura

No mesmo explorador visível em layout amplo, clique, Enter e Espaço abrem a leitura do objeto e conservam foco no objeto. Setas percorrem o conjunto sem trocar automaticamente a leitura. Uma entrada visível e uma ordem de Tab curta permitem entrar no leitor; o usuário não precisa conhecer um atalho ou atravessar todos os nós.

Quando a ação parte de outra superfície e a oculta, como um resultado de consulta que abre o objeto no mapa, ela constitui navegação semântica: conserva a origem para retorno e transfere foco ao título da leitura de destino. A regra de manter foco no acionador só vale enquanto esse acionador continua visível.

No layout estreito, a ativação abre a leitura na área principal e leva foco ao título. O explorador anterior fica fora da interação e da árvore acessível. A navegação global continua disponível. Voltar restaura a origem correta: mapa, lista ou resultados.

Entrar num diretório é uma ação explícita, “Explorar conteúdo”. Reativar o objeto já aberto conserva aba, posição e câmera. O header de B nunca aparece com conteúdo de A enquanto carrega: a espera é identificada como B.

### Histórico com significado

A proposta é criar um passo ao iniciar a leitura e substituir esse passo nas trocas A→B→C dentro do mesmo explorador visível. A entrada a partir de uma consulta conserva seu passo semântico e sua origem. Assim, Back encerra a varredura em um passo. O custo é não percorrer cada objeto varrido pelo botão Back; esse tradeoff precisa ser verificado.

Abrir fonte, afirmação, escopo ou resultado constitui navegação semântica e preserva seu passo. O retorno local conhece a origem; não tenta reconstruí-la com um history.back genérico. Um deep link sem origem usa um destino de recuperação verdadeiro, como a área do objeto, sem inventar uma visita anterior.

### Câmera, retorno e espaço

Abrir o leitor conserva escala e posições. Se o objeto ficar encoberto, revelar por pan mínimo; enquadrar todo o grafo continua uma ação explícita. Um pan feito deliberadamente com o leitor aberto deve permanecer ao fechá-lo.

A composição muda quando mapa útil, leitor legível e separação deixam de caber no container. A especificação contém um orçamento de espaço ilustrativo. O valor não é um breakpoint por modelo de dispositivo.

### Leitura, alvo e prévia

O objeto inspecionado, o próximo alvo e a prévia existente têm identidades próprias. Se há prévia de A, alvo B e leitura de C, a ação “Continuar prévia de A” precisa ser explícita. Preparar B usa o fluxo existente de substituição; ler C não altera nenhuma dessas identidades.

Há uma lacuna adicional no código: enterScope conserva o alvo quando prepare existe; antes da prévia, escreve o novo escopo como alvo. A proposta preserva uma escolha explícita mesmo antes de preparar. Sem escolha explícita, o alvo padrão pode acompanhar a área atual. Esse achado veio de leitura de código e não foi recapturado no produto nesta rodada.

## 7. Estados que precisam receber o mesmo cuidado

| Situação | O que a interface precisa comunicar | O que observar na próxima implementação |
| --- | --- | --- |
| Finalidade ausente | O dado não está registrado; há caminhos para investigar. | Ausência curta; sem descrição inventada ou cartão vazio dominante. |
| Homônimos e caminhos longos | Qual objeto é este. | Caminho discriminador sem hover; ações não cortadas. |
| Cobertura parcial | Qual é o alcance da leitura. | Aviso perto da interpretação; zero não vira garantia. |
| Prévia A / alvo B / leitura C | Qual identidade cada ação utiliza. | Nome correto antes do clique e conteúdo efetivo revisável. |
| Fonte antiga indisponível | O que foi registrado e qual conteúdo está disponível agora. | Referência preservada; arquivo atual nomeado. |
| Grafo denso | Como encontrar e ler sem perder contexto. | Fit explícito, recuperação legível, relações textuais acessíveis. |
| Teclado e estreito | Onde está o foco e como voltar. | Nenhuma parada oculta; restauração coerente. |
| Loading, erro e resposta tardia | A qual objeto/operação o estado pertence. | Recuperação local; resposta não rouba foco nem rebatiza o alvo. |
| Claro, escuro e texto ampliado | A mesma informação e capacidade. | Contraste, reflow, último controle e posição preservados. |

A revisão de experiência detalha 17 cenários adversariais. A revisão de sistema acrescenta estados e critérios de craft. Os resultados futuros usarão “satisfaz”, “não satisfaz” e “não observado”; uma boa aparência não compensa erro de identidade.

## 8. Como sair do estudo com uma interface melhor

**Primeira entrega: leitura e continuidade.** Corrigir ativação, política de foco, retorno de fonte, identidade da prévia e alvo explícito. Refazer Lista como linhas comparáveis. Essas mudanças sustentam a hierarquia visual.

**Segunda entrega: composição e câmera.** Aplicar a direção escolhida, com espaço útil real, objetos legíveis e ações fora da escala do mundo. Atualizar o contrato do DESIGN e medir linhas/áreas interativas sob a transformação real.

**Terceira entrega: material e acabamento.** Lapidar planos, espaçamento, tipografia, ícones, seleção/foco, fonte, loading, ausência e erro. Reutilizar os tokens existentes e introduzir apenas papéis locais justificados.

Cada entrega precisa de capturas e jornadas na fonte exata, executadas no ambiente Linux autorizado. Não há necessidade de reexecutar produto agora, porque este incremento só acrescenta estudo e conceitos. Os guards documentais verificam a integração dos arquivos; não provam a experiência proposta.

### Critérios para encerrar o retrabalho futuramente

A pessoa reconhece área, objeto e próximo passo; nomes e controles são utilizáveis na escala final; a fonte é identificável; mapa/lista/leitor mantêm continuidade; preparação não mistura identidades; nenhum foco fica encoberto; estados difíceis têm o mesmo cuidado da tela ideal; o responsável concede o aceite visual.

O aceite anterior permanece aberto. As metas de tarefa, desempenho e performance já registradas não são encerradas por estes pareceres ou pelos renders. O resultado desta rodada é uma direção mais concreta, criticada e especificada, pronta para orientar uma implementação verificável.

## 9. Referências e proveniência

- [Estudo R1 e baseline](https://github.com/gustavomhss/hugr-orchestra/blob/95bfa44dd23ae88c73e32f0d4668734ddde99b1a/docs/specs/atlas-2/execution/UX-NAVIGATION-STUDY.md).
- [Qualificação de UI R1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47545637532) e [percurso suplementar](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47546185469); reaproveitados, sem nova captura nesta rodada.
- [Design do Orchestra](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/DESIGN.md), [tema](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/theme.css) e [kit](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/kit.css).
- [Fluent 2 — elevação](https://fluent2.microsoft.design/elevation): referência para papel das sombras, sem transplantar sua aparência.
- [W3C — alvo mínimo](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [foco não encoberto](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) e [contraste não textual](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html): requisitos específicos a verificar, sem alegação de conformidade geral.
- [n8n — atalhos de canvas](https://github.com/n8n-io/n8n-docs/blob/main/docs/build/keyboard-shortcuts.md): comparação de navegação espacial. A semântica de edição de workflow não foi adotada para o Atlas.

Os pareceres completos, mapa de tokens, prompts, hashes das imagens e desvios dos renders acompanham este estudo. Eles preservam a distinção entre observação do produto, leitura de código, proposta de design e conceito ilustrativo.


