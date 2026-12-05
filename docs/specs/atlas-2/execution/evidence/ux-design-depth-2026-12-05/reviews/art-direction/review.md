# Atlas — direção de arte, composição e acabamento · R2

**Decisão recomendada:** desenvolver **Cartografia com leitor** como hipótese principal. O mapa deve ganhar presença, escala legível e relações fáceis de acompanhar; o leitor deve parecer uma peça de trabalho deliberada, com identidade e conteúdo bem hierarquizados. **Ficha de investigação** e **Panorama com leitura inferior** são alternativas reais de composição para comparação, não três modos a acrescentar ao produto.

O salto de qualidade depende de mudar a distribuição de atenção. Hoje há espaço abundante, mas pouco desse espaço melhora a leitura do objeto. O acabamento visual pode melhorar bastante com o sistema existente; transformar nomes em miniaturas e depois acrescentar sombras mais bonitas preservaria o problema central.

## 1. Base, método e limites

Esta revisão lê integralmente `DESIGN.md`, o estudo e o plano R1, os tokens reais de `theme.css` e `chapters/kit.css` e os estilos locais do mapa. Foram inspecionados pessoalmente **oito PNGs originais**: E02, E04, E08, E11, E13, E21, E22 e E24, identificados em `atlas-ux-study/report-evidence.json`. Seus hashes e vínculos estão em `review.json`.

As imagens mostram o produto da base **`4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`**. O merge documental **`95bfa44dd23ae88c73e32f0d4668734ddde99b1a`** não implementa as recomendações R1. Não houve captura nova, execução do produto, teste humano, medição nova de tempo ou validação de contraste no navegador nesta R2. E02 vem de integração nativa sobre corpus derivado; as demais imagens selecionadas usam cenário sintético de interface. Nenhuma imagem comprova dados reais de produção ou aceitação visual do proprietário.

Há três classes de afirmação neste documento:

- **Observado:** o que a imagem original mostra ou o código declara.
- **Derivado:** cálculo ou consequência explícita dessas fontes, com limites indicados.
- **Proposto:** julgamento de projeto e dimensão inicial a validar, sem pretensão de estética universal.

Fontes primárias: [DESIGN.md](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/DESIGN.md), [theme.css](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/theme.css), [kit.css](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/kit.css) e [explorer-map.css](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css).

## 2. Crítica visual por região

### Moldura, localização e ferramentas

**E02, E04 e E21:** a moldura tem identidade e consistência: vidro discreto, tipografia compartilhada, cantos organizados e navegação reconhecível. Isso deve sobreviver. O problema aparece na competição entre faixas superiores, ferramentas flutuantes, botão primário e objetos pequenos. Na exploração, o azul saturado de “Preparar contexto” é mais convincente visualmente que o próprio objeto em leitura.

**Direção:** compor escopo, alvo e ação como uma linha coerente, conservando a independência semântica entre eles. Escopo responde “onde estou”; alvo responde “de qual objeto pretendo preparar contexto”; título do leitor responde “o que estou lendo”. O agente destinatário é outra identidade, apresentada na preparação. Uma dessas identidades não substitui as outras. A preparação pode permanecer acessível com tratamento secundário durante exploração; recebe o tratamento primário quando essa for a tarefa ativa. Isso é uma proposta de prioridade de ação, não alteração do token azul global.

A barra local deve apresentar grupos curtos reconhecíveis: apresentação, busca, relações/opções. Separadores só entre grupos com funções diferentes. Não colocar cada ícone em sua própria cápsula. Não ocultar todos os rótulos para ganhar uma aparência limpa: “Relações” e o domínio da busca são úteis à orientação.

### Campo do mapa e escala dos objetos

**E02:** oito objetos ocupam uma região central pequena, com amplo vazio e muitas linhas extensas. **E04:** quatro objetos ficam pequenos ao lado do leitor; a captura mostra 65%. **E21:** a cena escura mantém o problema, embora superfícies e tema sejam coerentes. O PNG mostra 74% arredondados; seu manifesto não fornece a escala individual exata.

