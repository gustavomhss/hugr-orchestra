# R35 — Guards do checkpoint final

## Resultado no HEAD publicado

Os workflows automáticos próprios do head `6520c28842e705d4909fa76c96a21d2831e941e5` (árvore `6d45276a808478ecd029e7c462a0d0901eb5d41b`) concluíram **SUCCESS**:

- [Guards — run 47144045500, job 144387041334](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144045500): 78 regras, 1038 paths do PR inteiro, **0 gates, 176 warnings, 0 errors**.
- [Atlas guard — run 47144045458, job 144387040713](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144045458): detector passou, sem alteração em paths Own; setup, build e execução funcional Own ficaram **skipped**.

Esta prova é dos runs acima para **6520c288**. Não reatribui checks do head intermediário d38334b.

## Bases e vínculo

Ambos os jobs fizeram checkout do merge sintético `0f6d031ac9c97d6b1a6d665923004859217de1cb`, árvore `27be3732e65f1eed0df593d4a85e8cb333b0051d`, com parents `b2437db1424a31351863ceda6c2920119cd4ab83` e `6520c28842e705d4909fa76c96a21d2831e941e5`.

O Guards recebeu `BASE=origin/dev`; seu runner usa merge-base com o checkout. A base efetiva das regras é b2437db. O Atlas detector recebeu explicitamente `BASE_SHA=528d34c0873a1286f9d7b18ca2bebe6dd16982bb` do evento PR e `HEAD_SHA=6520c28842e705d4909fa76c96a21d2831e941e5`. A diferença está preservada, sem tratar os campos como intercambiáveis.

A comparação imutável do parent d38334b com 6520c288 mostra um commit adicional e 128 paths, todos em `docs/`; não houve mudança de produto nesse checkpoint.

## Findings e estado observado

O PR inteiro teve 134 `binary-added`, 27 `large-file`, 13 `test-timeout-raised` e 2 `dep-new-added`. A interseção com os 128 paths finais contém 25 findings: 23 arquivos binários de evidência e 2 arquivos grandes. Nenhum gate falhou. O aviso de depreciação Node 20 pertence ao runner e não aos 176 findings.

Após conclusão dos checks, o PR foi observado com `head=6520c288`, `draft=true`, `mergeable=true` e `mergeable_state=clean`. Isso não constitui autorização para merge.

## Recibo preservado

Os logs gzip preservam exatamente o texto UTF-8 retornado pelo conector, incluindo timestamps, BOM e escapes, com mtime zero. `review.json` registra hashes comprimidos e restaurados. `github-metadata.json` contém commits, run metadata completa, jobs/passos e o estado observado do PR. `source-bindings.json` preserva a comparação do checkpoint; `findings.json` preserva todos os warnings e a atribuição final.

Este recibo ficou apenas local: não houve publicação, mutação GitHub nem CI adicional. Não substitui performance, sessões humanas, ownership cold ou execução funcional Own. Nenhum guard, produto, teste, build ou typecheck foi executado localmente.
