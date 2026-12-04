# Atlas — impressão inicial congelada

Registro feito após observar somente a captura **E01**, antes de observar outras telas, ler documentação, código ou relatórios. Esta é uma interpretação de agente, não um estudo com usuário humano.

## Evidência observada

- ID: E01.
- PNG: [atlas-v2-synthetic-home-1440-light.png](screenshots/atlas-v2-synthetic-home-1440-light.png).
- Dimensões informadas no inventário: 1440 × 900.
- A captura mostra a área Atlas dentro de uma interface com marca Orchestra, navegação geral à esquerda, navegação Atlas no alto, uma faixa de contexto e conteúdo principal.
- Não executei navegação, pesquisa, clique, teclado ou rolagem.

## O que imagino que o produto faz

Atlas parece ajudar pessoas que trabalham em software a entender um sistema existente: encontrar código, reconhecer como suas partes se organizam, saber quem responde por cada parte e investigar evidências. Não parece, nesta primeira leitura, um editor de código ou um gestor de tarefas.

O título “Encontre seu caminho pelo sistema” e a frase sobre o que existe, responsáveis e efeitos de uma mudança explicam bem o benefício geral. O caminho `packages/app-shell/src/orchestra/chapters/atlas` sugere que há um alvo de código escolhido, mas não consigo concluir como esse alvo foi escolhido ou alterado.

## Como eu tentaria começar

1. Se já conhecesse um termo, tentaria o campo “Encontrar código...”. Não sei se ele aceita perguntas completas, o nome de uma tela ou somente nomes/caminhos de código.
2. Se estivesse totalmente perdido, escolheria “Como o sistema se organiza”, porque a descrição promete unidades e dependências.
3. “Explorar percursos guiados” também parece uma boa entrada, mas aparece numa coluna lateral enquanto a busca domina o centro.

## Modelo mental provisório

- **Atlas**: área para compreender o sistema.
- **Mapa de código**: provável visão de partes e dependências.
- **Ownership**: responsabilidade por áreas de código; o termo exige familiaridade com inglês técnico.
- **Fatos**: afirmações verificáveis sobre o sistema, mas não sei quem as cria nem como se valida a evidência.
- **Biblioteca**: talvez documentos ou resultados de pesquisa; ainda não sei a diferença em relação a Fatos e Memória.
- **Memória**: talvez histórico do que agentes descobriram, mas a tela inicial não confirma isso.
- **Preparar contexto**: parece reunir informações para alguma tarefa; não sei o resultado, destino ou custo da ação.

## O que está claro nesta captura

- A área atual é Atlas; há um destaque de seleção no menu lateral.
- As três entradas visíveis no corpo usam intenções humanas (“Como...”, “Quem...”, “O que...”) e descrições que ajudam a escolher.
- Há um alvo de contexto visível e uma ação explícita “Preparar contexto”.
- A composição tem título forte, espaçamento amplo e divisões suaves entre caminhos de exploração.

## Dúvidas imediatas, ainda não conclusões

- Por que a promessa diz começar “por um propósito, uma pergunta ou uma tela conhecida”, mas o único campo central se chama “Encontrar código...”? Eu provavelmente hesitaria sobre o que escrever.
- A faixa de contexto combina nome truncado, um número `22222222` sem rótulo evidente e um caminho de código. Não consigo atribuir sentido ao número nem saber a consequência do escopo atual.
- Há muitas camadas de navegação antes do conteúdo: barra superior, menu global, menu Atlas e faixa de alvo. Não é óbvio para mim qual é a sequência de uso entre Biblioteca, Memória, Fatos e os percursos orientados por intenção.
- “Preparar contexto” é o botão azul mais forte do alto, mas o texto da página sugere que primeiro preciso entender/encontrar alguma coisa. Não sei se é ponto de partida ou etapa posterior.
- A parte inferior continua além do enquadramento. Não posso tratar conteúdo fora da captura como ausente.

## Limite deste registro

Nenhuma dúvida acima prova um defeito funcional. A captura permite observar texto, hierarquia, superfícies e pistas de ação; não permite confirmar disponibilidade de ajuda, comportamento de pesquisa, fluxo, feedback, acessibilidade ou resultado. Esta primeira impressão será preservada mesmo que outras telas esclareçam minhas hipóteses.
