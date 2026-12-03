# Atlas R36 — diagnóstico mínimo e segurança de troca de owner

Status: **IN_PROGRESS / NOT_CERTIFIED**. Branch isolada `atlas-r36-diagnostics`, derivada de `6520c28842e705d4909fa76c96a21d2831e941e5` (R35). Este checkpoint não autoriza merge, release ou alegação de ganho de performance.

## Base imutável de evidência R35

- 306/306 observações, 102 por operação. Bitmap p95 first map 3446,4 ms (meta 2000), cached scope 402,7 ms (meta 500), local selection 428,6 ms (meta 100). Performance global NOT_CERTIFIED.
- Snapshot TTFB p95 1500,3 ms; responseEnd p95 desde navegação 2366,2 ms; cauda por linha responseEnd→DOM p95 1028,1 ms; 31/102 caudas acima de 800 ms. **Não somar/subtrair percentis de distribuições distintas.**
- Snapshot de rede 21.675.423 bytes. Artefato SCIP 433.581.859 bytes no ambiente R35; `readArtifact` mantém leitura fresca + SHA-256 antes de qualquer retorno de digest memorizado. `readCatalogIndex` só reaproveita geração compacta após capturar artefatos e computar identidade. `makeAtlasSnapshotResponse` só testa entrada e cache após `read()`.
- Não existem contadores R35 que comprovem hit ou rejeição do cache. Tamanho de payload isoladamente não justifica elevar budget ou omitir fingerprint.

## Correção funcional independente — owner stale response

A revisão estática R35 encontrou: snapshot do owner A pode concluir, mas review A fica pendente. Após `select(B)`, o abort invalida a review A enquanto o snapshot A já havia sido retornado por `run`. O `Promise.all` A conclui com snapshot antigo + review ausente. Como `life.accepted` foi zerado no select, a comparação anterior `order < life.accepted` não bloqueava A; poderia contaminar o warm e UI do B.

O ajuste de R36 rejeita imediatamente qualquer `refresh` cuja sequência não seja exatamente `life.sequence`, antes de tocar `loading`, warm, estado ou snapshot. Uma regressão usa `Promise.withResolvers` para reproduzir A snapshot-resolvido/review-pendente, iniciar B, concluir A e assegurar que B continua dono do estado até seu snapshot concluir.

**Qualificação ainda necessária:** executar somente os testes `atlas-controller.test.ts` e typecheck focal em GitHub Actions Linux; observar recibos de source SHA, zero falha e ausência de skips não previstos. Não equiparar review estática a gate verde.

## R36 próxima coleta curta — não executada neste checkpoint

Objetivo: obter 3–6 leituras/navegações aquecidas de uma mesma revisão/corpus em Linux para decidir o menor fix. Não disparar benchmark de 306 medições enquanto a causa for desconhecida.

| Ponto | Medir | Precaução |
| --- | --- | --- |
| Captura nativa | `stat`, `readFile`, SHA-256, digest canônico em hit/miss, bytes | leitura e fingerprint frescos permanecem obrigatórios |
| Catálogo | enumerar, capturar dumps, construir chave, cache hit, deserialize/build | identidade inclui root, diretório e artefatos; não reter buffers |
| Handler | tempo `read()` integral e fase de resposta | correlação por request anônimo, sem paths sensíveis |
| Memo resposta | eligible input/rejeição por classe, identity, sameData hit/miss, clone/freeze, serialização e bytes | contadores agregados por execução, sem serializar dados no log |
| Browser | request start/responseEnd, decode/parse, settle de snapshot e review, publicação e DOM útil | relógios separados, correlação por amostra; não usar bitmap como INP |

Instrumentação temporária e **opt-in apenas no CI**, saída JSON estruturada, sem dependências de produção ou logs de conteúdos, paths, tokens ou dados do usuário. Cada medição deve vincular HEAD exato, ambiente, manifesto/corpus, unidade, relógio, modo de cache, linha/amostra e intervalo. Registrar misses, failed/invalid, rejeições por budget e saturações; verificar que a instrumentação não altera bytes do endpoint.

**Decisão pós-coleta:** se leitura/hash domina, estudar redução segura de cópias/trabalho redundante sem eliminar verificação fresca; se cache não admite, corrigir motivo comprovado; se a cauda pós-response domina, isolar parse/schema, modelo e commit DOM. Validar correção por gate focal antes de repetir as 306 amostras.

## Pendências e limites

- **Ainda não há** CI Linux deste commit, amostra curta, trace, ganho causal nem nova certificação de performance.
- Aceite humano AT2-UX-FIND permanece 0/5 e não pode ser simulado. C05 permanece CLOSED.
- PR #1836 permanece intocado/draft; sem merge/deploy.
- Referência: [R35 next bottleneck](../r35/reviews/next-bottleneck.json) e [R35 performance](../r35/performance/README.md).
