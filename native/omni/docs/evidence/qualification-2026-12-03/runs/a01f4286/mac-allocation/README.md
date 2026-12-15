# Alocação dos Macs na tentativa 1

[Estado inicial](initial.json). Usar a API de jobs do Actions para consultar mudanças
posteriores. Os tempos abaixo são da criação até a atribuição ou o cancelamento.
Todos os IDs estão vinculados à execução 49621513285.

- [Build ARM64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285/job/152817831162)
  recebeu a VM após 603 s e passou. O [Lean ARM64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285/job/152825991925)
  recebeu outra após 303 s e passou.
- [Node paralelo ARM64](../node-mac.json), primeiro da fila técnica ARM64, recebeu
  [cancelamento por capacidade](../node-mac-notices.json) após 933 s. O runner ID zero
  e a lista vazia de etapas excluem uma execução parcial. Na [tentativa histórica](../../5c6c4eca/README.md)
  a mesma alocação falhou após o encerramento de todos os demais jobs ARM64 do Mac.
- [Node série Intel](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49621513285/job/152826112551)
  ficou sem runner após 1.520 s, com [aviso de falha de alocação](intel-node.json).
  O Rust série Intel recebeu uma VM após 1.514 s de espera. A fila difere por solicitação.

## Limites de intervenção

Quem atribui uma VM é o GitHub. Não existe etapa de projeto em execução no intervalo
anterior à aquisição da VM. Prolongar o tempo da coleta não recupera o job encerrado.
A configuração aprovada antecipou o pedido do Node, mas a alocação continuou indisponível.
O SHA congelado, a tentativa única e os IDs dos jobs impedem completar as lacunas por
outro workflow. Preservar os jobs restantes.

Os diffs de [calibração](control.diff) e [margem](margin.diff) são propostas inativas.
Eles se aplicam às revisões a01f4286 e 92859fda respectivamente. Se adotados no futuro,
separam a fila técnica dos Macs dos jobs Lean, preservando todas as células, imagens,
ordem técnica, admissão e as três vagas. O custo é aguardar a última VM do grupo Lean
antes de solicitar os Macs técnicos. A sobreposição de solicitações pode pressionar a
fila, porém a tentativa histórica falhou mesmo sem essa sobreposição. Não há garantia de
capacidade nem prova de que essa mudança sozinha resolva o problema. Esses diffs não
autorizam nem acionam uma nova tentativa.

Depois do Lean, o GitHub também cancelou as medições ARM64 de [Rust série](152847435482.json)
e [Node série](152866120311.json) sem atribuir VM. A [medição Rust paralela](../rust-sizes/README.md)
recebeu uma VM e passou. Todas estão na mesma tentativa. A separação de filas sugerida
acima não resolve a indisponibilidade de capacidade por si só.
