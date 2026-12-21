# Atlas — revisão de simplicidade e reversibilidade

**Perspectiva:** mantenedor experiente investigando uma mudança sob pressão. **Método:** parecer especializado de agente, com oito PNGs atuais inspecionados pessoalmente e leitura das propostas de primeiro contato, navegação e acabamento. Não houve participante humano, tarefa cronometrada, execução local do produto, teste, alteração do produto ou medição nova de desempenho.

Fonte do produto: `4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`. As oito imagens e seus hashes estão em [review.json](review.json). As capturas pertencem aos runs [47545637532](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47545637532) e [47546185469](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47546185469). Esta revisão não transforma a conclusão desses runs em aceite de usabilidade.

## Decisão principal

Adotar **uma leitura de objeto coerente**, com a mesma ativação em Mapa, Lista e busca, e fazer sua composição responder ao espaço disponível. No desktop ela é o painel existente; em largura estreita ela ocupa a área principal, com **Voltar ao mapa**. Não acrescentar uma folha compacta com estados de expansão, outra barra de seleção ou três novos modos de zoom nesta etapa.

Essa escolha reduz o número de contratos que uma pessoa precisa lembrar. Seu custo deve ser assumido: no celular, ativar um objeto sai temporariamente da topologia. A resposta a esse custo é retorno imediato ao mesmo ponto e navegação clara, não manter uma porção de mapa coberta atrás de uma leitura curta que exigirá mais um toque para funcionar.

## 1. Clique para ler: aceito com condições

As imagens E01 e E02 mostram a distinção atual: selecionar destaca um objeto; inspecionar abre a leitura. O primeiro estado conserva área para relações, mas entrega pouca informação adicional. O painel entrega finalidade, responsabilidade e fontes. A unificação proposta faz sentido para quem precisa chegar a uma resposta.

O risco para o mantenedor é transformar cada tentativa de examinar uma relação em movimento de câmera e reinício do leitor. As condições de aceite devem ser explícitas:

- Clique, Enter e Espaço ativam a leitura do objeto. Setas movem o foco entre objetos sem ativar leitura, entrar em pasta ou mudar alvo; foco e seleção permanecem visivelmente diferentes.
- Um objeto já aberto não reinicia sua aba, rolagem nem câmera quando é ativado novamente. Ao mudar de objeto, o leitor identifica imediatamente o novo objeto e começa sua leitura de maneira previsível.
- Abrir ou trocar o painel conserva a escala e as coordenadas do mundo. Se a abertura encobrir a seleção, pode ocorrer apenas o pan necessário para revelá-la; não um novo ajuste de todo o grafo.
- A câmera que prevalece é a última que a pessoa deliberadamente usou. Fechar um painel não desfaz um pan ou zoom realizado durante a leitura no desktop.
- Recolher devolve espaço para explorar. Ativar novamente um objeto reabre sua leitura. Não criar uma preferência oculta em que o mesmo clique ora abre, ora apenas seleciona porque um painel foi fechado em outro momento.
- Entrar em pasta continua em **Explorar conteúdo**, com rótulo e alvo claros. Um duplo clique pode ser um acelerador opcional, mas o primeiro clique não deve disparar uma cadeia de foco/reflow que torne o segundo imprevisível.

**Tradeoff:** o clique fica otimizado para investigação, e não apenas para seleção topológica. Validar a navegação por foco, as relações e o recolhimento no percurso do mantenedor é parte da mudança; a preferência do agente iniciante, sozinha, não resolve esse custo.

## 2. Mobile: uma superfície de leitura, sem uma terceira apresentação

E03 mostra o mapa estreito com parte dos objetos fora da tela; E04 mostra a leitura cobrindo quase toda a área. Os dados do caso 06 confirmam que **Mostrar seleção** ainda recebe foco atrás dessa leitura. O problema não será resolvido apenas diminuindo o painel.

A decisão recomendada é usar o mesmo conteúdo de objeto em uma superfície principal de leitura quando mapa e leitor não couberem lado a lado. O primeiro bloco contém nome, caminho que desambigue, finalidade e a próxima ação pertinente. **Voltar ao mapa** é visível. O mapa encoberto fica fora da navegação por teclado. O retorno restaura objeto, foco e câmera armazenados, sem nova busca nem novo enquadramento.

É uma adaptação da mesma rota e leitura, não uma nova área do produto. Se a implementação for uma troca de superfície principal, não atribuir comportamento de diálogo modal que ela não possui. Se for um overlay modal de fato, sua semântica, foco e fundo inerte precisam corresponder a isso. A alternativa escolhida deve ser única no contrato final.

Não lançar simultaneamente resumo compacto, folha expansível e leitura completa. Esse conjunto cria mais transições, disputa com gestos de pan e acrescenta a pergunta “onde estou lendo agora?”. O resumo compacto pode ser uma experiência futura, se uma tarefa demonstrar benefício real.

## 3. Zoom: corrigir leitura antes de construir um sistema de modos

As capturas E02 e E08 mantêm bastante área de canvas enquanto os cartões aparecem pequenos. O tamanho de leitura não pode ser consequência residual de fazer todos os objetos caberem. Ao mesmo tempo, um esquema completo de Leitura / Navegação / Visão estrutural pode acrescentar regras e estados que ainda não foram demonstrados necessários.

Primeiro incremento recomendado:

1. Manter as ações no leitor e nos controles não transformados, removendo a repetição de microbotões no cartão.
2. Iniciar a câmera em escala compatível com os limiares de texto definidos no estudo. Se nem todo o grafo couber, permitir pan e informar a cobertura de maneira honesta.
3. Conservar **Ajustar mapa à tela** como operação explícita. Quando ela produzir uma visão de conjunto, oferecer **Voltar à leitura** no grupo de zoom já existente; não criar outro seletor permanente.
4. Não alterar a preferência de detalhes armazenada. Não reconstruir o layout ao variar a câmera. Não adicionar clustering, rótulos inversamente escalados em massa ou outro motor antes de validar a leitura básica.

