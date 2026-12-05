# Handoff para Astra — Atlas 2.0 no Orchestra Desktop

> **Continuidade posterior — 2026-12-05:** consulte [CURRENT](CURRENT.md), [a recuperação de k11k11](RECUPERACAO-K11K11-2026-12-05.md) e [a implementação R1/R2](UX-EXPERIENCE-IMPLEMENTATION.md) para o estado atual. A branch e os PRs citados abaixo são o registro histórico de 3 de dezembro.

Transferência de 3 de dezembro de 2026, horário de Brasília. O responsável
continua esta frente pelo Astra no navegador. A referência de trabalho é a
branch [`atlas-ux-redesign`](https://github.com/gustavomhss/hugr-orchestra/tree/atlas-ux-redesign)
do repositório `gustavomhss/hugr-orchestra`.

## Comece por aqui

- Consulte o HEAD remoto da branch antes de trabalhar. O último commit de
  produto na transferência é
  [`bac4b36322`](https://github.com/gustavomhss/hugr-orchestra/commit/bac4b36322d684e22dcd742b322583d129d20f1e).
  O HEAD imediatamente anterior a este handoff é `a67a794172`, só documentação.
  A branch inclui `dev` em `ac4f726cc3` pela composição `2d8cf411a4`.
- Leia [CURRENT](CURRENT.md) para o encerramento R36, [UX-FIND](UX-FIND.md)
  para as rejeições, a correção de Memória, as limitações da prévia e os
  critérios humanos, e [PLAN](../PLAN.md), seção 12, para o contrato de memória.
  O [handoff original R36](https://github.com/gustavomhss/hugr-orchestra/blob/95f9bffce8ede2c5958e160e67da0c76331e5485/docs/specs/atlas-2/execution/HANDOFF-CODEX-R36.md)
  é a origem histórica. Os próximos passos de desempenho daquele documento
  foram encerrados pela decisão posterior do responsável.
- O [#1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836) está em
  draft, base `dev`, HEAD `b612c570fe8fd4127f2d81c2f6334eefd5a0313d`.
  O GitHub reporta `CLEAN`. O [#1858](https://github.com/gustavomhss/hugr-orchestra/pull/1858)
  foi incorporado à branch de integração do #1836, pela composição
  `7754950fd5cf523824c581afa77915756bd62f2d`. O redesenho segue na sua própria branch.
- A qualificação Linux de R36 pertence a
  `3244dda728aba49cdc33338450d74ed4404ea0ac`. O redesenho precisa de sua
  própria qualificação. **AT2-UX-FIND está em 0/5. Aceite NOT_GRANTED. C05 CLOSED.**

## Decisões de produto

O responsável rejeitou integralmente as duas primeiras prévias e pediu um
redesenho guiado pelas tarefas da pessoa. A direção veio de um Astra com
contexto limpo. Workflows foi mencionado como referência possível. O percurso
de uso define a estrutura e a identidade visual vem do Orchestra Desktop.
Use como apoio o [Prototype de Matt Pocock](https://github.com/mattpocock/skills/blob/58af1d77d729302e277e034758973e42561a63f8/skills/engineering/prototype/SKILL.md),
as [referências Impeccable](https://github.com/pbakaus/impeccable/tree/c3f11b6c3eb7b1476aba3220d0cf45d2fa76aeb5/skill/reference)
e os tokens e componentes do [Orchestra](../../../../packages/app-shell/src/orchestra/DESIGN.md).
Avalie o fluxo, foco e continuidade primeiro. Depois acerte alinhamento,
tipografia, espaçamento, contraste, sombra e profundidade ao redor do fluxo.

- **Biblioteca Genesis** é a entrada do Atlas. O corpus de documentos e
  observações aprovados tem origem própria. Tema, consulta, resultado,
  observação, trecho de fonte e retorno à busca compõem o percurso principal.
  O mapa é uma entrada explícita para investigar a estrutura do repositório.
- **Memória começa no agente.** Cada agente tem memória do projeto e memória
  por tarefa, com dados do próprio agente. Trocar de agente mantém a aba e
  limpa tarefa e checkpoint anteriores. Links de checkpoint conservam origem.
  O diário de entregas do repositório está em **Atividade**. Esta é a
  correção explícita do responsável e substitui a divisão Projeto/Agentes
  ainda visível em capturas e trechos históricos.
- **Fatos** lê a projeção do projeto. Genesis, sugestões, fatos admitidos e
  fatos com autoridade ausente são conceitos distintos. O mapa só usa
  definição admitida e atual como propósito.
- **Ownership** mostra escopo, responsabilidade declarada, política,
  criticidade e o briefing. Alertas governantes e invariantes são apresentados
  com seus rótulos. Um artefato localizado por si só não prova publicação ou
  entrega ao agente. Exija os recibos próprios para cada estado.

## Implementação e evidência

- [`6a24245496`](https://github.com/gustavomhss/hugr-orchestra/commit/6a242454962b12b6ca0f3a556012f53884e21d39)
  introduziu a Biblioteca e o leitor. Os componentes estão em
  `packages/app-shell/src/orchestra/chapters/atlas/reading/`. O adaptador
  `views/genesis-index.ts` interpreta a leitura verificada de `/api/atlas/genesis/knowledge`.
- `bac4b36322` corrigiu Memória e conflitos semânticos. Leia
  `v2/memory-workspace.tsx`, `v2/activity-history.tsx`, `v2/model.ts`,
  `v2/fact-detail.tsx`, `v2/ownership-document.tsx` e `v2/navigation.tsx`
  dentro do mesmo capítulo. As regressões estão nas suítes
  `atlas-v2-capture.spec.ts`, `atlas-v2-genesis.spec.ts` e em
  `v2/model.test.ts`.
- A prévia isolada no Mac mostrou a Biblioteca em claro e escuro, abriu uma
  observação e um trecho, voltou à consulta e mostrou a mudança de agente na
  aba de tarefas. O diário real tinha quatro entradas em Atividade. A
  comprovação da Biblioteca nessa fonte usou replay identificado do acervo
  arquivado, conferido por SHA-256. A [evidência em UX-FIND](UX-FIND.md)
  registra a fonte e os hashes das capturas. As capturas são locais ao Mac.
- A leitura Genesis **ao vivo** apresentou falhas de transporte e expiração
  da verificação. A projeção nativa de Facts e o briefing de Ownership da
  raiz ficaram indisponíveis na prévia. Um Desktop isolado anterior já leu
  190 documentos e 2.178 observações na geração
  `4ae2d113b614db64c9c2c4bcd5ed40cd021ea7ca06aaf885b6fa315af5bee6cc`.
  O [artefato de recuperação](https://github.com/gustavomhss/hugr-orchestra/actions/artifacts/13444687733)
  e o [#1779](https://github.com/gustavomhss/hugr-orchestra/pull/1779), ainda
  aberto, dão proveniência histórica. Leia também o
  [guia Genesis](../../../guides/atlas-genesis.md). A geração aprovada não
  equivale à ativação de produção ou à projeção de fatos do checkout.
- As tentativas Linux de versões anteriores do redesenho
  [47239059521](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47239059521)
  e [47240171036](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47240171036)
  apareceram posteriormente como `failure`. O job Linux da segunda estava
  sem etapa de falha identificável na consulta, com cleanup verde. Reabra os
  logs antes de atribuir causa. Para o código atual, o snapshot
  [`d193ecb3`](https://github.com/gustavomhss/hugr-orchestra/commit/d193ecb3c4ba7e37d1590cdc345572087bde58fd)
  tem `bac4b36322` como pai. A referência é `ci-run-linux-mx8aciih-d193ecb`.
  O launcher expirou esperando o início e a consulta por esse ref ainda não
  retornava run na transferência. Reconsulte antes de repetir o envio.

## Retomada

1. Reconcilie branch, SHA, PRs, snapshots e runs no GitHub. Diagnostique os
   resultados negativos já publicados e deduplique o disparo Linux. Em um
   checkout autorizado e isolado, use o mecanismo existente `bun run test:ci`
   com os dois specs do redesenho e `--runner playwright --config
   e2e/playwright.production.config.ts --os linux --env ORCHESTRA_CHANNEL=prod`.
   Vincule os resultados ao SHA efetivo.
2. Qualifique as jornadas no Orchestra Desktop, com casos reais quando
   disponíveis. Priorize Biblioteca → observação → trecho → retorno,
   agente → projeto/tarefa → checkpoint, leitura de Facts e briefing de
   Ownership. Confira escopo, fonte e autoria em cada transição. Registre
   separadamente o que foi observado no Desktop, o que usou fixture ou
   replay, a leitura nativa e a avaliação humana prevista em UX-FIND.
3. Trate os bloqueios de dados e autoridade de forma objetiva. Parta da
   geração autorizada de Genesis e das projeções nativas. Acesso somente pelo
   navegador pode impedir abrir a instância local ou ler um corpus privado.
   Nesse caso, preserve as limitações e avance os itens independentes com
   ferramentas autorizadas. Registre mudanças, resultados negativos e SHA no
   GitHub conforme avançar.

## Limites operacionais

GitHub é a fonte de verdade. Trabalhe em worktrees isolados e branches curtas
dedicadas. Preserve a instância instalada e o trabalho concorrente. Testes,
builds, typechecks e benchmarks exigem GitHub Actions Linux. A autorização
local anterior se limitou aos ensaios já registrados do mapa e da prévia.
Desktop Commander, force-push, reabertura de C05 e aceite humano simulado
estão fora do escopo. Merge em `dev`, release, deploy e ativação de produção
exigem autorização explícita.

O responsável encerrou as otimizações de performance. Preserve a meta de
**2 s do primeiro mapa como pendência de aceite**. A seleção também excedeu a
meta primária, e a coleta representativa permanece `NOT_CERTIFIED`. Preserve
os contratos, as garantias de segurança e os critérios originais. A coleta
humana segue [UX-FIND](UX-FIND.md).

