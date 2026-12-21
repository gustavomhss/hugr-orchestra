# Atlas R32 — leitura de relações por objeto: preparação antes do perfil

**Estado: PREPARED_NOT_EXECUTED / NOT_APPROVED_FOR_INCORPORATION.** Fonte examinada: `aa86de4d203472da3dfe06d972c1925a54cdd77e`. Esta análise e o candidato são locais. A escolha depende da atribuição de custo pelo experimento CDP/trace coordenado por `/root/atlas_browser_review`; nenhum ganho ou aceite de performance foi demonstrado aqui.

## Proposta inicial

O menor candidato conserva a filtragem inteira e sua ordem, mas faz essa leitura sobre os dados crus do array atual. `ExplorerObjectRelations` passa a ter um `createMemo(() => unwrap(props.nativeEdges))`; o memo `adjacent` lê esse resultado em vez de atravessar o proxy do store para cada índice e campo. A referência continua reativa. A importação de `unwrap`, esse memo e a substituição de uma expressão são as únicas mudanças de produto.

Não há índice ancestral grande, cache global, lista de IDs privilegiados, nova ordenação, deduplicação ou mudança de filtro, paginação, rótulo, HTML e eventos. Cada seleção nova continua fazendo uma varredura O(E), desta vez sobre dados crus. Portanto o candidato pode ser insuficiente se o perfil atribuir o custo principalmente à comparação de caminhos ou a outra etapa. O objetivo desta alternativa é isolar um custo evitável de reatividade antes de criar estruturas maiores.

## Fonte e cadeia reativa

