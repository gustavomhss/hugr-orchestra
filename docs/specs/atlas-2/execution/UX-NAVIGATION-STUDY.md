# Atlas — estudo de navegação e experiência

**5 de dezembro de 2026 · Estudo concluído; direção proposta para implementação.**

Fonte examinada: `4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`, já integrada em `dev`. Este estudo cobre o Mapa e os percursos que dão utilidade a ele: encontrar código, entender um objeto, verificar afirmações e fontes, consultar responsabilidades e dependências, preparar contexto e voltar ao ponto anterior. A rodada não altera a interface do produto nem concede aceite visual.

## 1. A decisão central

**O Atlas precisa fazer cada ação entregar uma resposta compreensível e preservar o lugar de quem investiga.** Hoje, parte do esforço do usuário vai para descobrir como abrir uma leitura, reconciliar nomes diferentes de escopo e alvo, entender o que um comando realmente abriu e recuperar o caminho de uma evidência.

O mapa já possui uma base aproveitável: coordenadas estáveis, câmera recuperável, objetos sólidos, relações direcionais, busca, lista e leitura lateral. A Home existente também apresenta intenções úteis. O próximo incremento deve transformar essa base numa experiência coerente: **encontrar → compreender → verificar → decidir → continuar**. Esses são estágios da tarefa, não cinco novas abas.

A recomendação é usar **um painel de leitura do objeto**, consistente entre Mapa, Lista e busca. O clique principal deve abrir ou atualizar esse painel e destacar o objeto. Entrar numa pasta, ampliar o escopo de busca, consultar dependentes e preparar contexto permanecem ações explícitas, com nome e efeito próprios.

A beleza dessa experiência depende de proporção, legibilidade e hierarquia: uma área central calma, objetos identificáveis, texto de leitura em tamanho confortável, ações próximas da decisão e detalhes técnicos alcançáveis. Os materiais, cores e tokens do Orchestra continuam sendo a base. O problema não exige outra identidade visual nem outra página inicial.

## 2. O que foi observado e o que ainda é hipótese

Foram produzidas novas capturas do código atual em GitHub Actions Linux. A coleta principal passou 29 verificações existentes; a coleta complementar concluiu dois percursos instrumentados, com 23 estados capturados em 1024 e 390 px. Esta segunda coleta registra deliberadamente comportamentos problemáticos: sua conclusão não é aprovação de usabilidade.

As amostras combinam cenários sintéticos declarados e um corpus isolado indexado pelo produto. Não são dados de produção do usuário. Nenhuma entrega a agente foi executada na observação complementar. Os originais, hashes, rotas, medidas e limites estão no índice de evidências.

Cinco agentes distintos contribuíram com perspectivas de primeiro contato, arquitetura de navegação, acabamento e acessibilidade, clareza para decisão e eficiência de uso experiente. São pareceres especializados simulados. Não representam cinco pessoas entrevistadas, cinco testes espontâneos nem resultados cronometrados das tarefas T1/T2. A preferência anterior por avaliação com agentes é preservada; recrutar humanos não é um bloqueio criado por este estudo.

Cada achado usa uma destas bases:

| Base | O que permite afirmar |
| --- | --- |
| Observação de interface e estado | O comando, a tela, a rota ou a geometria ocorreu na amostra registrada. |
| Código e contrato | O comportamento está definido na fonte exata; pode faltar uma captura da situação específica. |
| Inferência ou hipótese | Há um risco plausível de compreensão ou um efeito derivado dos tokens; frequência, gravidade percebida e preferência ainda não foram medidas. |
| Proposta | É a direção recomendada, com critério de aceitação; ainda não é comportamento entregue. |

Não houve nova medição de performance, validação do Desktop instalado, leitor de tela, gesto nativo de pinch ou zoom real do navegador a 200%/400%. O estudo não declara conformidade WCAG nem reabre os trabalhos de desempenho encerrados.

## 3. A jornada, passo a passo

O estado abaixo é um julgamento de revisão sobre o percurso atual. “Bom ponto de partida” não significa aprovação global; “Crítico” significa prioridade alta de correção para aquela tarefa, sem alegar frequência observada entre usuários.

