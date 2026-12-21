# R35 — Guards do head intermediário

## Resultado

Os dois workflows automáticos do PR #1836 concluíram **SUCCESS** para `d38334b270acd08e11c1f2425f647ce462f68886` (árvore `f1ff9ffc179838d45d3caeb213f51dff1acceaee`). O checkout Linux executou o merge sintético `3be6e2ed5d9b9fde84c4e0cd3c5125ffb94470b8`, com parents `b2437db1424a31351863ceda6c2920119cd4ab83` e o head do PR.

- [Guards — run 47134278156](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47134278156): 78 regras, 912 paths do PR inteiro, **0 gates, 151 warnings, 0 errors**.
- [Atlas guard — run 47134278124](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47134278124): detector passou; não encontrou paths Own alterados. Setup, build e execução funcional Own ficaram **skipped**.

## Base efetiva

O Guards recebeu `BASE=origin/dev`. Seu runner resolve `merge-base(origin/dev, HEAD)`. O log registra checkout do merge sintético sobre `b2437db`; esse commit é parent direto do checkout. A base efetiva das regras é `b2437db1424a31351863ceda6c2920119cd4ab83`. O preflight verificou que runner, config e regras relevantes não mudaram desde `528d34c0873a1286f9d7b18ca2bebe6dd16982bb`.

O evento/API do PR ainda registrava `base.sha=528d34c0873a1286f9d7b18ca2bebe6dd16982bb`. O detector Atlas usa explicitamente esse campo; seu log confirma essa BASE_SHA e HEAD_SHA d38334b. Os dois workflows não usam o campo base da mesma forma.

A primeira resposta transitória de mergeabilidade foi substituída por `mergeable=true`, novo merge 3be6e2ed e estado `unstable` enquanto os checks ainda rodavam. Não se afirma estado posterior de mergeabilidade nem autorização para merge.

## Warnings

O PR inteiro teve 111 `binary-added`, 25 `large-file`, 13 `test-timeout-raised` e 2 `dep-new-added`. A interseção com os 54 paths recém-compostos (7 de produto e 47 de documentação) contém somente dez findings de evidência R34: nove arquivos binários e uma parte de arquivo acima de 1 MB. Nenhum desses findings atinge os sete paths novos de produto. O aviso Node 20 vem do runner e não integra os 151 findings.

`findings.json` contém todos os findings e a atribuição incremental. Nenhuma regra, waiver ou label foi modificada.

## Provas e limites

Os arquivos `guards-job.log.gz` e `atlas-guard-job.log.gz` preservam exatamente o texto UTF-8 retornado pelo conector, incluindo timestamps, BOM e escapes. Gzip usa mtime zero. `review.json` registra hashes comprimidos e restaurados; `github-metadata.json` contém vínculo commit/árvore/merge, runs, jobs e passos.

Esta prova vale para o head intermediário d38334b. Um checkpoint posterior exige seus próprios checks. Não substitui performance, sessões humanas ou ownership cold. Nenhum guard, teste, build ou typecheck foi executado localmente e nenhum novo CI foi iniciado.
