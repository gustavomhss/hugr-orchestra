# Atlas — especificação de composição, interação e acabamento

> **Atualização de execução — 2026-12-05:** a implementação aprovada está qualificada na [PR #1887](https://github.com/gustavomhss/hugr-orchestra/pull/1887). O [registro de implementação](UX-EXPERIENCE-IMPLEMENTATION.md) contém as seis frentes, 56/56 cenários de UI e cinco pareceres com fontes próprias. As descrições de proposta abaixo são o estudo histórico que orientou a entrega; aceite visual e limites de evidência permanecem explícitos.

**Rodada 2 · 5 de dezembro de 2026 · Proposta para a próxima implementação.**

Esta especificação desenvolve a hipótese **A — Cartografia com leitor**. A recomendação ainda não representa escolha ou aceite visual do responsável. Os números abaixo são pontos iniciais de projeto, sujeitos ao conteúdo e ao container real. As imagens ilustram composição; não substituem estes contratos.

## 1. Hierarquia da tela

### Navegação e orientação

Preservar os destinos existentes do Atlas. O contexto local reúne área, representação Mapa/Lista e busca com escopo explícito. Ações de ajuste ficam quietas, com nome acessível. O estado recolhido da navegação global pertence à preferência existente da pessoa; não deve ser imposto para fazer o novo layout caber.

A faixa contextual pode quebrar em pouca largura. Priorizar a identidade da área e a busca utilizável. Não comprimir todos os rótulos até virarem ícones ou produzir rolagem horizontal em toda a interface.

Os mocks apresentam alguns ícones sem efeito definido e marcas diferentes entre si. Eles não entram no contrato. A implementação reutiliza os assets do produto e só mantém ações existentes com função identificada.

### Campo e objetos

O campo recua. A grade é uma ajuda espacial discreta, podendo perder presença quando competir com relações. Não acrescentar nós, badges ou relações para preencher vazios.

Cada objeto oferece nome, tipo e informação que o diferencie. Finalidade curta, quando registrada, pode aparecer no nó. Caminho discriminador é obrigatório para nomes ambíguos. Um nome longo pode ampliar o cartão; se houver recorte visual de conteúdo secundário, o leitor oferece o conteúdo completo por ativação principal, sem depender de hover.

A largura de 204–224px dos briefs é uma hipótese de composição. O algoritmo atual usa nós de 240 unidades. Não substituir essa constante isoladamente: CSS, medida do conteúdo, roteamento e câmera precisam concordar. Objetos não ganham altura vazia para simular uniformidade quando não há finalidade.

### Leitor principal

Ordem de referência para exploração e verificação:

1. **Identidade:** nome, tipo e caminho discriminador; fechamento/retorno com área própria.
2. **Significado:** finalidade registrada, ou ausência curta e honesta.
3. **Fonte pertinente:** referência da finalidade/afirmação junto do texto que sustenta; efeito da ação explicitado.
4. **Continuação:** relações relevantes, conteúdo de diretório e demais fontes.
5. **Registros adicionais:** responsabilidades e outros dados, acessíveis conforme a entrada.
6. **Preparação:** ação nomeando o alvo efetivo, com identidade de prévia existente quando houver.

O produto já renderiza SourceLink da finalidade imediatamente depois do texto. Os renders simplificaram essa informação para uma seção genérica com o nome do arquivo; isso é uma perda do conceito, não ausência da capacidade atual. Preservar e refinar a referência existente. [Fonte do leitor](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx).

### Vocabulário das ações de fonte

| Efeito real | Rótulo proposto | Informação adjacente |
| --- | --- | --- |
| Abrir referência que sustenta a finalidade | Examinar referência | Tipo, caminho ou label disponível; leitura/revisão quando presente. |
| Abrir coleção de fontes do objeto | Ver fontes | Conjunto de fontes; contagem somente da população correspondente. |
| Solicitar conteúdo atual do arquivo | Ler arquivo atual | Nota de que pode diferir da referência registrada. |
| Retornar da referência | Voltar à finalidade, à afirmação ou ao objeto | Origem verdadeira preservada. |
| Não há finalidade, mas há fonte de código | Examinar referência de código | Ausência da finalidade não implica erro de leitura. |

Não chamar o arquivo do objeto de “fonte da finalidade” se a referência registrada aponta para outro lugar. Não inventar revisão, autor, data ou trecho de código. Identificadores completos permanecem acessíveis, sem ocupar todos os cabeçalhos.

## 2. Orçamento de espaço e composição adaptativa

A condição para duas superfícies é:

**largura útil do Atlas ≥ leitor legível + separação + mapa mínimo útil.**

Exemplo de planejamento, não breakpoint aprovado: leitor de 360px, separação de 16px e mapa mínimo contendo dois objetos de 224px, corredor de 64px e margens de 20px resultam em 928px de largura útil. O mapa mínimo desse exemplo é 552px; ele não precisa conter o grafo inteiro.

| Largura externa hipotética | Navegação e gutters assumidos para o exemplo | Largura útil | Consequência pelo exemplo |
| --- | --- | --- | --- |
| 1440px | 72px + 40px | 1328px | Duas superfícies são plausíveis. |
| 1024px | 72px + 40px | 912px | Usar uma superfície de leitura por vez. |
| 1440px | 240px + 40px | 1160px | Duas superfícies ainda podem caber. |

Os valores de navegação da tabela são hipóteses do orçamento, não uma medição do shell atual. A implementação usa o container efetivo, o conteúdo real, a preferência de navegação e a ampliação de texto. Não criar breakpoints a partir do modelo do dispositivo.

O leitor atual passa de 320px para 264px; a referência proposta de 360px revisa seu papel existente. Se não couber, a leitura ocupa a área principal do Atlas e o explorador sai da interação. O shell continua acessível. O retorno nomeia a origem e restaura posição/foco.

A fonte de código pode precisar de uma área mais larga. Expandir a leitura conserva o ponto do mapa; não refaz o layout do mundo. Em pouca altura, ações fluem e seções mantêm um scroll principal. Evitar um rodapé fixo que encubra conteúdo ou deixe só uma linha de texto utilizável.

## 3. Tipografia, ritmo e materiais

| Papel | Proposta inicial | Condição |
| --- | --- | --- |
| Família | Inter local em --mx-sans; --mx-mono em código/caminho/ID. | Nenhuma nova família ou fonte de display. |
| Nome de objeto | 16px, peso 600, linha 1,35–1,4. | Medida efetiva de tela na leitura normal. |
| Título do leitor | 20px, peso 600, token existente. | Cresce em altura; não invade fechamento. |
| Texto de leitura | 14px, linha 1,5–1,6. | Pode crescer com preferência do usuário. |
| Finalidade do nó | 14px como referência. | Visão geral não finge que miniatura é leitura. |
| Metadados | 12px efetivos. | Sujeito da ação nunca relegado a microtexto. |
| Ações | Texto 14px; controles desktop 36px fora do mundo. | Referência de 44px em toque/estreito. |
| Ritmo | Grade real de 2px; papéis 6/8/12/14/16/20/24 conforme função. | Não apresentar4/8/12/16/24 como grade global existente. |
| Cantos | Nó 8px, agrupamento 6px, leitor 10px como referência. | Tokens existentes; sem moldura em cada parágrafo. |
| Espaço do leitor | Inset 20px; separação de seção20–24px. | Novos papéis locais apenas se necessários. |
| Sombra | --mx-card-shadow, com contato e ambiente contidos. | Evitar soma de sombras herdadas e glow de seleção. |
| Superfície | Campo discreto; objeto sólido; leitor denso. | Sem blur sobre texto longo nem vidro sobre vidro. |
| Acento | --mx-blue e --mx-primary por papel. | Uma ação de preenchimento saturado por decisão. |

Esses valores derivam da revisão dos tokens fixados no commit do estudo. O mapa de tokens completo distingue reutilização, revisão de um papel existente e novos papéis locais condicionais. Não há proposta de migração global de todos os literais.

O acabamento usa uma direção de luz consistente. A sombra curta ancora a peça; a sombra ambiente separa planos. A borda não precisa brilhar. Textura metálica, grão, reflexo decorativo e nova paleta por extensão de arquivo não fazem parte da proposta.

No tema claro, a separação não pode depender só da sombra. Preenchimento, contorno necessário e texto preservam hierarquia. No tema escuro, reduzir a luminosidade do texto auxiliar para parecer “sofisticado” seria uma regressão.

## 4. Câmera, linhas e áreas interativas

O mundo pode mudar de escala; ações essenciais não devem encolher junto. O corpo do objeto abre a leitura. Explorar conteúdo, examinar fonte e preparar contexto ficam em controles de tela ou no leitor. A proposta não depende de olho/seta minúsculos dentro de cada nó.

Na leitura normal, a escala preserva os tamanhos efetivos definidos. Visão geral continua permitida para enquadrar o conjunto; recuperação de leitura e revelar seleção têm efeitos próprios. Não aplicar compensação inversa a todos os filhos indiscriminadamente: isso pode produzir colisões e romper a relação entre caixa, conteúdo e fios.

| Operação | Comportamento proposto |
| --- | --- |
| Abrir leitor | Preservar escala e posições. Pan mínimo somente para revelar a ativação encoberta. |
| Revelar seleção | Levar o objeto para a região útil sem enquadrar todos os nós. |
| Visão geral | Fit explícito do conjunto, podendo virar representação reduzida. |
| Recuperar leitura | Restaurar última escala legível ou focar um objeto por intenção explícita. |
| Fechar leitor depois de pan | Preservar a câmera deliberada mais recente. |
| Voltar de escopo | Recuperar ponto daquele contexto quando compatível. |

A direção das linhas continua consumidor → dependência. Origem, destino e tipo precisam ser acessíveis em texto. A relação ativa destaca um vínculo e seus endpoints; não transforma toda a malha em azul.

A linha visível já declara non-scaling-stroke. O hit stroke atual de 14px não tem a mesma declaração. Verificar o resultado de ambos sob o transform real. O alvo de ponteiro e a linha desenhada são papéis distintos; aumentar corredores invisíveis em relações próximas pode selecionar a relação errada.

A proposta inicial de corredor de 24px exige verificação de ambiguidade. Não representa prova automática de alvo 24×24 do WCAG. Em toque e grafos densos, a lista textual de relações com linhas de 44px é a via principal de escolha precisa.

## 5. Foco, histórico e continuidade

| Evento | Identidade e conteúdo | Foco | Retorno |
| --- | --- | --- | --- |
| Ativar objeto no mesmo explorador visível, em composição ampla | Abrir/atualizar o mesmo leitor de objeto. | Permanece no acionador. Entrada ao leitor alcançável logo após o conjunto, sem visitar cada nó. | Último objeto acionado e ponto do explorador. |
| Abrir objeto a partir de outra superfície que será ocultada | Navegação semântica para a leitura de destino; origem preservada. | Título da leitura de destino; não fica no acionador oculto. | Consulta/resultado de origem com sua identidade executada. |
| Ativar objeto em composição estreita | Leitura exclusiva na área principal. | Título da leitura; explorador oculto/inert. | Mapa, Lista ou resultados de origem. |
| Mover por setas | Só percorre foco; não troca leitura/alvo. | Objeto focalizado sempre visível. | Nenhuma nova entrada semântica. |
| Reativar objeto aberto | Mesma aba, conteúdo e posição. | Não rouba foco após resposta. | Nenhum reset de câmera/scroll. |
| Abrir fonte/afirmação | Nova leitura com identidade própria e pai preservado. | Título da nova leitura. | Acionador do pai; fallback em seu título. |
| Redimensionar estreito/amplo | Mesma identidade, aba e posição. | Se já está no leitor, permanece. Se explorador fica oculto, vai ao leitor. | Não salta ao mapa ao ampliar. |
| Resposta tardia de A após escolha B | A não substitui B nem altera alvo. | Nenhum roubo de foco. | Erro/resultado permanece ligado à operação correta. |
| Item removido por filtro ou leitura | Indisponibilidade explícita; não substitui identidade. | Fallback significativo e visível. | Origem compatível ou área real. |

A proposta de histórico cria um passo ao abrir leitura e coalesce varreduras A→B→C no mesmo explorador visível. Entrar nele a partir de consulta ou outra superfície conserva seu passo semântico e a origem. Abrir evidência, escopo, consulta e comparação conserva passos semânticos. Editar busca, mover câmera e alternar Mapa/Lista atualiza apresentação sem adicionar etapas semânticas.

O custo de não percorrer cada objeto pelo Back fica explícito. Back/Forward e retorno local precisam ser verificados separadamente. Deep link sem origem não oferece “Voltar à afirmação” inventado. Escape fecha a camada mais próxima, sem apagar consulta nem descartar prévia.

Um drag concluído no canvas não dispara ativação por clique residual. Duplo clique não é o único caminho para nenhuma ação. Atalhos não capturam digitação em campos; ajuda e nomes acessíveis tornam as ações encontráveis.

## 6. Estados e microtexto

| Estado | Tratamento visual e verbal | Recuperação/continuidade |
| --- | --- | --- |
| Normal | Face sólida, nome claro, metadados recuados. | Ativação principal reconhecível. |
| Hover | Borda ou tonalidade contida; sem deslocamento. | Não muda seleção, alvo ou câmera. |
| Seleção | Acento moderado e face diferenciada. | Permanece distinta de foco. |
| Foco + seleção | Indicadores coexistem em tamanho de tela. | Nunca encobertos pelo leitor/rodapé. |
| Finalidade ausente | “Finalidade não registrada nesta leitura.” | “Examinar referência de código” se houver fonte disponível. |
| Busca vazia | “Nenhum resultado em [área].” | Limpar busca ou ampliar escopo por ação explícita. |
| Cobertura parcial do mapa | “Relações desta leitura · cobertura parcial”, quando esse for o dado limitado. | Informação junto da interpretação do grafo. |
| Cobertura parcial de outra população | Nomear a população real. | Não reutilizar aviso genérico como garantia sobre fontes. |
| Prévia A e alvo B | “Continuar prévia de A”; “Preparar contexto de B”. | Substituição usa fluxo existente e não retargeta A silenciosamente. |
| Leitura de C enquanto existe prévia A | Título C no leitor; A na ação de continuidade. | Ler C não adiciona conteúdo automaticamente. |
| Carregamento | Sujeito do carregamento identificado; geometria estável quando útil. | Status acessível sem anunciar cada movimento do mouse. |
| Erro local | Objeto/operação e causa utilizável. | Tentar novamente conserva contexto. |
| Ação indisponível | Motivo acessível em texto adjacente ou disclosure alcançável. | Não depender de tooltip num botão desabilitado inalcançável. |
| Referência antiga e arquivo atual | Duas identidades explicitadas. | Retorno à referência e leitura originais. |

Todos os textos são propostas para revisão de tradução. Produção conserva EN como idioma padrão e suporte PT-BR. Não introduzir strings literais espalhadas pelo código. Nomes, caminhos e rótulos longos entram nos cenários de validação.

## 7. Lista e leitura estreita

A Lista precisa ser uma superfície de comparação textual. Nome e caminho ocupam a largura útil, com finalidade quando disponível e metadados de população bem definidos. O leitor é compartilhado em conteúdo/identidade, mas a Lista não imita a geometria dos cartões do mapa.

Em 390px, leitura de objeto e leitura de fonte ocupam uma superfície por vez. Um fragmento do canvas atrás do leitor não serve como orientação. O cabeçalho apresenta identidade e retorno; o texto flui; o último controle permanece alcançável.

A proposta não cria três alturas de bottom sheet, uma gaveta de múltiplas prévias ou uma segunda navegação. Cada composição preserva o lugar, a pergunta e o efeito da próxima ação.

## 8. Critérios de evidência e aceite

**Prova documental atual:** código fixado, capturas R1 com origem e hash, três renders com prompts/dimensões e cinco pareceres com limitações. A revisão dos renders é visual estática.

**Prova necessária na implementação:** capturas reais da fonte candidata nos dois temas, conteúdo normal/adversarial, larguras e alturas relevantes; jornadas de foco, retorno, fonte e preparação; medição de dimensões após transformação; contraste calculado nas cores efetivas, com inspeção de traços finos e foco.

| Verificação | Critério de avanço |
| --- | --- |
| Mesmo fixture nas alternativas/antes-depois | Mesmos nós, relações, contagens, identidade e estado de prévia. |
| Tipografia e ações | Tamanhos efetivos; sujeito/efeito legíveis; sem corte essencial. |
| Relações | Direção, contraste e seleção verificáveis; lista textual disponível. |
| Foco | Sem parada encoberta; seleção distinta; retorno correto. |
| Identidades | Escopo, objeto, alvo, prévia e resultado não se confundem. |
| Conteúdo adversarial | Homônimos, ausência, caminho longo, fonte antiga, dados parciais. |
| História e async | Back/Forward previstos; resposta tardia não muda a tarefa. |
| Leitura longa | Última ação alcançável; scroll principal claro; cabeçalho não consome toda a altura. |
| Craft | Hierarquia, ritmo, materiais e ícones coerentes nos estados difíceis. |
| Aceite | Pareceres registrados e decisão visual explícita do responsável. |

O [WCAG 2.2, alvo mínimo](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) estabelece 24 × 24 CSS px com exceções específicas; 44px é nossa referência de conforto para toque, não uma falsa descrição desse mínimo. [Foco não encoberto](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) e [contraste não textual](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) orientam verificações próprias. O critério de contraste significativo é 3:1, com as condições do padrão; uma borda decorativa não recebe automaticamente o mesmo papel de uma dependência necessária.

As metas anteriores de tarefa e performance mantêm seus estados. Uma captura 390px não equivale a ensaio de texto ampliado ou 400% de zoom. Um teste técnico verde não concede aceite visual. Uma imagem gerada não prova nenhuma dessas condições.

## 9. Decisões de implementação delimitadas

Reutilizar os componentes e identidades existentes; corrigir a semântica compartilhada de ativação; preservar a fonte da finalidade; revisar o layout da Lista; reservar ações fora da escala do mundo; classificar o leitor como conteúdo; ajustar os papéis de tamanho, foco e linha necessários.

Atualizar o DESIGN junto da implementação porque seu contrato atual de Mapa não acompanha o código. Documentar explicitamente qualquer exceção local de material. Não ampliar esta entrega para uma nova home, um editor de workflow ou um novo backend de preparação.

O objeto da próxima etapa é uma interface navegável que demonstre estes contratos. A especificação oferece uma direção concreta, sem converter valores iniciais, renders ou preferência de composição em aprovação antecipada.


