# K4 v4 · revisão ARM64 · margem bloqueada

A [calibração 49621513285](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285)
é a única tentativa do SHA a01f428613ff723700882f682bb8f5ee3bb29b79.
O [plano congelado](../661ca4bf/frozen.json) e o [protocolo](../../../../k4-v4.md)
mantêm os limites. O [preflight](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49623717573/job/152825706363)
é uma verificação de admissão. As duas réplicas dependem de sucesso integral da
calibração. Uma inconclusão impede a margem, mesmo que todas as demais células passem.

## Primeira inconclusão técnica

O [Node paralelo no Windows x64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285/job/152830647442)
comparou a biblioteca padrão com ela mesma. Usou os mesmos 1.000 pares previstos antes
da revisão ARM64. O [recibo](win32-x64-msvc-node-parallel/audit.json) confirmou o
negativo, todas as 20 métricas de PID e a mediana do lote. Apenas total.p95 ficou
inconclusivo. Os p95 foram 165,2346 e 166,7012 ms, uma diferença de +1,4666 ms.
O intervalo vai de −6,8100 a +3,1212 ms, cruzando o teto de +3 ms em 0,1212 ms.
Os limites superiores para blocos de 10, 20 e 50 pares são 3,1212, 2,7504 e 2,6182 ms.
O julgamento exige os três. Não excluir o primeiro bloco nem usar somente o ponto.

Os [dados originais](win32-x64-msvc-node-parallel/control-node-parallel.jsonl) e as
[estatísticas](observations.json) mostram concentração no tempo. Dos 100 lotes acima
do p95 combinado, 59 ocorreram no segundo décimo da série. Em 22 pares, ambos os
braços estavam na cauda. O uso médio observado foi de 3,84 das 4 CPUs. A diferença
dos p95 das somas dos tempos até o PID foi de −0,0318 ms. Essa soma não representa
a duração do lote paralelo. As esperas se sobrepõem.

A VM recebeu um Xeon Platinum 8573C. Na [calibração anterior](../5c6c4eca/observations.json),
com a mesma imagem, Git e Node, a VM tinha um EPYC 9V45 e o limite superior da diferença
era 1,7223 ms. Os registros não isolam o efeito do processador, do escalonamento ou do
Git. O controle não mede uma regressão do Omni. Preservar a série inteira e a decisão.

[Identificadores e hashes dos arquivos verificados](archives.json). O stderr deste
controle estava vazio. Não gerar evidência sintética para completar o arquivo.

## Capacidade macOS ARM64

O [Node paralelo](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285/job/152826180632)
foi o primeiro pedido técnico ARM64 do Mac, conforme aprovado. A [resposta do GitHub](node-mac.json)
mostra início às 19h10min11s UTC e cancelamento às 19h25min44s UTC, 933 s depois.
O [aviso de indisponibilidade](node-mac-notices.json) confirma a falha de infraestrutura.
O runner ID zero e a lista vazia de etapas confirmam que a coleta sequer começou.
A mesma plataforma recebeu runners para o build e o Lean. Não usar essas execuções
como substitutas. Nenhum novo disparo da célula ou da matriz.

Este é um recibo parcial. A matriz tem fail-fast desativado e continua para preservar
os demais resultados. A admissão da margem exige sucesso integral da calibração e
validação dos arquivos originais. Não há qualificação de margem, oficial ou publicação.

[Estado parcial dos jobs às 19h26 UTC](jobs-partial.json). A próxima leitura deve
consultar os mesmos IDs até a consolidação. Não contar jobs de preparo ou build como
células aprovadas.
