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

## Retomada e ledger

O handoff [95f9bff](https://github.com/gustavomhss/hugr-orchestra/blob/95f9bffce8ede2c5958e160e67da0c76331e5485/docs/specs/atlas-2/execution/HANDOFF-CODEX-R36.md) permanece o registro dos critérios. Este checkpoint é posterior às notas de preparação acima.

| WP | Owner | Estado | Evidência e próxima ação |
| --- | --- | --- | --- |
| R36-A | QA UI | PASS | [Baseline](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191108603) publicou `old-project` na asserção prevista. [R36 exato](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191108912) 17/17, [tipos](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191109061) 1/1. As duas falhas adicionais foram reproduzidas no [baseline pareado](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191484269). Com cancelamento e publicação atômica, a [UI combinada](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47192823501) passou 41 testes unitários e 4 de Solid real, incluindo ambas as trocas reentrantes. |
| R36-B | Backend | PASS | Captura, catálogo e resposta instrumentados em `165df28` e `77ecc21`. O [gerador Linux 47191864716](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191864716) produz o boundary usado pela coleta. |
| R36-C | UI/performance | PASS | A spec curta correlaciona os GETs reais de três navegações aquecidas com o servidor, o SDK e o DOM. Seleção tem observações suplementares. |
| R36-D | Integração | PASS | Resolução isolada `7754950fd5cf523824c581afa77915756bd62f2d`, com pais `0a86e51` e `d0ba856`. Revisão estática independente aprovou o delta do conflito. [Paridade do boundary](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191514115) e [Atlas quality](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191514565) passaram. Composição qualificada para atualizar o draft principal sem merge em dev. |
| R36-E | Coordenação e revisor independente | PASS | [Coleta Linux e auditoria](performance/) com três amostras aquecidas. Seleção suplementar parcial. |
| R36-F | Backend | PASS | Digest de testemunha Git idêntica, validação de arrays densos, provas de subárvores imutáveis e reaproveitamento de índice reverso de Ownership. Revisão estática e [gates focais](qualification/candidate-gates.json) passaram. A [segunda coleta curta](performance/) confirmou a remoção de um digest, com redução de elegibilidade e igualdade combinadas por amostra nesta observação. A comparação de CPU/corpus não prova ganho causal de ponta a ponta. |
| R36-G | QA e revisor independente | FAIL nas metas primárias de mapa e seleção | [Gates focais](qualification/candidate-gates.json) e [306 amostras](performance/) concluídos em Linux. Escopo dentro do limite. Mapas e seleções visualmente íntegros, com p95 de bitmap acima das metas de 2.000 e 100 ms. |
| R36-H | Coordenação | PASS para consolidação | Candidato no draft #1836 sem conflito. Performance NOT_CERTIFIED, RES-05 OPEN, C05 CLOSED, AT2-UX-FIND 0/5 e autorização de merge pendente. Campanha IN_PROGRESS / NOT_GRANTED. |

O conflito do #1836 se reproduziu contra `dev` em `d0ba856b5a3d6c467f1c5dc916cbd5906b746f25` nos mesmos três arquivos com o head histórico e com R36. O reader de Genesis e seu JS gerado ficaram idênticos aos blobs de `dev` de #1847/#1853. O manifesto de referência reteve uma única entrada Genesis, as inclusões de workspace Ownership e Impact e a retirada da entrada de impacto que ganhou consumidor. O total conferido por revisão estática foi 38 módulos, 115 exports sem consumidor e quatro módulos alcançados por tipos.

O baseline negativo tem a fonte `a9abca82d6a5c41127776c3279641e7e83481e08` e mudou exclusivamente o teste de UI em relação a `6520c28`. O snapshot `3c07b1b55213157ee8119d96131d3631929e558e` acrescentou exclusivamente o request de CI. O log registra 0 pass e 1 fail na expectativa `not.toBe("old-project")`.

Ownership fria segue a evidência histórica separada. O contrato RES-05 fixa metas quantitativas só para seleção, escopo em cache e primeiro mapa. O perfil R32 identificou a construção repetida do índice reverso de símbolos no mesmo read. O delta `4439818` reutiliza o índice da leitura na verificação e preserva o construtor independente. O [gerador Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47191866476) passou e os artefatos `mine.js` e `surface.js` foram importados com verificação dos hashes e da proveniência. O primeiro [perfil](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47194404368) falhou antes de iniciar a captura nativa. A normalização do request removia a quebra de linha do snapshot, incompatível com o check de árvore limpa do fixture. O [request normalizado](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47195999962) mantém a mesma fonte de produto e remove essa diferença. O primeiro resultado permanece falha.