| Passo | Pergunta da pessoa | Estado atual | Decisão recomendada |
| --- | --- | --- | --- |
| 1. Orientar-se | Onde estou e o que posso entender aqui? | Bom ponto de partida: a Home oferece intenções; a localização do Mapa fica abreviada. | Manter a Home e apresentar caminho suficiente para identificar o escopo. A chegada natural pelo link simples do Atlas continua sendo a Biblioteca; a captura da Home é uma entrada escolhida. |
| 2. Encontrar | Em que lugar esta busca procura? E se não encontrar? | Atenção: o limite da busca aparece depois de digitar; zero resultados não oferece ampliação do escopo. | Explicitar “Buscar em atlas”; manter a consulta e oferecer “Buscar no repositório”. |
| 3. Selecionar | O que acontece quando clico neste objeto? | Crítico: Mapa seleciona; Lista e busca abrem inspeção. Enter e Espaço têm efeitos diferentes em diretórios. | Mesma ação principal em todas as apresentações: mostrar o resumo do objeto. |
| 4. Compreender | O que isso faz e como se relaciona com o restante? | Crítico: o zoom reduz também texto e microações; a inspeção em 1024 reduz ainda mais a escala. | Preservar leitura em pixels de tela e colocar ações no painel em tamanho real. |
| 5. Verificar | De onde vem esta afirmação? Posso voltar a ela? | Atenção: as dimensões de evidência são honestas; falta um retorno local nomeado da fonte à afirmação. | Leitura contínua Objeto → Afirmação → Fonte, com retorno e origem preservados. |
| 6. Entender responsabilidade e impacto | Quem responde por isso? Quem usa esse código? O que mudou? | Atenção: leitura e operações competem; “Impacto” designa consulta de dependentes e comparação de revisões. | Distinguir as perguntas, manter o objeto como contexto e nomear o efeito de cada ação. |
| 7. Preparar | Qual contexto vou revisar e para quem? | Crítico: alvo B pode estar ao lado de uma ação que reabre a prévia correta de A sem nomear A. | Identificar a prévia na própria ação e separar continuar A de iniciar uma preparação de B. |
| 8. Voltar ou recuperar | Como continuo sem perder meu lugar? | Crítico no foco móvel; atenção nos históricos indisponíveis. Erro e vazio da Biblioteca já são separados. | Foco sempre visível, retorno ao objeto/câmera e recuperações locais específicas. |

## 4. Achados prioritários

### UX-01 · Um comando pode abrir o destino errado

**Prioridade P1 · Observado e confirmado no código.** A busca de comandos oferece “Explorar · lista” e “Explorar · mapa”, mas gera o parâmetro legado `view`. A experiência atual decide pela combinação `surface` e `mapMode`. No percurso capturado, escolher Lista a partir do Mapa mantém Mapa; escolher Mapa a partir da Biblioteca mantém Biblioteca. A tela não corresponde à promessa do comando.

**Correção:** navegação, comandos e atalhos devem compartilhar definições canônicas de destino. A adaptação de links antigos acontece na fronteira de navegação. Escopo, objeto e leituras válidas continuam preservados.

**Aceitação:** invocar cada destino a partir de Mapa, Lista, Biblioteca e Responsabilidades produz a mesma seção e apresentação; Voltar restaura a origem. O atalho `g,k` merece a mesma revisão, mas seu problema está identificado por código, sem captura interativa própria nesta rodada.

