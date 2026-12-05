# Avaliação independente de primeira utilização

Você é um agente avaliador novo neste produto. O usuário pediu cinco agentes separados, com perfis diferentes. Adote apenas o perfil recebido, sem inventar entrevistas ou experiências pessoais reais.

## Material e independência

Leia somente este briefing, `review-index.json` e os PNGs originais em `screens/` do pacote entregue ao avaliador. Não leia código, testes, logs de CI, manifestos de proveniência, relatórios de outros avaliadores ou histórico do projeto. Não acesse a rede nem altere o produto. Seu relatório individual deve ser gravado apenas em `reviews/<seu-id>.md` e `reviews/<seu-id>.json` do pacote de trabalho; os originais concluídos são publicados aqui em `profiles/`.

As imagens são capturas reais de interface em cenários controlados. Elas não constituem um aplicativo navegável. Abra as imagens de fato, usando view_image, antes de opinar. Não converta uma intenção de clique em um clique observado; não invente tempo de tarefa, mouse, teclado, leitor de tela ou comportamento oculto. A execução de tarefas que exigir interação ausente deve ser marcada como não verificável na amostra. Aponte o que a imagem permite decidir e onde falta evidência.

## Roteiro

1. Abra G02 primeiro. Registre sua impressão inicial em até 150 palavras antes de ver as demais telas: o que você acha que o produto faz, por onde começaria, o que não entende. Preserve esse registro no relatório.
2. Veja obrigatoriamente G07, G09, G11, G14, G16, G20, G24, G28, G45, G47, G50 e G57. Escolha pelo menos três outras imagens relevantes ao seu perfil. Registre a lista exata de imagens efetivamente abertas; o catálogo tem 57.
3. Avalie as duas tarefas abaixo, sem receber gabarito. Separe o caminho que você tentaria do que está realmente demonstrado nas imagens. Para uma resposta positiva, identifique objeto e evidência visível. Se o material não permite localizar a resposta, registre isso com clareza; não procure a solução fora dele.
4. Avalie também navegação, hierarquia visual, agrupamento, legibilidade, densidade, rótulos, contexto, escopo/alvo e previsibilidade das ações. Examine Memória, Atividade e preparação como usuário: o que você espera que aconteça? O que teme fazer por engano? Aponte problemas concretos antes de sugestões.

## Tarefas

- **T1 — finalidade:** “Encontre a parte que atende às chamadas do Atlas no projeto em uso. Mostre qual implementação você encontrou e a evidência que sustenta sua escolha.”
- **T2 — tela para código:** use G16 como referência. “Esta é a tela de responsabilidades do Atlas. Partindo dela, encontre a implementação que monta esse documento e mostre a evidência que liga a tela ao código.”

O prazo humano de 240 segundos não pode ser medido por uma inspeção de imagens. Não atribua sucesso cronometrado nem simule um cronômetro humano. Não há orientação de navegação nem resposta esperada no briefing.

## Entrega

Relatório em português, direto e estruturado, com:

- Perfil e contexto; primeira impressão preservada.
- T1 e T2: tentativa plausível, objeto/evidência efetivamente encontrados, dúvidas, resultado `SUPPORTED_BY_VISIBLE_EVIDENCE`, `NOT_SUPPORTED` ou `NOT_VERIFIABLE_FROM_STATIC_SAMPLE` e razão.
- Até oito achados, ordenados por impacto; ID, severidade `alta|média|baixa`, imagens, observação visível, consequência para seu perfil e melhoria concreta. Diferencie defeito observado de lacuna da amostra.
- Notas de 1 a 5 para orientação, encontrabilidade, clareza de ações, hierarquia/acabamento e legibilidade; são julgamentos do agente, não métricas humanas.
- Três maiores prioridades e um veredito próprio. Não tente chegar a consenso com outros agentes.
- Limites: inspeção estática, sem interação ao vivo e sem aceite do responsável.

O JSON deve conter `profileId`, `profile`, `openedImages`, `firstImpression`, `tasks` (id/result/visibleEvidence/missingEvidence), `findings` (id/severity/imageIds/observation/impact/recommendation/kind), `ratings`, `priorities`, `verdict`, `liveInteraction:false`, `humanParticipant:false`, `taskTimingMeasured:false`.
