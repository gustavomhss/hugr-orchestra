# Continuidade da execução — mapa das evidências

Os recibos mantêm a fonte realmente executada. A fonte candidata final do
produto é `1ab5f4e3cd34ee5f685a55c341dd7cf4ed1bf2d1` (B4), árvore
`a639c021c696802283b8f99cec6427024aadaf60`. A publicação posterior acrescenta
somente documentação e evidência a essa fonte.

## Resultado e origem

| Arquivo | Uso |
| --- | --- |
| [qualification.json](qualification.json) | Resumo verificável da composição final, classes de evidência e limites. |
| [journeys.json](journeys.json) | Gate UI32, seleção real de casos, fontes e manifestações de captura. |
| [capture-inventory.json](capture-inventory.json) | Inventário dos PNGs originais do gate UI; cópias de attachments não contam novamente. |
| [native-journey.json](native-journey.json) | Uma jornada UI → HttpApi real, corpus isolado, escrita e recuperação. |
| [native-capture-inventory.json](native-capture-inventory.json) | Quatro PNGs da prova nativa, com geometria automática NOT_COLLECTED. |
| [types.json](types.json) | Caso combinado dos sete pacotes, incluindo app E2E; Omni N/A, zero spawns. |
| [source-b4-guards.json](source-b4-guards.json) | Guards da fonte B4, dois avisos preservados e Own NO_OP. |
| [visual-review.json](visual-review.json) | Imagens efetivamente abertas pelo root, observações, hashes e dívida visual. |
| [native-visual-review.json](native-visual-review.json) | Revisão nativa independente, limites de enquadramento e espaçamento ainda aberto. |

Os arquivos `raw-atlas-ownership-native-{journey,host,lifecycle}.json`
preservam os recibos originais do navegador, host e encerramento do processo.
O [índice nativo](native-evidence-files.json) conserva os caminhos originais
dos membros do ZIP e seus hashes; os arquivos brutos publicados aqui mantêm
os mesmos bytes.

## Caminhos internos dos recibos preservados

Os nomes internos dos resumos conservam o contexto do artefato ou do diretório
de análise original. Não são resolvidos implicitamente contra esta pasta.
O [mapa por run](receipt-file-map.json) liga cada resumo ao inventário correto,
com hashes, preservando os bytes dos originais.

| Run | Resumo publicado | Inventário correspondente |
| --- | --- | --- |
| 47276473760 | [interim-ui.json](interim-ui.json) | [interim-ui-capture-inventory.json](interim-ui-capture-inventory.json) |
| 47276480764 | [native-negative.json](native-negative.json) | [native-negative-capture-inventory.json](native-negative-capture-inventory.json) |
| 47277209295 | [interim-native.json](interim-native.json) | [interim-native-capture-inventory.json](interim-native-capture-inventory.json) |
| 47278941962 | [feedback-baseline.json](feedback-baseline.json) | [feedback-baseline-capture-inventory.json](feedback-baseline-capture-inventory.json) |
| 47279061036 | [interim-b3-ui.json](interim-b3-ui.json) | [interim-b3-ui-capture-inventory.json](interim-b3-ui-capture-inventory.json) |
| 47279067732 | [interim-b3-native.json](interim-b3-native.json) | [interim-b3-native-capture-inventory.json](interim-b3-native-capture-inventory.json) |
| 47281496265 | [lifecycle-baseline.json](lifecycle-baseline.json) | [lifecycle-baseline-capture-inventory.json](lifecycle-baseline-capture-inventory.json) |
| 47281652081 | [journeys.json](journeys.json) | [capture-inventory.json](capture-inventory.json) |
| 47281658134 | [native-journey.json](native-journey.json) | [native-capture-inventory.json](native-capture-inventory.json) |

## Negativos e intermediários

- [baseline.json](baseline.json): quatro falhas de UX em A, com produto igual
  à base; nenhum percurso positivo completo.
- [feedback-baseline.json](feedback-baseline.json) e
  [análise](feedback-baseline-analysis.json): recusa fora do viewport em A2;
  duas capturas incompletas, sem alcançar o retry.
- [lifecycle-baseline.json](lifecycle-baseline.json) e
  [análise](lifecycle-baseline-analysis.json): a resposta do workspace
  descartado tira B da rota; uma captura declarada incompleta e um diagnóstico.
- [native-negative.json](native-negative.json) e
  [análise](native-negative-analysis.json): o primeiro caso nativo escreveu
  os arquivos, mas não chegou a Atividade por locator incorreto; cleanup com
  import não exportado. Esses defeitos pertenciam à prova.
- [types-negative.json](types-negative.json): import não exportado e seis
  acessos opcionais sem guarda no runtime novo. Não é passe de sete pacotes.
- Arquivos `interim-*` e `source-b1/b2/b3-guards.json`: resultados das fontes
  intermediárias, sem promovê-los a uma execução posterior.
- [evidence-classification-erratum.json](evidence-classification-erratum.json):
  corrige a classificação do corpus de leitura no resumo UI30, preservando
  o original. Corpus derivado do checkout não é replay do acervo Genesis.
- [static-review-lifecycle.json](static-review-lifecycle.json): achado estático
  e correção mínima, anteriores à reprodução empírica de A3.
- [dispatch.json](dispatch.json): requests e snapshots; um disparo por snapshot.

## Limites de conservação e de aceite

Os ZIPs completos ficam nos artefatos dos runs, com tamanhos, SHA-256 e
expiração publicados nos recibos. Nesta rodada os artefatos finais expiram
em 2026-12-11 segundo o GitHub. Esta pasta preserva os relatórios, inventários,
recibos nativos brutos e os PNGs selecionados para inspeção; não contém os
ZIPs completos nem todas as capturas das matrizes anteriores.

Um hash conferido não equivale a inspeção visual. Uma captura incompleta
não vira jornada positiva porque seus pixels coincidem com outro run.
O registro de revisão distingue observações de captura e conteúdos únicos.
A imagem não comprova bytes gravados, ausência de escrita ou uso humano;
essas afirmações exigem os recibos correspondentes.

Acervo arquivado: nenhum replay novo. Instância instalada e dados ao vivo:
nenhuma nova jornada. Uso humano: 0/5, sem aceite. O bloqueio de navegador
citado é o registro anterior de ERR_CONNECTION_REFUSED, não uma tentativa
nova. Acabamento visual NOT_ACCEPTED; C05 CLOSED; performance CLOSED /
NOT_CERTIFIED; meta de 2 s PENDING_ACCEPTANCE.
