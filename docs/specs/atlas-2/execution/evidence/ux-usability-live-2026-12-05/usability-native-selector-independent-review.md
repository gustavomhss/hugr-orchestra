# Revisão independente — seletores herdados do caso nativo

**Parecer: delta adequado por revisão estática. A execução nativa e os tipos permanecem sujeitos aos gates do candidato.**

Revisor: `reconcile_github`. O pente-fino foi solicitado depois de o [run 47586195349](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47586195349) parar no H1 inicial do mapa. A revisão anterior tratou a correção de continuidade e foco; esse gate revelou incompatibilidades em seletores herdados do restante da jornada. O run falho continua sendo evidência de falha, sem reclassificação como aprovação.

## Origem da comparação

- Fonte da UI examinada: `a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe`, por leitura do código local e de arquivos remotos fixados nesse SHA. Os blobs locais de Ownership, relações, referências de fonte e traduções foram comparados com os remotos.
- Fonte do run falho: `b8e0dc7a17b5c8e9d7785ebcc27bc08a676db769`. O compare remoto contra a7418fb0 contém somente `.ci-run.json`; a UI e o spec são os mesmos.
- Artefato original `15960719008`, disponível em [run original](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47586195349/artifacts/15960719008) e no diretório relativo `evidence/usability-fix-qualification/native-second` do pacote. Foram lidos `error-context.md`, receipt, snapshot nativo e os registros DOM do trace, sem executar app ou testes.
- Candidato corrigido: [25f4bde95a7a076b54f7815506a169dad84e5d4f](https://github.com/gustavomhss/hugr-orchestra/commit/25f4bde95a7a076b54f7815506a169dad84e5d4f). Compare remoto contra a7418fb0: **somente `packages/app-shell/e2e/orchestra/atlas-native-finding.spec.ts`, 14 linhas adicionadas e 5 removidas**.
- SHA-256 do spec final conferido: **`3e36c13cfab38ea0a83b6c8e28b3132a9447c73a72a310d9105076385bd5b82c`**.

## Quatro regiões corrigidas

| Região | Incompatibilidade comprovada | Verificação preservada no delta |
|---|---|---|
| Entrada limpa no mapa | O H1 antigo dentro do Explorer fica oculto por CSS no modo mapa. O cabeçalho visível está em `.atw-map-scope`, e `title="."` pertence ao `summary`. A busca atual se chama `Buscar em {{name}}`. | `summary` com `title="."`, H1 visível com o nome exato de `snapshot.project`, busca pelo nome acessível completo, campo vazio, manifesto, URL e ausência de seleção/painéis. O snapshot nativo identifica `project: "hugr-orchestra"`. |
| Finalidade ausente → fonte | O antigo botão `Investigar na fonte` foi substituído por `SourceLink` dentro da seção Finalidade. | Continua exigindo a declaração explícita de ausência, fonte visível/habilitada, nome acessível com caminho exato, `data-source-kind="code"`, `title` igual ao caminho, e depois identidade e bytes nativos completos. |
| Ownership → implementação | A ação da tela se chama `Código desta tela do Atlas`; `Código desta seção` continua sendo o título do painel de implementação. | Atualiza somente o botão acionado em Ownership. Mantém o H2 correto da seção, a requisição nativa, as identidades e todos os vínculos e textos capturados. |
| Mapa → Código da interface | A faixa `[data-atlas-perspective="screens"]` não é montada quando a superfície é mapa. O destino atual está em Ferramentas. | Navega ao mapa, verifica a URL, abre o `details` Ferramentas, verifica `open`, clica o link exato Código da interface e exige URL `surface=screens` e workspace visível. Sem navegação direta substituta. |

Fontes da comparação: [workspace](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx), [CSS do mapa](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css), [Explorer](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx), [leitor de objeto](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx), [Ownership](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx), [condição das perspectivas](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx) e [navegação](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/v2/navigation.tsx).

## Pente-fino além do delta

**Ownership e máscaras.** Os seletores do documento, origem, unidade e detalhes do escopo permanecem presentes no componente. `.atw-project` e `.atw-target > summary` continuam disponíveis fora do modo mapa, incluindo Ownership. No DOM original do trace, a estrutura global `data-slot="orchestra-titlebar-breadcrumb"` contém o `span[title="atlas"]` em `after@call@23`, com o escopo nativo `packages/app-shell/src/orchestra/chapters/atlas`; a classe `.orchestra-profile-text` também foi observada. Não foi encontrada incompatibilidade concreta que justifique mudar as máscaras. As asserções de unicidade, visibilidade e identidade de cada máscara continuam no spec; esta revisão não substitui a conferência dinâmica da captura de Ownership.

**Telas, fontes e relações.** Os seletores de Por tela, componente, fonte capturada e Localizar no mapa correspondem ao [detalhe atual](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/v2/screen-detail.tsx). Fontes e Resumo continuam sendo botões; `SourceLink` mantém o nome acessível com o caminho completo. Os contratos de summary, contagem, paginação, linhas, direção, identidade e testemunhas continuam correspondendo ao [componente de relações](https://github.com/gustavomhss/hugr-orchestra/blob/a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-relations.tsx). Não foi encontrada outra incompatibilidade concreta nessas partes.

**Continuidade da correção.** Comparei diretamente o texto do bloco de continuidade contra o spec remoto de a7418fb0: os 10.384 caracteres são idênticos. A sequência e os nomes das nove chamadas de captura também são idênticos. Permanecem os mesmos asserts de foco imediato, Escape, Fechar, nó original, disclosures, bytes/digests, contagens de GET, atualização legítima e restauração em `finally`.

## Limite do parecer

Não houve edição de spec/produto pelo revisor nem execução local de app, teste, build ou typecheck. Nenhuma asserção foi removida para aceitar a falha; os ajustes encontram controles atuais e reforçam identidade onde necessário. Não há aprovação dinâmica, aceite de tarefa ou alteração das tentativas da coleta neste parecer. Os novos gates devem demonstrar o comportamento no candidato publicado.

Referências locais de integridade: `trace.zip` SHA-256 `d11f8759771715a55794a62e0f4074393bf0ccf72ee126cc546293241cf409ef`; `error-context.md` SHA-256 `6e0f662b2fd35834fdc71ae621797e229f8a44ece91ea828f697c10d71377410`. Ambos estão no diretório `native-second/packages/app-shell/e2e/test-results/orchestra-atlas-native-fin-2f09f-paration-production-channel-chromium/` do artefato indicado acima.
