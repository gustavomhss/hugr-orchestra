# Atlas — crítica independente de craft dos três conceitos R2

**5 de dezembro de 2026 · Parecer de direção, sem aceite visual e sem alteração de produto.**

## Decisão

**A — Cartografia com leitor é a hipótese mais adequada para desenvolver primeiro.** Ela mantém o mapa como instrumento de exploração e aproxima a explicação do objeto selecionado. O resultado ainda precisa de outro desenho disciplinado antes de servir como referência de implementação: o leitor está excessivamente dividido, a ação azul domina a área de leitura e alguns ícones comunicam significados inadequados.

B oferece a melhor presença editorial para uma investigação concentrada, mas transforma o mapa em contexto secundário e usa mal parte da coluna direita. C mantém a largura do campo; em troca, exige que mapa e documento disputem altura. Nenhuma das três deve ser implementada junto das demais como um novo conjunto de modos.

O salto de sofisticação virá de **proporção, hierarquia e consistência de materiais**. Aumentar a quantidade de sombras, gradientes ou bordas destes renders produziria mais tratamento visual sem resolver seus pontos fracos.

## 1. O que foi realmente examinado

Inspecionei pessoalmente os três PNGs completos com `view_image`. Li integralmente `visual-brief.md`, `art-direction/review.md`, `system/review.md` e `system/token-map.json`. A comparação com o sistema se apoia nesses documentos e no inventário de tokens; esta revisão não relê nem certifica todo o CSS do produto.

| Conceito | Dimensão real do arquivo | SHA-256 |
| --- | --- | --- |
| A · Cartografia com leitor | 1586 × 992 pixels raster | `baaba0cbab8fbd95501154fa55dc951fb01a2bd96ba70918d2d4a7883fce1846` |
| B · Ficha de investigação | 1586 × 992 pixels raster | `9d181da39ecc508c1d2bb49390af909dc088c06096acc71b7e28e0740503eeea` |
| C · Panorama com leitura inferior | 1586 × 992 pixels raster | `5550c75f08b64827a64001d59bd7149c24df4b3d1ec0f2b7d03b26def4fa3ed1` |

Os prompts pediam 1440 × 900. O arquivo gerado tem outra dimensão. Portanto, as observações de escala abaixo são **perceptivas, dentro de cada imagem**, e não medições de CSS, de zoom, de área clicável ou de conformidade. Não redimensionei, recortei ou editei os PNGs.

A cena comum é `atlas.tsx` aberto, finalidade declarada disponível e nenhuma prévia ativa. Nome, caminho, finalidade, responsável e ações permitem comparar a composição. A topologia é ilustrativa, e o acabamento de logo e ícones foi sintetizado; não deve ser copiado como ativo do produto.

Não houve runtime, teste, navegador, nova captura de produto, entrevista ou simulação de interação. Os conceitos não demonstram teclado, foco, retorno, câmera estável, alvo B/prévia A, finalidade ausente, caminhos homônimos ou fontes históricas. O JSON deste parecer separa observação, julgamento e proposta.

## 2. A comparação precisa reconhecer suas diferenças

Há três variações além do layout que impedem tratar a comparação como experimento controlado:

- **Identidade global:** o logo, a composição da marca e o ícone ativo da navegação lateral mudam. B exibe uma marca grande no cabeçalho além do símbolo lateral; A e C usam outras soluções. Isso não é uma decisão aprovada sobre branding.
- **Densidade do mapa:** A e C mostram finalidade e contagens nos cartões; B retira esses dados e compacta o mapa contextual. Seu aspecto mais limpo tem um custo informacional, não decorre somente da composição.
- **Relações desenhadas:** C acrescenta um traço alto em U sobre o objeto central, ausente nas outras duas imagens. Não se pode atribuir a diferença de legibilidade apenas à faixa inferior. Nenhum dos grafos serve como declaração das dependências reais.

O próximo desenho comparável precisa congelar ativos, dados e relações. As três imagens atuais continuam úteis para discutir a distribuição de espaço e atenção, com essas limitações explícitas.

## 3. A — Cartografia com leitor

### O que funciona

