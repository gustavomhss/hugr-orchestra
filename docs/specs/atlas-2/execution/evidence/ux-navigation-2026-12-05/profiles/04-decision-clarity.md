# Atlas — clareza de decisão e confiança

Fonte do produto: `4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`. Revisão especializada simulada de produto/arquitetura, não teste com participantes humanos.

## Juízo principal

A direção mais forte dá uma resposta útil ao primeiro gesto, mantém a procedência perto da afirmação e nomeia o objeto de cada ação. A sofisticação vem da precisão e da hierarquia. Não exige novo dashboard, nova camada de navegação, busca semântica presumida ou gerenciador de rascunhos.

Revisei pessoalmente oito PNGs atuais e cotejei os três pareceres. Li diretamente os quatro arquivos indicados no JSON. Não executei aplicação, testes ou navegador local; não alterei o produto. As capturas estabelecem o estado da interface; consequências para compreensão são hipóteses.

## Cinco decisões de design

### DC-01 · Organizar a leitura em torno da decisão, mantendo separados os critérios de confiança

**Prioridade proposta:** P1. Nome/caminho → finalidade → o que se sabe e seus limites → responsável/regras → próximos passos. Na afirmação, conservar prova, atualização da fonte, autoridade e autoria como informações distintas. Mostrar o limite material junto ao texto que ele qualifica.

**Objeção a uma solução excessiva:** Um único selo verde de confiável, um resumo que esconda Sem prova registrada ou T1 usado como nota de confiança reduziria a precisão. A beleza deve vir da hierarquia e do espaçamento.

**Critério de aceitação:** Na tela da afirmação é possível identificar o enunciado, se há prova registrada, se a fonte mudou e qual seu papel normativo. Abrir o arquivo atual não muda o status da referência registrada. Candidato/retirado não aparece como fato ativo sem identificação.

