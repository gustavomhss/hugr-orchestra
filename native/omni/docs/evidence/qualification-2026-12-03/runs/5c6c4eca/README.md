# K4 v4 · primeira calibração encerrada sem aprovação

A [tentativa 1 de 49464405182](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49464405182)
mediu dois braços da biblioteca padrão no mesmo ambiente. O [resultado consolidado](calibration.json)
registra 16/20 células técnicas aprovadas e os 15/15 fluxos Lean aprovados. Nenhuma
comparação aqui mede o custo do Omni. A [admissão da margem](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49467583664/job/152280197328)
barrou as duas réplicas. Não houve ensaio de margem nem oficial.

- [Jobs originais](jobs.json), [desfechos](terminal.json), [identidades e SHA-256 dos ZIPs conferidos](archives.json).
- [Estatísticas por célula](observations.json). As 19 auditorias entregues incluem 19 negativos aprovados.
  Os dois controles Intel em série preservam os 48.000 pares e passaram integralmente.
- O [Node paralelo no Mac ARM64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49464405182/job/152380340171)
  ficou 900 s sem receber VM. O [GitHub registrou indisponibilidade de capacidade](annotations.json).
  Runner ID zero, zero etapas e nenhuma amostra. A ausência do arquivo na consolidação decorreu
  dessa falha de infraestrutura. Outra execução não preenche essa célula pelo protocolo vigente.

## Rust ARM64

Todas as inconclusões são do p95 do lote. O teto é de 3 ms adicionais. A tabela mostra
a diferença entre os p95 e o intervalo da diferença em ms. Para converter o excesso
gravado em vigésimos de ns, dividir por 20.000.000 e somar 3 ms. Cada um dos três
tamanhos de bloco traz incerteza suficiente para atravessar o teto. As 20 comparações
de PID de cada célula e a mediana do lote passaram.

| Célula | Pares | Diferença | Intervalo | Diferença do p95 da soma dos tempos até PID |
|---|---:|---:|---:|---:|
| [Mac paralelo](darwin-arm64-rust-parallel/audit.json) | 1.000 | +2,530 | −0,566 a +5,366 | +1,794 |
| [Windows paralelo](win32-arm64-msvc-rust-parallel/audit.json) | 4.000 | +1,196 | −1,335 a +3,661 | −0,090 |
| [Windows série](win32-arm64-msvc-rust-series/audit.json) | 2.000 | +1,764 | −2,258 a +6,056 | +0,062 |

Nos arquivos brutos ao lado de cada auditoria, retirar apenas os 30 pares de aquecimento,
o único par injetado e o marcador final. Usar o posto 95N/100 em cada braço.
O diagnóstico também calcula o p95 conjunto dos 2N lotes para localizar os 5% mais lentos
no tempo, sem alterar a decisão por braço. Os percentis dos componentes não são aditivos.

- Mac paralelo, 95/100 lotes lentos nos primeiros 40% dos pares. Ocupação agregada de
  2,89 das 3 CPUs lógicas pelos contadores de ociosidade da VM. O segundo git status
  do lote levou mais tempo até PID em 1.968/2.000 observações, com mediana de 1,775 ms
  contra 0,272 ms no primeiro. [Em série](darwin-arm64-rust-series/audit.json) foram
  4.128/8.000, com medianas de 0,270 e 0,267 ms. Os modos usaram VMs diferentes.
- Windows série, 172/200 lotes lentos nos primeiros 40%. No paralelo, 278/400.
  Ambos os braços do mesmo par ficaram nessa cauda em 64 pares na série e 96 no paralelo.
  A variação do lote é muito maior que a diferença na soma dos tempos até PID.
  O uso médio foi de 1,64/4 CPUs na série e 3,81/4 no paralelo. Os recibos originais
  não separam a espera por execução do Git da captura e do escalonamento. Os picos em
  janelas aproximadamente coincidentes nas VMs admitem defasagens de mais de um minuto.
  Não atribuir a um evento simultâneo, processo ou serviço específico.

## Implicação para o dimensionamento

O [plano](../509bab99/design.json) usou os controles 49120030388 e 49123962684 nessas
três células, anteriores à espera integral por invocação. O [dimensionador](../../../../../scripts/k4-v4/plan.mjs)
avalia o percentil 95 da diferença pontual absoluta sob igualdade. O [julgamento](../../../../../scripts/k4-v4/precision.mjs)
aplica o teto ao limite superior do intervalo em torno da diferença observada. Uma dispersão
pontual compatível com 3 ms pode consumir o orçamento inteiro antes da incerteza adicional.
Na série Windows a distância do ponto ao extremo superior já foi de 4,292 ms.

Para decidir sobre uma eventual correção de amostragem, avaliar prospectivamente
a probabilidade de passar a decisão completa nos controles arquivados com isolamento
compatível. Preservar os mesmos limites, a correlação temporal e todos os resultados.
Não alterar N ou abrir nova calibração com base neste diagnóstico. Não descartar os
trechos lentos. Sem exceção, promoção de evidência, merge, tag ou publicação.
