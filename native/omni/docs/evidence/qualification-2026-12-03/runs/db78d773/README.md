# K4 v2 · precisão da comparação da biblioteca padrão consigo mesma

**Manter a calibração reprovada. Encerrar o estudo de infraestrutura e usar as faixas
somente para diagnóstico.** O CI da análise passou nos seis testes sintéticos e reproduziu
integralmente os 45 recibos, com os 45 hashes dos dados brutos idênticos. A análise
não mediu o desempenho do Omni.

| Fonte | Controles v2 aprovados | Negativos completos aprovados | Todas as 22 métricas com faixa dentro do teto |
|---|---:|---:|---:|
| [Primeira matriz](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49120030388) | 17/20 | 19/20 | 6/20 |
| [Isolamento focal](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49122947297) | 3/3 | 3/3 | 1/3 |
| [Segunda matriz](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49123962684) | 18/20 | 19/20 | 12/20 |
| [Isolamento por invocação](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49141137679) | 1/2 | 1/2 | 1/2 |

Nenhuma das duas matrizes completas atingiu 20/20. Das 990 comparações, 947 ficaram dentro
do limite em toda a faixa. As sete reprovações originais e mais 36 aprovações ficaram
inconclusivas. Dessas 43, 37 eram p95, incluindo 20 do tempo total. Usar as faixas como
condição de aprovação deixaria somente 20 dos 45 controles inteiramente dentro dos tetos.

## As sete reprovações do juiz original

Excesso sobre o teto, em ms. Um valor negativo indica folga. As posições começam em 1.

| Execução | Configuração | p95 | Excesso | Faixa descritiva |
|---|---|---|---:|---:|
| 49120030388 | Mac Intel, Node série | lote | +11,657 | −34,049 a +92,442 |
| 49120030388 | Mac Intel, Node paralelo | lote | +9,092 | −5,832 a +30,264 |
| 49120030388 | Linux x64, Rust paralelo | PID 4 | +0,548 | −0,353 a +0,586 |
| 49123962684 | Mac ARM64, Node série | lote | +1,150 | −8,425 a +9,254 |
| 49123962684 | Windows x64, Rust paralelo | PID 6 | +0,135 | −0,903 a +2,513 |
| 49141137679 | Windows x64, Rust paralelo | PID 5 | +0,940 | −1,185 a +1,644 |
| 49141137679 | Windows x64, Rust paralelo | PID 6 | +2,052 | −1,630 a +2,387 |

No último caso, com a mesma implementação, o p95 foi de 1,288 a 3,661 ms. Em 1.000
medições por braço, 38 e 56 ficaram acima de 3 ms. O posto 950 mudou de faixa porque
as contagens ficaram em lados opostos de 50. Aqui 3 ms é apenas uma referência para
visualizar a distribuição. O teto real desse PID foi 1,609375 ms. O resultado não
identifica uma causa física única nem demonstra equivalência.

## Capacidade de detectar atrasos

- O juiz detectou o atraso de pelo menos 20 ms nas 180 métricas afetadas. Em três casos,
  um PID sem injeção também reprovou, invalidando o negativo completo. A análise por blocos
  classificou 175 das 180 como excesso consistente e cinco como inconclusivas.
- Com o deslocamento sintético isolado de 110% do orçamento de cada métrica, o juiz
  apontou excesso em 885 de 990. Das 105 restantes, 83 eram p95. As faixas indicaram
  521 excessos, 469 inconclusivas e zero inteiramente dentro do teto. São exercícios sobre
  amostras existentes, sem estimativa de probabilidade de detectar regressões futuras.

## Decisão e próximo passo proposto

Descartar a substituição direta do juiz pelas faixas. O resultado seria mais bloqueios
e continuaria sem mostrar que o Omni excede o orçamento. Não converter incerteza em aprovação.
Não repetir a mesma matriz, combinar fontes nem abrir outra rodada de otimização do produto.

Se o protocolo for revisto, primeiro dimensionar uma coleta fixa com base na precisão
necessária para identificar atrasos próximos ao orçamento. Usar os casos mais instáveis
acima para planejamento. Antes de coletar qualquer dado novo, registrar o número de pares,
o custo máximo, a sensibilidade mínima desejada e a condição de parada. Os arquivos atuais
não justificam prometer um tamanho suficiente. Mudar os 1.000 pares requer aprovação prévia.
Se o desenho não for viável no custo previsto, encerrar com o impedimento documentado.

Qualquer desenho aprovado ainda precisa de uma matriz independente completa com controles
positivos e negativos na mesma fonte. Preservar os tetos, as 22 métricas, cinco plataformas,
duas linguagens e dois modos. Só depois demonstrar margem em CPUs distintas conforme
o protocolo e então avaliar o oficial. Sem exceção, merge, tag, staging ou publicação.

## Reprodução e limites

A [execução Linux 49439500225](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49439500225)
usou apenas dados arquivados e controles sintéticos. O [workflow descartável](https://github.com/gustavomhss/hugr-orchestra/blob/db78d77386cc7b47032c2973fda4084ed0002995/.github/workflows/omni-artifacts.yml)
na tentativa 1 difere do [código da análise](https://github.com/gustavomhss/hugr-orchestra/commit/0b1ad62a5f9a31c87ee50ac363226f31c01c42d5)
apenas no arquivo do workflow. Não integrar a branch de CI. O [plano](../../../../k4-sensitivity.md)
foi registrado antes da análise. A revisão independente conferiu a ordem dos pares, os
postos, os limites e a quinta posição. Não houve coleta de tempos, execução do Omni
ou alteração no [K4 v2](../../../../k4-agent.md).

Os dados da [primeira matriz](https://github.com/gustavomhss/hugr-orchestra/tree/c70c0372193ca2241c6d16fd46c83169827744f4/native/omni/docs/evidence/qualification-2026-12-03/runs/a619ec05/controls)
vieram de um checkout separado em `initial`. Os demais são da [segunda campanha](../12d20195/README.md)
e do [isolamento por invocação](../55573c69/README.md). Os caminhos, CPUs, fontes, hashes,
faixas por tamanho de bloco e deslocamentos individuais estão em [analysis.json](analysis.json).
O SHA-256 do ZIP foi conferido com [o recibo do GitHub](artifacts.json).

Cada faixa combina os extremos das três faixas centrais por métrica, em blocos de 10, 20
e 50 pares. Não há garantia simultânea para a matriz. Uma única máquina pode aparecer mais
de uma vez. Os cinco casos focais foram escolhidos após falhas. Não há 45 tentativas
independentes nem estimativa de taxa de falha em produção.
