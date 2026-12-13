# Genesis — estado atual da campanha

## Manutenção e restante de S1 em paralelo — execução em andamento

As duas frentes estão em execução. **Domains R2 recebeu PASS documental dos dois revisores atuais**, após três correções delimitadas: contagem dos endpoints Atlas, escopo da inicialização de `native` e retirada da afirmação de verificação vendor não demonstrada no pacote. O corpo final tem 43.669 bytes, SHA-256 `a44e914acf45e985405a8dbde74eddc62b39cd7f123d5445a4e3ff679fea10f4`. O [release documental](parallel-maintenance-s1/coordinator/documentary-release.json), os [pareceres R2](parallel-maintenance-s1/coordinator/documentary-reviews/) e os pareceres R1 retransmitidos pelos próprios autores preservam o alcance e o histórico. Não se declara atestação de bytes pelo Host.

A preparação nativa v1 e a preparação de avaliação v2 concluíram com saída zero e stderr vazio. **O candidato cumulativo de dez artefatos é `34c4fad02cbe1ef7204581499572709c08979a81999cd71f58e54a659d0242a1`.** Os nove resultados completos anteriores, seus inputs, dependências e evidências semânticas permanecem iguais. Domains acrescenta três dependências de build reais. O [recibo de transformação](parallel-maintenance-s1/coordinator/admission-01/mechanical-reconciliation.json) registra as identidades; duas novas decisões exatas de admissão ainda são necessárias. Nenhuma admissão nova nem consulta D10 foi executada neste checkpoint.

Em paralelo, estão preparados o pacote dos três L1 Core exigidos pelas camadas seguintes e o sucessor de `local-contracts` (10.476 bytes, dois patches). **Preparado não significa aprovado:** Core e L2 ainda aguardam o par de revisão. O [arquivo completo deste avanço](parallel-maintenance-s1/checkpoint-02/parallel-domains-r2-pre-admission-evidence.zip) conserva corpos, patches, fontes capturadas, pedidos, respostas, revisão e preparação nativa; seu [recibo de integridade](parallel-maintenance-s1/checkpoint-02/archive-receipt.json) identifica 611 entradas. Conteúdos privados dos oracles foram excluídos.

Na manutenção, [11 testes de mecanismo passaram em Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49048943709), sem falhas ou skips, com typecheck aprovado e identidade do runtime preservada. O [invocador dos controles reais](parallel-maintenance-s1/maintenance-current/current-unit-controls.ts) está escrito; sua execução depende da admissão atual e do bootstrap CI. Os testes anteriores usam fixtures e não concedem PASS à unidade real.

O controle M5 conserva uma premissa que exige reconciliação: o runtime congelado valida todos os inputs do candidato antes da seleção. Portanto, a expectativa de leitura independente dentro de um mesmo candidato alterado não recebe PASS por inferência. A evidência real e a interpretação do escopo independente de AC-09 serão julgadas explicitamente. O [plano finito](parallel-maintenance-s1/coordinator/maintenance-case-plan.json) e seus limites permanecem preservados.

As 40 chamadas históricas e as 21 corretivas anteriores não foram repetidas nem tiveram orçamento resetado. Fonte C, runtime R, critérios e oracles originais continuam congelados. Não há aceite global, ativação, PR ou merge. O [registro anterior](https://github.com/gustavomhss/hugr-orchestra/blob/003b1004f0487147df9e0e3a0830785da717204e/docs/atlas-genesis-requalification/CURRENT.md) permanece disponível; abaixo está o fechamento da correção anterior.

## Correção 02 do bloco 2: pendências documentais resolvidas

A mesma dupla encerrou a revisão das quatro pendências. **P1, O3 e A1 passaram na execução nova. V1 recebeu FIX-FIRST inicialmente e PASS para a resposta preservada mais um complemento solicitado após revisão.** O [relatório completo](review-121-evaluation/gene11-continuation/block-2-20261212/correction-02/closeout/README.md) e o [estado estruturado](review-121-evaluation/gene11-continuation/block-2-20261212/correction-02/closeout/state.json) distinguem esses resultados e preservam todos os pareceres.

O sucessor foi admitido em avaliação isolada e os quatro consumidores fizeram 21 chamadas nativas: 5 índices, 16 leituras e 114.702 bytes de corpos. Os ledgers conferem com os recibos e a recusa de um índice foi debitada. O complemento não acrescentou chamadas, testes, mudanças de candidato ou reset de orçamento.

**Guard Linux: SUCCESS no commit `8f388f9cafaf78dc668baf72a9fce99f67ded79a`.** A [execução 49042724960](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49042724960) verificou 78 regras e 1.197 caminhos alterados, com zero bloqueios, zero erros e 16 avisos não bloqueantes. O [recibo completo](review-121-evaluation/gene11-continuation/block-2-20261212/correction-02/closeout/ci/receipt.json) fixa checkout, base, workflow e logs. Este registro posterior apenas anexa o resultado; o commit testado permanece o indicado acima.

## Continuidade e limite do resultado

Os dez PASS da [rodada original dos catorze casos](review-121-evaluation/gene11-continuation/block-2-20261212/review-01/report.md) continuam como evidência do candidato original. Não foram repetidos nem transformados em catorze PASS sob o sucessor. O bloco 1 permanece fechado em seu escopo. O [checkpoint de preparação](review-121-evaluation/gene11-continuation/block-2-20261212/correction-02/pre-admission/README.md) preserva as fontes e identidades anteriores à admissão.

O próximo lote da [sequência registrada](review-121-evaluation/gene11-continuation/block-2-20261212/review-01/remaining-work.md) é manutenção e consistência aplicáveis: confrontar as provas existentes para AC-05/06/07/09/10 e executar apenas lacunas reais de reúso, rebuild, recuperação, recusa e preservação, em configuração governada própria. Nenhuma operação desse lote foi iniciada nesta correção.

Depois permanecem camadas API posteriores e restante de S1, consolidação S2–S5 e integração. S5 é CLI, Omni, distribuição e infraestrutura. A campanha conserva 190 corpos recuperados e 51 obrigações de aceite; essas contagens não são porcentagens nem tarefas novas. Não há aceite global, produção, PR ou merge neste fechamento.

## Histórico

O [histórico até o bloco 1](history/CURRENT-20261212-block1.md), o [arquivo de execução original](https://github.com/gustavomhss/hugr-orchestra/commit/178d3e65cf5abb90eeac38a995c49d05252cc706) e todos os pareceres anteriores permanecem preservados. O fechamento atual substitui os estados de progresso, sem reescrever seus registros históricos.
