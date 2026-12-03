# Coleta representativa R33

Run [47106624728](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47106624728), fonte `8b1fe45b195789ccc5f75b68c389c3eec844e94a`, snapshot `fd09a085ed49ef77597b3d1c33173d2858f7190b`. O snapshot acrescenta apenas `.ci-run.json` à fonte instalada.

## Resultado e escopo

Os três testes passaram, com 306 observações, 102 por operação, zero falhas, skips, retries ou flaky. A [revisão numérica](review.json) contém 4.181 verificações, os 204 vínculos Event Timing e os 102 recursos HTTP do snapshot. O p95 usa a 97ª posição das 102 amostras de cada operação, sem média dos percentis por repetição.

| Operação | Meta | Bitmap p95 | DOM p95 | Event Timing p95 |
| --- | ---: | ---: | ---: | ---: |
| Primeiro mapa | 2.000 ms | 3.497,3 ms | 3.350,4 ms | Não aplicável |
| Escopo em cache | 500 ms | 384,9 ms | 144,1 ms | 116–124 ms |
| Seleção | 100 ms | 406,4 ms | 188,5 ms | 92–100 ms |

O primeiro mapa permanece acima da meta. O escopo tem suporte numérico inclusive no limite superior de bitmap. A seleção tem suporte suplementar no Event Timing, com limite superior exatamente em 100 ms; o bitmap primário continua acima de 100 ms. Os relógios não são intercambiáveis, nenhum overhead foi descontado e não foi concedida certificação física/global ou aceite humano.

A [revisão visual](image-review.json) verifica a integridade dos 306 PNGs. Foram vistos diretamente 22 arquivos, cobrindo as 15 classes de bytes/RGB; os outros 284 foram ligados por comparação completa de bytes, sem contar como inspeções independentes. Os recibos originais mantêm seus campos `bitmapReview` inalterados. O estado de revisão visual no auditor numérico descreve somente o escopo daquele auditor; a revisão visual independente está neste arquivo separado.

## Restaurar os originais

O [manifesto de preservação](preservation.json) registra os 354 membros do ZIP do CI. O [arquivo](r33-performance-originals.tar.xz) mantém todos eles, sem exclusões ou deduplicação. Verificar tamanho e SHA256 do arquivo e, após extrair, os hashes de cada membro. Somente os metadados do cabeçalho tar foram normalizados; conteúdo e caminhos originais permanecem iguais.

O ZIP original tinha 102.565.728 bytes e SHA256 `2ad4bdbb0858bc0fa292468b7dba81aac6a35918ccf92a6f771b26449e4ce558`. O tar.xz tem 3.736.844 bytes e SHA256 `acc0c076d12ea0405f34b5523396ef5b5df829bd4c2f753900067dae2671b42c`. Todos os 354 membros foram restaurados e conferidos antes da publicação.

## Reproduzir a análise offline

Extrair o [pacote do auditor](r33-performance-auditor.tar.xz) e executar somente o analisador de dados:

```bash
python r33-performance-auditor/analyze_performance.py /caminho/dos/originais-extraidos --output /caminho/fora/do-artefato/review.json
```

O pacote contém Python da biblioteca padrão, o contrato fixado e quatro JSON de protocolo/histórico. Não inicia produto, benchmark, testes, build, typecheck, subprocessos ou rede. O [manifesto da análise](analysis-manifest.json) registra hashes, dependências, o nome original do relatório final (`r33-performance-final-review.json`, publicado aqui como `review.json`) e os intermediários substituídos. A correção do parser dos registros BENCHMARK não alterou evidência ou critério.

Os [metadados completos](github-metadata.json), os [vínculos resumidos](github-evidence-metadata.json) e o [log do workflow](workflow.log.gz) permanecem separados dos dados originais. Fontes e corpora R32/R33 diferem; a comparação histórica é descritiva e não atribui ganho causal a uma alteração isolada.
