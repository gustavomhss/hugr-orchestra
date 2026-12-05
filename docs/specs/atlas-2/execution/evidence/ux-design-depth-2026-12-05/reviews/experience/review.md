# Atlas R2 — experiência, continuidade e exigência visual

**Parecer:** aprofundamento crítico do estudo R1. **Data:** 5 de dezembro de 2026. **Perspectiva:** uma pessoa que precisa compreender código, tomar uma decisão e deixar um contexto verificável para outra pessoa ou agente.

## Conclusão

O R1 corrigiu problemas reais, mas sua unidade principal ainda é a interação com um objeto. A próxima versão precisa sustentar **uma investigação completa**: a pessoa sabe qual pergunta está tentando responder, reconhece o alcance da resposta, consulta uma evidência e volta sem reconstruir seu trabalho. Uma leitura consistente e uma câmera estável são condições necessárias; não demonstram, sozinhas, que o Atlas ajuda a entender um sistema.

A direção recomendada conserva a navegação e os leitores existentes. A mudança de régua está em três contratos: **continuidade da pergunta**, **continuidade da identidade da evidência** e **continuidade do ponto de trabalho**. Esses contratos orientam composição, hierarquia e acabamento. Não precisam virar três novos controles ou uma nova estrutura de modos.

Beleza será julgada pela clareza que sobrevive a conteúdo incompleto, nomes difíceis, leitura longa e resultados parciais. Um exemplo com finalidade curta e todos os dados disponíveis é apenas uma das provas necessárias.

## 1. Evidência e limites

