# R35 — metadados da execução de performance

[Run 47133493251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47133493251) concluído **SUCCESS**, inclusive cleanup. O log registra **3 passed (29.1m)**. A execução de teste ocorreu entre 15:03:57 e 15:33:07 UTC em 2026-12-03.

A fonte é `b96c055f5f416b246773cc05c07f6239d888f9e0`; o snapshot Linux é `0bcf20c15fb5211da09fd0643662943881ab6c22`. A comparação GitHub prova um único commit adicional, que só adiciona `.ci-run.json`. O request exato está em `request.json`, sem newline acrescentado.

## Artefato remoto

- Nome: `playwright-ubuntu-24.04-1`
- ID: `15744581072`
- Tamanho: `102623017` bytes
- Digest informado por GitHub e pelo upload: `sha256:794b600c90732162380429cd613ec9a640eeeaf4f9cc2adf1ebf42b96e985d8a`
- [Artefato](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47133493251/artifacts/15744581072)
- Criado: 2026-12-03T15:33:12Z; expira: 2026-12-10T15:33:07Z.

O ZIP não foi baixado por esta coleta. O digest remoto está registrado, sem alegar verificação local do arquivo.

## Conteúdo preservado

`run.json` e `jobs.json` preservam as respostas completas da API após a conclusão. `artifactmetadata.json` preserva ID, digest, tamanho e vínculo ao snapshot. `run.initial.json` e `jobs.initial.json` registram a observação inicial em andamento.

`workflow.log.gz` preserva o texto exato retornado pelo conector para o job principal 144349219530; `cleanuplog.gz` faz o mesmo para cleanup 144372319163. Gzip usa mtime zero. Os hashes comprimidos e restaurados constam em `review.json`.

`logged-summaries.json` contém os marcadores BENCHMARK e ATLAS_PERFORMANCE_PARTIAL extraídos do log. O log informa três repetições, cada uma com 102 rawSamples, porém isso não substitui auditoria dos recibos, bitmaps e limpeza presentes no ZIP. Os próprios summaries continuam `NOT_CERTIFIED` e `bitmapReview=PENDING`.

Esta coleta não atribui contagem auditada nem aprovação de performance. Não executou produto/teste/build/typecheck local, não alterou GitHub e não iniciou CI adicional.
