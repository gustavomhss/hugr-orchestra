# Manutenção reconstruída da S3

Os quatro casos novos obtiveram **PASS** no run `46197724400`. O oráculo e os vínculos completos de entrada foram publicados no commit `832e53f300`, antes da execução aceita. A CI rodou somente M0–M3, com typecheck e guards do runtime. [Oráculo v2](oracle-v2.json) · [Recibos e hashes](results.json) · [GitHub Actions](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46197724400)

| Caso | Resultado observado |
| --- | --- |
| M0 | Nenhuma mudança planejada no manifesto publicado. O rebuild privado retornou o mesmo manifesto predecessor e os mesmos 11 artefatos, com zero chamadas de receita ou avaliação. |
| M1 | Uma alteração documental no Relay entrou no plano de sete artefatos. O rebuild chamou só a receita de L1 Relay. Os 11 resultados e 10 artefatos mantiveram suas identidades em relação ao predecessor privado. O recibo de L1 Relay ganhou os novos insumos e dois pareceres vinculados. |
| M2 | A troca do caminho do documento alterou a composição do diretório e deixou ausente um arquivo obrigatório. O rebuild e a leitura corrente recusaram o estado. A leitura histórica permaneceu disponível com o rótulo histórico. Nenhuma receita ou avaliação foi chamada. |
| M3 | Um segundo processo reabriu o manifesto privado do M1 com zero chamadas de receita. A validação de anexação recusou o manifesto antigo com o insumo alterado. Após restaurar os bytes, o mesmo manifesto publicado voltou a servir o resultado atual. |

A primeira tentativa parou na importação dos validadores. A segunda identificou que os recibos L1 publicados vinculavam as listas de membros, mas selecionavam apenas parte dos arquivos como insumos individuais. O executor F1 exige o conjunto completo. A execução aceita acrescentou os vínculos por arquivo de três recibos L1 somente no predecessor privado, a partir do arquivo de estado já aprovado. As fontes, o grafo e os resultados publicados ficaram idênticos. [Primeira tentativa](run-46196874983/summary.json) · [Segunda tentativa](run-46197351121/summary.json) · [Pareceres da base privada](f1-decisions.json)

O manifesto publicado e os arquivos de projeção foram conferidos byte a byte. Os [sete PASS de consumo](../consumers-close/consumer-verdicts.json) foram reaproveitados sem novas consultas. M3 verificou retomada de um candidato privado e a recusa do anexo desatualizado. A execução terminou antes de qualquer ativação e a branch segue sem merge. A busca pelas receitas originais permanece documentada no [histórico de recuperação](../maintenance-close/RECOVERY.md).