Evidência: DC-E2, DC-E3, DC-E4. Código: [fonte 1](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/fact-confidence.tsx#L5-L58) · [fonte 2](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx#L47-L121).

### DC-02 · Fazer cada ação nomear o objeto e a etapa que realmente afetará

**Prioridade proposta:** P1. Nomear Continuar prévia de atlas-route.ts e Preparar contexto de atlas.tsx separadamente quando diferem. Preparar continua significando gerar/revisar prévia; entregar continua sendo ação posterior explícita. Reusar a identificação Em leitura / Alvo do contexto existente em Responsabilidades.

**Objeção a uma solução excessiva:** Não corrigir o texto sobrescrevendo o rascunho A com B. Não inventar múltiplos rascunhos, gerenciador ou fila apenas para resolver uma ação ambígua. Se somente um rascunho é suportado, o início de B usa o fluxo existente de substituir/descartar.

**Critério de aceitação:** Antes do clique, o usuário pode prever pelo rótulo qual objeto, leitura e destinatário serão retomados. O rascunho e a operação recuperada mantêm sua identidade; navegação/inspeção não entregam contexto nem iniciam agente.

Evidência: DC-E4, DC-E5, DC-E6. Código: [fonte 1](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L132-L144) · [fonte 2](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L566-L678).

### DC-03 · Prometer na busca apenas a capacidade disponível e tornar seu domínio visível

**Prioridade proposta:** P1. No Mapa, Buscar código em atlas, com ajuda Nome, caminho ou finalidade declarada. Sem resultados, oferecer Buscar no repositório mantendo o texto e exigindo ampliação explícita. Na Home, deixar claro se o campo busca código ou Biblioteca.

**Objeção a uma solução excessiva:** A Home atual já explica a busca literal. Não substituí-la por uma promessa vaga de perguntar qualquer coisa, nem usar Perguntar como rótulo de um filtro de texto. Fazer uma pergunta permanece ação própria do mecanismo de consulta.

**Critério de aceitação:** O domínio aparece antes da digitação. O texto e a intenção sobrevivem à ampliação. Resultado zero num escopo não se apresenta como ausência do código em todo o repositório; mudança de corpus não acontece silenciosamente.

Evidência: DC-E1. Código: [fonte 1](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/home-workspace.tsx#L53-L97) · [fonte 2](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L250-L296).

### DC-04 · Escolher uma leitura móvel coerente e preservar a tarefa de quem abre Responsabilidades

**Prioridade proposta:** P2. Um corpo de cartão e um painel lógico de leitura. Para primeira implementação estreita, escolher uma leitura em tela cheia com Voltar ao mapa e foco contido; evitar lançar simultaneamente cartão mínimo, sheet intermediário e painel completo. Na investigação de responsabilidade, sujeito/responsável/regras lideram. Na tarefa explícita de gerar arquivos locais, Preparar arquivos locais continua primário.

**Objeção a uma solução excessiva:** As propostas existentes divergem entre resumo móvel expansível e leitura integral. Não transportar ambas como um contrato único. Não rebaixar globalmente a operação de arquivos locais: a hierarquia depende da tarefa e deve respeitar a direção anterior informada pelo responsável pelo estudo.

**Critério de aceitação:** Mapa, Lista e busca usam a mesma ação de leitura; abrir e voltar preserva câmera/escopo. Na tela estreita há um único caminho claro de voltar. Responsabilidades identifica o sujeito lido, distingue autoridade de acesso e mostra uma ação primária pertinente à tarefa.

Evidência: DC-E4. Código: [fonte 1](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L54-L124).

### DC-05 · Usar estados vazios e de erro como explicações verdadeiras com uma saída útil

**Prioridade proposta:** P2. Manter falha, não configurado, nenhum resultado e cobertura parcial distintos. Retry só para falha; ampliação para busca sem resultado; Explorar código/Voltar à visão geral quando a Biblioteca não possui coleção aprovada. Usar os caminhos existentes.

**Objeção a uma solução excessiva:** Não fabricar ausência de dados quando a leitura falhou. Não adicionar um botão Configurar se a operação não existe ou não está disponível. Não transformar toda falta de dados num bloco repetido de onboarding.

**Critério de aceitação:** O estado identifica o que falta ou falhou e oferece uma ação disponível sem modificar o significado dos dados. Sucesso vazio não permanece com alerta de erro, e erro não exibe nenhum item como se fosse resultado completo.

Evidência: DC-E7, DC-E8. Código: [fonte 1](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/reading/library.tsx#L15-L56).

## Textos concretos propostos

| Situação | PT-BR | EN | Condição |
|---|---|---|---|
| Busca no Mapa | Buscar código em atlas | Search code in atlas | Ajuda: Nome, caminho ou finalidade declarada / Name, path, or declared purpose. |
| Busca sem resultado | Nenhum objeto encontrado em atlas. Buscar no repositório | No objects found in atlas. Search the repository | Preservar consulta e explicitar mudança do escopo. |
| Prévia existente diferente do alvo | Continuar prévia de atlas-route.ts | Resume preview for atlas-route.ts | Ação nomeia a prévia preservada, não o objeto selecionado. |
| Nova preparação | Preparar contexto de atlas.tsx | Prepare context for atlas.tsx | Gerar prévia; entrega permanece etapa explícita posterior. |
| Dependência | Ver quem usa este código | See what uses this code | Consulta de dependentes; não equivale a comparar revisões. |
| Retorno da fonte | Voltar à afirmação | Back to the statement | Restaurar a mesma afirmação e leitura; não a mais recente. |
| Ausência de prova | Sem prova registrada | No recorded proof | Preservar este limite visível; não substituir por um selo positivo de atualização. |
| Código da interface Atlas | Ver implementação desta tela do Atlas | View this Atlas screen implementation | Apenas se manter o atual destino técnico. Não sugerir que é o código do objeto investigado. |

## Hierarquia proposta para decidir

Na leitura de um objeto: **nome e caminho → finalidade → relações e responsabilidade → afirmações e limites → ação contextual**. Na leitura de uma afirmação, o limite que altera a interpretação aparece junto do enunciado: falta de prova, fonte alterada ou estado de candidato. Os identificadores completos e os detalhes operacionais podem ficar recolhidos, desde que a identidade necessária para distinguir objetos esteja visível.

Na tarefa de gerar arquivos locais, a própria operação lidera a tela. Na investigação de responsabilidade, a pergunta sobre responsável e regras lidera. Esta é uma composição por tarefa, não remoção nem rebaixamento geral de uma capacidade existente.

## Hipóteses que continuam abertas

- Pessoas novas distinguem regra de projeto, prova registrada e atualização da fonte sem abrir ajuda?
- Um painel de leitura imediato é percebido como resposta útil ou interfere com comparação visual entre nós?
- No celular, leitura integral com Voltar ao mapa atende melhor que um resumo expansível? A escolha proposta reduz estados, mas ainda não foi medida.
- O rótulo Continuar prévia de A é suficiente quando B está selecionado e possui o mesmo nome em outra pasta?
- A distinção entre ler responsabilidades e preparar arquivos locais é percebida corretamente em entradas de tarefas diferentes?

Estas perguntas podem ser examinadas com mais revisões independentes e, se o responsável pelo produto desejar, com pessoas. Não se cria uma obrigação de recrutamento. A preferência registrada por cinco perspectivas de agentes continua válida. Este parecer não mede o tempo de T1/T2, não demonstra um limite de 240 segundos e não atribui taxa de sucesso a usuários.

## Capturas pessoalmente revisadas

| ID | Estado | O que a imagem estabelece |
|---|---|---|
| [DC-E1](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-entry-1440-light.png) | Home atual | Home já oferece busca literal e tarefas distintas; preparação está sempre visível. |
| [DC-E2](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-confidence-1440-light.png) | Afirmação e critérios de confiança | Regra T1, autoria descritiva, fonte em dia e ausência de prova aparecem como eixos distintos. |
| [DC-E3](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-inspect-40fd7--at-1440-production-channel-chromium/atlas-v2-synthetic-source-code-first-initial-1440-light.png) | Arquivo atual e referência registrada | O painel diferencia referência registrada de arquivo atual e diz que o conteúdo atual não comprova a revisão registrada. Não há retorno local nomeado à afirmação. |
| [DC-E4](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-ownership-1440-light.png) | Responsabilidades | Em leitura e alvo do contexto estão explicitamente distintos. Documento domina a coluna principal, responsável ocupa a margem, Preparar arquivos locais é primário. |
| [DC-E5](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-10-new-target-B-existing-draft-A-1024.png) | Alvo B com prévia A guardada | Cabeçalho e objeto mostram atlas.tsx; botão diz Reabrir prévia sem nomear o rascunho. |
| [DC-E6](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-11-reopened-original-draft-A-1024.png) | Prévia A reaberta | Cabeçalho mantém atlas.tsx e prévia identifica atlas-route.ts, com destinatário backend; não indica corrupção do rascunho. |
| [DC-E7](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-12-library-unavailable-1024.png) | Biblioteca indisponível | Falha deliberada do fixture produz mensagem de indisponibilidade e Tentar novamente. |
| [DC-E8](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-13-library-empty-after-retry-1024.png) | Biblioteca sem corpus configurado | Após retry, resposta válida sem corpus aprovado produz estado diferente da falha; a orientação inicial segue disponível. |

Cada SHA-256 está em `review.json`. As imagens vêm dos runs atuais 47545637532 e 47546185469, sobre o mesmo código do produto. A falha seguida de Biblioteca sem corpus é um cenário controlado de observação. A segunda imagem não demonstra que a biblioteca real do usuário esteja vazia.