O CSS declara título de nó em 16 px, finalidade em 13 px e metadados em 12 px. Em escala `k = 0,65`, isso corresponde a 10,4 / 8,45 / 7,8 px de geometria transformada. É uma derivação matemática, não uma medição nova de rasterização. A presença de muito espaço vazio não torna esses textos maiores. A transformação também reduz ações e anéis de foco. [Fonte: `explorer-map.css`; evidência derivada R1 em `craft/token-evidence.json`.]

**Direção:** o estado inicial deve privilegiar uma região útil legível, com cobertura explicitada. Não exigir que todos os objetos caibam simultaneamente. O mundo e suas posições permanecem estáveis; abrir um leitor não redistribui nós nem salva um novo arranjo. O leitor ocupa uma região conhecida da tela, considerada pela câmera como obstáculo. Uma revelação limitada do objeto oculto é diferente de refazer o enquadramento completo.

O pontilhado deve ajudar a orientação espacial sem adquirir mais presença que o conteúdo. Usar o token atual de grade, reduzir sua exposição conforme a área útil e a densidade real, e comparar uma variante sem grade em estado de leitura. A redução proposta não é um ajuste numérico já validado. Não substituir o vazio atual por textura, brilho ou decoração.

### Nós: identidade, finalidade e peso material

**E02/E04/E21:** as faces sólidas e sombras discretas são uma base adequada. O acabamento falha sobretudo quando o conjunto é reduzido. Contadores, divisórias, marca do tipo, olho de inspeção e seta de entrada disputam uma área pequena. Nem todos os objetos têm finalidade disponível; essa ausência é parte legítima dos dados.

**Direção:** três níveis de leitura por cartão: nome, finalidade disponível, uma linha auxiliar. O nome tem a maior força; o tipo não precisa aparecer três vezes como ícone, texto e cor. Se ativar o corpo já abre o leitor, o olho torna-se redundante e deve ser revisto em conjunto com o contrato de interação R1. A entrada de pasta continua ação explícita e reconhecível. Não esconder a entrada atrás de um clique duplo.

Há diferença entre uma finalidade resumida no cartão e uma finalidade integral no leitor. Caso o cartão use duas ou três linhas, deve indicar continuação e oferecer leitura completa por ativação normal; nunca apresentar um texto cortado como afirmação completa. O nome pode quebrar. O caminho completo continua acessível sem depender de tooltip. Dados ausentes não ganham uma descrição inventada para tornar o mock atraente.

### Relações e direcionalidade

**E02:** grandes percursos e retornos dominam o campo. **E11:** o caminho selecionado é claro, mas parte do objeto à direita fica sob o leitor. Isso é compatível com o leitor como obstáculo; o acabamento depende de revelar informação útil sem mudar a topologia. O código atual usa traço neutro de 2 px e ativo de 2,5 px, com extremidades e junções arredondadas.

**Direção:** manter a gramática “consumidor → dependência”, com direção presente na relação e disponível em texto. Portas têm alinhamento consistente com a anatomia do nó; as linhas não atravessam nomes. A largura visual não deve servir como único tamanho de interação. A área de acerto deve conservar utilidade em coordenadas de tela, inclusive com redução do mapa. A proposta inicial é 20–24 px de faixa interativa, a confirmar contra relações próximas; não é prova de conformidade.

O token atual `--atmap-wire` mistura 48% de `--mx-strong` com `--mx-modal`. O cálculo R1 estima cerca de **2,52:1 no tema claro** sobre o palco derivado, contra cerca de **3,87:1 no escuro**. Esse cálculo não inclui toda a rasterização nem demonstra contraste final. Justifica investigar um traço claro mais firme; não justifica declarar o mapa inteiro aprovado ou reprovado por uma conta isolada. A seleção pode usar azul e espessura, enquanto foco tem contorno próprio. Não colorir todas as relações por categorias para animar a tela.

### Leitor do objeto

