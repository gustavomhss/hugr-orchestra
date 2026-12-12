# Genesis — estado atual da campanha

## Bloco 2 avaliado: dez casos aprovados; quatro a resolver

Os 14 consumidores terminaram e os dois revisores entregaram seus pareceres independentes. **Dez casos receberam PASS de ambos, três receberam FIX-FIRST de ambos e um ficou em HOLD por divergência.** O resultado completo está no [relatório do bloco 2](review-121-evaluation/gene11-continuation/block-2-20261212/review-01/report.md).

As pendências são delimitadas: defaults de Schema (P1); distinção entre geração e runtime na resposta (V1); identidade/admissão e gates remotos na mudança de contrato (O3); e a autoridade que limita o coordenador ao processo (A1). Os pareceres originais permanecem preservados. A dupla aprovou as três correções documentais, e o sucessor passou pelas duas preparações nativas. O [checkpoint da correção](review-121-evaluation/gene11-continuation/block-2-20261212/correction-02/pre-admission/README.md) preserva as fontes, pareceres e identidades. A admissão e os quatro consumidores corrigidos ainda não foram executados neste checkpoint.

A execução original realizou **6 consultas de índice e 34 leituras nativas**, com **234.419 bytes de corpo**, dentro dos limites. Os contadores persistidos pelo Atlas coincidem com os recibos. As nove entradas foram usadas diretamente. O [guard Linux 49025247800](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49025247800) passou no snapshot exato `178d3e65cf5abb90eeac38a995c49d05252cc706`: 78 regras, zero bloqueios, dez avisos e zero erros. O commit posterior de pareceres/recibos não é apresentado como esse checkout testado.

## Continuidade preservada

O candidato original de nove entradas API continua isolado, com as mesmas identidades e sem substituição das respostas. O bloco 1 permanece fechado. As fontes sustentam uma proposta pequena de complementação; qualquer sucessor exige preparação, binding e decisões reais aplicáveis, sem alterar o candidato admitido em lugar ou reutilizar seu orçamento como se fosse uma nova execução.

A [sequência restante](review-121-evaluation/gene11-continuation/block-2-20261212/review-01/remaining-work.md) separa correções atuais, manutenção/consistência, camadas API posteriores, restante de S1, consolidação S2–S5 e integração. As perguntas e limites dos oito casos excluídos já foram recuperados do registro original. Isso resolve a perda de contexto desses casos, sem mudar o plano atual ou iniciar sua execução.

A campanha tem 190 corpos recuperados, e as 51 obrigações finais mantêm sua matriz. Essas contagens não equivalem a tarefas novas nem permitem estimar porcentagem de esforço restante. S5 corresponde a CLI, Omni, distribuição e infraestrutura. Este resultado não declara encerramento global, produção, PR ou merge.

## Histórico

O histórico integral até o bloco 1 está em [CURRENT até o bloco 1](history/CURRENT-20261212-block1.md), preservado com os mesmos bytes do commit `f9fb680c45fd9abe873deff11ea349e9bca55dfb`. O [checkpoint de execução dos 14 casos](https://github.com/gustavomhss/hugr-orchestra/commit/178d3e65cf5abb90eeac38a995c49d05252cc706) conserva o estado anterior aos pareceres. Os estados históricos não substituem o resultado atual acima.
