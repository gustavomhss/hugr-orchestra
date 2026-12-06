# Atlas — experiência implementada

**5 de dezembro de 2026 · Cartografia com leitor**

**Status: implementação integrada, com aceite visual concedido.** As seis frentes aprovadas estão implementadas na [PR #1887](https://github.com/gustavomhss/hugr-orchestra/pull/1887), com **56/56 cenários de interface** e cinco pareceres de agentes concluídos nos respectivos recortes. A fonte de produto é `fbda53ccbaa9fcb027e3f896c766ff9e426f5b82`; `255fbe129b7bb2d42b3861f805210ea00866fde0` altera somente a conferência das capturas. A integração em `dev` foi confirmada no commit `016c813d989599aed0c8b3788b795072be6db878`. Em 5 de dezembro, Gustavo concedeu [aceite visual explícito](OWNER-VISUAL-ACCEPTANCE-2026-12-05.md) à entrega apresentada. A [rodada posterior de uso independente](UX-USABILITY-LIVE.md) mediu dez tentativas com cinco agentes novos: T1 = 4/5 e T2 = 4/5, com limites e correções registrados separadamente.

O [refinamento anterior do PR #1877](UX-IMPLEMENTATION.md), de 4 de dezembro, permanece preservado como registro histórico de Memória, Atividade e responsabilidades.

## A experiência que foi construída

O Atlas recebeu o retrabalho de navegação e acabamento definido pelo [estudo R1](https://github.com/gustavomhss/hugr-orchestra/pull/1885) e pela [especificação R2](https://github.com/gustavomhss/hugr-orchestra/pull/1886). A direção escolhida, **Cartografia com leitor**, organiza a interface em torno de um percurso concreto: encontrar um objeto, compreender sua finalidade, examinar relações e evidências, investigar uma referência e voltar ao ponto de leitura.

O mapa oferece orientação espacial. O leitor oferece espaço, hierarquia e continuidade para entender o conteúdo. A Lista permite comparar objetos por nome, caminho, finalidade e metadados. Essas apresentações compartilham a identidade do objeto e o contexto da investigação; cada uma usa uma composição adequada à sua tarefa.

O refinamento aparece tanto na imagem quanto no comportamento: texto legível na escala inicial, ações fora do mundo ampliado, controles que não se sobrepõem quando um painel abre, caminhos que distinguem homônimos e retornos que preservam a leitura. A implementação está organizada nas seis frentes do plano.

## A. Destinos, identidade e decisões claras

Biblioteca, Mapa de código e Lista usam destinos canônicos. A paleta de comandos, os atalhos e os links antigos chegam à apresentação anunciada, preservando o contexto pertinente. A navegação compacta identifica a seção atual e permite alcançar as demais pelo teclado. Os textos seguem o inglês padrão do produto e têm correspondência em português brasileiro.

Três sujeitos permanecem distintos durante a preparação: **a prévia já existente, o próximo alvo escolhido e o objeto que está sendo lido**. É possível continuar uma prévia de A, escolher B para uma preparação futura e inspecionar C. Ler C não modifica silenciosamente a prévia de A. Mudar de escopo conserva um alvo escolhido explicitamente; enquanto não houver escolha, o alvo padrão acompanha o escopo.

O cabeçalho nomeia a prévia a continuar e o próximo alvo antes da ação. Quando os dois têm o mesmo nome, mostra o menor trecho de caminho que os distingue, como `atlas/index.ts` e `v2/index.ts`, e conserva a identidade completa na leitura detalhada. Na composição estreita, a ação textual ocupa uma segunda linha e o rótulo do alvo continua visível. A troca de prévia explica o descarte e nomeia o novo sujeito; seleção, geração e entrega continuam sendo decisões próprias. [Implementação de navegação e preparação](https://github.com/gustavomhss/hugr-orchestra/blob/fbda53ccbaa9fcb027e3f896c766ff9e426f5b82/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx).

## B. Um gesto principal para ler, com retorno previsível

Clique, Enter e Espaço abrem o leitor do objeto em Mapa, Lista e resultados de busca. Entrar no conteúdo de um diretório é uma ação explícita dentro do leitor. As setas movem o foco entre objetos; a entrada direta no leitor permanece disponível fora da área transformada do grafo. A lista textual de relações oferece escolha precisa sem obrigar o teclado a percorrer uma segunda sequência inteira de fios.

Em uma área ampla, o leitor tem referência de **360 px** e fica ao lado do mapa. Abaixo de **928 px de largura útil do Explorer**, a leitura ocupa a área principal e o mapa fica oculto e inerte. O cálculo considera o espaço real disponível depois da navegação global e de outros painéis. O retorno identifica Mapa, Lista ou resultados, conforme a origem.

Um único corpo de rolagem reúne identidade, abas, finalidade, relações, referências, fatos, responsabilidade, contexto e próximas ações. O cabeçalho mantém a saída acessível. Tipo e identidade expandida compartilham a primeira linha, enquanto nome e caminho conservam largura própria. Esse arranjo aproxima a finalidade da primeira tela, inclusive com pouca altura.

Reabrir o mesmo objeto conserva a aba e a posição. Se o título estiver acima da leitura retomada, o foco entra pelo controle fixo visível do leitor. A candidata final monta a aba salva desde o início e aguarda a largura correta antes de aplicar a rolagem, evitando que uma geometria transitória encurte o percurso restaurado. [Leitor e restauração](https://github.com/gustavomhss/hugr-orchestra/blob/fbda53ccbaa9fcb027e3f896c766ff9e426f5b82/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx).

## C. Câmera legível e composição que acompanha o uso

O mapa começa em escala de leitura **1**. Os nomes usam **16 px**, a finalidade curta **14 px** e os metadados **12 px**, antes de qualquer transformação escolhida pelo usuário. **Ajustar mapa à tela** oferece uma visão geral explícita; **Voltar à leitura** recupera o tamanho útil. Abrir um leitor não provoca uma redução automática de todo o grafo.

A câmera preserva a posição deliberada do usuário. Ao navegar, desloca apenas o necessário para revelar o objeto relevante. Na leitura de uma relação, procura mostrar suas duas pontas em escala legível quando o espaço permite; a periferia continua explorável por pan. O mundo mantém suas coordenadas durante a leitura.

Os controles de câmera e o rodapé distribuem seus grupos conforme o espaço efetivo, inclusive quando um fato ou uma prévia reduz a largura do mapa. A cobertura permanece visível, e a legenda detalhada tem uma ação identificada. As capturas revisadas mostram a separação entre câmera e rodapé também com ampliação de 120% e painel aberto.

O retorno de foco usa o recorte e a sobreposição física real do botão. Um objeto exposto à direita da câmera continua elegível; o espaço vazio ao lado do dock não é tratado como obstáculo. Retornar a esse botão não solicita um novo enquadramento e conserva a câmera manual. Na fonte 9, fechar um leitor que havia remontado com o mapa oculto também aguarda a primeira medição e a recuperação da câmera antes de escolher o destino de foco; o comportamento está coberto pela qualificação final. [Motor de câmera e foco](https://github.com/gustavomhss/hugr-orchestra/blob/fbda53ccbaa9fcb027e3f896c766ff9e426f5b82/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-map.ts).

## D. Busca, fontes e evidências sem perder a origem

A busca informa o escopo e os campos pesquisados antes de digitar. Ampliar para o repositório é uma ação explícita; o retorno recupera o termo, a área original e o campo de busca. Alterar somente o objeto selecionado preserva a instância do resultado focado, mantendo a operação por teclado.

Dois cartões com o mesmo título mostram caminhos discriminadores completos, inclusive nos níveis padrão e resumido do mapa. O caso com `modules/v2` e `packages/app-shell/src/orchestra/chapters/atlas/v2` foi exercitado com ambos simultaneamente visíveis. Se o objeto solicitado estiver ausente, o leitor preserva seu identificador e explica a ausência; outro arquivo com o mesmo nome não assume seu lugar. [Prova específica de homônimos](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47563428611).

A finalidade conserva a referência que a sustenta. Sua ausência é informada, acompanhada de referência de código quando ela existe. Fontes distinguem código, conhecimento, responsabilidade, política e manifesto. Os fatos começam pela afirmação e apresentam separadamente **autoridade, estado de autoria, atualização da fonte e prova**. Uma fonte atualizada não transforma uma afirmação em verificada.

Abrir uma fonte a partir de uma afirmação mantém a leitura original. Ao voltar, a interface recupera a afirmação, os detalhes abertos, a rolagem e o acionador. **Ler arquivo atual** é uma ação nomeada, com a distinção entre os bytes atuais e a referência registrada. Se o conteúdo histórico já não estiver disponível, a interface conserva sua referência e informa a indisponibilidade.

## E. Responsabilidades, consultas e comparação com identidade

A página de responsabilidades identifica o objeto lido, seu responsável declarado e a política registrada. A ação que abre a implementação da própria interface chama-se **Código desta tela do Atlas**; ela não sugere abrir a implementação do objeto investigado. Voltar à exploração retoma a mesma leitura e o acionador correspondente.

Consulta e comparação mantêm o resultado executado separado das alterações posteriores no formulário. Revisões e escopo apresentados pertencem ao resultado efetivo. Sair para o mapa, alternar Mapa/Lista e retornar conserva a origem. Quando o histórico restaura uma execução anterior, uma solicitação abandonada é invalidada; sua resposta tardia não pode substituir o resultado retomado.

A localização de um resultado histórico no mapa exige duas condições: **o manifesto deve ser exatamente o mesmo da leitura disponível e o objeto exato deve existir**. Caminho ou revisão de código coincidentes não bastam. Esse contrato vale para consulta, fato e comparação, tanto no estado do controle quanto na ação executada. A indisponibilidade tem motivo visível e descrição associada ao botão; o resultado histórico continua identificado. A auditoria de completude encontrou a comparação ainda usando apenas a revisão de código; a correção de PC-01 alinhou esse percurso aos demais. [Contrato de localização](https://github.com/gustavomhss/hugr-orchestra/blob/fbda53ccbaa9fcb027e3f896c766ff9e426f5b82/packages/app-shell/src/orchestra/chapters/atlas/v2/reading-location.ts).

## F. Acabamento integrado e atenção aos detalhes

As superfícies usam os materiais e as paletas do Orchestra: cartões sólidos, sombras discretas, grade suave e ícones SVG com funções reconhecíveis. Seleção, relação destacada e foco de teclado têm papéis distintos. Hover não desloca os objetos nem suas conexões. A interface deixa a hierarquia e o ritmo entre seções organizar a leitura.

Os controles comuns têm referência mínima de **36 px**, ampliada para **44 px** com ponteiro de toque. O contorno de foco compensa a escala do mapa. Os fios também têm um corredor de interação compensado pelo zoom; sua espessura de 24 px é registrada como corredor, sem ser confundida com um alvo quadrado. Relações textuais continuam disponíveis para escolhas precisas em cruzamentos.

A Lista usa linhas de largura útil e seções em fluxo normal. Uma sobreposição real entre a última linha interna e o grupo de consumidores foi corrigida durante a revisão. Em 390 px, direção, contagens e cobertura distribuem-se sem cortar a legenda. O leitor a 600 px de altura mantém a finalidade inicial e permite alcançar suas ações finais. As verificações de composição estão registradas nos pareceres de primeiro contato, uso experiente e acabamento, cada uma vinculada às capturas que o respectivo agente examinou.

## Qualificação e resultados

<!-- FINAL_RESULTS_START -->
**Qualificação técnica concluída: 56/56 cenários únicos de UI, sem retries nas três execuções finais.** A matriz combina 23 casos de mapa e 21 de fluxos na fonte 9 com 12 de captura/coerência na fonte 10. O código de produção das duas fontes é idêntico. A matriz não é apresentada como uma única execução de 56 casos no mesmo SHA.

| Verificação | Fonte executada | Resultado | Execução |
| --- | --- | --- | --- |
| Tipos de sete pacotes e dos testes de interface | `fbda53ccbaa9` | 2/2 PASS | [47566186728](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47566186728) |
| Tipos E2E após a matriz final de capturas | `255fbe129b7b` | 1/1 PASS | [47567080828](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47567080828) |
| Unidades, traduções e paletas | `4eb4a5e08e78` | 100/100 PASS; coletor 1/1 e sete paletas; reutilizado da fonte 7 | [47564639970](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47564639970) |
| Mapa, câmera, homônimos e objetos ausentes | `fbda53ccbaa9` | 23/23 PASS | [47566190237](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47566190237) |
| Navegação, continuidade, leitor e teclado | `fbda53ccbaa9` | 21/21 PASS | [47566193416](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47566193416) |
| Corpus nativo, jornadas completas, inglês e coerência | `255fbe129b7b` | 12/12 PASS | [47567075838](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47567075838) |

A fonte 9 completou o comportamento das quatro variantes nativas, mas o manifesto ainda esperava 12 capturas quando o caso produzia 16. A fonte 10 exige os 16 nomes exatos: quatro superfícies × 1440/1024 × claro/escuro. A execução final passou 12/12, incluindo as verificações posteriores do caso. Os 16 PNGs pertencem a um desses casos; não são 16 cenários adicionais.

Unidades e paletas conservam sua origem na fonte 7: 100 testes, 1.741 asserções, um coletor e sete saídas idênticas. Desde então, apenas a medição/foco DOM de `exploration-map.ts` e instrumentos de captura mudaram. Os módulos cobertos pelas unidades e os CSS continuam iguais. A validação funcional dessas mudanças está nas execuções de mapa, fluxos e captura acima.

A integração foi confirmada na [PR #1887](https://github.com/gustavomhss/hugr-orchestra/pull/1887), em `016c813d989599aed0c8b3788b795072be6db878`, às 18h02 de Brasília em 5 de dezembro. A qualificação acima foi produzida antes do merge. O aceite visual posterior é uma decisão própria do responsável, registrada separadamente, e não altera a origem das execuções.
<!-- FINAL_RESULTS_END -->

O histórico de qualificação permanece disponível. A [primeira rodada](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47557415873) passou 24 de 42 cenários; a [segunda](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47560217301), 39 de 52. Na fonte 5, os três grupos passaram 49 de 55, com seis falhas concentradas em retorno de foco e leitura. A fonte 6 acrescentou somente o teste de homônimos: seu lote teve 11 aprovações, incluindo dez casos já existentes. A fonte 7 terminou com **55 de 56**: [Mapa 23/23](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47564643971), [Fluxos 21/21](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47564647757) e [Captura 11/12](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47564651724). Restou o fechamento do leitor nativo em 1024 px, antes da primeira medição do mapa remontado, tratado pela candidata 9. Resultados de rodadas repetidas não são somados como testes únicos novos.

As falhas conduziram a correções de sobreposição, rolagem, foco, identidade e composição. Os oráculos também foram revistos quando contrariavam o contrato pretendido, com o motivo preservado. Na reabertura de uma leitura rolada, exige-se agora o controle fixo visível e a posição exata, em vez do título fora da tela. No mapa, a aceitação anterior de foco genérico foi superada pelo exame do trace: os botões estavam expostos e voltaram a ser exigidos nominalmente, junto da igualdade de câmera e scroll.

A fonte 8 (`4d6efb64285532c6055a885dac565eecd1d220b0`) alterou somente duas opções de captura para preservar o viewport, sem mudar o produto. A [execução dirigida 47565355561](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47565355561) passou **3/3**. O revisor de navegação examinou pessoalmente os quatro retornos de fonte e Responsabilidades, em 1440 e 390 px, com `landing-viewport-preserved`. Os PNGs anteriores da fonte 7 eram `document-heading-framed`: as assertions de foco e rolagem passavam antes da imagem, mas o helper reenquadrava depois. Essas imagens anteriores qualificam composição, não posição de chegada.

## Cinco perspectivas de revisão

<!-- FINAL_REVIEWS_START -->
| Perfil independente de agente | Recorte principal | Situação registrada |
| --- | --- | --- |
| Primeiro contato | Entrada, identificação, confiança e controles do mapa | Concluído no recorte visual; colisão original encerrada |
| Uso experiente | Comparação em Lista, eficiência e prévia/alvo/leitura | Concluído, sem achado aberto no recorte |
| Acabamento visual | Hierarquia, materiais, responsividade e homônimos | Concluído; C1, C2 e C3 encerrados |
| Decisões e evidência | Identidade histórica, preparação e responsabilidade | Concluído no recorte; ações abaixo de alguns enquadramentos têm limite visual registrado |
| Navegação e continuidade | Retornos, foco, rolagem e identidade | Concluído: retornos da fonte 9 e quatro variantes nativas da fonte 10 examinados; bloqueio RETURN-NATIVE-1024 encerrado |
<!-- FINAL_REVIEWS_END -->

Cada parecer identifica os PNGs originais pessoalmente examinados, seus hashes, a fonte e o resultado do teste de origem. Um checkpoint visual de uma jornada que falhou depois conserva esse limite. As revisões estéticas já encerradas não são reatribuídas à fonte final: sua composição permanece documentada nas versões efetivamente vistas, enquanto as mudanças de foco e rolagem recebem validação funcional própria.

## Como interpretar a entrega

A execução usa o bundle de produção em **Linux Actions**, com corpus nativo derivado e isolado e fixtures sintéticas declaradas. Os cenários sintéticos permitem reproduzir homônimos, leituras antigas, respostas retidas e objetos removidos; não representam conteúdo real do projeto do usuário. As imagens incorporadas conservam seus bytes originais. Somente capturas marcadas `landing-viewport-preserved` sustentam a posição real de chegada. Imagens `document-heading-framed` e detalhes enquadrados para revisão conservam essa identificação e não são usados como prova de retorno.

A continuidade de abas, rolagem e acionadores pertence à sessão viva. As URLs conservam identidades e referências; recarregar a aplicação não promete recompor posições transitórias ou conteúdo histórico que já saiu do cache. Essa distinção mantém a retomada útil sem apresentar o cache como arquivo permanente.

Os cinco perfis desta implementação são agentes; seus pareceres não são sessões humanas nem tarefas humanas cronometradas. O aceite visual de Gustavo foi concedido explicitamente depois da entrega. A continuidade autorizada com “Vamos em frente. Good work” produziu uma [rodada separada de cinco agentes novos](UX-USABILITY-LIVE.md), com dez tentativas originais e resultado T1 = 4/5 e T2 = 4/5. Os dois timeouts, as limitações do instrumento e os achados de continuidade permanecem explícitos. A campanha anterior de performance conserva seus limites; este retrabalho não certifica uma nova latência nem equivale a uma execução do Desktop instalado. Este incremento foi integrado em `dev`, sem release ou deploy.


## Limites de evidência assistiva

As amostras de largura, teclado e tema não certificam zoom real de navegador a 200/400%, leitor de tela, espaçamento de texto personalizado, toque/pinch ou uma sessão assistiva com redução de movimento. Os critérios R1/R2 permanecem identificados. A ausência desses ensaios não é convertida em defeito presumido nem em conformidade aprovada.