O olhar encontra um objeto selecionado forte e um leitor com o mesmo nome. Os quatro nomes permanecem reconhecíveis sem uma floresta de ações dentro dos cartões. A finalidade aparece no objeto e pode ser continuada no leitor. Os conectores têm uma direção visual simples, sem atravessar as faces. O campo e o documento são superfícies distintas, e a preparação nomeia `atlas.tsx` sem disputar o mesmo preenchimento azul da ação principal.

Essa é a composição mais coerente com exploração sucessiva: mapa e explicação ficam presentes ao mesmo tempo, sem transformar a área de trabalho num documento com um pequeno mapa decorativo. O leitor tem uma silhueta contínua e não está dividido em muitos cartões internos.

### O que ainda reduz o refinamento

**O leitor parece segmentado como um formulário.** Há divisórias entre identidade, caminho, finalidade, responsável, fontes e cobertura. Os separadores têm presença semelhante, mesmo quando a relação entre os conteúdos é diferente. O resultado nivela a importância das seções. Nome, tipo e caminho devem formar uma única identidade; finalidade e evidência precisam de ritmo próprio; responsabilidade pode ser mais discreta nesta tarefa de entender e verificar.

**A ação azul encerra o leitor com peso excessivo.** O botão largo é inequívoco, mas chama mais atenção que a referência de fonte que deveria justificar a ação. A melhoria concreta é aproximar a ação da evidência e reduzir seu domínio pela composição e pelo papel de cor existente. Não é necessário tornar a ação difícil de encontrar nem inventar uma nova tonalidade.

**O ícone de pin geográfico ao lado do caminho está semanticamente errado.** Um caminho de código não é uma localização geográfica. O glifo existente para arquivo/caminho, ou apenas o próprio texto bem alinhado, comunica melhor. O ícone de abertura ao lado do responsável também precisa de destino definido; o render não comprova se haverá navegação interna ou abertura externa.

**A grade tem frequência visual alta em uma cena tão esparsa.** Os pontos ocupam uma enorme região acima e abaixo dos objetos. Não há necessidade de preencher esse vazio com mais conteúdo fictício. Convém comparar uma grade mais recuada e uma variante de leitura sem grade, mantendo a geometria. O campo livre pode apoiar orientação; a textura não deve competir com isso.

**A seleção é vigorosa, mas o foco está ausente.** O contorno azul espesso torna o objeto evidente. Ele não prova que selected e focus coexistem, e não deve virar um halo na implementação. A borda precisa ser calibrada junto do título, dos fios e do indicador de teclado em estados próprios.

### Ajuste de direção

Manter a estrutura lateral. Reorganizar o leitor em três unidades: identidade; significado; fontes e ações. Responsabilidade recebe posição auxiliar correspondente à tarefa. Usar menos divisórias e mais distância semântica. Conservar uma única superfície densa e as sombras de contato/ambiente já mapeadas. O resultado desejado é um documento curto e preciso, não uma gaveta de campos.

## 4. B — Ficha de investigação

### O que funciona

Nome, finalidade e caminho têm presença editorial. A frase de finalidade recebe uma linha de leitura ampla, e a ação de fonte fica perto da referência. “Voltar ao mapa” torna explícita a diferença entre explorar e ler este objeto. A preparação permanece secundária e com sujeito nomeado.

Essa composição oferece espaço real para afirmações, qualificação e fonte. Seria uma opção plausível caso a tarefa principal do produto fosse ler documentos e verificar evidências extensas. A relação com o mapa é reconhecível, mas contextual.

### O que ainda reduz o refinamento

**A coluna de mapa recebe uma grande moldura, mas pouco conteúdo útil.** O minigrafo fica compacto na parte superior; a área inferior permanece vazia. O leitor esquerdo e o contexto direito recebem caixas de importância semelhante, embora cumpram papéis diferentes. Mais sombra nas duas caixas acentuaria essa equivalência indevida.

**A aparência limpa depende de retirar informação dos nós.** Finalidade e contagens, visíveis em A/C, desaparecem. O nome de `atlas-route.ts` fica bem menor em relação ao documento principal. Isso pode ser válido num mapa contextual, mas não comprova que o mapa completo ficou melhor. O render não deve ser aprovado como solução geral da exploração espacial.