A hipótese de zoom semântico pode permanecer no plano como evolução. Não deve virar dependência da correção dos botões pequenos, da escala inicial ou da câmera que encolhe ao abrir o painel.

## 4. Lista precisa sustentar a promessa de alternativa legível

E07, em 1024 px, mostra a vista Lista usando uma coluna estreita de cartões à esquerda, uma grande região intermediária sem informação e um leitor à direita. A seção de consumidores já chega cortada pela área visível. Isso descreve a composição capturada; não é uma alegação de perda de dados ou falha universal de overflow.

Não apresentar a Lista atual como solução automática para a dificuldade do mapa. A alternativa precisa facilitar varredura: um objeto por linha, nome e caminho que desambigue, propósito curto quando disponível, tipo e estado em segundo plano. Cada linha ativa a mesma leitura. Relações ficam em um grupo identificado, sem competir com a lista de objetos do escopo. Em largura estreita, nome e caminho podem ocupar duas linhas; não é necessário transformar a vista em uma tabela extensa com colunas minúsculas.

**Tradeoff:** a Lista passa a priorizar comparação textual e navegação previsível. A topologia permanece responsabilidade do Mapa. Esta melhoria cabe no mesmo pacote de consistência da inspeção; não exige uma nova seção Atlas.

## 5. Prévia e retorno: nomear identidades, preservar uma operação

E05 e E06 comprovam a situação alvo B / prévia A. A prévia preserva A, mas o botão ao lado de B não o anuncia. A menor correção útil é **Continuar prévia de atlas-route.ts**. **Preparar contexto de atlas.tsx** deve ser uma intenção separada e passar pelo fluxo existente de substituição/descarte quando necessário.

Não criar bandeja de múltiplos rascunhos, gerenciamento de sessões ou troca automática de leitura para resolver esse rótulo. A leitura registrada, o destinatário, a operação admitida e o recibo continuam ligados à prévia original. Fechar a prévia não a descarta; mudar de objeto não a retargeta.

O retorno entre evidências também precisa de precisão: **Voltar à afirmação** retorna ao fato e à leitura de origem; **Voltar ao objeto** retorna à leitura do objeto; fechar a camada retorna ao workspace pertinente. Não usar `history.back()` como substituto genérico. Um deep link sem origem requer destino de recuperação explícito. Uma referência histórica indisponível mantém sua identidade e oferece leitura atual como uma ação distinta.

## Cinco cenários adversariais para aceitar a implementação

| Cenário | Ação | Evidência necessária para aceite |
| --- | --- | --- |
| A1 — investigação rápida em 1024 px | Abrir A, mover foco por cinco objetos, ativar B, reativar B, recolher e reabrir | Setas não abrem objetos; Enter/Espaço/clique coincidem. Escala não diminui ao abrir. Reativação não reinicia aba/rolagem. Nenhuma mudança de alvo ou preparação. |
| A2 — retorno no celular | Em 390 px, pan até B; abrir B, fato, fonte; voltar por cada nível e ao mapa | Uma superfície de leitura, nenhuma parada de foco atrás dela, caminho e identidade persistentes. Retorno ao mapa restaura câmera e foco; fonte atual não substitui leitura registrada. |
| A3 — visão de grafo denso | Ajustar o grafo inteiro à tela; usar busca, teclado e Voltar à leitura | Não há microações essenciais reduzidas com o mundo. O retorno recupera escala útil sem alterar preferência de detalhes, coordenadas ou objeto. Busca/Lista continuam legíveis. |
| A4 — preparação interrompida | Preparar A, inspecionar B, escolher B como próximo alvo, retomar A, tentar iniciar B | Antes de abrir, a ação nomeia A. A conserva leitura e destinatário. B não é preparado ou entregue automaticamente; substituição é explícita e mantém as regras de operação/recibo. |
| A5 — nomes repetidos e origem ausente | Abrir dois index.ts em diretórios diferentes via Lista/busca e um deep link histórico sem origem | Caminho distingue objetos sem hover. Voltar tem destino anunciado. Referência indisponível, zero resultados e erro são diferentes; uma nova leitura não se apresenta como a antiga. |

Esses cenários são critérios propostos, não testes executados nesta revisão. A1–A5 podem ser avaliados por agentes e capturas novas conforme o método autorizado. Pesquisa humana posterior é opcional; não deve ser criada como bloqueio novo.

## Priorização mínima

Corrigir destinos de comandos, foco encoberto e nome da prévia primeiro. Em seguida, entregar ativação coerente, câmera que não encolhe a leitura, composição estreita única e Lista legível como um incremento de investigação. Completar o retorno entre evidências e a busca com recuperação. Ajustes de contraste e microtipografia acompanham esse trabalho. Novos modos de zoom, arranjo automático adicional e gerenciamento de rascunhos ficam fora da primeira entrega.

## Limites e objeções preservadas

Os PNGs mostram estados, não duração, facilidade subjetiva ou comportamento completo do Desktop instalado. Os pareceres anteriores fornecem análise de fonte e manifestos; não executei seus cenários interativos novamente. A preferência por uma superfície móvel única é uma decisão de simplicidade, ainda sujeita ao uso real. A escolha clique→leitura é coerente, mas seu custo para exploração topológica precisa ser verificado. Não há nota de usabilidade, conformidade de acessibilidade, melhora percentual, meta de 240 segundos ou aceite do usuário nesta revisão.
