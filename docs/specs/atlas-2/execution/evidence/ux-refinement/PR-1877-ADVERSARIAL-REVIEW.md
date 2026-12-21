# Atlas PR #1877 — revisão adversarial de UX e semântica

- Data: 2026-12-04
- Repositório: `gustavomhss/hugr-orchestra`
- PR: https://github.com/gustavomhss/hugr-orchestra/pull/1877
- Fonte de produto revisada: `4be7b70609c36b08948a16fb94bfd283a4f0dc1a`
- Revisor: agente de revisão independente da edição corrente
- Natureza: revisão estática de diffs, componentes, CSS de adaptação e E2Es pertinentes
- Resultado: **nenhum defeito concreto bloqueador identificado no recorte revisado**
- Execução nesta revisão: nenhum produto, build, teste, typecheck ou geração de paleta local; nenhum workflow disparado; nenhum write remoto

## Escopo e método

Foram lidos `AGENTS.md`, `packages/app-shell/AGENTS.md` e `packages/app-shell/e2e/AGENTS.md` no SHA acima. A revisão dos E2Es observou as orientações oficiais do Playwright sobre comportamento visível, auto-waiting, assertions, locators, rede e isolamento. O código foi recuperado do GitHub no SHA fixado; não se presumiu que o HEAD de `dev` continuasse igual à base antiga do payload do PR.

O recorte é o risco de regressão causado pelo PR nas seguintes decisões de uso: agente → memória do projeto ou tarefa; origem e seleção de checkpoint; retorno e foco; abrir operação versus reconciliar; responsabilidade versus acesso; alvo de preparação versus objeto inspecionado; fechar versus descartar; resultado desconhecido ou bloqueado.

As evidências de execução Linux e a comparação com o `dev` atual são responsabilidade da qualificação coordenada pelo root e não foram reexecutadas por este revisor. Este parecer não concede aceite visual do responsável nem aceite humano.

## Decisões revisadas

| Área | Evidência de código e testes | Conclusão do recorte |
|---|---|---|
| Memória por agente e projeto/tarefa | `memory-workspace.tsx`: `member`, `showingTasks`, `choose`, `rules` e `proposals` continuam associados ao agente selecionado. A nova composição mantém os seletores antes do leitor. `atlas-v2-memory-flow.spec.ts` confere troca de agente, regra do agente correto e limpeza do filtro ao mudar agente. | Não foi identificado vazamento de conteúdo de outro agente nem conversão do diário em memória. |
| Checkpoint da mesma tarefa | `choose` agora compara o checkpoint de destino com o selecionado, além do agente e task ID. `memoryResumePatch` limpa apenas o vínculo ativo de retomada na URL, conservando o draft e o recibo recuperáveis. `atlas-v2-memory-flow.spec.ts` verifica seleção de latest e de match dentro da mesma tarefa, desvinculação e restauração do draft original pelo histórico. | A mudança cobre uma ambiguidade real introduzida pela lista mantida ao lado do leitor. Não encontrei retargeting silencioso. |
| Origem histórica | O leitor mantém agente/id estável, tarefa, event ID, manifesto de leitura, digest da memória, ref e localizador da coleção. O caminho de coleção não vira botão para abrir um suposto arquivo. `atlas-v2-memory-flow.spec.ts` valida cada identidade em 390px e ausência de ação indevida de arquivo. | Proveniência preservada; registro e confirmação de trabalho continuam distintos. |
| Retorno e foco de Memória | `backToTasks` restaura a linha da tarefa quando habilitada; se a busca removeu a linha, usa o input de busca. A regra CSS em container estreito oculta lista/busca durante leitura e as devolve no retorno. E2E cobre 1440/390, foco no heading ao abrir, foco no item/input ao voltar, manutenção do filtro e ausência de POST. | Não foi encontrado foco deliberadamente dirigido a elemento oculto no percurso normal revisado. |
| Atividade: abrir versus executar | `activity-receipts.tsx` usa sempre a ação de abertura para `onOpenOperation`, inclusive em unknown, e explica que execução é outra ação no painel. `workspace.tsx` abre a identidade registrada e o recurso de leitura restaura a operação. `atlas-v2-activity-intent.spec.ts` e Ownership recovery verificam zero execute até a ação explícita seguinte. | O texto agora corresponde à consequência real. O novo CTA não adiciona execução. |
| Estado e intenção incertos | `host-preparation.tsx` conserva intenção pinada, operation ID, prepared digest, target, member e start/model originais. Unknown não vira delivered; ações de descarte/início ficam bloqueadas conforme estado. A nota de reconciliação declara reenvio da mesma solicitação, recuperação do resultado ou tentativa do trabalho pendente após rechecagem. | Não encontrei alteração que transforme ausência de confirmação em sucesso ou invente uma operação nova no clique de abertura. |
| Ownership: responsabilidade e acesso | `ownership-document.tsx` reposiciona os dois blocos para a margem do documento, mantendo props, notas e fontes separados. A preparação local conserva ação e efeito próprios; o PR altera hierarquia e apresentação, sem fundir autorização e ownership. | Sem regressão de significado demonstrada. |
| Arquivos locais versus contexto para agente | `atlas-v2-ownership-flow.spec.ts` cobre a mesma investigação em 390px com alvo global de diretório e objeto de Ownership em arquivo; confere payload kind=context versus kind=ownership, alvos distintos, ausência do seletor de agente no fluxo de arquivos e zero execute ao somente preparar/fechar/reabrir. | Os contratos continuam separados e o escopo inspecionado não muda silenciosamente o alvo global. |
| Objeto inspecionado versus alvo de preparação | `state.ts` mantém os conceitos distintos. `exploration-inspector.tsx` expõe escolha explícita do alvo e devolve foco ao heading quando a ação desaparece. `workspace.tsx` mostra nome curto e caminho completo inspecionável. `atlas-v2-first-use.spec.ts` confere identidades, foco e legibilidade do nome curto em 390px. | Sem associação implícita nova entre inspeção e preparação. |
| Fechar versus descartar | `closePanel` limpa somente a abertura do painel e os campos de inspeção; mantém preparação/draft. `onDiscard` limpa a ligação inteira; `AtlasHostPreparation` remove somente o draft ativo e desabilita descarte durante preparing/executing/uncertain. Esses handlers não foram alterados pelo PR. | Nenhuma perda de draft nova identificada. |
| Preparação estreita | `workspace.css` oculta o conteúdo principal enquanto a preparação está aberta em largura compacta; mantém o componente montado, o painel e sua ação de fechar. Handlers de abrir fato/fonte limpam `preparationOpen`. | Não encontrei mudança de ciclo de vida que descarte estado por causa da nova composição. |