**As divisórias e os títulos repetem um ritmo pesado.** Finalidade, responsável e fontes ganham cabeçalhos de destaque parecido, separados por grandes linhas. A amplitude poderia criar uma leitura mais fluida. Aqui ela também produz intervalos longos entre conteúdos curtos.

**“Mostrar no mapa” é impreciso quando um mapa já está visível ao lado.** Caso o efeito seja voltar ao explorador completo, o rótulo deve explicitar essa intenção. Não acrescentar uma nova ação somente para preencher o contexto direito. O retorno superior já existe e precisa ter um papel diferente, ou a duplicação deve ser resolvida.

**A marca duplicada aumenta o peso do shell.** A composição geral fica mais promocional que as outras duas. O redesign do Atlas não pede uma nova apresentação da marca em todas as telas.

### Custo de produto

B muda o centro de gravidade da experiência. Exige definir quando o mapa vira contexto, como a leitura entra e sai e como o mapa contextual conserva identidade e escala. Isso é trabalho de arquitetura de navegação e de composição responsiva. Não deve ser apresentado como uma troca de CSS do leitor atual.

## 5. C — Panorama com leitura inferior

### O que funciona

O campo preserva largura para relações horizontais. O leitor inferior agrupa identidade/finalidade à esquerda e responsável/fonte/ações à direita, com menos divisórias que A. Os nomes das ações cabem no render, e a preparação mantém seu sujeito. A superfície inferior tem presença física e pode ser lida como parte estável do espaço de trabalho.

### O que ainda reduz o refinamento

**O grande traço em U consome justamente a altura que ficou mais escassa.** A linha sobe sobre o objeto central e ocupa uma faixa importante do campo. É um desvio da intenção de percursos econômicos e uma mudança do desenho de relações. Precisa ser corrigido com dados reais antes de julgar a vantagem do panorama.

**O leitor já usa duas colunas para uma quantidade pequena de conteúdo.** Essa organização cabe nesta frase curta. Fonte extensa, quatro dimensões de uma afirmação ou uma finalidade longa não caberão por milagre na mesma faixa. O contrato deve prever expansão deliberada da leitura. Três pequenos scrollers internos seriam uma degradação, não uma solução de acabamento.

**As setas de abertura estão repetidas em responsável, fonte e botão.** Esse glifo passa a sugerir uma modalidade de navegação sem que ela esteja especificada. O botão principal também recebe um ícone que A/B não usam. A família e o significado precisam ser uniformizados a partir dos componentes reais.

**A cobertura parece um atributo da linha de fonte.** Seu lugar à direita de `atlas.tsx`, separado por uma linha vertical, não explica se o limite vale para a fonte, para o conhecimento disponível ou para o grafo. A nota deve ficar ligada ao alcance que descreve. Não multiplicar avisos em todas as regiões para compensar a ambiguidade.

**A surface inferior apresenta variação tonal ampla.** O aspecto é agradável como ilustração, mas seu gradiente difuso não é um contrato de material. A implementação deve reconstruir o plano com tokens e sombras reais, sem amostrar a imagem e transformar manchas luminosas em uma textura do produto.

### Custo de produto

C precisa de orçamento de altura, expansão da leitura, retorno ao campo e política clara para pouco espaço vertical. Mover o mesmo conteúdo de uma coluna para uma faixa muda o seu comportamento. É uma alternativa legítima, mas não é gratuitamente mais simples que A.

## 6. Gramática de acabamento recomendada

