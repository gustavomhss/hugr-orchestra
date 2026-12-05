# Atlas — auditoria focada de completude R1/R2

Data: 2026-12-05. Auditor: agente `atlas_plan_completion`.

## Escopo e fonte

Comparação estática do plano R1 (`atlas-ux-study/UX-NAVIGATION-PLAN.md`), da especificação R2 (`atlas-design-r2/UX-VISUAL-SPEC.md`), do mirror `atlas-implementation/repo` e das notas de navegação, mapa e craft. A candidata informada pelo integrador é `df62fdfe814752915c2e9b443c1c607f37a79bac`; o mirror já contém delta4 posterior em preparação/header/ownership. Esta nota não atribui esse delta à candidata CI.

Reverificação delimitada de PC-01: fonte publicada informada pelo integrador `ca4cc159345fc4b657dbf73ca13ff24485b736ef`, conferida no mirror em 2026-12-05. Apenas a correção desse achado e sua regressão foram relidas; o restante da matriz conserva o escopo original.

Nenhum runtime, navegador, teste ou typecheck foi executado por esta auditoria. Existência de implementação ou de teste não significa execução aprovada. A revisão foi deliberadamente focada nos requisitos explícitos; não constitui novo estudo, novo perfil visual ou catálogo exaustivo de defeitos.

Referências abaixo são relativas ao projeto. Nos caminhos curtos de código, `v2/` significa `repo/packages/app-shell/src/orchestra/chapters/atlas/v2/`; `atlas/` significa o diretório pai. Os números de linha correspondem ao mirror lido.

## Resultado

**PC-01, a única lacuna adicional identificada, está fechado por revisão de código na fonte `ca4cc159345fc4b657dbf73ca13ff24485b736ef`; CI da correção ainda pendente nesta nota.** O achado original e a evidência de fechamento estão preservados abaixo. Não foram criadas novas pendências para as três correções delta4 já conhecidas: rótulos visíveis no header estreito, sufixos visíveis que distinguem alvos/prévias homônimos e nome honesto da ação de código da UI.

## Matriz das seis frentes R1