Esta revisão leu o estudo, o plano, os pareceres de navegação e simplicidade do R1 e os arquivos de produto fixados no commit [`4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`](https://github.com/gustavomhss/hugr-orchestra/commit/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29). O R1 foi incorporado como documentação; esta análise continua avaliando a mesma fonte de produto. Não houve execução local de produto, teste, navegador, medição de tarefa ou alteração do produto.

Foram examinados pessoalmente sete PNGs originais já aceitos no R1: E02, E08, E11, E12, E14, E15 e E22. Eles pertencem aos runs [47545637532](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47545637532) e [47546185469](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47546185469), reutilizados como baseline deste aprofundamento. Não são capturas novas. O JSON adjacente registra os arquivos e hashes. E02 é o corpus nativo indexado isolado; as demais cenas usam cenários sintéticos identificados. Uma imagem demonstra a composição daquele estado, não a velocidade de uma tarefa, a completude do corpus ou a experiência inteira.

### O que a baseline torna concreto

| Evidência | Observação delimitada | Consequência para o desenho |
| --- | --- | --- |
| E02 — mapa nativo, 1440 claro | A maior parte dos cartões mostra nome e tipo; a finalidade aparece em um objeto. Relações ocupam uma grande área acima dos cartões. | O desenho deve funcionar com finalidade ausente. Nomes e linhas não constituem, por si, uma explicação arquitetural. |
| E08 — Lista e leitor, 1024 | Cartões ficam numa coluna estreita, com área central vazia. O bloco de alvo vem antes da finalidade; conteúdo seguinte já ultrapassa a área visível. | Lista precisa de composição para comparação textual. A preparação não deve preceder a resposta de leitura em toda tarefa. |
| E11 — afirmação, 1440 | A afirmação e os estados de confiança aparecem antes da âncora. A informação de fonte exige continuação da leitura. | Aproximar a ação de examinar evidência da afirmação, preservando as distinções de confiança. |
| E12 — referência, 1440 | A referência registrada e o arquivo atual aparecem diferenciados; o leitor é mais largo que o painel de objeto. | Preservar a distinção temporal. Consistência não exige dar a código e resumos a mesma largura. |
| E14/E15 — alvo B e prévia A, 1024 | A ação global diz apenas “Reabrir prévia”; aberta, a prévia identifica A e o destinatário. “Contexto a entregar” está recolhido no estado capturado. | Nomear o destino antes do clique e tornar a revisão do conteúdo efetivo uma etapa clara. |
| E22 — leitura estreita, 390 escuro | A leitura cobre quase todo o canvas; finalidade ausente e responsabilidades consomem a maior parte visível. | A superfície estreita deve assumir a leitura como tarefa principal e oferecer retorno explícito. |

## 2. Três tarefas, três perguntas orientadoras

### T1 — Entender uma área desconhecida

**Pergunta de entrada:** “O que existe aqui, por onde começo e como esta área se relaciona com o restante?” A pessoa pode chegar pela Biblioteca, um link de objeto, a busca ou o mapa. Não exigir uma visita prévia à Visão geral.

**Sequência útil:** reconhecer escopo e leitura → localizar um objeto promissor → ler o que se sabe → seguir uma relação ou explorar o conteúdo → retornar ao mesmo ponto. O mapa oferece estrutura; a Lista oferece varredura textual; o leitor oferece significado e proveniência. Trocar de representação preserva a mesma investigação.

O primeiro bloco precisa dizer qual área está aberta, se os objetos pertencem a ela ou atravessam sua fronteira e qual informação está disponível. Uma finalidade existente pode contextualizar a área. Quando ela não existe, usar uma ausência concisa e uma ação concreta para examinar a fonte. Não gerar uma explicação arquitetural a partir de nomes de arquivos nem preencher o espaço com uma frase que pareça documentada.

No leitor de objeto, a ordem recomendada é: nome e trecho de caminho suficiente para distinguir → finalidade ou ausência → fonte que permite aprofundar → relações relevantes → responsabilidades e demais registros. A ordem não é um dogma: uma entrada explícita por Responsabilidades leva diretamente à informação correspondente. Uma visita ao objeto pela busca não deve começar por “usar como alvo”.

**Condição de conclusão:** a pessoa consegue apontar um objeto de interesse, explicar de onde veio seu entendimento e continuar ou voltar sem repetir a busca. A interface não promete que ela compreendeu toda a arquitetura.

**Caso difícil:** cinco `index.ts`, quase nenhuma finalidade e objetos externos. O caminho distintivo deve estar visível; “externo ao escopo” deve acompanhar o objeto pertinente; ausência de descrição não pode criar cinco cartões altos quase vazios. A Lista pode usar duas linhas sem inventar colunas que só aparecem em conteúdo ideal.

### T2 — Investigar uma mudança e suas dependências

Há duas perguntas diferentes: **“Quem depende de X nesta leitura?”** e **“O que mudou entre base e head?”** Elas podem fazer parte da mesma investigação, mas uma consulta de dependentes não é uma comparação de revisões. O código atual já possui operações diferentes; a composição deve preservar essa diferença. [S7, S8]

Ao partir de X, a ação “Ver dependentes” conduz a uma pergunta identificada por X, direção, escopo e leitura. Quando houver limite de profundidade, paginação ou cobertura parcial, a resposta mostra esse alcance junto de sua conclusão. “Nenhum dependente encontrado nesta leitura” não pode virar “sem impacto”. As relações desenhadas no canvas também representam o conjunto carregado, não uma prova de inexistência fora dele.

Na comparação, base, head e escopo ficam associados ao **resultado executado**. Alterar os campos prepara uma próxima execução; não rebatiza a resposta anterior. Se um resultado permanecer visível durante a edição, uma indicação curta separa “resultado de…” de “parâmetros da próxima comparação”. Nenhum gráfico ou total pode parecer recalculado antes da execução.

**Sequência útil:** identificar X ou revisões → executar pergunta explícita → examinar resultado e limites → abrir um objeto ou evidência do resultado → voltar ao mesmo resultado. O retorno precisa guardar a identidade da execução, não somente os campos atualmente preenchidos.

**Condição de conclusão:** a pessoa identifica os elementos encontrados e os limites da investigação, sem inferir garantia de impacto completo. Preparar uma entrega é uma decisão posterior, com conteúdo efetivo revisado.

**Caso difícil:** a leitura do workspace muda enquanto o resultado antigo está aberto. Manter o resultado vinculado à leitura original, anunciar sua diferença e oferecer uma nova execução explícita. O produto já mantém identidade de execução e distingue resultado histórico; o R2 precisa proteger esse comportamento, não substituí-lo por uma aparência de atualização automática. [S7]

### T3 — Verificar uma afirmação e preparar contexto

**Pergunta de entrada:** “Em que esta afirmação se apoia, e o que outra sessão receberá?” São duas decisões conectadas, mas não equivalentes.

A leitura de afirmação deve começar pela afirmação, seguida de seu estado de prova e da ação de examinar a evidência. Autoridade, atualização da fonte, estado de autoria e prova continuam independentes. Uma aparência discreta pode reduzir o peso gráfico da ficha; não pode colapsar as quatro dimensões num selo “verificado”. A responsabilidade declarada também não concede permissão de escrita. [S5, S6]

Ao abrir a fonte, manter a referência registrada e sua leitura. Se o recurso disponível for o arquivo atual, identificá-lo como atual junto do conteúdo. O retorno “Voltar à afirmação” leva à afirmação e leitura originais, inclusive à posição anterior. A fonte atual não substitui silenciosamente a referência histórica. [S6]

Há uma lacuna relevante do R1: o input atual de preparação de contexto contém `kind`, `scope`, `member` e `expectedManifestId`; não há nesse input seleção explícita da afirmação aberta nem do resultado atualmente examinado. Isso não prova que o conteúdo nunca aparecerá no prompt gerado, mas impede prometer que foi incluído por ter sido lido. O destinatário começa como `backend`, pode ser escolhido antes da prévia e é conservado na restauração. [S9, S10]

**Sequência útil:** ler afirmação → examinar evidência → voltar → escolher alvo para preparar → revisar a prévia efetiva, destinatário, leitura e limitações → usar a operação existente. A interface não deve marcar a investigação anterior como “adicionada ao contexto” sem um vínculo real no produto.

A revisão deve facilitar o acesso ao prompt efetivo, já disponível no painel atual. Título da prévia e destinatário pertencem ao primeiro bloco. Um trecho literal do conteúdo ou uma ação proeminente “Revisar conteúdo” pode dar continuidade; um resumo inventado não. Digests e identificadores completos ficam acessíveis para auditoria sem ocupar a primeira leitura. O status de preparação e as etapas não devem empurrar o objeto da revisão para baixo da dobra em todas as composições. [S10]

**Condição de conclusão:** a pessoa sabe o que foi e o que não foi verificado, reconhece o alvo/destinatário/leitura da prévia e consegue inspecionar o conteúdo que será entregue. Uma prévia pronta para revisão não equivale a conteúdo revisado ou operação concluída.

## 3. Onde o R1 ainda falha ou deixa escolhas abertas

| Decisão do R1 | Lacuna ou custo não resolvido | Decisão proposta no R2 |
| --- | --- | --- |
| Clique, Enter e Espaço abrem a mesma leitura | Se toda ativação enviar foco ao título, cada leitura interrompe a varredura por setas. O código já diferencia foco estreito de inspeção explícita. | Mesmo resultado semântico, foco adequado à composição e à origem. Desktop mantém foco no objeto; leitura estreita recebe foco. |
| “Voltar” preserva o contexto | Não especifica histórico após ativar dez objetos nem distingue retorno local de Browser Back. `onSelect` usa navegação normal, enquanto busca usa replace. | Coalescer trocas de objeto na mesma exploração; manter passos semânticos de evidência. Retorno local usa origem explícita. É mudança proposta, ainda não implementada. |
| Finalidade primeiro | O corpus nativo não oferece finalidade para grande parte dos objetos. A hierarquia pode transformar ausência em protagonista. | Ausência curta e neutra; caminho, relações e fonte sustentam a leitura. Não inventar significado para preencher cartões. |
| Mapa e Lista compartilham leitura | Mesma leitura não justifica a mesma geometria. A Lista atual não oferece varredura textual. | Lista usa linhas e largura útil; Mapa mantém topologia. Estado e identidade são compartilhados, composição não. |
| Uma superfície estreita | Ainda permite implementar overlay, página ou diálogo com contratos incompatíveis. | Escolher substituição da área principal neste incremento; shell permanece disponível e o explorador anterior fica fora da navegação. |
| Câmera não encolhe ao abrir | Falta separar “revelar seleção”, “enquadrar conjunto” e “restaurar ponto de trabalho”. | Pan mínimo para revelar; fit apenas explícito; retorno respeita última câmera deliberada. |
| Preparar após investigar | Proximidade narrativa pode sugerir que a investigação foi incluída no prompt. | Prévia ancorada no conteúdo efetivo. Inclusão explícita de afirmações/resultados seria evolução de produto própria. |
| Reabrir A ao lado do alvo B recebe rótulo correto | Corrige ambiguidade, mas ainda pode deixar duas ações equivalentes disputando toda tela. | Ação primária conforme a tarefa. Continuação de A tem nome e status; preparar B permanece explícito sem parecer retarget de A. |
| Escopo, leitura e alvo são independentes | `enterScope` conserva o alvo apenas se `prepare` existir; antes disso, escreve o novo escopo como alvo, mesmo após uma escolha explícita. | Distinguir alvo padrão da área e alvo escolhido pela pessoa; entrar numa pasta não sobrescreve a escolha explícita. Achado de código, sem nova captura. |

## 4. Modelo de estado: identidades distintas, aparência contida

Esta tabela descreve contratos semânticos; não exige criar um store paralelo ou exibir todos os campos na tela.

| Identidade | Fonte de verdade | O que pode mudar sem alterá-la |
| --- | --- | --- |
| Lugar de exploração | Projeto, escopo e leitura do workspace | Foco, câmera, leitor, representação |
| Objeto lido | ID completo do objeto + leitura que o sustenta | Foco em outro nó, alvo da preparação |
| Foco de teclado | Elemento ativo e âncora de restauração | Objeto lido permanece o mesmo até ativação |
| Relação lida | ID, origem, destino, tipo e leitura | Realce visual não muda direção nem identidade |
| Afirmação/fonte | Chave/referência + manifest/revisão originais | Leitura opcional do arquivo atual é um conteúdo adicional identificado |
| Pergunta em edição | Modo, escopo, texto, revisões/profundidade conforme operação | Resultado anterior continua com sua identidade executada |
| Resposta executada | Execution/comparison/saved ID + parâmetros executados + leitura | Editar formulário não altera a resposta |
| Próximo alvo | ID explicitamente escolhido | Objeto inspecionado e prévia existente |
| Prévia/operação | Input efetivo, destinatário, manifest, digest, operação/recibo | Fechar painel ou explorar B não retargeta A |
| Ponto de trabalho | Representação, filtro, página, scroll/câmera e âncora de foco por contexto | Leitor pode abrir sem destruir esse ponto |

O foco deve ter uma aparência distinta do objeto lido. Um contorno de foco não pode parecer mudança de alvo. O alvo não precisa ganhar uma terceira moldura permanente em cada cartão: a confirmação textual no lugar da ação é suficiente quando a tarefa exige distingui-lo.

**Alvo padrão e alvo escolhido:** sem uma escolha explícita, a ação pode preparar a área atual e nomeá-la claramente. Depois de “Usar como alvo”, essa escolha persiste ao entrar em outro escopo, mesmo antes de existir uma prévia. Voltar a usar a área atual exige uma ação explícita no seletor existente. A prévia pronta conserva seu próprio alvo em ambos os casos. O código atual usa a existência de `prepare` como condição de preservação; a proposta precisa conservar a intenção da pessoa, não apenas a presença de um rascunho. [S1]

### Contrato exato de ativação e composição

| Ação e origem | Leitura/dados | Foco | Câmera/rolagem |
| --- | --- | --- | --- |
| Clique/Enter/Espaço no objeto em Mapa, Lista ou busca; composição ampla | Abre/atualiza leitor do objeto; não entra no escopo nem muda alvo | Permanece no objeto acionado. Uma entrada explícita ao leitor e a ordem de Tab permitem alcançá-lo sem percorrer todos os nós | Preserva escala e posições. Revela o objeto com pan mínimo somente se encoberto |
| Mesma ação; composição estreita | Mesma identidade/conteúdo em área principal exclusiva de leitura | Título do leitor; explorador anterior oculto/inert e fora da árvore acessível | Ponto anterior armazenado; não refaz fit atrás do leitor |
| Setas no conjunto de objetos | Move foco; não troca leitor, alvo ou escopo | Novo objeto focalizado; anúncio conciso de sua identidade | Revelação mínima do foco, sem autoativação |
| Reativar objeto já lido | Mantém identidade, aba e conteúdo | Mantém foco da ação; não o rouba após resposta assíncrona | Preserva scroll do leitor e câmera |
| Ativar B quando A está aberto | Cabeçalho e conteúdo mudam juntos para B; se necessário, loading identificado como B | Política ampla/estreita acima | Scroll do novo objeto começa no bloco principal; ao voltar a A por retorno preservado, restaura seu ponto |
| “Explorar conteúdo” de diretório | Entra no escopo indicado, fecha leitura de objeto incompatível | Cabeçalho do novo escopo; primeiro nó não é ativado automaticamente | Recupera ponto desse contexto se existente; caso contrário, enquadramento inicial legível |
| Ativar relação | Lê relação e seus endpoints, sem rebatizar escopo ou alvo | Teclado chega ao leitor explicitamente; ponteiro amplo conserva a possibilidade de continuar explorando | Revela endpoints se couberem sem encolher; se não, oferece enquadramento explícito |
| Abrir afirmação/fonte a partir de leitura | Nova camada semântica conserva identidade da origem | Título da nova leitura, porque houve intenção explícita de entrar no detalhe | Preserva ponto do pai e usa largura apropriada ao conteúdo |
| Voltar de fonte | Reconstitui afirmação/objeto de origem e sua leitura exata | Acionador original se disponível; fallback no título do pai | Restaura posição do pai; não retorna genericamente ao canvas |
| Voltar/fechar leitor principal | Retorna ao explorador pertinente | Último objeto acionado nesse explorador; fallback no título se saiu do conjunto | Restaura ponto compatível; última câmera deliberada prevalece |

O custo da política ampla é exigir uma ação de entrada no leitor para quem deseja começar a percorrê-lo pelo teclado. A ordem de foco precisa oferecer essa entrada ao sair do conjunto de objetos, antes de todos os demais nós; a implementação não passa no critério se depender apenas de conhecer um atalho. O `I` já existente no Mapa pode continuar como acelerador explícito para entrar na leitura, com ajuda local e sem capturar digitação em campos. Hoje a ativação por teclado da Lista já envia foco ao inspetor; mantê-lo no objeto, como proposto aqui, é uma mudança deliberada e precisa ser verificada como tal. [S2, S3]

**Toque:** o tap tem a mesma intenção da ativação principal. Um arraste concluído do canvas não pode produzir uma leitura por um clique residual. A ação de entrar em conteúdo continua visível; duplo clique/tap não é o único caminho. **Escape:** encerra primeiro a camada transitória mais próxima, como menu; depois o leitor ativo. Não apaga busca, não descarta prévia e não atravessa vários níveis de uma vez.

**Mudança de largura durante uma leitura:** a identidade, aba e scroll permanecem. Se o foco estava no leitor, permanece nele. Se estava no explorador que será ocultado, passa ao título do leitor. Ao ampliar novamente, não salta espontaneamente para o canvas. O breakpoint responde ao espaço útil de composição, não a uma suposição de dispositivo.

### Histórico e retorno: uma proposta deliberada

O código atual usa `replace` para a edição de filtro e navegação normal para seleção de objeto/apresentação. Expandir click→leitor sem resolver essa política pode acrescentar muitas entradas de histórico. [S2, S3]

Proposta para o próximo incremento:

1. A primeira ativação de leitura a partir da exploração cria um passo de histórico. Trocas A→B→C no mesmo leitor e explorador substituem esse passo; a âncora de retorno passa a ser o último objeto acionado. A pessoa pode varrer objetos sem dez Back para sair da leitura.
2. Seguir uma evidência, entrar em escopo ou abrir uma consulta/comparação cria um passo semântico. Fonte e afirmação conservam o pai; não se coalescem com a varredura de objetos.
3. Digitar filtro, mover câmera/foco, trocar detalhe e alternar Mapa/Lista atualizam apresentação/ponto de trabalho sem acrescentar um passo semântico. A representação escolhida mais recentemente é a que permanece ao fechar a leitura naquele explorador.
4. Retorno local usa o destino anunciado, não `history.back()` incondicional. Browser Back/Forward percorrem os passos reais definidos acima; não são usados para reconstruir identidade ausente.
5. Deep link sem origem oferece destino verdadeiro: “Abrir área de X”, por exemplo. Não exibe “Voltar à afirmação” sem conhecer a afirmação. Uma execução expirada informa indisponibilidade e permite executar de novo; não apresenta a nova execução como restauração da antiga.

O custo da coalescência é perder Back individual para cada objeto varrido. A vantagem é tornar Back coerente com etapas de investigação. Este é um contrato proposto, não um defeito já medido no uso humano nem uma implementação pronta. Deve receber verificação dedicada de Back/Forward e retorno local antes de aceite. Não requer uma nova interface de histórico nem um gerenciador de rascunhos.

## 5. Composição progressiva orientada à decisão

“Mais sofisticado” não significa mostrar menos verdade. Significa distribuir atenção conforme a pergunta e conservar detalhes acessíveis.

| Situação | Primeiro bloco | Aprofundamento | Ação pertinente |
| --- | --- | --- | --- |
| Explorar área | Escopo, propósito disponível, fronteira/cobertura | Objetos e relações; leitura do selecionado | Ler, explorar conteúdo, buscar |
| Ler objeto | Nome, caminho distintivo, significado disponível | Fonte, relações, responsabilidades e registros | Examinar fonte ou seguir relação |
| Investigar dependentes | Pergunta + X + resultado executado | Objetos encontrados, direção e limites | Abrir objeto, refazer com alcance explícito |
| Comparar revisões | Resultado de base→head no escopo | Diferenças e evidências | Examinar mudança; executar novos parâmetros |
| Verificar afirmação | Afirmação, prova e acesso à evidência | Autoridade/autoria/atualização, âncora e proveniência | Examinar evidência, voltar à afirmação |
| Revisar prévia | Alvo, destinatário, leitura e conteúdo efetivo | Limitações e identidades da operação | Revisar/validar/entregar conforme estado real |

O leitor de código pode ganhar largura; o mapa pode ceder área quando a tarefa virou leitura de fonte. O que não pode acontecer é esse ajuste recriar o grafo ou destruir a câmera preservada. Dentro de uma composição, sombras, contornos, cores e espaços devem distinguir planos de trabalho — navegação, conteúdo e detalhe — sem dar peso idêntico a todos os blocos.

A ação global “Preparar contexto” pode permanecer encontrável, mas sua ênfase deve responder à tarefa. Na exploração, ela não precisa ter mais peso que o objeto e sua finalidade. Na revisão da prévia, o conteúdo e a ação de revisão passam ao centro. Essa é uma decisão de hierarquia, não remoção de capacidade.

## 6. Critérios de qualidade e cenários adversariais

Os critérios abaixo são propostas de aceite observável. Não foram executados nesta revisão e não se transformam em nota de usabilidade, percentuais de melhora ou conformidade geral.

| ID | Cenário | Evidência necessária para aceitar |
| --- | --- | --- |
| X01 | Em 1024, abrir A, mover foco por cinco objetos e ativar B | Setas mantêm A lido; foco permanece visível; ativar B muda título e conteúdo juntos, sem roubar a varredura ampla nem reduzir escala |
| X02 | Reativar B após rolar sua aba Fontes | Aba e scroll permanecem; não há nova animação de entrada, requisição perceptível ou fit desnecessário |
| X03 | Abrir A→B→C, depois Back/Forward | Um passo de varredura, retorno ao explorador e restauração coerentes com o contrato; passos de evidência não desaparecem |
| X04 | Em 390, objeto→afirmação→fonte→retornos | Nenhum foco no canvas oculto; cada retorno nomeia seu pai e restaura a leitura/posição original |
| X05 | A leitura muda enquanto uma consulta antiga permanece aberta | Resultado mantém seu manifest e parâmetros; campo editado não muda legenda/números; nova execução recebe identidade própria |
| X06 | Nomes repetidos e ausência de finalidade | Objetos distinguíveis sem hover; ausência não domina a tela; fonte e próxima ação continuam identificáveis |
| X07 | Dependentes vazios em leitura parcial | Texto limita a conclusão ao alcance; nenhuma formulação “sem impacto” ou selo de segurança indevido |
| X08 | Escopo filtrado sem resultado | Busca anuncia o escopo antes e depois; ampliar alcance é ação explícita; limpar/restaurar busca recupera o ponto de trabalho |
| X09 | Prévia de A, alvo B, objeto C aberto | As três identidades são reconhecíveis onde influem; continuar A e preparar B não se confundem; C não entra na prévia por associação |
| X10 | Fonte histórica indisponível e arquivo atual disponível | Identidade antiga permanece; arquivo atual é nomeado junto do conteúdo; voltar conserva a afirmação original |
| X11 | Ajustar grafo denso; abrir leitura; pan deliberado; fechar | Fit explícito pode produzir visão de conjunto; abrir não encolhe; fechar preserva o pan deliberado e oferece recuperação da escala de leitura |
| X12 | Resultado/preview chega depois que a pessoa mudou de objeto ou workspace | Resposta tardia não substitui B por A, não altera alvo e não rouba foco; recuperação/erro continuam ligados à operação correta |
| X13 | Objeto sai do conjunto por filtro, página ou nova leitura | Não há foco em nó removido; fallback é significativo e visível; a UI explica a indisponibilidade sem substituir identidade silenciosamente |
| X14 | Redimensionar amplo→estreito→amplo com leitor rolado | Conteúdo e posição preservados; foco não fica atrás da leitura nem salta ao mapa ao ampliar |
| X15 | Preparar após ler uma afirmação específica | Prévia permite examinar o prompt efetivo; a UI não afirma inclusão automática da afirmação sem vínculo real no input/payload |
| X16 | Deep link de objeto/fonte/execução sem memória local | Destino de recuperação verdadeiro; nenhuma origem inventada; nova execução/releitura explicitamente diferente da indisponível |
| X17 | Escolher alvo A, entrar no escopo B antes de criar prévia; repetir sem alvo escolhido | A escolha explícita A permanece; o alvo padrão pode acompanhar B quando não houve escolha. O texto da ação anuncia o alvo efetivo antes de preparar |

Além dos estados, o acabamento precisa sobreviver ao conteúdo adversarial: caminhos longos têm quebra previsível; títulos permanecem completos ou desambiguados; ações não são reduzidas pela escala do canvas; a diferença entre foco, seleção, erro e aviso não depende apenas de cor; loading e ausência são desenhados com a mesma disciplina da tela preenchida. Limiares tipográficos, contraste e alvos devem seguir a especificação transversal do R2 e ser verificados na renderização real, não estimados a partir de um mock gerado.

## 7. Perguntas duras para julgar os três estudos visuais

Os três conceitos usam uma cena comum proposta: `atlas.tsx` aberto, finalidade existente e nenhuma prévia ativa. A imagem de referência é material de baseline, não um before/after equivalente. A comparação pode julgar orientação, composição, leitura e hierarquia nessa cena. **Ela não exercita automaticamente A/B, finalidade ausente, retorno de fonte, nomes repetidos, histórico ou estados assíncronos.**

1. Em um olhar, a pessoa reconhece escopo, objeto em leitura e a primeira informação útil? Ou encontra primeiro decoração, controles e contadores?
2. O mapa mantém uma relação perceptível com o leitor sem que ambos disputem o mesmo peso visual? A área livre ajuda a entender a estrutura ou apenas separa elementos pequenos?
3. A finalidade é fácil de ler e tem uma fonte alcançável? A composição sobreviveria à sua ausência sem criar um buraco ou uma falsa descrição?
4. A ação mais enfatizada corresponde à leitura atual? “Preparar contexto” monopoliza novamente a hierarquia mesmo antes de a pessoa entender o objeto?
5. O caminho apresentado resolve ambiguidade real? O mesmo desenho distingue dois `index.ts` sem hover e sem uma coluna de caminhos quebrados letra a letra?
6. A direção das relações é compreensível sem depender de uma legenda distante? O desenho evita usar espessura, glow ou cor como uma falsa medida de importância?
7. A cobertura parcial aparece no lugar onde limita uma conclusão, sem virar um alerta genérico que compete sempre com o título?
8. O leitor tem espaço para finalidade, fonte e continuação de leitura, ou o primeiro bloco está ocupado por alvo e mecanismos internos?
9. A aparência de foco, seleção e ação é suficientemente distinta? Uma imagem bonita de seleção não demonstra foco de teclado; esse estado ainda precisa ser especificado e capturado.
10. Em largura estreita, o desenho assume uma superfície de leitura e fornece retorno contextual? Um fragmento decorativo do mapa atrás dela não comprova continuidade de navegação.
11. O refinamento continua quando aparece erro, loading ou ausência de evidência? A linguagem visual deixa claro o estado sem transformar limitação em falha moral do usuário?
12. Há alguma informação bonita sem fonte de verdade — resumo arquitetural, percentual de confiança, impacto total ou afirmação “incluída no contexto”? Se houver, o conceito precisa corrigir essa promessa antes de ganhar crédito visual.

Não calcular uma média que compense identidade errada com boa aparência. Uma alternativa visual pode ser a mais promissora e ainda falhar num contrato obrigatório. O parecer final deve dizer o que ela demonstra, o que apenas sugere e quais estados continuam sem prova.

## 8. Encaminhamento

O incremento recomendado continua finito: leitura coerente; política de foco por composição; Lista legível; câmera legível e estável; retorno de evidência; nomes de prévia/resultado ligados às identidades corretas; hierarquia de conteúdo orientada à pergunta. Não acrescentar nova home, três modos de zoom, gaveta de rascunhos ou navegação paralela para compensar esses problemas.

A decisão visual deve ser acompanhada de estados representativos para T1–T3 e dos casos X01–X17. Os agentes podem avaliar a próxima implementação e suas capturas conforme o método autorizado. O aceite visual de uma cena não encerra o trabalho de interação, e a passagem de testes técnicos não resolve sozinha a tarefa do usuário.

## Referências de código fixadas

- **S1 — estado e identidades:** [state.ts](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts), especialmente `selectObject`, `enterScope` e `prepareContext`.
- **S2 — eventos de exploração:** [explorer.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx), seleção, inspeção, busca e restauração; [explorer-node-card.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L54-L87), ativação por ponteiro/teclado; [workspace-content.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L408-L447), efeitos de navegação.
- **S3 — câmera e foco:** [exploration-map.ts](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-map.ts#L75-L269), cache, fit, reveal e proteção de foco assíncrono; [composição estreita](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-map.ts#L645-L646).
- **S4 — foco dos painéis:** [workspace-panel-focus.ts](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-panel-focus.ts); [abertura e fechamento de fatos/fontes](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L290-L390).
- **S5 — conteúdo do objeto:** [exploration-inspector.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx).
- **S6 — evidências:** [fact-detail.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/fact-detail.tsx); [source-inspector.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx).
- **S7 — pergunta e execução:** [query-workspace.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/query-workspace.tsx#L70-L175), histórico limitado, captura de resultado e restauração; [resultado e edição](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/query-workspace.tsx#L543-L620).
- **S8 — comparação:** [impact-workspace.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/impact-workspace.tsx#L235-L300).
- **S9 — input de preparação:** [workspace.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L156-L181).
- **S10 — prévia efetiva:** [destinatário e identidade](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/host-preparation.tsx#L25-L100); [seleção inicial de destinatário](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/host-preparation.tsx#L513-L525); [prompt e limitações](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/host-preparation.tsx#L634-L670).