## E2Es e preservação de evidência

Foram examinados os diffs e os testes pertinentes de:

- `atlas-v2-memory-flow.spec.ts`
- `atlas-v2-memory-navigation.spec.ts`
- `atlas-v2-historical-resume.spec.ts`
- `atlas-v2-activity-intent.spec.ts`
- `atlas-v2-ownership-flow.spec.ts`
- `atlas-v2-ownership-write.spec.ts`
- `atlas-v2-execution-continuity.spec.ts`
- `atlas-v2-execution-feedback.spec.ts`
- `atlas-v2-execution-lifecycle.spec.ts`
- `atlas-v2-execution-race.spec.ts`
- `atlas-v2-first-use.spec.ts`

As mudanças revisadas não removem os checks de payload, identidade de operação, histórico, quantidade de solicitações ou resultado incerto. A mudança de `.ath-summary h3` para `.ath-target-path` conserva a validação do caminho completo; o heading passou a mostrar o nome curto.

Nos pontos que coletavam `innerText` do prompt, o novo teste abre a região recolhida, verifica visibilidade e exige conteúdo não vazio antes de guardar o original. A abertura e o fechamento explícitos das seções de hashes correspondem à nova estrutura aninhada de details. A visibilidade integral de ações/recibos permanece onde já era exigida; não foi encontrado relaxamento para aceitar recibo apenas anexado ao DOM.

Os testes de recuperação continuam diferenciando abrir/restaurar por GET de executar/reconciliar por POST. A inspeção desses testes não substitui seus resultados de execução Linux.

## Limites e encaminhamento

Nenhum finding bloqueador foi produzido nesta revisão. Não solicito mudança de produto ou novo ciclo de teste por hipótese sem defeito concreto.

O root pode usar este parecer como evidência de revisão do recorte no SHA fixado, junto à qualificação Linux e à reconciliação da base atual. Se houver novo código de produto, este parecer não se transfere automaticamente ao diff adicional.

A rejeição visual histórica do responsável, a coleta humana 0/5 e a ausência de aceite global permanecem como registradas. A revisão não declara experiência impecável, acessibilidade integral ou completude do produto.

## Fontes fixadas

- [Memória](https://github.com/gustavomhss/hugr-orchestra/blob/4be7b70609c36b08948a16fb94bfd283a4f0dc1a/packages/app-shell/src/orchestra/chapters/atlas/v2/memory-workspace.tsx)
- [Estado de investigação e retomada](https://github.com/gustavomhss/hugr-orchestra/blob/4be7b70609c36b08948a16fb94bfd283a4f0dc1a/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts)
- [Atividade e recibos](https://github.com/gustavomhss/hugr-orchestra/blob/4be7b70609c36b08948a16fb94bfd283a4f0dc1a/packages/app-shell/src/orchestra/chapters/atlas/v2/activity-receipts.tsx)
- [Ownership](https://github.com/gustavomhss/hugr-orchestra/blob/4be7b70609c36b08948a16fb94bfd283a4f0dc1a/packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx)
- [Preparação](https://github.com/gustavomhss/hugr-orchestra/blob/4be7b70609c36b08948a16fb94bfd283a4f0dc1a/packages/app-shell/src/orchestra/chapters/atlas/v2/host-preparation.tsx)
- [Workspace e painel](https://github.com/gustavomhss/hugr-orchestra/blob/4be7b70609c36b08948a16fb94bfd283a4f0dc1a/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx)
- [Testes de Memória](https://github.com/gustavomhss/hugr-orchestra/blob/4be7b70609c36b08948a16fb94bfd283a4f0dc1a/packages/app-shell/e2e/orchestra/atlas-v2-memory-flow.spec.ts)
- [Testes de intenção em Atividade](https://github.com/gustavomhss/hugr-orchestra/blob/4be7b70609c36b08948a16fb94bfd283a4f0dc1a/packages/app-shell/e2e/orchestra/atlas-v2-activity-intent.spec.ts)
- [Testes de Ownership](https://github.com/gustavomhss/hugr-orchestra/blob/4be7b70609c36b08948a16fb94bfd283a4f0dc1a/packages/app-shell/e2e/orchestra/atlas-v2-ownership-write.spec.ts)