| Frente e contrato explícito | Evidência estática no produto | Situação desta auditoria |
| --- | --- | --- |
| **A — Destinos e identidade**. R1 A; R2 §§1, 5–6. Mapa/Lista/Biblioteca coerentes; alvo, prévia e objeto independentes; destino reconhecível antes da ação. | `atlas/atlas-route.ts:31` centraliza `atlasExploreQuery`; `atlas/atlas-palette.tsx:20–46` usa o contrato. `v2/state.ts:56,124–139` distingue alvo explícito e escopo e limita coalescência da seleção. `v2/workspace.tsx:56–78,886` contém nomes discriminados e texto de preparação visível no delta4. `v2/host-preparation.tsx` conserva a prévia e explicita descarte/troca. Ver `notes/navigation-implementation.md`, inclusive Rodada 4. | Implementação identificada. Sem nova lacuna além dos deltas já em andamento. A abrangência de Back/Forward, atalhos e A/B/C depende da execução e inspeção correspondentes. |
| **B — Leitura consistente**. R1 B; R2 §§3, 5, 7. Ativação compartilhada, setas só movem foco, leitura estreita exclusiva, retorno e estado preservados. | `v2/explorer-node-card.tsx`, `v2/explorer.tsx` e `v2/exploration-map.ts` concentram ativação e navegação. `explorer.tsx:504` aplica `inert` e `aria-hidden` ao explorador coberto. `exploration-map.ts:287,562,686` usa largura efetiva 928 e foco da leitura. `workspace.tsx:45,921` mantém o cache do leitor no Workspace. `v2/exploration-inspector.tsx` e `v2/workspace-panel-focus.ts` tratam hierarquia, retorno e restauração. Ver notas de mapa/craft e testes de inspector/continuidade. | Implementação identificada. Verificação de foco, rolagem, Lista, larguras e clique real continua pertencendo ao lane UI. Não declarar consistência comprovada apenas por fonte. |
| **C — Câmera e composição**. R1 C; R2 §§2, 4. Leitura legível, Fit intencional, recuperação de leitura, pan manual preservado e ações fora do transform. | `v2/exploration-map.ts` mantém câmera por contexto e expõe recuperação/revelação; `explorer.tsx:675` delimita o mundo transformado; `explorer.tsx:755` dimensiona o corredor de relação em `24 / k`; `explorer.tsx:790` e `explorer-map.css:563–576` colocam o dock fora da geometria. `v2/exploration-layout.ts` fixa a geometria dos cartões. `explorer-map.css:856–865` preserva caminhos obrigatórios de homônimos. Ver `notes/map-implementation.md` e `notes/craft-implementation.md`. | Implementação identificada. Medidas efetivas após transform, ambiguidade de corredores, contraste e colisões continuam exigindo evidência própria; código não concede aceite visual. |
| **D — Busca e evidência**. R1 D; R2 §§3, 5–6. Área/campos da busca visíveis, contagem anunciada, ampliação com retorno, identidades históricas e populações nomeadas. | `explorer.tsx:305–307` anuncia contagem com `role=status`, `aria-live=polite` e atomicidade; `explorer.tsx:369–372` amplia a busca por ação explícita. `v2/workspace.tsx` registra origem e retorno; `v2/workspace-panel-focus.ts` restaura o acionador após o leitor. `v2/reading-location.ts`, `query-workspace.tsx:173–175,638` e `workspace-content.tsx:398–407` guardam localização por manifesto e existência. `v2/read-context.tsx`/`RelationCoverage` e `explorer.tsx:874` nomeiam cobertura. | Implementação identificada para busca/consulta/fato. A exceção PC-01 na comparação foi fechada por código, conforme frente E. Escuta real com tecnologia assistiva não foi realizada por esta auditoria. |
| **E — Responsabilidade, dependentes e comparação**. R1 E, especialmente linha 75; R2 §§5–6. Sujeito e responsabilidade claros, parâmetros futuros separados do resultado, objetos históricos não localizados em leitura incompatível. | `v2/ownership-document.tsx:131–188` mantém sujeito/alvo e já usa `atlasViewCode` no delta4. `v2/query-workspace.tsx` conserva execução e formulário editado. `v2/impact-workspace.tsx` retém relatório, revisões e escopo; na fonte `ca4cc159`, linhas 144–148 usam o manifesto head, manifesto atual e presença exata do objeto no helper compartilhado, e linhas 636–654 ligam `disabled`, descrição acessível e guarda do callback. | **PC-01 fechado por revisão de código.** Comparação agora aplica o mesmo contrato de localização de consulta/fato. E2E específico presente; execução em CI ainda pendente nesta nota. |
| **F — Acabamento integrado**. R1 F; R2 §§2–8. Hierarquia, estados, materiais, foco, longa leitura e revisão independente. | `v2/explorer-map.css`, `v2/exploration.css`, `v2/workspace.css`, `v2/atlas-v2.css` e `v2/exploration-inspector.tsx` implementam faces sólidas, hierarquia tipográfica, leitor com um scroll e Lista própria. `v2/explorer.tsx:54–74` reconhece objeto solicitado indisponível. `v2/ownership.css`, `v2/host-preparation.css` e as notas de craft descrevem as composições estreitas. DESIGN e guias foram atualizados no conjunto de entrega. | Implementação identificada e revisões independentes informadas pelo integrador. O aceite visual continua separado de testes técnicos. Esta auditoria não aprova imagens nem reabre os pareceres já realizados. |

## PC-01 — achado original e fechamento por código

**Requisito:** R1 E, linha 75: conservar configurações futuras/resultados produzidos e não permitir localizar objetos históricos em leitura incompatível. R2 §5 preserva identidade do resultado ao navegar; §6 exige motivo acessível para ação indisponível.

**Fonte original observada, antes da correção:** `v2/impact-workspace.tsx:629–640` mostrava o botão Inspecionar quando o sujeito era código, o caminho existia no catálogo atual e `workspace.manifest.code?.revision === result.revisions.head`. O callback chamava `props.onSelect(group().ref)` diretamente. `workspace-content.tsx:186–191` passava o callback comum, sem fornecer identidade do relatório a esse destino.

