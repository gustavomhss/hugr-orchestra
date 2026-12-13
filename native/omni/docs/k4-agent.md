# K4 v2 · protocolo congelado em 13/12/2026

O responsável aprovou a [proposta de 13/12](https://github.com/gustavomhss/hugr-orchestra/blob/773607f63894c14ab9bc5b1df8e90da2b3027d37/native/omni/docs/evidence/qualification-2026-12-03/proposta-k4.md).
A decisão é prospectiva. Nenhum resultado anterior muda de status.

## Encerramento desta rodada

Encerramos a otimização. Rejeitamos `eb7a6883` para integração. No Intel, o candidato excedeu o limite até
o PID em 4 de 4 blocos. No ARM64, o controle e o candidato passaram em todos os blocos. O experimento
não demonstrou a causa da falha anterior. `1858b64e` fica apenas como referência.
[Resultados e amostras](https://github.com/gustavomhss/hugr-orchestra/blob/f1c19298598ee05c4d022638c0aecb37b27e07b7/native/omni/docs/evidence/qualification-2026-12-03/runs/eb7a6883/README.md).

## Decisão

Quanto tempo o agente espera a mais para receber dez resultados completos ao usar o Omni em vez
da biblioteca padrão da mesma linguagem? E por quanto tempo cada criação bloqueia o chamador?

O [QA-E](../qa/workloads/agent.json) já define concorrência dez e os comandos.
O [piloto do Lean](https://github.com/gustavomhss/HuGR-Lean/blob/659c97e3ec381a02ab66825e1763041080ada3c2/scripts/real-world/omni-pilot.test.mjs)
verificou comportamento funcional. Ainda não temos um orçamento de latência medido com usuários.
Os limites abaixo são uma decisão de engenharia derivada do orçamento atual.

| O que medir | Limite aprovado, independentemente em p50 e p95 |
|---|---|
| Dez comandos em série, do primeiro início até o último resultado completo | Tempo da biblioteca padrão + 3 ms |
| Dez comandos concorrentes, do primeiro início até o último resultado completo | Tempo da biblioteca padrão + 3 ms |
| Tempo síncrono até o PID, por comando e posição em cada modo | Maior entre 1,25 × tempo da biblioteca padrão e tempo da biblioteca padrão + 0,3 ms |

Os 3 ms vêm de dez chamadas com orçamento de 0,3 ms cada. É um teto para a rodada inteira,
mesmo em paralelo e mesmo se 25% do tempo total permitisse mais. Aplicar o mesmo teto ao p95
protege as rodadas lentas. A verificação individual impede esconder uma pausa recorrente em uma
única posição. Comparar cada percentil do Omni com o mesmo percentil da referência.

O microteste do filho trivial continua com os dois limites originais e os resultados registrados.
Seu desempenho é diagnóstico. Erros e medições incompletas continuam bloqueando a qualificação.

## Protocolo

1. Usar duas sequências de `git-status`, `git-log`, `git-grep`, `git-ls-files` e `git-show`
   com argumentos e revisões do QA-E. Em série aguardar o resultado antes do próximo comando.
   Em paralelo disparar os dez na ordem fixa sem aguardar a saída dos anteriores. Desativar
   atualizações opcionais do índice nas duas implementações. Não incluir rede, builds ou
   cancelamentos na amostra de latência. O QA-E original permanece obrigatório.
2. Cronometrar em alta resolução, desde antes da primeira chamada até obter os dez códigos
   de saída e todos os bytes de stdout e stderr. Registrar também o tempo do início de cada
   chamada de criação até a entrega do PID ao chamador, sem incluir espera em fila antes da chamada.
   Exigir saídas e códigos equivalentes. Falhas, timeouts e amostras incompletas impedem aprovação.
3. Mesma máquina, revisões, ambiente, cache aquecido, pipes e consumo de saída equivalentes.
   Usar 30 pares de aquecimento e 1.000 pares medidos por modo, alternando quem começa.
   Calcular os percentis por braço pelo método do posto mais próximo, com posições 500 e 950
   na série ordenada a partir de 1. Preservar todas as amostras e a identidade do binário e da CPU.
4. Julgar Rust e Node separadamente em Linux x64 glibc, macOS Intel e ARM64, Windows x64 e ARM64.
   Nenhum alvo, CPU, modo ou métrica compensa outro. Manter as exigências de margem em modelos
   distintos de CPU antes do oficial. Trocar só a imagem do sistema não atende a essa exigência.
5. Antes da adoção, exigir que a biblioteca padrão contra si mesma passe e que um atraso controlado
   acima do limite em uma única posição reprove, mesmo com os outros nove comandos normais.
   Se o controle falhar, o método fica sem validação. Não ampliar limites nem repetir para escolher
   resultado. Congelar protocolo e controles antes de testar um candidato independente.

Sem aprovação retroativa, sem exceções e sem alteração dos demais gates. A rodada encerrada
não autoriza merge, tag, staging ou publicação.

## Controles e prova de margem

Antes de medir o candidato, comparar a biblioteca padrão consigo mesma em cada linguagem e modo.
Após a coleta de controle, acrescentar um par separado com atraso monotônico de 20 ms durante
a quinta criação do primeiro braço. Verificar o atraso observado no PID e na duração do lote.
Aplicar somente a duração injetada observada à quinta posição e ao total de cada amostra do braço
de prova em uma cópia. Os dois percentis de ambos devem reprovar e as outras posições permanecer
idênticas. Nenhum dado modificado entra no A/A ou na qualificação.

A margem prévia deve ser estritamente positiva em cada comparação, com identificação de modelo
da CPU e fonte imutável. Exigir dois modelos por alvo da investigação em macOS Intel, macOS ARM64
e Windows x64. Não contar uma imagem diferente sobre o mesmo modelo. Manter a cobertura dos
cinco alvos. Antes da medição oficial, revisar os recibos de controle e de margem no mesmo código.