**E04/E21:** a composição estreita obriga mudanças de linha frequentes e torna avisos, tabs e finalidade concorrentes. O CSS confirma 320 px e redução local para 264 px. **E22:** a versão móvel tem corpo legível e identidade forte, mas preserva rastros do mapa atrás do painel, um “X” e pouca explicação visível sobre como voltar. No topo, `atlas.tsx` é alvo enquanto `atlas-route.ts` está em leitura; apagar essa diferença simplificaria a aparência às custas da orientação.

**Direção:** leitor denso de 360 px como ponto inicial de composição ampla; 320 px como variação restrita apenas se conteúdo e interação permanecerem confortáveis. Em largura insuficiente para duas superfícies úteis, mostrar uma superfície de leitura ocupando a área disponível, com retorno explícito à origem. O limiar deve vir da composição real, não de “mobile = um breakpoint fixo”.

Identidade primeiro, finalidade em seguida, relações e evidências depois. Caminho longo é disclosure local. Responsável declarado e autoridade da política permanecem campos distintos, mesmo quando o valor coincidir. Pode-se reduzir a repetição de explicações permanentes transferindo ajuda para contexto local, mas a ausência de permissão não pode ficar escondida no momento de uma ação que a requer. Rodapé de ações deve ocupar espaço reservado e nunca cobrir o último conteúdo ou foco.

### Lista

**E08:** a Lista usa uma coluna estreita de cartões, preserva um vazio grande à direita e corta informação do consumidor na região inferior. Não oferece o ganho de leitura que se esperaria de uma apresentação documental.

**Direção:** linhas que usem a largura útil, com nome, finalidade ou estado de ausência e relação relevante. Uma linha contínua de seleção organiza melhor essa superfície que sombras repetidas em cada miniatura. Caminhos longos precisam de espaço de leitura real. A Lista usa o mesmo objeto e leitor do mapa; não deve conservar uma versão empobrecida da geometria do grafo.

### Fato e fonte

**E11:** a afirmação ganha uma posição clara e o bloco com quatro dimensões evita um selo enganoso de “confiança”. É um dos melhores pontos de partida do sistema. Autoridade, estado de autoria, atualização da fonte e prova são independentes. O acabamento deve preservar essa distinção.

**Direção:** afirmar, qualificar, sustentar: frase legível; quatro campos de interpretação; âncora e fonte. O poço de evidência deve ser recuado tonalmente e usar menos sombra que a peça principal. Ajuda longa pode abrir localmente. Atualização em dia não ganha um grande verde de “verificado” quando a prova está ausente. Fonte atual e fonte registrada precisam de rótulo visível quando divergem.

### Responsabilidades

**E13:** documento principal e coluna contextual já formam uma composição mais convincente. A separação entre responsabilidade declarada e acesso pela política é correta. Contudo, a soma de contexto, título, identidade, ajuda e seletor empurra o documento para baixo; o objeto de leitura começa tarde.

**Direção:** conservar documento amplo e contexto lateral, compactando a abertura em uma hierarquia única. A seleção de escopo não deve parecer o título principal. A ação de preparar arquivos locais exige sua própria semântica; não assumir que é equivalente a preparar contexto. Usar a densidade e o ritmo desse documento como referência para o leitor, sem copiar seu cabeçalho inteiro para dentro de um painel estreito.

### Preparação e prévia

**E24:** o escopo e o destinatário são explícitos, mas o conteúdo a revisar aparece tarde. “Ver próxima ação” é abstrato e o indicador de três etapas concorre com o estado “Pronto para revisão”. A imagem não demonstra uma falha de fluxo; demonstra um custo visual que merece estudo.

**Direção:** o corpo principal deve mostrar o que será entregue, para quem e de qual objeto veio. A etapa atual e a ação seguinte precisam concordar em texto. A identidade da prévia permanece ligada a seu objeto original quando o alvo muda. Fechar, reabrir e descartar são ações diferentes. Um desenho mais limpo não pode fundi-las.

## 3. Materialidade: solidez sem espetáculo

