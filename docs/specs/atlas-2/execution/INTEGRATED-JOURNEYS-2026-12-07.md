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

O resultado inicial não é aprovação; registrar resultados terminais, casos efetivos, falhas, imagens e escopo antes de concluir a rodada. Não somar contagem de arquivos a contagem de testes. As provas sintéticas e assistivas não equivalem a uma nova avaliação de agentes nem a uma nova execução dos instaladores nativos.

## Limites preservados

- C05 encerrado; performance NOT_CERTIFIED / meta de 2 s pendente de aceite, engenharia encerrada por decisão do responsável.
- Não reabrir tarefas históricas pela redação obsoleta de checkpoints R36. Não fechar PRs de outras campanhas sem verificar seu escopo.
- Não modificar o mapa aceito sem regressão ou nova solicitação. Qualquer falha funcional deve ser corrigida com prova própria antes de merge.
- Sem autorização de release estável. Uma nova matriz nativa, se necessária para distribuir a árvore final, exige os bytes produzidos e consumidos nessa própria fonte, mantendo as políticas e proteções anteriores.
