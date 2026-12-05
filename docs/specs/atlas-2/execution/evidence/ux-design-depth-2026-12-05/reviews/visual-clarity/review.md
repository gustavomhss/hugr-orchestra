# Atlas R2 — crítica independente de clareza dos três conceitos

**Data:** 5 de dezembro de 2026. **Perspectiva:** primeira utilização, orientação e continuidade de uma investigação. **Parecer:** desenvolver a hipótese A, com correções obrigatórias; nenhuma das três imagens constitui aceite do desenho ou da interação.

## Conclusão

**A — Cartografia com leitor** oferece o melhor ponto de partida para a tarefa declarada de explorar uma área e compreender um objeto. A pessoa consegue ver o objeto escolhido no espaço e ler seu significado sem trocar de contexto visual. A recomendação é sobre essa distribuição do trabalho, não sobre copiar literalmente o render.

**B — Ficha de investigação** oferece a melhor leitura editorial da finalidade na cena examinada. O custo é tornar o mapa um elemento secundário: ela responde melhor a “explique este objeto” do que a “ajude-me a explorar esta área”. **C — Panorama com leitura inferior** conserva mais largura para relações, mas a cena já mostra duas fontes de competição visual — a grade e o arco superior — e comprime o leitor num espaço que ainda não foi confrontado com conteúdo longo.

As três propostas tornam plausíveis objetos legíveis, conteúdo com presença e uma ação de investigação mais evidente que a preparação. Ainda faltam respostas precisas a “de onde veio esta informação?” e “o que exatamente este botão abre?”. Uma interface sofisticada precisa resolver essas duas perguntas com a mesma atenção dada à proporção dos cartões.

## O que foi examinado

Li `visual-brief.md` e `experience/review.md`. Inspecionei pessoalmente os três PNGs completos, por `view_image`, sem executar o aplicativo. Conferi SHA-256, dimensões e tamanho de cada arquivo. A análise não usou navegador, testes, geração de imagem ou alterações de produto.

| ID | Conceito | Arquivo | Dimensões reais | SHA-256 |
| --- | --- | --- | --- | --- |
| A | Cartografia com leitor | `generated_images/exec-509c36a0-90c3-4fc9-9c7d-cb3b54ed6148.png` | 1586 × 992 | `baaba0cbab8fbd95501154fa55dc951fb01a2bd96ba70918d2d4a7883fce1846` |
| B | Ficha de investigação | `generated_images/exec-6fb53f6a-7e1f-463c-898b-20f2b7d978be.png` | 1586 × 992 | `9d181da39ecc508c1d2bb49390af909dc088c06096acc71b7e28e0740503eeea` |
| C | Panorama com leitura inferior | `generated_images/exec-33765b0e-9d64-4337-b445-2165a68a4ab0.png` | 1586 × 992 | `5550c75f08b64827a64001d59bd7149c24df4b3d1ec0f2b7d03b26def4fa3ed1` |

O enquadramento solicitado foi 1440 × 900; os arquivos entregues têm as dimensões acima. Não inferir tamanhos CSS, valores de fonte, contraste, alvos ou breakpoints a partir deles. São estudos raster de uma cena proposta: `atlas.tsx`, finalidade disponível e nenhuma prévia ativa. A base de produto e os contratos continuam sendo os registrados no estudo R2; nenhum desses PNGs é captura dessa base.

## Cinco perguntas de primeira utilização

| Pergunta | A — leitor lateral | B — ficha | C — leitor inferior |
| --- | --- | --- | --- |
| **Onde estou?** | Escopo no breadcrumb, Mapa ativo e nome repetido no nó/leitor constroem uma identidade legível. A seta inicial não anuncia seu destino. | Escopo e objeto são claros. “Voltar ao mapa”, Mapa ativo, “Contexto no mapa” e “Mostrar no mapa” exigem distinguir o explorador da representação contextual. | Escopo, seleção e leitor se correspondem. A distância entre o nó e a identidade no leitor exige um deslocamento vertical do olhar. |
| **O que isto faz?** | Finalidade aparece no cartão e no leitor; permite descobrir e depois aprofundar. O leitor dá peso semelhante à finalidade e ao responsável. | A finalidade tem a melhor área de leitura. Cabeçalhos grandes de responsabilidade e fontes recuperam peso equivalente, sem que isso acompanhe a pergunta atual. | A finalidade é legível no nó e numa linha ampla do leitor. Essa linha depende do exemplo curto; não demonstra comportamento com várias frases ou finalidade ausente. |
| **De onde vem?** | “Fontes / atlas.tsx” sugere um caminho, mas repete o objeto e não distingue a origem da finalidade, a referência registrada e o arquivo disponível. | “Referência de código” esclarece a categoria, mas ainda não esclarece a leitura/revisão nem o destino do botão plural em uma linha única. | “Fonte de referência / atlas.tsx” continua genérico. O ícone de saída acrescenta uma expectativa de navegação que precisa corresponder à operação real. |
| **Qual o próximo passo?** | “Ver fontes” é inequivocamente a ação mais enfatizada; a preparação nomeia o alvo. Falta precisão sobre o que será aberto. | O botão junto da linha de fonte relaciona ação e conteúdo; é a colocação mais clara. A preparação está devidamente subordinada. | As duas ações ficam reunidas, com primária reconhecível. O rótulo comprido da preparação pressiona a linha quando a largura diminui. |
| **Como retorno?** | O X comunica fechar o leitor, mas não revela restauração de foco, câmera ou origem. A seta superior não substitui esse contrato. | “Voltar ao mapa” oferece o retorno verbal mais claro para a cena escolhida; não deve aparecer com essa origem se a ficha vier da Lista, busca ou link direto. | O X comunica fechar; a localização inferior deixa a relação com o mapa aparente. A continuidade efetiva permanece sem prova. |