O sistema não pede que todo conteúdo seja plano. `DESIGN.md` proíbe brilho de borda, sheen e grain no **chrome quiet glass**, mas registra tratamentos locais de Inbox e Relay com superfície densa, contato, sombra ambiente e espessura. Ler a proibição como veto geral a profundidade seria perder uma intenção explícita do proprietário.

O Atlas deve conservar o vidro nas superfícies que pertencem ao chrome. Conteúdo principal e nós podem ser densos, com contraste tonal e sombras existentes. Um leitor de conteúdo embutido não vira um popover só porque fica à direita; menus e diálogos reais continuam respeitando o material de camada flutuante. Não empilhar blur dentro de blur.

| Papel | Base existente | Direção proposta |
|---|---|---|
| Moldura e navegação | `--orchestra-glass-*`; blur estreito; rim/sheen desligados | Preservar; reduzir competição por organização, não por trocar o tema |
| Campo do mapa | `--atmap-stage`: 96% modal + strong | Plano contínuo calmo; sem sombra em cada região lógica |
| Nó | `--mx-modal`, borda derivada, `--mx-card-shadow` | Face sólida; borda de contato estável; sombra curta junto ao corpo e ambiente leve |
| Nó selecionado | mistura de 3% azul + modal; borda azul | Seleção definida, sem halo; foco separado quando coexistirem |
| Leitor | superfície modal densa; raio lg; `--mx-pop-shadow` | Uma peça principal; divisões internas por ritmo e hairline, sem cartões empilhados |
| Evidência e contexto | misturas locais de modal/soft já previstas | Recuo tonal, quase sem relevo; deixa a afirmação na frente |

`--mx-card-shadow` já contém contato de 1 px/2 px e ambiente de 8 px/22 px com spread negativo; `--mx-pop-shadow` oferece separação mais ampla. Usar esses papéis antes de acrescentar qualquer sombra nova. No tema claro, o contato assegura o contorno sem depender de cinza escuro excessivo; no escuro, a face deve continuar distinta do campo, sem virar cartão iluminado. A borda inferior pode sugerir corpo por diferença tonal **se** derivada dos tokens e comprovadamente melhor em ambos os temas; é hipótese local, não licença para texturas metálicas falsas ou uma faixa luminosa superior.

O precedente Relay ajuda a entender a intenção de peso material; seus tiles de 104 px, metal fosco e cores de fase não devem ser transplantados para objetos de código com outra densidade de informação. Aqui o material precisa sustentar leitura de arquivos, não imitar um painel físico.

## 4. Anatomia proposta e ritmo

Todas as medidas a seguir são **pontos de partida de projeto em pixels CSS de tela**, não medidas aprovadas nem universais. A escala tipográfica e os raios permanecem os existentes. O sistema global usa uma grade de 2 px e inclui 6, 10, 14 e 20; não deve ser substituído por uma regra exclusiva de múltiplos de 8.

| Elemento | Proposta inicial | Motivo e limite |
|---|---|---|
| Linha de contexto | aproximadamente 56 px de altura; controles 36 px | Compatível com a geometria local atual; cresce com conteúdo acessível |
| Barra do mapa | 44–48 px; grupos separados por 12–16 px | Uma família de controles; não outra grande faixa de título |
| Margem de trabalho | 16–24 px; separação leitor/campo 16 px | O mapa ocupa a área útil sem colar nos cantos |
| Nó em leitura padrão | 204–224 px de largura; padding 16 px; raio md ou lg conforme aninhamento | Três colunas podem funcionar no fixture amplo; o grafo real não tem obrigação de caber inteiro |
| Marca do nó | recipiente 28 ou 32 px; glifo 16–20 px | Usar uma escala por composição; comparar massa ótica de pasta/arquivo, não só caixa nominal |
| Nome do nó | token xl, 16 px; peso 600; linha perto de 22 px | Nome legível sem competir com título do leitor; quebra permitida |
| Finalidade do nó | token lg, 14 px; linha 20–22 px | Dado disponível ganha espaço; ausência não vira texto inventado |
| Metadados | token sm, 12 px; linha 18 px | Uma linha prioritária; não converter descrição essencial em metadado |
| Leitor amplo | 360 px; padding 20 px; título 20 px; corpo 14 px/22 px | Cerca de 320 px internos; expansão para fonte é uma composição própria |
| Lista | linhas iniciais de 64–76 px, expansíveis | Duas linhas úteis sem microcartões; altura cresce com conteúdo necessário |
| Ação por toque | meta de 44 px, com rótulo ou nome acessível | Meta de qualidade desta proposta; não confundir com mínimo geral de norma |
| Foco | 2 px em coordenadas de tela e contraste próprio | Não reduzir a 1,3 px junto com o mundo do mapa |

