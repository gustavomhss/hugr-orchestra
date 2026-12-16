# K4 v4 · encerrado inconclusivo em 16/12/2026

**Omni 0.1.0 não qualificado para release.** O titular encerrou a rodada. As duas
execuções terminaram canceladas na tentativa 1. A admissão parou às 00h12m43s e
a calibração às 00h13m10s de Brasília. Nenhuma medição de margem começou.
Sem oficial, nova matriz, repetição, exceção, alteração de limite, merge ou publicação.

## O impacto no Lean

O [piloto Linux](../../2436dbe8/README.md) e o [piloto macOS e Windows](../../8ba78a77/README.md)
comparam os executores no mesmo trabalho do Lean 0.11.0, com os binários do
[lock 0.1.0](../../../../releases/0.1.0/scoped-release-lock.json). As saídas, códigos e
filtros foram preservados em 1.500 comparações. Esse uso das interfaces públicas não
representa todos os fluxos de uma instalação do Lean nem mede percepção humana.

[Revisão dos recibos com hashes e separação por ordem](lean-review.json).
Para cada fluxo e alvo, usamos todos os 100 pares medidos, sem os seis aquecimentos
originais. Ordenamos cada braço em nanossegundos, conferimos os postos 50 e 95 contra
os recibos e comparamos 10 × Omni a 11 × Node antes de arredondar. A tabela mostra
a variação relativa de tempo com Omni, mediana / p95. Um valor negativo indica ganho.

| Alvo | Quatro comandos em série | Quatro em paralelo | Nova busca com CLI |
|---|---:|---:|---:|
| Linux x64 | −9,97% / −12,58% | −2,13% / −1,46% | +2,90% / +5,01% |
| Mac Intel | **+14,33%** / −12,45% | +5,47% / −13,27% | +2,05% / −19,15% |
| Mac ARM64 | +4,41% / +2,88% | +0,18% / −4,27% | +4,22% / **+11,80%** |
| Windows x64 | +2,31% / +2,76% | +3,07% / +0,30% | **+12,49% / +10,71%** |
| Windows ARM64 | +1,43% / +1,85% | +2,74% / +3,21% | +9,99% / **+11,21%** |

Cinco dos 30 valores pontuais superaram 10%, em quatro das 15 combinações. O excesso
sobre o orçamento foi de 7,00 ms na mediana Intel, 3,18 ms no p95 Mac ARM64,
5,15 ms na mediana e 1,63 ms no p95 Windows x64 e 4,33 ms no p95 Windows ARM64.
A mediana de busca no Windows ARM64 ficou 0,050 ms abaixo do teto. Nenhum ganho
em um fluxo compensa excesso em outro. Esses valores são diagnósticos e não estimam
quanto seria preciso recuperar para demonstrar margem no extremo do intervalo.

### Onde uma correção teria valor

Na busca com novo chamador, o aumento mediano foi 25,85 ms no Windows x64 e 35,06 ms
no Windows ARM64. Em cada arquitetura, o Omni demorou mais em 50/50 pares iniciados
pelo Node e em 50/50 iniciados pelo Omni. O [diagnóstico instrumentado](../../ce43537b/README.md)
também registrou 50/50 nas duas ordens em cada Windows, com os mesmos hashes de addon
e supervisor. Mantivemos os conjuntos separados.

- No segundo conjunto, as diferenças entre percentis dos braços foram +13,68% e
  +14,01% em x64, +9,37% e +9,19% em ARM64. O custo de abrir um chamador se repetiu.
  Apenas no Windows x64 o excesso sobre o orçamento também se repetiu.
- A mediana da diferença pareada até a primeira chamada devolver a Promise foi
  +18,07 ms e +25,75 ms respectivamente. O filtro CLI completo acrescentou cerca de
  0,83 ms e 0,36 ms. As medianas não são aditivas. A primeira chamada inclui o
  preparo do runtime, o supervisor, o canal e a criação do filho. Os dados não isolam
  um culpado único. Priorizar essa etapa se houver outro candidato. Preservar a janela
  completa, inclusive o início do processo.
