# Atlas — qualificação final do refinamento de UX

**Observação:** 2026-12-04T22:13:36Z. **Fonte de produto:** `4be7b70609c36b08948a16fb94bfd283a4f0dc1a`.
**Estado:** aprovação técnica das quatro lanes listadas para esta fonte exata.
**PR:** [#1877](https://github.com/gustavomhss/hugr-orchestra/pull/1877), observado aberto e draft.

Este registro complementa o recibo inicial [qualification.initial.json](qualification.initial.json), que preserva as 34 aprovações e 11 falhas da primeira rodada. Nenhum registro histórico foi alterado pelo coletor. O [recibo estruturado](qualification-final-round.json) contém os manifestos de seleção, vínculos Git, jobs, resultados e metadados dos artefatos.

## Resultados

| Lane | Resultado | Run | SHA executado | Job |
| --- | --- | --- | --- | --- |
| ui | 45/45 | [47394354839](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47394354839) | `43a246430c3efce9c3b60cc1e77ec6c63518fd61` | 145255782360 |
| native | 2/2 | [47394363073](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47394363073) | `253c56689efcc2e19cfaf13a254ef2c60e7354e1` | 145255809824 |
| types | 1/1 | [47394369742](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47394369742) | `f07fa86ee30ac00654bce6211a595be6fae61c36` | 145255835069 |
| palettes | 16/16 | [47394378689](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47394378689) | `608101e1bf543d29d847258f65ea8426ce205f81` | 145255864281 |

Todos os jobs foram executados em `ubuntu-24.04`, tentativa 1, e encerraram com `completed / success`. Os resultados foram conferidos nos logs dos jobs. Tipos inclui a superfície E2E e os sete pacotes combinados; paletas inclui a paridade entre estilos distribuídos e a saída do gerador.

## Vínculo com a fonte

A árvore do produto é `82a14d5c062c8d7cf6852014567212be6fda0519`.

Cada SHA executado tem exatamente um commit adicional sobre `4be7b70609c36b08948a16fb94bfd283a4f0dc1a`, com esse SHA como único parent. Em cada comparação, `ahead_by=1`, `behind_by=0` e o único arquivo adicionado é `.ci-run.json`. Não há alteração de código de produto entre a fonte e os snapshots qualificados. Os manifestos completos estão no JSON.

Os jobs de cleanup concluíram a exclusão das branches temporárias. Os SHAs e runs permanecem referenciados neste recibo.

## Artefatos

| Lane | Artifact ID | Bytes | Digest informado pelo GitHub | Expiração |
| --- | --- | --- | --- | --- |
| ui | 15872078150 | 221715070 | `sha256:3a756ee82751bd3405e1bc8a817c34442b824da412395c2eb73530e8f6f1d33d` | 2026-12-11T18:14:29Z |
| native | 15872238021 | 7255518 | `sha256:efed4b39cb113a7491db784ac7f19c56b9adb8ef6b6c846416615473fdd0e819` | 2026-12-11T18:10:03Z |

Tipos e paletas não publicaram artefatos. Os IDs, tamanhos e digests acima foram lidos da API de artefatos, com `expired=false` no momento da consulta. Este coletor não baixou os ZIPs nem recalculou seus hashes; inspeção visual e verificação independente de bytes devem ter recibo próprio.

## Guards

- [`guards`, job 145255793383](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47394358335/job/145255793383): **executado**, 78 regras, 114 caminhos alterados, zero achados de gate, zero avisos e zero erros.
- [`atlas own-snapshot guard`, job 145255793433](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47394358362/job/145255793433): **NO_OP**. O log registra `No Own-anchored path changed; nothing to guard.` A conclusão verde deste job não é prova funcional.

Os dois runs vinculam o HEAD `4be7b70609c36b08948a16fb94bfd283a4f0dc1a` à base `a95594df5bf64622c873348ba9b71f038f0d888f`.

## Estado da integração na consulta

O PR reportou `mergeable=true` e `mergeable_state=clean`, mas seu campo de base ainda apontava para `a95594df5bf64622c873348ba9b71f038f0d888f`.

A branch `dev` consultada diretamente já estava em `ba79d1dd7c6e0c1679305a336c81eeb6a0f4803a`, protegida. A comparação live-dev → fonte é divergente: cinco commits à frente e um atrás, com merge-base `a95594df5bf64622c873348ba9b71f038f0d888f`. O commit novo em dev é `test(omni): qualify Linux contracts and native workloads (#1843)`.

A listagem ampla de arquivos do delta de dev atingiu o limite de 300 e não foi usada para concluir ausência de sobreposição. Em consultas adicionais, sem truncamento, foram comparados os hashes Git completos das três áreas que contêm **todos os 114 caminhos alterados pelo PR**:

| Área | Hash de subárvore idêntico em a95594df e ba79d1dd |
| --- | --- |
| `packages` | `c17d97ac90e53c814539e921fdf06bd3eda3a89b` |
| `docs/guides` | `17729bffabb3131b3a41cb99c38294dfe067ab24` |
| `docs/specs/atlas-2` | `24270423ffb5a5b14a32e03a3d9759f810780ae5` |

**As áreas completas que recebem o incremento Atlas não mudaram no dev posterior.** A qualificação original pode ser reaproveitada para essas áreas, desde que a composição preserve seus conteúdos. O commit composto deve ter os próprios guards e o merge deve produzir recibo separado. A igualdade de áreas não equivale a uma qualificação de comportamento de todo o monorepo.

O [ruleset dev-safety 25919324](https://github.com/gustavomhss/hugr-orchestra/rules/25919324) está ativo para `refs/heads/dev`: bloqueia atualização sem fast-forward e exclusão, sem bypass para o usuário atual. Esse ruleset não lista status checks ou reviews obrigatórios. A proteção clássica da branch não foi lida; não se infere que outras regras sejam inexistentes.

## Limites preservados

- A UI de produção e os percursos nativos foram qualificados em Actions Linux. Isso não valida o Desktop instalado do responsável.
- O coletor não localizou parecer visual final publicado na pasta de evidências inspecionada. Qualquer parecer final recuperado ou produzido deve ser anexado separadamente.
- Aceite visual: **USER_REJECTED / OPEN**. Sessões humanas: **0/5**. Aceite global: **NOT_GRANTED**.
- C05: **CLOSED**. Engenharia de performance: encerrada; resultado **NOT_CERTIFIED**, meta do mapa **PENDING_ACCEPTANCE**.
- Nenhum teste, build, typecheck, execução de produto ou nova medição foi executado localmente. Nenhum run novo, write remoto, release ou deploy foi realizado por este coletor.

## Uso na documentação final

Atualizar `CURRENT.md`, `UX-IMPLEMENTATION.md` e o corpo do PR para apontar este recibo final e o parecer visual que for efetivamente publicado, mantendo a primeira rodada e suas falhas intactas. Mudanças somente documentais posteriores devem ser distinguidas da fonte de produto qualificada. O merge e seu SHA terão recibo próprio quando ocorrerem.