O valor 204–224 px só faz sentido se o zoom preservar leitura. Não multiplicar o cartão por 0,65 para fazer três colunas caberem. Quando a largura útil não suportar a composição, mostrar uma região menor do mundo, utilizar pan deliberado ou priorizar uma superfície por vez. Quando o usuário quiser uma visão de conjunto muito afastada, tratar esse estado como orientação; os detalhes continuam legíveis no leitor e a volta à escala de leitura é explícita. Os três níveis existentes de detalhe continuam uma escolha de conteúdo, não uma metáfora de zoom.

O refinamento depende de relações: alinhamento do nome com a finalidade; mesma linha de base entre tipo e contador; espaçamento maior entre assuntos do que dentro do mesmo assunto; cantos internos coerentes com cantos externos; close com área de ação generosa e afastamento constante; rodapés com espaço reservado. Evitar cinco valores de gap para resolver cinco exceções locais. A escala disponível já oferece variedade suficiente.

## 5. Ícones, cor, linha e movimento

Ícones devem ter desenho compatível, espessura consistente e massa visual equilibrada. Usar os glifos reais do produto no protótipo, sem substituir por caracteres Unicode ou ilustrações inventadas. Pasta e arquivo precisam ser distinguíveis também pela forma e pelo texto. O azul dessaturado serve ao papel semântico já existente; não criar uma cor por pasta, dono ou status.

Um único primário saturado por tarefa ativa evita disputa. Estado selecionado usa acento moderado, não outra chamada de ação. Aviso de cobertura parcial conserva símbolo e texto; ausência de prova não ganha vermelho automático de erro. Responsabilidade não recebe cor de permissão.

Linhas de separação indicam fronteiras reais; uma borda em todo bloco produziria formulário burocrático. Relações usam caminhos consistentes, sem cotovelos decorativos e sem flechas gigantes. A faixa clicável pode ser generosa sem engrossar o traço visual.

Hover firma borda e sombra; os cartões não saltam. Transições usam 120/180 ms e o easing existentes, com duração zero em movimento reduzido. Abertura de leitura e mudança de seleção precisam preservar o lugar, a posição do conteúdo e a compreensão da ação. Uma animação suave que esconde um salto de câmera continua sendo um salto de câmera.

## 6. Três composições que merecem comparação

### A — Cartografia com leitor · recomendada

**Tese:** o mapa é o instrumento principal; a leitura é sua continuidade imediata. Campo amplo, nós legíveis e uma peça lateral sólida de aproximadamente 360 px. No cenário de quatro objetos, organizar a composição visual em três colunas sem inventar dependências. O mundo mantém posições; a zona segura da câmera considera o leitor.

O interesse visual vem do contraste entre o campo calmo, as faces bem construídas e o trajeto selecionado. A finalidade está no cartão quando existir, e completa no leitor. Em largura menor, preservar um trecho útil do mapa ou trocar para leitura de uma superfície, sem criar um minigrafo para manter a simetria.

**É forte para:** explorar dependências, manter a orientação e ler objetos sucessivos. **Exige:** resolver escala, oclusão e foco conjuntamente. **Limite:** fontes longas e comparação textual profunda ainda precisam de área maior. Não transformar esse limite em três painéis abertos ao mesmo tempo.