Essas observações não equivalem a teste com pessoas. “Claro” significa identificável na imagem examinada; compreensão, tempo de tarefa e ausência de erro permanecem desconhecidos.

## Problemas comuns que precisam ser resolvidos antes de copiar qualquer render

### 1. A comparação não conserva exatamente a mesma informação

C acrescenta um arco superior de `v2` para `atlas-route.ts` que não aparece em A ou B. A e C mostram contagens; B as omite no mapa contextual. Logo, a diferença de densidade visual não vem apenas da posição do leitor. A topologia é ilustrativa e não pode ser usada como diagnóstico do repositório, mas essa variação também limita a comparação entre alternativas.

Para a especificação seguinte, congelar o mesmo conjunto de objetos, relações, contagens, finalidade e estados. Usar um único fixture na renderização real. O arco adicional de C não deve ser promovido a requisito, nem a aparente simplicidade de B receber crédito por uma redução de dados não declarada.

### 2. A origem da informação ainda não tem a precisão do objeto

As três imagens identificam `atlas.tsx` melhor do que identificam a fonte da informação apresentada sobre ele. O nome de arquivo repetido pode ser correto, porém não explica sozinho se a finalidade vem de metadado declarado, se a referência corresponde a outra leitura ou se a ação abrirá o arquivo atual.

O próximo desenho precisa apresentar o tipo de origem efetivamente disponível e nomear a operação real. Se o botão abre uma coleção, “Ver fontes” é apropriado; se abre uma referência específica, o rótulo deve indicar isso. Não acrescentar revisão, autor, localização ou garantia inexistentes para completar a ficha. Os identificadores extensos podem ficar no aprofundamento; a natureza da evidência precisa ser compreensível antes do clique.

### 3. Responsabilidade está à frente da evidência nas três composições

Na tarefa comum escolhida — entender o arquivo e alcançar sua fonte — o responsável é informação complementar. A e B dedicam-lhe um bloco antes das fontes; C inicia a coluna de ações por ele. Isso perpetua uma parte da ordem que o estudo pretendia revisar.

Recomendo manter identidade e finalidade como início, aproximar a fonte e sua ação, e apresentar responsabilidade depois ou com menor peso. Uma entrada explícita por Responsabilidades pode justificar outra âncora de leitura, sem inventar um leitor separado.

### 4. “Cobertura parcial” está presente, mas seu alcance é ambíguo

Em A, a nota aparece depois de Fontes; em B, ocupa uma linha de bastante peso dentro do mapa contextual; em C, está ao lado da fonte. Não fica inequívoco se limita o grafo carregado, os registros sobre o objeto ou a referência em si.

Associar a indicação à população que ela realmente limita e oferecer uma explicação curta quando necessária. O aviso precisa proteger a conclusão da pessoa. Apenas posicionar a frase no rodapé não estabelece esse vínculo.

### 5. A identidade visual gerada varia onde deveria permanecer estável

O símbolo HuGR, a aplicação do logotipo e a iconografia ativa na navegação global diferem entre as três imagens. B ainda apresenta a marca tanto no trilho quanto no topo. A usa um pin geográfico para o caminho de arquivo; B e C usam o globo como item ativo, enquanto A usa a rede.

Esses detalhes não constituem proposta de rebranding ou navegação. A implementação deve reutilizar os assets e significados do produto. A mudança de layout perde credibilidade se transforma um caminho de código em localização geográfica ou faz parecer que cada alternativa pertence a um aplicativo diferente.

### 6. Os estados difíceis continuam ausentes

As imagens não mostram finalidade ausente, homônimos, textos longos, fonte histórica indisponível, erro, loading, foco de teclado, alvo B com prévia A, consulta antiga, mobile ou troca de largura. Também não mostram a abertura de fonte nem a prévia efetiva. Nenhuma alternativa recebe crédito por esses contratos; eles permanecem sujeitos à especificação e à verificação em produto.

## Crítica por composição

### A — conservar a estrutura, refinar a anatomia

**O que funciona:** o selecionado é reconhecível, mantém contexto espacial e corresponde ao título do leitor. A finalidade aparece onde a pessoa descobre o objeto e onde decide aprofundar. O caminho quebra em trechos naturais e permanece visível. O botão de fonte é dominante; preparar contexto nomeia o objeto e fica subordinado. Os cartões têm presença suficiente para o mapa parecer uma superfície de trabalho.