Isso não estabelecia igualdade entre `result.manifests.head.manifestId` e `workspace.manifest.manifestId`. Duas leituras podem conservar a revisão de código e divergir em manifesto, working tree, cobertura ou outras fontes. A política introduzida em `reading-location.ts` para consulta/fato rejeita exatamente essa inferência; a comparação ainda usava o critério anterior.

**Efeito inferido da fonte:** relatório antigo retido e mapa de outra leitura podem ser ligados como se fossem a mesma leitura, desde que a revisão de código e o caminho coincidam. A leitura atual do objeto substitui o contexto histórico sem a distinção exigida. Esta é análise estática, não reprodução de browser.

**Correção delimitada:** aplicar à comparação o contrato explícito de compatibilidade do manifesto head com o manifesto atual, também no callback, com motivo acessível quando indisponível. Se uma consulta ao objeto atual for desejada como ação adicional, seu nome precisa declarar a leitura atual sem apresentar equivalência histórica. Não é necessário criar backend histórico nem uma nova superfície.

**Regressão pertinente em Linux Actions:** relatório retido com revisão head `R`; atualização do Workspace para manifesto diferente que mantém `R` e o mesmo caminho. A localização histórica deve ficar bloqueada/com motivo, e relatório, revisões e escopo devem permanecer intactos. Incluir caso compatível e objeto ausente conforme o helper existente. Não foi escrito ou executado teste nesta auditoria.

SHA-256 do arquivo onde PC-01 foi observado: `db3bc348cdfd4e5bd7870f504d4b241672092a96cbdb4683131dddbc4c0d5067`.

### Reverificação da correção — fonte ca4cc159

**Estado: fechado por código; CI pendente.** A leitura focada confirmou:

- `v2/impact-workspace.tsx:144–148` chama `atlasObjectLocation(state.result?.manifests.head.manifestId, props.workspace.manifest.manifestId, props.workspace.nodes.has(id))`. O helper rejeita identidades ausentes ou diferentes e exige o objeto exato no catálogo; não existe fallback por revisão de código ou nome.
- `impact-workspace.tsx:636–654` conserva a ação para sujeitos de código, usa `disabled` nativo quando indisponível e conecta `aria-describedby` a uma razão adjacente visível. O identificador usa `createUniqueId()` na linha 43. As razões distinguem leitura incompatível e objeto ausente.
- O callback reavalia `objectLocation(group().ref) === "available"` antes de chamar `onSelect`, fechando também o caminho de execução.
- `repo/packages/app-shell/e2e/orchestra/atlas-v2-continuity.spec.ts:403–435` contém a regressão específica: comparação inicialmente compatível habilitada; troca de manifesto mantendo a revisão head e os caminhos; retorno ao relatório retido; ação desabilitada com descrição acessível; revisões, escopo, identidade do resultado e única execução da comparação preservados. O helper de atualização nas linhas 65–91 registra a mutação e mantém a revisão passada explicitamente. Esses são contratos presentes no teste, não afirmações de execução aprovada.

Hashes dos arquivos reverificados: `impact-workspace.tsx` = `8a691cbcd726ebf6de678b83833456c2f0878eae7af1384a3e00cc3e319611f5`; `atlas-v2-continuity.spec.ts` = `cdf154b0e819470986709d04fde3fdd8f901b714adc5ec7f69e0c03db1d96c71`.

## Limites de encerramento

O integrador informou tipos de sete pacotes e 100 unidades mais coletor de paletas aprovados para df62, com UI de 52 casos ainda em andamento; são informações recebidas, não resultados executados por esta auditoria. Delta4 precisa da sua própria validação. Capturas, medidas e pareceres finais devem corresponder à candidata efetivamente entregue.

A matriz R1 e R2 §8 mantêm verificações próprias de zoom real 200/400%, leitor de tela, espaçamento de texto, redução de movimento e toque/pinch. A ausência desses ensaios nesta auditoria deve ser declarada como limite de evidência, não convertida em defeito presumido ou conformidade aprovada. Captura 390px não os substitui. As metas anteriores T1/T2 e o aceite visual também não são automaticamente encerrados por CI verde.

Hashes dos contratos lidos: R1 `ea7d85751a39bebda8ed9baf118af1257d7d593685fa4b4c3893b7714359519c`; R2 `8b17cec7a5e3a3b13a73c1702be031c58048564b56e3d6003acab97c1ab6825c`.