### B — Ficha de investigação

**Tese:** o objeto organiza a experiência. Nome em 24 px, caminho, finalidade e afirmações compõem uma leitura ampla; um mapa contextual menor mantém orientação lateral. O centro parece um documento de trabalho com camadas de evidência, não uma grade de métricas. A fonte entra na mesma estrutura de leitura e retorna ao fato de origem.

**É forte para:** entender um arquivo, avaliar uma afirmação, inspecionar responsabilidade e preparar um contexto fundamentado. **Exige:** reconhecer que a topologia perdeu o protagonismo. **Limite:** é uma mudança de hierarquia e possivelmente de arquitetura da experiência; não pode ser apresentada como simples acabamento do mapa. O mapa reduzido deve oferecer retorno à exploração completa sem fingir ser totalmente legível.

Não criar cartões de “saúde”, pontuações de confiança, grandes contadores ou resumos gerados que os dados não suportam. A beleza é editorial: proporção, ritmo, tipografia e fonte bem identificada.

### C — Panorama com leitura inferior

**Tese:** preservar toda a largura para relações horizontais, com o mesmo leitor em uma faixa inferior de aproximadamente 240–280 px. Identidade e finalidade ficam à esquerda da faixa; fatos ou evidências ocupam o restante. Um único fluxo de leitura, sem três scrollers pequenos lado a lado.

**É forte para:** seguir trajetos que se estendem horizontalmente e alternar entre objetos sem mudar a largura do mapa. **Exige:** posicionar zoom e controles fora da área da faixa, definir retorno de foco e reservar altura para leitura. **Limite:** reduz a altura disponível para grafos altos; textos extensos exigem expansão deliberada da leitura. Não usar a faixa para tornar obrigatória uma alça de arraste pequena.

### Critério de escolha

| Pergunta | A · Cartografia | B · Ficha | C · Panorama |
|---|---|---|---|
| Encontrar um objeto e seguir suas relações | Melhor aderência à tarefa principal observada | Mapa passa a contexto | Boa largura, menor altura |
| Ler afirmação e fonte longa | Leitor precisa expansão contextual | Melhor área de leitura | Faixa precisa expansão contextual |
| Custo de ruptura da experiência R1 | Menor, preserva o modelo | Maior, muda o centro de gravidade | Intermediário, muda a posição do leitor |
| Risco de mock enganoso | Encolher objetos para caber | Inventar conteúdo editorial | Esconder excesso de scroll |
| Hipótese recomendada | **Desenvolver primeiro** | Comparação estratégica | Alternativa para topologias horizontais |

Esses julgamentos são adequação às tarefas e ao estado observado, não notas universais de beleza. Comparar as três com o mesmo tema, viewport e conteúdo. Uma versão escura elegante contra uma clara mal diagramada não seria comparação justa.

**Cena comum escolhida para os estudos visuais R2:** `atlas.tsx` em leitura, com sua finalidade declarada existente no cenário sintético, sem prévia ativa. É uma cena ilustrativa proposta; não é um antes/depois equivalente a E21. Ela não exercita finalidade ausente, prévia A/alvo B, histórico de fonte ou continuidade de teclado. Esses estados precisam de contrato e revisão específicos. Usar a finalidade existente de `atlas.tsx` é legítimo; transferi-la para outro arquivo sem fonte seria inventar conteúdo.

## 7. Estados que precisam receber acabamento de verdade

