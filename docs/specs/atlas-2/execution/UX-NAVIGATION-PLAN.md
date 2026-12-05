# Atlas — plano de implementação da experiência

> **Atualização de execução — 2026-12-05:** a implementação aprovada está qualificada na [PR #1887](https://github.com/gustavomhss/hugr-orchestra/pull/1887). O [registro de implementação](UX-EXPERIENCE-IMPLEMENTATION.md) contém as seis frentes, 56/56 cenários de UI e cinco pareceres com fontes próprias. As descrições de proposta abaixo são o estudo histórico que orientou a entrega; aceite visual e limites de evidência permanecem explícitos.

**5 de dezembro de 2026 · Proposta derivada do estudo da fonte `4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`.**

Este plano transforma os achados do estudo em seis incrementos verificáveis. O estudo está concluído; os incrementos abaixo estão **propostos, ainda não implementados nesta rodada**. A sequência prioriza destino correto, leitura e controle antes dos refinamentos de apresentação. Não atribui datas sem capacidade e esforço de engenharia estimados.

## A. Destinos e identidade das ações

**Resultado:** todo comando chega onde promete; a prévia que será retomada está identificada antes do clique.

- Unificar definições de destino entre navegação, palette e atalhos; migrar `view=map/list` para o contrato atual na fronteira de rota.
- Preservar o contexto pertinente entre superfícies, incluindo Back/Forward e links diretos.
- Nomear a prévia existente por seu alvo; manter a intenção de preparar um novo alvo separada.
- Reusar o fluxo explícito existente para descartar/substituir uma prévia. Não criar múltiplos rascunhos.

**Arquivos principais:** `atlas-palette.tsx`, `v2/navigation.tsx`, `v2/navigation-transition.ts`, `v2/state.ts`, `v2/workspace.tsx`, chaves EN/PT. **Achados:** UX-01 e UX-05. **Esforço relativo:** pequeno/médio, condicionado à cobertura dos links antigos.

**Aceitação:** a matriz de origem × destino comprova Mapa, Lista e Biblioteca; o cenário preparar A → escolher B → continuar A conserva leitura e operação, e o nome da ação descreve A. Nenhuma seleção executa preparação ou entrega. Regressões de foco/URL são cobertas onde os componentes existentes já expõem o contrato.

## B. Uma leitura consistente do objeto

**Resultado:** um gesto principal fornece informação útil em Mapa, Lista e busca.

- Clique, Enter e Espaço abrem/atualizam o mesmo painel. Navegação por setas move o foco sem entrar em diretórios ou abrir leituras por conta própria.
- “Explorar conteúdo” fica separado e nomeado. Remover a redundância de olho/seta nos cartões quando a tarefa estiver coberta pelo corpo e pelo painel.
- Reorganizar o painel por identidade, finalidade, responsabilidade/relações, evidência e ação pertinente.
- Transformar Lista em linhas legíveis com caminho e finalidade; preservar as relações em seção nomeada.
- Manter o painel recolhível. Uma ativação explícita pode reabri-lo; foco ou hover não o reabrem. Seleção continua visível quando ele está recolhido.
- Reativar o mesmo objeto conserva aba e rolagem. A câmera mais recente escolhida pela pessoa prevalece ao fechar; não restaurar um enquadramento antigo sobre um pan deliberado.
- Aplicar a composição estreita de uma leitura por vez, com retorno contextual: “Voltar ao mapa”, “Voltar à lista” ou “Voltar aos resultados”. O conteúdo coberto fica fora da interação; a volta recupera apresentação, consulta, câmera/rolagem pertinentes e foco de origem.

**Arquivos principais:** `v2/explorer.tsx`, `v2/explorer-node-card.tsx`, `v2/exploration-inspector.tsx`, `v2/workspace-panel-focus.ts`, estilos de Explorer/leitor. **Achados:** UX-03, UX-04, UX-09 e UX-11. **Esforço relativo:** médio. **Dependência:** contrato canônico do incremento A.

**Aceitação:** o mesmo objeto abre o mesmo conteúdo pelas três apresentações; keyboard e pointer têm ação primária equivalente; fechamento não altera alvo nem descarta prévia; a leitura móvel não deixa foco atrás do painel. O desenho permanece utilizável em 1440, 1024 e 390 px. A Lista precisa de revisão visual própria.

## C. Câmera e composição com tamanho de leitura

**Resultado:** abrir um objeto não torna o mapa menor e mais difícil de ler.

- Separar a geometria de navegação dos controles e informações essenciais de leitura.
- Manter ações principais em tamanho real no painel; definir orçamento de legibilidade dos rótulos no canvas.
- Preservar câmera ao abrir/recolher o painel e ao alternar objetos. Se a seleção estiver encoberta, revelar apenas o necessário ou oferecer uma ação explícita; não ajustar todo o grafo automaticamente.
- Diferenciar Ajustar visão geral de voltar à leitura. Começar com as câmeras e ações existentes, sem um novo seletor de três modos de zoom.
- Não sobrescrever a preferência de detalhes nem recalcular o mundo ao variar a largura do painel.
- Conferir linhas significativas em light/dark, corrigindo o token de relações quando a medição renderizada confirmar insuficiência.

**Arquivos principais:** `v2/exploration-map.ts`, `v2/exploration-layout.ts`, `v2/explorer-map.css`, tokens pertinentes. **Achados:** UX-02 e parte de UX-12. **Esforço relativo:** médio/alto. **Dependência:** anatomia e comportamento do painel em B.

**Aceitação:** medir retângulos após transform, fonte efetiva e visibilidade no estado inicial e com leitor aberto; testar escopo denso e nomes longos. O foco tem indicação visível independente da seleção. Retornar da visão geral recupera uma câmera utilizável, sem repetição manual de dezenas de passos de zoom. O layout do grafo não muda só por abrir um painel.

## D. Busca e cadeia de evidência

**Resultado:** a pessoa encontra, verifica e volta sem perder a pergunta original.

- Expor o escopo e a capacidade textual da busca antes de digitar.
- Oferecer ampliar para o repositório preservando texto e contexto; anunciar contagem sem roubar foco.
- Distinguir nomes repetidos por caminho.
- Adicionar retorno Fonte → Afirmação no leitor existente, preservando IDs, revisão e leitura.
- Manter Fechar/Escape locais; Back/Forward seguem o histórico de navegação, sem substituir um pelo outro.
- Tratar leitura histórica indisponível com sua identidade e uma ação atual separada, sem substituição silenciosa.
- Alinhar contagens do convite e da coleção, explicitando candidatos e cobertura parcial.

**Arquivos principais:** `v2/explorer.tsx`, `v2/workspace.tsx`, `v2/source-inspector.tsx`, painéis de fatos, `v2/model.ts`, foco e i18n. **Achados:** UX-06, UX-07 e UX-10. **Esforço relativo:** médio. **Dependência:** contrato do leitor em B; composição C pode avançar em paralelo sem conflito de estado.

**Aceitação:** zero resultados pode ser recuperado sem redigitação; ampliar escopo é explícito; fonte e retorno mantêm a mesma afirmação/leitura; fechar devolve foco e posição corretos; nenhuma contagem convida a uma população inexplicada.

## E. Responsabilidade, dependentes e comparação

**Resultado:** cada ação responde à pergunta que seu nome comunica.

- Na investigação de responsabilidade, destacar sujeito, documento, responsável declarado e regras. Na tarefa de preparar arquivos, manter a preparação como ação principal.
- Renomear a implementação da própria tela do Atlas para não soar como o código do objeto.
- Nomear a leitura de dependentes e levar o objeto de origem à consulta configurada.
- Nomear a comparação de revisões e manter base, destino e escopo explícitos.
- Conservar a distinção entre configurações futuras e resultados já produzidos; não permitir localizar objetos históricos em leitura incompatível.
- Tornar localização fora do escopo explícita no leitor. A inferência sobre o badge externo deve ganhar uma observação própria antes de ser declarada defeito reproduzido.
- Definir se um alvo explicitamente escolhido persiste ao entrar em outro escopo, independentemente da existência de prévia. O código atual liga essa persistência ao ciclo de preparação; documentar e testar a política escolhida.

**Arquivos principais:** `v2/ownership-document.tsx`, `v2/query-workspace.tsx`, `v2/impact-workspace.tsx`, `v2/state.ts`, `v2/workspace.tsx`. **Achados:** UX-08, UX-09 e inferências de arquitetura. **Esforço relativo:** médio. **Dependências:** A e D.

**Aceitação:** a pessoa pode distinguir dependentes e comparação antes de executar; mudar seleção não altera o resultado anterior nem sua origem; a preparação de arquivos continua disponível com seus efeitos corretos; código da interface tem nome honesto.

## F. Acabamento e revisão integrada

**Resultado:** a experiência tem consistência visível nos estados comuns e nos difíceis.

- Revisar hierarquia, alinhamentos, wrap, espaçamento, bordas, sombras e densidade com os tokens do Orchestra.
- Validar foco/seleção/hover/disabled, tooltips e motivos de bloqueio.
- Diferenciar carregando, vazio, zero correspondências, erro, cobertura parcial e referência indisponível.
- Conferir conteúdo real e longo, nomes repetidos, escopo denso, PT-BR/EN, light/dark e leitura aberta.
- Fazer a nova revisão independente sobre PNGs originais da nova fonte. Comparar a mesma tarefa/largura com esta rodada.

**Achados:** fechamento transversal. **Esforço relativo:** médio. **Dependência:** comportamentos consolidados A–E.

**Aceitação:** zero defeito aberto conhecido de destino incorreto, foco escondido ou identidade ambígua nas jornadas principais. Revisão de geometria e fluxo passa; parecer visual registra achados e decisões; aceite do responsável permanece separado. Isso não equivale a declarar toda a aplicação WCAG conforme.

## Matriz finita de verificação

| Eixo | Amostra necessária | Evidência |
| --- | --- | --- |
| Entrada e comando | Mapa/Lista/Biblioteca, links diretos, palette, atalhos, Back/Forward | Superfície visível e URL canônica correspondentes. |
| Objeto | Clique, Enter, Espaço; pasta, arquivo, nome repetido; setas | Mesmo resumo; entrada de escopo explícita; ausência de efeito em alvo/prévia. |
| Tamanho e câmera | 1440, 1024 e 390 px; painel aberto/fechado; escopo denso; overview/retorno | Retângulos e fontes efetivos, câmera antes/depois, PNG sem ajuste cosmético. |
| Evidência | Objeto → Afirmação → Fonte → retorno; referência antiga ausente | Mesmas identidades e estado de leitura; fonte atual explicitamente separada. |
| Contexto | Prévia A; alvo B; fechar; continuar A; iniciar B; resultado admitido | Rótulos, estado preservado e execução somente pela intenção explícita. |
| Recuperação | Pending, erro/retry, vazio, zero resultados, leitura indisponível | Mensagem, próxima ação, preservação do que já foi lido. |
| Acabamento | Light/dark, PT/EN, texto longo, foco, hover, toque | PNGs originais, contraste direcionado, alvos após transform. |
| Assistivo | Zoom real 200%/400%, leitor de tela, texto espaçado, movimento reduzido, touch/pinch | Observação própria, com limites registrados; screenshots de390 não substituem esses testes. |

Os testes de produto continuam em GitHub Actions Linux, seguindo o repositório. Rodar somente as jornadas afetadas, tipos quando houver mudança de código, guards e paletas quando material/cor mudar. A suíte inteira do monorepo não é a unidade padrão de verificação. Alterações de comportamento devem atualizar os testes que codificavam a interação anterior e conservar negativos relevantes.

## Cinco cenários adversariais obrigatórios

1. **Mantenedor alterna dez objetos:** o painel não muda as coordenadas do mundo nem reduz repetidamente a câmera; foco por setas não abre leituras nem entra em pasta sozinho.
2. **Prévia A, alvo B, leitura C:** cada ação nomeia seu sujeito; retomar A conserva sua revisão; nenhuma exploração reescreve a operação.
3. **Busca num subescopo sem resultado:** ampliar busca conserva o texto e distingue onde ocorreu a nova leitura; voltar recupera o filtro e escopo anteriores.
4. **Fonte histórica indisponível:** a interface não apresenta o arquivo atual como se fosse a prova antiga; retorno recupera a afirmação ou explica por que aquela leitura não está disponível.
5. **390 px com teclado e leitor aberto:** nenhuma parada de foco fica sob o mapa coberto; retorno restaura foco/câmera e permite escolher outro objeto; a Lista continua legível e alcançável.

## Decisões que evitam complexidade extra

Usar a Home existente; reutilizar o painel; manter um rascunho de preparação; adotar uma leitura estreita coerente; começar com câmera de leitura/visão geral sem novo seletor; manter consulta de dependentes e comparação como tarefas distintas. Não transformar ausência de dados em descrições inventadas. Não esconder limitações de prova para obter uma aparência mais limpa.

As revisões adicionais resolveram a divergência entre folha compacta e leitura integral móvel a favor da leitura integral inicial. A alternativa compacta permanece hipótese futura, sem bloquear a primeira implementação. A decisão preserva o mesmo significado do clique e reduz estados a aprender. O retorno usa a apresentação de origem, sem encaminhar para o Mapa quem abriu pela Lista ou pela busca.

## Estado final deste plano

**Estudo e especificação: concluídos. Implementação A–F: proposta. Aceite visual da próxima interface: ainda não solicitado nem antecipado.** Os cinco pareceres e as evidências estão preservados; não há exigência nova de recrutar pessoas. Este plano não declara as metas históricas T1/T2 cronometradas como cumpridas e não altera o encerramento de performance.

