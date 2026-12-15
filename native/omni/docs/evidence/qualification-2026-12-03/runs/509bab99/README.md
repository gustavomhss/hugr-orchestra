# K4 v4 · dimensionamento concluído, campanha inconclusiva

**23 de 25 configurações cabem no tempo de uma VM segundo o modelo de planejamento.**
O resultado descreve capacidade estimada. Nenhuma célula passou por qualificação v4.
Dois casos técnicos em série no Mac Intel impedem iniciar a matriz inteira. O impedimento
persiste retirando a reserva operacional de 30 minutos e 30%. As duas VMs independentes
por alvo resolvem a exigência de modelos distintos, preservando a obrigação de a série
inteira caber em cada uma delas.

- [Protocolo prospectivo](https://github.com/gustavomhss/hugr-orchestra/blob/e2259ad22d7e1c11613513048926ec53535823dc/native/omni/docs/k4-v4.md)
  congelado antes do diagnóstico e do dimensionamento. SHA-256 do arquivo
  `377ccc5b2444750bdbe8764a98fee42b3c8b4f66cc2f5121368fc87d1f843cef`.
- [Execução Linux 49458540945](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49458540945/job/152249577432)
  na tentativa 1, [código e testes](https://github.com/gustavomhss/hugr-orchestra/tree/509bab997dee0258b07508c4bc20c082fd672556/native/omni/scripts/k4-v4).
  Cinco testes sintéticos passaram, incluindo postos com braços separados, margens de 1 ns
  e troca de braços somente na simulação. O leitor reproduziu os 45 controles técnicos e os
  cinco controles de Lean contra os respectivos juízes, hashes e recibos.
- [Resultados por N, bloco, execução e métrica limitante](design.json) e [digest do ZIP](artifacts.json).
  Os cálculos usam o tempo do recibo histórico mais demorado por configuração. A razão
  limitante é o posto 3892 de 4096 das diferenças absolutas simuladas divididas pelo orçamento,
  selecionando a maior razão entre métricas, gravações e tamanhos de bloco.
  O valor precisa ser inferior a 1 para o tamanho de amostra ser selecionado.

## Pares medidos planejados por VM

Cada quantidade exclui os 30 pares de aquecimento. O Lean repete a quantidade em cada um
dos três fluxos. Um número na tabela expressa dimensionamento e não aprovação.

| Alvo | Node série | Node paralelo | Rust série | Rust paralelo | Lean por fluxo |
|---|---:|---:|---:|---:|---:|
| Linux x64 | 1.000 | 1.000 | 1.000 | 16.000 | 1.000 |
| Mac ARM64 | 24.000 | 4.000 | 4.000 | 1.000 | 1.000 |
| Mac Intel | sem N até 128.000 | 48.000 | 64.000 fora da janela | 10.000 | 1.000 |
| Windows x64 | 1.000 | 1.000 | 24.000 | 64.000 | 1.000 |
| Windows ARM64 | 10.000 | 12.000 | 2.000 | 4.000 | 1.000 |

No Windows x64, o Rust paralelo projeta 343 minutos com a reserva. A simulação não
garante a duração em uma nova VM, a estabilidade da cauda ou a aprovação do controle.

## Por que a série do Intel bloqueia

A regra de planejar pelo pior histórico foi uma decisão de implementação anterior ao cálculo.
O limite de 3 ms vem do contrato. A escolha de usar todas as gravações impõe proteção
contra o retorno da instabilidade anterior, mesmo com o isolamento novo. O [limite do
Actions hospedado](https://docs.github.com/en/actions/reference/limits) é de seis horas por job.

| Caso | N | Projeção sem reserva | Projeção com reserva | Dispersão simulada do p95 do lote | Orçamento |
|---|---:|---:|---:|---:|---:|
| Node série | 128.000 | 768,0 min | 1.028,4 min | 5,580 ms | 3 ms |
| Rust série | 48.000 | 358,3 min | 495,8 min | 3,255 ms | 3 ms |
| Rust série | 64.000 | 477,7 min | 650,9 min | 2,978 ms | 3 ms |

Os limites de precisão e duração vêm da [primeira matriz com 17/20](https://github.com/gustavomhss/hugr-orchestra/blob/c70c0372193ca2241c6d16fd46c83169827744f4/native/omni/docs/evidence/qualification-2026-12-03/runs/a619ec05/README.md),
anterior à separação de builds e medições. A comparação abaixo identifica a dependência
da projeção com a infraestrutura. Todos os resultados continuam no dimensionamento.

| Histórico | Primeiro N suficiente para Node série nesse registro | Primeiro N suficiente para Rust série nesse registro |
|---|---:|---:|
| 49120030388, matriz inicial | nenhum na grade | 64.000 |
| 49122947297, isolamento focal | 24.000 | sem esta célula |
| 49123962684, matriz seguinte | 1.000 | 24.000 |

A série no Intel mediu bibliotecas padrão contra si mesmas. A projeção não prova que uma
nova VM levaria esse tempo nem que o produto regrediu. Os dois impedimentos são de desenho
experimental. O [diagnóstico de etapas com o Lean](../ce43537b/README.md) é independente.

## Decisão

Manter o primeiro resultado inconclusivo. Não retirar a matriz inicial depois de conhecer
o efeito, reduzir N, unir pedaços entre VMs ou trocar a imagem por conveniência. O plano
não fornece um N válido para Node Intel. A simples extensão do tempo para Rust não fecha
os dois casos. Reabrir somente com evidência pertinente que resolva a previsão para ambos.
O código de dimensionamento e de intervalos ficou separado da entrada de qualificação v3.
Não há autorização para usar o fluxo v3 como se validasse duas VMs no v4. Nenhum controle
v4, margem, oficial, merge, tag, staging ou publicação. Não integrar workflows de diagnóstico.