| Estado | Resultado visual exigido |
|---|---|
| Repouso | Objetos e nomes têm precedência sobre ferramentas e grade |
| Hover | Borda/sombra respondem sem deslocamento ou novo ruído |
| Foco | Visível e diferente da seleção; não fica sob leitor ou rodapé |
| Seleção + foco | Ambos permanecem compreensíveis; seleção não apaga o teclado |
| Finalidade ausente | Ausência curta e honesta no leitor; ação de investigar disponível |
| Fonte indisponível ou antiga | Estado específico, com identidade da fonte preservada |
| Cobertura parcial | Limite visível junto à interpretação das relações |
| Carregamento | Não mostrar vazio como resultado final; não trocar toda a geometria desnecessariamente |
| Erro recuperável | Mensagem local, ação concreta e objeto ainda identificável |
| Prévia A, alvo B | Ambos nomeados; ação deixa explícito qual deles utiliza |
| Conteúdo longo | Quebra, disclosure ou expansão previsíveis; nenhum texto essencial inacessível |
| 390 px / ampliação | Uma superfície de leitura e retorno à origem, com foco restaurado |

Não é aceitável aprovar só o estado repousado em 1440 px. A barra de qualidade inclui nomes longos em português, caminhos completos, ausência de finalidade, quatro dimensões de evidência com valores diferentes, seleção com teclado, último item do leitor e mudança de alvo com prévia aberta.

## 8. O que um mock bonito pode esconder

1. **Escala enganosa:** um desenho mostra nomes em 16 px, mas a implementação transforma tudo para 65%.
2. **Conteúdo inventado:** finalidade, proprietário, prova e relações foram criados só para preencher cartões.
3. **Cobertura omitida:** quatro nós aparecem como o repositório inteiro sem indicar que há um recorte.
4. **Identidades fundidas:** alvo, objeto lido e prévia viram um único título aparentemente simples.
5. **Confiança falsa:** fonte atualizada ou responsabilidade declarada aparece como autorização ou prova.
6. **Reenquadramento escondido:** duas imagens bonitas não mostram que abrir o leitor move todos os objetos.
7. **Semântica da Lista perdida:** uma coluna de miniaturas recebe o nome “Lista” sem melhorar leitura.
8. **Retorno não projetado:** fato, fonte e responsabilidades abrem bem, mas voltar perde posição, consulta ou foco.
9. **Acabamento só no cenário curto:** títulos ingleses curtos substituem os nomes e caminhos reais em português.
10. **Controles inalcançáveis:** footer, painel ou nó cobrem o foco, e a imagem estática não revela isso.
11. **Materialidade incompatível:** imagem usa halos, textura ou reflexos inexistentes nos tokens e impossíveis de manter em ambos os temas.
12. **Três conceitos viram três modos:** a exploração visual aumenta complexidade do produto em vez de orientar uma decisão.

Imagem gerada é instrumento de comparação da direção de arte. Não é captura do produto, esquema confiável de dependências, teste de acessibilidade, validação do estado ou promessa de implementação.

## 9. Critérios de aprovação da próxima etapa

**Composição:** o objeto principal e a leitura atual devem ser identificáveis sem percorrer todas as barras. O espaço livre precisa ajudar orientação ou leitura; não justificar nomes microscópicos. A definição de sucesso será observada em tarefas, sem inventar agora uma meta de segundos.

**Forma:** alinhamentos, contornos, raios e espaçamentos permanecem coerentes entre mapa, lista, leitor e fonte. Há uma peça principal e apoios mais quietos. A densidade varia por função, não por acidente.

**Material:** a peça parece sólida nos dois temas usando tokens; texto e bordas essenciais continuam legíveis sobre o fundo real. Comparar no tamanho final e em diferentes escalas de dispositivo, não apenas ampliar a imagem para revisar.

**Comportamento:** foco, seleção, leitura, alvo e prévia mantêm suas identidades. A interface não ganha beleza eliminando estados difíceis. Abrir, retornar, redimensionar, ampliar e ler o último item devem ser demonstrados em implementação posterior.

**Honestidade:** dados ausentes, cobertura parcial e fonte histórica permanecem explícitos. Nenhuma preferência visual converte incerteza em certeza.

O avanço proposto é concreto: objetos maiores e melhores, leitor com composição editorial, profundidade controlada, controles organizados e informação verdadeira com hierarquia. Isso dá ao Atlas uma presença própria sem transformá-lo num dashboard genérico nem trocar seus contratos por uma imagem atraente.
