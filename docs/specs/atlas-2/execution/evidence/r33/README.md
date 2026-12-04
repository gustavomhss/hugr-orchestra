# Evidências R33

Este índice acompanha [CURRENT](../../CURRENT.md), [RESUME](../../RESUME.md) e o [vínculo de fontes/gates](source-and-gates.json). Os resultados e seus limites permanecem associados às fontes executadas; a coleta representativa 47106624728 concluiu com 306/306 observações e mantém seus resultados vinculados à fonte 8b1fe45.

## Diretórios canônicos

| Diretório | Conteúdo e entrada principal |
| --- | --- |
| [snapshot-profile](snapshot-profile/r33-snapshot-analysis.json) | Diagnóstico real: três perfis, recibos, corpos HTTP originais, metadados de execução e revisão do fingerprint do índice. |
| [ui-refresh](ui-refresh/r33-refresh-review.json) | Prova focal de AtlasPage com HTTP/SSE sintéticos: revisão, recibo, dois PNGs originais, runtime e metadados. |
| [qualification](qualification/review.json) | Qualidade, produtor, consumidor, tipos, revisão estática, equivalência de produto, artefato oficial e logs. |
| [performance](performance/review.json) | Coleta representativa R33 completa, revisão numérica e visual, todos os 354 membros originais e método offline. |
| [browser-profile](browser-profile/r32-browser-profile-preservation.json) | Originais R32 divididos em três partes, manifesto, análise do probe e método Python. Repeats contaminados permanecem separados da análise. |

O [manifesto dos originais R33](manifest.json) mapeia os caminhos dos artefatos para os arquivos preservados em snapshot-profile/ e ui-refresh/. Corpos aquecidos e attachments com bytes idênticos apontam explicitamente para uma única cópia. Os recibos e análises conservam seus caminhos registrados; esse manifesto resolve os aliases. Não são propostos arquivos tar adicionais de snapshot/refresh nem cópias repetidas das análises ou da proveniência.

## Entradas de revisão

- Snapshot: [análise](snapshot-profile/r33-snapshot-analysis.json), [recibo](snapshot-profile/atlas-snapshot-diagnostic-receipt.json) e [fingerprint do índice](snapshot-profile/r33-index-fingerprint-review.json).
- UI: [revisão focal](ui-refresh/r33-refresh-review.json), [recibo](ui-refresh/atlas-snapshot-refresh-receipt.json) e [metadados GitHub](ui-refresh/github-evidence-metadata.json).
- Qualificação: [revisão](qualification/review.json), [proveniência oficial](qualification/producer-provenance.json), [delta verificado](qualification/producer-verified-changes.json), [revisão estática final](qualification/final-static-review.json), [equivalência 8b1/537e](qualification/measured-integration-binding.json) e [manifesto dos logs](qualification/logs-manifest.json).
- Probe: [análise em texto](browser-profile/probe-cost-analysis.md), [dados](browser-profile/probe-cost-analysis.json), [método](browser-profile/analyze_probe.py) e [manifesto R32](browser-profile/r32-browser-profile-preservation.json).

## Restaurar R32

Concatenar as três partes na ordem de `archiveParts` do [manifesto R32](browser-profile/r32-browser-profile-preservation.json), conferir `archiveBytes`/`archiveSha256` e então extrair o tar.xz. A divisão é somente de transporte; os bytes do arquivo original permanecem inalterados. Não confundir os originais das três repetições com a população usada na análise do probe: apenas o primeiro repeat limpo participou da atribuição.

Para reproduzir a análise offline do probe, copiar o diretório extraído `packages/app-shell/e2e/test-results/performance/atlas-atlas-browser-profil-1ae77-ic-probe-production-channel-chromium` para `browser-profile/repeat0/`, ao lado de `analyze_probe.py`. O método lê apenas os arquivos capturados e reescreve `probe-cost-analysis.json`; não inicia produto, benchmark ou testes. As repetições com sufixos `repeat1` e `repeat2` ficam fora dessa análise.

## Limites de continuidade

A fonte instalada do candidato é `8b1fe45`; a composição limpa é `537eada`, com quatro arquivos e qualificação funcional. O consumidor passou na tentativa 2, preservando a falha anterior de Setup Bun. O gate combinado cobre E2E; a verificação adicional passou e é redundante. No atlas-guard 537e, somente o detector executou; build/Own guard skipped não acrescentam prova funcional.

O benchmark 47106624728 concluiu no snapshot `fd09a085ed49ef77597b3d1c33173d2858f7190b`, com 306/306 observações. P95 bitmap: mapa 3.497,3 ms, escopo 384,9 ms, seleção 406,4 ms. Event Timing: seleção 92–100 ms, escopo 116–124 ms. Primeiro mapa acima da meta; suporte numérico suplementar da seleção no limite, sem certificação física/global. Humanos 0/5, performance NOT_CERTIFIED e campanha IN_PROGRESS/NOT_GRANTED permanecem separados do gate técnico RES-07. A busca histórica de C05 está CLOSED. Nenhum resultado foi alterado nesta reconciliação de caminhos.

O log nativo original usa `snapshot-profile/atlas-native.log.gz`. O manifesto distingue o hash dos bytes compactados e o hash original; todos os aliases de log são resolvidos após descompactar. O finding de publicação do arquivo solto foi preservado em `qualification/checkpoint-guard-attempt1.log.gz`.

A correção do log passou nos guards 47110920794 e no detector Atlas 47110920678, fonte9898d77. A evidência da falha anterior permanece preservada.