- A série do Intel ficou em +4,39% e +2,68% no diagnóstico separado. O p95 do Mac ARM64
  só tem o piloto direto. Os dois sinais merecem registro, sem afirmar excesso persistente.
  No paralelo com chamador aberto, os dez percentis observados ficaram dentro de 10%.
  Os fluxos executam trabalhos diferentes. Substituir a CLI pela biblioteca mudaria a pergunta.

## Por que a calibração travou

[Calibração](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49667837698),
[estado](49667837698-summary.json), [jobs](49667837698-jobs.json), [inventário](inventory.json).
Das 20 células técnicas, 13 passaram, duas ficaram inconclusivas, duas não receberam VM,
uma série Node Intel foi interrompida ao encerrar e os dois paralelos Intel não iniciaram.
O Lean completou os três controles em cada Windows e no Linux, nove de 15. A admissão
[condicional](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49667972295)
passou só na pré-verificação. Ver [estado](49667972295-summary.json) e [jobs](49667972295-jobs.json).

Os controles compararam a biblioteca padrão consigo mesma. O [Node paralelo Windows x64](16942898123-audit.json)
passou com 8.000 pares. Em duas outras células o único ponto de dúvida foi o p95 do
lote. Os deslocamentos observados ficaram dentro de +3 ms, mas os intervalos incluíram
valores fora do teto. Os dois controles negativos passaram. Valores em ms.

| Controle | Pares | Diferença observada | Limite superior da diferença |
|---|---:|---:|---:|
| [Node série Windows x64](16941745113-audit.json) | 1.000 | +1,7811 | +3,0326 |
| [Rust série Mac ARM64](16941863388-audit.json) | 4.000 | +1,221375 | +4,208042 |

Os três arquivos audit.json foram extraídos após conferir o SHA-256 dos ZIPs com o
inventário. O extremo superior soma ao teto o campo high dividido por 20 em ns.
Os arquivos parciais restantes não recebem certificação. Planejar para 487/512 em
simulações de uma célula histórica não garante aprovação simultânea das demais células
ou de outra VM. A distribuição de uma VM pode mudar. Não há base para somar controles
de várias execuções, excluir picos ou aumentar a amostra depois de observar o resultado.

No ARM64, o Actions recusou [Node paralelo](152985058305-annotations.json),
[Node série](153005542890-annotations.json) e [Lean](153023578657-annotations.json).
Em todos, runner zero e nenhuma etapa. Os três verificadores de alocação foram
ignorados pelo Actions. A fila não executou os pedidos de reserva. A condição dos
verificadores exige ao mesmo tempo ausência de cancelamento e cancelamento da
dependência. Os recibos não expõem os valores internos da expressão. Os testes
sintéticos cobriram a análise dos recibos, sem demonstrar o agendamento após recusa.
Esse defeito operacional é independente das duas inconclusões.

## Decisão definitiva sobre este candidato

Encerrar o K4 como **inconclusivo, bloqueante**. Conservar separadas a qualidade da
medição, a comparação técnica do produto e a experiência do consumidor. O [protocolo](../../../../../k4-v4.md)
exige todos os controles na mesma tentativa, os negativos, as duas réplicas de margem
estrita e o oficial. Nenhum piloto de 100 pares pode substituir os 1.000 pares do Lean
por fluxo, os intervalos ou as VMs independentes. Não existe caminho para verde com
os arquivos disponíveis. Também não há evidência de regressão generalizada.

Arquivar a campanha sem nova coleta. Só considerar reabertura futura com mudança
material documentada e nova autorização. Prioridades técnicas são a primeira chamada
Windows e o tratamento do cancelamento de alocação no agendador. Preservar os tetos
de lote, PID e Lean, a paridade e todos os resultados desfavoráveis.
