# Atlas 2.0 — qualificação integrada de jornadas

Data: 2026-12-07 (America/Sao_Paulo). Esta é a continuação após o retorno positivo do responsável à distribuição semântica do Mapa. O escopo é preservar o desenho aprovado e detectar regressões de integração nas demais jornadas. Não há agentes independentes nesta rodada.

## Fonte congelada

- `dev` de produto: [28158ae2e53ce8533dc802842df97411038d571b](https://github.com/gustavomhss/hugr-orchestra/commit/28158ae2e53ce8533dc802842df97411038d571b)
- Tree: `567ac4d218ead1d9b6e6b5fdccd1acdfc4f48cc9`. A árvore é idêntica à candidata qualificada da PR #1926.
- Integração principal [#1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836) confirmada em `a95594df5bf64622c873348ba9b71f038f0d888f`; não permanece draft.
- Cartografia/leitor [#1887](https://github.com/gustavomhss/hugr-orchestra/pull/1887), T1/T2 [#1888](https://github.com/gustavomhss/hugr-orchestra/pull/1888), K1 [#1889](https://github.com/gustavomhss/hugr-orchestra/pull/1889) e assistência [#1891](https://github.com/gustavomhss/hugr-orchestra/pull/1891) permanecem integrados com seus próprios recibos.
- Polimento de superfícies [#1912](https://github.com/gustavomhss/hugr-orchestra/pull/1912), diálogos/curvas [#1915](https://github.com/gustavomhss/hugr-orchestra/pull/1915), traçados [#1921](https://github.com/gustavomhss/hugr-orchestra/pull/1921), correções de auditoria [#1925](https://github.com/gustavomhss/hugr-orchestra/pull/1925) e bandas semânticas [#1926](https://github.com/gustavomhss/hugr-orchestra/pull/1926) estão mergeados.

## Regras de continuidade

Preservar as dimensões e a identidade dos cartões, arcos, assinatura da origem, orçamento explícito de fios e câmera. Em arranjos compactos, esquerda = consumidores, direita = dependências, acima = expansão de consumidores, abaixo = expansão de dependências. Em um leque unidirecional as bandas verticais podem servir ao mesmo grupo quando rotuladas; o núcleo conectado conserva os ranks. A revisão não promete que todo grafo terá quatro bandas. Componentes independentes não ganham relações artificiais. O encaixe é subordinado à semântica.

O responsável respondeu “nice demais pode seguir” depois de ver as capturas da distribuição da PR #1926. Isso registra uma resposta positiva e autorização para continuar, não uma nova aprovação formal de todo o produto. O aceite visual explícito de 05/12 mantém o escopo de seu [recibo](OWNER-VISUAL-ACCEPTANCE-2026-12-05.md). T1/T2 foram 4/5 por tarefa; K1 foi 5/5 nas primeiras tentativas; não inferir novos resultados de participantes em uma rodada sintética.

## Provas que já chegaram à árvore integrada

| Evidência | Resultado | Fonte/limite |
| --- | --- | --- |
| [Geometria, projeção e linhas](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47907015729) | 38/38, 1.922 asserções | Fonte anterior a #1926 final, inputs unitários verificados idênticos |
| [Mapa e canvas de produção](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47907825468) | 24/24, zero retry | Snapshot filho de `fa5cca9c`, somente .ci-run.json adicional |
| [Assistência e tipos](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47907781319) | 7/7, tipos app/E2E aprovados | Fonte `fa5cca9c`; mesma tree do merge |
| [Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47907781093) e [guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47907781298) | PASS | Fonte `fa5cca9c` |
| [Native matrix](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47825434526) | PASS funcional, 9 células; política macOS-signed | Fonte anterior `7ed64a97bcb93fb3b8120e280f39a5f231745514`, não qualifica instaladores da tree atual |

O enquadramento exibido no cenário de 14 nós da PR #1926 passou de 24% para 42%. Trata-se de ganho de escala no cenário, não de certificação universal de legibilidade. A leitura a 100% continua disponível.

Os instaladores de avaliação anteriores seguem separados: macOS Intel e ARM64 assinados, Windows x64/ARM64 sem assinatura, Linux x64 nos três formatos. O limite de trust da entrega Windows permanece; não se presume SmartScreen, upgrade, recuperação de crash ou compatibilidade com Catalina. Sem release, publicação, update feed ou alteração de instalação local.

## Regressão integrada adicional

Todas as execuções usam o bundle de produção no Linux via test-ci. Cada snapshot é filho direto da fonte congelada e acrescenta apenas .ci-run.json. A seleção usa 27 specs, separadas por jornada, em três execuções, sem mudanças de produto ou instrumentos.

| Grupo | Run | Snapshot | Estado observado no início |
| --- | --- | --- | --- |
| Leitura: entrada, Genesis/Biblioteca, Memória, navegação, Fatos, continuidade, objeto ausente e inspector | [47913136875](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47913136875) | `b8993b59aa417692e6446de0ab47fcebec58d4e1` | IN_PROGRESS |
| Governança: Ownership, histórico, execução/recuperação, recibos e Atividade | [47913154537](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47913154537) | `f22cc36830e449bc7a348fc3558b4a5c1778822a` | IN_PROGRESS |
| Formulários: diálogos, fechamento, inglês, tradução e teclado | [47913174019](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47913174019) | `81e57568afd81cd67da25548b9336b11ce312a2e` | IN_PROGRESS |

### Resultado original e correção

Os três runs originais são terminais: leitura **40/44**, governança **9/22** e formulários **18/18**. Total: **67/84**, 17 negativos preservados. Os arquivos de teste não são a unidade da contagem.

Os logs identificaram expectativas antigas da prévia: abertura de um conteúdo que já está expandido e o nome antigo "Reabrir prévia" em vez da ação que identifica o objeto. A correção dos instrumentos mantém asserções de texto, disclosure, identidade, recibos, efeitos e requisições. Não altera o contrato de execução.

As capturas e o trace originais também demonstraram dois problemas de produto: a origem de Ownership ocupava um cartão redundante antes da primeira regra no viewport de 390 × 900; ao retornar do leitor no cenário nativo de 1024 × 600, o dock cobria parte do botão focado, embora o botão estivesse dentro do viewport. A correção agrupa a fonte da descrição redundante em sua disclosure, preservando a referência, e permite o menor pan de câmera que desobstrua completamente o botão quando houver espaço. As posições do grafo e o zoom não mudam. A câmera de um botão já exposto é preservada. Quatro novos casos unitários verificam ausência de deslocamento, desvio vertical mínimo, desvio lateral e impossibilidade de encaixe completo.

Candidata de produto e instrumentos: `428bf28a2af2c5719c7ef9258ba109051a902ccc`, tree `640e638de06146cb21e119b1539cc048981b0008`. A [qualificação unitária](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924962162) passou 42/42 com 1.926 asserções. Os [guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924850814) e [Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924850898) passaram.

| Grupo corretivo | Run | Snapshot/identidade |
| --- | --- | --- |
| Leitura | [47924900894](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924900894) | `1931c93eb27bd941a43bb136fba506fed8b781be` |
| Governança | [47924919627](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924919627) | `398d5d9eeedff8420b92339888e88ef5347d728f` |
| Formulários e Mapa | [47924946755](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924946755) | `7fe038776c3f26526eb5a9ee127ae046f3e31623` |
| Assistência e tipos | [47924850838](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924850838) | `428bf28a2af2c5719c7ef9258ba109051a902ccc` |

Os três snapshots UI diferem da candidata apenas pela solicitação .ci-run.json. A [PR #1927](https://github.com/gustavomhss/hugr-orchestra/pull/1927) é a trilha corrente.

### Resultado corretivo — qualificação funcional

| Grupo | Resultado terminal | Evidência |
| --- | --- | --- |
| Leitura | 44/44 | [47924900894](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924900894) |
| Governança | 21/22 na primeira correção, 1/1 no caso restante | [47924919627](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924919627) e [47925803398](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47925803398) |
| Formulários e Mapa | 42/42 (18 formulários + 24 Mapa/canvas) | [47924946755](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924946755) |
| Assistência e tipos | 7/7 e typechecks app/E2E aprovados | [47924850838](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924850838) |
| Unidades | 42/42, 1.926 asserções | [47924962162](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47924962162) |

Total **108/108 cenários únicos de UI de produção**, incluindo os 84 casos adicionais e os 24 de Mapa. A prova de governança é composta: o negativo remanescente foi uma expectativa antiga de disclosure fechada após reabrir uma prévia recusada. A alteração final `ad54d62e7727e80f1607b090f99e4d3cabdbb06d` em relação à candidata `428bf28a` toca somente três documentos e esse único teste de feedback; o teste agora verifica que a prévia está expandida, que o conteúdo original permanece integral e que a recusa e a tentativa explícita mantêm a identidade da operação. A rodada negativa permanece disponível; não há alegação de 108/108 em uma única execução.

Revisão solo dos originais positivos do run 47924900894 (artefato 16106722308): a primeira regra de Ownership está completamente visível em 390 × 900, sem rolagem inicial; a origem permanece acessível por sua disclosure. Em 1024 × 600 o botão atlas-route.ts está inteiramente exposto acima do dock depois do retorno do inspector, com zoom 100%, foco retido, zero rolagem nativa e posições dos nós invariáveis. O instrumento testa também a conservação exata da câmera no retorno anterior, quando o botão já estava exposto. O resultado geométrico de compacidade de #1926 não foi alterado.

Não há nova avaliação de agentes, nova execução dos instaladores nativos ou certificação universal de usabilidade. O fechamento funcional acima não substitui as condições de trust de distribuição nem a decisão sobre performance.

## Limites preservados

- C05 encerrado; performance NOT_CERTIFIED / meta de 2 s pendente de aceite, engenharia encerrada por decisão do responsável.
- Não reabrir tarefas históricas pela redação obsoleta de checkpoints R36. Não fechar PRs de outras campanhas sem verificar seu escopo.
- Não modificar o mapa aceito sem regressão ou nova solicitação. Qualquer falha funcional deve ser corrigida com prova própria antes de merge.
- Sem autorização de release estável. Uma nova matriz nativa, se necessária para distribuir a árvore final, exige os bytes produzidos e consumidos nessa própria fonte, mantendo as políticas e proteções anteriores.