| Decisão | Aplicação concreta à hipótese A | Como evitar um novo problema |
| --- | --- | --- |
| Uma hierarquia por tarefa | Identidade → finalidade → fonte; responsável auxiliar nesta investigação | Não transformar essa ordem em regra cega para a tarefa específica de responsabilidades |
| Três planos materiais | Campo recuado, objetos sólidos, leitura densa | Não empilhar blur nem criar um popover dentro de outro |
| Sombra com função | Contato define a peça; ambiente separa do campo | Usar os papéis existentes, sem somar glow de seleção |
| Ritmo semântico | Elementos da identidade próximos; intervalo maior entre assuntos | Reduzir separadores de mesma força, sem remover a estrutura |
| Tipografia coerente | Tokens de nome/corpo/metadado aplicados em escala de leitura real | O raster não autoriza copiar tamanhos aparentes para CSS |
| Ícones específicos | Ativos reais; caminho sem pin geográfico; destino de abertura explícito | Não produzir nova família para corrigir três símbolos gerados |
| Ação ligada ao conteúdo | Fonte e ação correspondente próximas; preparar nomeia sujeito | Não insinuar que ler uma afirmação a inclui automaticamente no contexto |
| Campo discreto | Grade e linhas abaixo dos objetos na hierarquia | Não esconder relações necessárias para tornar a imagem mais limpa |
| Estado independente | Selected, focus e related com papéis distintos | Uma borda azul bonita não demonstra todos os estados |
| Densidade honesta | Espaço livre pode existir; identidade e leitura têm tamanho útil | Não inventar finalidade, contagem, cards ou métricas para preencher tela |

A especificação de sistema já aponta famílias de fontes, raios, cores e sombras adequadas. Não vejo necessidade demonstrada de uma nova paleta, nova fonte ou biblioteca de ícones. A aplicação dos papéis ainda requer reconstrução no produto e revisão nos dois temas. O princípio de volume local não constitui aprovação automática de qualquer tratamento herdado do Relay.

## 7. O que deve existir antes de chamar a direção de refinada

**Primeiro, uma composição controlada.** Repetir A com marca, ícones e dados reais; congelar relação de nós e caminhos; retirar o pin e ações inventadas. A próxima prancha não precisa de mais efeitos. Precisa mostrar que identidade, significado, fonte e ação formam uma sequência melhor.

**Segundo, uma família de estados de conteúdo.** O mesmo desenho deve receber finalidade ausente, dois `index.ts`, nome/caminho longo, cobertura parcial e fonte histórica. Sem isso, os cards podem parecer sofisticados apenas porque o conteúdo escolhido os favorece. O estado de prévia A/alvo B precisa de uma prancha própria; a cena comum atual não recebe crédito por essa capacidade.

**Terceiro, composição em espaço restrito.** A decisão de trocar para uma leitura por vez deve vir da largura útil depois do shell e do conteúdo real. Pouca altura, EN/PT-BR e texto ampliado não podem ser substituídos pela imagem ampla. Não comprimir o leitor só para preservar duas colunas.

**Quarto, estados de interação demonstrados no protótipo posterior.** Hover sem deslocamento, selected/focus combinados, foco não encoberto, retorno ao objeto e camera preservada são parte do acabamento. A geometria visível e a área de interação de uma relação precisam de verificações próprias.

**Quinto, revisão material nos dois temas.** O plano sólido deve permanecer distinto do campo sem depender de neon ou mancha azul; a sombra precisa parecer da mesma família nos cartões, no leitor e nas camadas breves. Contrastes renderizados, antialiasing e medidas finais pertencem à próxima etapa, não a este parecer de raster.

## 8. Conclusão de encaminhamento

Escolheria **A como base da próxima especificação**, levando adiante sua continuidade entre mapa e leitor. Aproveitaria de B o princípio de ligar a ação à evidência e de C a redução de divisórias, sem importar suas composições ou acrescentar modos. São princípios de desenho, não uma fusão das três telas.

O próximo nível de qualidade será reconhecível quando o usuário perceber o objeto antes das ferramentas, ler seu significado sem esforço, distinguir a origem do que está lendo e entender qual ação fará em seguida. Os renders já oferecem material para essa decisão, mas ainda não constituem acabamento final, aprovação do proprietário ou prova de funcionamento.

### Referências internas

- `atlas-design-r2/visual-brief.md`: tarefa, cena comum e limites dos conceitos.
- `atlas-design-r2/art-direction/review.md`: anatomia, alternativas e sistema de materiais.
- `atlas-design-r2/system/review.md`: divergências entre DESIGN e prática, estados e critérios.
- `atlas-design-r2/system/token-map.json`: papéis existentes e revisões condicionais, fonte de produto `4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`.
- Inventário de PNGs e hashes: `visual-craft/review.json`.