- [atlas-controller.ts](https://github.com/gustavomhss/hugr-orchestra/blob/aa86de4d203472da3dfe06d972c1925a54cdd77e/packages/app-shell/src/orchestra/chapters/atlas/atlas-controller.ts) mantém o snapshot em `createStore`. Quando uma leitura diferente é aceita, `setState({ snapshot: data, ... })` troca o valor; a leitura idêntica conserva os objetos. O próprio comparador serializado documenta o contrato de substituição integral. Os testes `a reread that returns the same snapshot keeps the stored objects`, `a reread that returns another snapshot replaces it` e os casos de nova leitura no mesmo HEAD cobrem esse produtor.
- [atlas.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/aa86de4d203472da3dfe06d972c1925a54cdd77e/packages/app-shell/src/orchestra/chapters/atlas/atlas.tsx) constrói o modelo a partir de `controller.state.snapshot`. [model.ts](https://github.com/gustavomhss/hugr-orchestra/blob/aa86de4d203472da3dfe06d972c1925a54cdd77e/packages/app-shell/src/orchestra/chapters/atlas/v2/model.ts) conserva o catálogo dessa leitura. [workspace-content.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/aa86de4d203472da3dfe06d972c1925a54cdd77e/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx) entrega `props.current().catalog.edges` ao Explorer.
- [explorer.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/aa86de4d203472da3dfe06d972c1925a54cdd77e/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx) monta `ExplorerObjectRelations` dentro da seleção existente e passa `props.catalogEdges` sem copiá-las. O `Show` não usa `keyed`: a troca entre objetos selecionados pode reutilizar a instância, atualizando suas propriedades.
- [exploration-relations.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/aa86de4d203472da3dfe06d972c1925a54cdd77e/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-relations.tsx) filtra todas as arestas a cada `selectedId`, inclusive quando `details` está fechado, pois a contagem é exibida no `summary`.

A versão fixada no [package.json](https://github.com/gustavomhss/hugr-orchestra/blob/aa86de4d203472da3dfe06d972c1925a54cdd77e/package.json) é Solid **1.9.10**. Na [implementação dessa versão do store](https://github.com/solidjs/solid/blob/v1.9.10/packages/solid/store/src/store.ts), `get` e `has` podem registrar dependências quando existe listener reativo. `unwrap` recebe o proxy e retorna seu alvo por `$RAW` antes da recursão. Sobre um objeto/array simples, porém, a função pode percorrer os filhos; por isso a operação fica em um memo da referência, e não repetida na expressão de seleção.

[`untrack` na versão fixada](https://github.com/solidjs/solid/blob/v1.9.10/packages/solid/src/reactive/signal.ts) suspende a coleta de dependências, mas não elimina os traps e o wrapping de acesso ao proxy. Não seria equivalente retirar o tracking de `props.nativeEdges` por inteiro: isso poderia impedir que uma nova leitura invalidasse o resultado. O candidato deixa essa propriedade dentro do memo reativo e retira apenas a travessia interna do proxy.

Estes são mecanismos demonstrados por código, não atribuição de milissegundos. O perfil deve distinguir `get/getNode/readSignal/cleanNode` no caminho de `adjacent` do custo do probe, de layout e dos demais cálculos do Explorer.

## Semântica que não pode ser reduzida a incidência direta

O filtro atual usa `explorerWithin(edge.from, id) !== explorerWithin(edge.to, id)`, somente para `depends-on`. [explorerWithin](https://github.com/gustavomhss/hugr-orchestra/blob/aa86de4d203472da3dfe06d972c1925a54cdd77e/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration.ts) inclui ID exato e descendentes com fronteira `/`; `.` contém todos os endpoints.

| Caso | Resultado existente e preservado |
| --- | --- |
| Origem dentro, destino fora | Uma entrada `dependencies`, apontando ao destino |
| Origem fora, destino dentro | Uma entrada `consumers`, apontando à origem |
| Ambos dentro | Excluída pela condição XOR |
| Ambos fora | Excluída |
| Self-edge | Excluída, inclusive em qualquer ancestral que contenha o endpoint |
| Escopo `.` | Nenhuma aresta cruza a fronteira, portanto lista vazia |
| Caminhos de prefixo semelhante, sem `/` | Não são tratados como descendentes |
| Arestas repetidas, inclusive mesmo objeto em duas posições | Cada ocorrência preservada na posição nativa |
| Mesmos endpoints com proveniências diferentes | Ambas preservadas; fonte não é convertida nem colapsada |
| Array indisponível versus array vazio | O `Show` original continua distinguindo os estados |

Um mapa apenas `from → edges` / `to → edges` seria incorreto para diretórios. Um índice por ancestrais teria que preservar a ordem global de cada ocorrência e excluir a interseção dos dois lados. `projectExplorerRelations` tem uma deduplicação própria para arestas projetadas; reaproveitá-lo aqui mudaria o contrato da lista de relações do objeto.

## Frescor, duração e custo inicial

O novo memo depende da referência atual entregue pelo único chamador de produto examinado. A adoção de novo snapshot troca o array, invalida esse memo e recalcula a seleção mesmo se o ID escolhido não mudar. O resultado não é indexado por HEAD, manifest string ou apenas ID; não há um mapa forte de snapshots antigos.

O candidato conserva apenas o array atual no memo da instância, liberado junto à instância. Como o componente já é montado no ramo de seleção do Explorer, não acrescenta uma varredura ou índice eager ao primeiro mapa sem seleção. Ao receber o proxy do store, `unwrap` retorna o alvo diretamente; entradas simples de fixtures podem exigir travessia uma vez por referência.

**Limite contratual explícito:** a mudança não promete reagir a mutação in-place de campos de arestas dentro do mesmo array via um setter externo. A aplicação examinada recebe snapshots JSON e os substitui integralmente; não há esse escritor no caminho atual. Se outro chamador precisar de mutação in-place, deverá fornecer uma referência/versão reativa nova ou exigir outra estratégia. Não se deve ocultar essa dependência sob um cache global. Os testes propostos exercitam a substituição de leitura efetivamente usada pelo controller.

## Testes locais preparados, sem execução

`test-browser/atlas-object-relations.test.ts` usa os componentes reais pelo mecanismo `solidDom` já adotado em `atlas-dialog.test.ts`; não reimplementa o filtro como oráculo. Os resultados esperados são listas explícitas.

1. **Ordem, duplicatas, direção, rótulos e proveniência:** oito relações de fronteira, duas páginas, arestas internas/self/contains excluídas, duas ocorrências idênticas preservadas e outra fonte preservada. As ações abrem `ExplorerRelations`, que deve mostrar os três testemunhos originais e sua proveniência na mesma ordem. A entrada original não pode ser modificada.
2. **Escopos arbitrários:** alterna diretório, arquivo, raiz, prefixo incompleto, escopo ausente e ancestral. Confere XOR, fechamento dos detalhes e reinício da página. Nenhum ID é o par usado no benchmark.
3. **Nova leitura com o mesmo ID selecionado:** substitui o conjunto inteiro, muda ordem/direção/duplicatas/rótulo, passa por array vazio e indisponibilidade e restaura a referência anterior. A UI precisa refletir cada leitura sem resultados antigos.

Controles negativos úteis na CI: congelar o memo da referência deve quebrar o terceiro caso; trocar XOR por OR deve quebrar os dois primeiros; deduplicar a lista deve quebrar contagem, ordem e testemunhos. São propostas de validação; nenhum controle ou teste foi executado localmente.

Os testes existentes de `exploration.test.ts` continuam cobrindo projeção, identidades, separação de `contains`, prefixos e dados ausentes; os de controller continuam cobrindo adoção de snapshots. A qualificação do candidato, se o perfil justificar promovê-lo, precisa da lane de browser correspondente, tipos e verificação de UI nativa. Esta preparação não autoriza despachar esses gates nem substituir a população de performance por uma microamostra.

## Se o perfil ainda exigir indexação

Um passo posterior pode fazer consultas de fronteira preguiçosas sobre o array cru da leitura atual e descartar todo o estado quando essa referência mudar. Deve funcionar para qualquer ID/descendente, conservar a ordem de ocorrência e distinguir ausência/vazio. O tamanho e a duração de qualquer cache de consultas precisam ser explícitos; não usar duas entradas escolhidas para favorecer as alternâncias do benchmark.

Não preparei um índice completo por ancestrais: ele poderia multiplicar referências pelo número de ancestrais e deslocar trabalho para a primeira seleção ou primeiro mapa. Sem atribuição e medição de custo inicial/memória, isso seria uma troca não demonstrada. O arquivo local de patch é a alternativa menor de leitura crua, pronta para revisão e ainda bloqueada para incorporação até o perfil.