Evidências E16–E18; [comandos atuais](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/atlas-palette.tsx#L40-L56), [adaptação de navegação](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/navigation-transition.ts#L10-L22).

### UX-02 · Caber na tela está custando legibilidade

**Prioridade P1 · Geometria observada e cálculo a partir da fonte.** O transform da câmera reduz o cartão inteiro. Título de 16 px, finalidade de 13 px, metadados de 12 px e microações de 32 px encolhem juntos.

| Estado fresco | Escala | Título efetivo | Finalidade efetiva | Metadados efetivos | Microação medida |
| --- | ---: | ---: | ---: | ---: | ---: |
| Entrada, 390 × 900 | 0,6500 | 10,40 px | 8,45 px | 7,80 px | 20,80 × 20,80 px |
| Entrada, 1024 × 900 | 0,8153 | 13,04 px | 10,60 px | 9,78 px | 26,09 × 26,09 px |
| Inspeção, 1024 × 900 | 0,6547 | 10,47 px | 8,51 px | 7,86 px | 20,95 × 20,95 px |

O alvo grande do cartão é separado das pequenas ações de olho e entrada. Portanto, o achado não afirma que o cartão inteiro tenha apenas 21 px. A leitura difícil persiste mesmo onde há espaço para clicar no corpo.

**Correção:** dimensionar a leitura por pixels renderizados, manter ações essenciais fora do transform e oferecer uma visão geral deliberada quando o grafo inteiro não cabe de forma legível. Voltar dessa visão deve recuperar uma câmera de leitura útil. Abrir o painel não deve acionar uma redução automática que torne os objetos ilegíveis.

Preservar a preferência explícita de detalhes, as coordenadas do mundo e o lugar da pessoa. Evitar uma nova camada de rótulos que se sobreponham ou uma reorganização do grafo a cada seleção. Ver tudo simultaneamente não é uma condição de sucesso para ler um objeto.

Evidências E02–E05; [cartões](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx), [câmera](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-map.ts).

### UX-03 · O foco pode ficar atrás do painel móvel

**Prioridade P1 · Observado.** Em 390 px, depois de focalizar Fechar e usar Shift+Tab, o foco chega a “Mostrar seleção”. Esse botão está dentro do viewport, mas atrás do painel que cobre o mapa. Seu centro não recebe hit testing e seu ancestral não está inerte. A captura confirma a cobertura. Estar geometricamente na tela não significa estar visível ou operável.

No mesmo percurso em 1024 px, o foco chega a uma legenda visível fora do painel: isso é válido numa composição não modal. Não se deve impor uma armadilha de foco a todo painel lateral.

**Correção:** quando a leitura ocupa a superfície móvel, somente essa leitura deve ficar disponível para interação; o retorno deve restaurar mapa, câmera e foco. Se a implementação escolher um diálogo modal, precisa implementar o comportamento completo de modalidade, não apenas `aria-modal`. Se escolher uma vista de leitura na mesma rota, deve remover o mapa coberto da ordem de interação. No desktop, mapa e painel podem continuar utilizáveis ao mesmo tempo.

Evidência E06; [inspetor do mapa](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx), [sobreposição estreita](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css), [W3C: foco não encoberto](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum), [APG: diálogo modal](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).

### UX-04 · O gesto principal exige aprender regras diferentes

**Prioridade P1 · Observado e confirmado no código.** No Mapa, o corpo do cartão seleciona e pode fechar a inspeção aberta. Para ler, é preciso descobrir o olho ou o atalho. Na Lista e na busca, o clique já abre a leitura. Em diretórios, Enter entra no escopo; Espaço seleciona.

**Contrato proposto:** clique, Enter e Espaço mostram o mesmo resumo do objeto em todas as apresentações. As relações desse objeto ganham destaque. “Explorar conteúdo” é uma ação separada para diretórios; duplo clique pode ser um acelerador opcional. Nenhuma dessas ações muda silenciosamente o alvo, reescreve uma prévia ou executa uma consulta.

O painel permanece recolhível. Abertura ou atualização não deve reenquadrar todo o grafo. O custo de ocupar espaço de leitura é aceito somente com câmera estável e resposta imediatamente útil. O comportamento de recolhimento deve ser explícito e estável, evitando abrir e fechar automaticamente durante navegação por setas.

Reativar o mesmo objeto não reinicia a aba, a rolagem ou a câmera. A última câmera deliberadamente usada prevalece: fechar o painel não desfaz um pan feito pela pessoa enquanto lia. Recolher libera espaço; uma nova ativação explícita reabre a leitura, mantendo o significado previsível do clique.

Evidências E07–E08; [seleção no Mapa](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L143-L165), [teclas do cartão](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L55-L85), [APG: botões](https://www.w3.org/WAI/ARIA/apg/patterns/button/).

### UX-05 · A prévia tem identidade própria, mas a ação não a nomeia

**Prioridade P1 · Observado.** A prévia foi criada para `atlas-route.ts`. Depois, `atlas.tsx` foi escolhido como alvo de uma futura preparação. O cabeçalho mostra `atlas.tsx`, ao lado de “Reabrir prévia”; essa ação reabre corretamente `atlas-route.ts`, com a leitura original preservada.

O dado está protegido. A apresentação deixa ambíguo qual objeto a ação usará. Corrigir essa ambiguidade não exige substituir a prévia nem criar um gerenciador de múltiplos rascunhos.

**Textos propostos:** “Continuar prévia de atlas-route.ts” e “Preparar contexto de atlas.tsx”. Se só uma prévia pode estar ativa, iniciar a segunda passa pelo fluxo explícito existente de descarte ou substituição. Operações já admitidas e recibos conservam sua identidade. Fechar continua diferente de descartar.

Evidências E14–E15; [estado de preparação](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L132-L144), [composição do cabeçalho](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L566-L678).

### UX-06 · A busca não oferece uma saída útil para zero resultados

**Prioridade P1 · Observado; consequência de compreensão é hipótese.** O campo inicial diz “Buscar”. Depois de digitar, a interface informa que a correspondência considera nomes, caminhos e finalidades declaradas dentro de `atlas`. Zero resultados oferece uma dica de reformulação, mas não uma ação de ampliação de escopo. A busca usa correspondência textual; não é uma pergunta semântica sobre todo o sistema.

**Correção:** “Buscar em atlas” antes de digitar; descrição breve da capacidade; “Nenhum resultado em atlas” e “Buscar no repositório”, mantendo o texto. Limpar filtro permanece disponível. Resultados anunciam a contagem sem roubar o foco. Nomes repetidos recebem caminho que os diferencie.

A hipótese a testar é que alguém interprete “nenhuma correspondência neste escopo” como “o código não existe”. Não há taxa de erro humana medida.

Evidências E09–E10; [busca e estado vazio](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L250-L297), [W3C: mensagens de estado](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html).

### UX-07 · A leitura da fonte perde o retorno local à afirmação

**Prioridade P1 · Estado visível e contrato de código.** A fonte distingue corretamente uma referência registrada do arquivo atual. Porém, ao seguir Objeto → Fato → Fonte, o leitor não oferece “Voltar à afirmação”. Fechar dispensa o painel; o histórico do navegador é a recuperação indireta.

**Correção:** um retorno nomeado dentro do leitor existente, preservando afirmação, revisão e leitura. Fechar/Escape continuam encerrando a camada local. Não substituir todos os fechamentos por `history.back()`. Se a leitura histórica não estiver mais disponível, mostrar sua identidade e oferecer uma nova leitura atual como ação distinta.

Evidências E11–E12; [abertura de fato/fonte](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L328-L374), [leitor de fontes](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx).

### UX-08 · “Impacto” promete duas perguntas diferentes

**Prioridade P2 · Confirmado no código; transição de dependentes sem captura própria.** No objeto, “Impacto” configura uma consulta de dependentes. Em Ferramentas, Impacto abre comparação de revisões. Uma responde quem usa o objeto; a outra compara mudanças entre base e destino.

**Correção:** “Ver quem usa este código” para a investigação de dependentes; “Comparar revisões” para a comparação Git. O objeto de origem deve acompanhar a consulta configurada. Se ainda falta executar a leitura, isso precisa estar visível. Um resultado anterior continua identificado pela leitura em que foi produzido. A proteção contra localizar um objeto histórico num catálogo incompatível permanece.

[Ação do objeto](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L171-L185), [consulta configurada](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L392-L400), [comparação](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/impact-workspace.tsx#L239-L293).

### UX-09 · A ordem visual ainda privilegia controles antes do entendimento

**Prioridade P2 · Observado; efeito de compreensão é hipótese.** Caminho completo recolhido, ação de alvo antes da finalidade e vários metadados de peso semelhante fazem o usuário trabalhar para responder “o que é isso?”. Em Responsabilidades, a operação “Preparar arquivos locais” domina mesmo no percurso de quem chegou para descobrir quem responde pelo objeto.

**Correção:** organizar o painel por identidade → finalidade → responsabilidade e relações → evidências → ação pertinente. Na investigação de responsabilidade, documento e responsável declarado lideram; na tarefa explícita de preparar arquivos, a operação continua primária. “Código desta seção”, que abre a implementação da própria tela do Atlas, deve dizer “Ver implementação desta tela do Atlas” ou ficar em ajuda técnica contextual.

Autoridade, atualização da fonte e prova permanecem dimensões independentes. “Fonte em dia” não vira “fato comprovado”. Uma responsabilidade declarada não vira permissão de escrita. O refinamento de linguagem precisa conservar essas diferenças.

A Lista também precisa desse tratamento. A amostra E08, em 1024 px, mostra cartões estreitos, uma grande área intermediária vazia e a seção de consumidores chegando cortada no espaço visível. Isso não demonstra perda de dados, mas mostra que a alternativa de leitura ainda desperdiça a largura. A proposta é um objeto por linha, com nome, caminho diferenciador e finalidade breve, acionando o mesmo leitor. A Lista deve ser avaliada como parte do redesenho, sem pressupor que sua simples existência resolva a leitura do mapa.

Evidências E04, E11 e E13; [anatomia do painel](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx), [responsabilidades](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx).

### UX-10 · Contagens e cobertura precisam dizer a que se referem

**Prioridade P2 · Observado e confirmado no modelo.** O cartão mostra “4 fatos”, enquanto o painel mostra “Fatos e candidatos 5”. São populações diferentes, não uma soma errada demonstrada. A barra de Relações e a legenda do objeto também podem apresentar totais com escopos distintos.

**Correção:** o convite e o destino devem usar a mesma população padrão, ou nomear a diferença: “4 afirmações · 1 candidata”, se esses forem os conjuntos retornados. Contagem de relações deve dizer se é do escopo, do objeto ou do recorte exibido. Cobertura parcial precisa acompanhar qualquer conclusão de ausência: “Nenhum dependente encontrado nesta leitura” é diferente de garantir que nada depende do objeto.

Evidências E02, E04 e E11; [modelo de exploração](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/model.ts).

### UX-11 · O teclado percorre relações antes de chegar aos objetos

**Prioridade P2 · Observado no pequeno fixture; limite maior pelo código.** A amostra contém três relações SVG antes do primeiro cartão e 13 paradas no canvas. O código pode renderizar até 64 relações tabbáveis antes dos objetos. Isso aumenta o trabalho de entrada no mapa.

**Correção:** entrada curta e previsível nos objetos; relações acessíveis pelo painel existente de Relações e pela leitura do objeto. Navegação por setas move o foco entre objetos sem entrar automaticamente em diretórios ou abrir e fechar painéis. Ativação explícita abre a leitura. Uma estratégia de foco composto exige semântica e teste assistivo completos; não adicionar `role=grid` apenas para reduzir Tab.

Evidências E03–E06 e manifestos instrumentados; [ordem de renderização](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L621-L672).

### UX-12 · Recuperação, ajuda e contraste ainda precisam de acabamento localizado

**Prioridade P2 · Bases distintas.** A sequência observada Biblioteca indisponível → Tentar novamente → Biblioteca vazia é correta e deve ser preservada. Algumas referências históricas indisponíveis mostram identidade sem uma ação local de recuperação. Explicações apenas num tooltip de botão desabilitado podem não ser alcançáveis pelo teclado. Essas últimas situações estão sustentadas por código, sem uma captura interativa de cada variante.

O cálculo com tokens e CSS atuais estima aproximadamente 2,52:1 para a linha padrão no tema claro e 3,87:1 no escuro. É um risco direcionado às relações significativas; o texto opaco dos cartões tem contraste elevado. O suplemento não registrou separadamente o `stroke` final, portanto a aceitação exige medição renderizada. Grade decorativa e bordas não essenciais não devem ser escurecidas indiscriminadamente.

**Correção:** cada estado deve dizer o que falta, o que foi preservado e o próximo movimento válido. A razão de uma ação indisponível fica junto da decisão. Tooltips complementam, sem carregar informação indispensável. Medir a cor das relações no tema claro e corrigir o token semântico pertinente.

Evidências E19–E20; [biblioteca](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/reading/library.tsx#L25-L49), [W3C: contraste não textual](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html).

## 5. Modelo de navegação proposto

O usuário precisa reconhecer três coisas durante uma investigação: **onde está explorando, o que está lendo e qual trabalho preparou**. As identidades técnicas continuam separadas; a interface torna sua relação visível.

| Conceito | Apresentação humana | Regra |
| --- | --- | --- |
| Escopo de exploração | “Explorando atlas” + caminho suficiente + subir um nível | Inspecionar um objeto não muda o escopo. |
| Objeto em leitura | Nome, caminho diferenciador e finalidade | Mapa, Lista e busca abrem a mesma leitura. |
| Referência de evidência | Afirmação, fonte e revisão associada | Arquivo atual não substitui silenciosamente uma referência antiga. |
| Alvo para nova preparação | “Preparar contexto de atlas.tsx” | Escolha explícita; não é consequência de selecionar. |
| Prévia preservada | “Continuar prévia de atlas-route.ts” | Conserva alvo, leitura e eventual operação; não segue a seleção. |
| Consulta configurada e resultado | Pergunta/objeto antes de executar; leitura identificada no resultado | Editar a próxima pergunta não reescreve o resultado anterior. |
| Comparação | Revisão base → revisão destino + escopo | Não se confunde com uma consulta de dependentes. |

### Composição do Mapa

**Cabeçalho de localização.** Caminho, escopo e retorno. O nome curto sozinho é insuficiente quando há arquivos repetidos. Caminhos longos podem abreviar segmentos intermediários, conservando identificação e uma forma acessível de ler/copiar o valor completo. “Preparar” ganha destaque quando é a tarefa ativa; uma prévia existente continua recuperável pelo próprio nome.

**Ferramentas locais.** Mapa/Lista, busca com escopo e controles de detalhe/relações. A barra não repete o título global nem acumula explicações permanentes. Funções frequentes ficam visíveis; ajustes menos frequentes permanecem no controle de ajustes existente.

**Canvas.** Objetos com nome legível, tipo discreto, finalidade quando declarada e distinção clara entre seleção, foco e relação destacada. A grade deve permanecer de fundo. Linhas explicam dependência; legendas e caminhos devem desfazer ambiguidades. Espaço vazio é aceitável quando ajuda a ler a estrutura, mas não deve obrigar a miniaturizar os objetos de interesse.

**Painel do objeto.** Uma área de leitura com nome/caminho, finalidade, responsabilidade, relações e evidência. Ações usam verbos de tarefa. Ausência de finalidade é apresentada honestamente e acompanhada de “Investigar na fonte” apenas quando há fonte alcançável. O painel não precisa repetir toda a documentação de autoridade antes da resposta principal.

**Controles de câmera.** Zoom, ajustar visão geral e mostrar seleção mantêm localização estável e rótulos acessíveis. A visão geral deve ter uma saída evidente de volta à leitura. Não utilizar a preferência de detalhes como um zoom disfarçado.

### Desktop, largura intermediária e celular

As decisões usam a largura disponível do workspace, descontando a navegação global.

| Situação | Composição proposta | O que precisa continuar verdade |
| --- | --- | --- |
| Workspace amplo | Mapa e painel de aproximadamente 360 px | Objeto selecionado identificável; câmera e mundo estáveis; painel recolhível. |
| Workspace intermediário | Painel em torno de 320 px enquanto sobra área útil real | Não diminuir o mapa automaticamente para compensar toda a largura perdida. Se a leitura ficar ruim, usar a composição estreita. |
| Workspace estreito | Uma leitura por vez, com retorno nomeado à apresentação de origem | Conteúdo coberto fora da interação; nome e caminho visíveis; ações de toque confortáveis. |

O retorno estreito diz “Voltar ao mapa”, “Voltar à lista” ou “Voltar aos resultados”, conforme a origem. Conserva apresentação, consulta, rolagem pertinente e foco; não muda a pessoa de apresentação ao fechar a leitura.

Os valores de largura são pontos de partida de desenho, não breakpoints certificados. Em 390 px, adotar inicialmente uma superfície de leitura consistente é mais simples de validar que lançar simultaneamente painel parcial, folha arrastável e tela cheia. A hipótese de resumo compacto poderá ser comparada depois, caso a troca repetida mapa/leitura se mostre um custo real. Lista permanece uma apresentação completa e fácil de alcançar, sem mudança automática forçada.

## 6. Contratos de acabamento

Os números abaixo são **metas internas propostas**. A WCAG 2.2 AA prevê nominalmente alvos de 24 × 24 CSS px, com exceções de espaçamento, equivalência e outras condições; não estabelece universalmente os 32/44 px ou uma fonte mínima de 14 px propostos aqui.

| Detalhe | Contrato recomendado |
| --- | --- |
| Tipografia de leitura | Nome do objeto a partir de 14 px renderizados; corpo em torno de 14–16 px; metadados úteis a partir de 12 px. Usar os tokens existentes e validar conteúdo longo. |
| Alvos | Ao menos 32 × 32 px renderizados no desktop; preferir 44 × 44 px para toque. Medir depois dos transforms. Ações adjacentes têm separação real. |
| Foco | Contorno claramente distinguível da seleção, referência de 2 px com afastamento de 2 px, sem corte por painel ou borda. Nunca totalmente escondido. |
| Hierarquia | Título, resposta, contexto e origem recebem pesos diferentes. Uma ação saturada por decisão; estados e seleção não dependem só da cor. |
| Espaçamento | Papéis consistentes de 4/8/12/16/24 px, respiro entre seções, alinhamento de ícone/texto e baselines. Validar wrap, não apenas linha curta. |
| Material | Superfície de leitura sólida; contexto mais discreto; sombra indica camada. Aplicar os tokens de superfície, raio e sombra já existentes; sem textura, brilho de borda ou filtros extras. |
| Hover | Mudança de superfície ou borda, sem deslocamento do cartão. Nenhuma ação necessária existe só ao passar o mouse. |
| Ajuda | Tooltip é redundante, acessível por foco, dispensável por Escape e não desaparece enquanto é usado. Motivo de bloqueio fica alcançável junto da decisão. |
| Truncamento | Nomes repetidos têm caminho diferenciador. Texto completo pode ser lido sem depender de hover. Cópia conserva o identificador exato. |
| Movimento | Usar durações do sistema; respeitar movimento reduzido já existente. Seleção não provoca voo/reorganização automática. |
| Busca | Contagem anunciada de forma discreta, foco permanece no campo, limpar e ampliar escopo preservam intenção. |
| Carregamento | Identificar o que está sendo lido; manter a estrutura útil; não mostrar zero resultados como substituto de carregamento. |
| Erro | Mensagem específica, estado preservado e ação válida de tentar novamente. Diferenciar falha, vazio, cobertura parcial e referência histórica indisponível. |
| Retorno | Preservar escopo, objeto, câmera, rolagem pertinente, filtro e preferência de detalhes. Restituir foco sem tomar o foco depois que a pessoa já se moveu. |
| Idioma | Redação pareada em PT-BR e inglês; nomes, caminhos e citações da fonte mantêm sua identidade. |

O desenho segue o princípio de revelar detalhes na hora em que ajudam a decisão. Isso não autoriza esconder origem, cobertura parcial ou ausência de prova que mudem a interpretação. Referências: [divulgação progressiva](https://www.nngroup.com/articles/progressive-disclosure/), [reconhecimento e lembrança](https://www.nngroup.com/articles/recognition-and-recall/), [alvos mínimos](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum), [reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html).

## 7. Linguagem que explica a ação

Estes textos são propostas de conteúdo, sujeitas aos mesmos contratos de dados e à revisão das chaves EN/PT.

| Hoje / situação | Proposta PT-BR | Equivalente EN | Efeito que precisa corresponder |
| --- | --- | --- | --- |
| Buscar | Buscar em atlas | Search in atlas | Correspondência em nomes, caminhos e finalidades declaradas nesse escopo. |
| Nenhum objeto visível corresponde | Nenhum resultado em atlas | No results in atlas | Zero correspondências locais; ação “Buscar no repositório” conserva o texto. |
| Olho sem texto no cartão | Corpo do objeto abre resumo | Object body opens summary | Mesmo efeito de clique, Enter e Espaço, sem microação duplicada. |
| Seta de entrada | Explorar conteúdo | Explore contents | Muda explicitamente o escopo de exploração. |
| Impacto no objeto | Ver quem usa este código | See what uses this code | Abre a consulta de dependentes do objeto identificado; não finge resultado já calculado. |
| Impacto entre revisões | Comparar revisões | Compare revisions | Base, destino e escopo de comparação explícitos. |
| Reabrir prévia | Continuar prévia de atlas-route.ts | Continue preview for atlas-route.ts | Retoma a prévia preservada, com sua leitura original. |
| Preparar contexto junto de outro alvo | Preparar contexto de atlas.tsx | Prepare context for atlas.tsx | Inicia revisão para esse alvo, com tratamento explícito da prévia existente. |
| Fechar fonte sem trilha | Voltar à afirmação | Back to statement | Retorna ao mesmo fato e à mesma leitura. Fechar continua disponível separadamente. |
| Código desta seção | Ver implementação desta tela do Atlas | View this Atlas screen’s implementation | Abre a implementação da interface Atlas, não promete o código do objeto. |

## 8. Como julgar a próxima interface

A avaliação precisa começar com tarefas e resultados, incluindo conteúdo imperfeito. O roteiro de implementação detalhado está em `UX-NAVIGATION-PLAN.md`.

1. Entrar por uma intenção e explicar repositório, escopo e próximo passo sem ler documentação do produto.
2. Encontrar um objeto por nome, caminho ou finalidade declarada; recuperar-se de zero resultados sem reescrever a consulta.
3. Inspecionar o mesmo objeto em Mapa, Lista e busca usando mouse e teclado, com resultado consistente.
4. Ler finalidade, caminho e relações numa largura intermediária e em 390 px, sem depender de microtexto.
5. Seguir uma afirmação até a fonte e voltar ao mesmo ponto, preservando revisão, câmera e foco.
6. Distinguir consulta de dependentes de comparação de revisões antes de executar.
7. Preparar A, inspecionar B e explicar qual prévia será retomada antes de abri-la.
8. Recuperar erro, ausência de conteúdo e referência histórica indisponível como estados diferentes.

A aceitação automatizada deve medir os comportamentos e geometrias pertinentes; a revisão de agentes deve inspecionar as telas reais e registrar objeções. Nenhuma soma de testes substitui o julgamento visual do responsável. As metas históricas de tarefa continuam sem resultado novo observado; não foram inferidas de screenshots.

## 9. O que a rodada entrega

O resultado é uma direção de produto executável: doze achados consolidados, a jornada principal, contratos de navegação e leitura, propostas EN/PT, prioridades, cenários adversariais e um plano finito de implementação. As evidências novas mostram problemas específicos que o próximo incremento deve eliminar. As melhorias propostas permanecem abertas até serem implementadas e verificadas.

Preservam-se a Home por tarefas, a identidade das leituras, a distinção entre autoridade e prova, a separação entre fechar e descartar e a proteção da prévia existente. O trabalho agora é fazer essas qualidades aparecerem numa interface legível, previsível e cuidadosa em cada decisão.

## Referências de execução

- [Fonte de produto examinada](https://github.com/gustavomhss/hugr-orchestra/commit/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29).
- [Coleta fresca principal: 29 verificações](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47545637532), snapshot `9e029670213ad4af46ab5c0e8e86b1d0c30c256d`.
- [Coleta complementar: dois percursos, 23 estados](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47546185469), snapshot `bf2d6f23b0db238d3b6f44b10a4a4964dab02cf9`.
- [Sistema visual existente](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/DESIGN.md).
- [Direção histórica de UX](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/docs/specs/atlas-2/execution/UX-DESIGN-DIRECTION.md), usada como contexto; as capturas antigas não foram reapresentadas como prova desta rodada.