**O que rejeito no render:** o leitor usa tantos divisores e blocos de peso semelhante que a hierarquia volta a ficar burocrática. Há separadores após tipo/caminho, finalidade, responsável e fonte; a composição depende mais de grade horizontal que de uma sequência de leitura. O pin do caminho tem semântica errada. “Ver fontes” distante da linha única correspondente pede que a pessoa associe visualmente dois pontos do painel. O contorno selecionado é forte e ainda não há um estado de foco que demonstre como os dois coexistem.

O mapa contém bastante vazio acima e abaixo de quatro objetos. Isso não é automaticamente desperdício: uma estrutura pequena pode ser simples. Contudo, essa cena não demonstra boa distribuição em corpus denso, nem justifica acrescentar painéis para ocupar espaço. A prova seguinte deve manter escala de leitura com mais nós, fronteiras e nomes longos.

**Correção recomendada:** manter mapa e leitor lateral; unir identidade e caminho numa cabeça mais compacta; aproximar finalidade e acesso à fonte; recuar responsabilidade; reduzir divisores; definir seleção e foco de forma independente. O leitor precisa ceder de composição quando não houver largura suficiente, em vez de encolher seu texto.

### B — boa ficha, hierarquia diferente da exploração

**O que funciona:** nome, tipo e caminho organizam a identidade com clareza. A finalidade possui área editorial ampla. A ação está junto da referência, o que aproxima o que será examinado do comando que inicia a leitura. O retorno verbal comunica melhor a cena do que um X isolado.

**O que rejeito no render:** o mapa contextual ocupa um painel alto com uma grande área inferior sem função aparente. “Cobertura parcial” recebe peso de subtítulo, competindo com informação mais útil. O conjunto “Voltar ao mapa” + “Mostrar no mapa” é plausível apenas se houver destinos diferentes claramente definidos; a imagem não explica essa diferença. O leitor já tem um cartão interno de fonte, embora o brief peça evitar sucessivas camadas de cartões. O responsável tem destaque semelhante ao significado do arquivo.

**Uso defendível:** a distribuição é promissora para uma leitura de objeto ou fonte que exija largura. Ela não deve ser vendida como um simples acabamento do canvas: muda a prioridade da experiência. Se adotada como superfície de aprofundamento, precisa preservar o explorador e seu ponto de retorno. Não recomendo acrescentá-la como um terceiro modo de navegação apenas para usar a alternativa visual.

### C — largura útil, atenção e altura sob pressão

**O que funciona:** o mapa mantém largura; identidade, finalidade, referência e ações cabem numa superfície inferior única. A preparação tem alvo explícito, a leitura possui uma ação primária e o fechamento não exige procurar a borda de um leitor lateral. A composição pode favorecer relações que realmente se distribuam horizontalmente.

**O que rejeito no render:** a grade aparece mais forte que nas demais e passa a participar da composição em excesso. O arco superior aumenta a distância percorrida pelo olhar e cria uma linha dominante acima dos objetos. Como ele altera a própria topologia ilustrada, não serve como evidência de vantagem do layout. A finalidade fica repetida em duas regiões bastante separadas; a primeira tem várias linhas e a segunda uma linha longa. O leitor depende de conteúdo curto para manter o equilíbrio. Fonte, cobertura e ícones de saída ficam agrupados sem explicar suas relações semânticas.

**Risco principal:** reservar uma altura pequena para uma tarefa que pode exigir muito texto tende a produzir truncamento ou pequenos scrollers concorrentes. A imagem não comprova que isso acontecerá, mas tampouco resolve o contrato. Antes de escolher C, mostrar finalidade de várias frases, mais de uma fonte e retorno da leitura de código, com uma estratégia explícita de expansão e sem destruir o ponto do mapa.

## Decisão recomendada e próximos critérios

Recomendo **A como hipótese principal**, pela continuidade entre explorar e ler. Aproveitaria de B a associação próxima entre referência e ação, e a clareza do retorno verbal quando a leitura realmente substituir o explorador. Isso é reutilizar um princípio de composição; não combinar três painéis ou criar três modos.

Antes de transformar a hipótese em implementação, fechar estes pontos:

1. Um fixture comum, com topologia e dados idênticos em toda comparação.
2. Uma anatomia de leitor em que a fonte da informação e a operação seguinte sejam compreensíveis.
3. Uma sequência de leitura que coloque evidência antes da preparação e, nesta tarefa, antes da responsabilidade.
4. Cobertura vinculada ao conjunto que ela limita, sem conclusões de completude.
5. Assets e ícones do sistema real; seleção, foco e alvo com papéis diferentes.
6. Retorno por origem real e comportamento de câmera/foco definidos fora da imagem.
7. Pelo menos os casos de finalidade ausente, homônimos, texto longo, largura intermediária/estreita, prévia A/alvo B e fonte histórica antes do aceite visual.

O resultado desta revisão é uma escolha de hipótese e uma lista concreta de correções. Não demonstra usabilidade superior em teste humano, acessibilidade, desempenho ou conclusão do retrabalho.
